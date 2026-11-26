import logging
import os
import threading
import time
from collections import deque
from collections.abc import Callable
from contextlib import AbstractContextManager, nullcontext
from copy import deepcopy
from dataclasses import replace
from datetime import UTC, datetime, timedelta
from typing import Any, cast
from uuid import uuid4

os.environ.setdefault("OPENCV_FFMPEG_LOGLEVEL", "16")
os.environ.setdefault("OPENCV_LOG_LEVEL", "ERROR")

import numpy as np

from app.analytics.open_space import AreaVisitTracker
from app.analytics.visitor_sex import MIN_EVIDENCE_WEIGHT, sigmoid
from app.attributes import SexEstimator, SexEvidence
from app.camera.auth import build_authenticated_stream_url, redact_stream_credentials
from app.camera.capture_worker import CaptureWorker
from app.camera.contracts import CameraCounts, CameraSessionState
from app.camera.frame_geometry import crop_track, occlusion_fractions, track_inside_roi
from app.camera.frame_renderer import CameraFrameRenderer, DisplayTrack
from app.camera.models import (
    CameraStreamUnavailableError,
    DisplayFrameSnapshot,
    PendingEntryEvent,
    ProcessingSession,
    RuntimeState,
)
from app.camera.runtime_math import age_ms as _age_ms
from app.camera.runtime_math import counting_debug as _counting_debug
from app.camera.runtime_math import fast_reid_enabled as _fast_reid_enabled
from app.camera.runtime_math import max_frame_width as _max_frame_width
from app.camera.runtime_math import processing_fps as _processing_fps
from app.camera.runtime_math import quality_reid_enabled as _quality_reid_enabled
from app.camera.runtime_math import resolve_reid_mode as _resolve_reid_mode
from app.camera.runtime_math import safe_int as _safe_int
from app.camera.runtime_math import seconds_to_frames as _seconds_to_frames
from app.camera.stream_reader import validate_stream
from app.config.camera_config import (
    CameraCountingConfigUpdate,
    CameraStartRequest,
)
from app.counting.tripwire_counter import TripwireCounter
from app.detection.yolo_detector import YoloPersonTracker
from app.identity import UniqueVisitorRegistry, VisitorDecision
from app.identity.establishment_registry import EstablishmentRegistry
from app.reid import (
    AsyncReIdWorker,
    PersonReIdentifier,
    TrackAppearanceBuffer,
    get_reid_model_availability,
    get_reid_model_profile,
    sex_head_path,
)
from app.runtime.hardware import cached_runtime_capabilities
from app.runtime.status_cache import TimedValue
from app.storage.local_database import LocalDatabase
from app.storage.repositories.area_repository import AreaRepository
from app.storage.repositories.area_repository import parse as parse_area_timestamp
from app.storage.repositories.establishment_repository import (
    business_date_for as establishment_business_date,
)
from app.storage.session_store import SessionStore
from app.tracking import (
    EmbeddingResolution,
    LostTrackLinker,
    ResolvedTrack,
    TrackIdentityResolver,
)

logger = logging.getLogger(__name__)
# Status polls read the bundled ReID models' availability several times a second per camera.
_REID_AVAILABILITY = TimedValue(lambda: get_reid_model_availability())
FAST_REID_RESULT_MAX_AGE_SECONDS = 2.5
# Crowds submit several crops per frame; a short queue would drop the people behind the first.
FAST_REID_QUEUE_SIZE = 8
QUALITY_REID_RESULT_MAX_AGE_SECONDS = 6.0
# Clean fast-model samples a track needs before its appearance is trusted for identity.
FAST_REID_CONSENSUS_SAMPLES = 3
QUALITY_REID_CONSENSUS_SAMPLES = 2
# Uncertain shared identities are settled on this cadence even when nobody is in view.
PENDING_IDENTITY_SWEEP_SECONDS = 2.0
# Entry / Exit physical track keys remembered so a ReID re-link can join their observations.
MAX_REMEMBERED_TRACK_KEYS = 512
# An open zone visit whose identity evidence is unchanged is saved again at most this often.
AREA_VISIT_REFRESH_SECONDS = 10.0
# A camera analysing fewer frames per second than this, for LOW_PROCESSING_SECONDS, shows a
# low processing rate notice. 3 fps is the lowest rate the recorded evaluations cover; slower
# analysis is unverified for counting. The notice clears at LOW_PROCESSING_CLEAR_FPS.
LOW_PROCESSING_FPS = 3.0
LOW_PROCESSING_CLEAR_FPS = 3.5
LOW_PROCESSING_SECONDS = 30.0
# A slot frame is handed to analysis only while it is at most this many source frame
# intervals old (and at least MIN_FRESH_FRAME_SECONDS); FRESH_FRAME_FALLBACK_SECONDS applies
# before the camera's frame rate is known. An older frame waits for its replacement.
FRESH_FRAME_INTERVALS = 3.0
MIN_FRESH_FRAME_SECONDS = 0.15
FRESH_FRAME_FALLBACK_SECONDS = 0.5
# A direct raw-frame request (not a stream subscriber) keeps capture converting this long.
RAW_DEMAND_SECONDS = 1.0
# Completed frames kept for the low-rate window and the per-frame age figures.
RATE_WINDOW_SECONDS = 30.0
# Without a completed frame for this long the low-rate notice is withdrawn (a stall shows as
# stale frames instead).
RATE_SAMPLE_MAX_GAP_SECONDS = 15.0
# Overlay frames are drawn and JPEG-encoded only while a viewer asked for one this recently.
STREAM_DEMAND_SECONDS = 5.0
# Placeholder decision: the establishment gallery identifies this entry when it is saved.
ESTABLISHMENT_DECIDES = VisitorDecision(
    visitor_id=None,
    is_unique_entry=False,
    reid_score=None,
    reid_decision="establishment",
    identity_confidence="pending",
    business_date="",
)


