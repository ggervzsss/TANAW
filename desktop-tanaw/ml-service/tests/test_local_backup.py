import json
import sqlite3
import tempfile
import unittest
from datetime import UTC, date, datetime, timedelta
from pathlib import Path
from typing import Any, Literal
from unittest.mock import patch

import pytest
from fastapi.testclient import TestClient
from support.cameras import FakePipeline
from support.period_ledger import record_period

from app.analytics.restored_day import (
    DEDUP_RESTARTED_KEY,
    DOORWAY_CHECKPOINT_KEY,
    RESTORED_BASELINE_KEY,
)
from app.camera.pipeline_manager import CameraPipelineRegistry
from app.config.report_config import DoorwayCheckpoint
from app.identity.establishment_registry import EstablishmentRegistry
from app.main import create_app
from app.storage.backup_camera_policy import backup_camera_profile
from app.storage.local_data_store import LocalDataStore
from app.storage.repositories import local_backup_repository
from app.storage.repositories.camera_repository import CameraRepository
from app.storage.repositories.local_backup_repository import (
    BackupStateChangedError,
    backup_state,
    backup_window_start,
    export_local_backup,
    local_data_is_empty,
    record_server_revision,
    restore_local_backup,
)
from app.storage.repositories.report_draft_repository import ReportDraftRepository

# Noon on 16 November 2026 in Manila.
NOW = datetime(2026, 11, 16, 4, tzinfo=UTC)
TODAY = "2026-11-16"
COUNTS = {"entries": 120, "exits": 108, "unique_count": 90}


def prepare(service: EstablishmentRegistry, period: str, now: datetime = NOW) -> None:
    record_period(
        service.repository, report_id=f"SAMPLE-{period}", period=period, now=now, **COUNTS
    )


def daily_summaries(service: EstablishmentRegistry) -> dict[str, tuple[dict[str, Any], int]]:
    with service.database.connection() as db:
        return {
            str(row["business_date"]): (json.loads(row["metrics_json"]), int(row["finalized"]))
            for row in db.execute(
                "select business_date, metrics_json, finalized from establishment_daily_summaries"
            )
        }


def test_backup_window_starts_at_the_previous_month() -> None:
    assert backup_window_start(date(2026, 11, 16)) == date(2026, 10, 1)
    assert backup_window_start(date(2026, 1, 3)) == date(2025, 12, 1)


def test_export_covers_undelivered_months_and_their_drafts(tmp_path: Path) -> None:
    service = EstablishmentRegistry(str(tmp_path), "park")
    for period in ("September 2026", "October 2026", "November 2026"):
        prepare(service, period)
    drafts = ReportDraftRepository(service.database)
    drafts.save("period:November 2026", "November 2026", {"origins": {"2026-11-02": {}}})
    drafts.save("period:October 2026", "October 2026", {"origins": {}})
    drafts.save("report:REP-9", "August 2026", {"origins": {}}, report_id="REP-9")
    drafts.save("scratch:unrelated", "November 2026", {})

    backup = export_local_backup(service.database, NOW)

    dates = [day["business_date"] for day in backup["days"]]
    assert dates[0] == "2026-10-01"
    assert dates[-1] == TODAY
    assert len(dates) == 31 + 16
    assert {draft["draft_key"] for draft in backup["drafts"]} == {
        "period:November 2026",
        "period:October 2026",
        "report:REP-9",
    }
    assert backup["state"] == {"reconciled": False, "server_revision": None}

    # A report submitted offline is still waiting to upload: it and its month stay backed up.
    _insert_submission(service, "REP-OCT", "SUB-OCT", "October 2026")
    backup = export_local_backup(service.database, NOW)

    assert {day["business_date"][:7] for day in backup["days"]} == {"2026-10", "2026-11"}
    assert "period:October 2026" in {draft["draft_key"] for draft in backup["drafts"]}
    [pending] = backup["submissions"]
    assert (pending["report_id"], pending["submission_id"]) == ("REP-OCT", "SUB-OCT")
    assert pending["payload"] == {"status": "Submitted", "metrics": {"unique": 90}}
    assert pending["camera_breakdown"][0]["entries"] == 120

    # Once the server confirmed it, the month is no longer needed.
    LocalDataStore(enterprise_id="park", database=service.database).mark_report_synced(
        "REP-OCT", "SUB-OCT"
    )
    backup = export_local_backup(service.database, NOW)

    assert {day["business_date"][:7] for day in backup["days"]} == {"2026-11"}
    assert {draft["draft_key"] for draft in backup["drafts"]} == {
        "period:November 2026",
        "report:REP-9",
    }
    assert backup["submissions"] == []


