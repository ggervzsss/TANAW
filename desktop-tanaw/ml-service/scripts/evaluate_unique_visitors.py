"""Replay a clip through the live Open Space pipeline and score its unique-visitor estimate.

The detector output comes from an existing detection cache, so runs are repeatable and
need no detector. Everything after detection is the shipped camera pipeline
(``CameraProcessingManager``): track continuity, appearance sampling, the lost-track linker,
zone visits, and the shared establishment gallery. ReID runs synchronously, with results
delivered one frame later as in a live camera.

Typical use::

    # 1. Write a labelling sheet: one crop per detector track and a JSON template.
    uv run python -m scripts.evaluate_unique_visitors \\
        --cache evaluation/cache/cctv-controlled-occlusion-balanced-5fps.jsonl \\
        --video evaluation/clips/cctv-controlled-occlusion-40s.mp4 \\
        --label-sheet evaluation/ground-truth/cctv-controlled-occlusion

    # 2. Fill each source track's person name in the template, then score it.
    uv run python -m scripts.evaluate_unique_visitors --cache ... --video ... \\
        --labels evaluation/ground-truth/cctv-controlled-occlusion/labels.json

``--legacy`` approximates counting before the occlusion fixes, for comparison.
"""

import argparse
import json
import tempfile
from collections import defaultdict
from collections.abc import Iterator
from contextlib import ExitStack, contextmanager
from datetime import datetime
from pathlib import Path
from typing import Any
from unittest.mock import patch

import cv2
import numpy as np

from app.camera import camera_manager as camera_module
from app.camera.camera_manager import CameraProcessingManager
from app.config.camera_config import CameraStartRequest, RegionOfInterest
from app.config.open_space_config import OpenSpaceConfig, ZonePoint
from app.detection.yolo_detector import _tracker_config_path
from app.evaluation.detection_cache import (
    CachedDetectionFrame,
    load_detection_cache,
    sha256_file,
)
from app.evaluation.live_replay import (
    WALL_START,
    LiveReplay,
    ReplayClock,
    interval_summary,
    memory_databases,
)
from app.evaluation.local_video import open_recorded_capture
from app.evaluation.replay_queue import ReIdQueueMode, queue_schedule
from app.evaluation.unique_visitors import score_unique_visitors
from app.identity import establishment_registry as establishment_module
from app.identity.models import VisitorIdentity
from app.identity.unique_visitor_registry import UniqueVisitorRegistry
from app.storage.repositories.establishment_repository import business_date_for
from app.tracking import LostTrackLinker, ResolvedTrack

FULL_FRAME = ((0.02, 0.02), (0.98, 0.02), (0.98, 0.98), (0.02, 0.98))


@contextmanager
def legacy_counting() -> Iterator[None]:
    """Counting as it behaved before the occlusion fixes, approximately."""
    with ExitStack() as stack:
        stack.enter_context(patch.object(camera_module, "FAST_REID_CONSENSUS_SAMPLES", 2))
        stack.enter_context(patch.object(establishment_module, "PROVISIONAL_DECISION_SECONDS", 0.0))
        stack.enter_context(
            patch.object(establishment_module, "RECONCILIATION_MATCH_THRESHOLD", 0.80)
        )
        stack.enter_context(
            patch.object(establishment_module, "CONSENSUS_RECONCILIATION_MATCH_THRESHOLD", 0.75)
        )
        stack.enter_context(
            patch.object(UniqueVisitorRegistry, "_learn_from_track", _legacy_learning)
        )
        yield


def _legacy_learning(
    registry: UniqueVisitorRegistry,
    identity: VisitorIdentity,
    track_id: int,
    track_embedding: np.ndarray,
    view: np.ndarray | None,
    now: datetime,
) -> None:
    """Before view learning, only an uncertain identity absorbed its own track's samples."""
    if identity.identity_status == "provisional":
        registry._update_identity(identity, track_embedding, now)


def video_frames(
    video: Path, frames: list[CachedDetectionFrame], *, interpolation: int = cv2.INTER_LINEAR
) -> Iterator[tuple[CachedDetectionFrame, np.ndarray]]:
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


