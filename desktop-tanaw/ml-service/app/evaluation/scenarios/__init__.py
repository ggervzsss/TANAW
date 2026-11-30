"""Synthetic inputs and clocks for the desktop ML evidence suite."""

from contextlib import ExitStack
from dataclasses import dataclass
from datetime import datetime
from pathlib import Path
from typing import Any

import numpy as np

from app.camera.camera_manager import CameraProcessingManager
from app.camera.frame_renderer import DisplayTrack
from app.config.camera_config import CameraStartRequest
from app.counting.geometry import Centroid
from app.detection.yolo_detector import TrackResult
from app.evaluation.detection_association import DetectionAssociation
from app.evaluation.live_replay import WALL_START, LiveReplay, ReplayClock, memory_databases
from app.evaluation.raw_detection_cache import RawDetectionFrame
from app.evaluation.replay_queue import ReIdQueueMode
from app.identity.establishment_registry import EstablishmentRegistry
from app.reid.person_reid import EmbeddingResult
from app.storage.repositories.establishment_repository import business_date_for


@dataclass(frozen=True)
class Figures:
    entries: int
    exits: int
    occupancy: int
    unique_visitors: int


@dataclass(frozen=True)
class Person:
    source_id: int
    x: int
    y: int = 120
    appearance: int = 1
    confidence: float = 0.9
    width: int = 34
    height: int = 108

    def track(self) -> TrackResult:
        point = Centroid(self.x, self.y)
        return TrackResult(
            self.source_id,
            (
                self.x - self.width // 2,
                self.y - self.height // 2,
                self.x + self.width // 2,
                self.y + self.height // 2,
            ),
            self.confidence,
            point,
            point,
        )


def _path(x: float) -> dict[str, Any]:
    return {"start": {"x": x, "y": 0}, "end": {"x": x, "y": 1}}


def camera_request(
    camera_id: int = 1, *, area: bool = False, **settings: Any
) -> CameraStartRequest:
    geometry = (
        {
            "analysis_mode": "open_space",
            "open_space": {
                "polygon": [
                    {"x": 0.02, "y": 0.02},
                    {"x": 0.98, "y": 0.02},
                    {"x": 0.98, "y": 0.98},
                    {"x": 0.02, "y": 0.98},
                ],
            },
        }
        if area
        else {"exit_line": _path(0.40), "entry_line": _path(0.60)}
    )
    return CameraStartRequest.model_validate(
        {
            **geometry,
            "camera_id": camera_id,
            "stream_url": f"rtsp://192.0.2.{camera_id}/stream2",
            "reid_mode": "off",
            "roi": {"left": 0, "top": 0, "width": 1, "height": 1},
            **settings,
        }
    )


class Simulation:
    def __init__(
        self,
        root: Path,
        stack: ExitStack,
        *,
        width: int = 240,
        height: int = 240,
        clock: ReplayClock | None = None,
        vectors: dict[int, np.ndarray] | None = None,
    ) -> None:
        self.root = root
        self.stack = stack
        self.clock = clock or ReplayClock()
        self.width, self.height = width, height
        self.vectors = vectors or {}
        self.cameras: dict[int, LiveReplay] = {}
        self.registry = EstablishmentRegistry(str(root), "synthetic")
        stack.enter_context(memory_databases(root))
        stack.enter_context(self.clock.activate())

    def start(
        self,
        config: CameraStartRequest,
        *,
        scope: str | None = None,
        queue: ReIdQueueMode = "sync",
        fps: float = 3.0,
    ) -> LiveReplay:
        camera_id = config.camera_id
        assert camera_id is not None
        camera = CameraProcessingManager(str(self.root), camera_id=camera_id)
        self.stack.callback(camera.close)
        camera.bind_enterprise("synthetic", restore_session=False)
        camera.use_establishment_registry(self.registry)
        previous = self.cameras.get(camera_id)
        session_id = previous.session.session_id + 1 if previous is not None else 1
        driver = LiveReplay(
            camera,
            config,
            self.clock,
            processing_fps=fps,
            queue_mode=queue,
            scope=scope or f"camera-{camera_id}-run-{session_id}",
            session_id=session_id,
            fake_embedding=self._embed,
            stack=self.stack,
        )
        self.cameras[camera_id] = driver
        return driver

    def _embed(self, crop: np.ndarray) -> EmbeddingResult | None:
        appearance = int(np.median(crop[:, :, 0]))
        if appearance == 0:
            return None
        vector = self.vectors.get(appearance)
        if vector is None:
            vector = np.zeros(64, dtype=np.float32)
            vector[appearance - 1] = 1
        return EmbeddingResult(vector, 0.0)

    def frame(
        self,
        timestamp: float,
        *people: Person,
        camera_id: int = 1,
        processing_delay: float = 0,
        wall: datetime | None = None,
        association: DetectionAssociation | None = None,
    ) -> list[DisplayTrack]:
        image = np.zeros((self.height, self.width, 3), dtype=np.uint8)
        tracks = [person.track() for person in people]
        for person, track in zip(people, tracks, strict=True):
            x1, y1, x2, y2 = track.bbox
            image[max(0, y1) : y2, max(0, x1) : x2, 0] = person.appearance
        camera = self.cameras[camera_id]
        if association is not None:
            raw = RawDetectionFrame(
                camera.manager._counter.frame_index,
                timestamp,
                self.width,
                self.height,
                tuple((*t.bbox, t.confidence, 0.0) for t in tracks),
            )
            tracks, _ = association.update(raw, camera.session.config.tracking_confidence)
        return camera.push(
            timestamp, image, tracks, processing_delay=processing_delay, captured_wall=wall
        )

    def figures(self, *, wall: datetime = WALL_START) -> Figures:
        repository = self.registry.repository
        day = repository.rebuild_day(business_date_for(wall), wall)
        presence = 0
        for camera in self.cameras.values():
            if camera.session.config.analysis_mode == "open_space":
                tracker = camera.manager._area_tracker
                assert tracker is not None
                presence += tracker.snapshot()["presence"] or 0
        return Figures(
            int(day["entries"] or 0),
            int(day["exits"] or 0),
            repository.today_balance(wall) + presence,
            int(day["unique_count"]),
        )

    def enter(self, start: float, source: int, *, appearance: int = 1, camera_id: int = 1) -> None:
        for index, x in enumerate((62, 68, 74, 80, 120, 160, 165, 170, 175, 180)):
            self.frame(
                start + index * 0.5, Person(source, x, appearance=appearance), camera_id=camera_id
            )

    def leave(self, start: float, source: int, *, camera_id: int = 1) -> None:
        for index, x in enumerate((165, 140, 120, 80)):
            self.frame(start + index * 0.5, Person(source, x), camera_id=camera_id)
        self.frame(start + 2, camera_id=camera_id)


def settle_doorway(replay: LiveReplay, at: float) -> None:
    replay.clock.now = replay.clock.start + at
    replay.manager._apply_reid_results(replay.session, replay.clock.now)
    replay.manager._flush_pending_entry_events(replay.session, replay.clock.now, force=True)
    replay.manager._finalize_pending_identities()
