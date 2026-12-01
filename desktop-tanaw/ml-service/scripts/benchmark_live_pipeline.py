"""Measure the live camera pipeline with 1 to N paced cameras on this computer.

The real service code runs in-process: the camera registry, capture threads, detection,
tracking, ReID workers, SQLite persistence, and the establishment summary loop. Only the
camera itself is replaced: each camera decodes a recorded clip in real time (paced to the
clip's frame rate and looped), so the workload matches a live stream of the same resolution.

Run from ``desktop-tanaw/ml-service`` with no other heavy work on the computer:

    PYTHONPATH=. uv run python -m scripts.benchmark_live_pipeline \
        --clips evaluation/clips/cctv-dense-doorway-60s.mp4 \
        --cameras 1 2 4 --duration 120 --warmup 30 --output /tmp/live.json

It runs on Linux only: CPU and memory come from ``resource`` and ``/proc``. On Windows the
module stops at import, and type checkers skip the rest of it there.

Nothing is written to the operator's data: every run uses a temporary app-data directory.
Use ``--workloads doorway open-space queue-pressure`` with a crowded clip to also measure
Open Space with normal and deliberately slowed ReID workers.
"""

import argparse
import json
import os
import resource
import sys
import tempfile
import threading
import time
from collections import Counter
from pathlib import Path
from statistics import median
from typing import Any, Literal
from unittest.mock import patch

import cv2

from app.camera.camera_manager import CameraProcessingManager
from app.camera.pipeline_manager import CameraPipelineRegistry
from app.config.camera_config import CameraStartRequest, RegionOfInterest
from app.config.open_space_config import OpenSpaceConfig, ZonePoint
from app.detection.yolo_detector import YoloPersonTracker
from app.evaluation.live_replay import interval_summary
from app.reid.async_worker import AsyncReIdWorker, ReIdTask

# At module level, so mypy and pyright skip the Unix-only calls below when checking on Windows.
assert sys.platform != "win32", "benchmark_live_pipeline reads Linux CPU counters"

Workload = Literal["doorway", "open-space", "queue-pressure"]
AREA_POLL_SECONDS = 0.1


def _stream_url(camera_id: int) -> str:
    # TEST-NET-1 addresses: never a real camera; the host must match the profile's IP.
    return f"rtsp://192.0.2.{camera_id}/stream2"


class PacedClipCapture:
    """A cv2.VideoCapture stand-in that delivers a clip at its own frame rate, looping."""

    def __init__(self, path: str) -> None:
        self._capture = cv2.VideoCapture(path, cv2.CAP_FFMPEG)
        fps = self._capture.get(cv2.CAP_PROP_FPS) or 20.0
        self._interval = 1.0 / max(1.0, min(fps, 60.0))
        self._next = time.monotonic()

    def isOpened(self) -> bool:  # noqa: N802 - mirrors cv2.VideoCapture
        return bool(self._capture.isOpened())

    def set(self, *_: Any) -> bool:
        return True

    def _pace(self) -> None:
        delay = self._next - time.monotonic()
        if delay > 0:
            time.sleep(delay)
        self._next = max(self._next + self._interval, time.monotonic() - self._interval)

    def _rewind_if_finished(self, ok: bool) -> bool:
        if ok:
            return True
        self._capture.set(cv2.CAP_PROP_POS_FRAMES, 0)
        return False

    def read(self) -> tuple[bool, Any]:
        self._pace()
        ok, frame = self._capture.read()
        if not self._rewind_if_finished(ok):
            ok, frame = self._capture.read()
        return ok, frame

    def grab(self) -> bool:
        self._pace()
        ok = bool(self._capture.grab())
        if not self._rewind_if_finished(ok):
            ok = bool(self._capture.grab())
        return ok

    def retrieve(self) -> tuple[bool, Any]:
        return self._capture.retrieve()

    def release(self) -> None:
        self._capture.release()