def replay(
    cache: Path,
    video: Path,
    *,
    polygon: tuple[tuple[float, float], ...] = FULL_FRAME,
    reid_mode: str = "fast",
    legacy: bool = False,
    reid_queue: ReIdQueueMode = "sync",
    collect_crops: bool = False,
) -> dict[str, Any]:
    metadata, cached_frames = load_detection_cache(cache)
    if metadata.video_sha256 != sha256_file(video):
        raise ValueError(f"{video} is not the clip {cache} was recorded from.")
    if metadata.crop_normalized is not None:
        raise ValueError("Replaying a detection cache recorded from a cropped clip is unsupported.")
    frames = [cached_frames[index] for index in sorted(cached_frames)]
    fps = metadata.source_fps / max(metadata.sample_every, 1)
    track_sources: dict[int, set[int]] = defaultdict(set)
    source_spans: dict[int, list[float]] = {}
    crops: dict[int, tuple[int, np.ndarray]] = {}

    with tempfile.TemporaryDirectory() as directory, ExitStack() as stack:
        stack.enter_context(memory_databases(Path(directory)))
        clock = ReplayClock()
        stack.enter_context(clock.activate())
        if legacy:
            stack.enter_context(legacy_counting())
        manager = CameraProcessingManager(directory, camera_id=1)
        manager.bind_enterprise("evaluation", restore_session=False)
        config = CameraStartRequest(
            stream_url="rtsp://192.168.1.20/stream2",
            camera_id=1,
            analysis_mode="open_space",
            reid_mode=reid_mode,  # type: ignore[arg-type]
            roi=RegionOfInterest(top=0.0, left=0.0, width=1.0, height=1.0),
            open_space=OpenSpaceConfig(polygon=[ZonePoint(x=x, y=y) for x, y in polygon]),
        )
        driver = LiveReplay(
            manager, config, clock, processing_fps=fps, queue_mode=reid_queue, stack=stack
        )
        if legacy:
            manager._area_linker = LostTrackLinker(match_threshold=2.0)
            for buffer in (manager._appearance_buffer, manager._quality_appearance_buffer):
                buffer.max_occlusion_fraction = 1.0

        resolve = manager._counting_track_resolver.resolve

        def recording_resolve(*args: Any, **kwargs: Any) -> list[ResolvedTrack]:
            resolved = resolve(*args, **kwargs)
            for track in resolved:
                track_sources[track.track_id].add(track.source_track_id)
            return resolved

        manager._counting_track_resolver.resolve = recording_resolve  # type: ignore[method-assign]
        try:
            for cached, image in video_frames(video, frames):
                for track in cached.tracks:
                    if track.track_id <= 0:
                        continue
                    span = source_spans.setdefault(track.track_id, [cached.timestamp] * 2)
                    span[1] = cached.timestamp
                    x1, y1, x2, y2 = track.bbox
                    best = crops.get(track.track_id)
                    if collect_crops and (best is None or y2 - y1 > best[0]):
                        crop = image[max(0, y1) : y2, max(0, x1) : x2]
                        if crop.size:
                            crops[track.track_id] = (y2 - y1, crop.copy())
                driver.push(cached.timestamp, image, list(cached.tracks))
            driver.finish()
            outcomes = manager.reid_outcomes()
            registry = manager._establishment_registry
            assert registry is not None
            business_date = business_date_for(WALL_START)
            with registry.database.connection() as db:
                rows = db.execute(
                    "select track_key,visitor_id,identity_confidence,qualified "
                    "from establishment_observations order by last_at"
                ).fetchall()
            predicted_unique = registry.repository.camera_unique_count(1, business_date)
        finally:
            manager.close()

    track_visitors: dict[str, str | None] = {}
    visitor_ordinals: dict[str, str] = {}
    for row in rows:
        if not row["qualified"]:
            continue
        key = row["track_key"].rsplit(":", 1)[-1]
        confirmed = row["identity_confidence"] == "high"
        track_visitors.setdefault(key, None)
        if row["visitor_id"] is not None and confirmed:
            track_visitors[key] = visitor_ordinals.setdefault(
                row["visitor_id"], str(len(visitor_ordinals) + 1)
            )
    return {
        "cache": str(cache),
        "video": str(video),
        "legacy": legacy,
        "reid_mode": reid_mode,
        "reid_queue": queue_schedule(reid_queue),
        "reid_outcomes": outcomes,
        "input_fingerprints": {
            "video_sha256": metadata.video_sha256,
            "detection_settings": metadata.fingerprint(),
            "post_association_proxy_sha256": sha256_file(cache),
        },
        "sampled_frame_indexes": [frame.frame_index for frame in frames],
        "analysed_interval_ms": interval_summary([frame.timestamp for frame in frames]),
        "tracker_profile": metadata.tracker_profile,
        "tracker_config_sha256": sha256_file(
            _tracker_config_path(metadata.processing_profile, metadata.tracker_profile)
        ),
        "phase": 0,
        "processing_fps": round(fps, 2),
        "frames": len(frames),
        "detector_source_tracks": len(source_spans),
        "physical_tracks": len(track_sources),
        "qualified_zone_tracks": len(track_visitors),
        "unidentified_zone_tracks": sum(visitor is None for visitor in track_visitors.values()),
        "predicted_unique": predicted_unique,
        "track_visitors": track_visitors,
        "track_sources": {str(key): sorted(value) for key, value in track_sources.items()},
        "source_spans": {str(key): value for key, value in source_spans.items()},
        "_crops": crops,
    }


