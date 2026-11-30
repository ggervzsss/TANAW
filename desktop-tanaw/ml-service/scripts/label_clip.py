"""Human-only OpenCV annotator. Footage and labels stay on this machine."""

import argparse
import os
import re
import stat
import subprocess
import sys
from collections.abc import Iterator
from contextlib import contextmanager
from pathlib import Path
from typing import Literal

import cv2
import numpy as np
from pydantic import Field, TypeAdapter

from app.evaluation.count_labels import (
    AnnotationModel,
    BBox,
    ClipLabels,
    Detection,
    Frame,
    Name,
    Reviewer,
    ZoneId,
    atomic_save,
    load_labels,
)
from app.evaluation.detection_cache import (
    DetectionCacheMetadata,
    load_detection_cache,
    sha256_file,
)
from app.evaluation.label_clip_state import Candidate, LabelState
from app.evaluation.local_video import open_recorded_capture
from app.evaluation.raw_detection_cache import RawDetectionMetadata, load_raw_detection_cache

WINDOW = "TANAW local human annotations"
EVALUATION = Path(__file__).resolve().parents[1] / "evaluation"
type CacheKind = Literal["raw", "legacy"]
type Candidates = dict[int, tuple[Candidate, ...]]


class Geometry(AnnotationModel):
    lines: dict[Name, list[tuple[float, float]]] = Field(default_factory=dict)
    zones: dict[ZoneId, list[tuple[float, float]]] = Field(default_factory=dict)


def _local_display() -> bool:
    if not sys.platform.startswith(("linux", "freebsd")):
        return True  # The GUI probe below checks this on Windows and macOS.
    if os.getenv("DISPLAY") and not os.getenv("DISPLAY", "").startswith((":", "unix/:")):
        return False
    display = re.fullmatch(r"(?:unix/)?:([0-9]+)(?:\.[0-9]+)?", os.getenv("DISPLAY", ""))
    wayland = os.getenv("WAYLAND_DISPLAY")
    runtime = os.getenv("XDG_RUNTIME_DIR")
    paths: list[Path] = []
    if display:
        paths.append(Path("/tmp/.X11-unix") / f"X{display[1]}")
    if wayland and (wayland.startswith("/") or runtime):
        paths.append(Path(runtime or "/") / wayland)
    for path in paths:
        try:
            if stat.S_ISSOCK(path.stat().st_mode):
                return True
        except OSError:
            continue
    return False


def _require_display() -> None:
    if not _local_display() or os.getenv("QT_QPA_PLATFORM") in {"offscreen", "minimal"}:
        raise ValueError("A human-operated local display is required. Headless use is refused.")
    # Some HighGUI backends abort at native level when a configured display is inaccessible.
    probe = subprocess.run(
        [
            sys.executable,
            "-c",
            "import cv2; cv2.namedWindow('TANAW display check'); "
            "cv2.waitKey(1); cv2.destroyAllWindows()",
        ],
        stdout=subprocess.DEVNULL,
        stderr=subprocess.DEVNULL,
        timeout=5,
        check=False,
    )
    if probe.returncode:
        raise ValueError("OpenCV could not open a local display. Headless use is refused.")


def _candidate(
    box: BBox,
    index: int,
    width: int,
    height: int,
    window: BBox,
    source_id: int | None = None,
) -> Candidate | None:
    left, top, span_x, span_y = window
    x1, y1, x2, y2 = box
    x1, x2 = (left + span_x * min(1, max(0, x / width)) for x in (x1, x2))
    y1, y2 = (top + span_y * min(1, max(0, y / height)) for y in (y1, y2))
    if x1 >= x2 or y1 >= y2:
        return None
    return Candidate(Detection(bbox=(x1, y1, x2, y2), detection_index=index), source_id)


