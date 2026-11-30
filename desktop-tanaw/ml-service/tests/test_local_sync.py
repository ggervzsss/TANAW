import sqlite3
from collections.abc import Iterator
from contextlib import closing
from datetime import UTC, datetime, timedelta, tzinfo
from pathlib import Path
from typing import Any

import pytest
from fastapi.testclient import TestClient

from app.camera import pipeline_manager
from app.camera.pipeline_manager import CameraPipelineRegistry
from app.main import create_app
from app.storage.local_database import LocalDatabase

DAY_START = datetime(2026, 11, 9, 16, tzinfo=UTC)
NOW = DAY_START + timedelta(hours=8)
RANGE = {"start": DAY_START.isoformat(), "end": (DAY_START + timedelta(days=1)).isoformat()}
SNAPSHOT = "/metrics/telemetry-snapshot"
ACK = "/metrics/mark-synced"
PENDING = "/reports/local/pending"


@pytest.fixture
def local_sync(tmp_path: Path) -> Iterator[tuple[CameraPipelineRegistry, TestClient]]:
    registry = CameraPipelineRegistry(str(tmp_path))
    registry.bind_enterprise("park")
    with TestClient(create_app(registry)) as client:
        yield registry, client


def insert_event(db: sqlite3.Connection, event_id: str, at: datetime) -> int:
    row_id = db.execute(
        "insert into count_events (event_id, recorded_at, direction, payload_json) "
        "values (?, ?, 'entry', '{}')",
        (event_id, at.isoformat()),
    ).lastrowid
    assert row_id is not None
    return row_id


def synced_events(database: LocalDatabase) -> list[str]:
    with database.connection() as db:
        return [
            str(row[0])
            for row in db.execute(
                "select event_id from count_events where synced_at is not null order by id"
            )
        ]


def test_snapshot_rebuilds_materialized_summary_and_acknowledges_only_captured_ids(
    local_sync: tuple[CameraPipelineRegistry, TestClient], monkeypatch: pytest.MonkeyPatch
) -> None:
    registry, client = local_sync
    service = registry._establishment_registry
    assert service is not None
    repository = service.repository
    database = repository.database

    class FixedClock(datetime):
        @classmethod
        def now(cls, tz: tzinfo | None = None) -> "FixedClock":
            return cls.fromtimestamp(NOW.timestamp(), tz)

    monkeypatch.setattr(pipeline_manager, "datetime", FixedClock)
    monkeypatch.setattr(registry, "list_camera_profiles", lambda: [{"id": 1}])
    monkeypatch.setattr(
        registry,
        "camera_states",
        lambda: {
            "cameras": [
                {
                    "camera_id": 1,
                    "counts": {"running": True, "status": "running"},
                    "health": {"processed_frame_stale_ms": 100},
                }
            ]
        },
    )

    def record_crossing(event_id: str, at: datetime) -> int:
        with database.transaction() as db:
            service.observe(
                observation_id=event_id,
                camera_id=1,
                track_key=event_id,
                analysis_mode="entrance_exit",
                kind="entry",
                qualified=True,
                first_at=at,
                observed_at=at,
            )
            return insert_event(db, event_id, at)

    # Materialize one crossing, then leave a second dirty when the snapshot starts.
    record_crossing("first", NOW - timedelta(minutes=2))
    assert repository.summary(DAY_START, DAY_START + timedelta(days=1))["entries"] == 1
    with database.connection() as db:
        db.execute("update sqlite_sequence set seq = 9007199254740992 where name = 'count_events'")
    watermark_id = record_crossing("second", NOW - timedelta(minutes=1))

    original_summary = repository.summary

    def read_summary(*args: Any, **kwargs: Any) -> dict[str, Any]:
        summary = original_summary(*args, **kwargs)
        # A separate camera writer is already ready to commit while telemetry reads.
        # It must wait until the summary and watermark have both been captured.
        with (
            closing(sqlite3.connect(database.path, timeout=0)) as writer,
            pytest.raises(sqlite3.OperationalError, match="database is locked"),
        ):
            insert_event(writer, "late", NOW - timedelta(minutes=3))
        return summary

    with monkeypatch.context() as capture:
        capture.setattr(repository, "summary", read_summary)
        response = client.get(SNAPSHOT, params={"enterprise_id": "park", **RANGE})
    assert response.status_code == 200, response.text
    snapshot = response.json()
    assert snapshot["summary"]["entries"] == 2
    assert snapshot["summary"]["qualified_observations"] == 2
    assert snapshot["current_occupancy"] == 2
    assert snapshot["unsynced_events"] == snapshot["unsubmitted_events"] == 2
    watermark = snapshot["watermark"]
    assert watermark["event_id_through"] == str(watermark_id)

    # The POST is in flight. This crossing commits later with an earlier capture time.
    assert record_crossing("late", NOW - timedelta(minutes=3)) > watermark_id
    assert client.post(ACK).status_code == 422
    assert (
        client.post(ACK, json={**watermark, "event_id_through": "9223372036854775808"}).status_code
        == 422
    )
    assert client.post(ACK, json=watermark).json() == {"updated": 2}
    assert client.post(ACK, json=watermark).json() == {"updated": 0}
    assert synced_events(database) == ["first", "second"]
    next_snapshot = client.get(SNAPSHOT, params={"enterprise_id": "park", **RANGE}).json()
    assert next_snapshot["summary"]["entries"] == 3
    assert next_snapshot["unsynced_events"] == 1


