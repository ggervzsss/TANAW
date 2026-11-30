"""Feed numeric observations into a real camera manager without capture threads."""

from __future__ import annotations

import sqlite3
from collections import Counter
from collections.abc import Callable, Iterator
from contextlib import ExitStack, contextmanager
from dataclasses import dataclass
from datetime import UTC, datetime, timedelta
from pathlib import Path
from threading import Event
from types import SimpleNamespace
from typing import Any
from unittest.mock import patch

import numpy as np

from app.camera import camera_manager as camera_module
from app.camera.camera_manager import (
    FAST_REID_QUEUE_SIZE,
    QUALITY_REID_QUEUE_SIZE,
    CameraProcessingManager,
)
from app.camera.frame_renderer import DisplayTrack
from app.camera.models import ProcessingSession
from app.config.camera_config import CameraStartRequest
from app.detection.yolo_detector import TRACKER_LOW_CONFIDENCE, TrackResult
from app.evaluation.replay_queue import (
    FAST_LATENCY_SECONDS,
    FINAL_DRAIN_SECONDS,
    QUALITY_LATENCY_SECONDS,
    ReIdQueueMode,
    ReplayQueue,
)
from app.identity import establishment_registry as establishment_module
from app.reid.async_worker import FAST_REID_WORK_MAX_AGE_SECONDS, QUALITY_REID_WORK_MAX_AGE_SECONDS
from app.reid.person_reid import PersonReIdentifier
from app.storage import local_data_schema, local_database
from app.storage.repositories.establishment_repository import business_date_for

WALL_START = datetime(2026, 1, 15, 2, tzinfo=UTC)
MONOTONIC_START = 1_000.0


def replay_camera_config(
    settings: dict[str, Any], *, desktop_paired_lines: bool = False
) -> CameraStartRequest:
    """Validate replay settings with the same schema as a live camera start."""
    if desktop_paired_lines:
        # getDefaultTripwires(50) and buildCameraStartPayload emit two-point smooth paths.
        settings = {
            **settings,
            "tripwire_position": 0.5,
            "entry_line": _desktop_line(0.42),
            "exit_line": _desktop_line(0.58),
            "paired_line_max_gap_seconds": 18.0,
            "event_cooldown_seconds": 3.6,
            "reverse_direction": False,
        }
    return CameraStartRequest.model_validate(settings)


def _desktop_line(x: float) -> dict[str, Any]:
    points = [{"x": x, "y": 0.12}, {"x": x, "y": 0.88}]
    return {
        "start": points[0],
        "end": points[1],
        "curve": "smooth",
        "points": points,
        "sampled_points": points,
    }


@dataclass
class ReplayClock:
    wall_start: datetime = WALL_START
    start: float = MONOTONIC_START
    now: float = MONOTONIC_START

    def monotonic(self) -> float:
        return self.now

    def wall_at(self, at: float) -> datetime:
        return self.wall_start + timedelta(seconds=at - self.start)

    def wall_now(self, tz: object = None) -> datetime:
        return self.wall_at(self.now)

    @contextmanager
    def activate(self) -> Iterator[None]:
        class ReplayDatetime(datetime):
            pass

        with (
            patch.object(camera_module, "time", SimpleNamespace(monotonic=self.monotonic)),
            patch.object(ReplayDatetime, "now", self.wall_now),
            patch.object(camera_module, "datetime", ReplayDatetime),
        ):
            yield


@contextmanager
def memory_databases(root: Path) -> Iterator[None]:
    """Run the real schema and repositories with private, RAM-only SQLite connections."""
    anchors: dict[Path, sqlite3.Connection] = {}

    def connect(path: Path) -> sqlite3.Connection:
        path = path.resolve()
        if not path.is_relative_to(root.resolve()):
            raise ValueError("Replay attempted to open a database outside its sandbox.")
        uri = f"{path.as_uri()}?mode=memory&cache=shared"
        if path not in anchors:
            anchors[path] = sqlite3.connect(uri, uri=True)
        connection = sqlite3.connect(uri, uri=True)
        connection.execute("pragma temp_store = memory")
        return connection

    sqlite = SimpleNamespace(connect=connect, Row=sqlite3.Row)
    try:
        with (
            patch.object(local_database, "sqlite3", sqlite),
            patch.object(local_data_schema, "sqlite3", sqlite),
        ):
            yield
    finally:
        for connection in anchors.values():
            connection.close()


def interval_summary(timestamps: list[float]) -> dict[str, float | int | None]:
    values = sorted((b - a) * 1_000 for a, b in zip(timestamps, timestamps[1:], strict=False))
    return {
        "count": len(values),
        "p50": values[round((len(values) - 1) * 0.50)] if values else None,
        "p95": values[round((len(values) - 1) * 0.95)] if values else None,
        "max": values[-1] if values else None,
    }


