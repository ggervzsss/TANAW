"""Open a local recording without the service's RTSP-specific decoder settings."""

import os
from pathlib import Path

import cv2


def open_recorded_capture(video: Path) -> cv2.VideoCapture:
    options = os.environ.pop("OPENCV_FFMPEG_CAPTURE_OPTIONS", None)
    try:
        return cv2.VideoCapture(str(video))
    finally:
        if options is not None:
            os.environ["OPENCV_FFMPEG_CAPTURE_OPTIONS"] = options