@pytest.mark.parametrize("replace_ledger", [False, True], ids=["enterprise switch", "new ledger"])
def test_acknowledgement_refuses_stale_scope(
    local_sync: tuple[CameraPipelineRegistry, TestClient], replace_ledger: bool
) -> None:
    registry, client = local_sync
    original = registry.establishment_repository().database
    with original.connection() as db:
        insert_event(db, "first", NOW)
    watermark = client.get(SNAPSHOT, params={"enterprise_id": "park", **RANGE}).json()["watermark"]

    if replace_ledger:
        # Model a new ledger under the same binding without resetting any database.
        with original.connection() as db:
            db.execute("update server_backup_state set ledger_id='new-ledger' where singleton_id=1")
        current = original
    else:
        registry.bind_enterprise("other-park")
        current = registry.establishment_repository().database
        with current.connection() as db:
            insert_event(db, "other-first", NOW)
        assert client.get(SNAPSHOT, params={"enterprise_id": "park", **RANGE}).status_code == 409

    assert client.post(ACK, json=watermark).status_code == 409
    assert synced_events(current) == synced_events(original) == []
    next_snapshot = client.get(SNAPSHOT, params={"enterprise_id": current.enterprise_id, **RANGE})
    assert client.post(ACK, json=next_snapshot.json()["watermark"]).json() == {"updated": 1}


def test_pending_pages_and_direct_lookup_reach_rows_beyond_history_limits(
    local_sync: tuple[CameraPipelineRegistry, TestClient],
) -> None:
    registry, client = local_sync
    database = registry.establishment_repository().database
    with database.connection() as db:
        db.executemany(
            "insert into report_submissions "
            "(report_id, submission_id, period, submitted_at, payload_json, sync_status) "
            "values (?, ?, ?, ?, '{}', ?)",
            [
                ("REP-000", "original-revision", "oldest", "1980-01-01", "pending_cloud_sync"),
                ("REP-200", "next-revision", "next", "1980-01-01", "pending_cloud_sync"),
                *[
                    (
                        f"REP-{index:03}",
                        f"settled-{index}",
                        f"month-{index}",
                        "2026-11-01",
                        "synced" if index % 2 else "upload_rejected",
                    )
                    for index in range(1, 503)
                    if index != 200
                ],
            ],
        )
    for limit in (100, 500):
        history = client.get("/reports/local", params={"limit": limit}).json()
        assert len(history) == limit
        assert all(item["sync_status"] != "pending_cloud_sync" for item in history)

    scope = {"enterprise_id": "park"}
    lookup = "/reports/local/REP-000/submissions/original-revision"
    first = client.get(PENDING, params={**scope, "limit": 1}).json()
    assert first["next_after"] == "REP-000"
    assert client.get(lookup, params=scope).json() == first["submissions"][0]
    assert (
        client.get("/reports/local/REP-000/submissions/wrong-revision", params=scope).json() is None
    )

    assert client.post(f"{lookup}/synced", params=scope).json() == {"updated": 1}
    next_page = client.get(
        PENDING, params={**scope, "limit": 1, "after": first["next_after"]}
    ).json()
    assert [item["submission_id"] for item in next_page["submissions"]] == ["next-revision"]
    assert next_page["next_after"] is None

    registry.bind_enterprise("other-park")
    assert client.get(lookup, params=scope).status_code == 409
    assert client.get(PENDING, params=scope).status_code == 409
    assert client.post(f"{lookup}/synced", params=scope).status_code == 409
    assert client.get(lookup, params={"enterprise_id": "other-park"}).json() is None
