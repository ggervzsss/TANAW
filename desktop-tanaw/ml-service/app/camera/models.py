import threading
from dataclasses import dataclass, field
from datetime import datetime

import numpy as np

from app.camera.frame_renderer import DisplayTrack, NormalizedPath
from app.config.camera_config import CameraStartRequest, RegionOfInterest
from app.reid.appearance_buffer import AppearanceSample
from app.tracking import ResolvedTrack


class CameraStreamUnavailableError(ValueError):
    pass


@dataclass(slots=True)
class RuntimeState:
    running: bool = False
    status: str = "stopped"
    error: str | None = None


DisplayFrameSnapshot = tuple[
    np.ndarray,
    int,
    list[DisplayTrack],
    float,
    NormalizedPath | None,
    NormalizedPath | None,
    RegionOfInterest,
    bool,
    int,
    int,
    int,
    int,
]


@dataclass(slots=True)
class ProcessingSession:
    session_id: int
    config: CameraStartRequest
    stop_event: threading.Event
    event_scope: str


@dataclass(frozen=True, slots=True)
class DoorwayCrossing:
    event_id: str
    track_key: str
    captured_at: float
    observed_wall: datetime


@dataclass(slots=True)
class DoorwayEvidenceBank:
    frame: int
    sequence_frame: int | None
    stream_generation: int
    samples: list[AppearanceSample] = field(default_factory=list)


@dataclass(frozen=True, slots=True)
class PendingEntryEvent:
    crossing: DoorwayCrossing
    session_id: int
    track: ResolvedTrack
    evidence_track_id: int
    expires_at: float
    doorway_bank: tuple[int, int] | None = None
    retrying: bool = False
