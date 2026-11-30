from __future__ import annotations

from math import hypot
from typing import Any, Literal

from pydantic import BaseModel, Field, field_validator, model_validator

from app.config.api_contract import API_CONTRACT_VERSION
from app.config.open_space_config import OpenSpaceConfig
from app.config.rtsp_source import normalize_rtsp_source as _normalize_rtsp_source

CameraBrand = Literal["tapo", "tenda", "dahua", "custom"]
CameraConnectionProfile = Literal["channel", "channel_ampersand", "profile", "h264", "manual"]

RtspStreamProfile = Literal["stream1", "stream2"]
ProcessingProfile = Literal[
    "auto",
    "compatibility",
    "balanced",
    "high_accuracy",
    "emergency",
]
RuntimeBackend = Literal["auto", "cuda", "openvino", "cpu"]
TrackerProfile = Literal["auto", "bytetrack", "botsort"]
ReIdMode = Literal["auto", "off", "fast", "quality"]
UniqueCountingMode = Literal["entry_only", "estimated_reid"]


class TripwirePoint(BaseModel):
    x: float = Field(..., ge=0.0, le=1.0)
    y: float = Field(..., ge=0.0, le=1.0)


TripwireCurveMode = Literal["linear", "smooth"]


class TripwireLine(BaseModel):
    start: TripwirePoint
    end: TripwirePoint
    points: list[TripwirePoint] | None = Field(default=None, min_length=2, max_length=80)
    curve: TripwireCurveMode = "linear"
    sampled_points: list[TripwirePoint] | None = Field(default=None, min_length=2, max_length=320)


class RegionOfInterest(BaseModel):
    top: float = Field(default=0.10, ge=0.0, le=1.0)
    left: float = Field(default=0.10, ge=0.0, le=1.0)
    width: float = Field(default=0.80, ge=0.10, le=1.0)
    height: float = Field(default=0.80, ge=0.10, le=1.0)

    @model_validator(mode="after")
    def validate_bounds(self) -> RegionOfInterest:
        if self.left + self.width > 1.0:
            raise ValueError("ROI left + width must not exceed 1.0.")
        if self.top + self.height > 1.0:
            raise ValueError("ROI top + height must not exceed 1.0.")
        return self


class PerformanceProfileRequest(BaseModel):
    """This computer's performance profile, applied to every running camera."""

    processing_profile: ProcessingProfile
    reid_mode: ReIdMode


class CameraCountingConfigUpdate(BaseModel):
    require_active_worker: bool = False
    tripwire_position: float = Field(default=0.5, ge=0.1, le=0.9)
    entry_line: TripwireLine
    exit_line: TripwireLine
    roi: RegionOfInterest = Field(default_factory=RegionOfInterest)
    reverse_direction: bool = False

    @model_validator(mode="after")
    def validate_counting_geometry(self) -> CameraCountingConfigUpdate:
        entry_length = _path_length(self.entry_line)
        exit_length = _path_length(self.exit_line)
        if entry_length < 0.10 or exit_length < 0.10:
            raise ValueError("Tripwire paths must be at least 0.10 normalized units long.")

        if _paths_overlap(self.entry_line, self.exit_line, tolerance=0.03):
            raise ValueError("Entry and exit tripwire paths must not overlap.")

        return self


