# Association stages adapted from Ultralytics 8.4.60 byte_tracker.py (AGPL-3.0).
"""TANAW's capture-time policy over ByteTrack and BoT-SORT."""

import logging
from dataclasses import dataclass
from typing import Any

import numpy as np
from ultralytics.trackers.basetrack import BaseTrack, TrackState
from ultralytics.trackers.bot_sort import BOTSORT
from ultralytics.trackers.byte_tracker import BYTETracker, STrack
from ultralytics.trackers.utils import matching
from ultralytics.utils import YAML, IterableSimpleNamespace

from app.tracking.analysed_interval import AnalysedIntervalEstimator

logger = logging.getLogger(__name__)

# Bridge one missed 0.5 fps observation, including capture-time quantization.
# In the cadence sweep, 4.15 s was the only tested budget that kept regular 1 fps
# proxy merges at or below A1 (95 vs 101; 6 s gave 102).
LOST_TRACK_SECONDS = 4.15
_SPARSE_INTERVAL_SECONDS = 0.45
_LONG_CONFIRMATION_INTERVAL_SECONDS = 1.5
_MAX_SPEED_HEIGHTS_PER_SECOND = 1.2
_MIN_TRAVEL_LIMIT_HEIGHTS = 0.85
_MAX_TRAVEL_LIMIT_HEIGHTS = 1.6
_TRAVEL_LIMIT_HEIGHTS_PER_SECOND = 0.8
_MIN_HEIGHT_RATIO = 0.75
_MOTION_COST_LIMIT = 0.92
_MOTION_MARGIN = 0.16


@dataclass(frozen=True, slots=True)
class _Observation:
    captured_at: float
    xywh: np.ndarray


