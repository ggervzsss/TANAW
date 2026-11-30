"""SQLite and clock failures against the real camera and establishment repositories."""

import sqlite3
from collections.abc import Iterator
from contextlib import ExitStack
from dataclasses import dataclass
from datetime import UTC, datetime, timedelta
from pathlib import Path
from types import SimpleNamespace
from typing import Any
from unittest.mock import patch

import numpy as np
import pytest
from support.cameras import doorway_crossing, processing_session, track_result

from app.camera.camera_manager import CameraProcessingManager
from app.camera.models import (
    CameraStreamUnavailableError,
    DoorwayCrossing,
    PendingEntryEvent,
    ProcessingSession,
)
from app.camera.pipeline_manager import CameraPipelineRegistry
from app.counting.geometry import Centroid
from app.identity.establishment_registry import EstablishmentRegistry
from app.storage.repositories.establishment_repository import EstablishmentRepository
from app.tracking import ResolvedTrack

MIDNIGHT = datetime(2026, 11, 9, 16, 0, tzinfo=UTC)
BEFORE = MIDNIGHT - timedelta(seconds=1)
AFTER = MIDNIGHT + timedelta(seconds=1)
PERSON = np.array([1, 0, 0], dtype=np.float32)
TRACK = ResolvedTrack(
    1, 1, (10, 10, 80, 180), 0.9, Centroid(40, 90), Centroid(40, 90), "tracked", 1.0, "motion"
)


@dataclass
class Clock:
    wall: datetime = BEFORE
    elapsed: float = 1000

    def monotonic(self) -> float:
        return self.elapsed


@pytest.fixture
def registry(tmp_path: Path) -> EstablishmentRegistry:
    return EstablishmentRegistry(str(tmp_path), "park")


@pytest.fixture
def stack() -> Iterator[ExitStack]:
    with ExitStack() as resources:
        yield resources


def _camera(
    registry: EstablishmentRegistry, tmp_path: Path, stack: ExitStack, camera_id: int = 1
) -> tuple[CameraProcessingManager, ProcessingSession]:
    manager = CameraProcessingManager(str(tmp_path), camera_id=camera_id)
    stack.callback(manager.close)
    manager.bind_enterprise("park", restore_session=False)
    manager.use_establishment_registry(registry)
    session = processing_session(camera_id, camera_id=camera_id)
    manager._active_session, manager._config = session, session.config
    return manager, session


def _rows(registry: EstablishmentRegistry, sql: str) -> list[tuple[Any, ...]]:
    with registry.database.connection() as db:
        return [tuple(row) for row in db.execute(sql)]


def _pending(
    manager: CameraProcessingManager, session: ProcessingSession, event_id: str, clock: Clock
) -> PendingEntryEvent:
    crossing = DoorwayCrossing(
        event_id, f"{session.event_scope}:physical:1", clock.elapsed, clock.wall
    )
    pending = manager._prepare_unique_entry(session, TRACK, clock.elapsed, crossing)
    assert isinstance(pending, PendingEntryEvent)
    manager._persist_count_event(session, TRACK, "entry", pending, crossing=crossing)
    return pending


@pytest.mark.parametrize("failing_write", ["append_event", "save_session"])
def test_first_write_failure_reports_the_consumed_crossing(
    tmp_path: Path,
    registry: EstablishmentRegistry,
    stack: ExitStack,
    caplog: pytest.LogCaptureFixture,
    failing_write: str,
) -> None:
    camera, session = _camera(registry, tmp_path, stack)
    clock = Clock()
    frame = np.empty((200, 200, 0), dtype=np.uint8)
    tracks = [[track_result(1, (50, 20, 90, 180))], [track_result(1, (96, 20, 136, 180))]]

    def read_frame(*_args: object) -> tuple[np.ndarray, int, float, int, datetime, int]:
        clock.elapsed += 0.1
        index = 3 - len(tracks)
        return frame, index, clock.elapsed, camera._stream_generation, clock.wall, index

    write = getattr(camera._session_store, failing_write)

    def fail_crossing(payload: dict[str, Any]) -> None:
        if payload.get("status") != "failed":
            raise OSError("write failed")
        write(payload)

    with (
        patch("app.camera.camera_manager.time", SimpleNamespace(monotonic=clock.monotonic)),
        patch("app.camera.camera_manager.crop_track", return_value=None),
        patch.object(camera, "_wait_for_latest_frame", side_effect=read_frame),
        patch.object(camera._tracker, "warmup"),
        patch.object(camera._tracker, "track_people", side_effect=lambda *a, **k: tracks.pop(0)),
        patch.object(session.stop_event, "wait"),
        patch.object(camera._session_store, failing_write, side_effect=fail_crossing),
    ):
        camera._processing_loop(session)
    assert camera._counter.counts.entry == camera._counter.counts.occupancy == 0
    assert camera._state.status == "failed"
    assert camera._state.error and "Unable to persist entry crossing" in camera._state.error
    assert clock.wall.isoformat() in camera._state.error
    assert camera._state.error in caplog.text
    snapshot = camera._session_store.load_session()
    assert snapshot is not None and snapshot["status"] == "failed"
    assert snapshot["counts"]["entry"] == snapshot["counts"]["occupancy"] == 0
    assert not camera._pending_entry_events
    assert not _rows(registry, "select event_id from count_events")
    assert not _rows(registry, "select observation_id from establishment_observations")


