from __future__ import annotations

from collections import deque
from collections.abc import Iterator
from contextlib import contextmanager
from dataclasses import dataclass, replace
from pathlib import Path
from threading import Lock
from time import monotonic
from typing import Any

import numpy as np

from app.counting.geometry import Centroid, bbox_centroid
from app.detection.detector_selection import (
    DETECTOR_PROFILES,
    RUNTIME_BACKEND_VALUES,
    DetectorSelection,
    detector_model_availability,
    resolve_model_path,
    select_detector,
)
from app.runtime.assets import model_directory
from app.runtime.config_directories import configure_third_party_directories
from app.runtime.hardware import get_runtime_capabilities
from app.runtime.status_cache import TimedValue

configure_third_party_directories()

PERSON_CLASS_IDS = (0,)
# Serializes inference and every use of Ultralytics' process-wide track ID counter.
_GLOBAL_INFERENCE_LOCK = Lock()
# Detector floor for the tracker configs' weak continuation stage.
TRACKER_LOW_CONFIDENCE = 0.08


@dataclass(frozen=True)
class TrackResult:
    track_id: int
    bbox: tuple[int, int, int, int]
    confidence: float
    centroid: Centroid
    counting_point: Centroid


def person_track_results(
    boxes: Any, *, minimum_confidence: float, observed_xyxy: np.ndarray | None = None
) -> list[TrackResult]:
    if boxes is None:
        return []

    xyxy = boxes.xyxy.cpu().tolist()
    confidences = boxes.conf.cpu().tolist()
    class_ids = (
        boxes.cls.int().cpu().tolist()
        if getattr(boxes, "cls", None) is not None
        else [PERSON_CLASS_IDS[0] for _ in range(len(xyxy))]
    )
    track_ids = (
        boxes.id.int().cpu().tolist()
        if boxes.id is not None
        else [-(index + 1) for index in range(len(xyxy))]
    )

    tracked: list[TrackResult] = []
    for index, (bbox, track_id, score, class_id) in enumerate(
        zip(xyxy, track_ids, confidences, class_ids, strict=False)
    ):
        if int(class_id) not in PERSON_CLASS_IDS or score < minimum_confidence:
            continue
        x1, y1, x2, y2 = bbox
        centroid = bbox_centroid(x1, y1, x2, y2)
        # Sparse Kalman updates can lag a measured box across a doorway line.
        # Count from the current observation and keep the tracked box for identity.
        counting_point = (
            bbox_centroid(*observed_xyxy[index].tolist()) if observed_xyxy is not None else centroid
        )
        tracked.append(
            TrackResult(
                track_id=int(track_id),
                bbox=(int(x1), int(y1), int(x2), int(y2)),
                confidence=float(score),
                centroid=centroid,
                counting_point=counting_point,
            )
        )

    return tracked