def _profile(camera_id: int, request: CameraStartRequest) -> dict[str, Any]:
    return {
        "analysisMode": request.analysis_mode,
        "cameraHost": f"192.0.2.{camera_id}",
        "confidence": request.counting_confidence,
        "config": {
            "reverse": False,
            "roi": {"height": 100, "left": 0, "top": 0, "width": 100},
            "tripwire": 50,
            "tripwires": {
                "entry": {"end": {"x": 45, "y": 100}, "start": {"x": 45, "y": 0}},
                "exit": {"end": {"x": 55, "y": 100}, "start": {"x": 55, "y": 0}},
            },
        },
        "id": camera_id,
        "name": f"Benchmark {camera_id}",
        "openSpace": request.open_space.model_dump(mode="json") if request.open_space else None,
        "processingProfile": request.processing_profile,
        "reidMode": request.reid_mode,
        "rtsp": _stream_url(camera_id),
        "rtspStream": "stream2",
        "status": "running",
        "trackingConfidence": request.tracking_confidence,
        "uniqueCountingMode": request.unique_counting_mode,
        "zone": "Benchmark",
    }


def _start_request(camera_id: int, profile: str, workload: Workload) -> CameraStartRequest:
    if workload != "doorway":
        return CameraStartRequest(
            camera_id=camera_id,
            camera_name=f"Benchmark {camera_id}",
            stream_url=_stream_url(camera_id),
            processing_profile=profile,  # type: ignore[arg-type]
            analysis_mode="open_space",
            roi=RegionOfInterest(left=0, top=0, width=1, height=1),
            open_space=OpenSpaceConfig(
                polygon=[
                    ZonePoint(x=x, y=y)
                    for x, y in ((0.02, 0.02), (0.98, 0.02), (0.98, 0.98), (0.02, 0.98))
                ],
            ),
        )
    return CameraStartRequest(
        camera_id=camera_id,
        camera_name=f"Benchmark {camera_id}",
        stream_url=_stream_url(camera_id),
        processing_profile=profile,  # type: ignore[arg-type]
        entry_line={"start": {"x": 0.45, "y": 0.0}, "end": {"x": 0.45, "y": 1.0}},  # type: ignore[arg-type]
        exit_line={"start": {"x": 0.55, "y": 0.0}, "end": {"x": 0.55, "y": 1.0}},  # type: ignore[arg-type]
    )


def _cpu_seconds() -> float:
    usage = resource.getrusage(resource.RUSAGE_SELF)
    return usage.ru_utime + usage.ru_stime


def _rss_mb() -> float:
    with open("/proc/self/status") as status:
        for line in status:
            if line.startswith("VmRSS:"):
                return int(line.split()[1]) / 1024
    return float("nan")


def _percentile(values: list[float], quantile: float) -> float | None:
    if not values:
        return None
    ordered = sorted(values)
    return ordered[min(len(ordered) - 1, max(0, round((len(ordered) - 1) * quantile)))]


def _viewer(registry: CameraPipelineRegistry, camera_id: int, stop: threading.Event) -> None:
    """A raw preview client, as the desktop's Camera Monitoring screen opens one.

    Uses the stream-subscriber path where the service has one (as the HTTP stream does),
    otherwise the direct request the original version offers.
    """
    cursor = (-1, 0)
    pipeline: Any = None
    while pipeline is None and not stop.is_set():
        pipeline = registry.pipeline(camera_id)
        if pipeline is None:
            stop.wait(0.2)
    if pipeline is None:
        return
    subscriber = hasattr(pipeline, "raw_viewer_started")
    if subscriber:
        pipeline.raw_viewer_started()
    try:
        while not stop.is_set():
            if subscriber:
                _, cursor = pipeline.wait_for_stream_frame(cursor, 1.0, False, True)
            else:
                _, cursor = pipeline.wait_for_stream_frame(cursor, 1.0, False)
    finally:
        if subscriber:
            pipeline.raw_viewer_stopped()


def _capture_thread_cpu_seconds() -> float:
    """CPU time used so far by the camera capture (reader) threads of this process."""
    ticks = os.sysconf("SC_CLK_TCK")
    total = 0.0
    for thread in threading.enumerate():
        if not thread.name.endswith("-reader") or thread.native_id is None:
            continue
        try:
            with open(f"/proc/self/task/{thread.native_id}/stat") as stat:
                fields = stat.read().rsplit(")", 1)[1].split()
            total += (int(fields[11]) + int(fields[12])) / ticks
        except (OSError, IndexError, ValueError):
            continue
    return total


def _reader_thread_ids() -> frozenset[int]:
    """Native ids of the capture threads; a change inside the window means a reconnect."""
    return frozenset(
        thread.native_id
        for thread in threading.enumerate()
        if thread.name.endswith("-reader") and thread.native_id is not None
    )


def last_ids(registry: CameraPipelineRegistry) -> list[int]:
    return [camera["camera_id"] for camera in registry.camera_states()["cameras"]]