@pytest.mark.parametrize("fail_at_commit", [False, True], ids=["identity-write", "commit"])
def test_failed_enrichment_retries_original_event_without_leaking_a_visitor(
    tmp_path: Path, registry: EstablishmentRegistry, stack: ExitStack, fail_at_commit: bool
) -> None:
    camera, session = _camera(registry, tmp_path, stack)
    other, other_session = _camera(registry, tmp_path, stack, camera_id=2)
    clock = Clock()
    pending = _pending(camera, session, "pending", clock)
    key = (session.session_id, pending.crossing.event_id)
    camera._appearance_buffer.record_sample(TRACK.track_id, PERSON, 0.9, clock.elapsed)
    rolled_back: list[str] = []

    def fail_after_gallery_mutation(visitor_id: str) -> None:
        assert camera._pending_entry_events[key] is pending
        rolled_back.append(visitor_id)
        raise sqlite3.OperationalError("injected after gallery mutation")

    def fail_identity_write(*_args: object) -> None:
        [(visitor_id,)] = _rows(registry, "select visitor_id from visitor_identities")
        fail_after_gallery_mutation(visitor_id)

    real_connect = sqlite3.connect

    class FailingCommit(sqlite3.Connection):
        def commit(self) -> None:
            if self.total_changes:
                [(visitor_id,)] = self.execute("select visitor_id from visitor_identities")
                fail_after_gallery_mutation(visitor_id)
            super().commit()

    def connect(*args: Any, **kwargs: Any) -> sqlite3.Connection:
        return real_connect(*args, **kwargs, factory=FailingCommit)

    failure = (
        patch("app.storage.local_database.sqlite3.connect", side_effect=connect)
        if fail_at_commit
        else patch.object(
            camera._session_store, "update_event_identity", side_effect=fail_identity_write
        )
    )
    # Enrichment is late enough to cross midnight and can fail either before or at commit.
    clock.wall = AFTER
    clock.elapsed += 0.5
    with failure:
        camera._flush_pending_entry_events(session, clock.elapsed, force=True)
    assert len(rolled_back) == 1
    assert camera._pending_entry_events[key].crossing == pending.crossing
    assert not _rows(registry, "select visitor_id from visitor_identities")
    assert _rows(registry, "select reid_decision from count_events") == [("pending",)]

    # The second camera commits after the rollback. Its frame is dated before the first
    # crossing, so a retry of that crossing can legitimately reuse this committed identity.
    second_at = BEFORE - timedelta(minutes=1)
    second = doorway_crossing("second", observed_wall=second_at)
    for offset in range(3):
        other._appearance_buffer.record_sample(
            TRACK.track_id, PERSON, 0.9, clock.elapsed + offset / 10
        )
    decision = other._prepare_unique_entry(other_session, TRACK, clock.elapsed, second)
    assert not isinstance(decision, PendingEntryEvent)
    saved = other._persist_count_event(other_session, TRACK, "entry", decision, crossing=second)
    assert saved is not None and saved.visitor_id and saved.visitor_id not in rolled_back
    assert _rows(registry, "select visitor_id from visitor_identities") == [(saved.visitor_id,)]

    camera._flush_pending_entry_events(session, clock.elapsed + 0.1)
    camera._flush_pending_entry_events(session, clock.elapsed + 0.2)
    assert not camera._pending_entry_events
    assert _rows(
        registry, "select event_id,recorded_at,visitor_id from count_events order by id"
    ) == [
        ("pending", pending.crossing.observed_wall.isoformat(), saved.visitor_id),
        ("second", second_at.isoformat(), saved.visitor_id),
    ]
    assert _rows(registry, "select count(*) from visitor_identities") == [(1,)]


