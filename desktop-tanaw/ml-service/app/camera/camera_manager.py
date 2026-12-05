import hashlib
import logging
import os
import threading
import time
from collections import Counter, deque
from collections.abc import Callable, Iterator
from contextlib import contextmanager
from copy import deepcopy
from dataclasses import replace
from datetime import UTC, datetime, timedelta
from functools import partial
from math import ceil
from typing import Any, cast
from uuid import uuid4

os.environ.setdefault("OPENCV_FFMPEG_LOGLEVEL", "16")
os.environ.setdefault("OPENCV_LOG_LEVEL", "ERROR")

import numpy as np

from app.analytics.clock import clock_discontinuous
from app.analytics.open_space import AreaVisitTracker
from app.attributes import SexEstimator, SexEvidence
from app.camera.auth import build_authenticated_stream_url, redact_stream_credentials
from app.camera.capture_worker import CaptureWorker
from app.camera.contracts import CameraCounts, CameraSessionState
from app.camera.frame_geometry import crop_track, occlusion_fractions, track_inside_roi
from app.camera.frame_renderer import CameraFrameRenderer, DisplayTrack
from app.camera.models import (
    CameraStreamUnavailableError,
    DisplayFrameSnapshot,
    DoorwayCrossing,
    DoorwayEvidenceBank,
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
from app.counting.tripwire_counter import CountSnapshot, TripwireCounter
from app.detection.yolo_detector import TrackResult, YoloPersonTracker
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
from app.reid.appearance_buffer import AppearanceSample
from app.reid.async_worker import (
    FAST_REID_WORK_MAX_AGE_SECONDS,
    QUALITY_REID_WORK_MAX_AGE_SECONDS,
    REID_ABSOLUTE_MAX_AGE_SECONDS,
    REID_POLL_MAX_AGE_SECONDS,
    ReIdGeneration,
    ReIdQueueCore,
    ReIdResult,
    summarize_reid_outcomes,
)
from app.reid.work_budget import FAST_REID_SAMPLES_PER_SECOND, FastReIdBudget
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
from app.tracking.analysed_interval import (
    ANALYSED_DISCONTINUITY_SECONDS,
    AnalysedIntervalEstimator,
)

logger = logging.getLogger(__name__)
# Status polls read the bundled ReID models' availability several times a second per camera.
_REID_AVAILABILITY = TimedValue(lambda: get_reid_model_availability())
MAX_PENDING_REID_WAIT_SECONDS = 5.0
# Crowds submit several crops per frame; a short queue would drop the people behind the first.
FAST_REID_QUEUE_SIZE = 8
QUALITY_REID_QUEUE_SIZE = 4
QUALITY_REID_SAMPLE_INTERVAL_SECONDS = 4.0
QUALITY_REID_TRACK_TTL_SECONDS = 15.0
# Clean fast-model samples a track needs before its appearance is trusted for identity.
FAST_REID_CONSENSUS_SAMPLES = 3
FAST_REID_REFRESH_SECONDS = 10.0
FAST_REID_PREQUALIFICATION_SECONDS = 1.0
FAST_REID_CONSENSUS_SELECTION_SECONDS = 5.0
DOORWAY_SINGLE_WIRE_BAND_FRACTION = 0.18
DOORWAY_PAIRED_WIRE_BAND_FRACTION = 0.24
QUALITY_REID_CONSENSUS_SAMPLES = 2
# Uncertain shared identities are settled on this cadence even when nobody is in view.
PENDING_IDENTITY_SWEEP_SECONDS = 2.0
# Entry / Exit physical track keys remembered so a ReID re-link can join their observations.
MAX_REMEMBERED_TRACK_KEYS = 512
DOORWAY_STITCH_MARGIN = 0.01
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
        # Order: counting -> doorway write -> capture/status. Reconnects fence
        # ledger writes while raw-frame and status readers can pass during SQLite work.
        self._doorway_write_lock = threading.RLock()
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
        # During a doorway frame the tripwire can detect a crossing ahead of its ledger write.
        self._committed_counts: CountSnapshot | None = None
        self._tracker = YoloPersonTracker()
        self._reidentifier = PersonReIdentifier.from_profile(get_reid_model_profile("fast"))
        self._reid_worker = AsyncReIdWorker(self._reidentifier, max_queue_size=FAST_REID_QUEUE_SIZE)
        self._quality_reidentifier = PersonReIdentifier.from_profile(
            get_reid_model_profile("quality")
        )
        self._quality_reid_worker = AsyncReIdWorker(
            self._quality_reidentifier,
            max_queue_size=QUALITY_REID_QUEUE_SIZE,
            max_queue_age=QUALITY_REID_WORK_MAX_AGE_SECONDS,
        )
        self._sex_estimator = SexEstimator.from_files(
            [sex_head_path("fast"), sex_head_path("quality")]
        )
        self._appearance_buffer = TrackAppearanceBuffer(
            max_samples_per_track=FAST_REID_CONSENSUS_SAMPLES, keep_first_samples=True
        )
        self._fast_reid_budget = FastReIdBudget()
        self._quality_appearance_buffer = TrackAppearanceBuffer(
            max_samples_per_track=2,
            sample_interval_seconds=QUALITY_REID_SAMPLE_INTERVAL_SECONDS,
            track_ttl_seconds=QUALITY_REID_TRACK_TTL_SECONDS,
            min_detection_confidence=0.60,
            min_bbox_height_px=96,
            max_edge_clip_fraction=0.25,
            stop_when_full=True,
        )
        self._doorway_cadence = AnalysedIntervalEstimator()
        self._doorway_physical_ids: set[int] = set()
        self._doorway_missed_ids: set[int] = set()
        self._identity_resolver = TrackIdentityResolver(source_only=True)
        # Counting follows physical motion only. ReID is allowed to remap appearance
        # identities without moving an in-progress paired-line crossing to another key.
        self._counting_track_resolver = TrackIdentityResolver(
            appearance_track_ttl_seconds=2.5,
            mutual_stitch_margin=DOORWAY_STITCH_MARGIN,
        )
        self._pending_entry_events: dict[tuple[int, str], PendingEntryEvent] = {}
        self._doorway_banks: dict[int, DoorwayEvidenceBank] = {}
        # Stable appearance track -> the establishment key of its latest physical track.
        self._stable_track_keys: dict[int, tuple[str, datetime]] = {}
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
        self._reid_outcomes: Counter[tuple[str, str]] | None = None
        self._enterprise_id: str | None = None
        self._enterprise_name: str | None = None
        self._closed = False
        self._close_complete = False
        self._area_tracker: AreaVisitTracker | None = None
        self._area_snapshot: dict[str, Any] | None = None
        self._area_snapshot_deadline: float | None = None
        self._area_hold_deadlines: tuple[float, ...] = ()
        self._area_stream_generation: int | None = None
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
        # Open visit -> (what was last saved for it, when), to skip unchanged re-saves.
        self._area_observed: dict[tuple[str, str], tuple[tuple[object, ...], float]] = {}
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
        if registry.database.enterprise_id != self._enterprise_id:
            raise ValueError("The camera and establishment registry must share an enterprise.")
        self._establishment_registry = registry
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

    @contextmanager
    def _atomic(self) -> Iterator[None]:
        """One transaction for a ledger write and its establishment observations."""
        registry = self._establishment_registry
        if registry is not None:
            with registry.atomic():
                yield
        else:
            database = self._session_store.database
            with database.transaction():
                database.after_rollback(self._visitor_registry.invalidate_gallery)
                yield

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
                self._app_data_dir,
                normalized_id,
                self._camera_id_scope,
                database=self._establishment_registry.database,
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
            self._area_snapshot_deadline = None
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
            self._recover_pending_entries(config.camera_id)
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
            self._counter = self._configured_counter(config, processing_fps)
            self._counter.reset()
            if config.analysis_mode == "entrance_exit":
                self._restore_saved_snapshot(saved_snapshot)
            self._configure_tracking_locked(config)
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
            self._configure_tracking_locked(config)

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

    def _configured_counter(
        self, config: CameraStartRequest, processing_fps: float
    ) -> TripwireCounter:
        return TripwireCounter(
            tripwire_position=config.tripwire_position,
            entry_line=self._frame_renderer.normalized_line(config.entry_line),
            exit_line=self._frame_renderer.normalized_line(config.exit_line),
            reverse_direction=config.reverse_direction,
            event_cooldown_frames=_seconds_to_frames(config.event_cooldown_seconds, processing_fps),
            track_ttl_frames=_seconds_to_frames(config.track_ttl_seconds, processing_fps),
            event_cooldown_seconds=config.event_cooldown_seconds,
            track_ttl_seconds=config.track_ttl_seconds,
            paired_line_max_gap_frames=_seconds_to_frames(
                config.paired_line_max_gap_seconds, processing_fps
            ),
            paired_line_max_gap_seconds=config.paired_line_max_gap_seconds,
        )

    def _configure_tracking_locked(self, config: CameraStartRequest) -> None:
        """Reset appearance and physical-track continuity for one run."""
        self._doorway_cadence.reset()
        self._doorway_physical_ids.clear()
        self._doorway_missed_ids.clear()
        self._appearance_buffer = TrackAppearanceBuffer(
            max_samples_per_track=FAST_REID_CONSENSUS_SAMPLES,
            keep_first_samples=True,
            consensus_selection_seconds=(
                FAST_REID_CONSENSUS_SELECTION_SECONDS
                if config.analysis_mode == "open_space"
                else 0.0
            ),
        )
        self._doorway_banks.clear()
        self._fast_reid_budget = FastReIdBudget()
        self._quality_appearance_buffer = TrackAppearanceBuffer(
            max_samples_per_track=2,
            sample_interval_seconds=QUALITY_REID_SAMPLE_INTERVAL_SECONDS,
            track_ttl_seconds=QUALITY_REID_TRACK_TTL_SECONDS,
            min_detection_confidence=0.60,
            min_bbox_height_px=96,
            max_edge_clip_fraction=0.25,
            stop_when_full=True,
        )
        self._identity_resolver = TrackIdentityResolver(
            lost_track_ttl_seconds=min(config.track_ttl_seconds, 3.0),
            appearance_track_ttl_seconds=max(config.track_ttl_seconds, 15.0),
            source_only=config.analysis_mode == "entrance_exit",
        )
        counting_track_ttl_seconds = min(config.track_ttl_seconds, 3.0)
        self._counting_track_resolver = TrackIdentityResolver(
            motion_match_margin=0.15 if config.analysis_mode == "open_space" else 0.0,
            lost_track_ttl_seconds=counting_track_ttl_seconds,
            appearance_track_ttl_seconds=counting_track_ttl_seconds,
            mutual_stitch_margin=(
                DOORWAY_STITCH_MARGIN if config.analysis_mode == "entrance_exit" else None
            ),
        )

    def update_counting_config(self, update: CameraCountingConfigUpdate) -> dict[str, object]:
        with self._counting_lock, self._doorway_write_lock:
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
            with self._raw_frame_condition:
                self._doorway_banks.clear()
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
                    "counts": self._visible_counts_locked().as_dict(),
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
        with self._doorway_write_lock, self._lock:
            if self._pending_entry_events and self._config and self._config.camera_id is not None:
                # A failed final write can still settle without retained appearance. If
                # SQLite is unavailable, the committed pending rows are recovered on start.
                try:
                    self._recover_pending_entries(self._config.camera_id)
                except Exception:
                    logger.exception("Unable to recover pending doorway entries during stop.")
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
            registry, config = self._establishment_registry, self._config
            if registry is not None and config is not None and config.camera_id is not None:
                registry.retain_track_bindings(config.camera_id, set())
            self._identity_resolver.forget_tracks()
        if session is not None:
            self._reid_worker.end_session(session.session_id)
            self._quality_reid_worker.end_session(session.session_id)

        with self._doorway_write_lock, self._lock:
            self._reader_thread = None
            self._processing_thread = None
            self._stream_thread = None
            self._latest_raw_frame_id = 0
            self._latest_raw_frame_source_index = 0
            self._latest_processed_frame_id = 0
            self._latest_stream_frame_id = 0
            self._latest_tracks = []
            self._pending_entry_events.clear()
            self._doorway_banks.clear()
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
            snapshot = self._visible_counts_locked().as_dict()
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
            "quality_reid_tasks_failed": quality_worker_status["reid_tasks_failed"],
            "quality_reid_tasks_empty": quality_worker_status["reid_tasks_empty"],
            "quality_reid_evidence_degraded": quality_worker_status["reid_evidence_degraded"],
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
        self._doorway_banks.clear()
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
        with self._doorway_write_lock:
            with self._raw_frame_condition:
                if not self._is_current_session_locked(session):
                    return
                safe_message = redact_stream_credentials(message)
                if not session.config.auto_reconnect:
                    self._state = RuntimeState(running=False, status="failed", error=safe_message)
                    session.stop_event.set()
                else:
                    self._state = RuntimeState(
                        running=True, status="reconnecting", error=safe_message
                    )
                self._area_interrupt_requested = True
                self._invalidate_stream_frames_locked()
                snapshot = self._session_payload_locked()
                self._raw_frame_condition.notify_all()
            self._persist_session_payload(snapshot)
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
                cycle_started_at = time.monotonic()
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
                        now = time.monotonic()
                        if config.analysis_mode == "open_space":
                            self._tick_area(now)
                        else:
                            self._retire_doorway_track_state(session, now)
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

                # Keep the configured rate even when capture runs ahead: the next frame read is
                # always the newest one, so pacing never makes overlays lag the video, while
                # running flat out would starve the other cameras of shared compute. The interval
                # counts from when this cycle began waiting for its frame: capture converts a
                # frame only while the loop waits, so that wait belongs to the frame's budget.
                # Adding it on top of the interval analysed 25-30% below the profile's rate.
                elapsed = time.monotonic() - cycle_started_at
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

            counts = self._visible_counts_locked()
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
                is_area = session.config.analysis_mode == "open_space"
                if is_area and generation != self._stream_generation:
                    return []
                if self._motion_generation is not None and generation != self._motion_generation:
                    if is_area:
                        self._area_interrupt_requested = True
                    else:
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
        self._doorway_cadence.reset()
        self._doorway_physical_ids.clear()
        self._doorway_missed_ids.clear()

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
        with self._lock:
            self._committed_counts = replace(self._counter.counts)
        try:
            return self._detect_doorway(
                session, frame, tracking_confidence, counting_confidence, observed_at, observed_wall
            )
        finally:
            with self._lock:
                # Discard any detections left over when processing aborts mid-frame.
                assert self._committed_counts is not None
                self._counter.counts = self._committed_counts
                self._committed_counts = None

    def _detect_doorway(
        self,
        session: ProcessingSession,
        frame: np.ndarray,
        tracking_confidence: float,
        counting_confidence: float | None,
        observed_at: float | None,
        observed_wall: datetime | None,
    ) -> list[DisplayTrack]:
        counting_confidence = (
            counting_confidence if counting_confidence is not None else tracking_confidence
        )
        frame_height, frame_width = frame.shape[:2]
        # ReID deadlines and queues run on processing time; crossings use the frame's time.
        now = time.monotonic()
        frame_at = observed_at if observed_at is not None and observed_at <= now else now
        frame_wall = observed_wall or datetime.now(UTC)
        source_tracks = self._tracker.track_people(frame, tracking_confidence, captured_at=frame_at)
        self._frame_analysed = True
        with self._lock:
            if not self._is_current_session_locked(session) or not self._frame_is_current_locked():
                return []
        # Physical continuity follows the frames' own timing, so a slow dispatch between two
        # frames captured close together does not break a crossing into two tracks.
        counting_tracks = self._counting_track_resolver.resolve(
            source_tracks, frame_at, frame_width, frame_height
        )
        physical = {track.track_id: track for track in counting_tracks}
        self._doorway_cadence.observe(frame_at)
        interval = self._doorway_cadence.latest_seconds
        if (
            interval is not None
            and interval <= self._counting_track_resolver.lost_track_ttl_seconds
        ):
            self._doorway_missed_ids = self._doorway_physical_ids - physical.keys()
        else:
            self._doorway_missed_ids.clear()
        self._doorway_physical_ids = set(physical)
        self._appearance_buffer.begin_frame(frame_at)
        self._quality_appearance_buffer.begin_frame(frame_at)
        self._counter.begin_frame(frame_at)
        now = time.monotonic()
        stream_generation = self._reid_generation(session).stream
        self._expire_doorway_banks(frame_at, now, stream_generation)
        self._apply_reid_results(session, now)
        self._flush_pending_entry_events(session, now)
        track_keys = {
            track_id: f"{session.event_scope}:physical:{track_id}" for track_id in physical
        }
        # Appearance can link generations, but an untrusted source ID never seeds
        # the evidence for a new generation.
        tracks = self._identity_resolver.resolve(
            [
                TrackResult(
                    track.track_id,
                    track.bbox,
                    track.confidence,
                    track.centroid,
                    track.counting_point,
                )
                for track in counting_tracks
            ],
            now,
            frame_width,
            frame_height,
        )
        for appearance in tracks:
            self._remember_track_key(
                appearance.track_id, track_keys[appearance.source_track_id], frame_wall
            )
        occlusion = occlusion_fractions({track.track_id: track.bbox for track in source_tracks})
        if self._establishment_registry is not None and session.config.camera_id is not None:
            self._establishment_registry.update_present_tracks(
                session.config.camera_id, set(track_keys.values()), frame_wall
            )

        display_tracks: list[DisplayTrack] = []
        for track in counting_tracks:
            if track.identity_state == "stitched":
                self._counter.clear_counted_history(track.track_id)
        appearance_candidates: list[ResolvedTrack] = []
        evidence_needed = {
            event.evidence_track_id
            for event in self._pending_entry_events.values()
            if not event.retrying
        }

        for appearance in sorted(tracks, key=lambda t: physical[t.source_track_id].source_track_id):
            if not self._is_current_session(session):
                return []
            counting_track_id = appearance.source_track_id
            track_key = track_keys[counting_track_id]
            track = replace(appearance, source_track_id=physical[counting_track_id].source_track_id)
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
            if counting_eligible and _fast_reid_enabled(self._effective_reid_mode):
                appearance_candidates.append(appearance)
                if (
                    self._establishment_registry is not None
                    and session.config.camera_id is not None
                    and session.config.unique_counting_mode == "estimated_reid"
                    and self._track_has_reid_consensus(track.track_id)
                ):
                    fast = self._appearance_buffer.embedding_for_track(track.track_id)
                    self._establishment_registry.refresh_track(
                        camera_id=session.config.camera_id,
                        track_key=track_key,
                        observed_at=frame_wall,
                        embedding=fast,
                        model_name=self._reidentifier.embedding_space,
                        quality_embedding=self._quality_identity_evidence(track.track_id, fast),
                        quality_model_name=self._quality_reidentifier.embedding_space,
                        sex_evidence=self._sex_evidence(track.track_id, session.event_scope),
                        view_embedding=self._appearance_buffer.recent_embedding_for_track(
                            track.track_id
                        ),
                        monotonic_at=now,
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
            doorway_bank = None
            if (
                _fast_reid_enabled(self._effective_reid_mode)
                and session.config.unique_counting_mode == "estimated_reid"
            ):
                doorway_bank = self._update_doorway_bank(
                    appearance,
                    directions,
                    counting_eligible,
                    frame_width,
                    frame_height,
                    stream_generation,
                )
            visitor_decision = None
            visitor_id = self._visitor_registry.visitor_id_for_track(track.track_id)
            pending_unique_entry = False
            if "entry" in directions:
                evidence_needed.add(track.track_id)
            if directions and self._track_has_reid_consensus(track.track_id):
                self._appearance_buffer.request_refresh(track.track_id, now)
            for direction in directions:
                crossing = DoorwayCrossing(uuid4().hex, track_key, frame_at, frame_wall)
                event_decision = None
                if direction == "entry":
                    event_decision = self._prepare_unique_entry(
                        session, track, now, crossing, doorway_bank=doorway_bank
                    )
                saved = self._persist_count_event(
                    session,
                    track,
                    direction,
                    event_decision,
                    crossing=crossing,
                )
                with self._lock:
                    if (
                        not self._is_current_session_locked(session)
                        or not self._frame_is_current_locked()
                    ):
                        return []
                if direction == "entry":
                    if isinstance(event_decision, PendingEntryEvent):
                        pending_unique_entry = True
                        continue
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
                )
            )

        self._admit_track_embeddings(
            session,
            frame,
            appearance_candidates,
            evidence_needed,
            frame_at,
            {
                track_id: occlusion.get(track.source_track_id, 0.0)
                for track_id, track in physical.items()
            },
        )
        self._retire_doorway_track_state(session, now)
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

    def _begin_area(
        self, config: CameraStartRequest, run_id: str | None = None, *, anchor: float | None = None
    ) -> None:
        if config.open_space is None:
            return
        now = time.monotonic()
        anchor = now if anchor is None else anchor
        self._area_tracker = AreaVisitTracker(
            config.open_space,
            anchor=anchor,
            wall_anchor=datetime.now(UTC) - timedelta(seconds=now - anchor),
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
        # Stable IDs are generations within this session. Never recycle them on a new area run.
        self._counting_track_resolver.forget_tracks()
        self._area_stream_generation = None
        self._area_linker.reset()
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

    def _publish_area_snapshot(
        self, state: dict[str, Any] | None = None, *, analysed_frame: bool = False
    ) -> None:
        tracker = self._area_tracker
        if tracker is None:
            return
        snapshot = {
            **(tracker.snapshot() if state is None else state),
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
            if analysed_frame:
                tracker.mark_frame_published(time.monotonic())
            self._area_snapshot = snapshot
            self._area_hold_deadlines = tracker.hold_deadlines()
            self._area_snapshot_deadline = tracker.freshness_deadline

    def area_state(self) -> dict[str, Any] | None:
        with self._lock:
            snapshot = deepcopy(self._area_snapshot)
            deadline = self._area_snapshot_deadline
            hold_deadlines = self._area_hold_deadlines
            interrupted = (
                self._area_interrupt_requested
                or self._area_stream_generation != self._stream_generation
            )
        if snapshot is None:
            return None
        now = time.monotonic()
        if interrupted or deadline is None or now >= deadline:
            snapshot.update(available=False, presence=None, observed_track_ids=[])
        elif snapshot["available"]:
            snapshot["presence"] = len(snapshot["observed_track_ids"]) + sum(
                now < at for at in hold_deadlines
            )
        if snapshot.get("unique_visitors_date") != establishment_business_date(datetime.now(UTC)):
            snapshot.update(unique_visitors_available=False, unique_visitors=None)
        return snapshot

    def _save_area(self, now: float, force: bool = False, *, analysed_frame: bool = False) -> None:
        tracker, repo, run_id = self._area_tracker, self._area_repo, self._area_run_id
        if tracker is None or repo is None or run_id is None:
            return
        state = tracker.snapshot()
        self._publish_area_snapshot(state, analysed_frame=analysed_frame)
        self._area_pending.extend(tracker.drain(include_days=True))
        records = [
            dict(record, inside_days=tracker.visits[record["track_generation"]].inside_days)
            for record in state["active_visits"]
        ]
        # History measures observed tracks. The brief missing-track hold is for live presence.
        history = dict(
            state, presence=len(state["observed_track_ids"]) if state["available"] else None
        )
        signature = (
            history["presence"],
            state["temporarily_missing"],
            state["available"],
            establishment_business_date(tracker.wall_time(now)),
            tuple(
                (
                    record["visit_id"],
                    tuple(record["inside_days"]),
                    len(record["inside_days"]) > 1 and record["qualified"],
                )
                for record in records
            ),
        )
        if (
            not force
            and not self._area_pending
            and signature == self._area_last_signature
            and now - self._area_last_save < 2
        ):
            return
        at = tracker.timestamp(tracker.last_frame_at if tracker.last_frame_at is not None else now)
        finished = [
            {key: value for key, value in record.items() if key != "inside_days"}
            for record in self._area_pending
        ]
        # The zone's checkpoint and its report observations commit together, or neither.
        transaction = (
            self._atomic() if self._establishment_registry else repo.database.transaction()
        )
        with transaction:
            repo.checkpoint(run_id, state["active_visits"], finished, history, at)
            observed = self._save_establishment_visits([*records, *self._area_pending])

            def publish_checkpoint() -> None:
                self._area_observed = observed
                del self._area_pending[: len(finished)]
                self._area_last_signature = signature
                self._area_last_save = now

            repo.database.after_commit(publish_checkpoint)
        previous_unique = self._area_unique_visitors
        self._refresh_area_unique_visitors(self._config.camera_id if self._config else None)
        if self._area_unique_visitors != previous_unique:
            self._publish_area_snapshot(state)
        if now - self._area_last_cleanup >= 60:
            repo.cleanup(datetime.now(UTC))
            self._area_last_cleanup = now

    def _check_area_continuity(self, now: float, *, has_frame: bool = False) -> None:
        tracker = self._area_tracker
        if tracker is None:
            return
        if self._config is not None and clock_discontinuous(
            datetime.now(UTC), time.monotonic(), tracker.wall_anchor, tracker.anchor
        ):
            self._finish_area("clock_discontinuity")
            self._begin_area(self._config)
            return
        if now < tracker.anchor:
            return
        if self._area_interrupt_requested or tracker.interrupted_at(now):
            self._finish_area("stream_interrupted")
            self._tracker.reset_tracking(restart_ids=False)
            if self._config is not None:
                self._begin_area(self._config, anchor=now if has_frame else None)
            self._area_interrupt_requested = False

    def _tick_area(self, now: float) -> None:
        self._check_area_continuity(now)
        tracker = self._area_tracker
        if tracker is None:
            return
        deadline = tracker.freshness_deadline
        if tracker.available and deadline is not None and now >= deadline:
            tracker.available = False
            self._update_area_co_visibility(tracker, now)
        # An idle poll sees no observations. Visit expiry waits for the next frame or
        # the hard interruption bound, since a frame may already be in flight.
        self._save_area(now)
        self._retain_area_bindings()

    def _retain_area_bindings(self) -> None:
        registry, config, tracker = self._establishment_registry, self._config, self._area_tracker
        if registry is None or config is None or config.camera_id is None or tracker is None:
            return
        track_ids = tracker.visits.keys() | {
            record["track_generation"] for record in self._area_pending
        }
        registry.retain_track_bindings(
            config.camera_id, {f"{self._area_run_id}:{track_id}" for track_id in track_ids}
        )

    def _update_area_co_visibility(self, tracker: AreaVisitTracker, at: float) -> None:
        registry, config = self._establishment_registry, self._config
        if registry is not None and config is not None and config.camera_id is not None:
            registry.update_present_tracks(
                config.camera_id,
                {f"{self._area_run_id}:{track_id}" for track_id in tracker.observed_track_ids}
                if tracker.available
                else set(),
                tracker.wall_time(at),
            )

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
        self._update_area_co_visibility(tracker, now)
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
        with self._lock:
            if not self._is_current_session_locked(session) or not self._frame_is_current_locked():
                return []
            stream_generation = self._stream_generation
        if time.monotonic() - observed_at > ANALYSED_DISCONTINUITY_SECONDS:
            self._tick_area(time.monotonic())
            return []
        if not tracker.accepts_frame(observed_at):
            return []
        self._check_area_continuity(observed_at, has_frame=True)
        tracker = self._area_tracker
        if tracker is None or not tracker.accepts_frame(observed_at):
            return []
        height, width = frame.shape[:2]
        source_tracks = self._tracker.track_people(
            frame, tracking_confidence, captured_at=observed_at
        )
        self._frame_analysed = True
        with self._lock:
            if not self._is_current_session_locked(session) or not self._frame_is_current_locked():
                return []
        if time.monotonic() - observed_at > ANALYSED_DISCONTINUITY_SECONDS:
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
        self._area_stream_generation = stream_generation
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
        self._update_area_co_visibility(tracker, observed_at)
        self._appearance_buffer.begin_frame(observed_at)
        self._quality_appearance_buffer.begin_frame(observed_at)
        occlusion = occlusion_fractions({track.track_id: track.bbox for track in source_tracks})
        self._update_area_visitors(session, frame, tracks, tracker, observed_at, occlusion)
        self._save_area(observed_at, analysed_frame=True)
        self._retain_area_bindings()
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
            )
            for t in tracks
        ]

    def _update_area_visitors(
        self,
        session: ProcessingSession,
        frame: np.ndarray,
        tracks: list[ResolvedTrack],
        tracker: AreaVisitTracker,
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
        current = {t.track_id for t in tracks if t.track_id > 0}
        self._apply_reid_results(session, time.monotonic(), area=tracker, current=current)
        self._link_resumed_area_tracks(session, inside, now)
        qualified = {track_id for track_id in inside if tracker.is_qualified(track_id)}
        if inside:
            # Bank one clean view on approach to qualification. Short visits can lose
            # their last usable view before the qualifying frame or its worker poll.
            prequalification = {
                track_id
                for track_id in inside.keys() - qualified
                if (
                    tracker.visits[track_id].last_inside - tracker.visits[track_id].first
                    >= tracker.config.minimum_visit_seconds - FAST_REID_PREQUALIFICATION_SECONDS
                )
            }
            for track_id in qualified:
                visit = tracker.visits[track_id]
                if not self._appearance_buffer.has_sample_since(track_id, visit.first):
                    self._appearance_buffer.request_refresh(track_id, now)
            self._admit_track_embeddings(
                session,
                frame,
                list(inside.values()),
                qualified,
                now,
                occlusion or {},
                prequalification=prequalification,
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

    def _remember_track_key(
        self, stable_track_id: int, track_key: str, observed_wall: datetime
    ) -> None:
        self._stable_track_keys.pop(stable_track_id, None)
        self._stable_track_keys[stable_track_id] = (track_key, observed_wall)
        while len(self._stable_track_keys) > MAX_REMEMBERED_TRACK_KEYS:
            self._stable_track_keys.pop(next(iter(self._stable_track_keys)))

    def _retire_doorway_track_state(self, session: ProcessingSession, now: float) -> None:
        pending = self._pending_entry_events.values()
        self._identity_resolver.retire_aliases({event.evidence_track_id for event in pending})
        registry, camera_id = self._establishment_registry, session.config.camera_id
        if registry is None or camera_id is None:
            return
        track_keys = {event.crossing.track_key for event in pending}
        track_keys.update(
            f"{session.event_scope}:physical:{track_id}"
            for track_id in self._counting_track_resolver.retained_track_ids(now)
        )
        track_keys.update(
            self._stable_track_keys[track_id][0]
            for track_id in self._identity_resolver.retained_track_ids(now)
            if track_id in self._stable_track_keys
        )
        registry.retain_track_bindings(camera_id, track_keys)

    def _finalize_pending_identities(self) -> None:
        registry = self._establishment_registry
        if registry is None:
            return
        try:
            registry.finalize_pending(datetime.now(UTC))
        except Exception:
            logger.exception("Unable to settle pending visitor identities.")

    def _expire_doorway_banks(self, captured_at: float, now: float, stream_generation: int) -> None:
        ttl = self._appearance_buffer.track_ttl_seconds
        for physical_id, bank in list(self._doorway_banks.items()):
            state = self._counter.tracks.get(physical_id)
            if (
                state is None
                or bank.stream_generation != stream_generation
                or state.last_seen_at is None
                or captured_at - state.last_seen_at >= ttl
                or bank.sequence_frame != self._counter.pending_entry_sequence(physical_id)
            ):
                self._doorway_banks.pop(physical_id, None)
            else:
                bank.samples[:] = [
                    sample for sample in bank.samples if now - sample.requested_at < ttl
                ]

    def _update_doorway_bank(
        self,
        track: ResolvedTrack,
        directions: list[str],
        counting_eligible: bool,
        width: int,
        height: int,
        stream_generation: int,
    ) -> tuple[int, int] | None:
        physical_id = track.source_track_id
        bank = self._doorway_banks.get(physical_id)
        if "entry" in directions:
            if bank is None:
                return None
            self._doorway_banks.pop(physical_id, None)
            for sample in sorted(bank.samples, key=lambda item: item.requested_at):
                self._appearance_buffer.record_sample(
                    track.track_id,
                    sample.embedding,
                    sample.quality,
                    sample.requested_at,
                    sample.completed_at,
                    source_track_id=sample.source_track_id,
                )
            return physical_id, bank.frame

        state = self._counter.tracks.get(physical_id)
        sequence_frame = self._counter.pending_entry_sequence(physical_id)
        has_pending_exit = (
            state is not None and state.pending_line is not None and sequence_frame is None
        )
        replaced_sequence = (
            bank is not None
            and bank.sequence_frame is not None
            and (bank.sequence_frame != sequence_frame)
        )
        # A single wire has no paired sequence to release. A track staying in
        # its corridor can still turn around and enter with its earlier evidence.
        completed_without_entry = bool(directions) and self._counter.uses_paired_lines()
        eligible = (
            counting_eligible
            and not completed_without_entry
            and (
                sequence_frame is not None
                or (
                    not has_pending_exit
                    and not replaced_sequence
                    and self._counter.in_entry_approach_band(
                        track.counting_point,
                        width,
                        height,
                        single_band_fraction=DOORWAY_SINGLE_WIRE_BAND_FRACTION,
                        paired_band_fraction=DOORWAY_PAIRED_WIRE_BAND_FRACTION,
                    )
                )
            )
        )
        if not eligible or replaced_sequence:
            self._doorway_banks.pop(physical_id, None)
            bank = None
        if eligible:
            if bank is None:
                self._doorway_banks[physical_id] = DoorwayEvidenceBank(
                    self._counter.frame_index, sequence_frame, stream_generation
                )
            else:
                bank.sequence_frame = sequence_frame
        return None

    def _admit_track_embeddings(
        self,
        session: ProcessingSession,
        frame: np.ndarray,
        tracks: list[ResolvedTrack],
        evidence_needed: set[int],
        observed_at: float,
        occlusion: dict[int, float],
        *,
        prequalification: set[int] | None = None,
    ) -> None:
        if not tracks or not self._frame_is_current_locked():
            return
        height, width = frame.shape[:2]
        crops: dict[int, np.ndarray | None] = {}
        requested_at = time.monotonic()
        generation = self._reid_generation(session)
        fast_budget = self._fast_reid_budget
        for head, worker, buffer, _ in self._reid_heads():
            if head == "quality" and not _quality_reid_enabled(self._effective_reid_mode):
                continue
            eligible: list[ResolvedTrack] = []
            banks: dict[int, DoorwayEvidenceBank] = {}
            for track in tracks:
                track_id = track.track_id
                urgent = track_id in evidence_needed
                required = True
                if head == "fast":
                    count = buffer.sample_count_for_track(track_id)
                    bank = self._doorway_banks.get(track.source_track_id)
                    if (
                        not urgent
                        and bank is not None
                        and count + len(bank.samples) < FAST_REID_CONSENSUS_SAMPLES
                    ):
                        banks[track_id] = bank
                    required = (
                        (urgent and count < FAST_REID_CONSENSUS_SAMPLES)
                        or track_id in banks
                        or (
                            prequalification is not None
                            and track_id in prequalification
                            and not count
                        )
                        or (
                            count >= FAST_REID_CONSENSUS_SAMPLES
                            and buffer.refresh_needed(
                                track_id, observed_at, FAST_REID_REFRESH_SECONDS
                            )
                        )
                    )
                if buffer.should_sample(
                    track,
                    width,
                    height,
                    observed_at,
                    occlusion.get(track.source_track_id, 0.0),
                    evidence_needed=urgent,
                    sample_required=required,
                ):
                    eligible.append(track)
            eligible.sort(key=lambda track: buffer.admission_priority(track.track_id))
            for track in eligible:
                if head == "fast":
                    # Keep the last credit available for a visit or crossing's first view.
                    bank = banks.get(track.track_id)
                    count = buffer.sample_count_for_track(track.track_id)
                    reserve = int(count + (len(bank.samples) if bank is not None else 0) > 0)
                    if fast_budget.available(observed_at) < 1 + reserve - 1e-9:
                        if self._reid_outcomes is not None:
                            self._reid_outcomes[head, "budget_deferred"] += 1
                        continue
                if track.track_id not in crops:
                    crops[track.track_id] = crop_track(frame, track.bbox)
                crop = crops[track.track_id]
                if crop is None:
                    if self._reid_outcomes is not None:
                        self._reid_outcomes[head, "invalid_crop"] += 1
                    continue
                bank = banks.get(track.track_id)
                if worker.submit(
                    session_id=session.session_id,
                    track_id=track.track_id,
                    source_track_id=track.source_track_id,
                    crop=crop,
                    quality=buffer.quality_score(track, width, height),
                    requested_at=requested_at,
                    generation=generation,
                    **({"doorway_bank_frame": bank.frame} if bank is not None else {}),
                ):
                    buffer.mark_sample_requested(track.track_id, observed_at)
                    if head == "fast":
                        fast_budget.admit(observed_at)

    def _pending_reid_wait(self, config: CameraStartRequest, track_id: int) -> float:
        cadence = self._doorway_cadence
        interval = cadence.estimate_seconds or cadence.latest_seconds
        if interval is None or interval > ANALYSED_DISCONTINUITY_SECONDS:
            return config.pending_reid_wait_seconds
        # Each request must land on an analysed frame and be polled on a later frame.
        fast = FAST_REID_CONSENSUS_SAMPLES - self._appearance_buffer.sample_count_for_track(
            track_id
        )
        fast_stride = ceil(self._appearance_buffer.sample_interval_seconds / interval)
        capture_at = cadence.last_capture_at
        allowance = self._fast_reid_budget.available(capture_at) if capture_at is not None else 0.0
        refill_time = max(0.0, fast - allowance) / FAST_REID_SAMPLES_PER_SECOND
        budget_wait = (ceil(refill_time / interval) + 1) * interval
        wait = max(fast * fast_stride * interval, budget_wait)
        if _quality_reid_enabled(self._effective_reid_mode):
            quality = (
                QUALITY_REID_CONSENSUS_SAMPLES
                - self._quality_appearance_buffer.sample_count_for_track(track_id)
            )
            quality_stride = ceil(
                self._quality_appearance_buffer.sample_interval_seconds / interval
            )
            wait = min(wait, quality * quality_stride * interval)
        return min(MAX_PENDING_REID_WAIT_SECONDS, wait)

    def _resolve_unique_entry(
        self,
        session: ProcessingSession,
        track: ResolvedTrack,
        observed_wall: datetime | None = None,
        *,
        evidence_track_id: int | None = None,
    ) -> VisitorDecision:
        evidence_id = track.track_id if evidence_track_id is None else evidence_track_id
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
            track_id=evidence_id,
            camera_id=camera_id,
            embedding=self._appearance_buffer.embedding_for_track(evidence_id),
            quality_embedding=self._quality_appearance_buffer.embedding_for_track(evidence_id),
            detection_confidence=track.confidence,
            bbox=track.bbox,
            now=observed_wall,
        )

    def _prepare_unique_entry(
        self,
        session: ProcessingSession,
        track: ResolvedTrack,
        now: float,
        crossing: DoorwayCrossing,
        *,
        doorway_bank: tuple[int, int] | None = None,
    ) -> VisitorDecision | PendingEntryEvent:
        observed_wall = crossing.observed_wall
        if session.config.unique_counting_mode == "entry_only":
            return self._degraded_unique_entry_decision("entry_only", observed_wall)

        if not _fast_reid_enabled(self._effective_reid_mode):
            return self._degraded_unique_entry_decision("reid_off", observed_wall)

        if self._track_has_reid_consensus(track.track_id):
            # Resolve only inside the crossing transaction, even for a standalone gallery.
            return ESTABLISHMENT_DECIDES

        return PendingEntryEvent(
            crossing=crossing,
            session_id=session.session_id,
            track=track,
            evidence_track_id=track.track_id,
            expires_at=now + self._pending_reid_wait(session.config, track.track_id),
            doorway_bank=doorway_bank,
        )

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
        with self._lock:
            ready_events = [
                (key, event)
                for key, event in self._pending_entry_events.items()
                if event.session_id == session.session_id
                and (
                    force
                    or event.retrying
                    or self._track_has_reid_consensus(event.evidence_track_id)
                    or now >= event.expires_at
                )
            ]

        database = self._session_store.database
        for key, event in ready_events:
            with self._doorway_write_lock:
                if not self._is_current_session(session):
                    return
                try:
                    with self._atomic():
                        if self._session_store.is_entry_pending(event.crossing.event_id):
                            self._enrich_pending_entry(session, event, now)
                        # Report submission may already have settled this raw entry.
                        database.after_commit(partial(self._remove_pending_entry, key))
                except Exception:
                    if database.in_transaction:
                        raise
                    with self._lock:
                        self._pending_entry_events[key] = replace(event, retrying=True)
                    logger.exception("Unable to enrich doorway entry %s.", event.crossing.event_id)

    def _remove_pending_entry(self, key: tuple[int, str]) -> None:
        with self._lock:
            self._pending_entry_events.pop(key, None)

    def _enrich_pending_entry(
        self, session: ProcessingSession, event: PendingEntryEvent, now: float
    ) -> None:
        crossing = event.crossing
        if event.retrying and now >= event.expires_at + MAX_PENDING_REID_WAIT_SECONDS:
            decision = self._degraded_unique_entry_decision(
                "degraded_pending", crossing.observed_wall
            )
        else:
            decision = self._resolve_unique_entry(
                session,
                event.track,
                crossing.observed_wall,
                evidence_track_id=event.evidence_track_id,
            )
            if decision is ESTABLISHMENT_DECIDES:
                saved = self._observe_establishment_crossing(
                    session,
                    event.track,
                    "entry",
                    crossing,
                    final=True,
                    evidence_track_id=event.evidence_track_id,
                )
                decision = (
                    saved
                    if saved is not None and saved.visitor_id is not None
                    else self._degraded_unique_entry_decision(
                        "unidentified", crossing.observed_wall
                    )
                )
        if not self._session_store.update_event_identity(
            crossing.event_id, decision.as_event_fields()
        ):
            raise RuntimeError("Pending doorway entry changed during enrichment.")

    def _recover_pending_entries(self, camera_id: int) -> None:
        count = self._session_store.finalize_pending_entries(camera_id)
        if count:
            logger.warning(
                "Recovered %d interrupted doorway entries as degraded for camera %d.",
                count,
                camera_id,
            )

    def _track_has_reid_consensus(self, track_id: int) -> bool:
        return self._appearance_buffer.sample_count_for_track(
            track_id
        ) >= FAST_REID_CONSENSUS_SAMPLES or self._has_quality_consensus(track_id)

    def _has_quality_consensus(self, track_id: int) -> bool:
        return (
            self._quality_appearance_buffer.sample_count_for_track(track_id)
            >= QUALITY_REID_CONSENSUS_SAMPLES
        )

    def _quality_identity_evidence(
        self, track_id: int, fast: np.ndarray | None
    ) -> np.ndarray | None:
        if fast is None and not self._has_quality_consensus(track_id):
            return None
        return self._quality_appearance_buffer.embedding_for_track(track_id)

    def _reid_heads(
        self,
    ) -> tuple[tuple[str, ReIdQueueCore, TrackAppearanceBuffer, float], ...]:
        return (
            ("fast", self._reid_worker, self._appearance_buffer, FAST_REID_WORK_MAX_AGE_SECONDS),
            (
                "quality",
                self._quality_reid_worker,
                self._quality_appearance_buffer,
                QUALITY_REID_WORK_MAX_AGE_SECONDS,
            ),
        )

    def _apply_reid_results(
        self,
        session: ProcessingSession,
        now: float,
        *,
        area: AreaVisitTracker | None = None,
        current: set[int] | None = None,
    ) -> None:
        cadence = area.cadence if area is not None else self._doorway_cadence
        poll_limit = min(REID_POLL_MAX_AGE_SECONDS, max(2.5, cadence.longest_recent_seconds * 2))
        outcomes = self._reid_outcomes
        for head, worker, buffer, work_limit in self._reid_heads():
            for result in worker.poll(session.session_id):
                if result.embedding is None:
                    continue
                reason = self._reid_stale_reason(
                    result,
                    session,
                    now,
                    work_limit,
                    poll_limit,
                    area,
                    current,
                )
                if reason is None and result.doorway_bank_frame is not None:
                    self._record_doorway_bank_result(result)
                    continue
                resolution = None
                if reason is None and area is None:
                    resolution = self._identity_resolver.record_embedding(
                        result.source_track_id,
                        result.track_id,
                        result.embedding,
                        now,
                        appearance_space=head,
                    )
                    if resolution is None:
                        reason = "identity_resolution"
                if reason is not None:
                    if reason == "session":
                        worker.record_stale_session()
                    elif outcomes is not None:
                        outcomes[head, f"stale_{reason}"] += 1
                    continue
                if resolution is None or resolution.record_sample:
                    track_id = resolution.track_id if resolution is not None else result.track_id
                    buffer.record_sample(
                        track_id,
                        result.embedding,
                        result.quality,
                        result.requested_at,
                        result.completed_at,
                        source_track_id=result.source_track_id if area is None else result.track_id,
                    )
                    if outcomes is not None:
                        outcomes[head, "samples_recorded"] += 1
                    if area is None and head == "quality":
                        self._visitor_registry.record_quality_embedding_for_track(
                            track_id, result.embedding
                        )
                if resolution is not None:
                    self._apply_identity_resolution(resolution)

    def _record_doorway_bank_result(self, result: ReIdResult) -> None:
        """Keep speculative work out of the resolver until a physical entry claims it."""
        assert result.embedding is not None
        bank = self._doorway_banks.get(result.source_track_id)
        outcome = "samples_recorded"
        if bank is not None and bank.frame == result.doorway_bank_frame:
            if len(bank.samples) < FAST_REID_CONSENSUS_SAMPLES:
                bank.samples.append(
                    AppearanceSample(
                        result.embedding,
                        result.quality,
                        result.requested_at,
                        result.completed_at,
                        result.source_track_id,
                    )
                )
        elif any(
            not event.retrying
            and event.doorway_bank == (result.source_track_id, result.doorway_bank_frame)
            and event.evidence_track_id == result.track_id
            for event in self._pending_entry_events.values()
        ):
            self._appearance_buffer.record_sample(
                result.track_id,
                result.embedding,
                result.quality,
                result.requested_at,
                result.completed_at,
                source_track_id=result.source_track_id,
            )
        else:
            outcome = "stale_bank_released"
        if self._reid_outcomes is not None:
            self._reid_outcomes["fast", outcome] += 1

    def _reid_generation(self, session: ProcessingSession) -> ReIdGeneration:
        run = self._area_run_id if session.config.analysis_mode == "open_space" else None
        stream = (
            self._stream_generation
            if self._counting_generation is None
            else self._counting_generation
        )
        return ReIdGeneration(stream, run)

    def _reid_stale_reason(
        self,
        result: ReIdResult,
        session: ProcessingSession,
        now: float,
        work_limit: float,
        poll_limit: float,
        area: AreaVisitTracker | None,
        current: set[int] | None,
    ) -> str | None:
        if result.session_id != session.session_id:
            return "session"
        if not self._frame_is_current_locked() or (
            result.generation != self._reid_generation(session)
        ):
            return "generation"
        if area is None:
            if (
                result.source_track_id not in self._doorway_physical_ids
                and result.source_track_id not in self._doorway_missed_ids
            ):
                return "not_visible"
            resolver = self._identity_resolver
        else:
            if (
                area is not self._area_tracker
                or self._area_run_id is None
                or self._area_stream_generation != self._stream_generation
                or self._area_interrupt_requested
                or result.requested_at < area.anchor
            ):
                return "before_area_run"
            if current is None or result.track_id not in current:
                visit = area.visits.get(result.track_id)
                if (
                    visit is None
                    or visit.missed_frames != 1
                    or visit.exit_since is not None
                    or result.requested_at < visit.first
                ):
                    return "not_visible"
            resolver = self._counting_track_resolver
        if not resolver.source_mapping_matches(result.track_id, result.source_track_id):
            return "source_changed"
        if self._reid_result_is_stale(result.requested_at, result.completed_at, work_limit):
            return "completion_age"
        if self._reid_result_is_stale(result.completed_at, now, poll_limit):
            return "poll_age"
        if self._reid_result_is_stale(result.requested_at, now, REID_ABSOLUTE_MAX_AGE_SECONDS):
            return "absolute_age"
        return None

    def reid_outcomes(self) -> dict[str, dict[str, int]]:
        """Evaluation and benchmark diagnostics outside the local API contract."""
        outcomes = self._reid_outcomes or Counter()
        return {
            head: summarize_reid_outcomes(
                worker.outcomes()
                | {
                    key: outcomes[head, key]
                    for key in (
                        "stale_not_visible",
                        "stale_source_changed",
                        "stale_before_area_run",
                        "stale_generation",
                        "stale_completion_age",
                        "stale_poll_age",
                        "stale_absolute_age",
                        "stale_identity_resolution",
                        "stale_bank_released",
                        "samples_recorded",
                        "invalid_crop",
                        "budget_deferred",
                    )
                }
            )
            for head, worker, _, _ in self._reid_heads()
        }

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
            first, second = resolution.swap_from, resolution.swap_to
            self._follow_remap_in_pending_entries({first: second, second: first})
            first_key = self._stable_track_keys.pop(first, None)
            second_key = self._stable_track_keys.pop(second, None)
            if first_key is not None:
                self._stable_track_keys[second] = first_key
            if second_key is not None:
                self._stable_track_keys[first] = second_key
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
        self._follow_remap_in_pending_entries({resolution.remap_from: resolution.remap_to})
        self._link_remapped_establishment_track(resolution.remap_from, resolution.remap_to)
        logger.info(
            "Reattached track to an inactive identity.",
            extra={
                "camera_id": self._config.camera_id if self._config else None,
                "previous_track_id": resolution.remap_from,
                "target_track_id": resolution.remap_to,
            },
        )

    def _follow_remap_in_pending_entries(self, remaps: dict[int, int]) -> None:
        """A validated appearance correction can redirect a queued crossing's evidence."""
        with self._lock:
            for key, event in list(self._pending_entry_events.items()):
                target = remaps.get(event.evidence_track_id)
                physical = self._stable_track_keys.get(event.evidence_track_id)
                if (
                    target is not None
                    and physical is not None
                    and event.crossing.track_key == physical[0]
                ):
                    self._pending_entry_events[key] = replace(event, evidence_track_id=target)

    def _link_remapped_establishment_track(self, remap_from: int, remap_to: int) -> None:
        """A ReID re-link means the new physical track resumed an earlier one: share its visitor."""
        successor = self._stable_track_keys.get(remap_from)
        predecessor = self._stable_track_keys.get(remap_to)
        registry, config = self._establishment_registry, self._config
        if successor is not None:
            self._remember_track_key(remap_to, *successor)
        if (
            successor is None
            or predecessor is None
            or successor[0] == predecessor[0]
            or registry is None
            or config is None
            or config.camera_id is None
        ):
            return
        registry.link_track(
            camera_id=config.camera_id,
            track_key=successor[0],
            predecessor_track_key=predecessor[0],
            observed_at=successor[1],
        )

    def _is_current_session(self, session: ProcessingSession) -> bool:
        with self._lock:
            return self._is_current_session_locked(session)

    def _is_current_session_locked(self, session: ProcessingSession) -> bool:
        return self._active_session is session

    def _set_session_error(self, session: ProcessingSession, message: str) -> None:
        with self._doorway_write_lock:
            with self._raw_frame_condition:
                if not self._is_current_session_locked(session):
                    return
                safe_message = redact_stream_credentials(message)
                self._state = RuntimeState(running=False, status="failed", error=safe_message)
                self._invalidate_stream_frames_locked()
                session.stop_event.set()
                self._active_session = None
                snapshot = self._session_payload_locked()
                self._raw_frame_condition.notify_all()
            try:
                self._persist_session_payload(snapshot)
            except Exception:
                logger.exception("Unable to persist failed camera state.")

    def _persist_count_event(
        self,
        session: ProcessingSession,
        track: ResolvedTrack,
        direction: str,
        visitor_decision: VisitorDecision | PendingEntryEvent | None = None,
        *,
        crossing: DoorwayCrossing,
    ) -> VisitorDecision | None:
        """Save a crossing to the camera ledger and the establishment, in one transaction.

        Returns the establishment's identity decision for the crossing, when it made one.
        """
        with self._doorway_write_lock:
            with self._lock:
                committed = self._visible_counts_locked()
                if (
                    not self._is_current_session_locked(session)
                    or not self._frame_is_current_locked()
                ):
                    self._counter.counts = replace(committed)
                    return None
                prospective = replace(committed)
                prospective.record_crossing(direction)
                snapshot = self._session_payload_locked(prospective)
                enterprise_id = self._enterprise_id
            try:
                with self._atomic():
                    saved = self._observe_establishment_crossing(
                        session, track, direction, crossing
                    )
                    pending = (
                        visitor_decision
                        if isinstance(visitor_decision, PendingEntryEvent)
                        else None
                    )
                    decision = (
                        visitor_decision if isinstance(visitor_decision, VisitorDecision) else None
                    )
                    if pending is not None:
                        decision = VisitorDecision(
                            None,
                            False,
                            None,
                            "pending",
                            "pending",
                            self._visitor_registry.business_date_for(crossing.observed_wall),
                        )
                    elif decision is ESTABLISHMENT_DECIDES:
                        saved = saved or self._resolve_unique_entry(
                            session, track, crossing.observed_wall
                        )
                        decision = saved
                    self._session_store.append_event(
                        {
                            "event_id": crossing.event_id,
                            "enterprise_id": enterprise_id,
                            "camera_id": session.config.camera_id,
                            "camera_name": session.config.camera_name,
                            "direction": direction,
                            "track_id": track.track_id,
                            "source_track_id": track.source_track_id,
                            "identity_state": track.identity_state,
                            "identity_score": track.identity_score,
                            "identity_source": track.identity_source,
                            **(decision.as_event_fields() if decision else {}),
                            "counts": prospective.as_dict(),
                            "recorded_at": crossing.observed_wall.isoformat(),
                        }
                    )
                    updated_at = self._save_session(snapshot)
                    self._session_store.database.after_commit(
                        partial(
                            self._publish_crossing,
                            prospective,
                            updated_at,
                            (session.session_id, crossing.event_id),
                            pending,
                        )
                    )
                    return saved
            except Exception as exc:
                with self._lock:
                    self._counter.counts = replace(self._visible_counts_locked())
                message = (
                    f"Unable to persist {direction} crossing {crossing.event_id} "
                    f"for camera {session.config.camera_id} at {crossing.observed_wall.isoformat()}."
                )
                logger.exception(message)
                raise RuntimeError(message) from exc

    def _publish_crossing(
        self,
        counts: CountSnapshot,
        updated_at: str | None,
        key: tuple[int, str],
        pending: PendingEntryEvent | None,
    ) -> None:
        with self._lock:
            if self._committed_counts is not None:
                self._committed_counts = counts
            self._counter.counts = replace(counts)
            if pending is not None:
                self._pending_entry_events[key] = pending
            self._session_updated_at = updated_at

    def _observe_establishment_crossing(
        self,
        session: ProcessingSession,
        track: ResolvedTrack,
        direction: str,
        crossing: DoorwayCrossing,
        *,
        final: bool = False,
        evidence_track_id: int | None = None,
    ) -> VisitorDecision | None:
        """Save a doorway crossing; ``final`` uses whatever appearance the track has by then.

        The crossing is dated by its frame, so an entry identified later,
        even after midnight, still belongs to the hour and day it happened.
        """
        registry = self._establishment_registry
        if registry is None or session.config.camera_id is None:
            return None
        now = crossing.observed_wall
        evidence_id = track.track_id if evidence_track_id is None else evidence_track_id
        has_evidence = self._track_has_reid_consensus(evidence_id) or (
            final and self._appearance_buffer.sample_count_for_track(evidence_id) > 0
        )
        identified = (
            session.config.unique_counting_mode == "estimated_reid"
            and _fast_reid_enabled(self._effective_reid_mode)
            and has_evidence
        )
        fast = self._appearance_buffer.embedding_for_track(evidence_id) if identified else None
        return registry.observe(
            observation_id=crossing.event_id,
            camera_id=session.config.camera_id,
            track_key=crossing.track_key,
            analysis_mode="entrance_exit",
            kind="entry" if direction == "entry" else "exit",
            qualified=True,
            first_at=now,
            observed_at=now,
            ended_at=now if direction == "exit" else None,
            embedding=fast,
            model_name=self._reidentifier.embedding_space,
            quality_embedding=self._quality_identity_evidence(evidence_id, fast)
            if identified
            else None,
            quality_model_name=self._quality_reidentifier.embedding_space,
            detection_confidence=track.confidence,
            bbox=track.bbox,
            sex_evidence=self._sex_evidence(evidence_id, session.event_scope),
            view_embedding=self._appearance_buffer.recent_embedding_for_track(evidence_id)
            if identified
            else None,
        )

    def _sex_evidence(self, track_id: int, scope: str) -> SexEvidence | None:
        """Evidence for daily totals, preferring the higher-accuracy embedding space."""
        fallback = None
        for quality_head, buffer, space in (
            (True, self._quality_appearance_buffer, self._quality_reidentifier.embedding_space),
            (False, self._appearance_buffer, self._reidentifier.embedding_space),
        ):
            evidence = self._sex_estimator.evidence_for_views(
                (
                    (_sex_view_key(scope, sample), sample.embedding, sample.quality)
                    for sample in buffer.kept_views(track_id)
                ),
                space,
                quality_head=quality_head,
            )
            if evidence is not None and evidence.weight > 0:
                return evidence
            fallback = fallback or evidence
        # A named empty result can record head availability on a first observation.
        return fallback

    def _save_establishment_visits(
        self, records: list[dict[str, Any]]
    ) -> dict[tuple[str, str], tuple[tuple[object, ...], float]]:
        observed = self._area_observed.copy()
        registry, config = self._establishment_registry, self._config
        run_id = self._area_run_id
        if registry is None or config is None or config.camera_id is None or run_id is None:
            return observed
        now, wall_now = time.monotonic(), datetime.now(UTC)
        for record in records:
            track_id = record["track_generation"]
            visit_id = record["visit_id"]
            days = cast(dict[str, tuple[datetime, datetime]], record["inside_days"])
            first_day = next(iter(days))
            last_day = next(reversed(days))
            last_observed = parse_area_timestamp(record["last_observed_at"])
            last_observed_day = establishment_business_date(last_observed)
            finished = record["ended_at"] is not None
            fast_samples = self._appearance_buffer.sample_count_for_track(track_id)
            quality_samples = self._quality_appearance_buffer.sample_count_for_track(track_id)
            # A finished visit can use a clean view even if it never collected consensus.
            identified = (
                config.unique_counting_mode == "estimated_reid"
                and _fast_reid_enabled(self._effective_reid_mode)
                and (self._track_has_reid_consensus(track_id) or (finished and fast_samples > 0))
            )
            fast = self._appearance_buffer.embedding_for_track(track_id) if identified else None
            payload = {key: value for key, value in record.items() if key != "inside_days"}
            for day, (first_inside, last_inside) in days.items():
                ended_at = last_inside if finished or day != last_day else None
                departure = finished and day == last_day and record["departure_observed"]
                signature = (
                    record["qualified"],
                    ended_at,
                    departure,
                    fast_samples,
                    quality_samples,
                    identified,
                )
                key = visit_id, day
                previous = observed.get(key)
                if (
                    previous is not None
                    and previous[0] == signature
                    and (ended_at is not None or now - previous[1] < AREA_VISIT_REFRESH_SECONDS)
                ):
                    continue
                registry.observe(
                    observation_id=visit_id,
                    camera_id=config.camera_id,
                    track_key=f"{run_id}:{track_id}",
                    analysis_mode="open_space",
                    kind="area_visit",
                    qualified=record["qualified"],
                    first_at=first_inside,
                    observed_at=last_observed if day == last_observed_day else last_inside,
                    embedding=fast,
                    model_name=self._reidentifier.embedding_space,
                    quality_embedding=self._quality_identity_evidence(track_id, fast)
                    if identified
                    else None,
                    quality_model_name=self._quality_reidentifier.embedding_space,
                    revision_id=self._area_revision_id,
                    sex_evidence=self._sex_evidence(track_id, run_id),
                    view_embedding=self._appearance_buffer.recent_embedding_for_track(track_id)
                    if identified
                    else None,
                    ended_at=ended_at,
                    arrival_observed=day == first_day and record["arrival_observed"],
                    departure_observed=departure,
                    payload=payload,
                    area_as_of=wall_now,
                )
                observed[key] = (signature, now)
            if finished:
                for day in days:
                    observed.pop((visit_id, day), None)
        return observed

    def _persist_session_locked(self) -> None:
        self._persist_session_payload(self._session_payload_locked())

    def _visible_counts_locked(self) -> CountSnapshot:
        return self._committed_counts or self._counter.counts

    def _session_payload_locked(self, counts: CountSnapshot | None = None) -> dict[str, Any]:
        counts = counts or self._visible_counts_locked()
        return {
            "enterprise_id": self._enterprise_id,
            "running": self._state.running,
            "status": self._state.status,
            "error": redact_stream_credentials(self._state.error) if self._state.error else None,
            "camera_id": self._config.camera_id if self._config else None,
            "camera_name": self._config.camera_name if self._config else None,
            "camera_config": self._safe_config_dump() if self._config else None,
            "counts": {
                **counts.as_dict(),
                "running": self._state.running,
                "status": self._state.status,
                "error": redact_stream_credentials(self._state.error)
                if self._state.error
                else None,
            },
        }

    def _persist_session_payload(self, payload: dict[str, Any]) -> None:
        try:
            updated_at = self._save_session(payload)
        except OSError:
            return
        self._session_store.database.after_commit(
            partial(self._publish_session_updated_at, updated_at)
        )

    def _save_session(self, payload: dict[str, Any]) -> str | None:
        self._session_store.save_session(payload)
        saved_payload = self._session_store.load_session()
        return saved_payload.get("updated_at") if saved_payload else None

    def _publish_session_updated_at(self, updated_at: str | None) -> None:
        with self._lock:
            self._session_updated_at = updated_at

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
        self._quality_reid_worker = AsyncReIdWorker(
            self._quality_reidentifier,
            max_queue_size=QUALITY_REID_QUEUE_SIZE,
            max_queue_age=QUALITY_REID_WORK_MAX_AGE_SECONDS,
        )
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


def _sex_view_key(scope: str, sample: AppearanceSample) -> str:
    # Both heads can score one crop request. Use its original track and request time,
    # which survive a stitch, rather than the destination observation or track.
    request = f"{scope}:{sample.source_track_id}:{float(sample.requested_at).hex()}"
    return hashlib.sha256(request.encode()).hexdigest()[:32]