def _load_candidates(
    path: Path, kind: CacheKind, labels: ClipLabels, source_size: tuple[int, int]
) -> Candidates:
    output: Candidates = {}
    full_frame: BBox = (0, 0, 1, 1)
    metadata: RawDetectionMetadata | DetectionCacheMetadata
    if kind == "raw":
        metadata, raw = load_raw_detection_cache(path)
        for frame in raw:
            output[frame.frame_index] = tuple(
                candidate
                for i, (x1, y1, x2, y2, _, _) in enumerate(frame.boxes)
                if (
                    candidate := _candidate(
                        (x1, y1, x2, y2), i, frame.frame_width, frame.frame_height, full_frame
                    )
                )
                is not None
            )
    else:
        legacy, frames = load_detection_cache(path)
        metadata = legacy
        window = full_frame
        if legacy.crop_normalized:
            left, top, width, height = legacy.crop_normalized
            sw, sh = source_size
            x1 = min(sw - 1, max(0, round(left * sw)))
            y1 = min(sh - 1, max(0, round(top * sh)))
            x2 = min(sw, max(x1 + 1, round((left + width) * sw)))
            y2 = min(sh, max(y1 + 1, round((top + height) * sh)))
            window = (x1 / sw, y1 / sh, (x2 - x1) / sw, (y2 - y1) / sh)
        for legacy_frame in frames.values():
            output[legacy_frame.frame_index] = tuple(
                candidate
                for i, track in enumerate(legacy_frame.tracks)
                if (
                    candidate := _candidate(
                        track.bbox,
                        i,
                        legacy_frame.frame_width,
                        legacy_frame.frame_height,
                        window,
                        track.track_id,
                    )
                )
                is not None
            )
    if (
        metadata.video_sha256 != labels.video_sha256
        or abs(metadata.source_fps - labels.source_fps) > 1e-6
        or metadata.source_frame_count != labels.source_frame_count
    ):
        raise ValueError("The detector cache does not describe this clip's video and frame clock.")
    return output


@contextmanager
def _label_path(clip: str, pass_id: str | None) -> Iterator[Path]:
    directory = EVALUATION / "ground-truth" / clip
    if directory.resolve() != directory:
        raise ValueError(
            "The label directory must be inside evaluation/ground-truth without symlinks."
        )
    directory.mkdir(parents=True, exist_ok=True)
    path = directory / (f"labels.{pass_id}.json" if pass_id else "labels.json")
    lock = path.with_suffix(".lock")
    if path.is_symlink() or path.with_suffix(".tmp").is_symlink():
        raise ValueError("The annotation file and temporary file must be local regular paths.")
    try:
        with lock.open("x", encoding="utf-8"):
            pass
    except FileExistsError as error:
        raise ValueError(f"Annotation is already locked at {lock}.") from error
    try:
        yield path
    finally:
        lock.unlink()


def _pixel(point: tuple[float, float], width: int, height: int) -> tuple[int, int]:
    return round(point[0] * width), round(point[1] * height)


def _text(canvas: np.ndarray, message: str, x: int, y: int) -> None:
    cv2.putText(canvas, message, (x, y), cv2.FONT_HERSHEY_SIMPLEX, 0.49, (255, 255, 255), 1)