@pytest.mark.parametrize("interrupted", [False, True], ids=["stop", "restart"])
def test_pending_commit_has_a_scoped_terminal_outcome(
    tmp_path: Path, registry: EstablishmentRegistry, stack: ExitStack, interrupted: bool
) -> None:
    camera, session = _camera(registry, tmp_path, stack)
    other, other_session = _camera(registry, tmp_path, stack, camera_id=2)
    clock = Clock()
    _pending(camera, session, "pending", clock)
    _pending(other, other_session, "other", clock)

    if interrupted:
        # Only the SQLite commit survives a process interruption.
        camera._active_session = None
        camera._pending_entry_events.clear()
        camera.close()
        restarted, _session = _camera(EstablishmentRegistry(str(tmp_path), "park"), tmp_path, stack)
        restarted._active_session = None
        with (
            patch.object(
                restarted, "_validate_config_stream", return_value=(False, "test offline")
            ),
            pytest.raises(CameraStreamUnavailableError, match="test offline"),
        ):
            restarted.start(session.config)
    else:
        with patch.object(camera._session_store, "update_event_identity", side_effect=OSError):
            camera.stop()
        assert not camera._pending_entry_events

    assert _rows(
        registry,
        "select event_id,recorded_at,reid_decision,is_unique_entry from count_events order by id",
    ) == [
        ("pending", BEFORE.isoformat(), "degraded_pending", 1),
        ("other", BEFORE.isoformat(), "pending", 0),
    ]
    assert not _rows(registry, "select visitor_id from visitor_identities")


def test_stopping_without_appearance_settles_the_pending_entry(
    tmp_path: Path, registry: EstablishmentRegistry, stack: ExitStack
) -> None:
    camera, session = _camera(registry, tmp_path, stack)
    _pending(camera, session, "pending", Clock())
    camera.stop()

    assert not camera._pending_entry_events
    assert _rows(registry, "select reid_decision,identity_confidence from count_events") == [
        ("unidentified", "degraded")
    ]


def test_already_settled_entry_cannot_learn_from_a_late_retry(
    tmp_path: Path, registry: EstablishmentRegistry, stack: ExitStack
) -> None:
    camera, session = _camera(registry, tmp_path, stack)
    clock = Clock()
    _pending(camera, session, "pending", clock)
    assert camera._session_store.finalize_pending_entries() == 1
    camera._appearance_buffer.record_sample(TRACK.track_id, PERSON, 0.9, clock.elapsed)
    camera._flush_pending_entry_events(session, clock.elapsed, force=True)

    assert not camera._pending_entry_events
    assert _rows(registry, "select reid_decision from count_events") == [("degraded_pending",)]
    assert not _rows(registry, "select visitor_id from visitor_identities")


def test_service_restart_recovers_pending_entries_before_any_camera_starts(
    tmp_path: Path, registry: EstablishmentRegistry, stack: ExitStack
) -> None:
    camera, session = _camera(registry, tmp_path, stack)
    _pending(camera, session, "pending", Clock())
    camera._active_session = None
    camera._pending_entry_events.clear()
    camera.close()

    pipelines = CameraPipelineRegistry(str(tmp_path))
    stack.callback(pipelines.close)
    pipelines.bind_enterprise("park")
    assert pipelines.camera_states()["active_camera_count"] == 0
    assert _rows(registry, "select reid_decision,identity_confidence from count_events") == [
        ("degraded_pending", "degraded")
    ]


