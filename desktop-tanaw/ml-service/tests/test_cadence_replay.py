import os
from contextlib import ExitStack
from dataclasses import asdict
from pathlib import Path
from types import SimpleNamespace
from unittest.mock import Mock

import cv2
import numpy as np
import pytest

from app.camera.camera_manager import CameraProcessingManager
from app.config.camera_config import CameraStartRequest
from app.detection.yolo_detector import YoloPersonTracker
from app.evaluation.live_replay import LiveReplay, ReplayClock, replay_camera_config
from app.evaluation.raw_detection_cache import RawDetectionFrame, load_raw_detection_cache
from scripts.build_detection_cache_raw import build_cache
from scripts.replay_cadence import sample_frames


def test_desktop_paired_replay_uses_the_start_request_counter(tmp_path: Path) -> None:
    stream_url = "rtsp://192.0.2.1/stream2"
    # The desktop sends identical anchors and sampled points for its default two-point paths.
    entry_points = [{"x": 0.42, "y": 0.12}, {"x": 0.42, "y": 0.88}]
    exit_points = [{"x": 0.58, "y": 0.12}, {"x": 0.58, "y": 0.88}]
    desktop = CameraStartRequest.model_validate(
        {
            "stream_url": stream_url,
            "reid_mode": "off",
            "entry_line": {
                "start": entry_points[0],
                "end": entry_points[1],
                "points": entry_points,
                "sampled_points": entry_points,
                "curve": "smooth",
            },
            "exit_line": {
                "start": exit_points[0],
                "end": exit_points[1],
                "points": exit_points,
                "sampled_points": exit_points,
                "curve": "smooth",
            },
            "paired_line_max_gap_seconds": 18,
            "event_cooldown_seconds": 3.6,
            "reverse_direction": False,
        }
    )
    settings = {"stream_url": stream_url, "reid_mode": "off"}
    config = replay_camera_config(settings, desktop_paired_lines=True)
    assert config == desktop
    assert replay_camera_config(settings).entry_line is None
    assert replay_camera_config(settings).exit_line is None

    with ExitStack() as stack:
        manager = CameraProcessingManager(str(tmp_path))
        stack.callback(manager.close)
        expected = manager._configured_counter(desktop, 5.0)
        expected.reset()
        LiveReplay(manager, config, ReplayClock(), processing_fps=5.0, stack=stack)
        actual = manager._counter
        expected.counts.started_at = actual.counts.started_at
        assert actual == expected
        assert actual.entry_line == ((0.42, 0.12), (0.42, 0.88))
        assert actual.exit_line == ((0.58, 0.12), (0.58, 0.88))
        assert (actual.paired_line_max_gap_frames, actual.event_cooldown_frames) == (90, 18)


def test_raw_cache_predict_keeps_empty_samples_and_records_detector_settings(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    video = tmp_path / "synthetic.video"
    video.write_bytes(b"synthetic source digest input")
    model_asset = tmp_path / "synthetic.pt"
    model_asset.write_bytes(b"synthetic model digest input")
    capture = Mock()
    capture.isOpened.return_value = True
    capture.get.side_effect = {cv2.CAP_PROP_FPS: 20.0, cv2.CAP_PROP_FRAME_COUNT: 5}.get
    capture.grab.side_effect = [True] * 5 + [False]
    capture.retrieve.return_value = (True, np.zeros((100, 400, 3), dtype=np.uint8))
    model = Mock()
    boxes = Mock()
    boxes.data.cpu.return_value = np.array([[1, 2, 31, 82, 0.25, 0]], dtype=np.float32)
    model.predict.side_effect = [
        [SimpleNamespace(boxes=None)],
        [SimpleNamespace(boxes=boxes)],
        [SimpleNamespace(boxes=None)],
    ]
    option = "OPENCV_FFMPEG_CAPTURE_OPTIONS"
    monkeypatch.setenv(option, "fflags;nobuffer")

    def open_capture(_: str) -> Mock:
        assert option not in os.environ
        return capture

    monkeypatch.setattr(cv2, "VideoCapture", open_capture)
    monkeypatch.setattr(YoloPersonTracker, "_load_model", lambda _: model)
    monkeypatch.setattr(YoloPersonTracker, "_resolve_model_path", lambda _: str(model_asset))
    output = tmp_path / "raw.jsonl"
    build_cache(video, output, profile="balanced", runtime="cpu", stride=2)
    assert os.environ[option] == "fflags;nobuffer"
    metadata, frames = load_raw_detection_cache(output)
    assert [frame.frame_index for frame in frames] == [0, 2, 4]
    assert [frame.timestamp for frame in frames] == [0, 0.1, 0.2]
    assert [len(frame.boxes) for frame in frames] == [0, 1, 0]
    assert {frame.frame_width for frame in frames} == {400}
    assert {frame.frame_height for frame in frames} == {100}
    assert len(metadata.model_sha256) == len(metadata.fingerprint()) == 64
    assert metadata.confidence_floor == 0.08
    assert metadata.person_class == 0
    assert all(
        call.kwargs["classes"] == [0] and call.kwargs["conf"] == 0.08
        for call in model.predict.call_args_list
    )
    assert all(model_call[0] == "predict" for model_call in model.method_calls)
    contents = output.read_text().splitlines(keepends=True)
    output.write_text("".join(contents[:2] + contents[3:]))
    with pytest.raises(ValueError, match="missing, extra or out-of-order"):
        load_raw_detection_cache(output)


def test_fixed_phase_and_seeded_irregular_sampling_preserve_source_time() -> None:
    frames = [RawDetectionFrame(i, i / 10, 200, 200, ()) for i in range(49)]
    first = sample_frames(frames, 1.0, 0)
    second = sample_frames(frames, 1.0, 0.5)
    assert [frame.frame_index for frame in first] == [0, 10, 20, 30, 40]
    assert [frame.frame_index for frame in second] == [5, 15, 25, 35, 45]
    irregular = sample_frames(frames, 1.0, 0, seed=1962487)
    assert irregular == sample_frames(frames, 1.0, 0, seed=1962487)
    assert irregular != first and irregular != second
    assert all(asdict(frame) == asdict(frames[frame.frame_index]) for frame in irregular)


def test_live_four_camera_sampling_uses_measured_intervals_in_both_phases() -> None:
    frames = [RawDetectionFrame(i, i / 100, 200, 200, ()) for i in range(1800)]
    first = sample_frames(frames, 1.0, 0, live_four_camera=True)
    second = sample_frames(frames, 1.0, 0.5, live_four_camera=True)
    assert [frame.frame_index for frame in first[:4]] == [0, 148, 333, 427]
    assert [frame.frame_index for frame in second] == [frame.frame_index + 50 for frame in first]
    assert first[10].timestamp - first[9].timestamp == pytest.approx(2.47)
    assert all(frame is frames[frame.frame_index] for frame in first + second)
