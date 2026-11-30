"""Build a local, numeric person-detection cache before tracker association."""

import argparse
import hashlib
import json
from dataclasses import asdict
from pathlib import Path
from tempfile import NamedTemporaryFile
from typing import cast

import cv2
import ultralytics

from app.camera.runtime_math import max_frame_width
from app.detection.yolo_detector import PERSON_CLASS_IDS, TRACKER_LOW_CONFIDENCE, YoloPersonTracker
from app.evaluation.detection_cache import sha256_file
from app.evaluation.local_video import open_recorded_capture
from app.evaluation.raw_detection_cache import PersonBox, RawDetectionFrame, RawDetectionMetadata


def model_digest(path: Path) -> str:
    if path.is_file():
        return sha256_file(path)
    files = [
        (str(file.relative_to(path)), sha256_file(file))
        for file in sorted(path.rglob("*"))
        if file.is_file()
    ]
    return hashlib.sha256(json.dumps(files, separators=(",", ":")).encode()).hexdigest()


def build_cache(video: Path, output: Path, *, profile: str, runtime: str, stride: int) -> None:
    if stride < 1:
        raise ValueError("The source stride must be positive.")
    detector = YoloPersonTracker()
    detector.configure(profile, runtime)
    model = detector._load_model()
    output.parent.mkdir(parents=True, exist_ok=True)
    capture = open_recorded_capture(video)
    temporary_path: Path | None = None
    try:
        source_fps = capture.get(cv2.CAP_PROP_FPS)
        source_count = int(capture.get(cv2.CAP_PROP_FRAME_COUNT))
        if not capture.isOpened() or source_fps <= 0 or source_count <= 0:
            raise ValueError("Could not read recorded source timing.")
        metadata = RawDetectionMetadata(
            video_sha256=sha256_file(video),
            model_sha256=model_digest(Path(detector._resolve_model_path())),
            model_name=detector.model_name,
            source_fps=source_fps,
            source_frame_count=source_count,
            sample_every=stride,
            processing_profile=detector.effective_profile,
            runtime_backend=detector.selected_runtime,
            max_frame_width=max_frame_width(None, detector.effective_profile),
            person_class=PERSON_CLASS_IDS[0],
            confidence_floor=TRACKER_LOW_CONFIDENCE,
            image_size=detector.image_size,
            nms_iou=detector.nms_iou,
            max_detections=detector.max_detections,
            half=detector._use_half,
            agnostic_nms=False,
            ultralytics_version=ultralytics.__version__,
        )
        with NamedTemporaryFile(
            "w", dir=output.parent, prefix=".raw-", encoding="utf-8", delete=False
        ) as sink:
            temporary_path = Path(sink.name)
            sink.write(
                json.dumps(
                    {
                        "type": "pre_association",
                        "metadata": asdict(metadata),
                        "fingerprint": metadata.fingerprint(),
                    }
                )
                + "\n"
            )
            index = 0
            while capture.grab():
                if index % stride == 0:
                    ok, frame = capture.retrieve()
                    if not ok or frame is None:
                        raise RuntimeError(f"Decoding failed at source frame {index}.")
                    height, width = frame.shape[:2]
                    if width > metadata.max_frame_width:
                        height = int(height * metadata.max_frame_width / width)
                        width = metadata.max_frame_width
                        frame = cv2.resize(frame, (width, height), interpolation=cv2.INTER_AREA)
                    [result] = model.predict(
                        frame,
                        classes=[metadata.person_class],
                        conf=metadata.confidence_floor,
                        device=detector._device,
                        half=metadata.half,
                        imgsz=metadata.image_size,
                        iou=metadata.nms_iou,
                        max_det=metadata.max_detections,
                        agnostic_nms=metadata.agnostic_nms,
                        verbose=False,
                    )
                    rows = result.boxes.data.cpu().tolist() if result.boxes is not None else []
                    record = RawDetectionFrame(
                        index,
                        index / source_fps,
                        width,
                        height,
                        tuple(cast(PersonBox, tuple(row)) for row in rows),
                    )
                    sink.write(json.dumps(asdict(record), allow_nan=False) + "\n")
                index += 1
            if index != source_count:
                raise RuntimeError(f"Decoded {index} source frames, expected {source_count}.")
        temporary_path.replace(output)
    finally:
        capture.release()
        if temporary_path is not None:
            temporary_path.unlink(missing_ok=True)


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--video", type=Path, required=True)
    parser.add_argument("--output", type=Path, required=True)
    parser.add_argument("--profile", default="balanced")
    parser.add_argument("--runtime", default="openvino")
    parser.add_argument("--stride", default=1, type=int)
    args = parser.parse_args()
    build_cache(
        args.video, args.output, profile=args.profile, runtime=args.runtime, stride=args.stride
    )


if __name__ == "__main__":
    main()