class CameraStartRequest(BaseModel):
    auto_reconnect: bool = True
    analysis_mode: Literal["entrance_exit", "open_space"] = "entrance_exit"
    preview_only: bool = False
    open_space: OpenSpaceConfig | None = None
    stream_url: str = Field(..., min_length=3)
    tracking_confidence: float = Field(default=0.15, ge=0.01, le=0.95)
    counting_confidence: float = Field(default=0.35, ge=0.05, le=0.95)
    camera_id: int | None = Field(default=None, ge=1)
    camera_name: str | None = Field(default=None, max_length=120)
    camera_zone: str | None = Field(default=None, max_length=120)
    camera_host: str | None = Field(default=None, max_length=15)
    rtsp_stream: RtspStreamProfile | None = None
    camera_brand: CameraBrand = "tapo"
    connection_profile: CameraConnectionProfile | None = None
    username: str | None = Field(default=None, max_length=120)
    password: str | None = Field(default=None, max_length=240)
    tripwire_position: float = Field(default=0.5, ge=0.1, le=0.9)
    entry_line: TripwireLine | None = None
    exit_line: TripwireLine | None = None
    roi: RegionOfInterest = Field(default_factory=RegionOfInterest)
    reverse_direction: bool = False
    processing_profile: ProcessingProfile = "auto"
    runtime_backend: RuntimeBackend = "auto"
    tracker_profile: TrackerProfile = "auto"
    reid_mode: ReIdMode = "auto"
    unique_counting_mode: UniqueCountingMode = "estimated_reid"
    processing_fps: float | None = Field(default=None, ge=1.0, le=30.0)
    stream_fps: float = Field(default=24.0, ge=1.0, le=30.0)
    max_frame_width: int | None = Field(default=None, ge=320, le=1280)
    event_cooldown_seconds: float = Field(default=3.6, ge=0.5, le=30.0)
    paired_line_max_gap_seconds: float = Field(default=18.0, ge=1.0, le=120.0)
    track_ttl_seconds: float = Field(default=9.0, ge=1.0, le=60.0)
    # How long a doorway entry waits for clean appearance samples before it is identified.
    pending_reid_wait_seconds: float = Field(default=2.0, ge=0.1, le=5.0)

    @model_validator(mode="before")
    @classmethod
    def normalize_rtsp_source(cls, data: Any) -> Any:
        if not isinstance(data, dict):
            return data

        normalized = {**data}
        _normalize_rtsp_source(normalized)
        return normalized

    @field_validator("stream_url")
    @classmethod
    def validate_stream_url(cls, value: str) -> str:
        normalized = value.strip()
        if not normalized:
            raise ValueError("Stream URL is required.")

        if normalized.startswith("rtsp://"):
            return normalized

        raise ValueError("Stream URL must start with rtsp://.")

    @model_validator(mode="after")
    def validate_counting_geometry(self) -> CameraStartRequest:
        if self.preview_only and self.analysis_mode != "open_space":
            raise ValueError("Calibration preview is available only for Open Space mode.")
        if self.tracking_confidence > self.counting_confidence:
            raise ValueError(
                "tracking_confidence must be less than or equal to counting_confidence."
            )
        if self.analysis_mode == "open_space":
            if self.open_space is None:
                if self.preview_only:
                    return self
                raise ValueError("Configure a monitored zone before starting Open Space mode.")
            if self.preview_only:
                raise ValueError("Configured zones must start in analysis mode.")
            if any(
                not (
                    self.roi.left <= p.x <= self.roi.left + self.roi.width
                    and self.roi.top <= p.y <= self.roi.top + self.roi.height
                )
                for p in self.open_space.polygon
            ):
                raise ValueError("The monitored zone must fit inside the processing ROI.")
        elif self.open_space is not None:
            raise ValueError("Dwell configuration is available only in Open Space mode.")
        if self.analysis_mode == "open_space":
            return self
        if self.entry_line is None and self.exit_line is None:
            return self

        if self.entry_line is None or self.exit_line is None:
            raise ValueError(
                "Both entry_line and exit_line are required when using custom tripwire lines."
            )

        entry_length = _path_length(self.entry_line)
        exit_length = _path_length(self.exit_line)
        if entry_length < 0.10 or exit_length < 0.10:
            raise ValueError("Tripwire paths must be at least 0.10 normalized units long.")

        if _paths_overlap(self.entry_line, self.exit_line, tolerance=0.03):
            raise ValueError("Entry and exit tripwire paths must not overlap.")

        return self


class CameraTestRequest(BaseModel):
    camera_id: int = Field(ge=1)
    camera_name: str | None = Field(default=None, max_length=120)
    stream_url: str = Field(..., min_length=3)
    camera_host: str | None = Field(default=None, max_length=15)
    rtsp_stream: RtspStreamProfile | None = None
    camera_brand: CameraBrand = "tapo"
    connection_profile: CameraConnectionProfile | None = None
    username: str | None = Field(default=None, max_length=120)
    password: str | None = Field(default=None, max_length=240)

    @model_validator(mode="before")
    @classmethod
    def normalize_rtsp_source(cls, data: Any) -> Any:
        if not isinstance(data, dict):
            return data
        normalized = {**data}
        _normalize_rtsp_source(normalized)
        return normalized

    @field_validator("stream_url")
    @classmethod
    def validate_stream_url(cls, value: str) -> str:
        normalized = value.strip()
        if not normalized.startswith("rtsp://"):
            raise ValueError("Stream URL must start with rtsp://.")
        return normalized


class CameraTestResponse(BaseModel):
    ok: bool
    message: str
    # The working, credential-free address TANAW chose; save it with the camera.
    stream_url: str | None = None
    width: int | None = None
    height: int | None = None
    # Set when the test failed: unreachable, auth_failed, stream_not_found, or unknown.
    reason: Literal["unreachable", "auth_failed", "stream_not_found", "unknown"] | None = None


