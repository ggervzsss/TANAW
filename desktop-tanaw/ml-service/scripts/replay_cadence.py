"""Replay pre-association detections through TANAW tracking and live Entry/Exit counting."""

import argparse
import json
import random
from bisect import bisect_left
from collections import defaultdict
from collections.abc import Iterator
from contextlib import ExitStack
from itertools import cycle
from pathlib import Path
from tempfile import TemporaryDirectory
from typing import Any

import cv2
import numpy as np
import ultralytics

from app.camera.camera_manager import CameraProcessingManager
from app.camera.runtime_math import processing_fps
from app.detection.yolo_detector import TRACKER_LOW_CONFIDENCE, TrackResult
from app.evaluation.detection_association import DetectionAssociation
from app.evaluation.detection_cache import CachedDetectionFrame, load_detection_cache, sha256_file
from app.evaluation.live_replay import (
    LiveReplay,
    ReplayClock,
    interval_summary,
    memory_databases,
    replay_camera_config,
)
from app.evaluation.local_video import video_frames
from app.evaluation.raw_detection_cache import (
    RawDetectionFrame,
    RawDetectionMetadata,
    load_raw_detection_cache,
)
from app.evaluation.replay_queue import ReIdQueueMode, queue_schedule

RATES = (5.0, 3.0, 1.0, 0.5)
PHASES = (0.0, 0.5)
IRREGULAR_FACTORS = (0.72, 0.88, 1.0, 1.1, 1.3)
# Ordered intervals from camera 2 of the matched post-C four-camera benchmark.
# Insert the earlier post-C four-camera max (2466) and p95 (1786) within both clip durations.
# fmt: off
LIVE_FOUR_CAMERA_INTERVALS_MS = (
    1480, 1849, 940, 838, 975, 1168, 1161, 1063, 832, 2466, 1285, 1145, 950, 878, 1245,
    1104, 748, 766, 691, 759, 720, 756, 664, 1786, 1005, 888, 829, 856, 1303, 854, 892,
    958, 1394, 1350, 1462, 2007, 1300, 1226, 1172, 952, 953, 1015, 787, 879, 866, 751,
    849, 762, 754, 756, 916, 1075, 1249, 1762, 1142, 1274, 1631, 1483,
)
# fmt: on


def sample_frames(
    frames: list[RawDetectionFrame],
    rate: float,
    phase: float,
    seed: int | None = None,
    *,
    live_four_camera: bool = False,
) -> list[RawDetectionFrame]:
    """Select the first available source sample at or after each scheduled instant."""
    if rate <= 0 or not 0 <= phase < 1:
        raise ValueError("Rate must be positive and phase must be in [0, 1).")
    times = [frame.timestamp for frame in frames]
    target_at = phase / rate
    prior_index = -1
    selected = []
    rng = random.Random(seed)
    live_intervals = cycle(LIVE_FOUR_CAMERA_INTERVALS_MS) if live_four_camera else None
    while target_at <= times[-1]:
        index = bisect_left(times, target_at - 1e-9)
        if index > prior_index:
            selected.append(frames[index])
            prior_index = index
        if live_intervals is not None:
            target_at += next(live_intervals) / 1000
        else:
            factor = rng.choice(IRREGULAR_FACTORS) if seed is not None else 1.0
            target_at += factor / rate
    return selected


def frame_inputs(
    frames: list[RawDetectionFrame], video: Path | None
) -> Iterator[tuple[RawDetectionFrame, np.ndarray]]:
    if video is None:
        # Geometry canvas only, with no pixels from the clip.
        canvases: dict[tuple[int, int], np.ndarray] = {}
        for frame in frames:
            geometry = frame.frame_height, frame.frame_width
            if geometry not in canvases:
                canvases[geometry] = np.zeros((*geometry, 3), dtype=np.uint8)
            yield frame, canvases[geometry]
        return
    targets = [
        CachedDetectionFrame(f.frame_index, f.timestamp, f.frame_width, f.frame_height, 0.0, ())
        for f in frames
    ]
    for frame, (_, image) in zip(
        frames, video_frames(video, targets, interpolation=cv2.INTER_AREA), strict=True
    ):
        yield frame, image


def _iou(a: TrackResult, b: TrackResult) -> float:
    x1, y1, x2, y2 = a.bbox
    bx1, by1, bx2, by2 = b.bbox
    area = max(0, min(x2, bx2) - max(x1, bx1)) * max(0, min(y2, by2) - max(y1, by1))
    union = (x2 - x1) * (y2 - y1) + (bx2 - bx1) * (by2 - by1) - area
    return area / union if union else 0.0


