import threading
from dataclasses import dataclass
from datetime import datetime

import numpy as np

from app.camera.frame_renderer import DisplayTrack, NormalizedPath
from app.config.camera_config import CameraStartRequest, RegionOfInterest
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
class PendingEntryEvent:
    event_id: str
    session_id: int
    track: ResolvedTrack
    direction: str
    created_at: float
    expires_at: float
    # When the crossing's frame was received; the entry is dated by it, however late it settles.
    observed_wall: datetime | None = None
