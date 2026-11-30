# Final Before-and-After Benchmarks

**Original baseline:** `ff2ef017` (= `origin/new-ui`), run from a detached scratch worktree
with the same model files and the same harness file.
**Final:** the `ml-service-improvements` working tree after Rounds 1 and 2.
**Host:** i7-7600U (2 cores / 4 threads), 15 GiB, Intel HD 620, no NVIDIA GPU, Linux Mint 22.3.
Auto selects **Compatibility** (yolo11n@640, OpenVINO CPU).

All timing runs were sequential (baseline, then final) with no other workload. Runs taken
while a browser loaded the machine were discarded (see `00-workflow-state.md`).

**Caveat on repeatability:** run-to-run variance on this laptop is large, about ±25% in
analysed fps, and it drifts downward during long sessions (thermal). The baseline's own
1-camera rate fell from 5.22–5.52 fps early in the evening to about 4.0 fps after 30 minutes of
continuous benchmarking. Differences smaller than that are not claimed.

## Method

`ml-service/scripts/benchmark_live_pipeline.py` runs the real pipeline in-process: registry,
capture, detection, tracking, ReID, SQLite and summary loop. Each camera decodes the
1920x1080, 19.9 fps clip `cctv-dense-doorway-60s.mp4` in real time and loops it. It records:

- **Analysed fps:** detector calls completed per second in the window, per camera. The run is
  marked invalid if a running camera recorded none.
- **Frame age:** the frame's stored timestamp to hand-off to analysis, one sample per frame
  handed off in the window. A frame handed off just before the window closes is included even
  if its detection finishes after it (FIN-CX-008). **The timestamp's origin differs between versions** (FIN-CX-004). The baseline stamps
  a frame when it is published, after the resize. The final version stamps it right after
  decode, before the resize and the publication lock. Final ages therefore include work that
  baseline ages leave out, so the comparison is biased against the final version. Where a final
  age is at or below the baseline's in these runs, the origin change did not cause it. Where it
  is above, part of the gap is the origin shift. Its size was not measured, and no
  matched-origin re-measurement was made.
- **Capture-thread CPU:** reader threads, from `/proc`.
- **Process CPU and RSS:** the whole process.
- **Detector p50:** includes waiting for the shared detector.

Each run has a 20 s warmup and a 60 s window.

**Validity.** A run counted as valid only if every running camera recorded detector calls. The
published rows show a non-zero rate for every requested camera, but that rule could not detect a
camera that failed or reconnected (FIN-CX-005). The harness now also requires:

- at least one camera;
- every requested camera to be running at both edges of the window;
- every camera to analyse frames;
- the capture threads to be unchanged;
- each camera's stream generation to be unchanged, which catches a reconnect inside the same
  thread (FIN-CX-007).

It reports the reasons when a run is invalid. The published rows were taken with the earlier
rule and were not re-run.

## Live pipeline, no preview open (unattended monitoring)

| Cameras | Version | Analysed fps / camera | Capture threads CPU | Process CPU | RSS | Frame age p50 / p95 | Detector p50 incl. wait |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 1 | baseline | 5.22 | 32.1% | 329.9% | 697 MB | 21 / 51 ms | 172 ms |
| 1 | final | 5.21 | **6.4%** | **278.0%** | 690 MB | **9 / 14 ms** | 141 ms |
| 2 | baseline | 2.07, 2.07 | 64.8% | 361.9% | 1,032 MB | 24–25 / 48–52 ms | 431–437 ms |
| 2 | final | **2.72, 2.71** | **10.2%** | 331.3% | **945 MB** | 21–22 / 38–41 ms | 280–287 ms |
| 4 | baseline | 0.42–0.43 | 122.6% | 381.1% | 1,599 MB | 19–38 / 51–93 ms | 2.34–2.52 s |
| 4 | final | **0.93–0.94** | **8.8%** | 366.1% | **1,243 MB** | 21–28 / 49–57 ms | **0.93–0.96 s** |

| Metric | 1 camera | 2 cameras | 4 cameras |
| --- | --- | --- | --- |
| Analysed fps per camera | unchanged (5.22 → 5.21) | +31% (2.07 → 2.72) | **+119%** (0.43 → 0.94) |
| Capture-thread CPU | −80% (32.1 → 6.4) | −84% (64.8 → 10.2) | −93% (122.6 → 8.8) |
| Process RSS | −7 MB | −87 MB | −356 MB |
| Frame age p95 | 51 → 14 ms | ~50 → ~40 ms | ~68 → ~54 ms |

Interpretation:

- Converting only the frames analysis or a viewer needs (2B) frees about 0.25 cores per
  1080p20 camera. On this CPU that time goes to detection: four cameras now each analyse
  about one frame per second instead of one every 2.4 s.
- With one camera the detector was not CPU-starved, so the rate is unchanged and the saving
  shows as lower process CPU (−52 points).
- The plan's 2B target (capture CPU at least 25% lower at a matched rate, frame age no worse
  than baseline plus one frame interval) is met in every unattended scenario. Frame age is lower
  even though the final version's timestamp starts earlier (see Method).