class ProxyDisagreement:
    """Greedy one-to-one IoU comparison against historical post-association IDs."""

    def __init__(self, baseline: dict[int, CachedDetectionFrame], confidence: float) -> None:
        self.baseline = baseline
        self.confidence = confidence
        self.legacy_to_replay: dict[int, set[int]] = defaultdict(set)
        self.replay_to_legacy: dict[int, set[int]] = defaultdict(set)
        self.compared_frames = 0
        self.matched_boxes = 0

    def add(self, frame: RawDetectionFrame, tracks: list[TrackResult]) -> None:
        baseline = self.baseline.get(frame.frame_index)
        if baseline is None:
            return
        if (baseline.frame_width, baseline.frame_height) != (frame.frame_width, frame.frame_height):
            raise ValueError("Legacy proxy and raw cache use different frame geometry.")
        self.compared_frames += 1
        candidates = sorted(
            (_iou(previous, current), previous.track_id, current.track_id)
            for previous in baseline.tracks
            if previous.track_id > 0 and previous.confidence >= self.confidence
            for current in tracks
            if current.track_id > 0 and current.confidence >= self.confidence
        )
        used_legacy: set[int] = set()
        used_replay: set[int] = set()
        for overlap, legacy_id, replay_id in reversed(candidates):
            if overlap < 0.5:
                break
            if legacy_id in used_legacy or replay_id in used_replay:
                continue
            used_legacy.add(legacy_id)
            used_replay.add(replay_id)
            self.matched_boxes += 1
            self.legacy_to_replay[legacy_id].add(replay_id)
            self.replay_to_legacy[replay_id].add(legacy_id)

    def summary(self) -> dict[str, int | None]:
        return {
            "same_source_index_frames": self.compared_frames,
            "matched_boxes": self.matched_boxes,
            "fragmentation": sum(len(ids) - 1 for ids in self.legacy_to_replay.values())
            if self.matched_boxes
            else None,
            "merges": sum(len(ids) - 1 for ids in self.replay_to_legacy.values())
            if self.matched_boxes
            else None,
        }