class CameraProcessingManager:
    def __init__(self, app_data_dir: str | None = None, camera_id: int | None = None) -> None:
        self._app_data_dir = app_data_dir
        self._camera_id_scope = camera_id
        self._frame_renderer = CameraFrameRenderer()
        self._lock = threading.RLock()
        self._counting_lock = threading.RLock()
        self._active_session: ProcessingSession | None = None
        self._next_session_id = 0
        self._processing_thread: threading.Thread | None = None
        self._reader_thread: threading.Thread | None = None
        self._stream_thread: threading.Thread | None = None
        self._raw_frame_condition = threading.Condition(self._lock)
        self._latest_raw_frame: np.ndarray | None = None
        self._latest_raw_frame_id = 0
        self._latest_raw_frame_captured_at: float | None = None
        self._latest_raw_frame_captured_wall: datetime | None = None
        self._latest_raw_frame_source_index = 0
        # Set while the processing loop waits for its next frame: capture converts one then.
        self._processing_waiting = False
        # A raw preview request arrived this recently (monotonic time), and how many raw
        # stream subscribers are connected now.
        self._raw_demand_at: float | None = None
        self._raw_viewers = 0
        # Serializes raw JPEG encoding, so concurrent viewers wait for one encode per frame.
        self._raw_encode_lock = threading.Lock()
        # Smoothed interval between frames the camera delivers (seconds), for frame freshness.
        self._source_interval: float | None = None
        self._last_grab_at: float | None = None
        # Completed analyses in the current stream: (monotonic completion time, frame age ms).
        self._completed_frames: deque[tuple[float, float]] = deque(maxlen=512)
        self._frames_analysed = 0
        self._low_rate_active = False
        # Set when the detector ran on the frame being processed.
        self._frame_analysed = False
        # When capture last converted a frame for raw preview viewers (monotonic).
        self._viewer_grant_at: float | None = None
        # One JPEG per raw frame, shared by every raw preview viewer.
        self._raw_jpeg: tuple[tuple[int, int], bytes] | None = None
        # Business day of the latest frame this camera analysed as a doorway; evidence that a
        # zero Entry / Exit is measured. Open Space frames are no evidence for doorway figures.
        self._last_analysed_business_date: str | None = None
        self._latest_processed_at: float | None = None
        self._latest_stream_encoded_at: float | None = None
        self._latest_stream_jpeg: bytes | None = None
        self._latest_stream_frame_id = 0
        self._stream_demand_at: float | None = None
        self._stream_generation = 0
        self._latest_processed_frame: np.ndarray | None = None
        self._latest_processed_frame_id = 0
        self._latest_tracks: list[DisplayTrack] = []
        self._state = RuntimeState()
        self._config: CameraStartRequest | None = None
        self._counter = TripwireCounter()
        self._tracker = YoloPersonTracker()
        self._reidentifier = PersonReIdentifier.from_profile(get_reid_model_profile("fast"))
        self._reid_worker = AsyncReIdWorker(self._reidentifier, max_queue_size=FAST_REID_QUEUE_SIZE)
        self._quality_reidentifier = PersonReIdentifier.from_profile(
            get_reid_model_profile("quality")
        )
        self._quality_reid_worker = AsyncReIdWorker(self._quality_reidentifier, max_queue_size=4)
        self._sex_estimator = SexEstimator.from_files(
            [sex_head_path("fast"), sex_head_path("quality")]
        )
        self._appearance_buffer = TrackAppearanceBuffer()
        self._quality_appearance_buffer = TrackAppearanceBuffer(
            max_samples_per_track=2,
            min_detection_confidence=0.60,
            min_bbox_height_px=96,
            max_edge_clip_fraction=0.25,
            stop_when_full=True,
        )
        self._identity_resolver = TrackIdentityResolver()
        # Counting follows physical motion only. ReID is allowed to remap appearance
        # identities without moving an in-progress paired-line crossing to another key.
        self._counting_track_resolver = TrackIdentityResolver(appearance_track_ttl_seconds=2.5)
        self._pending_entry_events: dict[tuple[int, str], PendingEntryEvent] = {}
        # Stable appearance track -> the establishment key of its latest physical track.
        self._stable_track_keys: dict[int, str] = {}
        self._area_linker = LostTrackLinker()
        self._session_store = SessionStore(app_data_dir, camera_id=camera_id)
        self._visitor_registry = UniqueVisitorRegistry(
            self._session_store,
            model_name=self._reidentifier.model_name,
            quality_model_name=self._quality_reidentifier.model_name,
        )
        self._capture_worker = CaptureWorker(
            self._frame_renderer,
            is_current_session=self._is_current_session,
            processing_width=lambda config: _max_frame_width(
                config.max_frame_width, self._effective_profile
            ),
            publish_frame=self._publish_raw_frame,
            mark_reconnecting=self._mark_reconnecting,
            wants_frame=self._capture_wants_frame,
        )
        self._session_updated_at: str | None = None
        self._restoring_session = False
        self._effective_profile = "emergency"
        self._effective_reid_mode = "fast"
        self._processing_frame_age_ms: float | None = None
        # Capture to counted: frame age at analysis plus the analysis itself.
        self._processing_latency_ms: float | None = None
        self._processing_frames_skipped = 0
        self._reid_results_stale = 0
        self._enterprise_id: str | None = None
        self._enterprise_name: str | None = None
        self._closed = False
        self._close_complete = False
        self._area_tracker: AreaVisitTracker | None = None
        self._area_snapshot: dict[str, Any] | None = None
        self._area_snapshot_at: float | None = None
        self._area_repo: AreaRepository | None = None
        self._area_run_id: str | None = None
        self._area_revision_id: str | None = None
        self._area_last_cleanup = 0.0
        self._area_last_save = 0.0
        self._area_pending: list[dict[str, Any]] = []
        self._area_interrupt_requested = False
        self._area_last_signature: tuple[object, ...] | None = None
        # The zone's unique visitors as Reports counts them: (business date, count).
        self._area_unique_visitors: tuple[str, int] | None = None
        self._area_frame_index = 0
        # Open visit -> (what was last saved for it, when), to skip unchanged re-saves.
        self._area_observed: dict[str, tuple[tuple[object, ...], float]] = {}
        self._establishment_registry: EstablishmentRegistry | None = None
        # Stream generation whose frames the trackers last saw; a new one follows a reconnect.
        self._motion_generation: int | None = None
        # Generation of the frame being counted right now, checked again before each write.
        self._counting_generation: int | None = None

    def use_establishment_registry(self, registry: EstablishmentRegistry) -> None:
        """Attach the enterprise's shared service before starting a camera worker.

        The camera's ledger then shares the registry's database, so a crossing and its
        establishment observation commit in one transaction.
        """
        if self.running:
            raise RuntimeError("Attach establishment counting before starting the camera.")
        self._establishment_registry = registry
        if registry.database.enterprise_id == self._enterprise_id:
            self._session_store = SessionStore(
                self._app_data_dir,
                self._enterprise_id,
                self._camera_id_scope,
                database=registry.database,
            )
            self._visitor_registry = UniqueVisitorRegistry(
                self._session_store,
                model_name=self._reidentifier.model_name,
                quality_model_name=self._quality_reidentifier.model_name,
            )

    def _atomic(self) -> AbstractContextManager[None]:
        """One transaction for a ledger write and its establishment observations."""
        registry = self._establishment_registry
        return registry.atomic() if registry is not None else nullcontext()

    @property
    def running(self) -> bool:
        with self._lock:
            return self._state.running

    @property
    def current_config(self) -> CameraStartRequest | None:
        """The start request this camera is running with, credentials included."""
        with self._lock:
            return self._config

    def test_connection(
        self,
        stream_url: str,
        username: str | None = None,
        password: str | None = None,
    ) -> tuple[bool, str]:
        try:
            config = CameraStartRequest(
                stream_url=stream_url,
                username=username,
                password=password,
            )
        except Exception as exc:
            return False, redact_stream_credentials(str(exc))

        return self._validate_config_stream(config)

    def bind_enterprise(
        self,
        enterprise_id: str,
        enterprise_name: str | None = None,
        *,
        restore_session: bool = True,
    ) -> dict:
        normalized_id = enterprise_id.strip()
        normalized_name = enterprise_name.strip() if enterprise_name else None
        with self._lock:
            if self._enterprise_id == normalized_id:
                if normalized_name:
                    self._enterprise_name = normalized_name
                return {
                    "enterprise_id": normalized_id,
                    "enterprise_name": self._enterprise_name,
                    "changed": False,
                    "session_restored": False,
                }
            should_stop_previous_context = (
                self._enterprise_id is not None
                or self._active_session is not None
                or self._config is not None
            )

        if should_stop_previous_context:
            self.stop()
        with self._lock:
            self._enterprise_id = normalized_id
            self._enterprise_name = normalized_name
            self._establishment_registry = EstablishmentRegistry(self._app_data_dir, normalized_id)
            self._session_store = SessionStore(
                self._app_data_dir, normalized_id, self._camera_id_scope
            )
            self._visitor_registry = UniqueVisitorRegistry(
                self._session_store,
                model_name=self._reidentifier.model_name,
                quality_model_name=self._quality_reidentifier.model_name,
            )
            self._state = RuntimeState()
            self._config = None
            self._last_analysed_business_date = None
            self._area_tracker = None
            self._area_snapshot = None
            self._area_snapshot_at = None
            self._area_unique_visitors = None
            self._session_updated_at = None
        restored = self.restore_last_session() if restore_session else False
        return {
            "enterprise_id": normalized_id,
            "enterprise_name": normalized_name,
            "changed": True,
            "session_restored": restored,
        }

    def start(
        self, config: CameraStartRequest, should_continue: Callable[[], bool] | None = None
    ) -> None:
        """Start processing ``config``.

        ``should_continue`` is checked after the slow stream probe and model warmup; when it
        returns False the start was cancelled meanwhile (a stop, a newer start, or a sign-out)
        and the camera is left stopped.
        """
        if self._closed:
            raise RuntimeError("This camera processing manager has been closed.")
        if config.camera_id is None:
            raise ValueError("Camera ID is required to start camera processing.")
        if self._camera_id_scope is not None and config.camera_id != self._camera_id_scope:
            raise ValueError("Camera configuration does not match this camera pipeline.")
        if self._start_revoked(should_continue):
            # Revoked before it began: the Stop, newer start, or sign-out owns the state.
            return
        # Every startup write checks ownership where it happens, under the camera lock that
        # close() takes: a pipeline closed by an enterprise switch, or a start revoked by Stop,
        # must not write to its database again.
        self.stop(persist_if=lambda: not self._start_revoked_locked(should_continue))
        saved_snapshot = self._session_store.load_session()
        with self._raw_frame_condition:
            if self._start_revoked_locked(should_continue):
                return
            if config.analysis_mode == "entrance_exit":
                self._restore_saved_snapshot(saved_snapshot)
                self._session_store.finalize_pending_entries()
            self._area_tracker = None
            self._area_snapshot = None
            self._config = config
            self._state = RuntimeState(running=True, status="starting", error=None)
            self._persist_session_locked()
            self._raw_frame_condition.notify_all()

        ok, message = self._validate_config_stream(config)
        if not ok:
            with self._raw_frame_condition:
                if self._start_revoked_locked(should_continue):
                    return
                self._state = RuntimeState(running=False, status="failed", error=message)
                self._persist_session_locked()
                self._raw_frame_condition.notify_all()
            raise CameraStreamUnavailableError(message)
        if self._start_cancelled(should_continue):
            return

        with self._lock:
            if self._start_revoked_locked(should_continue):
                return
            self._effective_profile = self._tracker.configure(
                config.processing_profile, config.runtime_backend, config.tracker_profile
            )
            self._configure_reid_locked(config)
            processing_fps = _processing_fps(
                config.processing_fps, self._tracker.target_processing_fps
            )
            self._config = config
            self._counter = TripwireCounter(
                tripwire_position=config.tripwire_position,
                entry_line=self._frame_renderer.normalized_line(config.entry_line),
                exit_line=self._frame_renderer.normalized_line(config.exit_line),
                reverse_direction=config.reverse_direction,
                event_cooldown_frames=_seconds_to_frames(
                    config.event_cooldown_seconds, processing_fps
                ),
                track_ttl_frames=_seconds_to_frames(config.track_ttl_seconds, processing_fps),
                event_cooldown_seconds=config.event_cooldown_seconds,
                track_ttl_seconds=config.track_ttl_seconds,
                paired_line_max_gap_frames=_seconds_to_frames(
                    config.paired_line_max_gap_seconds, processing_fps
                ),
                paired_line_max_gap_seconds=config.paired_line_max_gap_seconds,
            )
            self._counter.reset()
            if config.analysis_mode == "entrance_exit":
                self._restore_saved_snapshot(saved_snapshot)
            self._configure_tracking_locked(config, processing_fps)
            self._pending_entry_events.clear()
            self._stable_track_keys.clear()
            if config.analysis_mode == "entrance_exit":
                self._visitor_registry.prepare(config.camera_id)
            else:
                self._visitor_registry = UniqueVisitorRegistry(
                    self._session_store,
                    model_name=self._reidentifier.model_name,
                    quality_model_name=self._quality_reidentifier.model_name,
                )
            self._visitor_registry.reset_session_tracks()
            self._processing_frame_age_ms = None
            self._processing_latency_ms = None
            self._completed_frames.clear()
            self._low_rate_active = False
            self._processing_frames_skipped = 0
            self._reid_results_stale = 0
            # Starting is an active lifecycle state. Publishing it before model
            # warmup lets the collection runtime endpoint represent startup and
            # makes capacity accounting include in-flight pipelines.
            self._state = RuntimeState(running=True, status="starting", error=None)
            self._persist_session_locked()

        try:
            if not config.preview_only:
                self._tracker.warmup()
                # Warmup may have fallen back to another profile or runtime; everything that
                # depends on the profile follows the detector that will actually run.
                self._adopt_detector_selection(config)
            if _fast_reid_enabled(self._effective_reid_mode):
                self._reidentifier.warmup()
            if _quality_reid_enabled(self._effective_reid_mode):
                self._quality_reidentifier.warmup()
        except Exception as exc:
            safe_message = redact_stream_credentials(f"Unable to initialize ML model: {exc}")
            with self._raw_frame_condition:
                if self._start_revoked_locked(should_continue):
                    return
                self._state = RuntimeState(running=False, status="failed", error=safe_message)
                self._persist_session_locked()
                self._raw_frame_condition.notify_all()
            raise RuntimeError(safe_message) from exc

        with self._lock:
            # Checked under the lock a stop takes, so a stop never misses the new session.
            if self._start_cancelled_locked(should_continue):
                return
            self._next_session_id += 1
            session = ProcessingSession(
                session_id=self._next_session_id,
                config=config,
                stop_event=threading.Event(),
                event_scope=uuid4().hex,
            )
            self._area_tracker = None
            self._area_repo = None
            self._area_run_id = None
            self._area_pending.clear()
            self._area_last_signature = None
            self._area_interrupt_requested = False
            if config.analysis_mode == "open_space" and config.open_space is not None:
                self._begin_area(config, session.event_scope)
            self._reid_worker.begin_session(session.session_id)
            self._quality_reid_worker.begin_session(session.session_id)
            self._motion_generation = None
            self._counting_generation = None
            self._tracker.reset_tracking()
            self._identity_resolver.reset()
            self._counting_track_resolver.reset()
            self._active_session = session
            self._config = config
            self._state = RuntimeState(running=True, status="connecting", error=None)
            self._latest_tracks = []
            self._reader_thread = threading.Thread(
                target=self._capture_loop,
                args=(session,),
                name=f"tanaw-camera-{config.camera_id}-reader",
                daemon=True,
            )
            self._processing_thread = threading.Thread(
                target=self._processing_loop,
                args=(session,),
                name=f"tanaw-camera-{config.camera_id}-processing",
                daemon=True,
            )
            self._stream_thread = threading.Thread(
                target=self._stream_encoding_loop,
                args=(session,),
                name=f"tanaw-camera-{config.camera_id}-stream-encoder",
                daemon=True,
            )
            self._reader_thread.start()
            self._processing_thread.start()
            self._stream_thread.start()
            self._persist_session_locked()

    def _adopt_detector_selection(self, config: CameraStartRequest) -> None:
        """Derive profile-dependent settings from the detector's final selection."""
        with self._lock:
            effective = self._tracker.effective_profile
            if effective == self._effective_profile:
                return
            self._effective_profile = effective
            self._configure_reid_locked(config)
            processing_fps = _processing_fps(
                config.processing_fps, self._tracker.target_processing_fps
            )
            self._counter.event_cooldown_frames = _seconds_to_frames(
                config.event_cooldown_seconds, processing_fps
            )
            self._counter.track_ttl_frames = _seconds_to_frames(
                config.track_ttl_seconds, processing_fps
            )
            self._counter.paired_line_max_gap_frames = _seconds_to_frames(
                config.paired_line_max_gap_seconds, processing_fps
            )
            self._configure_tracking_locked(config, processing_fps)

    def _start_cancelled(self, should_continue: Callable[[], bool] | None) -> bool:
        with self._raw_frame_condition:
            return self._start_cancelled_locked(should_continue)

    def _start_revoked(self, should_continue: Callable[[], bool] | None) -> bool:
        with self._lock:
            return self._start_revoked_locked(should_continue)

    def _start_revoked_locked(self, should_continue: Callable[[], bool] | None) -> bool:
        """Whether this start lost ownership while it ran outside the lock."""
        return self._closed or (should_continue is not None and not should_continue())

    def _start_cancelled_locked(self, should_continue: Callable[[], bool] | None) -> bool:
        if not self._start_revoked_locked(should_continue):
            return False
        self._state = RuntimeState(running=False, status="stopped", error=None)
        # A closed pipeline belongs to a retired scope: it must not write there again.
        if not self._closed and (self._enterprise_id is not None or self._config is not None):
            self._persist_session_locked()
        self._raw_frame_condition.notify_all()
        return True

    def _configure_tracking_locked(self, config: CameraStartRequest, processing_fps: float) -> None:
        """Appearance sampling and track continuity for one run, paced by ``processing_fps``."""
        self._appearance_buffer = TrackAppearanceBuffer(
            sample_interval_frames=max(1, int(round(processing_fps / 3.0)))
        )
        self._quality_appearance_buffer = TrackAppearanceBuffer(
            max_samples_per_track=2,
            sample_interval_frames=max(1, int(round(processing_fps * 4.0))),
            track_ttl_frames=max(1, int(round(processing_fps * 15.0))),
            min_detection_confidence=0.60,
            min_bbox_height_px=96,
            max_edge_clip_fraction=0.25,
            stop_when_full=True,
        )
        self._identity_resolver = TrackIdentityResolver(
            lost_track_ttl_seconds=min(config.track_ttl_seconds, 3.0),
            appearance_track_ttl_seconds=max(config.track_ttl_seconds, 15.0),
        )
        counting_track_ttl_seconds = min(config.track_ttl_seconds, 3.0)
        self._counting_track_resolver = TrackIdentityResolver(
            motion_match_margin=0.15 if config.analysis_mode == "open_space" else 0.0,
            lost_track_ttl_seconds=counting_track_ttl_seconds,
            appearance_track_ttl_seconds=counting_track_ttl_seconds,
        )

    def update_counting_config(self, update: CameraCountingConfigUpdate) -> dict[str, object]:
        with self._counting_lock:
            with self._raw_frame_condition:
                session = self._active_session
                if session is None or not self._state.running:
                    raise RuntimeError(
                        "Camera processing must be running to update Tripwire settings."
                    )

                entry_line = self._frame_renderer.normalized_line(update.entry_line)
                exit_line = self._frame_renderer.normalized_line(update.exit_line)
                if entry_line is None or exit_line is None:
                    raise ValueError("Both entry and exit Tripwire paths are required.")

                if session.config.analysis_mode != "entrance_exit":
                    raise ValueError("Open Space changes require a camera restart.")
                updated_config = session.config.model_copy(
                    update={
                        "tripwire_position": update.tripwire_position,
                        "entry_line": update.entry_line,
                        "exit_line": update.exit_line,
                        "roi": update.roi,
                        "reverse_direction": update.reverse_direction,
                    }
                )
                self._flush_pending_entry_events(session, time.monotonic(), force=True)
                self._counter.update_geometry(
                    tripwire_position=update.tripwire_position,
                    entry_line=entry_line,
                    exit_line=exit_line,
                    reverse_direction=update.reverse_direction,
                )
                session.config = updated_config
                self._config = updated_config
                self._persist_session_locked()
                self._raw_frame_condition.notify_all()

                return {
                    "camera_id": updated_config.camera_id,
                    "session_id": session.session_id,
                    "raw_frame_id": self._latest_raw_frame_id,
                    "stream_frame_id": self._latest_stream_frame_id,
                    "counts": self._counter.counts.as_dict(),
                }

    def stop(self, *, persist_if: Callable[[], bool] | None = None) -> None:
        """Stop the running session. ``persist_if`` (checked under the lock) can veto saving."""
        threads: list[threading.Thread]
        session: ProcessingSession | None
        with self._lock:
            session = self._active_session
            if session is not None:
                session.stop_event.set()
        if session is not None:
            # Wait for the processing thread's frame in progress, then settle queued entries
            # while their session is still current. Never take this lock while holding _lock.
            with self._counting_lock:
                self._flush_pending_entry_events(session, time.monotonic(), force=True)
        with self._lock:
            threads = [
                thread
                for thread in (self._reader_thread, self._processing_thread, self._stream_thread)
                if thread is not None
            ]
            if self._active_session is session:
                self._active_session = None
            self._invalidate_stream_frames_locked()
            self._raw_frame_condition.notify_all()

        for thread in threads:
            if thread is threading.current_thread():
                continue
            if thread.is_alive():
                thread.join(timeout=5)
            if thread.is_alive():
                logger.warning("Camera thread %s did not stop cleanly.", thread.name)

        with self._counting_lock:
            self._finish_area_safely("camera_stopped")
        if session is not None:
            self._reid_worker.end_session(session.session_id)
            self._quality_reid_worker.end_session(session.session_id)

        with self._lock:
            self._reader_thread = None
            self._processing_thread = None
            self._stream_thread = None
            self._latest_raw_frame_id = 0
            self._latest_raw_frame_source_index = 0
            self._latest_processed_frame_id = 0
            self._latest_stream_frame_id = 0
            self._latest_tracks = []
            self._pending_entry_events.clear()
            self._state.running = False
            if self._state.status not in {"error", "failed"}:
                self._state.status = "stopped"
            if (persist_if is None or persist_if()) and (
                self._enterprise_id is not None or self._config is not None
            ):
                self._persist_session_locked()

    def close(self) -> None:
        """Permanently dispose this pipeline and its background workers."""
        with self._lock:
            if self._close_complete:
                return
            self._closed = True
        try:
            self.stop()
        finally:
            try:
                self._reid_worker.close()
            finally:
                self._quality_reid_worker.close()
        with self._lock:
            self._close_complete = True

    def counts(self) -> CameraCounts:
        with self._lock:
            snapshot = self._counter.counts.as_dict()
            running = self._state.running
            status = self._state.status
            error = redact_stream_credentials(self._state.error) if self._state.error else None
            has_enterprise_context = self._enterprise_id is not None
            analysed_on = self._last_analysed_business_date
        if has_enterprise_context and (
            self._config is None or self._config.analysis_mode == "entrance_exit"
        ):
            snapshot["occupancy"] = self._session_store.enterprise_occupancy()
            registry = self._establishment_registry
            camera_id = self._config.camera_id if self._config else self._camera_id_scope
            if registry is not None and camera_id is not None:
                # Today's movements for this doorway, as Reports count them. The session
                # counter keeps running totals for crossing detection and never resets.
                today = establishment_business_date(datetime.now(UTC))
                movements = registry.repository.camera_day_movements(camera_id, today)
                # Zero is a measurement only once this doorway has evidence for today: a saved
                # crossing, a restored day, or a frame analysed today (even if it stopped since).
                if movements is None and analysed_on != today:
                    snapshot["entry"] = snapshot["exit"] = None
                else:
                    snapshot["entry"], snapshot["exit"] = movements or (0, 0)
        return cast(
            CameraCounts,
            {
                **snapshot,
                **(
                    {"entry": None, "exit": None, "occupancy": None}
                    if self._config is not None and self._config.analysis_mode == "open_space"
                    else {}
                ),
                "running": running,
                "status": status,
                "error": error,
            },
        )

    def detections(
        self,
    ) -> dict[str, Any]:
        with self._lock:
            frame_height = None
            frame_width = None
            if self._latest_raw_frame is not None:
                frame_height, frame_width = self._latest_raw_frame.shape[:2]

            return {
                "running": self._state.running,
                "status": self._state.status,
                "error": redact_stream_credentials(self._state.error)
                if self._state.error
                else None,
                "frame_width": frame_width,
                "frame_height": frame_height,
                "tracks": [
                    {
                        "track_id": track.track_id,
                        "source_track_id": track.source_track_id,
                        "bbox": track.bbox,
                        "confidence": track.confidence,
                        "centroid": track.centroid,
                        "trigger_point": track.trigger_point,
                        "direction": track.direction,
                        "visitor_id": track.visitor_id,
                        "is_unique_entry": track.is_unique_entry,
                        "reid_score": track.reid_score,
                        "reid_decision": track.reid_decision,
                        "identity_confidence": track.identity_confidence,
                        "inside_roi": track.inside_roi,
                        "counting_eligible": track.counting_eligible,
                        "identity_state": track.identity_state,
                        "identity_score": track.identity_score,
                        "identity_source": track.identity_source,
                        "counting_debug": track.counting_debug,
                        "sex_estimate": track.sex_estimate,
                    }
                    for track in self._latest_tracks
                ],
            }

    def session(self) -> CameraSessionState:
        # Reads the day's figures from the database; never while holding the camera lock.
        counts = self.counts()
        with self._lock:
            return cast(
                CameraSessionState,
                {
                    "running": self._state.running,
                    "status": self._state.status,
                    "error": redact_stream_credentials(self._state.error)
                    if self._state.error
                    else None,
                    "camera_id": self._config.camera_id if self._config else None,
                    "camera_name": self._config.camera_name if self._config else None,
                    "camera_config": self._public_config_dump() if self._config else None,
                    "counts": counts,
                    "updated_at": self._session_updated_at,
                },
            )

    def metrics_summary(self, include_submitted: bool = False) -> dict:
        return self._session_store.metrics_summary(include_submitted=include_submitted)

    def record_occupancy_correction(
        self,
        *,
        new_occupancy: int,
        reason: str,
        actor_id: str | None = None,
        actor_name: str | None = None,
        camera_id: int | None = None,
    ) -> dict:
        with self._lock:
            old_occupancy = self._session_store.enterprise_occupancy()
            resolved_camera_id = (
                camera_id
                if camera_id is not None
                else self._config.camera_id
                if self._config
                else None
            )
        correction = self._session_store.record_occupancy_correction(
            enterprise_id=self._enterprise_id,
            camera_id=resolved_camera_id,
            old_occupancy=old_occupancy,
            new_occupancy=max(0, new_occupancy),
            reason=reason,
            actor_id=actor_id,
            actor_name=actor_name,
        )

        return correction

    def occupancy_corrections(self, limit: int = 100) -> list[dict]:
        return self._session_store.list_occupancy_corrections(limit=limit)

    def model_status(self) -> dict:
        with self._lock:
            now = time.monotonic()
            runtime_status = {
                "processing_frame_age_ms": self._processing_frame_age_ms,
                "processing_latency_ms": self._processing_latency_ms,
                "low_processing_rate": self._low_processing_rate_locked(now),
                "frames_analysed": self._frames_analysed,
                "processing_frame_age_p50_ms": self._frame_age_percentiles_locked()[0],
                "processing_frame_age_p95_ms": self._frame_age_percentiles_locked()[1],
                "processing_frames_skipped": self._processing_frames_skipped,
                "raw_frame_id": self._latest_raw_frame_id,
                "processed_frame_id": self._latest_processed_frame_id,
                "stream_frame_id": self._latest_stream_frame_id,
                "stream_generation": self._stream_generation,
                "raw_frame_stale_ms": _age_ms(now, self._latest_raw_frame_captured_at),
                "processed_frame_stale_ms": _age_ms(now, self._latest_processed_at),
                # Without a viewer no overlay frames are encoded, so their age means nothing.
                "stream_frame_stale_ms": _age_ms(now, self._latest_stream_encoded_at)
                if self._stream_demand_at is not None
                and now - self._stream_demand_at <= STREAM_DEMAND_SECONDS
                else None,
                "reid_results_stale": self._reid_results_stale,
                "pending_unique_entries": len(self._pending_entry_events),
                "tracking_confidence": self._config.tracking_confidence if self._config else None,
                "counting_confidence": self._config.counting_confidence if self._config else None,
                "reid_mode": self._config.reid_mode if self._config else None,
                "effective_reid_mode": self._effective_reid_mode,
                "unique_counting_mode": self._config.unique_counting_mode if self._config else None,
            }
            has_local_context = self._enterprise_id is not None or self._config is not None
        registry = self._establishment_registry
        camera_id = self._config.camera_id if self._config else self._camera_id_scope
        summary = (
            # Doorway figures come from the same observations the establishment report counts.
            registry.repository.camera_visitor_estimate(
                camera_id, establishment_business_date(datetime.now(UTC))
            )
            if registry is not None and camera_id is not None
            else self._session_store.runtime_metrics()
            if has_local_context
            else {
                "estimated_unique_count": 0,
                "confirmed_unique_count": 0,
                "degraded_unique_count": 0,
                "repeat_entry_count": 0,
            }
        )
        quality_status = self._quality_reidentifier.status()
        quality_worker_status = self._quality_reid_worker.status()
        return {
            **self._tracker.status(),
            **self._reidentifier.status(),
            **self._reid_worker.status(),
            **self._sex_estimator.status(
                [self._reidentifier.embedding_space, self._quality_reidentifier.embedding_space]
            ),
            "quality_reid_model_loaded": quality_status["reid_model_loaded"],
            "quality_reid_model_ready": quality_status["reid_model_ready"],
            "quality_reid_model_loading": quality_status["reid_model_loading"],
            "quality_reid_status": quality_status["reid_status"],
            "quality_reid_model_path": quality_status["reid_model_path"],
            "quality_reid_error": quality_status["reid_error"],
            "quality_reid_average_inference_ms": quality_status["reid_average_inference_ms"],
            "quality_reid_providers": quality_status["reid_providers"],
            "quality_reid_queue_depth": quality_worker_status["reid_queue_depth"],
            "quality_reid_tasks_pending": quality_worker_status["reid_tasks_pending"],
            "quality_reid_tasks_dropped": quality_worker_status["reid_tasks_dropped"],
            "quality_reid_tasks_cleared": quality_worker_status["reid_tasks_cleared"],
            "quality_reid_tasks_completed": quality_worker_status["reid_tasks_completed"],
            "quality_reid_worker_alive": quality_worker_status["reid_worker_alive"],
            "quality_reid_worker_p50_ms": quality_worker_status["reid_worker_p50_ms"],
            "quality_reid_worker_p95_ms": quality_worker_status["reid_worker_p95_ms"],
            **self._identity_resolver.status(),
            **self._visitor_registry.status(),
            **runtime_status,
            "estimated_unique_count": summary["estimated_unique_count"],
            "confirmed_unique_count": summary["confirmed_unique_count"],
            "degraded_unique_count": summary["degraded_unique_count"],
            "repeat_entry_count": summary["repeat_entry_count"],
            "reid_model_availability": _REID_AVAILABILITY.get(),
            "runtime_capabilities": cached_runtime_capabilities(),
        }

    def restore_last_session(self) -> bool:
        if self.running or self._restoring_session:
            return False

        payload = self._session_store.load_session()
        if not payload or not payload.get("running"):
            self._restore_saved_snapshot(payload)
            return False

        camera_config = payload.get("camera_config")
        if not isinstance(camera_config, dict):
            self._restore_saved_snapshot(payload)
            return False
        if camera_config.get("password_redacted") or camera_config.get(
            "stream_url_credentials_redacted"
        ):
            self._restore_saved_snapshot(payload)
            return False

        try:
            config = CameraStartRequest(**camera_config)
        except Exception:
            self._restore_saved_snapshot(payload)
            return False

        self._restore_saved_snapshot(payload)
        self._restoring_session = True
        try:
            try:
                self.start(config)
                self._restore_saved_snapshot(payload)
                return True
            except Exception as exc:
                with self._raw_frame_condition:
                    self._state = RuntimeState(
                        running=False,
                        status="failed",
                        error=redact_stream_credentials(
                            f"Unable to restore monitoring session: {exc}"
                        ),
                    )
                    self._config = config
                    self._persist_session_locked()
                    self._raw_frame_condition.notify_all()
                return False
        finally:
            self._restoring_session = False

    def _invalidate_stream_frames_locked(self) -> None:
        # Readers and workers use the generation to discard work from the previous connection.
        self._stream_generation += 1
        self._latest_raw_frame = None
        self._latest_raw_frame_captured_at = None
        self._latest_raw_frame_captured_wall = None
        self._raw_jpeg = None
        # A new connection starts a new rate window: earlier samples say nothing about it.
        self._completed_frames.clear()
        self._low_rate_active = False
        self._latest_processed_frame = None
        self._latest_processed_at = None
        self._latest_tracks = []
        self._latest_stream_jpeg = None
        self._latest_stream_encoded_at = None

    def wait_for_stream_frame(
        self,
        cursor: tuple[int, int],
        timeout: float = 1.0,
        overlay: bool = True,
        subscriber: bool = False,
    ) -> tuple[bytes | None, tuple[int, int]]:
        """The next frame after ``cursor``. A ``subscriber`` (an open raw stream, counted by
        raw_viewer_started) does not extend the short demand window of a direct request."""

        def has_new_frame() -> bool:
            if overlay:
                return (
                    self._latest_stream_jpeg is not None
                    and (self._stream_generation, self._latest_stream_frame_id) > cursor
                )
            return (
                self._latest_raw_frame is not None
                and (self._stream_generation, self._latest_raw_frame_id) > cursor
            )

        with self._raw_frame_condition:
            if overlay:
                self._stream_demand_at = time.monotonic()
            elif not subscriber:
                self._raw_demand_at = time.monotonic()
            if not self._raw_frame_condition.wait_for(has_new_frame, timeout=timeout):
                return None, cursor
            if overlay:
                return self._latest_stream_jpeg, (
                    self._stream_generation,
                    self._latest_stream_frame_id,
                )
            cached = self._raw_jpeg
            if cached is not None and cached[0] == (
                self._stream_generation,
                self._latest_raw_frame_id,
            ):
                return cached[1], cached[0]

        # Encoded outside the camera lock, once per frame. The frame is chosen after taking
        # the encode lock, so a viewer that waited encodes the newest frame (or reuses it),
        # never an older one over a newer cached frame.
        with self._raw_encode_lock:
            with self._lock:
                if self._latest_raw_frame is None:
                    return None, cursor
                next_cursor = (self._stream_generation, self._latest_raw_frame_id)
                if self._raw_jpeg is not None and self._raw_jpeg[0] >= next_cursor:
                    return self._raw_jpeg[1], self._raw_jpeg[0]
                frame = self._latest_raw_frame.copy()
            encoded = self._frame_renderer.encode_frame(frame)
            with self._lock:
                if self._stream_generation != next_cursor[0]:
                    return None, cursor
                if self._raw_jpeg is None or self._raw_jpeg[0] < next_cursor:
                    self._raw_jpeg = (next_cursor, encoded)
        return encoded, next_cursor

    def _capture_wants_frame(self, session: ProcessingSession) -> bool:
        """Whether capture should convert the frame it just received.

        The processing loop takes the newest frame when it is ready, so a frame converted
        while it is still busy would be replaced unseen. One is converted when the loop is
        waiting (keeping its frame fresh), before the first frame, or for a raw preview viewer
        at the preview rate.
        """
        with self._lock:
            if not self._is_current_session_locked(session):
                return False
            now = time.monotonic()
            # Called once per frame the camera delivers: learn its cadence.
            if self._last_grab_at is not None:
                interval = now - self._last_grab_at
                if 0 < interval < 5:
                    self._source_interval = (
                        interval
                        if self._source_interval is None
                        else 0.9 * self._source_interval + 0.1 * interval
                    )
            self._last_grab_at = now
            if self._processing_waiting or self._latest_raw_frame is None:
                return True
            viewer = self._raw_viewers > 0 or (
                self._raw_demand_at is not None and now - self._raw_demand_at <= RAW_DEMAND_SECONDS
            )
            if not viewer:
                return False
            # Compared grab to grab: the previous frame's publish happens after its retrieve
            # and resize, so measuring from it would skip every other frame at the source rate.
            interval = 1.0 / max(session.config.stream_fps, 1.0)
            due = self._viewer_grant_at is None or now - self._viewer_grant_at >= 0.9 * interval
            if due:
                self._viewer_grant_at = now
            return due

    def is_stream_generation_current(self, generation: int) -> bool:
        with self._lock:
            return generation == self._stream_generation

    def _capture_loop(self, session: ProcessingSession) -> None:
        config = session.config
        if not self._is_current_session(session):
            return

        self._opencv_capture_loop(session, self._runtime_stream_url(config))

    def _validate_config_stream(self, config: CameraStartRequest) -> tuple[bool, str]:
        runtime_stream_url = self._runtime_stream_url(config)
        ok, message = validate_stream(runtime_stream_url)
        return ok, redact_stream_credentials(message)

    def _runtime_stream_url(self, config: CameraStartRequest) -> str:
        return build_authenticated_stream_url(config.stream_url, config.username, config.password)

    def _opencv_capture_loop(self, session: ProcessingSession, stream_url: str) -> None:
        self._capture_worker.run(session, stream_url)

    def _mark_reconnecting(self, session: ProcessingSession, message: str) -> None:
        with self._raw_frame_condition:
            if not self._is_current_session_locked(session):
                return
            safe_message = redact_stream_credentials(message)
            if not session.config.auto_reconnect:
                self._state = RuntimeState(running=False, status="failed", error=safe_message)
                session.stop_event.set()
            else:
                self._state = RuntimeState(running=True, status="reconnecting", error=safe_message)
            self._area_interrupt_requested = True
            self._invalidate_stream_frames_locked()
            self._persist_session_locked()
            self._raw_frame_condition.notify_all()
        logger.warning(
            "Camera pipeline reconnecting.",
            extra={
                "enterprise_id": self._enterprise_id,
                "camera_id": session.config.camera_id,
                "status": "reconnecting",
            },
        )

    def _publish_raw_frame(
        self,
        session: ProcessingSession,
        frame: np.ndarray,
        captured_at: float | None = None,
        captured_wall: datetime | None = None,
        source_index: int | None = None,
    ) -> None:
        with self._raw_frame_condition:
            if not self._is_current_session_locked(session):
                return
            self._latest_raw_frame = frame
            self._latest_raw_frame_id += 1
            self._latest_raw_frame_source_index = (
                source_index if source_index is not None else self._latest_raw_frame_id
            )
            self._latest_raw_frame_captured_at = (
                captured_at if captured_at is not None else time.monotonic()
            )
            self._latest_raw_frame_captured_wall = captured_wall
            self._state.status = "running"
            self._state.error = None
            self._raw_frame_condition.notify_all()

    def _processing_loop(self, session: ProcessingSession) -> None:
        config = session.config
        if not self._is_current_session(session):
            return

        last_processed_frame_id = 0
        last_source_index = 0
        frame_interval = 1.0 / _processing_fps(
            config.processing_fps, self._tracker.target_processing_fps
        )
        last_cleanup_at = time.monotonic()
        last_identity_sweep_at = time.monotonic()

        try:
            if not config.preview_only:
                self._tracker.warmup()
            while not session.stop_event.is_set() and self._is_current_session(session):
                if time.monotonic() - last_identity_sweep_at >= PENDING_IDENTITY_SWEEP_SECONDS:
                    self._finalize_pending_identities()
                    last_identity_sweep_at = time.monotonic()
                if (
                    config.analysis_mode == "entrance_exit"
                    and time.monotonic() - last_cleanup_at >= 3600
                ):
                    self._visitor_registry.cleanup_expired()
                    last_cleanup_at = time.monotonic()

                frame, frame_id, captured_at, generation, captured_wall, source_index = (
                    self._wait_for_latest_frame(session, last_processed_frame_id)
                )
                if frame is None:
                    with self._counting_lock:
                        self._tick_area(time.monotonic())
                    continue

                started_at = time.monotonic()
                self._frame_analysed = False
                # Counting and the saved crossing use the frame's moment, not when inference
                # finished. Capture records it at decode; otherwise derive it from the frame age.
                observed_wall = captured_wall or datetime.now(UTC) - timedelta(
                    seconds=max(0.0, started_at - captured_at) if captured_at is not None else 0.0
                )
                tracks = self._detect_and_count(
                    session,
                    frame,
                    config.tracking_confidence,
                    config.counting_confidence,
                    observed_at=captured_at,
                    generation=generation,
                    observed_wall=observed_wall,
                )
                # Camera frames received but not analysed, published or not.
                skipped_frames = max(0, source_index - last_source_index - 1)
                last_processed_frame_id = frame_id
                last_source_index = source_index

                with self._lock:
                    if not self._is_current_session_locked(session):
                        return
                    if generation != self._stream_generation:
                        continue
                    self._latest_processed_frame = frame
                    self._latest_processed_frame_id = frame_id
                    self._latest_processed_at = time.monotonic()
                    if config.analysis_mode == "entrance_exit":
                        self._last_analysed_business_date = establishment_business_date(
                            observed_wall
                        )
                    self._latest_tracks = tracks
                    self._state.status = "running"
                    self._state.error = None
                    self._processing_frames_skipped += skipped_frames
                    frame_age_ms = None
                    if captured_at is not None:
                        frame_age_ms = max(0.0, (started_at - captured_at) * 1000.0)
                        self._processing_frame_age_ms = frame_age_ms
                        self._processing_latency_ms = max(
                            0.0, (time.monotonic() - captured_at) * 1000.0
                        )
                    if self._frame_analysed:
                        # Only frames the detector analysed (not calibration preview frames).
                        self._record_completed_frame_locked(time.monotonic(), frame_age_ms)
                    self._raw_frame_condition.notify_all()

                elapsed = time.monotonic() - started_at
                # Keep the configured rate even when capture runs ahead: the next frame read is
                # always the newest one, so pacing never makes overlays lag the video, while
                # running flat out would starve the other cameras of shared compute.
                remaining = frame_interval - elapsed
                if remaining > 0:
                    session.stop_event.wait(remaining)
        except Exception as exc:
            self._set_session_error(session, str(exc))
        finally:
            with self._counting_lock:
                if self._is_current_session(session) or (
                    self._active_session is None and self._config is config
                ):
                    self._finish_area_safely("processing_stopped")
            with self._lock:
                if self._is_current_session_locked(session):
                    self._state.running = False
                if self._is_current_session_locked(session) and self._state.status not in {
                    "error",
                    "failed",
                }:
                    self._state.status = "stopped"

    def _stream_encoding_loop(self, session: ProcessingSession) -> None:
        config = session.config
        if not self._is_current_session(session):
            return

        last_encoded_processed_frame_id = 0
        frame_interval = 1.0 / max(config.stream_fps, 1.0)

        try:
            while not session.stop_event.is_set() and self._is_current_session(session):
                frame_snapshot = self._next_display_frame_snapshot(
                    session, last_encoded_processed_frame_id, timeout=1.0
                )
                if frame_snapshot is None:
                    continue
                if not self._overlay_stream_wanted():
                    # Nobody is watching: skip drawing and encoding, which cost CPU per frame.
                    last_encoded_processed_frame_id = frame_snapshot[1]
                    continue

                (
                    frame,
                    processed_frame_id,
                    tracks,
                    tripwire_position,
                    entry_line,
                    exit_line,
                    roi,
                    reverse_direction,
                    entry_count,
                    exit_count,
                    occupancy_count,
                    generation,
                ) = frame_snapshot

                started_at = time.monotonic()
                if session.config.analysis_mode == "open_space" and session.config.open_space:
                    display_frame = self._frame_renderer.render_area_frame(
                        frame, tracks, session.config.open_space, self.area_state()
                    )
                else:
                    display_frame = self._frame_renderer.render_display_frame(
                        frame,
                        tracks,
                        tripwire_position,
                        entry_line,
                        exit_line,
                        roi,
                        reverse_direction,
                    )
                encoded = self._frame_renderer.encode_frame(display_frame)

                with self._raw_frame_condition:
                    if not self._is_current_session_locked(session):
                        return
                    if generation != self._stream_generation:
                        continue
                    self._latest_stream_jpeg = encoded
                    self._latest_stream_frame_id += 1
                    self._latest_stream_encoded_at = time.monotonic()
                    last_encoded_processed_frame_id = processed_frame_id
                    self._raw_frame_condition.notify_all()

                elapsed = time.monotonic() - started_at
                remaining = frame_interval - elapsed
                if remaining > 0:
                    session.stop_event.wait(remaining)
        except Exception as exc:
            self._set_session_error(session, str(exc))

    def _record_completed_frame_locked(self, now: float, frame_age_ms: float | None) -> None:
        """Record one completed analysis and update the sustained low-rate notice.

        The rate comes from frames actually completed in the current stream over the last
        ``RATE_WINDOW_SECONDS``, so a stall adds no samples and a reconnect starts again.
        The notice turns on below LOW_PROCESSING_FPS once that much history exists, and off
        at LOW_PROCESSING_CLEAR_FPS, so it does not flicker around one threshold.
        """
        if self._completed_frames and now - self._completed_frames[-1][0] > (
            RATE_SAMPLE_MAX_GAP_SECONDS
        ):
            # A gap (stall or pause) starts a new window: older samples say nothing about now.
            self._completed_frames.clear()
            self._low_rate_active = False
        self._frames_analysed += 1
        self._completed_frames.append((now, frame_age_ms if frame_age_ms is not None else -1.0))
        rate = self._windowed_rate_locked(now)
        if rate is None:
            return
        if rate < LOW_PROCESSING_FPS:
            self._low_rate_active = True
        elif rate >= LOW_PROCESSING_CLEAR_FPS:
            self._low_rate_active = False

    def _windowed_rate_locked(self, now: float) -> float | None:
        """Completed analyses per second over the window, once the window is full."""
        if not self._completed_frames:
            return None
        if now - self._completed_frames[0][0] < LOW_PROCESSING_SECONDS:
            return None
        recent = [at for at, _ in self._completed_frames if now - at <= RATE_WINDOW_SECONDS]
        if len(recent) < 2 or recent[-1] <= recent[0]:
            return 0.0
        return (len(recent) - 1) / (recent[-1] - recent[0])

    def _low_processing_rate_locked(self, now: float) -> bool:
        """The notice, while running and still completing analyses (not stalled or starting)."""
        last = self._completed_frames[-1][0] if self._completed_frames else None
        return bool(
            self._low_rate_active
            and self._state.running
            and self._state.status == "running"
            and self._config is not None
            and not self._config.preview_only
            and last is not None
            and now - last <= RATE_SAMPLE_MAX_GAP_SECONDS
        )

    def _frame_age_percentiles_locked(self) -> tuple[float | None, float | None]:
        ages = sorted(age for _, age in self._completed_frames if age >= 0)
        if not ages:
            return None, None
        return ages[len(ages) // 2], ages[min(len(ages) - 1, round(0.95 * (len(ages) - 1)))]

    def _overlay_stream_wanted(self) -> bool:
        with self._lock:
            demand_at = self._stream_demand_at
        return demand_at is not None and time.monotonic() - demand_at <= STREAM_DEMAND_SECONDS

    def _next_display_frame_snapshot(
        self, session: ProcessingSession, last_encoded_processed_frame_id: int, timeout: float
    ) -> DisplayFrameSnapshot | None:
        with self._raw_frame_condition:
            self._raw_frame_condition.wait_for(
                lambda: (
                    session.stop_event.is_set()
                    or not self._is_current_session_locked(session)
                    or self._latest_processed_frame_id > last_encoded_processed_frame_id
                ),
                timeout=timeout,
            )

            if (
                session.stop_event.is_set()
                or not self._is_current_session_locked(session)
                or self._latest_processed_frame is None
                or self._latest_processed_frame_id <= last_encoded_processed_frame_id
            ):
                return None

            counts = self._counter.counts
            return (
                self._latest_processed_frame.copy(),
                self._latest_processed_frame_id,
                list(self._latest_tracks),
                self._counter.tripwire_position,
                self._counter.entry_line,
                self._counter.exit_line,
                session.config.roi,
                self._counter.reverse_direction,
                counts.entry,
                counts.exit,
                counts.occupancy,
                self._stream_generation,
            )

    def _wait_for_latest_frame(
        self, session: ProcessingSession, last_processed_frame_id: int
    ) -> tuple[np.ndarray | None, int, float | None, int, datetime | None, int]:
        with self._raw_frame_condition:
            # Capture converts a frame for the loop only while it waits here.
            self._processing_waiting = True
            try:
                self._raw_frame_condition.wait_for(
                    lambda: (
                        session.stop_event.is_set()
                        or not self._is_current_session_locked(session)
                        or self._fresh_frame_ready_locked(last_processed_frame_id)
                    ),
                    timeout=1.0,
                )
            finally:
                self._processing_waiting = False

            if (
                session.stop_event.is_set()
                or not self._is_current_session_locked(session)
                or not self._fresh_frame_ready_locked(last_processed_frame_id)
            ):
                return (
                    None,
                    last_processed_frame_id,
                    None,
                    self._stream_generation,
                    None,
                    self._latest_raw_frame_source_index,
                )

            frame = self._latest_raw_frame
            assert frame is not None  # checked by _fresh_frame_ready_locked
            return (
                frame.copy(),
                self._latest_raw_frame_id,
                self._latest_raw_frame_captured_at,
                self._stream_generation,
                self._latest_raw_frame_captured_wall,
                self._latest_raw_frame_source_index,
            )

    def _fresh_frame_ready_locked(self, last_processed_frame_id: int) -> bool:
        """A newer frame is in the slot and recent enough to analyse.

        A frame converted while analysis was busy can wait in the slot through a whole
        inference; it is skipped, and capture converts its replacement while the loop waits.
        """
        if self._latest_raw_frame is None or self._latest_raw_frame_id <= last_processed_frame_id:
            return False
        captured_at = self._latest_raw_frame_captured_at
        if captured_at is None:
            return True
        interval = self._source_interval
        limit = (
            max(MIN_FRESH_FRAME_SECONDS, FRESH_FRAME_INTERVALS * interval)
            if interval is not None
            else FRESH_FRAME_FALLBACK_SECONDS
        )
        return time.monotonic() - captured_at <= limit

    def raw_viewer_started(self) -> None:
        with self._lock:
            self._raw_viewers += 1

    def raw_viewer_stopped(self) -> None:
        with self._lock:
            self._raw_viewers = max(0, self._raw_viewers - 1)

    def _detect_and_count(
        self,
        session: ProcessingSession,
        frame: np.ndarray,
        tracking_confidence: float,
        counting_confidence: float | None = None,
        observed_at: float | None = None,
        generation: int | None = None,
        observed_wall: datetime | None = None,
    ) -> list[DisplayTrack]:
        with self._counting_lock:
            if not self._is_current_session(session):
                return []
            if generation is not None:
                if self._motion_generation is not None and generation != self._motion_generation:
                    self._forget_motion_after_gap()
                self._motion_generation = generation
            self._counting_generation = generation
            try:
                return self._detect_and_count_for_mode(
                    session,
                    frame,
                    tracking_confidence,
                    counting_confidence,
                    observed_at,
                    observed_wall,
                )
            finally:
                self._counting_generation = None

    def _forget_motion_after_gap(self) -> None:
        """People moved unseen while the stream was down; restart tracks and partial crossings.

        Counts are kept. Track numbering continues, so no new person reuses an earlier key.
        """
        self._tracker.reset_tracking(restart_ids=False)
        self._identity_resolver.forget_tracks()
        self._counting_track_resolver.forget_tracks()
        self._counter.tracks.clear()

    def _frame_is_current_locked(self) -> bool:
        """Whether the frame being counted still belongs to the live stream connection."""
        return (
            self._counting_generation is None
            or self._counting_generation == self._stream_generation
        )

    def _detect_and_count_for_mode(
        self,
        session: ProcessingSession,
        frame: np.ndarray,
        tracking_confidence: float,
        counting_confidence: float | None,
        observed_at: float | None,
        observed_wall: datetime | None = None,
    ) -> list[DisplayTrack]:
        if session.config.analysis_mode == "open_space":
            return self._detect_area(
                session,
                frame,
                tracking_confidence,
                counting_confidence or tracking_confidence,
                observed_at if observed_at is not None else time.monotonic(),
            )
        return self._detect_and_count_locked(
            session,
            frame,
            tracking_confidence,
            counting_confidence,
            observed_at=observed_at,
            observed_wall=observed_wall,
        )

    def _detect_and_count_locked(
        self,
        session: ProcessingSession,
        frame: np.ndarray,
        tracking_confidence: float,
        counting_confidence: float | None = None,
        *,
        observed_at: float | None = None,
        observed_wall: datetime | None = None,
    ) -> list[DisplayTrack]:
        counting_confidence = (
            counting_confidence if counting_confidence is not None else tracking_confidence
        )
        frame_height, frame_width = frame.shape[:2]
        # ReID deadlines and queues run on processing time; crossings use the frame's time.
        now = time.monotonic()
        frame_at = observed_at if observed_at is not None and observed_at <= now else now
        frame_wall = observed_wall or datetime.now(UTC)
        self._apply_reid_results(session, now)
        self._flush_pending_entry_events(session, now)
        source_tracks = self._tracker.track_people(frame, tracking_confidence)
        self._frame_analysed = True
        with self._lock:
            if not self._is_current_session_locked(session) or not self._frame_is_current_locked():
                return []
        tracks = self._identity_resolver.resolve(source_tracks, now, frame_width, frame_height)
        # Physical continuity follows the frames' own timing, so a slow dispatch between two
        # frames captured close together does not break a crossing into two tracks.
        counting_tracks = self._counting_track_resolver.resolve(
            source_tracks, frame_at, frame_width, frame_height
        )
        counting_track_ids = {track.source_track_id: track.track_id for track in counting_tracks}
        for track in tracks:
            self._remember_track_key(
                track.track_id, f"{session.event_scope}:{track.source_track_id}"
            )
        occlusion = occlusion_fractions({track.track_id: track.bbox for track in source_tracks})
        if self._establishment_registry is not None and session.config.camera_id is not None:
            self._establishment_registry.update_present_tracks(
                session.config.camera_id,
                {f"{session.event_scope}:{track.source_track_id}" for track in tracks},
                frame_wall,
            )

        display_tracks: list[DisplayTrack] = []
        self._counter.begin_frame(frame_at)
        self._appearance_buffer.begin_frame(self._counter.frame_index)
        self._quality_appearance_buffer.begin_frame(self._counter.frame_index)

        for track in tracks:
            if not self._is_current_session(session):
                return []
            counting_confidence_passed = track.confidence >= counting_confidence

            inside_roi = track_inside_roi(
                track.counting_point,
                track.centroid,
                track.bbox,
                frame_width,
                frame_height,
                session.config.roi,
            )
            if not counting_confidence_passed:
                continue

            counting_eligible = inside_roi and counting_confidence_passed
            counting_track_id = counting_track_ids.get(track.source_track_id, track.source_track_id)
            if counting_eligible and _fast_reid_enabled(self._effective_reid_mode):
                self._schedule_track_embedding(
                    session,
                    frame,
                    track,
                    frame_width,
                    frame_height,
                    now,
                    occlusion=occlusion.get(track.source_track_id, 0.0),
                )
                if (
                    self._establishment_registry is not None
                    and session.config.camera_id is not None
                    and session.config.unique_counting_mode == "estimated_reid"
                    and self._track_has_reid_consensus(track.track_id)
                    and (embedding := self._appearance_buffer.embedding_for_track(track.track_id))
                    is not None
                ):
                    self._establishment_registry.refresh_track(
                        camera_id=session.config.camera_id,
                        track_key=f"{session.event_scope}:{track.source_track_id}",
                        observed_at=frame_wall,
                        embedding=embedding,
                        model_name=self._reidentifier.embedding_space,
                        quality_embedding=self._quality_appearance_buffer.embedding_for_track(
                            track.track_id
                        ),
                        quality_model_name=self._quality_reidentifier.embedding_space,
                        sex_evidence=self._sex_evidence(track.track_id),
                        view_embedding=self._appearance_buffer.recent_embedding_for_track(
                            track.track_id
                        ),
                    )
            directions = (
                self._counter.update_many(
                    counting_track_id,
                    track.counting_point,
                    frame_width,
                    frame_height,
                    track.bbox,
                )
                if counting_eligible
                else []
            )
            visitor_decision = None
            visitor_id = self._visitor_registry.visitor_id_for_track(track.track_id)
            pending_unique_entry = False
            for direction in directions:
                event_id = uuid4().hex
                event_decision = None
                if direction == "entry":
                    event_decision = self._resolve_or_queue_unique_entry(
                        session, track, now, event_id, observed_wall=frame_wall
                    )
                    if event_decision is None:
                        pending_unique_entry = True
                        self._persist_count_event(
                            session,
                            track,
                            direction,
                            VisitorDecision(
                                None,
                                False,
                                None,
                                "pending",
                                "pending",
                                self._visitor_registry.business_date_for(frame_wall),
                            ),
                            event_id=event_id,
                            observed_wall=frame_wall,
                        )
                        continue
                saved = self._persist_count_event(
                    session,
                    track,
                    direction,
                    event_decision,
                    event_id=event_id,
                    observed_wall=frame_wall,
                )
                if direction == "entry":
                    resolved = saved or (
                        None if event_decision is ESTABLISHMENT_DECIDES else event_decision
                    )
                    if resolved is not None:
                        visitor_decision = resolved
                        visitor_id = resolved.visitor_id
            display_tracks.append(
                DisplayTrack(
                    track_id=track.track_id,
                    source_track_id=track.source_track_id,
                    bbox=track.bbox,
                    confidence=track.confidence,
                    centroid=(int(track.centroid.x), int(track.centroid.y)),
                    trigger_point=(int(track.counting_point.x), int(track.counting_point.y)),
                    direction=directions[-1] if directions else None,
                    visitor_id=visitor_id,
                    is_unique_entry=visitor_decision.is_unique_entry if visitor_decision else None,
                    reid_score=visitor_decision.reid_score if visitor_decision else None,
                    reid_decision=visitor_decision.reid_decision
                    if visitor_decision
                    else ("pending" if pending_unique_entry else None),
                    identity_confidence=visitor_decision.identity_confidence
                    if visitor_decision
                    else ("pending" if pending_unique_entry else None),
                    inside_roi=inside_roi,
                    counting_eligible=counting_eligible,
                    identity_state=track.identity_state,
                    identity_score=track.identity_score,
                    identity_source=track.identity_source,
                    counting_debug=_counting_debug(
                        self._counter.debug_state(counting_track_id),
                        counting_track_id,
                        inside_roi=inside_roi,
                        counting_confidence_passed=counting_confidence_passed,
                        tracking_confidence=tracking_confidence,
                        counting_confidence=counting_confidence,
                    ),
                    sex_estimate=self._live_sex_estimate(track.track_id),
                )
            )

        for source_track in source_tracks:
            if source_track.track_id > 0 or source_track.confidence < counting_confidence:
                continue
            inside_roi = track_inside_roi(
                source_track.counting_point,
                source_track.centroid,
                source_track.bbox,
                frame_width,
                frame_height,
                session.config.roi,
            )
            display_tracks.append(
                DisplayTrack(
                    track_id=source_track.track_id,
                    source_track_id=source_track.track_id,
                    bbox=source_track.bbox,
                    confidence=source_track.confidence,
                    centroid=(int(source_track.centroid.x), int(source_track.centroid.y)),
                    trigger_point=(
                        int(source_track.counting_point.x),
                        int(source_track.counting_point.y),
                    ),
                    inside_roi=inside_roi,
                    counting_eligible=False,
                    identity_state="unconfirmed",
                    identity_source="detector",
                )
            )

        return display_tracks

    def _begin_area(self, config: CameraStartRequest, run_id: str | None = None) -> None:
        if config.open_space is None:
            return
        anchor = time.monotonic()
        self._area_tracker = AreaVisitTracker(
            config.open_space, anchor=anchor, wall_anchor=datetime.now(UTC)
        )
        registry = self._establishment_registry
        self._area_repo = AreaRepository(
            registry.database
            if registry is not None and registry.database.enterprise_id == self._enterprise_id
            else LocalDatabase(self._app_data_dir, self._enterprise_id)
        )
        self._area_observed.clear()
        self._area_run_id = run_id or uuid4().hex
        self._area_revision_id = self._area_repo.start(
            self._area_run_id,
            config.camera_id or 0,
            config.camera_name or "Camera",
            config.open_space.model_dump(mode="json"),
            self._area_tracker.timestamp(anchor),
        )
        self._area_pending.clear()
        self._area_last_signature = None
        self._counting_track_resolver.reset()
        self._area_linker.reset()
        self._area_frame_index = 0
        self._appearance_buffer.reset()
        self._quality_appearance_buffer.reset()
        self._refresh_area_unique_visitors(config.camera_id)
        self._publish_area_snapshot()

    def _refresh_area_unique_visitors(self, camera_id: int | None) -> None:
        """Re-read the zone's unique visitors from the establishment observations.

        The zone shows the same identities Reports counts (one establishment-wide gallery), so a
        camera's figure never disagrees with the report; with one camera they are equal.
        """
        registry = self._establishment_registry
        if registry is None or camera_id is None:
            self._area_unique_visitors = None
            return
        business_date = establishment_business_date(datetime.now(UTC))
        self._area_unique_visitors = (
            business_date,
            registry.repository.camera_unique_count(camera_id, business_date),
        )

    def _publish_area_snapshot(self) -> None:
        tracker = self._area_tracker
        if tracker is None:
            return
        snapshot = {
            **tracker.snapshot(),
            "revision_id": self._area_revision_id,
            "run_id": self._area_run_id,
            "observed_at": tracker.timestamp(tracker.last_frame_at)
            if tracker.last_frame_at is not None
            else None,
        }
        unique = self._area_unique_visitors
        unique_available = bool(
            unique is not None
            and self._config is not None
            and not self._config.preview_only
            and self._config.unique_counting_mode == "estimated_reid"
            and _fast_reid_enabled(self._effective_reid_mode)
            and self._reidentifier.status()["reid_model_ready"]
        )
        snapshot.update(
            unique_visitors_available=unique_available,
            unique_visitors=unique[1] if unique is not None and unique_available else None,
            unique_visitors_date=unique[0] if unique is not None else None,
        )
        with self._lock:
            self._area_snapshot = snapshot
            self._area_snapshot_at = tracker.last_frame_at

    def area_state(self) -> dict[str, Any] | None:
        with self._lock:
            snapshot = deepcopy(self._area_snapshot)
            observed_at = self._area_snapshot_at
        if snapshot is not None and (observed_at is None or time.monotonic() - observed_at > 5):
            snapshot.update(available=False, presence=None)
        if snapshot is not None and snapshot.get(
            "unique_visitors_date"
        ) != establishment_business_date(datetime.now(UTC)):
            snapshot.update(unique_visitors_available=False, unique_visitors=None)
        return snapshot

    def _save_area(self, now: float, force: bool = False) -> None:
        tracker, repo, run_id = self._area_tracker, self._area_repo, self._area_run_id
        if tracker is None or repo is None or run_id is None:
            return
        self._publish_area_snapshot()
        self._area_pending.extend(tracker.drain())
        state = tracker.snapshot()
        signature = (
            state["presence"],
            state["temporarily_missing"],
            state["available"],
            tuple(record["visit_id"] for record in state["active_visits"]),
        )
        if (
            not force
            and not self._area_pending
            and signature == self._area_last_signature
            and now - self._area_last_save < 2
        ):
            return
        at = tracker.timestamp(tracker.last_frame_at if tracker.last_frame_at is not None else now)
        # The zone's checkpoint and its report observations commit together, or neither.
        with self._atomic():
            repo.checkpoint(run_id, tracker.active_records(), self._area_pending, state, at)
            self._save_establishment_visits([*tracker.active_records(), *self._area_pending])
        previous_unique = self._area_unique_visitors
        self._refresh_area_unique_visitors(self._config.camera_id if self._config else None)
        if self._area_unique_visitors != previous_unique:
            self._publish_area_snapshot()
        self._area_pending.clear()
        self._area_last_signature = signature
        self._area_last_save = now
        if now - self._area_last_cleanup >= 60:
            repo.cleanup(datetime.now(UTC))
            self._area_last_cleanup = now

    def _tick_area(self, now: float, *, has_frame: bool = False) -> None:
        tracker = self._area_tracker
        if tracker is None:
            return
        wall_elapsed = (datetime.now(UTC) - tracker.wall_anchor).total_seconds()
        if abs(wall_elapsed - (now - tracker.anchor)) > 5 and self._config is not None:
            self._finish_area("clock_discontinuity")
            self._begin_area(self._config)
            return
        if now < tracker.anchor:
            return
        if has_frame:
            tracker.tick(now)
        elif (
            tracker.last_frame_at is not None
            and now - tracker.last_frame_at > tracker.config.gap_grace_seconds
        ):
            tracker.available = False
        if self._area_interrupt_requested or (
            tracker.last_frame_at is not None and now - tracker.last_frame_at > 5
        ):
            self._finish_area("stream_interrupted")
            if self._config is not None:
                self._begin_area(self._config)
            self._area_interrupt_requested = False
            return
        self._save_area(now)

    def _finish_area_safely(self, reason: str) -> None:
        try:
            self._finish_area(reason)
        except Exception:
            logger.exception("Unable to finalize local area observations.")
            with self._lock:
                self._state = RuntimeState(
                    running=False,
                    status="failed",
                    error="Unable to save local area observations. Check disk space and restart the camera.",
                )

    def _finish_area(self, reason: str) -> None:
        tracker, repo, run_id = self._area_tracker, self._area_repo, self._area_run_id
        if tracker is None or repo is None or run_id is None:
            return
        now = time.monotonic()
        tracker.interrupt(now, reason)
        self._save_area(now, force=True)
        repo.end(run_id, reason, tracker.timestamp(now))

    def _detect_area(
        self,
        session: ProcessingSession,
        frame: np.ndarray,
        tracking_confidence: float,
        counting_confidence: float,
        observed_at: float,
    ) -> list[DisplayTrack]:
        tracker = self._area_tracker
        if tracker is None:
            return []
        self._tick_area(observed_at, has_frame=True)
        tracker = self._area_tracker
        if tracker is None:
            return []
        height, width = frame.shape[:2]
        source_tracks = self._tracker.track_people(frame, tracking_confidence)
        self._frame_analysed = True
        with self._lock:
            if not self._is_current_session_locked(session) or not self._frame_is_current_locked():
                return []
        if time.monotonic() - observed_at > 5:
            self._tick_area(time.monotonic())
            return []
        tracks = self._counting_track_resolver.resolve(source_tracks, observed_at, width, height)
        observations = {
            t.track_id: (t.counting_point.x / max(width, 1), t.counting_point.y / max(height, 1))
            for t in tracks
            if t.confidence >= counting_confidence and t.track_id > 0
        }
        if not tracker.update(observations, observed_at):
            return []
        self._area_linker.observe(
            {
                t.track_id: (
                    t.counting_point.x / max(width, 1),
                    t.counting_point.y / max(height, 1),
                )
                for t in tracks
                if t.track_id > 0
            },
            observed_at,
            edges={t.track_id: _frame_edges(t.bbox, width, height) for t in tracks},
        )
        if self._establishment_registry is not None and session.config.camera_id is not None:
            self._establishment_registry.update_present_tracks(
                session.config.camera_id,
                {f"{self._area_run_id}:{track_id}" for track_id in tracker.observed_track_ids},
                parse_area_timestamp(tracker.timestamp(observed_at)),
            )
        self._area_frame_index += 1
        self._appearance_buffer.begin_frame(self._area_frame_index)
        self._quality_appearance_buffer.begin_frame(self._area_frame_index)
        occlusion = occlusion_fractions({track.track_id: track.bbox for track in source_tracks})
        self._update_area_visitors(
            session, frame, tracks, tracker, width, height, observed_at, occlusion
        )
        self._save_area(observed_at)
        return [
            DisplayTrack(
                track_id=t.track_id,
                source_track_id=t.source_track_id,
                bbox=t.bbox,
                confidence=t.confidence,
                centroid=(int(t.centroid.x), int(t.centroid.y)),
                trigger_point=(int(t.counting_point.x), int(t.counting_point.y)),
                # Counted means inside the monitored zone, not merely confident enough.
                inside_roi=t.track_id in tracker.observed_track_ids,
                counting_eligible=t.track_id in tracker.observed_track_ids,
                sex_estimate=self._live_sex_estimate(t.track_id),
            )
            for t in tracks
        ]

    def _update_area_visitors(
        self,
        session: ProcessingSession,
        frame: np.ndarray,
        tracks: list[ResolvedTrack],
        tracker: AreaVisitTracker,
        width: int,
        height: int,
        now: float,
        occlusion: dict[int, float] | None = None,
    ) -> None:
        """Collect appearance samples for tracks in the zone.

        Identity is resolved once, by the establishment gallery when visits are saved
        (``_save_establishment_visits``); the zone keeps no gallery of its own.
        """
        if session.config.unique_counting_mode != "estimated_reid":
            return
        if not _fast_reid_enabled(self._effective_reid_mode):
            return
        observed_ids = tracker.observed_track_ids
        inside = {t.track_id: t for t in tracks if t.track_id in observed_ids}
        # A sample requested while a person was in the zone still describes them after they
        # step out or before their visit is confirmed; keep it for every track still in view.
        current = {t.track_id: t for t in tracks if t.track_id > 0}
        for worker, buffer, max_age in (
            (self._reid_worker, self._appearance_buffer, FAST_REID_RESULT_MAX_AGE_SECONDS),
            (
                self._quality_reid_worker,
                self._quality_appearance_buffer,
                QUALITY_REID_RESULT_MAX_AGE_SECONDS,
            ),
        ):
            for result in worker.poll(session.session_id):
                track = current.get(result.track_id)
                if (
                    track is None
                    or track.source_track_id != result.source_track_id
                    or result.embedding is None
                    or result.requested_at < tracker.anchor
                    or self._reid_result_is_stale(result.requested_at, now, max_age)
                ):
                    continue
                # Appearance matching never remaps the physical tracks that own dwell timers.
                buffer.record_sample(
                    track.track_id, result.embedding, result.quality, self._area_frame_index
                )
        self._link_resumed_area_tracks(session, inside, now)
        for track in inside.values():
            self._schedule_track_embedding(
                session,
                frame,
                track,
                width,
                height,
                now,
                frame_index=self._area_frame_index,
                occlusion=(occlusion or {}).get(track.source_track_id, 0.0),
            )

    def _link_resumed_area_tracks(
        self, session: ProcessingSession, inside: dict[int, ResolvedTrack], now: float
    ) -> None:
        """Join a zone track that resumed a briefly hidden person to that person's track.

        Dwell visits stay with their own physical tracks; only the visitor identity is shared.
        """
        registry, tracker = self._establishment_registry, self._area_tracker
        for track_id in inside:
            if not self._track_has_reid_consensus(track_id):
                continue
            embedding = self._appearance_buffer.embedding_for_track(track_id)
            self._area_linker.remember_appearance(track_id, embedding)
            if not self._area_linker.needs_link_decision(track_id, now):
                continue
            predecessor = self._area_linker.link(track_id, embedding)
            if (
                predecessor is None
                or registry is None
                or tracker is None
                or session.config.camera_id is None
            ):
                continue
            registry.link_track(
                camera_id=session.config.camera_id,
                track_key=f"{self._area_run_id}:{track_id}",
                predecessor_track_key=f"{self._area_run_id}:{predecessor}",
                observed_at=parse_area_timestamp(tracker.timestamp(now)),
            )

    def _remember_track_key(self, stable_track_id: int, track_key: str) -> None:
        self._stable_track_keys.pop(stable_track_id, None)
        self._stable_track_keys[stable_track_id] = track_key
        while len(self._stable_track_keys) > MAX_REMEMBERED_TRACK_KEYS:
            self._stable_track_keys.pop(next(iter(self._stable_track_keys)))

    def _finalize_pending_identities(self) -> None:
        registry = self._establishment_registry
        if registry is None:
            return
        try:
            registry.finalize_pending(datetime.now(UTC))
        except Exception:
            logger.exception("Unable to settle pending visitor identities.")

    def _schedule_track_embedding(
        self,
        session: ProcessingSession,
        frame: np.ndarray,
        track: ResolvedTrack,
        frame_width: int,
        frame_height: int,
        now: float,
        *,
        frame_index: int | None = None,
        occlusion: float = 0.0,
    ) -> None:
        frame_index = self._counter.frame_index if frame_index is None else frame_index
        sample_fast = _fast_reid_enabled(
            self._effective_reid_mode
        ) and self._appearance_buffer.should_sample(
            track, frame_width, frame_height, frame_index, occlusion
        )
        sample_quality = _quality_reid_enabled(
            self._effective_reid_mode
        ) and self._quality_appearance_buffer.should_sample(
            track, frame_width, frame_height, frame_index, occlusion
        )
        if not sample_fast and not sample_quality:
            return

        crop = crop_track(frame, track.bbox)
        if crop is None:
            return

        quality = self._appearance_buffer.quality_score(track, frame_width, frame_height)
        if sample_fast:
            submitted = self._reid_worker.submit(
                session_id=session.session_id,
                track_id=track.track_id,
                source_track_id=track.source_track_id,
                crop=crop,
                quality=quality,
                requested_at=now,
            )
            if submitted:
                self._appearance_buffer.mark_sample_requested(track.track_id, frame_index)

        if sample_quality:
            quality_submitted = self._quality_reid_worker.submit(
                session_id=session.session_id,
                track_id=track.track_id,
                source_track_id=track.source_track_id,
                crop=crop,
                quality=self._quality_appearance_buffer.quality_score(
                    track, frame_width, frame_height
                ),
                requested_at=now,
            )
            if quality_submitted:
                self._quality_appearance_buffer.mark_sample_requested(track.track_id, frame_index)

    def _resolve_unique_entry(
        self,
        session: ProcessingSession,
        track: ResolvedTrack,
        observed_wall: datetime | None = None,
    ) -> VisitorDecision:
        embedding = self._appearance_buffer.embedding_for_track(track.track_id)
        quality_embedding = self._quality_appearance_buffer.embedding_for_track(track.track_id)

        with self._lock:
            camera_id = self._config.camera_id if self._config else None

        if not self._is_current_session(session):
            return VisitorDecision(
                visitor_id=None,
                is_unique_entry=True,
                reid_score=None,
                reid_decision="stale_session",
                identity_confidence="degraded",
                business_date=self._visitor_registry.business_date_for(
                    observed_wall or datetime.now(UTC)
                ),
            )

        if self._establishment_registry is not None and camera_id is not None:
            # The establishment gallery identifies the entry when it is saved; matching it in a
            # second, per-camera gallery as well would only repeat that work.
            return ESTABLISHMENT_DECIDES
        return self._visitor_registry.resolve_entry(
            track_id=track.track_id,
            camera_id=camera_id,
            embedding=embedding,
            quality_embedding=quality_embedding,
            detection_confidence=track.confidence,
            bbox=track.bbox,
        )

    def _resolve_or_queue_unique_entry(
        self,
        session: ProcessingSession,
        track: ResolvedTrack,
        now: float,
        event_id: str,
        *,
        observed_wall: datetime | None = None,
    ) -> VisitorDecision | None:
        if session.config.unique_counting_mode == "entry_only":
            return self._degraded_unique_entry_decision("entry_only", observed_wall)

        if not _fast_reid_enabled(self._effective_reid_mode):
            return self._degraded_unique_entry_decision("reid_off", observed_wall)

        if self._track_has_reid_consensus(track.track_id):
            return self._resolve_unique_entry(session, track, observed_wall)

        with self._lock:
            if not self._is_current_session_locked(session):
                return self._resolve_unique_entry(session, track, observed_wall)

            key = (session.session_id, event_id)
            if key not in self._pending_entry_events:
                self._pending_entry_events[key] = PendingEntryEvent(
                    event_id=event_id,
                    session_id=session.session_id,
                    track=track,
                    direction="entry",
                    created_at=now,
                    expires_at=now + session.config.pending_reid_wait_seconds,
                    observed_wall=observed_wall,
                )
        return None

    def _degraded_unique_entry_decision(
        self, reason: str, observed_wall: datetime | None = None
    ) -> VisitorDecision:
        """An entry counted without identity, dated by its crossing when that is known."""
        return VisitorDecision(
            visitor_id=None,
            is_unique_entry=True,
            reid_score=None,
            reid_decision=reason,
            identity_confidence="degraded",
            business_date=self._visitor_registry.business_date_for(
                observed_wall or datetime.now(UTC)
            ),
        )

    def _flush_pending_entry_events(
        self, session: ProcessingSession, now: float, force: bool = False
    ) -> None:
        ready_events: list[PendingEntryEvent] = []
        with self._lock:
            for key, event in list(self._pending_entry_events.items()):
                if event.session_id != session.session_id:
                    del self._pending_entry_events[key]
                    continue
                if (
                    force
                    or self._track_has_reid_consensus(event.track.track_id)
                    or now >= event.expires_at
                ):
                    ready_events.append(event)
                    del self._pending_entry_events[key]

        for event in ready_events:
            if not self._is_current_session(session):
                continue
            visitor_decision = self._resolve_unique_entry(session, event.track, event.observed_wall)
            with self._atomic():
                saved = self._observe_establishment_crossing(
                    session,
                    event.track,
                    "entry",
                    event.event_id,
                    final=True,
                    observed_wall=event.observed_wall,
                )
                if visitor_decision is ESTABLISHMENT_DECIDES:
                    visitor_decision = saved or self._degraded_unique_entry_decision(
                        "unidentified", event.observed_wall
                    )
                self._session_store.update_event_identity(
                    event.event_id, visitor_decision.as_event_fields()
                )

    def _track_has_reid_consensus(self, track_id: int) -> bool:
        return (
            self._appearance_buffer.sample_count_for_track(track_id) >= FAST_REID_CONSENSUS_SAMPLES
            or self._quality_appearance_buffer.sample_count_for_track(track_id)
            >= QUALITY_REID_CONSENSUS_SAMPLES
        )

    def _apply_reid_results(self, session: ProcessingSession, now: float) -> None:
        for result in self._reid_worker.poll(session.session_id):
            if result.embedding is None or self._reid_result_is_stale(
                result.requested_at, now, FAST_REID_RESULT_MAX_AGE_SECONDS
            ):
                continue
            canonical_track_id = self._identity_resolver.canonical_track_id(result.track_id)
            resolution = self._identity_resolver.record_embedding(
                result.source_track_id,
                canonical_track_id,
                result.embedding,
                now,
            )
            if resolution is None:
                continue
            if resolution.record_sample:
                self._appearance_buffer.record_sample(
                    resolution.track_id,
                    result.embedding,
                    result.quality,
                    self._counter.frame_index,
                )
            self._apply_identity_resolution(resolution)

        for result in self._quality_reid_worker.poll(session.session_id):
            if result.embedding is None or self._reid_result_is_stale(
                result.requested_at, now, QUALITY_REID_RESULT_MAX_AGE_SECONDS
            ):
                continue
            track_id = self._identity_resolver.canonical_track_id(result.track_id)
            resolution = self._identity_resolver.record_embedding(
                result.source_track_id,
                track_id,
                result.embedding,
                now,
                appearance_space="quality",
            )
            if resolution is None:
                continue
            if resolution.record_sample:
                self._quality_appearance_buffer.record_sample(
                    resolution.track_id,
                    result.embedding,
                    result.quality,
                    self._counter.frame_index,
                )
                self._visitor_registry.record_quality_embedding_for_track(
                    resolution.track_id, result.embedding
                )
            self._apply_identity_resolution(resolution)

    def _reid_result_is_stale(
        self, requested_at: float, now: float, max_age_seconds: float
    ) -> bool:
        if requested_at > now or now - requested_at <= max_age_seconds:
            return False
        with self._lock:
            self._reid_results_stale += 1
        return True

    def _apply_identity_resolution(self, resolution: EmbeddingResolution) -> None:
        if (
            resolution.swapped
            and resolution.swap_from is not None
            and resolution.swap_to is not None
        ):
            logger.info(
                "Confirmed active appearance identity swap; preserving motion counting tracks.",
                extra={
                    "camera_id": self._config.camera_id if self._config else None,
                    "first_track_id": resolution.swap_from,
                    "second_track_id": resolution.swap_to,
                },
            )
        if resolution.remap_from is None or resolution.remap_to is None:
            return
        self._appearance_buffer.remap_track(resolution.remap_from, resolution.remap_to)
        self._quality_appearance_buffer.remap_track(resolution.remap_from, resolution.remap_to)
        self._visitor_registry.remap_session_track(resolution.remap_from, resolution.remap_to)
        self._link_remapped_establishment_track(resolution.remap_from, resolution.remap_to)
        self._follow_remap_in_pending_entries(resolution.remap_from, resolution.remap_to)
        logger.info(
            "Reattached track to an inactive identity.",
            extra={
                "camera_id": self._config.camera_id if self._config else None,
                "previous_track_id": resolution.remap_from,
                "target_track_id": resolution.remap_to,
            },
        )

    def _follow_remap_in_pending_entries(self, remap_from: int, remap_to: int) -> None:
        """A queued entry follows its track when a re-link moves the track's samples."""
        with self._lock:
            for key, event in list(self._pending_entry_events.items()):
                if event.track.track_id == remap_from:
                    self._pending_entry_events[key] = replace(
                        event, track=replace(event.track, track_id=remap_to)
                    )

    def _link_remapped_establishment_track(self, remap_from: int, remap_to: int) -> None:
        """A ReID re-link means the new physical track resumed an earlier one: share its visitor."""
        successor = self._stable_track_keys.get(remap_from)
        predecessor = self._stable_track_keys.get(remap_to)
        registry, config = self._establishment_registry, self._config
        if successor is not None:
            self._remember_track_key(remap_to, successor)
        if (
            successor is None
            or predecessor is None
            or registry is None
            or config is None
            or config.camera_id is None
        ):
            return
        registry.link_track(
            camera_id=config.camera_id,
            track_key=successor,
            predecessor_track_key=predecessor,
            observed_at=datetime.now(UTC),
        )

    def _is_current_session(self, session: ProcessingSession) -> bool:
        with self._lock:
            return self._is_current_session_locked(session)

    def _is_current_session_locked(self, session: ProcessingSession) -> bool:
        return self._active_session is session

    def _set_session_error(self, session: ProcessingSession, message: str) -> None:
        with self._raw_frame_condition:
            if not self._is_current_session_locked(session):
                return

            safe_message = redact_stream_credentials(message)
            self._state = RuntimeState(running=False, status="failed", error=safe_message)
            self._invalidate_stream_frames_locked()
            session.stop_event.set()
            self._active_session = None
            self._persist_session_locked()
            self._raw_frame_condition.notify_all()

    def _persist_count_event(
        self,
        session: ProcessingSession,
        track: ResolvedTrack,
        direction: str,
        visitor_decision: VisitorDecision | None = None,
        *,
        event_id: str | None = None,
        observed_wall: datetime | None = None,
    ) -> VisitorDecision | None:
        """Save a crossing to the camera ledger and the establishment, in one transaction.

        Returns the establishment's identity decision for the crossing, when it made one.
        """
        with self._lock, self._atomic():
            if not self._is_current_session_locked(session) or not self._frame_is_current_locked():
                return None

            counts = self._counter.counts.as_dict()
            stable_event_id = event_id or uuid4().hex
            saved = self._observe_establishment_crossing(
                session, track, direction, stable_event_id, observed_wall=observed_wall
            )
            if visitor_decision is ESTABLISHMENT_DECIDES:
                visitor_decision = saved
            visitor_fields = visitor_decision.as_event_fields() if visitor_decision else {}
            camera_id = self._config.camera_id if self._config else None
            self._session_store.append_event(
                {
                    "event_id": stable_event_id,
                    "enterprise_id": self._enterprise_id,
                    "camera_id": camera_id,
                    "camera_name": self._config.camera_name if self._config else None,
                    "direction": direction,
                    "track_id": track.track_id,
                    "source_track_id": track.source_track_id,
                    "identity_state": track.identity_state,
                    "identity_score": track.identity_score,
                    "identity_source": track.identity_source,
                    **visitor_fields,
                    "counts": counts,
                    **({"recorded_at": observed_wall.isoformat()} if observed_wall else {}),
                }
            )
            self._persist_session_locked()
            return saved

    def _observe_establishment_crossing(
        self,
        session: ProcessingSession,
        track: ResolvedTrack,
        direction: str,
        event_id: str,
        *,
        final: bool = False,
        observed_wall: datetime | None = None,
    ) -> VisitorDecision | None:
        """Save a doorway crossing; ``final`` uses whatever appearance the track has by then.

        The crossing is dated by its frame (``observed_wall``), so an entry identified later,
        even after midnight, still belongs to the hour and day it happened.
        """
        registry = self._establishment_registry
        if registry is None or session.config.camera_id is None:
            return None
        now = observed_wall or datetime.now(UTC)
        has_evidence = self._track_has_reid_consensus(track.track_id) or (
            final and self._appearance_buffer.sample_count_for_track(track.track_id) > 0
        )
        identified = (
            session.config.unique_counting_mode == "estimated_reid"
            and _fast_reid_enabled(self._effective_reid_mode)
            and has_evidence
        )
        return registry.observe(
            observation_id=event_id,
            camera_id=session.config.camera_id,
            track_key=f"{session.event_scope}:{track.source_track_id}",
            analysis_mode="entrance_exit",
            kind="entry" if direction == "entry" else "exit",
            qualified=True,
            first_at=now,
            observed_at=now,
            ended_at=now if direction == "exit" else None,
            embedding=self._appearance_buffer.embedding_for_track(track.track_id)
            if identified
            else None,
            model_name=self._reidentifier.embedding_space,
            quality_embedding=self._quality_appearance_buffer.embedding_for_track(track.track_id)
            if identified
            else None,
            quality_model_name=self._quality_reidentifier.embedding_space,
            detection_confidence=track.confidence,
            bbox=track.bbox,
            sex_evidence=self._sex_evidence(track.track_id),
            view_embedding=self._appearance_buffer.recent_embedding_for_track(track.track_id)
            if identified
            else None,
        )

    def _sex_evidence(self, track_id: int) -> SexEvidence | None:
        """Male/female evidence for a track, preferring the higher-accuracy embedding space."""
        candidates = [
            self._sex_estimator.evidence(buffer.samples_for_track(track_id), space)
            for buffer, space in (
                (self._quality_appearance_buffer, self._quality_reidentifier.embedding_space),
                (self._appearance_buffer, self._reidentifier.embedding_space),
            )
        ]
        available = [evidence for evidence in candidates if evidence is not None]
        return next((item for item in available if item.weight > 0), None) or next(
            iter(available), None
        )

    def _live_sex_estimate(self, track_id: int) -> dict[str, Any] | None:
        """The track's current male/female estimate, for developer mode only.

        It is computed from the same evidence a saved observation would carry, but it is never
        stored: Reports keep only daily totals.
        """
        if track_id <= 0:
            return None
        evidence = self._sex_evidence(track_id)
        if evidence is None:
            return None
        return {
            "female_probability": sigmoid(evidence.logit_sum / evidence.weight)
            if evidence.weight >= MIN_EVIDENCE_WEIGHT
            else None,
            "evidence_weight": round(evidence.weight, 3),
            "model": evidence.model,
        }

    def _save_establishment_visits(self, records: list[dict[str, Any]]) -> None:
        registry, config = self._establishment_registry, self._config
        if registry is None or config is None or config.camera_id is None:
            return
        now = time.monotonic()
        for record in records:
            track_id = record["track_generation"]
            # An unchanged visit is re-saved only now and then to extend its last sighting;
            # re-identifying every person in the zone on every checkpoint grows with the day.
            signature = (
                record["qualified"],
                record["ended_at"],
                record["departure_observed"],
                self._appearance_buffer.sample_count_for_track(track_id),
                self._quality_appearance_buffer.sample_count_for_track(track_id),
            )
            previous = self._area_observed.get(record["visit_id"])
            if (
                previous is not None
                and previous[0] == signature
                and now - previous[1] < AREA_VISIT_REFRESH_SECONDS
            ):
                continue
            if record["ended_at"] is None:
                self._area_observed[record["visit_id"]] = (signature, now)
            else:
                self._area_observed.pop(record["visit_id"], None)
            # A finished visit uses whatever clean views it got: in a crowd some people never
            # collect a full sample set, and leaving them unidentified would undercount.
            has_evidence = self._track_has_reid_consensus(track_id) or (
                record["ended_at"] is not None
                and self._appearance_buffer.sample_count_for_track(track_id) > 0
            )
            identified = (
                config.unique_counting_mode == "estimated_reid"
                and _fast_reid_enabled(self._effective_reid_mode)
                and has_evidence
            )
            registry.observe(
                observation_id=record["visit_id"],
                camera_id=config.camera_id,
                track_key=f"{self._area_run_id}:{track_id}",
                analysis_mode="open_space",
                kind="area_visit",
                qualified=record["qualified"],
                first_at=parse_area_timestamp(record["first_inside_at"]),
                observed_at=parse_area_timestamp(record["last_observed_at"]),
                embedding=self._appearance_buffer.embedding_for_track(track_id)
                if identified
                else None,
                model_name=self._reidentifier.embedding_space,
                quality_embedding=self._quality_appearance_buffer.embedding_for_track(track_id)
                if identified
                else None,
                quality_model_name=self._quality_reidentifier.embedding_space,
                revision_id=self._area_revision_id,
                # Appearance supports a male/female estimate even when identity is unsettled.
                sex_evidence=self._sex_evidence(track_id),
                view_embedding=self._appearance_buffer.recent_embedding_for_track(track_id)
                if identified
                else None,
                ended_at=parse_area_timestamp(record["ended_at"]) if record["ended_at"] else None,
                arrival_observed=record["arrival_observed"],
                departure_observed=record["departure_observed"],
                payload=record,
            )

    def _persist_session_locked(self) -> None:
        counts = self._counter.counts.as_dict()
        payload = {
            "enterprise_id": self._enterprise_id,
            "running": self._state.running,
            "status": self._state.status,
            "error": redact_stream_credentials(self._state.error) if self._state.error else None,
            "camera_id": self._config.camera_id if self._config else None,
            "camera_name": self._config.camera_name if self._config else None,
            "camera_config": self._safe_config_dump() if self._config else None,
            "counts": {
                **counts,
                "running": self._state.running,
                "status": self._state.status,
                "error": redact_stream_credentials(self._state.error)
                if self._state.error
                else None,
            },
        }
        try:
            self._session_store.save_session(payload)
            saved_payload = self._session_store.load_session()
            self._session_updated_at = saved_payload.get("updated_at") if saved_payload else None
        except OSError:
            return

    def _public_config_dump(self) -> dict:
        if self._config is None:
            return {}

        payload = self._safe_config_dump()
        return payload

    def _safe_config_dump(self) -> dict:
        if self._config is None:
            return {}

        payload = self._config.model_dump(mode="json")
        password = payload.get("password")
        payload["password"] = None
        payload["password_redacted"] = bool(password)
        payload["stream_url"] = redact_stream_credentials(str(payload.get("stream_url", "")))
        if "***:***@" in payload["stream_url"]:
            payload["stream_url_credentials_redacted"] = True
        return payload

    def _restore_saved_snapshot(self, payload: dict | None) -> None:
        if not payload:
            return

        counts_payload = payload.get("counts")
        if not isinstance(counts_payload, dict):
            return

        with self._lock:
            self._session_updated_at = (
                payload.get("updated_at") if isinstance(payload.get("updated_at"), str) else None
            )
            self._counter.counts.entry = _safe_int(counts_payload.get("entry"))
            self._counter.counts.exit = _safe_int(counts_payload.get("exit"))
            self._counter.counts.occupancy = _safe_int(counts_payload.get("occupancy"))
            started_at = counts_payload.get("started_at")
            if isinstance(started_at, str):
                try:
                    self._counter.counts.started_at = datetime.fromisoformat(started_at)
                except ValueError:
                    self._counter.counts.started_at = None
            if isinstance(payload.get("status"), str):
                self._state.status = payload["status"]
            if isinstance(payload.get("error"), str) or payload.get("error") is None:
                self._state.error = payload.get("error")

    def _configure_reid_locked(self, config: CameraStartRequest) -> None:
        processing_profile = getattr(self._tracker, "effective_profile", self._effective_profile)
        self._effective_reid_mode = _resolve_reid_mode(config.reid_mode, processing_profile)
        fast_profile = get_reid_model_profile("fast")
        quality_profile = get_reid_model_profile("quality")
        if (
            self._reidentifier.model_path == fast_profile.filename
            and self._quality_reidentifier.model_path == quality_profile.filename
        ):
            return

        self._reid_worker.close()
        self._quality_reid_worker.close()
        self._reidentifier = PersonReIdentifier.from_profile(fast_profile)
        self._quality_reidentifier = PersonReIdentifier.from_profile(quality_profile)
        self._reid_worker = AsyncReIdWorker(self._reidentifier, max_queue_size=FAST_REID_QUEUE_SIZE)
        self._quality_reid_worker = AsyncReIdWorker(self._quality_reidentifier, max_queue_size=4)
        self._visitor_registry = UniqueVisitorRegistry(
            self._session_store,
            model_name=self._reidentifier.model_name,
            quality_model_name=self._quality_reidentifier.model_name,
        )


def _frame_edges(
    bbox: tuple[int, int, int, int], width: int, height: int, margin: float = 0.02
) -> frozenset[str]:
    """The sides of the frame a box reaches, where people may walk in and out of view."""
    x1, y1, x2, y2 = bbox
    mx, my = width * margin, height * margin
    sides = {
        "left": x1 <= mx,
        "right": x2 >= width - mx,
        "top": y1 <= my,
        "bottom": y2 >= height - my,
    }
    return frozenset(side for side, touched in sides.items() if touched)
