"""Open a local recording without the service's RTSP-specific decoder settings."""

import os
from collections.abc import Iterator
from pathlib import Path

import cv2
import numpy as np

from app.evaluation.detection_cache import CachedDetectionFrame


def open_recorded_capture(video: Path) -> cv2.VideoCapture:
    options = os.environ.pop("OPENCV_FFMPEG_CAPTURE_OPTIONS", None)
    try:
        return cv2.VideoCapture(str(video))
    finally:
        if options is not None:
            os.environ["OPENCV_FFMPEG_CAPTURE_OPTIONS"] = options


def video_frames(
    video: Path, frames: list[CachedDetectionFrame], *, interpolation: int = cv2.INTER_LINEAR
) -> Iterator[tuple[CachedDetectionFrame, np.ndarray]]:
    """Decode each cached frame's source image, resized to the cached frame geometry."""
    capture = open_recorded_capture(video)
    position = 0
    try:
        for cached in frames:
            target = cached.frame_index
            if position > target:
                raise ValueError("Replay frame indexes must increase strictly.")
            while position <= target:
                if not capture.grab():
                    raise RuntimeError(f"Could not decode frame {position} of {video}.")
                position += 1
            ok, image = capture.retrieve()
            if not ok or image is None:
                raise RuntimeError(f"Could not retrieve frame {target} of {video}.")
            yield (
                cached,
                cv2.resize(
                    image, (cached.frame_width, cached.frame_height), interpolation=interpolation
                ),
            )
    finally:
        capture.release()
