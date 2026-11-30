# Environment and Baseline

Baseline commit `ff2ef017` on `ml-service-improvements`. All numbers below were
measured on this host. Timing runs were made with no audit agent running unless
noted. Scripts are kept outside Git in the session scratchpad
(`bench/*.py`); their commands are listed so they can be recreated.

## Host and runtimes

| Item | Value |
| --- | --- |
| OS | Linux Mint 22.3, kernel 7.0.0-43-generic, x86_64 |
| CPU | Intel Core i7-7600U, 2 cores / 4 threads, 2.8 GHz |
| RAM | 15 GiB (+2 GiB swap) |
| GPU | Intel HD Graphics 620; no NVIDIA GPU; OpenVINO devices: `['CPU']` |
| Python (ML venv) | 3.14.5 via `uv` (requires >= 3.12) |
| Node / npm | 24.22.3 / 11.19.1 |
| torch / torchvision | 2.13.0+cpu / 0.28.0+cpu (torch uses 2 threads) |
| OpenVINO / ONNX Runtime | 2026.2.0 / 1.26.0 (`CPUExecutionProvider`) |
| Ultralytics / OpenCV | 8.4.60 / 4.13.0.92 |
| Clips | `cctv-dense-doorway-60s.mp4` and `cctv-controlled-occlusion-40s.mp4`, both 1920x1080 at 19.9 fps |

Not measurable here: CUDA, TensorRT, FP16, VRAM, GPU utilization, Windows, real
RTSP cameras, the packaged app on a target computer.

## Performance profiles on this host

`Auto` selects **Compatibility** (OpenVINO available, no CUDA).

Detector plus tracker latency, one camera, 35 real frames from the dense doorway
clip after 5 discarded, with the camera's processing width
(`bench/detector_latency_bench.py`):

| Profile | Model | Runtime | Warmup | p50 | p95 | Max FPS (all cameras together) | Profile target FPS |
| --- | --- | --- | --- | --- | --- | --- | --- |
| Emergency / Low Power | yolo11n@480 | OpenVINO | 3.5 s | 101.9 ms | 115.1 ms | 9.8 | 7 |
| Compatibility | yolo11n@640 | OpenVINO | 1.0 s | 166.3 ms | 206.3 ms | 6.0 | 9 |
| Balanced | yolo11s@640 | OpenVINO | 1.9 s | 466.0 ms | 615.7 ms | 2.1 | 12 |
| High Accuracy | yolo11m@640 | OpenVINO | 5.3 s | 1,406.8 ms | 1,533.3 ms | 0.7 | 12 |

All cameras share one inference lock, so per-camera analytics FPS is roughly the
max FPS divided by the number of running cameras. With Compatibility, that is
about 3 fps each for two cameras and about 1.5 fps each for four.

## Memory per camera (model sets after warmup)

`bench/model_memory_bench.py <profile> both`: detector plus fast and quality
ReID per camera, as `CameraProcessingManager` builds them. Process RSS. Imports
alone are 251 MB.

| Profile | 1 camera | 2 | 3 | 4 | Per extra camera |
| --- | --- | --- | --- | --- | --- |
| Compatibility | 580 MB | 670 MB | 760 MB | 850 MB | about 90 MB |
| Balanced | 647 MB | 802 MB | 958 MB | 1,114 MB | about 155 MB |

Measured while the Codex audit was running. RSS is not timing-sensitive, but
treat it as approximate.

## Live occupancy checkpoint cost

`bench/rebuild_day_bench.py`: synthetic day in a temporary database; one
`checkpoint_occupancy` call, which the service makes every second. Measured with
the Codex audit running concurrently, so treat it as an upper bound; re-measured
in Round 2 under idle conditions.

| Observations / intervals today | Median | p95 |
| --- | --- | --- |
| 100 / 100 | 11.5 ms | 13.8 ms |
| 1,000 / 1,000 | 71.0 ms | 166.2 ms |
| 4,000 / 4,000 | 255.9 ms | 270.2 ms |
| 10,000 / 10,000 | 670.5 ms | 891.1 ms |

## Capture cost

`bench/capture_cost_bench.py <clip> 960`: CPU time per frame on the 1080p20
clip, 300 frames (Codex audit running).

| Mode | CPU per frame | At 20 fps |
| --- | --- | --- |
| `read()` + resize to 960 (current) | 26.8 ms | 53% of one core |
| `grab()` only | 15.2 ms | 30% of one core |

## Counting regression reference (not accuracy)

Ground-truth labels are unfilled templates, so these are **consistency**
references, not error rates. Replays reuse the cached Balanced detections, so the
counting and identity logic is compared on identical tracks.

