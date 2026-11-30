"""The 1 Hz occupancy checkpoint records intervals; summaries are rebuilt off that path."""

import json
import threading
from datetime import UTC, datetime, timedelta
from pathlib import Path
from typing import Any
from unittest.mock import patch

import pytest

import app.storage.repositories.establishment_repository as establishment
from app.storage.local_database import LocalDatabase
from app.storage.repositories.establishment_repository import EstablishmentRepository

# 10:00 Asia/Manila on 2026-11-10.
MORNING = datetime(2026, 11, 10, 2, 0, tzinfo=UTC)
TODAY, YESTERDAY = "2026-11-10", "2026-11-09"


def _snapshot(occupancy: int) -> dict[str, Any]:
    return {
        "enterprise_id": "park",
        "occupancy": occupancy,
        "partial_occupancy": occupancy,
        "state": "estimated",
        "contributions": [],
        "missing_camera_ids": [],
        "movement_available": True,
        "identification_available": False,
        "measurement_sources": [],
    }


def _repository(tmp_path: Path) -> EstablishmentRepository:
    return EstablishmentRepository(LocalDatabase(str(tmp_path), "park"))


def _summary_row(repository: EstablishmentRepository, day: str) -> dict[str, Any] | None:
    with repository.database.connection() as db:
        row = db.execute(
            "select metrics_json from establishment_daily_summaries where business_date=?",
            (day,),
        ).fetchone()
    return json.loads(row[0]) if row is not None else None


def _dirty(repository: EstablishmentRepository) -> set[str]:
    with repository.database.connection() as db:
        return {row[0] for row in db.execute("select business_date from establishment_dirty_days")}


def _day_range(day: str) -> tuple[datetime, datetime]:
    begin, end = establishment.day_bounds(day)
    return datetime.fromisoformat(begin), datetime.fromisoformat(end)


def test_checkpoint_records_the_interval_without_rebuilding_the_day(tmp_path: Path) -> None:
    repository = _repository(tmp_path)
    with patch.object(repository, "rebuild_day", wraps=repository.rebuild_day) as rebuild:
        for second in range(5):
            repository.checkpoint_occupancy(_snapshot(4), MORNING + timedelta(seconds=second))
        assert rebuild.call_count == 0
    with repository.database.connection() as db:
        assert db.execute("select count(*) from establishment_occupancy_intervals").fetchone()[0]

    # A report read rebuilds the day and sees the peak the checkpoints recorded.
    report = repository.summary(*_day_range(TODAY))
    assert report["days"][0]["peak_occupancy"] == 4


def test_live_reads_rebuild_interval_only_changes_at_a_bounded_rate(tmp_path: Path) -> None:
    repository = _repository(tmp_path)
    repository.checkpoint_occupancy(_snapshot(2), MORNING)
    assert repository.rebuild_changed_days(fresh=False) == 1  # never rebuilt yet: due now

    repository.checkpoint_occupancy(_snapshot(7), MORNING + timedelta(seconds=10))
    # Within the interval window a live read keeps the recent summary...
    assert repository.rebuild_changed_days(fresh=False) == 0
    assert (_summary_row(repository, TODAY) or {})["peak_occupancy"] == 2
    # ...but a fresh read (reports, exports) always rebuilds.
    assert repository.rebuild_changed_days() == 1
    assert (_summary_row(repository, TODAY) or {})["peak_occupancy"] == 7


def test_an_observation_change_is_rebuilt_even_for_live_reads(tmp_path: Path) -> None:
    repository = _repository(tmp_path)
    repository.checkpoint_occupancy(_snapshot(2), MORNING)
    repository.rebuild_changed_days(fresh=False)
    repository.mark_day_changed(TODAY, MORNING + timedelta(seconds=1))
    assert repository.rebuild_changed_days(fresh=False) == 1


def test_an_interval_across_midnight_marks_both_days(tmp_path: Path) -> None:
    repository = _repository(tmp_path)
    before_midnight = datetime(2026, 11, 9, 15, 59, 58, tzinfo=UTC)
    repository.checkpoint_occupancy(_snapshot(3), before_midnight)
    repository.rebuild_changed_days()
    repository.checkpoint_occupancy(_snapshot(3), before_midnight + timedelta(seconds=4))

    assert _dirty(repository) == {YESTERDAY, TODAY}


def test_a_failed_rebuild_keeps_every_days_work(tmp_path: Path) -> None:
    repository = _repository(tmp_path)
    before_midnight = datetime(2026, 11, 9, 15, 59, 58, tzinfo=UTC)
    repository.checkpoint_occupancy(_snapshot(3), before_midnight)
    repository.checkpoint_occupancy(_snapshot(3), before_midnight + timedelta(seconds=4))
    original = repository.rebuild_day

    def fail_second_day(day: str, now: datetime) -> dict[str, Any]:
        if day == TODAY:
            raise RuntimeError("disk full")
        return original(day, now)

    with (
        patch.object(repository, "rebuild_day", side_effect=fail_second_day),
        pytest.raises(RuntimeError),
    ):
        repository.rebuild_changed_days()
    # Both days were rolled back together, so both are still pending.
    assert _dirty(repository) == {YESTERDAY, TODAY}
    assert repository.rebuild_changed_days() == 2
    assert _summary_row(repository, TODAY) is not None and _dirty(repository) == set()


def test_a_rejected_outer_transaction_keeps_the_marks(tmp_path: Path) -> None:
    repository = _repository(tmp_path)
    repository.checkpoint_occupancy(_snapshot(8), MORNING)
    # A report submission rebuilds inside its own transaction, then fails validation.
    with pytest.raises(ValueError), repository.database.transaction():
        repository.rebuild_changed_days()
        raise ValueError("snapshot version changed")
    assert _dirty(repository) == {TODAY}
    assert repository.summary(*_day_range(TODAY))["days"][0]["peak_occupancy"] == 8