class YoloPersonTracker:
    def __init__(
        self, model_path: str = "yolo11n.pt", image_size: int = 480, max_detections: int = 32
    ) -> None:
        self.model_path = model_path
        self.image_size = image_size
        self.nms_iou = 0.45
        self.max_detections = max_detections
        self.processing_profile = "auto"
        self.requested_profile = "auto"
        self.normalized_profile = "auto"
        self.effective_profile = "emergency"
        self.model_name = "yolo11n"
        self.selected_runtime = "cpu"
        self.requested_runtime = "auto"
        self.requested_tracker = "auto"
        self.effective_tracker = "bytetrack"
        self.tracker_config_path = str(_tracker_config_path("emergency", "bytetrack"))
        self.selection_reason = "Using emergency defaults until the detector is configured."
        self.fallback_reason: str | None = None
        self.fallback_chain: tuple[str, ...] = ("emergency",)
        self.target_processing_fps: float | None = 7.0
        self._model: Any | None = None
        self._device = "cpu"
        self._use_half = False
        self._warmed_up = False
        self._loading = False
        self._resolved_model_path: str | None = None
        self._lock = Lock()
        self._warmup_lock = Lock()
        self._telemetry_lock = Lock()
        self._inference_times_ms: deque[float] = deque(maxlen=128)
        # The same calls split into time waiting for the shared detector and locked inference.
        self._lock_wait_ms: deque[float] = deque(maxlen=128)
        self._locked_inference_ms: deque[float] = deque(maxlen=128)
        self._last_inference_at: float | None = None
        self._inference_intervals: deque[float] = deque(maxlen=128)
        # Ultralytics numbers tracks from one class-level counter shared by every tracker in
        # the process, and resets it whenever any tracker is created or reset. Each camera keeps
        # its own counter and swaps it in around its own tracker calls, so starting or
        # restarting one camera never reissues IDs that another camera is still using.
        self._track_id_counter = 0
        # (profile, runtime) pairs that failed to load since the last configure().
        self._failed_candidates: set[tuple[str, str]] = set()
        self.configure("auto")

    def status(self) -> dict[str, Any]:
        telemetry = self._telemetry()
        availability = _STATUS_AVAILABILITY.get()
        if not self._lock.acquire(blocking=False):
            return {
                "model_loaded": self._model is not None,
                "model_ready": self._warmed_up,
                "device": self._device,
                "model_path": self._resolved_model_path,
                "model_loading": True,
                **self._profile_status_fields(availability),
                **telemetry,
            }

        try:
            return {
                "model_loaded": self._model is not None,
                "model_ready": self._warmed_up,
                "device": self._device,
                "model_path": self._resolved_model_path,
                "model_loading": self._loading,
                **self._profile_status_fields(availability),
                **telemetry,
            }
        finally:
            self._lock.release()

    def configure(
        self,
        processing_profile: str,
        runtime_backend: str = "auto",
        tracker_profile: str = "auto",
    ) -> str:
        selection = resolve_detector_selection(
            processing_profile=processing_profile,
            runtime_backend=runtime_backend,
            tracker_profile=tracker_profile,
        )
        with self._lock:
            self._failed_candidates.clear()
            changed = self._selection_changed(selection)
            self._apply_selection_locked(selection)
            if changed and self._model is not None:
                self._clear_loaded_model_locked()
        return self.effective_profile

    def reset_tracking(self, *, restart_ids: bool = True) -> None:
        """Forget every track. Without ``restart_ids`` new tracks keep numbering after the old."""
        model = self._model
        predictor = getattr(model, "predictor", None) if model is not None else None
        with _GLOBAL_INFERENCE_LOCK, self._own_track_ids():
            for tracker in getattr(predictor, "trackers", []) or []:
                reset = getattr(tracker, "reset", None)
                if callable(reset):
                    reset()
            _set_shared_track_id_counter(0 if restart_ids else self._track_id_counter)
        self._last_inference_at = None
        with self._telemetry_lock:
            self._inference_times_ms.clear()
            self._inference_intervals.clear()
            self._lock_wait_ms.clear()
            self._locked_inference_ms.clear()

    def _resolve_model_path(self) -> str:
        with self._lock:
            profile = self.effective_profile
            runtime = self.selected_runtime

        model_path = _resolve_model_path_for(self.model_path, profile, runtime)
        if model_path is not None:
            return str(model_path)

        profile_config = DETECTOR_PROFILES[profile]
        bundled_path = _models_root() / f"{profile_config.model_name}.pt"
        raise FileNotFoundError(
            f"YOLO model file was not found for {profile_config.model_name} at {bundled_path}. "
            "Ensure the bundled model exists under ml-service/models."
        )

    def _load_model(self) -> Any:
        with self._lock:
            if self._model is not None:
                return self._model

            import torch
            from ultralytics import YOLO

            from app.detection.cadence_tracker import on_predict_start

            model_path = _resolve_model_path_for(
                self.model_path, self.effective_profile, self.selected_runtime
            )
            if model_path is None:
                profile_config = DETECTOR_PROFILES[self.effective_profile]
                raise FileNotFoundError(
                    f"YOLO model file was not found for {profile_config.model_name}. "
                    "Ensure the bundled model exists under ml-service/models."
                )
            model_source = str(model_path)
            try:
                self._loading = True
                self._model = YOLO(model_source, task="detect")
                self._model.add_callback("on_predict_start", on_predict_start)
                self._resolved_model_path = model_source
                self._device = (
                    "cuda:0"
                    if self.selected_runtime == "cuda" and torch.cuda.is_available()
                    else "cpu"
                )
                self._use_half = self._device.startswith("cuda")
                try:
                    self._model.fuse()
                except Exception:
                    pass
            finally:
                self._loading = False
            return self._model

    def warmup(self) -> None:
        last_error: Exception | None = None
        # Each failure excludes one (profile, runtime) pair, so this always ends.
        for _ in range(len(DETECTOR_PROFILES) * len(RUNTIME_BACKEND_VALUES) + 1):
            try:
                with self._warmup_lock:
                    with self._lock:
                        if self._warmed_up:
                            return

                    model = self._load_model()
                    self._benchmark_predict(model)
                    with self._lock:
                        self._warmed_up = True
                return
            except Exception as exc:
                last_error = exc
                if not self._fallback_after_runtime_failure(exc):
                    raise

        if last_error is not None:
            raise last_error

    def track_people(
        self, frame: np.ndarray, confidence: float, *, captured_at: float | None = None
    ) -> list[TrackResult]:
        """Keep detector, track association and reporting confidence separate.

        The detector supplies boxes down to 0.08. The tracker initiates at 0.28,
        confirms on a second high-band observation (0.25, or 0.28 for sparse
        motion confirmation), and can continue an active ID with weaker IoU matches.
        The requested confidence filters observations reaching both TANAW resolvers.
        Weak matches below it can preserve the internal ID until recovery. Open
        Space can show confirmed tracks at the requested threshold. Doorway can
        show unconfirmed boxes and requires the separate counting confidence for
        display. Only confirmed IDs with counting confidence and eligible geometry
        supply count observations in either mode.
        """
        frame_at = monotonic() if captured_at is None else captured_at
        model = self._load_model()
        try:
            boxes, observed_xyxy = self._track_with_config(model, frame, frame_at)
        except Exception as exc:
            if not self._fallback_tracker_after_failure(exc):
                raise
            self._replace_trackers(model)
            boxes, observed_xyxy = self._track_with_config(model, frame, frame_at)

        return person_track_results(
            boxes,
            minimum_confidence=max(confidence, TRACKER_LOW_CONFIDENCE),
            observed_xyxy=observed_xyxy,
        )

    def _track_with_config(
        self, model: Any, frame: np.ndarray, captured_at: float
    ) -> tuple[Any, np.ndarray | None]:
        started_at = monotonic()
        boxes, observed_xyxy = None, None
        # Each camera owns an independent YOLO/tracker instance so that BoT-SORT
        # state can never leak across streams. GPU execution is serialized here
        # because the runtime and driver stack are shared process-wide.
        with _GLOBAL_INFERENCE_LOCK, self._own_track_ids():
            locked_at = monotonic()
            # Predict in tracking mode with the TANAW startup callback. Calling
            # YOLO.track would register Ultralytics' built-in tracker callbacks.
            results = model.predict(
                frame,
                mode="track",
                tracker=self.tracker_config_path,
                classes=list(PERSON_CLASS_IDS),
                conf=TRACKER_LOW_CONFIDENCE,
                device=self._device,
                half=self._use_half,
                imgsz=self.image_size,
                iou=self.nms_iou,
                max_det=self.max_detections,
                agnostic_nms=False,
                verbose=False,
            )
            if results:
                result = results[0]
                tracker = model.predictor.trackers[0]
                boxes = result.boxes
                detections = boxes.cpu().numpy()
                rows = tracker.update(
                    detections,
                    result.orig_img,
                    getattr(result, "feats", None),
                    captured_at=captured_at,
                )
                if len(rows):
                    import torch

                    indices = rows[:, -1].astype(np.intp)
                    if tracker.last_update_was_sparse:
                        observed_xyxy = detections.xyxy[indices]
                    tracked = result[indices]
                    tracked.update(boxes=torch.as_tensor(rows[:, :-1]))
                    boxes = tracked.boxes
        completed_at = monotonic()
        self._record_inference_time(started_at, completed_at, locked_at)
        return boxes, observed_xyxy

    def _benchmark_predict(self, model: Any) -> None:
        blank_frame = np.zeros((self.image_size, self.image_size, 3), dtype=np.uint8)
        # Warmup runs on a blank frame; it is not a sample of live inference timing.
        for _ in range(3):
            with _GLOBAL_INFERENCE_LOCK:
                model.predict(
                    blank_frame,
                    classes=list(PERSON_CLASS_IDS),
                    conf=0.25,
                    device=self._device,
                    half=self._use_half,
                    imgsz=self.image_size,
                    iou=self.nms_iou,
                    max_det=self.max_detections,
                    agnostic_nms=False,
                    verbose=False,
                )

    @contextmanager
    def _own_track_ids(self) -> Iterator[None]:
        """Run tracker code with this camera's track ID counter; hold the inference lock."""
        shared = _shared_track_id_counter()
        _set_shared_track_id_counter(self._track_id_counter)
        try:
            yield
        finally:
            counter = _shared_track_id_counter()
            if counter is not None:
                self._track_id_counter = counter
            _set_shared_track_id_counter(shared)

    def _replace_trackers(self, model: Any) -> None:
        """Rebuild the persistent trackers from the current tracker config.

        Ultralytics keeps trackers on the predictor once created, so changing the config path
        alone would leave the failed tracker in place.
        """
        from app.detection.cadence_tracker import create_cadence_tracker

        with _GLOBAL_INFERENCE_LOCK, self._own_track_ids():
            predictor = model.predictor
            if predictor is not None:
                predictor.trackers = [create_cadence_tracker(self.tracker_config_path)]

    def _fallback_after_runtime_failure(self, exc: Exception) -> bool:
        """Move to the next usable detector after a load or warmup failure.

        The same profile is tried on its other runtimes first (an OpenVINO compile error can
        still run the bundled PyTorch weights on the CPU), then lighter profiles. A pair that
        failed is never tried again in this start. Returns False when nothing is left.
        """
        with self._lock:
            failed_profile, failed_runtime = self.effective_profile, self.selected_runtime
            self._failed_candidates.add((failed_profile, failed_runtime))
            selection = resolve_detector_selection(
                processing_profile=failed_profile,
                runtime_backend=self.requested_runtime,
                tracker_profile=self.requested_tracker,
                exclude=frozenset(self._failed_candidates),
            )
            if selection.model_path is None:
                # Nothing left to try; never keep the instance that just failed for a later start.
                self._clear_loaded_model_locked()
                return False
            fallback_reason = (
                f"{failed_profile} on {failed_runtime} failed during model startup: {exc}. "
                f"Fell back to {selection.effective_profile} on {selection.runtime_backend}."
            )
            chain = (
                self.fallback_chain
                if selection.effective_profile in self.fallback_chain
                else (*self.fallback_chain, selection.effective_profile)
            )
            self._apply_selection_locked(
                replace(
                    selection,
                    requested_profile=self.requested_profile,
                    normalized_profile=self.normalized_profile,
                    fallback_reason=fallback_reason,
                    fallback_chain=chain,
                )
            )
            self._clear_loaded_model_locked()
            return True

    def _fallback_tracker_after_failure(self, exc: Exception) -> bool:
        with self._lock:
            if self.effective_tracker != "botsort":
                return False
            self.effective_tracker = "bytetrack"
            self.tracker_config_path = str(
                _tracker_config_path(self.effective_profile, "bytetrack")
            )
            self.fallback_reason = (
                f"BoT-SORT failed during tracking: {exc}. Fell back to ByteTrack."
            )
            return True

    def _selection_changed(self, selection: DetectorSelection) -> bool:
        return (
            selection.effective_profile != self.effective_profile
            or selection.runtime_backend != self.selected_runtime
            or selection.effective_tracker != self.effective_tracker
            or selection.model_name != self.model_name
            or selection.image_size != self.image_size
            or selection.nms_iou != self.nms_iou
            or selection.max_detections != self.max_detections
        )

    def _apply_selection_locked(self, selection: DetectorSelection) -> None:
        self.processing_profile = selection.requested_profile
        self.requested_profile = selection.requested_profile
        self.normalized_profile = selection.normalized_profile
        self.effective_profile = selection.effective_profile
        self.model_name = selection.model_name
        self.selected_runtime = selection.runtime_backend
        self.requested_runtime = selection.requested_runtime
        self.requested_tracker = selection.requested_tracker
        self.effective_tracker = selection.effective_tracker
        self.tracker_config_path = selection.tracker_config_path
        self.image_size = selection.image_size
        self.nms_iou = selection.nms_iou
        self.max_detections = selection.max_detections
        self.target_processing_fps = selection.target_processing_fps
        self.selection_reason = selection.selection_reason
        self.fallback_reason = selection.fallback_reason
        self.fallback_chain = selection.fallback_chain

    def _clear_loaded_model_locked(self) -> None:
        self._model = None
        self._warmed_up = False
        self._resolved_model_path = None
        self._device = "cpu"
        self._use_half = False

    def _profile_status_fields(self, availability: dict[str, Any]) -> dict[str, Any]:
        return {
            "processing_profile": self.effective_profile,
            "requested_processing_profile": self.requested_profile,
            "normalized_processing_profile": self.normalized_profile,
            "effective_processing_profile": self.effective_profile,
            "model_profile": self.effective_profile,
            "model_name": self.model_name,
            "selected_model": self.model_name,
            "selected_runtime": self.selected_runtime,
            "runtime_backend": self.selected_runtime,
            "runtime_device": self._device,
            "requested_runtime": self.requested_runtime,
            "selection_reason": self.selection_reason,
            "fallback_reason": self.fallback_reason,
            "fallback_chain": list(self.fallback_chain),
            "detector_image_size": self.image_size,
            "detector_nms_iou": self.nms_iou,
            "detector_max_detections": self.max_detections,
            "detector_person_class_ids": list(PERSON_CLASS_IDS),
            "target_processing_fps": self.target_processing_fps,
            "requested_tracker": self.requested_tracker,
            "effective_tracker": self.effective_tracker,
            "tracker_profile": self.effective_tracker,
            "tracker_config_path": self.tracker_config_path,
            "detector_model_availability": availability,
        }

    def _record_inference_time(
        self, started_at: float, completed_at: float, locked_at: float | None = None
    ) -> None:
        with self._telemetry_lock:
            self._inference_times_ms.append((completed_at - started_at) * 1000.0)
            if locked_at is not None:
                self._lock_wait_ms.append((locked_at - started_at) * 1000.0)
                self._locked_inference_ms.append((completed_at - locked_at) * 1000.0)
            if self._last_inference_at is not None:
                self._inference_intervals.append(completed_at - self._last_inference_at)
            self._last_inference_at = completed_at

    def _telemetry(self) -> dict[str, float | None]:
        with self._telemetry_lock:
            inference_times = sorted(self._inference_times_ms)
            lock_waits = sorted(self._lock_wait_ms)
            locked = sorted(self._locked_inference_ms)
            average_interval = (
                sum(self._inference_intervals) / len(self._inference_intervals)
                if self._inference_intervals
                else None
            )
        return {
            # Wait for the shared detector plus inference, as before.
            "detector_p50_ms": _percentile(inference_times, 0.50),
            "detector_p95_ms": _percentile(inference_times, 0.95),
            "detector_lock_wait_p50_ms": _percentile(lock_waits, 0.50),
            "detector_lock_wait_p95_ms": _percentile(lock_waits, 0.95),
            "detector_inference_p50_ms": _percentile(locked, 0.50),
            "detector_inference_p95_ms": _percentile(locked, 0.95),
            "analytics_fps": 1.0 / average_interval
            if average_interval and average_interval > 0
            else None,
        }


