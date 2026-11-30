"""Run TANAW tracker association on a frame of cached person boxes."""

import numpy as np
import torch
from ultralytics.engine.results import Boxes

from app.detection.cadence_tracker import create_cadence_tracker
from app.detection.yolo_detector import (
    _GLOBAL_INFERENCE_LOCK,
    TRACKER_LOW_CONFIDENCE,
    TrackResult,
    YoloPersonTracker,
    person_track_results,
)
from app.evaluation.raw_detection_cache import RawDetectionFrame


class DetectionAssociation:
    def __init__(self, profile: str, *, processing_profile: str = "balanced") -> None:
        self.detector = YoloPersonTracker()
        self.detector.configure(processing_profile, "cpu", profile)
        with _GLOBAL_INFERENCE_LOCK, self.detector._own_track_ids():
            self._tracker = create_cadence_tracker(self.detector.tracker_config_path)

    def update(
        self, frame: RawDetectionFrame, tracking_confidence: float
    ) -> tuple[list[TrackResult], set[int]]:
        # Filter first at the live detector floor. Return indices into the original boxes
        # for metrics, so a Kalman-adjusted output need not be matched back by IoU.
        indices = [
            index for index, box in enumerate(frame.boxes) if box[4] >= TRACKER_LOW_CONFIDENCE
        ]
        rows = np.asarray([frame.boxes[i] for i in indices], dtype=np.float32).reshape(-1, 6)
        shape = (frame.frame_height, frame.frame_width)
        detections = Boxes(rows, shape)
        with _GLOBAL_INFERENCE_LOCK, self.detector._own_track_ids():
            tracks = self._tracker.update(detections, captured_at=frame.timestamp)
        cutoff = max(tracking_confidence, TRACKER_LOW_CONFIDENCE)
        if not len(tracks):
            # This is Ultralytics callback behavior, including unconfirmed negative IDs.
            boxes = Boxes(torch.from_numpy(rows), shape)
            return person_track_results(boxes, minimum_confidence=cutoff), set()
        boxes = Boxes(torch.as_tensor(tracks[:, :-1]), shape)
        detection_indices = tracks[:, -1].astype(np.intp)
        observed_xyxy = (
            np.asarray(detections.xyxy)[detection_indices]
            if self._tracker.last_update_was_sparse
            else None
        )
        return person_track_results(
            boxes, minimum_confidence=cutoff, observed_xyxy=observed_xyxy
        ), {
            indices[index]
            for index, score in zip(detection_indices, tracks[:, -3], strict=True)
            if float(score) >= cutoff
        }