def _show(
    frame: np.ndarray,
    state: LabelState,
    candidates: tuple[Candidate, ...],
    geometry: Geometry,
    status: str,
) -> None:
    height, width = frame.shape[:2]
    canvas = np.zeros((height + 113, max(760, width), 3), dtype=np.uint8)
    canvas[:height, :width] = frame
    for shapes, closed in ((geometry.lines, False), (geometry.zones, True)):
        for name, points in shapes.items():
            pixels = [_pixel(point, width, height) for point in points]
            if len(pixels) >= 2:
                cv2.polylines(canvas, [np.array(pixels, np.int32)], closed, (220, 170, 105), 2)
                _text(canvas, name, *pixels[0])
    boxes = []
    for i, candidate in enumerate(candidates):
        selected = i == state.selected_box and state.manual_box is None
        tag = f"box {candidate.detection.detection_index}"
        if candidate.source_track_id is not None:
            tag += f" / src {candidate.source_track_id}"
        boxes.append(
            (candidate.detection.bbox, tag, (0, 210, 255) if selected else (120, 180, 180))
        )
    for labelled in state.labels.records:
        if isinstance(labelled, Frame) and labelled.frame_index == state.frame:
            boxes.extend((p.bbox, p.id, (90, 255, 90)) for p in labelled.people)
            break
    if state.manual_box:
        boxes.append((state.manual_box, "manual", (0, 210, 255)))
    for (x1, y1, x2, y2), tag, color in boxes:
        left, top = _pixel((x1, y1), width, height)
        tag_y = top - 4 if top > 18 else top + 17
        cv2.rectangle(canvas, (left, top), _pixel((x2, y2), width, height), color, 1)
        _text(canvas, tag, left, tag_y)
    record = state.active_record
    label = "No active record"
    if record:
        data = record.model_dump(
            exclude={"clip", "kind", "verified", "verified_by", "people", "candidates"},
            exclude_none=True,
        )
        label = (
            f"{state.active + 1 if state.active is not None else 0}/{len(state.labels.records)} "
        )
        label += f"{record.kind} {'verified' if record.verified else 'draft'} {data}"
    if state.number_action:
        status = f"{state.number_action}: {state.digits} (Enter to apply, Esc to cancel)"
    messages = [
        f"Frame {state.frame}  |  {state.time:.3f}s  |  {state.person_ref}  |  {label}",
        "A/D step  J/L jump  G seek  R review  N person  B box  drag manual box",
        "E entry  Q exit  C presence  P assign  Y remove person  Z frame  F draft suggestions",
        "S source visit  U untracked visit  T inventory  M start  W/I/O/K/H finish  V verify  X delete",
        status or "Esc closes. Changes are saved locally.",
    ]
    for i, message in enumerate(messages, start=1):
        _text(canvas, message, 10, height + i * 20)
    cv2.imshow(WINDOW, canvas)


def _key(code: int) -> str:
    if code < 0:
        return ""
    code &= 0xFF
    return {8: "backspace", 10: "enter", 13: "enter", 27: "escape", 127: "backspace"}.get(
        code, chr(code).lower()
    )


def _visible() -> bool:
    try:
        return cv2.getWindowProperty(WINDOW, cv2.WND_PROP_VISIBLE) >= 1
    except cv2.error:
        return False


def _confirm_human() -> bool:
    canvas = np.zeros((105, 760, 3), dtype=np.uint8)
    _text(canvas, "Local human annotation. Footage opens only after confirmation.", 16, 35)
    _text(canvas, "Press Y as the human annotator to begin, or Esc to exit.", 16, 68)
    cv2.imshow(WINDOW, canvas)
    while _visible():
        key = _key(cv2.waitKey(50))
        if key in ("y", "escape"):
            return key == "y"
    return False