- The two-camera gain (+31%) is close to this host's run-to-run variation (about ±25%). Treat it
  as directional. The four-camera gain (+119%) is well outside it.
- **Analysed fps is not counting accuracy.** No accuracy claim is made (no labelled ground
  truth; see `12-final-report.md`).

## Live pipeline, raw preview open (an operator watching one camera)

A viewer needs every frame, so capture converts every frame, as the baseline always did.

| Version | Viewers | Analysed fps | Capture threads CPU | Frame age p50 / p95 |
| --- | --- | --- | --- | --- |
| baseline (early run) | 1 / 2 | 5.28 / 5.11 | 31.8% / 36.9% | 23 / 50, 24 / 49 ms |
| final, before the cadence fix | 1 / 2 | 5.70 / 5.80 | 16.3% / 16.0% | 67 / 114, 68 / 110 ms |
| final, after the cadence fix | 1 / 2 | 4.11 / 3.98 | 33.8% / 33.8% | 42 / 79, 45 / 75 ms |
| interleaved pair 1, baseline vs final | 1 | 4.05 vs 4.13 | 34.1% vs 34.1% | 22 / 54 vs 38 / 70 ms |
| interleaved pair 2, baseline vs final | 1 | 4.03 vs **2.58** | 34.3% vs 31.6% | 21 / 48 vs 49 / 90 ms |

- The first final run converted only every other frame for the viewer: its timer was measured
  from publish time, 10 ms after the grab. That is fixed by comparing grab to grab, with a
  regression test.
- With a viewer open, frame age is about 15–25 ms higher than baseline at p50. Part of that is
  the different timestamp origin (see Method), so the viewer-open difference cannot all be put
  down to queuing. It is within the plan's acceptance (baseline plus one 50 ms source interval
  at p50 and p95).
- With a viewer open, capture-thread CPU is about the same as baseline, because the viewer needs
  every frame converted. The plan's capture-CPU target (at least 25% lower) is met only for
  unattended monitoring.
- **Unverified:** one final run with a viewer analysed only 2.58 fps at 251% process CPU. The
  baseline run just before it gave 4.03, and the previous pair was equal (4.05 vs 4.13). It
  was taken late in a long thermal-throttling session and is not reproduced. Recheck the
  viewer-open rate on target hardware.

## Model memory per camera

`model_memory_bench.py <profile> both`: detector plus fast and quality ReID per camera, with
the RSS after warmup. Shared ReID sessions (2C) remove the duplicate ReID weights.

| Profile | Version | 1 camera | 2 | 3 | 4 | Per extra camera |
| --- | --- | --- | --- | --- | --- | --- |
| Compatibility | baseline | 580 MB | 670 MB | 759 MB | 849 MB | about 90 MB |
| Compatibility | final | 580 MB | 658 MB | 717 MB | 775 MB | **about 65 MB** |
| Balanced | baseline | 646 MB | 802 MB | 958 MB | 1,114 MB | about 156 MB |
| Balanced | final | 647 MB | 790 MB | 915 MB | 1,040 MB | **about 131 MB** |

Four Balanced cameras use 74 MB less, and four Compatibility cameras 74 MB less, from model
sharing alone. The larger live-pipeline RSS drop with four cameras (356 MB) also includes fewer
converted frames in flight.

## Occupancy checkpoint (runs every second)

`bench/rebuild_day_bench.py`. The baseline was measured with the Codex audit running
concurrently, so its figures are an upper bound. The final run had a lightly loaded CPU. The
exact speedup is therefore not claimed. The structural change is what matters: the checkpoint
no longer rebuilds the day, and its cost stays flat as rows grow. Writer wait times and report
read latency under load were not measured.

| Observations / intervals today | Baseline median | Final median |
| --- | --- | --- |
| 100 / 100 | 11.5 ms | 4.7 ms |
| 1,000 / 1,000 | 71.0 ms | 4.8 ms |
| 4,000 / 4,000 | 255.9 ms | 4.6 ms |
| 10,000 / 10,000 | 670.5 ms | **5.2 ms** |

The day rebuild still exists. It runs when a day's observations change, and at most every
15 s for interval-only changes. Codex measured one synthetic rebuild (6,000 observations,
12,000 intervals) holding the SQLite writer for about 483 ms. Before, that cost was paid every
second.

## Single-camera detector latency (Phase 0)

Unchanged by this work (no model or runtime changes): Emergency 102 ms, Compatibility 166 ms,
Balanced 466 ms, High Accuracy 1,407 ms (p50, OpenVINO CPU). See `01-environment-and-baseline.md`.

## Counting regression (fixed detections)

The four replays give identical entries, exits and final occupancy before and after
(13/12/3, 14/13/4, 6/7/4, 6/7/4). This is consistency, not accuracy.

## Not measured

- **Hardware:** NVIDIA, CUDA, VRAM, and GPU utilization (no NVIDIA GPU).
- **Other environments:** Windows, real RTSP cameras, sub-stream resolutions.
- **Long-running behaviour:** multi-hour memory growth, and a live run across midnight.
- **Desktop app:** startup, renderer memory, and IPC cost.
- **Counting accuracy:** the ground-truth labels are empty.
