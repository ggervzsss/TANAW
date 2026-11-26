"""Detector timing separates waiting for the shared detector; a sustained low rate is flagged."""

import threading
import time
from pathlib import Path
from typing import Any

import numpy as np
from support.cameras import pipeline_config

from app.camera.camera_manager import (
    RATE_SAMPLE_MAX_GAP_SECONDS,
    CameraProcessingManager,
)
from app.camera.models import RuntimeState
from app.detection import yolo_detector
from app.detection.yolo_detector import YoloPersonTracker


class _InstantModel:
    predictor = None

    def track(self, *args: Any, **kwargs: Any) -> list[Any]:
        return []

    def predict(self, *args: Any, **kwargs: Any) -> list[Any]:
        return []


def test_lock_wait_and_inference_are_reported_separately() -> None:
    tracker = YoloPersonTracker()
    release = threading.Event()

    def hold_lock() -> None:
        with yolo_detector._GLOBAL_INFERENCE_LOCK:
            release.wait(5)

    holder = threading.Thread(target=hold_lock)
    holder.start()
    time.sleep(0.05)
    threading.Timer(0.2, release.set).start()
    tracker._track_with_config(_InstantModel(), np.zeros((8, 8, 3), np.uint8), 0.15)
    holder.join(5)

    status = tracker._telemetry()
    assert (status["detector_lock_wait_p50_ms"] or 0) >= 100
    assert (status["detector_inference_p50_ms"] or 1e9) < 50
    # The combined figure keeps its earlier meaning: wait plus inference.
    assert (status["detector_p50_ms"] or 0) >= 100


def test_warmup_runs_are_not_live_inference_samples() -> None:
    tracker = YoloPersonTracker()
    tracker._benchmark_predict(_InstantModel())
    assert tracker._telemetry()["detector_p50_ms"] is None


def _running_manager(tmp_path: Path) -> CameraProcessingManager:
    manager = CameraProcessingManager(str(tmp_path), camera_id=1)
    manager._config = pipeline_config(1)
    manager._state = RuntimeState(running=True, status="running", error=None)
    return manager


def _complete_frames(
    manager: CameraProcessingManager, start: float, seconds: float, fps: float
) -> float:
    """Record completed analyses at ``fps`` for ``seconds``; returns the last time."""
    now = start
    with manager._lock:
        while now <= start + seconds:
            manager._record_completed_frame_locked(now, 20.0)
            now += 1.0 / fps
    return now - 1.0 / fps


def test_a_sustained_low_rate_is_flagged_only_after_a_full_window(tmp_path: Path) -> None:
    manager = _running_manager(tmp_path)
    start = time.monotonic()
    last = _complete_frames(manager, start, 20, 0.4)
    with manager._lock:
        assert not manager._low_processing_rate_locked(last)  # not 30 s of history yet
    last = _complete_frames(manager, last + 2.5, 20, 0.4)
    with manager._lock:
        assert manager._low_processing_rate_locked(last)


def test_the_notice_is_withdrawn_when_no_new_frames_complete(tmp_path: Path) -> None:
    manager = _running_manager(tmp_path)
    last = _complete_frames(manager, time.monotonic(), 40, 0.4)
    with manager._lock:
        assert manager._low_processing_rate_locked(last)
        assert not manager._low_processing_rate_locked(last + RATE_SAMPLE_MAX_GAP_SECONDS + 1)


def test_the_notice_clears_only_at_the_recovery_rate(tmp_path: Path) -> None:
    manager = _running_manager(tmp_path)
    last = _complete_frames(manager, time.monotonic(), 40, 0.4)
    # Between the thresholds it holds; at the recovery rate it clears.
    last = _complete_frames(manager, last + 0.3, 35, 3.2)
    with manager._lock:
        assert manager._low_processing_rate_locked(last)
    last = _complete_frames(manager, last + 0.25, 35, 4.0)
    with manager._lock:
        assert not manager._low_processing_rate_locked(last)


def test_a_steady_rate_in_the_band_never_raises_the_notice(tmp_path: Path) -> None:
    manager = _running_manager(tmp_path)
    last = _complete_frames(manager, time.monotonic(), 60, 3.2)
    with manager._lock:
        assert not manager._low_processing_rate_locked(last)


def test_a_reconnect_starts_a_new_window(tmp_path: Path) -> None:
    manager = _running_manager(tmp_path)
    last = _complete_frames(manager, time.monotonic(), 40, 0.4)
    with manager._lock:
        assert manager._low_processing_rate_locked(last)
        manager._invalidate_stream_frames_locked()
        manager._record_completed_frame_locked(last + 1, 20.0)
        assert not manager._low_processing_rate_locked(last + 1)


def test_a_stopped_or_preview_only_camera_is_never_flagged(tmp_path: Path) -> None:
    manager = _running_manager(tmp_path)
    last = _complete_frames(manager, time.monotonic(), 40, 0.4)
    with manager._lock:
        manager._state = RuntimeState(running=False, status="stopped", error=None)
        assert not manager._low_processing_rate_locked(last)
        manager._state = RuntimeState(running=True, status="running", error=None)
        manager._config = pipeline_config(1).model_copy(update={"preview_only": True})
        assert not manager._low_processing_rate_locked(last)


def test_frame_age_percentiles_come_from_completed_frames(tmp_path: Path) -> None:
    manager = _running_manager(tmp_path)
    with manager._lock:
        for index, age in enumerate([10.0, 20.0, 30.0, 40.0, 1000.0]):
            manager._record_completed_frame_locked(float(index), age)
        p50, p95 = manager._frame_age_percentiles_locked()
    assert (p50, p95) == (30.0, 1000.0)
    assert manager._frames_analysed == 5


def test_a_gap_in_completed_frames_starts_a_new_window(tmp_path: Path) -> None:
    manager = _running_manager(tmp_path)
    last = _complete_frames(manager, time.monotonic(), 40, 0.4)
    with manager._lock:
        assert manager._low_processing_rate_locked(last)
        # Frames stop for longer than the sample gap, then one completes.
        resumed = last + RATE_SAMPLE_MAX_GAP_SECONDS + 5
        manager._record_completed_frame_locked(resumed, 20.0)
        assert not manager._low_processing_rate_locked(resumed)