def run_scenario(
    clips: list[str],
    cameras: int,
    profile: str,
    warmup: float,
    duration: float,
    viewers: int,
    workload: Workload = "doorway",
) -> dict[str, Any]:
    if cameras < 1:
        raise ValueError("A benchmark scenario needs at least one camera.")
    sources = {_stream_url(index + 1): clips[index % len(clips)] for index in range(cameras)}

    def open_capture(url: str) -> PacedClipCapture:
        for source, clip in sources.items():
            if url.split("@")[-1].endswith(source.removeprefix("rtsp://")):
                return PacedClipCapture(clip)
        raise ValueError(f"Unknown benchmark stream {url}")

    # Frames analysed, counted at the detector (one call per analysed frame), per camera.
    analysed: dict[int, int] = {}
    counting = {"on": False}
    track_people = YoloPersonTracker.track_people
    # Age of every frame handed to analysis (capture to hand-off), measured the same way on
    # every version: the hand-off method returns the frame's capture time in all of them.
    ages: dict[int, list[float]] = {}
    hand_off = CameraProcessingManager._wait_for_latest_frame

    completion_times: dict[int, list[float]] = {}
    record_completed = CameraProcessingManager._record_completed_frame_locked
    initialize_manager = CameraProcessingManager.__init__

    def instrument_manager(self: CameraProcessingManager, *args: Any, **kwargs: Any) -> None:
        initialize_manager(self, *args, **kwargs)
        self._reid_outcomes = Counter()

    def timed_completion(
        self: CameraProcessingManager, now: float, frame_age_ms: float | None
    ) -> None:
        record_completed(self, now, frame_age_ms)
        if counting["on"]:
            completion_times.setdefault(self._camera_id_scope or 0, []).append(now)

    def outcomes(registry: CameraPipelineRegistry) -> dict[int, dict[str, dict[str, int]]]:
        return {
            camera: pipeline.reid_outcomes()
            for camera in last_ids(registry)
            if (pipeline := registry.pipeline(camera)) is not None
        }

    def timed_hand_off(self: CameraProcessingManager, *args: Any, **kwargs: Any) -> Any:
        result = hand_off(self, *args, **kwargs)
        if counting["on"] and result[0] is not None and result[2] is not None:
            camera = self._camera_id_scope or 0
            ages.setdefault(camera, []).append((time.monotonic() - result[2]) * 1000.0)
        return result

    def counted_track_people(self: YoloPersonTracker, *args: Any, **kwargs: Any) -> Any:
        result = track_people(self, *args, **kwargs)
        # Counted on completion, so an analysis still running at the end is not included.
        if counting["on"]:
            analysed[id(self)] = analysed.get(id(self), 0) + 1
        return result

    execute_reid = AsyncReIdWorker._execute

    def delayed_reid(worker: AsyncReIdWorker, task: ReIdTask) -> None:
        # Simulate a slow ReID head while retaining the production bounded worker.
        time.sleep(1.0)
        execute_reid(worker, task)

    with (
        tempfile.TemporaryDirectory() as data_dir,
        patch.object(YoloPersonTracker, "track_people", counted_track_people),
        patch.object(CameraProcessingManager, "_wait_for_latest_frame", timed_hand_off),
        patch.object(CameraProcessingManager, "__init__", instrument_manager),
        patch.object(CameraProcessingManager, "_record_completed_frame_locked", timed_completion),
        patch("app.camera.capture_worker.open_capture", open_capture),
        patch("app.camera.camera_manager.validate_stream", lambda url: (True, "ok")),
        patch.object(
            AsyncReIdWorker,
            "_execute",
            delayed_reid if workload == "queue-pressure" else execute_reid,
        ),
    ):
        registry = CameraPipelineRegistry(data_dir)
        registry.bind_enterprise("benchmark", "Benchmark")
        requests = [_start_request(index + 1, profile, workload) for index in range(cameras)]
        registry.replace_camera_profiles(
            [_profile(index + 1, request) for index, request in enumerate(requests)]
        )
        for request in requests:
            registry.request_start(request)

        stop_viewers = threading.Event()
        # ``viewers`` raw preview clients on every camera.
        viewer_threads = [
            threading.Thread(target=_viewer, args=(registry, index + 1, stop_viewers), daemon=True)
            for index in range(cameras)
            for _ in range(viewers)
        ]
        for thread in viewer_threads:
            thread.start()
        try:
            time.sleep(warmup)
            start_cpu, start_wall = _cpu_seconds(), time.monotonic()
            start_capture_cpu = _capture_thread_cpu_seconds()
            start_readers = _reader_thread_ids()
            initial_outcomes = outcomes(registry)
            counting["on"] = True
            first = {c["camera_id"]: c for c in registry.camera_states()["cameras"]}
            samples: dict[int, dict[str, list[float]]] = {
                camera_id: {"frame_age_ms": [], "processed_stale_ms": []} for camera_id in first
            }
            area_polls: dict[int, Counter[str]] = {
                camera_id: Counter() for camera_id in range(1, cameras + 1)
            }
            rss: list[float] = []
            stop_at = start_wall + duration
            next_health_poll = start_wall + 1.0
            next_area_poll = (
                start_wall + AREA_POLL_SECONDS if workload == "open-space" else float("inf")
            )
            while (now := time.monotonic()) < stop_at:
                time.sleep(max(0.0, min(next_health_poll, next_area_poll, stop_at) - now))
                now = time.monotonic()
                if now >= next_area_poll:
                    for camera_id, counts in area_polls.items():
                        pipeline = registry.pipeline(camera_id)
                        area = pipeline.area_state() if pipeline is not None else None
                        counts["total"] += 1
                        counts["available"] += bool(area and area["available"])
                        counts["presence_none"] += area is None or area["presence"] is None
                    next_area_poll = now + AREA_POLL_SECONDS
                if now < next_health_poll:
                    continue
                next_health_poll = now + 1.0
                rss.append(_rss_mb())
                for camera in registry.camera_states()["cameras"]:
                    health = camera["health"]
                    record = samples.setdefault(
                        camera["camera_id"], {"frame_age_ms": [], "processed_stale_ms": []}
                    )
                    for key, field in (
                        ("frame_age_ms", "processing_frame_age_ms"),
                        ("processed_stale_ms", "processed_frame_stale_ms"),
                    ):
                        if isinstance(health.get(field), (int, float)):
                            record[key].append(float(health[field]))
            elapsed = time.monotonic() - start_wall
            cpu = _cpu_seconds() - start_cpu
            capture_cpu = _capture_thread_cpu_seconds() - start_capture_cpu
            end_readers = _reader_thread_ids()
            counting["on"] = False
            final_outcomes = outcomes(registry)
            trackers = {
                camera_id: id(pipeline._tracker)
                for camera_id in last_ids(registry)
                if (pipeline := registry.pipeline(camera_id)) is not None
            }
            last = {c["camera_id"]: c for c in registry.camera_states()["cameras"]}
        finally:
            stop_viewers.set()
            registry.close()

    per_camera = []
    for camera_id, state in sorted(last.items()):
        health = state["health"]
        area = state.get("area") or {}
        record = samples.get(camera_id, {"frame_age_ms": [], "processed_stale_ms": []})
        polls = area_polls[camera_id]
        completed = completion_times.get(camera_id, [])
        per_camera.append(
            {
                "camera_id": camera_id,
                "status": state["counts"]["status"],
                "profile": health.get("effective_processing_profile"),
                "runtime": health.get("selected_runtime"),
                # Frames actually analysed per second in the window (robust across versions).
                "analysed_fps": analysed.get(trackers.get(camera_id, -1), 0) / elapsed
                if elapsed > 0
                else None,
                "analytics_fps": health.get("analytics_fps"),
                "analysed_interval_ms": interval_summary(completed),
                "analysed_interval_samples_ms": [
                    round((later - earlier) * 1000)
                    for earlier, later in zip(completed, completed[1:], strict=False)
                ],
                "reid_outcomes": {
                    head: {
                        key: value - initial_outcomes.get(camera_id, {}).get(head, {}).get(key, 0)
                        for key, value in counters.items()
                    }
                    for head, counters in final_outcomes.get(camera_id, {}).items()
                },
                "detector_p50_ms": health.get("detector_p50_ms"),
                "detector_p95_ms": health.get("detector_p95_ms"),
                # One sample per frame handed to analysis in the window, on every version.
                "frame_age_p50_ms": _percentile(ages.get(camera_id, []), 0.5),
                "frame_age_p95_ms": _percentile(ages.get(camera_id, []), 0.95),
                "frames_handed_off": len(ages.get(camera_id, [])),
                # The service's own count (newer versions), to cross-check the detector hook.
                "service_frames_analysed": health.get("frames_analysed"),
                "detector_lock_wait_p50_ms": health.get("detector_lock_wait_p50_ms"),
                "detector_inference_p50_ms": health.get("detector_inference_p50_ms"),
                "reid_tasks_dropped": health.get("reid_tasks_dropped"),
                "quality_reid_tasks_dropped": health.get("quality_reid_tasks_dropped"),
                "entries": state["counts"].get("entry"),
                "exits": state["counts"].get("exit"),
                "zone_presence": area.get("presence"),
                "zone_availability": {
                    "polls": polls["total"],
                    "available_share": polls["available"] / polls["total"],
                    "presence_none_share": polls["presence_none"] / polls["total"],
                }
                if polls["total"]
                else None,
            }
        )
    fps = [camera["analysed_fps"] or 0.0 for camera in per_camera]
    # The run measures the requested camera count only if every camera ran for the whole
    # window, analysed frames in it, and kept the same capture thread (no reconnect).
    expected = set(range(1, cameras + 1))
    invalid_reasons = []
    if {
        camera_id for camera_id, state in first.items() if state["counts"]["status"] == "running"
    } != expected:
        invalid_reasons.append("not every camera was running when the window opened")
    if {camera["camera_id"] for camera in per_camera if camera["status"] == "running"} != expected:
        invalid_reasons.append("not every camera was running when the window closed")
    if any((camera["analysed_fps"] or 0) <= 0 for camera in per_camera):
        invalid_reasons.append("a camera analysed no frames in the window")
    if workload != "doorway" and any(not state.get("area") for state in last.values()):
        invalid_reasons.append("a camera did not start in Open Space mode")
    if len(start_readers) != cameras or start_readers != end_readers:
        invalid_reasons.append("capture threads changed in the window")
    # A reconnect inside the same capture thread starts a new stream generation.
    if any(
        first[camera_id]["health"].get("stream_generation")
        != last[camera_id]["health"].get("stream_generation")
        for camera_id in expected & first.keys() & last.keys()
    ):
        invalid_reasons.append("a camera reconnected in the window")
    return {
        "workload": workload,
        "cameras": cameras,
        "viewers_per_camera": viewers,
        "capture_threads_cpu_percent_of_one_core": round(100 * capture_cpu / elapsed, 1)
        if elapsed
        else None,
        "profile": profile,
        "warmup_seconds": warmup,
        "duration_seconds": round(elapsed, 1),
        "process_cpu_percent_of_one_core": round(100 * cpu / elapsed, 1) if elapsed else None,
        "rss_mb_median": round(median(rss), 1) if rss else None,
        "rss_mb_max": round(max(rss), 1) if rss else None,
        "aggregate_analysed_fps": round(sum(fps), 2),
        "measurement_valid": not invalid_reasons,
        "invalid_reasons": invalid_reasons,
        "per_camera_fps_spread": round(max(fps) - min(fps), 2) if fps else None,
        "per_camera": per_camera,
    }