class LiveReplay:
    """A test/evaluation source for the manager's normal per-frame entry point."""

    def __init__(
        self,
        manager: CameraProcessingManager,
        config: CameraStartRequest,
        clock: ReplayClock,
        *,
        processing_fps: float,
        queue_mode: ReIdQueueMode = "sync",
        scope: str = "replay",
        generation: int = 1,
        session_id: int = 1,
        fake_embedding: Callable[[np.ndarray], object] | None = None,
        stack: ExitStack,
        start_at: float | None = None,
    ) -> None:
        self.manager = manager
        self.session = ProcessingSession(session_id, config, Event(), scope)
        self.clock = clock
        self.generation = generation
        self.current: list[TrackResult] = []
        self.events: list[dict[str, int | str]] = []
        self._counting_ids: set[int] | None = (
            set() if config.analysis_mode == "entrance_exit" and config.reid_mode == "off" else None
        )
        self.last_sweep = clock.now
        self.queue_mode = queue_mode
        self.start_at = clock.start if start_at is None else start_at
        registry = manager._establishment_registry
        if registry is not None:
            manager.use_establishment_registry(registry)
        manager._config = config
        manager._configure_reid_locked(config)
        manager._configure_tracking_locked(config)
        manager._counter = manager._configured_counter(config, processing_fps)
        manager._counter.reset()
        manager._reid_outcomes = Counter()
        manager._active_session = self.session
        manager._state.running = True
        self.workers = (
            self._worker(
                manager._reidentifier,
                FAST_REID_QUEUE_SIZE,
                FAST_LATENCY_SECONDS,
                FAST_REID_WORK_MAX_AGE_SECONDS,
            ),
            self._worker(
                manager._quality_reidentifier,
                QUALITY_REID_QUEUE_SIZE,
                QUALITY_LATENCY_SECONDS,
                QUALITY_REID_WORK_MAX_AGE_SECONDS,
            ),
        )
        for threaded_worker in (manager._reid_worker, manager._quality_reid_worker):
            threaded_worker.close()
        # The production worker remains threaded. These adapters implement the same calls.
        manager._reid_worker, manager._quality_reid_worker = self.workers  # type: ignore[assignment]
        for reidentifier, worker in zip(
            (manager._reidentifier, manager._quality_reidentifier), self.workers, strict=True
        ):
            worker.begin_session(session_id)
            if fake_embedding is not None:
                stack.enter_context(patch.object(reidentifier, "embed_crop", fake_embedding))
        stack.enter_context(patch.object(manager._tracker, "track_people", self._tracks))
        if config.analysis_mode == "open_space":
            manager._begin_area(config, scope)
        else:
            persist = manager._persist_count_event

            def record(*args: Any, **kwargs: Any) -> Any:
                _, track, direction, *_ = args
                self.events.append({"track_id": track.track_id, "direction": direction})
                return persist(*args, **kwargs)

            stack.enter_context(patch.object(manager, "_persist_count_event", record))

    def _worker(
        self, reidentifier: PersonReIdentifier, capacity: int, latency: float, max_queue_age: float
    ) -> ReplayQueue:
        return ReplayQueue(
            reidentifier,
            capacity=capacity if self.queue_mode == "live" else 0,
            latency=latency if self.queue_mode == "live" else 0,
            clock=self.clock.monotonic,
            max_queue_age=max_queue_age,
        )

    def _tracks(
        self, frame: np.ndarray, confidence: float, *, captured_at: float
    ) -> list[TrackResult]:
        # Historical post-association caches supply the tracker's original output.
        floor = max(confidence, TRACKER_LOW_CONFIDENCE)
        return [track for track in self.current if track.confidence >= floor]

    def push(
        self,
        timestamp: float,
        image: np.ndarray,
        tracks: list[TrackResult],
        *,
        processing_delay: float = 0,
        captured_wall: datetime | None = None,
    ) -> list[DisplayTrack]:
        at = self.start_at + timestamp
        self.clock.now = at + processing_delay
        for worker in self.workers:
            worker.advance(self.clock.now)
        manager = self.manager
        if self.clock.now - self.last_sweep >= camera_module.PENDING_IDENTITY_SWEEP_SECONDS:
            manager._finalize_pending_identities()
            self.last_sweep = self.clock.now
        manager._stream_generation = self.generation
        self.current = tracks
        self.events.clear()
        config = self.session.config
        displayed = manager._detect_and_count(
            self.session,
            image,
            config.tracking_confidence,
            config.counting_confidence,
            observed_at=at,
            observed_wall=captured_wall or self.clock.wall_at(at),
            generation=self.generation,
        )
        if self._counting_ids is not None:
            self._counting_ids.update(manager._counter.tracks)
        return displayed

    def resolver_fragmentation(self) -> dict[str, int] | None:
        """Report distinct counter IDs and physical resolver decisions with ReID off."""
        if self._counting_ids is None:
            return None
        status = self.manager._counting_track_resolver.status()
        return {
            "stable_counting_tracks": len(self._counting_ids),
            "splits": status["identity_splits"],
            "stitches": status["identity_stitches"],
        }

    def finish(self) -> None:
        manager = self.manager
        is_doorway = self.session.config.analysis_mode == "entrance_exit"
        if self.queue_mode == "live":
            self.clock.now += FINAL_DRAIN_SECONDS
            for worker in self.workers:
                worker.advance(self.clock.now)
        if is_doorway:
            manager._apply_reid_results(self.session, self.clock.now)
            manager._flush_pending_entry_events(self.session, self.clock.now, force=True)
        else:
            # Area applies results only against a real frame's visible tracks.
            manager._finish_area("evaluation_end")
        for worker in self.workers:
            worker.end_session(self.session.session_id)
            worker.close()
        self.clock.now += establishment_module.PROVISIONAL_DECISION_SECONDS + 1
        manager._finalize_pending_identities()

    def unique(self, wall: datetime = WALL_START) -> int:
        registry = self.manager._establishment_registry
        camera_id = self.session.config.camera_id
        assert registry is not None and camera_id is not None
        return registry.repository.camera_day_figures(
            camera_id, business_date_for(wall), self.session.config.analysis_mode
        )["estimated_unique_count"]

    def doorway_balance(self) -> int:
        registry = self.manager._establishment_registry
        assert registry is not None
        return registry.repository.today_balance(self.clock.wall_now())