def run(
    frames: list[RawDetectionFrame],
    metadata: RawDetectionMetadata,
    *,
    tracker: str,
    queue_mode: ReIdQueueMode,
    reid_mode: str,
    video: Path | None,
    legacy_frames: dict[int, CachedDetectionFrame],
    request: dict[str, Any],
    desktop_paired_lines: bool = False,
) -> dict[str, Any]:
    association = DetectionAssociation(tracker, processing_profile=metadata.processing_profile)
    config = replay_camera_config(
        {
            **request,
            "camera_id": 1,
            "stream_url": "rtsp://192.0.2.1/stream2",
            "reid_mode": reid_mode,
            "roi": request.get("roi", {"left": 0, "top": 0, "width": 1, "height": 1}),
        },
        desktop_paired_lines=desktop_paired_lines,
    )
    if TRACKER_LOW_CONFIDENCE < metadata.confidence_floor:
        raise ValueError("Raw cache detector floor is above the requested replay floor.")
    target_fps = processing_fps(config.processing_fps, association.detector.target_processing_fps)
    with TemporaryDirectory() as directory, ExitStack() as stack:
        stack.enter_context(memory_databases(Path(directory)))
        clock = ReplayClock()
        stack.enter_context(clock.activate())
        manager = CameraProcessingManager(directory, camera_id=1)
        stack.callback(manager.close)
        manager.bind_enterprise("cadence-doorway", restore_session=False)
        doorway = LiveReplay(
            manager,
            config,
            clock,
            processing_fps=target_fps,
            queue_mode=queue_mode,
            stack=stack,
            scope="doorway",
        )
        confident_boxes = tracked_confident = 0
        proxy = ProxyDisagreement(legacy_frames, config.counting_confidence)
        crossings: list[dict[str, int | str | float]] = []
        for frame, image in frame_inputs(frames, video if reid_mode != "off" else None):
            tracks, associated = association.update(frame, config.tracking_confidence)
            confident = {
                i for i, box in enumerate(frame.boxes) if box[4] >= config.counting_confidence
            }
            confident_boxes += len(confident)
            tracked_confident += len(confident & associated)
            proxy.add(frame, tracks)
            doorway.push(frame.timestamp, image, tracks)
            crossings.extend({**event, "t_seconds": frame.timestamp} for event in doorway.events)
        doorway.finish()
        counts = manager._counter.counts
        return {
            "sampled_frame_indexes": [frame.frame_index for frame in frames],
            "sampled_t_seconds": [frame.timestamp for frame in frames],
            "analysed_interval_ms": interval_summary([frame.timestamp for frame in frames]),
            "tracker_profile": association.detector.effective_tracker,
            "tracker_config_sha256": sha256_file(Path(association.detector.tracker_config_path)),
            "tracker_ultralytics_version": ultralytics.__version__,
            "target_processing_fps_for_reid": target_fps,
            "tracking_confidence": config.tracking_confidence,
            "counting_confidence": config.counting_confidence,
            "reid_mode": reid_mode,
            "reid_queue": queue_schedule(queue_mode),
            "doorway": {
                "crossings": crossings,
                "entries": counts.entry,
                "exits": counts.exit,
                "occupancy": doorway.doorway_balance(),
                "session_counter_occupancy": counts.occupancy,
                "unique_visitors": doorway.unique(),
                "reid_outcomes": manager.reid_outcomes(),
                "resolver_fragmentation": doorway.resolver_fragmentation(),
            },
            "confident_boxes": confident_boxes,
            "confident_boxes_tracked": tracked_confident,
            "confident_box_tracked_share": tracked_confident / confident_boxes
            if confident_boxes
            else None,
            "legacy_post_association_proxy_disagreement": proxy.summary(),
        }


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--cache", required=True, type=Path)
    parser.add_argument(
        "--legacy-cache", type=Path, help="Optional historical post-association proxy."
    )
    parser.add_argument("--output", required=True, type=Path)
    parser.add_argument(
        "--video", type=Path, help="Required for local in-memory ReID crop extraction."
    )
    parser.add_argument("--config", type=Path)
    parser.add_argument(
        "--desktop-paired-lines",
        action="store_true",
        help="Use the desktop's default doorway lines.",
    )
    parser.add_argument(
        "--trackers", nargs="+", choices=["bytetrack", "botsort"], default=["bytetrack", "botsort"]
    )
    parser.add_argument("--rates", nargs="+", type=float)
    parser.add_argument("--phases", nargs="+", type=float, default=PHASES)
    schedule = parser.add_mutually_exclusive_group()
    schedule.add_argument("--irregular-seed", type=int)
    schedule.add_argument(
        "--live-four-camera", action="store_true", help="Use measured four-camera intervals."
    )
    parser.add_argument("--reid-queue", choices=["sync", "live"], default="sync")
    parser.add_argument("--reid", choices=["off", "fast", "quality"], default="off")
    args = parser.parse_args()
    rates = args.rates or ((1.0,) if args.live_four_camera else RATES)
    if args.live_four_camera and any(rate != 1.0 for rate in rates):
        parser.error("The live four-camera schedule uses a nominal rate of 1 fps for phase.")
    metadata, raw_frames = load_raw_detection_cache(args.cache)
    if args.reid != "off" and (
        args.video is None or sha256_file(args.video) != metadata.video_sha256
    ):
        parser.error("ReID requires the original local clip matching the raw cache.")
    legacy_frames: dict[int, CachedDetectionFrame] = {}
    if args.legacy_cache is not None:
        legacy_metadata, legacy_frames = load_detection_cache(args.legacy_cache)
        if legacy_metadata.video_sha256 != metadata.video_sha256 or legacy_metadata.crop_normalized:
            parser.error("The legacy proxy must use the same uncropped clip.")
    request = json.loads(args.config.read_text()) if args.config else {}
    if metadata.source_fps / metadata.sample_every < max(rates):
        parser.error("Requested sampling rate exceeds the raw cache cadence.")

    results = []
    for rate in rates:
        for phase in args.phases:
            frames = sample_frames(
                raw_frames, rate, phase, args.irregular_seed, live_four_camera=args.live_four_camera
            )
            for tracker in args.trackers:
                results.append(
                    {
                        "rate_fps": rate,
                        "phase_fraction_of_period": phase,
                        **run(
                            frames,
                            metadata,
                            tracker=tracker,
                            queue_mode=args.reid_queue,
                            reid_mode=args.reid,
                            video=args.video,
                            legacy_frames=legacy_frames,
                            request=request,
                            desktop_paired_lines=args.desktop_paired_lines,
                        ),
                    }
                )
    report = {
        "input_fingerprints": {
            "video_sha256": metadata.video_sha256,
            "detector_model_sha256": metadata.model_sha256,
            "camera_config_sha256": sha256_file(args.config) if args.config else None,
            "raw_cache_metadata": metadata.fingerprint(),
            "raw_cache_sha256": sha256_file(args.cache),
            "legacy_post_association_proxy_sha256": sha256_file(args.legacy_cache)
            if args.legacy_cache
            else None,
        },
        "irregular_seed": args.irregular_seed,
        "irregular_interval_factors": IRREGULAR_FACTORS
        if args.irregular_seed is not None
        else None,
        "live_four_camera_intervals_ms": LIVE_FOUR_CAMERA_INTERVALS_MS
        if args.live_four_camera
        else None,
        "results": results,
    }
    if args.desktop_paired_lines:
        report["doorway_geometry"] = "desktop_paired_lines"
    args.output.parent.mkdir(parents=True, exist_ok=True)
    args.output.write_text(json.dumps(report, indent=2, allow_nan=False) + "\n")
    print(json.dumps({"runs": len(results)}))


if __name__ == "__main__":
    main()
