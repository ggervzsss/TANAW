"""Versioned, post-NMS person boxes before the Ultralytics tracking callback."""

import hashlib
import json
from dataclasses import asdict, dataclass
from math import isfinite
from pathlib import Path

RAW_CACHE_SCHEMA_VERSION = 1
type PersonBox = tuple[float, float, float, float, float, float]


@dataclass(frozen=True)
class RawDetectionMetadata:
    video_sha256: str
    model_sha256: str
    model_name: str
    source_fps: float
    source_frame_count: int
    sample_every: int
    processing_profile: str
    runtime_backend: str
    max_frame_width: int
    person_class: int
    confidence_floor: float
    image_size: int
    nms_iou: float
    max_detections: int
    half: bool
    agnostic_nms: bool
    ultralytics_version: str
    schema_version: int = RAW_CACHE_SCHEMA_VERSION

    def fingerprint(self) -> str:
        payload = json.dumps(asdict(self), sort_keys=True, separators=(",", ":"))
        return hashlib.sha256(payload.encode()).hexdigest()


@dataclass(frozen=True)
class RawDetectionFrame:
    frame_index: int
    timestamp: float
    frame_width: int
    frame_height: int
    boxes: tuple[PersonBox, ...]


def load_raw_detection_cache(
    path: Path,
) -> tuple[RawDetectionMetadata, list[RawDetectionFrame]]:
    with path.open(encoding="utf-8") as source:
        header_line = source.readline()
        if not header_line:
            raise ValueError("Pre-association cache has no metadata.")
        header = json.loads(header_line)
        if header.get("type") != "pre_association":
            raise ValueError("Cadence replay requires a pre-association cache.")
        metadata = RawDetectionMetadata(**header["metadata"])
        if metadata.schema_version != RAW_CACHE_SCHEMA_VERSION:
            raise ValueError(f"Unsupported pre-association schema {metadata.schema_version}.")
        if header["fingerprint"] != metadata.fingerprint():
            raise ValueError("Pre-association metadata fingerprint differs.")
        if (
            not isfinite(metadata.source_fps)
            or metadata.source_fps <= 0
            or metadata.source_frame_count < 1
            or metadata.sample_every < 1
        ):
            raise ValueError("Invalid source cadence in pre-association cache metadata.")
        frames = []
        for line in source:
            payload = json.loads(line)
            if any(
                len(box) != 6
                or not all(isinstance(value, (float, int)) and isfinite(value) for value in box)
                or box[5] != metadata.person_class
                or not metadata.confidence_floor <= box[4] <= 1
                for box in payload["boxes"]
            ):
                raise ValueError("Expected xyxy, confidence and person class per detection.")
            payload["boxes"] = tuple(tuple(box) for box in payload["boxes"])
            frames.append(RawDetectionFrame(**payload))

    if not frames or [f.frame_index for f in frames] != list(
        range(0, metadata.source_frame_count, metadata.sample_every)
    ):
        raise ValueError("Pre-association cache has missing, extra or out-of-order frames.")
    if any(
        f.timestamp != f.frame_index / metadata.source_fps
        or min(f.frame_width, f.frame_height) <= 0
        for f in frames
    ):
        raise ValueError("Invalid frame geometry or timestamps in pre-association cache.")
    return metadata, frames