class HealthResponse(BaseModel):
    status: Literal["ok"] = "ok"
    service_version: str = "0.1.0"
    api_contract_version: int = API_CONTRACT_VERSION
    live_stream_frames_only: bool = True
    analysis_modes: list[str] = Field(default_factory=lambda: ["entrance_exit", "open_space"])
    tripwire_hot_update: bool = True
    running: bool
    error: str | None = None
    model_loaded: bool = False
    model_ready: bool = False
    model_loading: bool = False
    device: str | None = None
    model_path: str | None = None
    reid_model_loaded: bool = False
    reid_model_ready: bool = False
    reid_model_loading: bool = False
    reid_status: str | None = None
    reid_model_path: str | None = None
    reid_error: str | None = None
    reid_average_inference_ms: float | None = None
    reid_providers: list[str] = Field(default_factory=list)
    reid_gallery_size: int = 0
    reid_provisional_gallery_size: int = 0
    reid_quality_gallery_size: int = 0
    reid_business_date: str | None = None
    reid_last_cleanup_at: str | None = None
    quality_reid_model_loaded: bool = False
    quality_reid_model_ready: bool = False
    quality_reid_model_loading: bool = False
    quality_reid_status: str | None = None
    quality_reid_model_path: str | None = None
    quality_reid_error: str | None = None
    quality_reid_average_inference_ms: float | None = None
    quality_reid_providers: list[str] = Field(default_factory=list)
    quality_reid_queue_depth: int = 0
    quality_reid_tasks_pending: int = 0
    quality_reid_tasks_dropped: int = 0
    quality_reid_tasks_completed: int = 0
    quality_reid_tasks_failed: int = 0
    quality_reid_tasks_empty: int = 0
    quality_reid_evidence_degraded: bool = False
    quality_reid_worker_p50_ms: float | None = None
    quality_reid_worker_p95_ms: float | None = None
    processing_profile: str | None = None
    requested_processing_profile: str | None = None
    normalized_processing_profile: str | None = None
    effective_processing_profile: str | None = None
    model_profile: str | None = None
    model_name: str | None = None
    selected_model: str | None = None
    selected_runtime: str | None = None
    runtime_backend: str | None = None
    runtime_device: str | None = None
    requested_runtime: str | None = None
    selection_reason: str | None = None
    fallback_reason: str | None = None
    fallback_chain: list[str] = Field(default_factory=list)
    detector_image_size: int | None = None
    detector_max_detections: int | None = None
    target_processing_fps: float | None = None
    detector_p50_ms: float | None = None
    detector_p95_ms: float | None = None
    detector_lock_wait_p50_ms: float | None = None
    detector_lock_wait_p95_ms: float | None = None
    detector_inference_p50_ms: float | None = None
    detector_inference_p95_ms: float | None = None
    analytics_fps: float | None = None
    processing_frame_age_ms: float | None = None
    processing_latency_ms: float | None = None
    processing_frame_age_p50_ms: float | None = None
    processing_frame_age_p95_ms: float | None = None
    frames_analysed: int = 0
    low_processing_rate: bool = False
    processing_frames_skipped: int = 0
    raw_frame_id: int = 0
    processed_frame_id: int = 0
    stream_frame_id: int = 0
    stream_generation: int | None = None
    raw_frame_stale_ms: float | None = None
    processed_frame_stale_ms: float | None = None
    stream_frame_stale_ms: float | None = None
    reid_queue_depth: int = 0
    reid_tasks_pending: int = 0
    reid_tasks_dropped: int = 0
    reid_tasks_completed: int = 0
    reid_tasks_failed: int = 0
    reid_tasks_empty: int = 0
    reid_evidence_degraded: bool = False
    reid_worker_p50_ms: float | None = None
    reid_worker_p95_ms: float | None = None
    identity_active_tracks: int = 0
    identity_stitches: int = 0
    identity_splits: int = 0
    identity_active_swaps: int = 0
    identity_pending_swaps: int = 0
    reid_results_stale: int = 0
    confirmed_unique_count: int = 0
    estimated_unique_count: int = 0
    degraded_unique_count: int = 0
    pending_unique_entries: int = 0
    repeat_entry_count: int = 0
    tracking_confidence: float | None = None
    counting_confidence: float | None = None
    reid_mode: str | None = None
    effective_reid_mode: str | None = None
    unique_counting_mode: str | None = None
    requested_tracker: str | None = None
    effective_tracker: str | None = None
    tracker_profile: str | None = None
    tracker_config_path: str | None = None
    detector_nms_iou: float | None = None
    detector_person_class_ids: list[int] = Field(default_factory=list)
    detector_model_availability: dict[str, Any] = Field(default_factory=dict)
    reid_model_availability: dict[str, Any] = Field(default_factory=dict)
    runtime_capabilities: dict[str, Any] = Field(default_factory=dict)
    reid_tasks_cleared: int = 0
    reid_worker_alive: bool = False
    quality_reid_tasks_cleared: int = 0
    quality_reid_worker_alive: bool = False
    active_camera_count: int = 0
    max_configured_cameras: int = 6
    max_concurrent_cameras: int = 0