def test_doorway_refresh_survives_a_backward_step_across_midnight(
    registry: EstablishmentRegistry, monkeypatch: pytest.MonkeyPatch
) -> None:
    clock = Clock(wall=AFTER)
    monkeypatch.setattr("app.identity.establishment_registry.monotonic", clock.monotonic)
    registry.observe(
        observation_id="entry",
        camera_id=1,
        track_key="track",
        analysis_mode="entrance_exit",
        kind="entry",
        qualified=True,
        first_at=clock.wall,
        observed_at=clock.wall,
    )

    def refresh(embedding: np.ndarray = PERSON) -> None:
        registry.refresh_track(
            camera_id=1,
            track_key="track",
            observed_at=clock.wall,
            embedding=embedding,
            model_name="test",
        )

    # Start the throttle with usable-looking but invalid evidence.
    with patch.object(registry, "observe", wraps=registry.observe) as observe:
        refresh(np.zeros_like(PERSON))
        assert observe.call_count == 1
        clock.wall -= timedelta(minutes=15)
        clock.elapsed += 0.5
        refresh()
        assert observe.call_count == 1
        clock.elapsed += 0.5
        refresh()
        assert observe.call_count == 2
        assert observe.call_args.kwargs["observed_at"] == AFTER
    assert _rows(
        registry, "select business_date,first_at,last_at from establishment_observations"
    ) == [("2026-11-10", AFTER.isoformat(), AFTER.isoformat())]
    assert _rows(registry, "select count(*) from visitor_identities") == [(1,)]


def test_checkpoints_leave_a_gap_after_a_backward_step_or_restart(
    registry: EstablishmentRegistry, monkeypatch: pytest.MonkeyPatch
) -> None:
    clock = Clock()
    monkeypatch.setattr(
        "app.storage.repositories.establishment_repository.monotonic", clock.monotonic
    )
    repo = registry.repository

    def checkpoint(repository: EstablishmentRepository, occupancy: int) -> None:
        repository.checkpoint_occupancy({"occupancy": occupancy, "state": "estimated"}, clock.wall)

    checkpoint(repo, 3)
    clock.wall = AFTER
    clock.elapsed += 2
    checkpoint(repo, 3)
    clock.wall -= timedelta(minutes=15)
    clock.elapsed += 1
    checkpoint(repo, 99)
    clock.wall = AFTER
    clock.elapsed += 900
    checkpoint(repo, 99)
    clock.wall += timedelta(seconds=1)
    clock.elapsed += 1
    checkpoint(repo, 4)
    clock.wall += timedelta(seconds=1)
    clock.elapsed += 1
    checkpoint(repo, 4)
    clock.wall += timedelta(seconds=1)
    clock.elapsed += 1
    checkpoint(EstablishmentRepository(registry.database), 5)

    assert _rows(
        registry,
        "select start_at,end_at,occupancy from establishment_occupancy_intervals order by interval_id",
    ) == [
        (BEFORE.isoformat(), AFTER.isoformat(), 3),
        ((AFTER + timedelta(seconds=1)).isoformat(), (AFTER + timedelta(seconds=2)).isoformat(), 4),
        (clock.wall.isoformat(), clock.wall.isoformat(), 5),
    ]


@pytest.mark.parametrize("tied", [False, True])
@pytest.mark.parametrize("reverse_commit_order", [False, True])
def test_capture_order_and_tied_entries_precede_exits_independent_of_camera_commit_order(
    tmp_path: Path,
    registry: EstablishmentRegistry,
    stack: ExitStack,
    tied: bool,
    reverse_commit_order: bool,
) -> None:
    first, first_session = _camera(registry, tmp_path, stack)
    second, second_session = _camera(registry, tmp_path, stack, camera_id=2)
    exit_at = BEFORE if tied else BEFORE + timedelta(milliseconds=500)
    writes = [
        (first, first_session, "entry", BEFORE),
        (second, second_session, "exit", exit_at),
    ]
    if reverse_commit_order:
        writes.reverse()
    for camera, session, direction, captured_at in writes:
        crossing = doorway_crossing(direction, observed_wall=captured_at)
        camera._persist_count_event(session, TRACK, direction, crossing=crossing)

    # These reads exercise the cache as time changes with no database writes between them.
    repo = registry.repository
    assert repo.today_balance(BEFORE - timedelta(milliseconds=1)) == 0
    assert repo.today_balance(BEFORE) == (0 if tied else 1)
    assert repo.today_balance(exit_at) == 0
    assert repo.today_balance(BEFORE) == (0 if tied else 1)
    assert repo.today_balance(BEFORE - timedelta(milliseconds=1)) == 0
    assert repo.today_balance(AFTER) == 0
    assert first._session_store.enterprise_occupancy() == int(reverse_commit_order)
