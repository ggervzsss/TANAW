"""A detector that fails to start falls back to another runtime before a lighter profile."""

import tempfile
from collections.abc import Callable, Iterator
from contextlib import contextmanager
from pathlib import Path
from typing import Any
from unittest.mock import patch

import pytest
from test_yolo_detector import _capabilities

from app.detection.yolo_detector import YoloPersonTracker


@contextmanager
def _detector(
    files: list[str],
    *,
    fails: Callable[[str, str], bool],
    cuda: bool = False,
    openvino: bool = True,
) -> Iterator[tuple[YoloPersonTracker, list[tuple[str, str]]]]:
    """A tracker over placeholder assets whose loads fail where ``fails(profile, runtime)``."""
    attempts: list[tuple[str, str]] = []
    with tempfile.TemporaryDirectory() as directory:
        root = Path(directory)
        for name in files:
            path = root / name
            if name.endswith("_openvino_model"):
                path.mkdir()
            else:
                path.write_bytes(b"placeholder")

        def load(tracker: YoloPersonTracker) -> object:
            attempt = (tracker.effective_profile, tracker.selected_runtime)
            attempts.append(attempt)
            if fails(*attempt):
                raise RuntimeError(f"{attempt[1]} could not compile the model")
            return object()

        with (
            patch("app.detection.yolo_detector._models_root", return_value=root),
            patch(
                "app.detection.yolo_detector.get_runtime_capabilities",
                return_value=_capabilities(cuda=cuda, openvino=openvino),
            ),
            patch.object(YoloPersonTracker, "_load_model", load),
            patch.object(YoloPersonTracker, "_benchmark_predict", lambda self, model: None),
        ):
            yield YoloPersonTracker(), attempts


def test_emergency_openvino_failure_runs_the_same_model_on_cpu() -> None:
    with _detector(
        ["yolo11n.pt", "yolo11n_480_openvino_model"],
        fails=lambda profile, runtime: runtime == "openvino",
    ) as (tracker, attempts):
        tracker.configure("emergency")
        tracker.warmup()

        assert attempts == [("emergency", "openvino"), ("emergency", "cpu")]
        status = tracker.status()
        assert status["effective_processing_profile"] == "emergency"
        assert status["selected_runtime"] == "cpu"
        assert status["requested_processing_profile"] == "emergency"
        assert "openvino" in (status["fallback_reason"] or "")


def test_balanced_cuda_failure_tries_other_balanced_runtimes_before_demoting() -> None:
    with _detector(
        ["yolo11s.pt", "yolo11s_640_openvino_model", "yolo11n.pt"],
        fails=lambda profile, runtime: runtime == "cuda",
        cuda=True,
    ) as (tracker, attempts):
        tracker.configure("balanced")
        tracker.warmup()

        assert attempts == [("balanced", "cuda"), ("balanced", "openvino")]
        assert tracker.effective_profile == "balanced"
        assert tracker.selected_runtime == "openvino"


def test_profile_is_demoted_only_after_its_runtimes_fail() -> None:
    with _detector(
        ["yolo11s.pt", "yolo11s_640_openvino_model", "yolo11n.pt", "yolo11n_640_openvino_model"],
        fails=lambda profile, runtime: profile == "balanced",
    ) as (tracker, attempts):
        tracker.configure("balanced")
        tracker.warmup()

        assert attempts == [
            ("balanced", "openvino"),
            ("balanced", "cpu"),
            ("compatibility", "openvino"),
        ]
        assert tracker.effective_profile == "compatibility"
        assert tracker.status()["requested_processing_profile"] == "balanced"


def test_exhausted_candidates_raise_the_last_error_without_retrying_any_pair() -> None:
    with _detector(
        ["yolo11n.pt", "yolo11n_480_openvino_model"],
        fails=lambda profile, runtime: True,
    ) as (tracker, attempts):
        tracker.configure("emergency")
        with pytest.raises(RuntimeError, match="could not compile"):
            tracker.warmup()

        assert attempts == [("emergency", "openvino"), ("emergency", "cpu")]
        assert len(set(attempts)) == len(attempts)
        # The instance that failed is not kept for the next start.
        assert tracker._model is None


def test_explicit_cpu_runtime_never_tries_openvino() -> None:
    with _detector(
        ["yolo11n.pt", "yolo11n_480_openvino_model"],
        fails=lambda profile, runtime: False,
    ) as (tracker, attempts):
        tracker.configure("emergency", runtime_backend="cpu")
        tracker.warmup()

        assert attempts == [("emergency", "cpu")]


def test_a_new_start_may_retry_a_runtime_that_failed_before() -> None:
    failures: dict[str, Any] = {"openvino": True}
    with _detector(
        ["yolo11n.pt", "yolo11n_480_openvino_model"],
        fails=lambda profile, runtime: bool(failures.get(runtime)),
    ) as (tracker, attempts):
        tracker.configure("emergency")
        tracker.warmup()
        failures["openvino"] = False

        tracker.configure("emergency")
        tracker._warmed_up = False
        tracker.warmup()

        assert attempts[-1] == ("emergency", "openvino")


def test_camera_settings_follow_a_detector_that_fell_back_during_warmup(tmp_path: Path) -> None:
    from support.cameras import pipeline_config

    from app.camera.camera_manager import CameraProcessingManager
    from app.camera.runtime_math import max_frame_width

    manager = CameraProcessingManager(str(tmp_path), camera_id=1)
    try:
        manager.bind_enterprise("enterprise-a", restore_session=False)
        tracker = manager._tracker
        config = pipeline_config(1).model_copy(
            update={"processing_profile": "balanced", "reid_mode": "auto"}
        )

        def configure(profile: str, runtime: str = "auto", tracker_profile: str = "auto") -> str:
            tracker.effective_profile = "balanced"
            tracker.target_processing_fps = 12.0
            return "balanced"

        warmed = {"done": False}

        def warmup() -> None:
            # Balanced could not start here; the detector fell back to Emergency.
            tracker.effective_profile = "emergency"
            tracker.target_processing_fps = 7.0
            warmed["done"] = True

        quality_warmups: list[bool] = []
        with (
            patch.object(tracker, "configure", configure),
            patch.object(tracker, "warmup", warmup),
            patch.object(manager, "_validate_config_stream", lambda config: (True, "ok")),
            patch.object(manager._reidentifier, "warmup", lambda: None),
            patch.object(
                manager._quality_reidentifier, "warmup", lambda: quality_warmups.append(True)
            ),
        ):
            # Cancelled right after warmup, before any processing thread starts.
            manager.start(config, should_continue=lambda: not warmed["done"])

        assert manager._effective_profile == "emergency"
        assert manager._effective_reid_mode == "fast"
        assert quality_warmups == []
        assert max_frame_width(config.max_frame_width, manager._effective_profile) == 640
        assert manager._counter.event_cooldown_frames == round(config.event_cooldown_seconds * 7)
    finally:
        manager.close()