class CountResponse(BaseModel):
    entry: int | None
    exit: int | None
    occupancy: int | None
    running: bool
    status: str
    started_at: str | None = None
    error: str | None = None


class DetectionTrackResponse(BaseModel):
    track_id: int
    source_track_id: int
    bbox: tuple[int, int, int, int]
    confidence: float
    centroid: tuple[int, int]
    trigger_point: tuple[int, int]
    direction: str | None = None
    visitor_id: str | None = None
    is_unique_entry: bool | None = None
    reid_score: float | None = None
    reid_decision: str | None = None
    identity_confidence: str | None = None
    inside_roi: bool | None = None
    counting_eligible: bool | None = None
    identity_state: str | None = None
    identity_score: float | None = None
    identity_source: str | None = None
    counting_debug: dict[str, Any] | None = None


class DetectionResponse(BaseModel):
    running: bool
    status: str
    error: str | None = None
    frame_width: int | None = None
    frame_height: int | None = None
    tracks: list[DetectionTrackResponse]


class SessionResponse(BaseModel):
    running: bool
    status: str
    error: str | None = None
    camera_id: int | None = None
    camera_name: str | None = None
    camera_config: dict | None = None
    counts: CountResponse
    updated_at: str | None = None


class CameraLiveStateResponse(BaseModel):
    analysis_mode: Literal["entrance_exit", "open_space"] = "entrance_exit"
    area: dict[str, Any] | None = None
    enterprise_id: str
    camera_id: int
    counts: CountResponse
    detections: DetectionResponse
    health: HealthResponse
    session: SessionResponse


class CameraStatesResponse(BaseModel):
    enterprise_id: str
    enterprise_occupancy: int = Field(default=0, ge=0)
    active_camera_count: int
    max_configured_cameras: int
    max_concurrent_cameras: int
    pending_camera_ids: list[int]
    cameras: list[CameraLiveStateResponse]


class EnterpriseContextRequest(BaseModel):
    enterprise_id: str = Field(..., min_length=1, max_length=160)
    enterprise_name: str | None = Field(default=None, max_length=160)


class EnterpriseContextResponse(BaseModel):
    enterprise_id: str
    enterprise_name: str | None = None
    changed: bool
    session_restored: bool


class LocalDataResetRequest(BaseModel):
    enterprise_id: str = Field(..., min_length=1, max_length=160)


class LocalDataResetResponse(BaseModel):
    enterprise_id: str
    set_aside_path: str


class CameraProfilesRequest(BaseModel):
    cameras: list[dict[str, Any]] = Field(default_factory=list, max_length=32)

    @field_validator("cameras")
    @classmethod
    def reject_credentials(cls, cameras: list[dict[str, Any]]) -> list[dict[str, Any]]:
        for camera in cameras:
            if camera.get("username") is not None or camera.get("password") is not None:
                raise ValueError("Camera credentials must not be stored in SQLite.")
        return cameras


def _path_points(line: TripwireLine) -> list[TripwirePoint]:
    if line.sampled_points and len(line.sampled_points) >= 2:
        return line.sampled_points
    if line.points and len(line.points) >= 2:
        return line.points
    return [line.start, line.end]


def _path_length(line: TripwireLine) -> float:
    points = _path_points(line)
    return sum(
        _point_distance(points[index - 1], point) for index, point in enumerate(points) if index > 0
    )


def _paths_overlap(first: TripwireLine, second: TripwireLine, tolerance: float) -> bool:
    first_points = _path_points(first)
    second_points = _path_points(second)
    comparable_points = min(len(first_points), len(second_points), 24)
    if comparable_points < 2:
        return False

    total_distance = 0.0
    for index in range(comparable_points):
        first_index = round((index / max(1, comparable_points - 1)) * (len(first_points) - 1))
        second_index = round((index / max(1, comparable_points - 1)) * (len(second_points) - 1))
        total_distance += _point_distance(first_points[first_index], second_points[second_index])

    return total_distance / comparable_points < tolerance


def _point_distance(first: TripwirePoint, second: TripwirePoint) -> float:
    return hypot(second.x - first.x, second.y - first.y)