def _annotate(
    capture: cv2.VideoCapture,
    state: LabelState,
    candidates: Candidates,
    geometry: Geometry,
    reviewer: str,
    path: Path,
) -> None:
    frame: np.ndarray | None = None
    shown = -1
    status = ""
    start_point: tuple[float, float] | None = None

    def mouse(event: int, x: int, y: int, _flags: int, _data: object) -> None:
        nonlocal start_point
        if frame is None:
            return
        height, width = frame.shape[:2]
        if event == cv2.EVENT_LBUTTONDOWN and 0 <= x <= width and 0 <= y <= height:
            start_point = (x / width, y / height)
        elif event == cv2.EVENT_LBUTTONUP and start_point is not None:
            x1, x2 = sorted((start_point[0], min(1, max(0, x / width))))
            y1, y2 = sorted((start_point[1], min(1, max(0, y / height))))
            if x2 > x1 and y2 > y1:
                state.manual_box = (x1, y1, x2, y2)
            start_point = None

    cv2.setMouseCallback(WINDOW, mouse)
    while _visible():
        if frame is None or state.frame != shown:
            if not capture.set(cv2.CAP_PROP_POS_FRAMES, state.frame):
                raise ValueError(f"Could not seek to source frame {state.frame}.")
            ok, decoded = capture.read()
            if not ok or round(capture.get(cv2.CAP_PROP_POS_FRAMES)) != state.frame + 1:
                raise ValueError(f"Could not decode the requested source frame {state.frame}.")
            height, width = decoded.shape[:2]
            ratio = min(1.0, 1280 / width, 720 / height)
            frame = cv2.resize(decoded, (round(width * ratio), round(height * ratio)))
            shown = state.frame
            start_point = None
        options = candidates.get(shown, ())
        _show(frame, state, options, geometry, status)
        key = _key(cv2.waitKey(40))
        if key == "escape" and state.number_action is None:
            break
        if not key:
            continue
        status = ""
        try:
            changed = state.apply(key, options, reviewer)
        except ValueError as error:
            status = str(error)
            continue
        if changed:
            atomic_save(path, state.labels)
            status = "Saved"


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--video", required=True, type=Path)
    parser.add_argument(
        "--clip", required=True, help="Anonymous clip name in the dataset manifest."
    )
    parser.add_argument("--reviewer", required=True, help="Reviewer initials or anonymous role.")
    cache = parser.add_mutually_exclusive_group()
    cache.add_argument("--raw-cache", type=Path)
    cache.add_argument("--legacy-cache", type=Path)
    parser.add_argument("--zone-id", default="main")
    parser.add_argument("--pass-id", help="Separate anonymous pass for independent review.")
    parser.add_argument("--line")
    parser.add_argument(
        "--geometry", type=Path, help="Local normalized line and zone overlay JSON."
    )
    args = parser.parse_args()

    try:
        clip: str = TypeAdapter(Name).validate_python(args.clip)
        reviewer: str = TypeAdapter(Reviewer).validate_python(args.reviewer)
        zone: str = TypeAdapter(ZoneId).validate_python(args.zone_id)
        pass_id: str | None = (
            TypeAdapter(Name).validate_python(args.pass_id) if args.pass_id else None
        )
        line = TypeAdapter(Name).validate_python(args.line) if args.line is not None else None
        if not args.video.is_file():
            raise ValueError("Provide a local video file.")
        geometry = (
            Geometry.model_validate_json(args.geometry.read_bytes())
            if args.geometry
            else Geometry()
        )
        _require_display()
        cv2.namedWindow(WINDOW, cv2.WINDOW_AUTOSIZE)
        try:
            if not _confirm_human():
                return
            capture = open_recorded_capture(args.video)
            try:
                if not capture.isOpened():
                    raise ValueError("Could not open local video.")
                fps = capture.get(cv2.CAP_PROP_FPS)
                count = round(capture.get(cv2.CAP_PROP_FRAME_COUNT))
                video_sha = sha256_file(args.video)
                legacy_sha = sha256_file(args.legacy_cache) if args.legacy_cache else None
                identity = ClipLabels(
                    clip=clip,
                    video_sha256=video_sha,
                    source_fps=fps,
                    source_frame_count=count,
                    source_cache_sha256=legacy_sha,
                    raw_cache_sha256=sha256_file(args.raw_cache) if args.raw_cache else None,
                )
                options = {}
                if cache_path := args.legacy_cache or args.raw_cache:
                    kind: CacheKind = "legacy" if args.legacy_cache else "raw"
                    size = (
                        round(capture.get(cv2.CAP_PROP_FRAME_WIDTH)),
                        round(capture.get(cv2.CAP_PROP_FRAME_HEIGHT)),
                    )
                    options = _load_candidates(cache_path, kind, identity, size)
                with _label_path(clip, pass_id) as path:
                    labels = load_labels(path) if path.exists() else identity
                    if labels.model_dump(exclude={"records"}) != identity.model_dump(
                        exclude={"records"}
                    ):
                        raise ValueError("Existing labels use a different clip or detection cache.")
                    try:
                        _annotate(
                            capture,
                            LabelState(labels, zone, line),
                            options,
                            geometry,
                            reviewer,
                            path,
                        )
                    finally:
                        print(f"Local annotations: {path}")
            finally:
                capture.release()
        finally:
            cv2.destroyAllWindows()
    except (OSError, ValueError, cv2.error, subprocess.TimeoutExpired) as error:
        parser.exit(2, f"label_clip: {error}\n")


if __name__ == "__main__":
    main()