class CadenceByteTracker(BYTETracker):
    def __init__(self, args: Any) -> None:
        super().__init__(args)
        self.cadence = AnalysedIntervalEstimator()
        self.last_update_was_sparse = False
        self._warned_invalid_capture_time = False
        self._observations: dict[int, _Observation] = {}

    def reset(self) -> None:
        super().reset()
        self.cadence.reset()
        self.last_update_was_sparse = False
        self._observations.clear()

    def _expire_tracks(self, tracks: list[STrack], captured_at: float) -> list[STrack]:
        alive = []
        for track in tracks:
            if captured_at - self._observations[track.track_id].captured_at > LOST_TRACK_SECONDS:
                track.mark_removed()
                self.removed_stracks.append(track)
            else:
                alive.append(track)
        return alive

    def _rescue_sparse_matches(
        self,
        tracks: list[STrack],
        detections: list[STrack],
        unmatched_tracks: list[int],
        unmatched_detections: list[int],
        captured_at: float,
        *,
        for_confirmation: bool = False,
    ) -> list[tuple[int, int]]:
        if not unmatched_tracks or not unmatched_detections:
            return []

        candidates = [tracks[i] for i in unmatched_tracks]
        boxes = [detections[i] for i in unmatched_detections]
        observations = [self._observations[track.track_id] for track in candidates]
        last = np.asarray([observation.xywh for observation in observations])
        current = np.asarray([box.xywh for box in boxes])
        dt = np.asarray([captured_at - observation.captured_at for observation in observations])
        heights = np.maximum(np.minimum(last[:, None, 3], current[None, :, 3]), 1)
        height_ratio = heights / np.maximum(np.maximum(last[:, None, 3], current[None, :, 3]), 1)
        travel = np.linalg.norm(last[:, None, :2] - current[None, :, :2], axis=2) / heights
        travel_limit = np.clip(
            _TRAVEL_LIMIT_HEIGHTS_PER_SECOND * dt[:, None],
            _MIN_TRAVEL_LIMIT_HEIGHTS,
            _MAX_TRAVEL_LIMIT_HEIGHTS,
        )
        speed = travel / dt[:, None]
        iou_cost = matching.iou_distance(candidates, boxes)
        costs = 0.25 * iou_cost + 0.75 * speed / _MAX_SPEED_HEIGHTS_PER_SECOND
        allowed = (
            (speed <= _MAX_SPEED_HEIGHTS_PER_SECOND)
            & (travel <= travel_limit)
            & (costs <= _MOTION_COST_LIMIT)
        )
        eligible_costs = np.where(allowed & (height_ratio >= _MIN_HEIGHT_RATIO), costs, np.inf)
        alternatives = eligible_costs
        if for_confirmation:
            # A tentative track has one observation. After a long interval, a
            # reachable rival with a changed box height still makes the match ambiguous.
            alternatives = np.where(
                allowed & (dt[:, None] > _LONG_CONFIRMATION_INTERVAL_SECONDS),
                costs,
                eligible_costs,
            )
        matches = []
        # A rescue must be the clear best choice in both directions. An unclear
        # match stays unmatched even when an assignment could fill both slots.
        for row, column in enumerate(np.argmin(eligible_costs, axis=1)):
            cost = eligible_costs[row, column]
            if not np.isfinite(cost):
                continue
            row_alternative = np.min(np.delete(alternatives[row], column), initial=np.inf)
            column_alternative = np.min(np.delete(alternatives[:, column], row), initial=np.inf)
            if min(row_alternative, column_alternative) - cost >= _MOTION_MARGIN:
                matches.append((unmatched_tracks[row], unmatched_detections[column]))
        return matches

    def _assign_high_scores(
        self,
        tracks: list[STrack],
        detections: list[STrack],
        captured_at: float | None,
        *,
        stock_limit: float,
        for_confirmation: bool = False,
    ) -> tuple[list[tuple[int, int]], list[int], list[int]]:
        costs = self.get_dists(tracks, detections)
        pairs, rows, columns = matching.linear_assignment(costs, thresh=stock_limit)
        matches = [(i, j) for i, j in pairs]
        unmatched_tracks, unmatched_detections = list(rows), list(columns)
        if captured_at is None or not self.last_update_was_sparse:
            return matches, unmatched_tracks, unmatched_detections
        if not unmatched_tracks or not unmatched_detections:
            return matches, unmatched_tracks, unmatched_detections
        # Preserve stock matches. Confirmation by motion requires a second box
        # that would also meet the initiation threshold on its own.
        eligible = unmatched_detections
        if for_confirmation:
            eligible = [i for i in eligible if detections[i].score >= self.args.new_track_thresh]
        rescued = self._rescue_sparse_matches(
            tracks,
            detections,
            unmatched_tracks,
            eligible,
            captured_at,
            for_confirmation=for_confirmation,
        )
        claimed_tracks = {i for i, _ in rescued}
        claimed_detections = {i for _, i in rescued}
        return (
            matches + rescued,
            [i for i in unmatched_tracks if i not in claimed_tracks],
            [i for i in unmatched_detections if i not in claimed_detections],
        )

    def _assign_established(
        self,
        pool: list[STrack],
        active_count: int,
        detections: list[STrack],
        captured_at: float | None,
    ) -> tuple[list[tuple[int, int]], list[int], list[int]]:
        limit = self.args.match_thresh
        if (
            not detections
            or captured_at is None
            or not self.last_update_was_sparse
            or not 0 < active_count < len(pool)
        ):
            return self._assign_high_scores(pool, detections, captured_at, stock_limit=limit)

        # At sparse cadence a viable continuation of a recently observed track
        # claims its box before an older lost track can reacquire that same box.
        active, unmatched_active, remaining = self._assign_high_scores(
            pool[:active_count], detections, captured_at, stock_limit=limit
        )
        recovered, unmatched_lost, unused = self._assign_high_scores(
            pool[active_count:], [detections[i] for i in remaining], captured_at, stock_limit=limit
        )
        return (
            active + [(i + active_count, remaining[j]) for i, j in recovered],
            unmatched_active + [i + active_count for i in unmatched_lost],
            [remaining[i] for i in unused],
        )

    def update(
        self,
        results: Any,
        img: np.ndarray | None = None,
        feats: np.ndarray | None = None,
        *,
        captured_at: float | None = None,
    ) -> np.ndarray:
        if captured_at is None:
            raise ValueError("A monotonic capture timestamp is required.")
        association_at: float | None = captured_at
        if not self.cadence.observe(captured_at):
            last_capture = self.cadence.last_capture_at
            if last_capture is None:
                raise ValueError("The initial capture timestamp must be finite.")
            if not self._warned_invalid_capture_time:
                logger.warning("Invalid capture timestamp. Processing frame without cadence.")
                self._warned_invalid_capture_time = True
            # Use the last known time for any observed boxes and skip time-based decisions.
            captured_at = last_capture
            association_at = None
        elapsed = self.cadence.latest_seconds
        self.last_update_was_sparse = (
            association_at is not None
            and elapsed is not None
            and elapsed > _SPARSE_INTERVAL_SECONDS
        )
        self.frame_id += 1

        # Expire before creating the pool, including tracks still marked active after a gap.
        if association_at is not None:
            self.tracked_stracks = self._expire_tracks(self.tracked_stracks, association_at)
            self.lost_stracks = self._expire_tracks(self.lost_stracks, association_at)
        activated: list[STrack] = []
        refound: list[STrack] = []
        lost: list[STrack] = []

        # Split detections into the two pinned confidence bands.
        scores = results.conf
        high = scores >= self.args.track_high_thresh
        low = (scores > self.args.track_low_thresh) & ~high
        results_high = results[high]
        features = feats if feats is not None and len(feats) else None
        detections = self.init_track(results_high, features[high] if features is not None else img)
        for detection, original_index in zip(detections, np.flatnonzero(high), strict=True):
            detection.idx = int(original_index)
        unconfirmed = [track for track in self.tracked_stracks if not track.is_activated]
        active = [track for track in self.tracked_stracks if track.is_activated]

        # First stage: use each tracker's own Kalman filter, GMC and high-score costs.
        pool = self.joint_stracks(active, self.lost_stracks)
        self.multi_predict(pool)
        gmc = getattr(self, "gmc", None)
        if gmc is not None and img is not None:
            try:
                warp = gmc.apply(img, results_high.xyxy)
            except Exception:
                warp = np.eye(2, 3)
            STrack.multi_gmc(pool, warp)
            STrack.multi_gmc(unconfirmed, warp)
        matches, unmatched_tracks, unmatched_detections = self._assign_established(
            pool, len(active), detections, association_at
        )
        for track_index, detection_index in matches:
            track, detection = pool[track_index], detections[detection_index]
            if track.state == TrackState.Tracked:
                track.update(detection, self.frame_id)
                activated.append(track)
            else:
                track.re_activate(detection, self.frame_id, new_id=False)
                refound.append(track)

        # Weak boxes can match only unassigned active tracks. Score fusion would
        # make the 0.5 IoU cost limit unreachable for every box in this band.
        weak = self.init_track(results[low], features[low] if features is not None else img)
        # Each score band has its own offsets. The predictor needs original box indexes.
        for detection, original_index in zip(weak, np.flatnonzero(low), strict=True):
            detection.idx = int(original_index)
        remaining_active = [
            pool[i] for i in unmatched_tracks if pool[i].state == TrackState.Tracked
        ]
        costs = matching.iou_distance(remaining_active, weak)
        matches, unmatched_active, _ = matching.linear_assignment(costs, thresh=0.5)
        for track_index, detection_index in matches:
            track = remaining_active[track_index]
            track.update(weak[detection_index], self.frame_id)
            activated.append(track)
        for index in unmatched_active:
            track = remaining_active[index]
            track.mark_lost()
            lost.append(track)

        # Confirmation sees only high-score detections left over from the first stage.
        detections = [detections[i] for i in unmatched_detections]
        matches, unmatched_unconfirmed, unmatched_detections = self._assign_high_scores(
            unconfirmed, detections, association_at, stock_limit=0.7, for_confirmation=True
        )
        for track_index, detection_index in matches:
            track = unconfirmed[track_index]
            track.update(detections[detection_index], self.frame_id)
            activated.append(track)
        for index in unmatched_unconfirmed:
            track = unconfirmed[index]
            track.mark_removed()
            self.removed_stracks.append(track)

        # Unclaimed high-score boxes start tentative tracks.
        for index in unmatched_detections:
            track = detections[index]
            if track.score >= self.args.new_track_thresh:
                track.activate(self.kalman_filter, self.frame_id)
                # The pinned tracker activates its first frame immediately. Require
                # a second observation even after a reset, replacement or reconnect.
                track.is_activated = False
                activated.append(track)

        # Retain detector geometry before the Kalman update changed the box.
        geometry = results.xywh
        for track in (*activated, *refound):
            self._observations[track.track_id] = _Observation(captured_at, geometry[int(track.idx)])
        tracked = [track for track in self.tracked_stracks if track.state == TrackState.Tracked]
        self.tracked_stracks = self.joint_stracks(self.joint_stracks(tracked, activated), refound)
        self.lost_stracks = self.sub_stracks(self.lost_stracks, self.tracked_stracks) + lost
        self.tracked_stracks, self.lost_stracks = self.remove_duplicate_stracks(
            self.tracked_stracks, self.lost_stracks
        )
        if len(self.removed_stracks) > 1000:
            self.removed_stracks = self.removed_stracks[-1000:]
        self._observations = {
            track.track_id: self._observations[track.track_id]
            for track in (*self.tracked_stracks, *self.lost_stracks)
        }
        return np.asarray(
            [track.result for track in self.tracked_stracks if track.is_activated],
            dtype=np.float32,
        )


class CadenceBotSort(CadenceByteTracker, BOTSORT):
    """Use the same stages with BoT-SORT's track state, prediction and costs."""


def create_cadence_tracker(config_path: str) -> CadenceByteTracker:
    """Create either configured tracker inside the caller's camera ID context."""
    args = IterableSimpleNamespace(**YAML.load(config_path))
    tracker_class = {"bytetrack": CadenceByteTracker, "botsort": CadenceBotSort}[args.tracker_type]
    counter = BaseTrack._count
    try:
        return tracker_class(args)
    finally:
        BaseTrack._count = counter


def on_predict_start(predictor: Any) -> None:
    """Install one tracker for the single in-memory camera frame YOLO predicts."""
    if predictor.args.mode == "track" and not hasattr(predictor, "trackers"):
        predictor.trackers = [create_cadence_tracker(predictor.args.tracker)]