def write_label_sheet(result: dict[str, Any], output: Path) -> None:
    """A contact sheet of one crop per detector track, and a template to fill in."""
    output.mkdir(parents=True, exist_ok=True)
    crops: dict[int, tuple[int, np.ndarray]] = result["_crops"]
    tiles = []
    for source in sorted(crops):
        tile = cv2.resize(crops[source][1], (96, 192))
        start, end = result["source_spans"][str(source)]
        cv2.rectangle(tile, (0, 0), (96, 30), (0, 0, 0), -1)
        cv2.putText(tile, f"#{source}", (4, 13), cv2.FONT_HERSHEY_SIMPLEX, 0.42, (255, 255, 255), 1)
        cv2.putText(
            tile,
            f"{start:.1f}-{end:.1f}s",
            (4, 26),
            cv2.FONT_HERSHEY_SIMPLEX,
            0.36,
            (200, 200, 200),
            1,
        )
        tiles.append(tile)
    columns = 10
    while len(tiles) % columns:
        tiles.append(np.zeros((192, 96, 3), dtype=np.uint8))
    rows = [np.hstack(tiles[index : index + columns]) for index in range(0, len(tiles), columns)]
    if rows:
        cv2.imwrite(str(output / "label-sheet.jpg"), np.vstack(rows))
    template = {
        "clip": result["video"],
        "cache": result["cache"],
        "instructions": (
            "Give every detector track (#ID in label-sheet.jpg) the name of the real person it "
            "shows, using the same name for the same person. Every named person is expected "
            "in the count, so use null for a track that is not a person, shows several people, "
            "or shows someone who should not count (for example, passing too briefly)."
        ),
        "source_people": {str(source): None for source in sorted(crops)},
        "source_spans": result["source_spans"],
    }
    (output / "labels.template.json").write_text(json.dumps(template, indent=2) + "\n")


def score(result: dict[str, Any], labels: Path) -> dict[str, Any]:
    raw = json.loads(labels.read_text())["source_people"]
    source_people = {int(source): person for source, person in raw.items()}
    track_sources = {key: set(value) for key, value in result["track_sources"].items()}
    return score_unique_visitors(
        result["track_visitors"], track_sources, source_people, result["predicted_unique"]
    )


def main() -> None:
    parser = argparse.ArgumentParser(description=(__doc__ or "").split("\n\n")[0])
    parser.add_argument("--cache", required=True, type=Path)
    parser.add_argument("--video", required=True, type=Path)
    parser.add_argument("--reid-mode", choices=["fast", "quality"], default="fast")
    parser.add_argument("--legacy", action="store_true")
    parser.add_argument("--reid-queue", choices=["sync", "live"], default="sync")
    parser.add_argument("--labels", type=Path)
    parser.add_argument("--label-sheet", type=Path)
    parser.add_argument("--output", type=Path)
    args = parser.parse_args()

    result = replay(
        args.cache,
        args.video,
        reid_mode=args.reid_mode,
        legacy=args.legacy,
        reid_queue=args.reid_queue,
        collect_crops=args.label_sheet is not None,
    )
    if args.label_sheet is not None:
        write_label_sheet(result, args.label_sheet)
    result.pop("_crops")
    if args.labels is not None:
        result["score"] = score(result, args.labels)
    if args.output is not None:
        args.output.write_text(json.dumps(result, indent=2) + "\n")
    summary = {key: value for key, value in result.items() if not isinstance(value, dict)}
    if "score" in result:
        summary["score"] = result["score"]
    print(json.dumps(summary, indent=2))


if __name__ == "__main__":
    main()