def test_pending_upload_survives_restart_and_acknowledges_without_restoring(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    root = str(tmp_path)
    original = CameraPipelineRegistry(root)
    original.bind_enterprise("park")
    service = EstablishmentRegistry(root, "park")
    prepare(service, "November 2026")
    summaries = daily_summaries(service)
    original.record_backup_revision(enterprise_id="park", expected_revision=None, server_revision=3)

    marker = {
        "device_id": "desktop-1",
        "base_revision": 3,
        "captured_at": "2026-11-16T04:00:00.000Z",
        "digest": "a" * 64,
    }
    with TestClient(create_app(original)) as client:
        exported = client.get("/backup/local").json()
        guard = {
            "enterprise_id": "park",
            "ledger_id": exported["ledger_id"],
            "expected_revision": 3,
            "expected_pending_upload": None,
        }
        assert exported["pending_upload"] is None
        saved = client.post(
            "/backup/local/ledger/pending", json={**guard, "pending_upload": marker}
        )
        assert saved.status_code == 200
        assert saved.json() == marker
        stale = client.post("/backup/local/ledger/pending", json={**guard, "pending_upload": None})
        assert stale.status_code == 409
        assert daily_summaries(service) == summaries

    restarted = CameraPipelineRegistry(root)
    restarted.bind_enterprise("park")
    summaries_after_restart = daily_summaries(service)
    with TestClient(create_app(restarted), raise_server_exceptions=False) as client:
        exported = client.get("/backup/local").json()
        assert exported["ledger_id"] == guard["ledger_id"]
        assert exported["pending_upload"] == marker

        revision = {**guard, "expected_pending_upload": marker, "server_revision": 4}
        restore = client.post(
            "/backup/local/ledger/restore",
            json={
                "enterprise_id": "park",
                "ledger_id": guard["ledger_id"],
                "expected_revision": 3,
                "server_revision": 4,
            },
        )
        assert restore.status_code == 409

        write_state = local_backup_repository._write_state

        def lose_transaction(db: sqlite3.Connection, revision: int | None, now: datetime) -> None:
            write_state(db, revision, now)
            raise sqlite3.OperationalError("disk I/O error")

        with monkeypatch.context() as fault:
            fault.setattr(local_backup_repository, "_write_state", lose_transaction)
            assert client.post("/backup/local/ledger/revision", json=revision).status_code == 500

        exported = client.get("/backup/local").json()
        assert exported["state"] == {"reconciled": True, "server_revision": 3}
        assert exported["pending_upload"] == marker

        acknowledgement = client.post("/backup/local/ledger/revision", json=revision)
        assert acknowledgement.status_code == 200
        assert acknowledgement.json() == {"reconciled": True, "server_revision": 4}
        assert client.get("/backup/local").json()["pending_upload"] is None
        assert client.post("/backup/local/ledger/revision", json=revision).status_code == 409

    assert daily_summaries(service) == summaries_after_restart


def test_restore_requires_the_ledger_it_was_decided_from(tmp_path: Path) -> None:
    registry = CameraPipelineRegistry(str(tmp_path))
    registry.bind_enterprise("park")
    with TestClient(create_app(registry)) as client:
        ledger_id = client.get("/backup/local").json()["ledger_id"]
        restore = {"enterprise_id": "park", "expected_revision": None, "server_revision": 1}

        # Another database (a reset or replaced local service) refuses the restore.
        other = client.post("/backup/local/ledger/restore", json={**restore, "ledger_id": "f" * 32})
        assert other.status_code == 409
        assert client.get("/backup/local").json()["state"]["server_revision"] is None
        # A restore without a ledger is not a contract-3 request.
        assert client.post("/backup/local/ledger/restore", json=restore).status_code == 422
        # Contract 2's paths are refused, so an older desktop cannot mutate without a ledger.
        assert client.post("/backup/local/restore", json=restore).status_code in {404, 405}

        same = client.post("/backup/local/ledger/restore", json={**restore, "ledger_id": ledger_id})
        assert same.status_code == 200
        assert client.get("/backup/local").json()["state"] == {
            "reconciled": True,
            "server_revision": 1,
        }


def test_local_backup_routes_round_trip_a_typed_checkpoint(tmp_path: Path) -> None:
    now = datetime.now(UTC)
    business_date = now.astimezone(local_backup_repository.TIMEZONE).date().isoformat()
    registry = CameraPipelineRegistry(str(tmp_path))
    registry.bind_enterprise("park")
    with TestClient(create_app(registry)) as client:
        empty = client.get("/backup/local").json()
        assert empty["schema_version"] == 2
        assert empty["doorway_checkpoint"] is None
        request = {
            "enterprise_id": "park",
            "ledger_id": empty["ledger_id"],
            "expected_revision": None,
            "server_revision": 1,
            "doorway_checkpoint": {
                "version": 1,
                "business_date": business_date,
                "balance": 2,
                "through_at": now.isoformat(),
            },
        }
        path = "/backup/local/ledger/restore"
        assert client.post(path, json={**request, "schema_version": 1}).status_code == 422
        response = client.post(path, json={**request, "schema_version": 2})
        assert response.status_code == 200
        assert response.json()["days"] == 1
        exported = client.get("/backup/local").json()
        assert DoorwayCheckpoint.model_validate(
            exported["doorway_checkpoint"]
        ) == DoorwayCheckpoint.model_validate(request["doorway_checkpoint"])
        assert exported["days"][0]["metrics"][DEDUP_RESTARTED_KEY] is True
        assert exported["state"] == {
            "reconciled": True,
            "server_revision": 1,
        }


def test_pending_upload_write_rejects_stale_ledger_and_other_establishment(tmp_path: Path) -> None:
    original = CameraPipelineRegistry(str(tmp_path / "original"))
    original.bind_enterprise("park")
    original_id = original.export_local_backup()["ledger_id"]
    reset = CameraPipelineRegistry(str(tmp_path / "reset"))
    reset.bind_enterprise("park")
    marker = {
        "device_id": "desktop-1",
        "base_revision": None,
        "captured_at": "2026-11-16T04:00:00.000Z",
        "digest": "b" * 64,
    }
    with TestClient(create_app(reset)) as client:
        exported = client.get("/backup/local").json()
        assert exported["ledger_id"] != original_id
        assert exported["pending_upload"] is None
        assert exported["state"] == {"reconciled": False, "server_revision": None}

        guard = {
            "enterprise_id": "park",
            "ledger_id": exported["ledger_id"],
            "expected_revision": None,
            "expected_pending_upload": None,
        }
        prior_ledger = {**guard, "ledger_id": original_id}
        for rejected in ({**guard, "enterprise_id": "museum"}, prior_ledger):
            assert (
                client.post(
                    "/backup/local/ledger/pending", json={**rejected, "pending_upload": marker}
                ).status_code
                == 409
            )
            assert (
                client.post(
                    "/backup/local/ledger/revision", json={**rejected, "server_revision": 1}
                ).status_code
                == 409
            )

        assert (
            client.post(
                "/backup/local/ledger/pending", json={**guard, "pending_upload": marker}
            ).status_code
            == 409
        )
        assert (
            client.post(
                "/backup/local/ledger/revision", json={**guard, "server_revision": None}
            ).status_code
            == 200
        )
        assert (
            client.post(
                "/backup/local/ledger/pending", json={**guard, "pending_upload": marker}
            ).status_code
            == 200
        )
        assert client.get("/backup/local").json()["pending_upload"] == marker


def test_restore_closes_earlier_days_and_keeps_counting_today(tmp_path: Path) -> None:
    original = EstablishmentRegistry(str(tmp_path / "original"), "park")
    prepare(original, "November 2026")
    ReportDraftRepository(original.database).save(
        "period:November 2026", "November 2026", {"origins": {"2026-11-02": {"foreign": 3}}}
    )
    backup = export_local_backup(original.database, NOW)
    backed_up = daily_summaries(original)

    restored = EstablishmentRegistry(str(tmp_path / "restored"), "park")
    assert local_data_is_empty(restored.database)
    later = NOW + timedelta(hours=1)
    result = _restore(restored, backup, now=later)

    assert result == {
        "restored": True,
        "days": 16,
        "drafts": 1,
        "submissions": 0,
        "cameras": 0,
        "custom_cameras": 0,
    }
    assert backup_state(restored.database) == {"reconciled": True, "server_revision": 1}
    summaries = daily_summaries(restored)
    yesterday, closed = summaries["2026-11-15"]
    assert closed == 1
    assert yesterday["entries"] == backed_up["2026-11-15"][0]["entries"]
    today, closed = summaries[TODAY]
    assert closed == 0
    assert today[RESTORED_BASELINE_KEY]["entries"] == backed_up[TODAY][0]["entries"]
    draft = ReportDraftRepository(restored.database).get("period:November 2026")
    assert draft is not None
    assert draft["payload"] == {"origins": {"2026-11-02": {"foreign": 3}}}

    # Counting after the restore adds to today's restored totals instead of replacing them.
    prepare(restored, "November 2026", now=later)
    reference = EstablishmentRegistry(str(tmp_path / "reference"), "park")
    prepare(reference, "November 2026", now=later)
    counted_since = daily_summaries(reference)[TODAY][0]
    today = daily_summaries(restored)[TODAY][0]
    assert today["entries"] == backed_up[TODAY][0]["entries"] + counted_since["entries"]
    assert today["unique_count"] == (
        backed_up[TODAY][0]["unique_count"] + counted_since["unique_count"]
    )
    assert today[RESTORED_BASELINE_KEY]["entries"] == backed_up[TODAY][0]["entries"]


def test_restore_skips_days_after_today(tmp_path: Path) -> None:
    service = EstablishmentRegistry(str(tmp_path), "park")
    future = [{"business_date": "2026-11-17", "finalized": False, "metrics": {"entries": 4}}]

    result = _restore(service, {"days": future, "drafts": []})

    assert (result["restored"], result["days"]) == (True, 0)
    assert local_data_is_empty(service.database)


def _movement(
    service: EstablishmentRegistry,
    kind: Literal["entry", "exit", "area_visit"],
    camera: int,
    at: datetime,
    key: str,
) -> None:
    service.observe(
        observation_id=key,
        camera_id=camera,
        track_key=key,
        kind=kind,
        analysis_mode="open_space" if kind == "area_visit" else "entrance_exit",
        qualified=True,
        first_at=at,
        observed_at=at,
    )


def test_checkpoint_uses_event_order_and_reexports_after_recovery(tmp_path: Path) -> None:
    source = EstablishmentRegistry(str(tmp_path / "source"), "park")
    cutoff = NOW + timedelta(seconds=3)
    _movement(source, "entry", 1, cutoff, "entry")
    _movement(source, "exit", 2, NOW, "exit-before-entry")
    backup = export_local_backup(source.database, cutoff)
    assert backup["schema_version"] == 2
    assert backup["doorway_checkpoint"] == DoorwayCheckpoint(
        version=1, business_date=date.fromisoformat(TODAY), balance=1, through_at=cutoff
    )
    assert backup["days"][0]["metrics"]["entries"] == backup["days"][0]["metrics"]["exits"] == 1

    target_path = str(tmp_path / "target")
    receiver = EstablishmentRegistry(target_path, "park")
    _movement(receiver, "entry", 2, cutoff - timedelta(seconds=1), "earlier-local")
    _movement(receiver, "entry", 1, cutoff, "tied-local")
    receiver.repository.record_occupancy_correction(new_occupancy=7, reason="At cutoff", now=cutoff)
    later = cutoff + timedelta(seconds=2)
    _movement(receiver, "entry", 2, later, "during-recovery")
    _movement(receiver, "exit", 1, later + timedelta(seconds=20), "after-export")
    assert receiver.repository.today_balance(later) == 8
    assert _restore(receiver, backup, now=later)["days"] == 1
    assert receiver.repository.today_balance(later) == 2
    assert receiver.repository.today_balance(cutoff - timedelta(seconds=1)) == 1
    assert receiver.repository.today_balance(cutoff) == 1
    _movement(receiver, "exit", 1, cutoff, "delayed-after-restore")
    assert receiver.repository.today_balance(later) == 2

    reopened = EstablishmentRegistry(target_path, "park")
    assert reopened.repository.today_balance(later) == 2
    reexported = export_local_backup(reopened.database, later)
    day, _ = daily_summaries(reopened)[TODAY]
    assert (day["entries"], day["exits"], day[DEDUP_RESTARTED_KEY]) == (4, 3, True)
    assert day[DOORWAY_CHECKPOINT_KEY]["balance"] == 1
    checkpoint = reexported["doorway_checkpoint"]
    assert (checkpoint.balance, checkpoint.through_at) == (2, later)
    assert export_local_backup(reopened.database, later + timedelta(seconds=1)) == reexported
    assert RESTORED_BASELINE_KEY not in reexported["days"][0]["metrics"]
    assert DOORWAY_CHECKPOINT_KEY not in reexported["days"][0]["metrics"]

    fresh = EstablishmentRegistry(str(tmp_path / "fresh"), "park")
    _restore(fresh, reexported, revision=4, now=later)
    assert fresh.repository.today_balance(later) == 2
    assert export_local_backup(fresh.database, later)["days"] == reexported["days"]
    for revision in (4, 3):
        assert (
            _restore(fresh, backup, expected=4, revision=revision, now=later)["restored"] is False
        )
    assert backup_state(fresh.database)["server_revision"] == 4
    assert fresh.repository.today_balance(later) == 2
    assert _restore(fresh, backup, expected=4, revision=5, now=later)["days"] == 0
    assert fresh.repository.today_balance(later) == 2

    tomorrow = later + timedelta(days=1)
    next_day = EstablishmentRegistry(str(tmp_path / "next-day"), "park")
    _restore(next_day, reexported, now=tomorrow)
    assert next_day.repository.today_balance(tomorrow) == 0
    closed, finalized = daily_summaries(next_day)[TODAY]
    assert (closed[DEDUP_RESTARTED_KEY], finalized) == (True, 1)
    assert DOORWAY_CHECKPOINT_KEY not in closed
    assert export_local_backup(next_day.database, tomorrow)["doorway_checkpoint"] is None


def test_balance_only_checkpoint_keeps_corrections_in_ledger_tie_order(tmp_path: Path) -> None:
    source = EstablishmentRegistry(str(tmp_path / "source"), "park")
    source.repository.record_occupancy_correction(new_occupancy=5, reason="First", now=NOW)
    source.repository.record_occupancy_correction(new_occupancy=2, reason="Second", now=NOW)
    _movement(source, "exit", 2, NOW, "tied-exit")
    _movement(source, "entry", 1, NOW, "tied-entry")
    backup = export_local_backup(source.database, NOW)
    assert backup["doorway_checkpoint"].balance == 2

    target = EstablishmentRegistry(str(tmp_path / "target"), "park")
    assert target.repository.today_balance(NOW) == 0
    assert _restore(target, {**backup, "days": []})["days"] == 1
    assert target.repository.today_balance(NOW) == 2
    [report_day] = export_local_backup(target.database, NOW)["days"]
    assert report_day["metrics"]["entries"] == report_day["metrics"]["exits"] == 0
    assert report_day["metrics"][DEDUP_RESTARTED_KEY] is True
    correction = target.repository.record_occupancy_correction(
        new_occupancy=7, reason="After restore, tied with cutoff", now=NOW
    )
    assert correction["old_occupancy"] == 2
    assert target.repository.today_balance(NOW) == 7
    tied_export = export_local_backup(target.database, NOW)
    assert tied_export["doorway_checkpoint"].balance == 7
    assert tied_export["doorway_checkpoint"].through_at == NOW
    assert "doorway_checkpoint_correction_rowid" not in tied_export["days"][0]["metrics"]
    assert "rowid" not in tied_export["days"][0]["metrics"]["occupancy_corrections"][0]
    then = NOW + timedelta(seconds=1)
    correction = target.repository.record_occupancy_correction(
        new_occupancy=4, reason="Later", now=then
    )
    assert correction["old_occupancy"] == 7
    assert target.repository.today_balance(then) == 4
    assert export_local_backup(target.database, then)["doorway_checkpoint"].balance == 4
    assert (
        export_local_backup(target.database, NOW - timedelta(seconds=1))["doorway_checkpoint"]
        == backup["doorway_checkpoint"]
    )


def test_backward_clock_correction_applies_and_reexports_at_the_cutoff(tmp_path: Path) -> None:
    source = EstablishmentRegistry(str(tmp_path / "source"), "park")
    _movement(source, "entry", 1, NOW, "source-entry")
    backup = export_local_backup(source.database, NOW)
    target_path = str(tmp_path / "target")
    target = EstablishmentRegistry(target_path, "park")
    _restore(target, backup)

    # Raw time goes backward across two corrections. At the checkpoint they take
    # effect in insertion order, while their original timestamps remain in the audit.
    first = NOW - timedelta(seconds=1)
    earlier = NOW - timedelta(seconds=2)
    for at, value in ((first, 6), (earlier, 8)):
        target.repository.record_occupancy_correction(
            new_occupancy=value, reason="Clock moved backward", now=at
        )
        assert target.repository.today_balance(at) == value
        checkpoint = export_local_backup(target.database, at)["doorway_checkpoint"]
        assert (checkpoint.balance, checkpoint.through_at) == (value, NOW)

    assert target.repository.today_balance(NOW) == 8
    assert _restore(target, backup, expected=1, revision=2)["days"] == 0
    reopened = EstablishmentRegistry(target_path, "park")
    assert reopened.repository.today_balance(NOW) == 8
    reexported = export_local_backup(reopened.database, NOW)
    assert reexported["doorway_checkpoint"].balance == 8
    assert [
        item["recorded_at"] for item in reexported["days"][0]["metrics"]["occupancy_corrections"]
    ] == [earlier.isoformat(), first.isoformat()]


@pytest.mark.parametrize("balance_first", [True, False])
def test_newer_backup_can_supply_a_missing_same_day_component(
    tmp_path: Path, balance_first: bool
) -> None:
    source = EstablishmentRegistry(str(tmp_path / "source"), "park")
    _movement(source, "entry", 1, NOW, "entry")
    backup = export_local_backup(source.database, NOW)
    balance_only = {**backup, "days": []}
    totals_only = {**backup, "doorway_checkpoint": None}
    target = EstablishmentRegistry(str(tmp_path / "target"), "park")

    first, second = (balance_only, totals_only) if balance_first else (totals_only, balance_only)
    assert _restore(target, first)["days"] == 1
    assert _restore(target, second, expected=1, revision=2)["days"] == 1
    assert target.repository.today_balance(NOW) == 1
    assert daily_summaries(target)[TODAY][0]["entries"] == 1
    assert _restore(target, backup, expected=2, revision=3)["days"] == 0
    assert target.repository.today_balance(NOW) == 1
    assert daily_summaries(target)[TODAY][0]["entries"] == 1


def test_area_baseline_follows_the_restored_source_after_camera_id_collision(
    tmp_path: Path,
) -> None:
    source = EstablishmentRegistry(str(tmp_path / "source"), "park")
    CameraRepository(source.database).replace_profiles([_profile(1), _profile(2)])
    _movement(source, "area_visit", 1, NOW, "area-1")
    _movement(source, "area_visit", 2, NOW, "area-2")
    _movement(source, "area_visit", 2, NOW, "area-3")
    _movement(source, "entry", 2, NOW, "mixed-mode")
    _movement(source, "area_visit", 3, NOW, "profile-missing")
    backup = export_local_backup(source.database, NOW)

    target = EstablishmentRegistry(str(tmp_path / "target"), "park")
    CameraRepository(target.database).replace_profiles([{**_profile(7), "id": 1}])
    _restore(target, backup)
    assert target.repository.camera_unique_count(1, TODAY) == 0
    assert target.repository.camera_unique_count(2, TODAY) == 1
    assert target.repository.camera_unique_count(3, TODAY) == 2
    assert target.repository.today_balance(NOW) == 1
    _movement(target, "area_visit", 3, NOW + timedelta(seconds=1), "local-area")
    assert target.repository.camera_unique_count(3, TODAY) == 3
    assert target.repository.today_balance(NOW + timedelta(seconds=1)) == 1


def test_v1_area_baseline_requires_an_area_only_source(tmp_path: Path) -> None:
    source = EstablishmentRegistry(str(tmp_path / "source"), "park")
    CameraRepository(source.database).replace_profiles([_profile(1), _profile(2)])
    _movement(source, "area_visit", 1, NOW, "area")
    _movement(source, "area_visit", 2, NOW, "mixed-area")
    _movement(source, "entry", 2, NOW, "mixed-door")
    backup = export_local_backup(source.database, NOW)
    for stored_source in backup["days"][0]["metrics"]["source_breakdown"]:
        stored_source.pop("open_space_unique_count")
        # Format 1 stored the aggregate confirmed count for each camera.
        stored_source["unique_count"] = 1
    backup.pop("doorway_checkpoint")

    target = EstablishmentRegistry(str(tmp_path / "target"), "park")
    assert target.repository.camera_unique_count(1, TODAY) == 0  # Prime the live figure cache.
    _restore(target, backup)
    assert target.repository.today_balance(NOW) == 0
    assert target.repository.camera_unique_count(1, TODAY) == 1
    assert target.repository.camera_unique_count(2, TODAY) == 0
    assert daily_summaries(target)[TODAY][0][DEDUP_RESTARTED_KEY] is True


def test_checkpoint_restore_rolls_back_at_commit(tmp_path: Path) -> None:
    source = EstablishmentRegistry(str(tmp_path / "source"), "park")
    _movement(source, "entry", 1, NOW, "entry")
    backup = export_local_backup(source.database, NOW)
    target = EstablishmentRegistry(str(tmp_path / "target"), "park")
    assert target.repository.today_balance(NOW) == 0
    connect = sqlite3.connect

    class FailingCommit(sqlite3.Connection):
        def commit(self) -> None:
            if self.total_changes:
                [metrics] = self.execute(
                    "select metrics_json from establishment_daily_summaries"
                ).fetchone()
                assert json.loads(metrics)[DOORWAY_CHECKPOINT_KEY]["balance"] == 1
                [revision] = self.execute(
                    "select server_revision from server_backup_state"
                ).fetchone()
                assert revision == 1
                raise sqlite3.OperationalError("injected commit failure")
            super().commit()

    def failing_connect(*args: Any, **kwargs: Any) -> sqlite3.Connection:
        return connect(*args, **kwargs, factory=FailingCommit)

    with (
        patch("app.storage.local_database.sqlite3.connect", side_effect=failing_connect),
        pytest.raises(sqlite3.OperationalError, match="commit failure"),
    ):
        _restore(target, backup)
    assert target.repository.today_balance(NOW) == 0
    assert local_data_is_empty(target.database)
    assert backup_state(target.database)["server_revision"] is None
    assert _restore(target, backup)["restored"] is True
    assert target.repository.today_balance(NOW) == 1


def test_a_failed_restore_leaves_nothing_behind_and_can_be_retried(tmp_path: Path) -> None:
    original = EstablishmentRegistry(str(tmp_path / "original"), "park")
    prepare(original, "November 2026")
    CameraRepository(original.database).replace_profiles([_profile(1)])
    _insert_submission(original, "REP-OCT", "SUB-OCT", "October 2026")
    backup = export_local_backup(original.database, NOW)

    restored = EstablishmentRegistry(str(tmp_path / "restored"), "park")
    write_state = local_backup_repository._write_state
    calls: list[int] = []

    def fail_after_the_camera_write(*args: Any, **kwargs: Any) -> None:
        calls.append(1)
        # The cameras were written in this transaction before the failure.
        assert CameraRepository(restored.database).list_profiles()
        raise sqlite3.OperationalError("disk I/O error")

    with (
        patch.object(local_backup_repository, "_write_state", fail_after_the_camera_write),
        pytest.raises(sqlite3.OperationalError),
    ):
        _restore(restored, backup)

    assert calls == [1]
    assert local_data_is_empty(restored.database)
    assert backup_state(restored.database) == {"reconciled": False, "server_revision": None}

    assert local_backup_repository._write_state is write_state
    result = _restore(restored, backup)

    assert result["restored"] is True
    assert (result["days"], result["submissions"], result["cameras"]) == (16, 1, 1)
    assert [camera["id"] for camera in CameraRepository(restored.database).list_profiles()] == [1]


def test_a_restore_after_local_edits_merges_and_keeps_what_was_set_up_here(
    tmp_path: Path,
) -> None:
    """Recovery failed or was slow, and the user set up a camera and counted meanwhile."""
    original = EstablishmentRegistry(str(tmp_path / "original"), "park")
    prepare(original, "November 2026")
    CameraRepository(original.database).replace_profiles([_profile(1), _profile(2)])
    ReportDraftRepository(original.database).save(
        "period:November 2026", "November 2026", {"origins": {"2026-11-02": {"foreign": 3}}}
    )
    backup = export_local_backup(original.database, NOW)
    backed_up = daily_summaries(original)

    fresh = EstablishmentRegistry(str(tmp_path / "fresh"), "park")
    later = NOW + timedelta(hours=1)
    # A different camera saved here with the ID the backup also uses, and today's counts.
    local_camera = {**_profile(7), "id": 1, "name": "Set up while offline"}
    CameraRepository(fresh.database).replace_profiles([local_camera])
    prepare(fresh, "November 2026", now=later)
    counted_here = daily_summaries(fresh)[TODAY][0]
    assert backup_state(fresh.database)["reconciled"] is False

    result = _restore(fresh, backup, now=later)

    assert result["restored"] is True
    cameras = {
        camera["name"]: camera for camera in CameraRepository(fresh.database).list_profiles()
    }
    assert cameras["Set up while offline"]["id"] == 1
    assert cameras["Set up while offline"]["status"] == local_camera["status"]
    assert {cameras["Camera 1"]["id"], cameras["Camera 2"]["id"]} == {2, 3}
    assert cameras["Camera 1"]["status"] == "untested"
    today = daily_summaries(fresh)[TODAY][0]
    assert today["entries"] == counted_here["entries"] + backed_up[TODAY][0]["entries"]
    assert (
        daily_summaries(fresh)["2026-11-15"][0]["entries"]
        == (backed_up["2026-11-15"][0]["entries"])
    )
    assert ReportDraftRepository(fresh.database).get("period:November 2026") is not None

    # The same server revision is never merged twice.
    again = _restore(fresh, backup, expected=1, revision=1, now=later)
    assert again["restored"] is False
    assert daily_summaries(fresh)[TODAY][0]["entries"] == today["entries"]


def test_restore_refuses_a_stale_recovery_state(tmp_path: Path) -> None:
    service = EstablishmentRegistry(str(tmp_path), "park")
    record_server_revision(service.database, expected_revision=None, server_revision=3, now=NOW)

    with pytest.raises(BackupStateChangedError):
        _restore(service, {"days": [], "drafts": []}, expected=None, revision=4)
    with pytest.raises(BackupStateChangedError):
        record_server_revision(service.database, expected_revision=None, server_revision=5, now=NOW)

    assert backup_state(service.database) == {"reconciled": True, "server_revision": 3}


def test_a_report_submitted_offline_is_restored_ready_to_upload(tmp_path: Path) -> None:
    original = EstablishmentRegistry(str(tmp_path / "original"), "park")
    prepare(original, "October 2026")
    _insert_submission(original, "REP-OCT", "SUB-OCT", "October 2026")
    backup = export_local_backup(original.database, NOW)

    restored = EstablishmentRegistry(str(tmp_path / "restored"), "park")
    result = _restore(restored, backup)

    assert result["submissions"] == 1
    store = LocalDataStore(enterprise_id="park", database=restored.database)
    [submission] = store.list_report_submissions()
    assert submission["report_id"] == "REP-OCT"
    # The original submission ID keeps the retried upload idempotent on the server.
    assert submission["submission_id"] == "SUB-OCT"
    assert submission["sync_status"] == "pending_cloud_sync"
    assert submission["payload"] == {"status": "Submitted", "metrics": {"unique": 90}}
    assert submission["camera_breakdown"][0]["entries"] == 120
    # Who the report names as responsible travels with it through the backup.
    assert backup["submissions"][0]["submitted_by_name"] == "Ana Reyes"
    assert submission["submitted_by_name"] == "Ana Reyes"
    assert submission["submitted_by_position"] == "Front desk officer"
    assert {day[:7] for day in daily_summaries(restored)} == {"2026-10"}
    assert store.mark_report_synced("REP-OCT", "SUB-OCT")


@pytest.mark.parametrize(
    ("brand", "stream_url", "backed_up"),
    [
        ("tapo", "rtsp://192.168.1.21/stream1", "rtsp://192.168.1.21/stream1"),
        (
            "dahua",
            "rtsp://192.168.1.21:554/cam/realmonitor?channel=1&subtype=0",
            "rtsp://192.168.1.21:554/cam/realmonitor?channel=1&subtype=0",
        ),
        (
            "tenda",
            "rtsp://192.168.1.21:554/H264?ch=1&subtype=1",
            "rtsp://192.168.1.21:554/H264?ch=1&subtype=1",
        ),
        # Not one of the brand's presets: the first preset replaces it.
        (
            "dahua",
            "rtsp://192.168.1.21:554/cam/realmonitor?channel=1&subtype=1&token=abc",
            "rtsp://192.168.1.21:554/cam/realmonitor?channel=1&subtype=1",
        ),
        ("custom", "rtsp://192.168.1.21:8554/live?access_token=abc123", "rtsp://192.168.1.21:8554"),
        ("custom", "rtsp://192.168.1.21/k3y-in-path/main", "rtsp://192.168.1.21"),
    ],
)
def test_camera_backups_keep_only_allowlisted_settings(
    brand: str, stream_url: str, backed_up: str
) -> None:
    profile = {
        **_profile(1),
        "cameraBrand": brand,
        "rtsp": stream_url,
        "rtspStream": "stream1" if brand == "tapo" else None,
        "username": "admin",
        "password": "secret",
        "sessionToken": "abc",
        "tracks": [{"track_id": 3}],
        "config": {**_profile(1)["config"], "source": {"stream_url": stream_url}},
    }

    camera = backup_camera_profile(profile)

    assert camera is not None
    assert camera["rtsp"] == backed_up
    assert camera["config"] == _profile(1)["config"]
    assert set(camera) <= {
        "id",
        "name",
        "zone",
        "cameraHost",
        "cameraBrand",
        "connectionProfile",
        "rtspStream",
        "rtsp",
        "processingProfile",
        "confidence",
        "trackingConfidence",
        "reidMode",
        "uniqueCountingMode",
        "analysisMode",
        "openSpace",
        "config",
    }


def test_export_sends_allowlisted_cameras(tmp_path: Path) -> None:
    service = EstablishmentRegistry(str(tmp_path), "park")
    custom = {
        **_profile(1),
        "cameraBrand": "custom",
        "rtsp": "rtsp://192.168.1.21:8554/live?token=abc",
        "rtspStream": None,
    }
    CameraRepository(service.database).replace_profiles([custom])

    [camera] = export_local_backup(service.database, NOW)["cameras"]

    assert camera["rtsp"] == "rtsp://192.168.1.21:8554"
    assert "status" not in camera
    assert "token" not in json.dumps(camera)


class RegistryRestoreTest(unittest.TestCase):
    def setUp(self) -> None:
        summary_worker = patch.object(CameraPipelineRegistry, "_start_summary_worker")
        summary_worker.start()
        self.addCleanup(summary_worker.stop)

    def test_restores_cameras_once_and_only_for_the_bound_enterprise(self) -> None:
        with tempfile.TemporaryDirectory() as directory:
            registry = CameraPipelineRegistry(directory, pipeline_factory=FakePipeline)
            registry.bind_enterprise("park@example.test")
            request: dict[str, Any] = {
                "expected_revision": None,
                "server_revision": 1,
                "days": [],
                "drafts": [],
                "submissions": [],
            }

            with self.assertRaisesRegex(ValueError, "bound to park@example.test"):
                registry.restore_local_backup(
                    enterprise_id="other@example.test", cameras=[], **request
                )
            with self.assertRaisesRegex(ValueError, "bound to park@example.test"):
                registry.record_backup_revision(
                    enterprise_id="other@example.test", expected_revision=None, server_revision=1
                )

            exported = registry.export_local_backup()
            self.assertEqual(exported["enterprise_id"], "park@example.test")
            self.assertEqual(exported["state"], {"reconciled": False, "server_revision": None})
            result = registry.restore_local_backup(
                enterprise_id="park@example.test", cameras=[_profile(1)], **request
            )
            self.assertEqual((result["restored"], result["cameras"]), (True, 1))
            cameras = registry.list_camera_profiles()
            self.assertEqual([camera["status"] for camera in cameras], ["untested"])

            backup = registry.export_local_backup()
            self.assertEqual(backup["state"], {"reconciled": True, "server_revision": 1})
            self.assertEqual([camera["id"] for camera in backup["cameras"]], [1])

            again = registry.restore_local_backup(
                enterprise_id="park@example.test",
                cameras=[_profile(2)],
                **{**request, "expected_revision": 1},
            )
            self.assertFalse(again["restored"])
            self.assertEqual([camera["id"] for camera in registry.list_camera_profiles()], [1])

            saved = registry.record_backup_revision(
                enterprise_id="park@example.test", expected_revision=1, server_revision=2
            )
            self.assertEqual(saved, {"reconciled": True, "server_revision": 2})


def _restore(
    service: EstablishmentRegistry,
    backup: dict[str, Any],
    *,
    expected: int | None = None,
    revision: int = 1,
    now: datetime = NOW,
) -> dict[str, Any]:
    return restore_local_backup(
        service.database,
        expected_revision=expected,
        server_revision=revision,
        days=backup["days"],
        drafts=backup["drafts"],
        submissions=backup.get("submissions", []),
        cameras=backup.get("cameras", []),
        doorway_checkpoint=backup.get("doorway_checkpoint"),
        repository=service.repository,
        now=now,
    )


def _insert_submission(
    service: EstablishmentRegistry, report_id: str, submission_id: str, period: str
) -> None:
    with service.database.connection() as db:
        db.execute(
            "insert into report_submissions (report_id, submission_id, period, submitted_at, "
            "entries, exits, peak_occupancy, unique_count, submitted_by_name, "
            "submitted_by_position, payload_json) "
            "values (?,?,?,?,?,?,?,?,?,?,?)",
            (
                report_id,
                submission_id,
                period,
                NOW.isoformat(),
                120,
                108,
                30,
                90,
                "Ana Reyes",
                "Front desk officer",
                json.dumps({"status": "Submitted", "metrics": {"unique": 90}}),
            ),
        )
        db.execute(
            "insert into report_camera_totals values (?,?,?,?,?,?,?)",
            (report_id, 1, "Camera 1", 120, 108, 30, 90),
        )


def _profile(camera_id: int) -> dict[str, Any]:
    host = f"192.168.1.{20 + camera_id}"
    return {
        "cameraHost": host,
        "confidence": 0.35,
        "config": {
            "reverse": False,
            "roi": {"height": 100, "left": 0, "top": 0, "width": 100},
            "tripwire": 50,
        },
        "id": camera_id,
        "name": f"Camera {camera_id}",
        "processingProfile": "auto",
        "reidMode": "auto",
        "rtsp": f"rtsp://{host}/stream2",
        "rtspStream": "stream2",
        "status": "running",
        "trackingConfidence": 0.15,
        "uniqueCountingMode": "estimated_reid",
        "zone": "Lobby",
    }