Command form: `PYTHONPATH=. uv run python -m scripts.replay_tracking --video
evaluation/clips/<clip>.mp4 --profile balanced --reid <off|fast> --sample-fps
<3|5> --detections-cache evaluation/cache/<cache>.jsonl --output ... --summary-output ...`

| Clip (sample fps) | ReID | Entries | Exits | Final occupancy | Stable tracks | Identity splits / stitches |
| --- | --- | --- | --- | --- | --- | --- |
| Dense doorway (3) | off | 13 | 12 | 3 | 28 | 2 / 61 |
| Dense doorway (3) | fast | 14 | 13 | 4 | 26 | 19 / 84 |
| Controlled occlusion (5) | off | 6 | 7 | 4 | 25 | 0 / 22 |
| Controlled occlusion (5) | fast | 6 | 7 | 4 | 20 | 11 / 40 |

Entry, exit and occupancy match the archived results in `evaluation/results/`.
Fast-ReID identity splits differ slightly from the archive (19 against 16 on the
doorway), so identity counters are not bit-stable between runs.

## Automated checks at baseline

| Area | Command | Result |
| --- | --- | --- |
| ML service | `uv run ruff check .` | pass |
| ML service | `uv run ruff format --check .` | pass (155 files) |
| ML service | `uv run mypy .` | pass (155 files) |
| ML service | `uv run pyright` | pass |
| ML service | `uv run pytest -q` | 499 passed, 37 subtests passed |
| Desktop | `npm run type` | pass |
| Desktop | `npm run lint` | pass |
| Desktop | `npm test` | 85 files, 462 tests passed |

Playwright and Electron suites have not been run yet. They run before any pull
request, and the targeted specs run when screens change.

## Not measured, with reproducible procedure

- Multi-camera paced streams (1, 2 and 4) with per-camera FPS, frame age and lock
  wait: needs a paced source (for example `ffmpeg -re` to a local RTSP or UDP
  endpoint) and per-camera telemetry that separates lock wait from inference
  (CX-ML-007).
- Long-running memory growth and a run across midnight Asia/Manila.
- Desktop startup, renderer memory and IPC cost.

## Round 0: paced multi-camera baseline (live pipeline)

Harness: `ml-service/scripts/benchmark_live_pipeline.py`. It runs the real registry, capture,
detection, tracking, ReID, SQLite and summary loop in-process. Each camera decodes
`cctv-dense-doorway-60s.mp4` (1920x1080, 19.9 fps) in real time and loops it. Settings: Auto
profile (Compatibility, yolo11n@640, OpenVINO on this host), 20 s warmup, 60 s window, no
preview viewer.

**Original baseline** = `ff2ef017` in a detached scratch worktree, using the same harness
file. **Current** = the working tree after Round 1. Runs were sequential with the CPU otherwise
idle. Three runs each for 1 and 4 cameras, alternating trees; one run for 2 cameras.

| Cameras | Tree | Analysed fps per camera (runs) | Detector p50 incl. lock wait | Process CPU (% of one core) | RSS median |
| --- | --- | --- | --- | --- | --- |
| 1 | original | 5.28 / 5.12 / 5.52 | 164–170 ms | 320–331% | 698–722 MB |
| 1 | current | 3.86 / 5.42 / 4.43 | 159–217 ms | 288–332% | 694–701 MB |
| 2 | original | 2.00, 2.00 | 450 ms | 358% | 1,055 MB |
| 2 | current | 2.01, 2.01 | 451–464 ms | 357% | 1,045 MB |
| 4 | original | about 0.39 / 0.30 / 0.44 | 2.4–2.9 s | 315–384% | 1,350–1,439 MB |
| 4 | current | about 0.43 / 0.44 / 0.42 | 2.2–2.6 s | 384–388% | 1,364–1,582 MB |

What the table shows:

- **Run-to-run variance is large** on this laptop (likely thermal throttling). The 1-camera
  ranges overlap, the detector p50 is unchanged, and the current tree's best run (5.42) exceeds
  two of the original's three. There is no detectable Round 1 regression within that variance.
- **This host saturates at 2 to 4 cameras.** Four 1080p20 cameras on Compatibility get about
  0.4 analysed fps each. Each detection waits about 2.4 s for the shared inference lock,
  because each call takes about 160–250 ms while decoding contends for the same cores.
  Analysed rates this low are below anything the evaluation replays covered (3 and 5 fps).
- No ReID tasks were dropped. Frame age at analysis stayed under 120 ms (p95), so the limit is
  detection throughput, not stale frames.
- One 1080p20 camera already uses about 3.3 logical CPUs: OpenVINO LATENCY mode uses all
  threads, plus decode and ReID.