def _shared_track_id_counter() -> int | None:
    base_track = _base_track_class()
    return int(base_track._count) if base_track is not None else None


def _set_shared_track_id_counter(value: int | None) -> None:
    base_track = _base_track_class()
    if base_track is not None and value is not None:
        base_track._count = value


def _base_track_class() -> Any | None:
    try:
        from ultralytics.trackers.basetrack import BaseTrack
    except Exception:
        return None
    return BaseTrack


def resolve_detector_selection(
    *,
    processing_profile: str,
    runtime_backend: str = "auto",
    tracker_profile: str = "auto",
    capabilities: dict[str, Any] | None = None,
    models_root: Path | None = None,
    exclude: frozenset[tuple[str, str]] = frozenset(),
) -> DetectorSelection:
    return select_detector(
        processing_profile=processing_profile,
        runtime_backend=runtime_backend,
        tracker_profile=tracker_profile,
        capabilities=capabilities or get_runtime_capabilities(),
        models_root=models_root or _models_root(),
        tracker_config_path=_tracker_config_path,
        exclude=exclude,
    )


def get_detector_model_availability(models_root: Path | None = None) -> dict[str, Any]:
    return detector_model_availability(models_root or _models_root())


# Status polls (several per second per camera) read the bundled models' availability.
_STATUS_AVAILABILITY = TimedValue(get_detector_model_availability)


def _resolve_model_path_for(
    configured_model_path: str, profile_name: str, runtime: str
) -> Path | None:
    return resolve_model_path(configured_model_path, profile_name, runtime, _models_root())


def _tracker_config_path(profile_name: str, tracker: str) -> Path:
    detection_dir = Path(__file__).resolve().parent
    if tracker == "botsort":
        return detection_dir / "tracker_configs" / "botsort.yaml"
    return detection_dir / "tracker_configs" / "bytetrack.yaml"


def _models_root() -> Path:
    return model_directory()


def _percentile(values: list[float], quantile: float) -> float | None:
    if not values:
        return None
    index = min(len(values) - 1, max(0, int(round((len(values) - 1) * quantile))))
    return float(values[index])