def test_a_mark_rolls_back_with_its_inputs(tmp_path: Path) -> None:
    repository = _repository(tmp_path)
    with pytest.raises(RuntimeError), repository.database.transaction():
        repository.mark_day_changed(TODAY, MORNING)
        raise RuntimeError("observation write failed")
    assert _dirty(repository) == set()


def test_a_fresh_reader_waits_for_a_rebuild_that_has_not_committed(tmp_path: Path) -> None:
    repository = _repository(tmp_path)
    repository.checkpoint_occupancy(_snapshot(3), MORNING)
    repository.rebuild_changed_days()
    repository.checkpoint_occupancy(_snapshot(8), MORNING + timedelta(seconds=10))
    rebuilt, release = threading.Event(), threading.Event()

    def rebuild_then_pause() -> None:
        with repository.database.transaction():
            repository.rebuild_changed_days()
            rebuilt.set()
            release.wait(5)  # rebuilt but not yet committed

    writer = threading.Thread(target=rebuild_then_pause)
    writer.start()
    assert rebuilt.wait(5)
    result: dict[str, Any] = {}
    reader = threading.Thread(
        target=lambda: result.update(_repository(tmp_path).summary(*_day_range(TODAY)))
    )
    reader.start()
    reader.join(0.3)
    assert reader.is_alive()  # waiting for the writer, not reading the old summary
    release.set()
    writer.join(5)
    reader.join(5)
    assert result["days"][0]["peak_occupancy"] == 8


def test_a_report_read_waits_for_a_rebuild_in_progress(tmp_path: Path) -> None:
    repository = _repository(tmp_path)
    repository.checkpoint_occupancy(_snapshot(5), MORNING)
    started, release = threading.Event(), threading.Event()
    original = repository.rebuild_day

    def slow_rebuild(day: str, now: datetime) -> dict[str, Any]:
        started.set()
        release.wait(5)
        return original(day, now)

    with patch.object(repository, "rebuild_day", slow_rebuild):
        background = threading.Thread(target=repository.rebuild_changed_days)
        background.start()
        assert started.wait(5)
        # Nothing is pending any more, but the rebuild has not finished: the reader waits.
        reader = _repository(tmp_path)
        result: dict[str, Any] = {}
        reading = threading.Thread(target=lambda: result.update(reader.summary(*_day_range(TODAY))))
        reading.start()
        reading.join(0.3)
        assert reading.is_alive()
        release.set()
        background.join(5)
        reading.join(5)
    assert result["days"][0]["peak_occupancy"] == 5


def test_pending_work_survives_a_restart_and_is_rebuilt_before_finalizing(
    tmp_path: Path,
) -> None:
    repository = _repository(tmp_path)
    repository.checkpoint_occupancy(_snapshot(3), MORNING)
    repository.rebuild_changed_days()
    repository.checkpoint_occupancy(_snapshot(8), MORNING + timedelta(seconds=10))
    # The service stopped before the worker rebuilt the day. The next morning a fresh
    # repository runs startup cleanup, which finalizes yesterday after rebuilding it.
    restarted = _repository(tmp_path)
    restarted.cleanup(MORNING + timedelta(days=1))

    with restarted.database.connection() as db:
        row = db.execute(
            "select metrics_json,finalized from establishment_daily_summaries "
            "where business_date=?",
            (TODAY,),
        ).fetchone()
        days = {r[0] for r in db.execute("select business_date from establishment_daily_summaries")}
    assert json.loads(row[0])["peak_occupancy"] == 8 and row[1] == 1
    # Recovery creates summaries only for days with evidence.
    assert days == {TODAY}


def test_restore_never_finalizes_a_server_day_over_pending_local_inputs(tmp_path: Path) -> None:
    from support.cameras import FakePipeline

    from app.camera.pipeline_manager import CameraPipelineRegistry

    with patch.object(CameraPipelineRegistry, "_start_summary_worker"):
        registry = CameraPipelineRegistry(str(tmp_path), pipeline_factory=FakePipeline)
        registry.bind_enterprise("park")
        repository = registry.establishment_repository()
        yesterday_noon = datetime.now(UTC) - timedelta(days=1)
        day = establishment.business_date_for(yesterday_noon)
        # Local inputs for a past day were committed; its first rebuild is still pending.
        repository.checkpoint_occupancy(_snapshot(8), yesterday_noon)
        server_day = {
            "business_date": day,
            "finalized": True,
            "metrics": {"business_date": day, "peak_occupancy": 3, "entries": 0, "exits": 0},
        }
        registry.restore_local_backup(
            enterprise_id="park",
            expected_revision=None,
            server_revision=1,
            days=[server_day],
            drafts=[],
            submissions=[],
            cameras=[],
        )
        assert (_summary_row(repository, day) or {})["peak_occupancy"] == 8
        registry.close()


def test_a_report_period_reads_a_fresh_summary() -> None:
    from types import SimpleNamespace

    from app.api.establishment import establishment_summary

    calls: list[bool] = []

    class Registry:
        def establishment_summary(self, start: datetime, end: datetime, *, fresh: bool) -> dict:
            calls.append(fresh)
            return {}

    request: Any = SimpleNamespace()
    with patch("app.api.establishment.registry", lambda _request: Registry()):
        establishment_summary(request, period="November 2026")
        establishment_summary(request)
    assert calls == [True, False]