def main() -> None:
    parser = argparse.ArgumentParser(description=(__doc__ or "").split("\n", 1)[0])
    parser.add_argument("--clips", nargs="+", required=True)
    parser.add_argument("--cameras", nargs="+", type=int, default=[1, 2, 4])
    parser.add_argument("--viewers", nargs="+", type=int, default=[0])
    parser.add_argument("--profile", default="auto")
    parser.add_argument(
        "--workloads",
        nargs="+",
        choices=["doorway", "open-space", "queue-pressure"],
        default=["doorway"],
    )
    parser.add_argument("--warmup", type=float, default=30.0)
    parser.add_argument("--duration", type=float, default=120.0)
    parser.add_argument("--output", type=Path)
    args = parser.parse_args()
    for clip in args.clips:
        if not Path(clip).is_file():
            parser.error(f"Clip not found: {clip}")

    results = []
    for workload in args.workloads:
        for cameras in args.cameras:
            for viewers in args.viewers:
                result = run_scenario(
                    args.clips, cameras, args.profile, args.warmup, args.duration, viewers, workload
                )
                results.append(result)
                print(json.dumps(result), flush=True)
    report = {
        "host_cpu_count": os.cpu_count(),
        "clips": args.clips,
        "results": results,
    }
    if args.output:
        args.output.write_text(json.dumps(report, indent=2))


if __name__ == "__main__":
    main()
