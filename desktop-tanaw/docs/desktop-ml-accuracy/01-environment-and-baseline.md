# Environment and Baseline at START

`START` = `1962487c206a8a94e0c34ad6d2a2302f6c15b132` on `desktop-ml-improvements`, measured
2026-11-26 before any change in this cycle.

## Environment

| Item | Value |
| --- | --- |
| Host | Intel Core i7-7600U (2 cores / 4 threads), 15 GiB RAM, Intel HD 620, no NVIDIA GPU |
| OS | Linux Mint 22.3, kernel 7.0.0-43-generic |
| Python (ML venv) | 3.14.5, uv 0.11.17 |
| Node / npm | 24.22.3 / 11.19.1 |
| ML libraries | torch 2.13.0+cpu, OpenVINO 2026.2.0, ONNX Runtime 1.26.0 (CPU EP), OpenCV 4.13.0, NumPy 2.4.6, Ultralytics 8.4.60 |
| Auto profile on this host | `compatibility`: yolo11n @ 640, OpenVINO (CPU), ByteTrack, target 9 fps |
| Other profiles | emergency yolo11n@480 (7 fps target), balanced yolo11s@640 (12), high_accuracy yolo11m@640 (12) |

CUDA and OpenVINO iGPU paths can't be measured on this host.

## Ground truth

`evaluation/ground-truth/*/labels.template.json` exist for both clips, with every `source_people`
value `null` (38 and 69 tracks). **E3 is unavailable.** No accuracy figure in this cycle can be
claimed as measured until a person fills in labels.

## Fast gates at START

| Area | Command | Result |
| --- | --- | --- |
| ML service | `uv run ruff check .` | pass |
| ML service | `uv run ruff format --check .` | pass |
| ML service | `uv run mypy .` | pass (165 files) |
| ML service | `uv run pyright` | 0 errors |
| ML service | `uv run pytest -q` | 571 passed, 37 subtests passed |
| Desktop | `npm run type` | pass |
| Desktop | `npm run lint` | pass |
| Desktop | `npm test` | 85 files, 502 tests passed |

The E2E suites were last run green at the end of the previous cycle (68 browser, 7 Electron).
They're re-run before hand-over.

## Replays on cached detections (consistency references, not accuracy)

Commands: `ml-service`, `PYTHONPATH=. uv run python -m scripts.<script>`, with outputs in the
session scratchpad (`baseline/replays/`, script `scripts/run_replays.sh`). The ReID replays use
**synchronous** workers (the CX-ML-011 caveat). A bounded-queue mode doesn't exist yet (Batch A).

### `replay_tracking` (Entry/Exit, default centre line)

| Clip (cache rate) | ReID | Entries | Exits | Final occupancy | Stable tracks | Source tracks | Identity splits / stitches |
| --- | --- | --- | --- | --- | --- | --- | --- |
| Dense doorway (2.85 fps) | off | 13 | 12 | 3 | 28 | 69 | 2 / 61 |
| Dense doorway (2.85 fps) | fast | 14 | 13 | 4 | 26 | 69 | 19 / 84 |
| Dense doorway (2.85 fps) | fast (repeat) | 14 | 13 | 4 | 26 | 69 | 19 / 84 |
| Dense doorway (2.85 fps) | quality | 14 | 13 | 4 | 26 | 69 | 19 / 84 |
| Controlled occlusion (4.98 fps) | off | 6 | 7 | 4 | 25 | 38 | 0 / 22 |
| Controlled occlusion (4.98 fps) | fast | 6 | 7 | 4 | 20 | 38 | 11 / 40 |
| Controlled occlusion (4.98 fps) | quality | 6 | 7 | 4 | 20 | 38 | 12 / 41 |

Entries, exits and occupancy match the previous cycle's references exactly. The repeated fast
run was identical.

### `replay_open_space` (two zones: full frame, and centre box x 0.25–0.75, y 0.25–0.9)

| Clip | Zone | Visits | Completed / incomplete / excluded | Qualified |
| --- | --- | --- | --- | --- |
| Dense doorway | full | 44 | 0 / 37 / 7 | 37 |
| Dense doorway | centre | 24 | 1 / 18 / 5 | 19 |
| Controlled occlusion | full | 27 | 0 / 25 / 2 | 25 |
| Controlled occlusion | centre | 11 | 1 / 9 / 1 | 10 |

### `evaluate_unique_visitors` (Open Space unique-visitor pipeline, synchronous ReID)

| Clip | ReID | Source tracks | Physical tracks | Qualified zone tracks | Unidentified | Predicted unique |
| --- | --- | --- | --- | --- | --- | --- |
| Dense doorway | fast | 69 | 38 | 26 | 0 | 21 |
| Dense doorway | quality | 69 | 38 | 26 | 0 | 22 |
| Controlled occlusion | fast | 38 | 31 | 21 | 1 | 17 |
| Controlled occlusion | quality | 38 | 31 | 21 | 1 | 18 |

`evaluate_tracking` needs labelled ground-truth JSONL, so it can't run (no labels).

## Cadence probe (numeric, real tracker on cached boxes)

These are not part of the product's replays. See `02-claude-architecture-review.md`
CL-ACC-001. The live system analyses each camera at about 0.9–1 fps with 4 cameras (previous
cycle), while every replay above runs at 2.85–4.98 fps.

Share of confident boxes (≥ 0.35) returned as tracks by the real Ultralytics tracker with
TANAW's configs:

| Cache | Tracker | Cache rate | ~1 fps | ~0.5 fps |
| --- | --- | --- | --- | --- |
| Controlled occlusion | ByteTrack | 97% | 87% | 72% |
| Dense doorway | ByteTrack | 94% | 85% | 78% |
| Walking crowd (gettyimages, high_accuracy) | ByteTrack | 84% | 47% | 38% |

## Live pipeline benchmark at START

`PYTHONPATH=. uv run python -m scripts.benchmark_live_pipeline --clips
evaluation/clips/cctv-dense-doorway-60s.mp4 --cameras 1 4 --warmup 20 --duration 60`.
Auto profile (Compatibility, yolo11n@640, OpenVINO CPU), no viewer, idle CPU (no delegate
running). Both runs were valid.

| Cameras | Analysed fps per camera | Detector p50 incl. wait | Lock wait p50 | Inference p50 | Process CPU | RSS median | Frame age p50 / p95 | ReID drops |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 1 | 4.95 | 138 ms | 0.02 ms | 138 ms | 270% | 691 MB | 9 / 18 ms | 0 / 0 |
| 4 | 0.92–0.94 | 978–1,007 ms | 692–740 ms | 244–262 ms | 361% | 1,233 MB | 23–28 / 44–54 ms | 0 / 0 |

These match the previous cycle's final figures (5.21 and 0.93–0.94 fps). G5 compares against
this table (more than 10% worse in analysed fps, CPU or memory requires approval).

The harness doesn't report stale ReID results (CL-ACC-004). Batch A adds that.

Side observation (not accuracy): in the 4-camera run, every camera decodes the same looped clip
but reports different counts (entries/exits 3/0, 3/1, 2/1, 2/0). The single camera reported 3/6.
The phases of the clip differ between cameras, so this proves nothing alone. It is consistent
with counting that is sensitive to which frames get analysed at ~1 fps (CL-ACC-001).

## Batch A1 baselines

**E2.** The results measure counting and association behaviour with START production
policies. Human-verified labels were unavailable. Full numeric reports are under
`ml-service/evaluation/results/accuracy-baseline/`.

### Post-association replay proxy

The doorway columns show entries/exits/final occupancy. The legacy column reproduces
the historical counter with `--legacy-remapping`. The live-path columns use the
establishment's business-day balance. Unique visitor counts use the live gallery. Both
ReID heads used 171 dense-doorway samples and 200 controlled-occlusion samples. The legacy fast repeat reproduced 14/13/4 on 171 samples.

| Clip | ReID | Legacy | Live path, sync | Live path, bounded | Doorway unique, sync / bounded |
| --- | --- | ---: | ---: | ---: | ---: |
| Dense doorway | off | 13/12/3 | 14/12/4 | — | 11 / — |
| Dense doorway | fast | 14/13/4 | 14/12/4 | 14/12/4 | 8 / 10 |
| Dense doorway | quality | 14/13/4 | 14/12/4 | 14/12/4 | 10 / 11 |
| Controlled occlusion | off | 6/7/4 | 6/7/4 | — | 6 / — |
| Controlled occlusion | fast | 6/7/4 | 6/7/4 | 6/7/4 | 5 / 4 |
| Controlled occlusion | quality | 6/7/4 | 6/7/4 | 6/7/4 | 5 / 5 |

The Open Space unique evaluator uses the live manager. The standalone historical
Open Space proxy reproduced 44/24 visits for the dense-doorway clip and 27/11 for
controlled occlusion (full/centre zones). The label-dependent `evaluate_tracking`
replay requires a verified frame truth file.

| Clip | ReID | Original unique | Sync unique | Bounded unique | Sync / bounded qualified zone tracks |
| --- | --- | ---: | ---: | ---: | ---: |
| Dense doorway | fast | 21 | 21 | 24 | 26 / 26 |
| Dense doorway | quality | 22 | 22 | 24 | 26 / 26 |
| Controlled occlusion | fast | 17 | 17 | 18 | 21 / 21 |
| Controlled occlusion | quality | 18 | 18 | 18 | 21 / 21 |

The bounded schedule uses 0.20 s fast latency, 0.45 s quality latency, 8 and 4 waiting
slots, and a 0.50 s final drain. The JSON reports record per-head admission and sample
outcomes, actual interval p50/p95/max, and source indexes.

### Pre-association cadence replay

Both Balanced OpenVINO caches recorded person-class boxes above 0.08 every second
source frame at 19.9167 source fps. The dense clip contributed 598 records, and the
occlusion clip contributed 399. The regular matrix used 32 runs with ReID off and
phases of 0 and 0.5 of each period. Phase values in each pair are listed in that order.
Doorway values are entries/exits/occupancy. Zone values are visits/final presence/peak
presence. The counting ROI spans the frame and the Open Space zone is inset by 2%.
Tracked share is the portion of boxes at ≥0.35 returned with a tracker ID.

| Clip | Tracker | fps | Doorway by phase | Zone by phase | Tracked share by phase |
| --- | --- | ---: | --- | --- | --- |
| Dense doorway | bytetrack | 5 | 14/14/5 · 12/13/4 | 52/9/14 · 51/9/14 | 94.4% · 94.4% |
| Dense doorway | botsort | 5 | 14/15/6 · 13/13/5 | 49/10/13 · 50/9/14 | 95.2% · 94.8% |
| Dense doorway | bytetrack | 3 | 9/8/2 · 10/13/2 | 51/9/12 · 49/8/13 | 91.9% · 91.4% |
| Dense doorway | botsort | 3 | 9/9/3 · 13/13/3 | 45/8/13 · 46/8/13 | 92.3% · 92.4% |
| Dense doorway | bytetrack | 1 | 6/8/0 · 7/8/0 | 55/10/11 · 55/8/11 | 81.2% · 84.7% |
| Dense doorway | botsort | 1 | 5/7/0 · 7/8/0 | 59/10/11 · 53/9/11 | 82.2% · 83.9% |
| Dense doorway | bytetrack | 0.5 | 2/4/0 · 2/2/1 | 14/0/8 · 12/0/6 | 76.7% · 76.9% |
| Dense doorway | botsort | 0.5 | 2/4/0 · 5/4/2 | 13/0/7 · 12/0/6 | 78.7% · 76.2% |
| Controlled occlusion | bytetrack | 5 | 6/8/3 · 4/8/1 | 27/5/10 · 25/5/9 | 94.6% · 94.3% |
| Controlled occlusion | botsort | 5 | 7/7/5 · 8/8/4 | 25/5/10 · 27/5/9 | 95.5% · 95.1% |
| Controlled occlusion | bytetrack | 3 | 3/6/1 · 4/7/1 | 24/4/9 · 20/5/9 | 89.0% · 89.9% |
| Controlled occlusion | botsort | 3 | 3/6/1 · 3/7/1 | 24/4/9 · 20/4/8 | 90.7% · 91.3% |
| Controlled occlusion | bytetrack | 1 | 3/3/1 · 3/2/1 | 24/5/7 · 29/4/7 | 84.3% · 85.1% |
| Controlled occlusion | botsort | 1 | 3/5/1 · 2/2/1 | 26/5/8 · 25/4/8 | 84.7% · 86.5% |
| Controlled occlusion | bytetrack | 0.5 | 1/0/1 · 2/1/1 | 5/0/5 · 5/0/5 | 70.1% · 68.1% |
| Controlled occlusion | botsort | 0.5 | 1/0/1 · 1/1/0 | 5/0/5 · 4/0/4 | 70.1% · 65.3% |

The irregular matrix uses 1 fps, two phases and seed 1962487. The schedule draws
from interval multipliers 0.72, 0.88, 1.00, 1.10 and 1.30. The target approximates
the 0.92–0.94 fps four-camera START run. The multipliers model jitter. The START
benchmark recorded no per-camera interval distribution.

| Clip | Tracker | Doorway by phase | Zone by phase | Tracked share by phase |
| --- | --- | --- | --- | --- |
| Dense doorway | bytetrack | 3/4/0 · 4/7/0 | 44/9/11 · 47/7/10 | 83.4% · 82.9% |
| Dense doorway | botsort | 4/6/0 · 4/6/0 | 45/9/11 · 46/8/10 | 84.7% · 84.2% |
| Controlled occlusion | bytetrack | 3/2/2 · 4/5/1 | 24/4/7 · 22/4/7 | 80.5% · 82.7% |
| Controlled occlusion | botsort | 4/2/3 · 3/4/1 | 24/4/7 · 22/4/7 | 84.0% · 86.2% |

At 1 fps, phase 0 and ByteTrack, the controlled-occlusion fast-ReID spot checks
produced 3/3/1 doorway movements and balance, 3 doorway unique visitors, 24 zone
visits, final/peak presence 5/7 and 13 zone unique visitors in both queue modes.

Detailed outputs carry cache, model, clip and tracker configuration fingerprints.
The recorded proxy fragments and merges compare numeric box matches to IDs in the
historical post-association cache at shared source indexes. These are disagreement
measurements against another tracker run.

## Batch C results

### Pre-association cadence matrix (E2)

A1 → round 0 → round 1. Each cell lists phase 0, then phase 0.5. Doorway figures are entries/exits/occupancy. Zone figures are visits/final presence/peak presence. Irregular seed 1962487.

| Clip | Tracker | fps | Doorway by phase | Zone by phase | Tracked share by phase | Proxy merges by phase |
| --- | --- | --- | --- | --- | --- | --- |
| Dense doorway | bytetrack | 5 | 14/14/5 → 12/15/5 → 12/15/5 · 12/13/4 → 12/13/4 → 12/13/4 | 52/9/14 → 57/10/13 → 57/10/13 · 51/9/14 → 53/9/13 → 53/9/13 | 94.4% → 94.1% → 94.1% · 94.4% → 93.7% → 93.7% | 34 → 34 → 34 · 37 → 33 → 33 |
| Dense doorway | botsort | 5 | 14/15/6 → 14/15/6 → 14/15/6 · 13/13/5 → 13/13/5 → 13/13/5 | 49/10/13 → 50/10/13 → 50/10/13 · 50/9/14 → 53/8/14 → 53/8/14 | 95.2% → 94.6% → 94.6% · 94.8% → 94.1% → 94.1% | 42 → 39 → 39 · 35 → 31 → 31 |
| Dense doorway | bytetrack | 3 | 9/8/2 → 8/9/2 → 8/9/2 · 10/13/2 → 10/12/2 → 10/12/2 | 51/9/12 → 46/9/12 → 46/9/12 · 49/8/13 → 42/8/13 → 42/8/13 | 91.9% → 90.9% → 90.9% · 91.4% → 90.2% → 90.2% | 19 → 15 → 15 · 19 → 18 → 18 |
| Dense doorway | botsort | 3 | 9/9/3 → 9/10/3 → 9/10/3 · 13/13/3 → 12/12/3 → 12/12/3 | 45/8/13 → 48/9/13 → 48/9/13 · 46/8/13 → 44/8/14 → 44/8/14 | 92.3% → 91.9% → 91.9% · 92.4% → 91.2% → 91.2% | 19 → 14 → 14 · 13 → 14 → 14 |
| Dense doorway | bytetrack | 1 | 6/8/0 → 6/8/0 → 6/10/0 · 7/8/0 → 5/6/1 → 4/7/0 | 55/10/11 → 60/9/11 → 57/9/11 · 55/8/11 → 54/10/11 → 56/9/11 | 81.2% → 86.8% → 87.2% · 84.7% → 87.6% → 87.5% | 18 → 13 → 13 · 8 → 9 → 7 |
| Dense doorway | botsort | 1 | 5/7/0 → 5/8/0 → 6/11/0 · 7/8/0 → 3/7/0 → 8/10/0 | 59/10/11 → 59/9/11 → 58/9/11 · 53/9/11 → 51/9/11 → 54/9/11 | 82.2% → 87.2% → 88.2% · 83.9% → 86.8% → 88.1% | 14 → 7 → 11 · 6 → 11 → 15 |
| Dense doorway | bytetrack | 0.5 | 2/4/0 → 2/5/0 → 2/5/0 · 2/2/1 → 2/3/0 → 3/6/0 | 14/0/8 → 12/0/8 → 13/0/8 · 12/0/6 → 10/0/5 → 11/0/6 | 76.7% → 75.7% → 75.4% · 76.9% → 77.2% → 75.2% | 6 → 2 → 2 · 2 → 3 → 5 |
| Dense doorway | botsort | 0.5 | 2/4/0 → 2/5/0 → 4/5/0 · 5/4/2 → 2/2/1 → 2/5/0 | 13/0/7 → 13/0/8 → 14/0/9 · 12/0/6 → 11/0/6 → 11/0/6 | 78.7% → 77.1% → 76.7% · 76.2% → 77.9% → 79.2% | 7 → 3 → 3 · 6 → 6 → 6 |
| Dense doorway | bytetrack | 1 irregular | 3/4/0 → 6/7/0 → 6/9/0 · 4/7/0 → 4/9/0 → 7/9/0 | 44/9/11 → 40/9/11 → 43/9/11 · 47/7/10 → 45/8/12 → 44/8/12 | 83.4% → 85.7% → 87.1% · 82.9% → 87.2% → 87.7% | 7 → 1 → 3 · 8 → 10 → 10 |
| Dense doorway | botsort | 1 irregular | 4/6/0 → 5/7/0 → 7/8/0 · 4/6/0 → 4/9/0 → 9/10/0 | 45/9/11 → 42/9/11 → 43/9/11 · 46/8/10 → 46/8/12 → 46/8/12 | 84.7% → 86.1% → 87.1% · 84.2% → 88.6% → 88.7% | 9 → 3 → 2 · 7 → 9 → 10 |
| Controlled occlusion | bytetrack | 5 | 6/8/3 → 8/7/4 → 8/7/4 · 4/8/1 → 5/7/2 → 5/7/2 | 27/5/10 → 26/5/10 → 26/5/10 · 25/5/9 → 26/5/9 → 26/5/9 | 94.6% → 94.0% → 94.0% · 94.3% → 93.3% → 93.3% | 10 → 12 → 12 · 5 → 6 → 6 |
| Controlled occlusion | botsort | 5 | 7/7/5 → 8/7/5 → 8/7/5 · 8/8/4 → 8/8/4 → 8/8/4 | 25/5/10 → 25/5/10 → 25/5/10 · 27/5/9 → 28/5/9 → 28/5/9 | 95.5% → 95.2% → 95.2% · 95.1% → 94.4% → 94.4% | 0 → 1 → 1 · 0 → 3 → 3 |
| Controlled occlusion | bytetrack | 3 | 3/6/1 → 4/6/1 → 4/6/1 · 4/7/1 → 5/7/2 → 5/7/2 | 24/4/9 → 28/4/8 → 28/4/8 · 20/5/9 → 23/4/9 → 23/4/9 | 89.0% → 87.8% → 87.8% · 89.9% → 88.7% → 88.7% | 20 → 18 → 18 · 21 → 20 → 20 |
| Controlled occlusion | botsort | 3 | 3/6/1 → 4/6/1 → 4/6/1 · 3/7/1 → 4/7/1 → 4/7/1 | 24/4/9 → 29/4/8 → 29/4/8 · 20/4/8 → 23/4/8 → 23/4/8 | 90.7% → 90.1% → 90.1% · 91.3% → 90.0% → 90.0% | 21 → 18 → 18 · 19 → 15 → 15 |
| Controlled occlusion | bytetrack | 1 | 3/3/1 → 3/4/2 → 5/6/2 · 3/2/1 → 2/3/1 → 4/3/1 | 24/5/7 → 24/5/7 → 24/6/7 · 29/4/7 → 27/5/8 → 28/5/8 | 84.3% → 85.4% → 86.1% · 85.1% → 86.9% → 87.3% | 15 → 14 → 13 · 14 → 11 → 11 |
| Controlled occlusion | botsort | 1 | 3/5/1 → 4/5/2 → 5/7/2 · 2/2/1 → 2/3/1 → 4/3/1 | 26/5/8 → 26/6/7 → 25/6/7 · 25/4/8 → 26/5/8 → 27/5/8 | 84.7% → 86.1% → 86.1% · 86.5% → 87.6% → 88.0% | 14 → 15 → 14 · 12 → 12 → 11 |
| Controlled occlusion | bytetrack | 0.5 | 1/0/1 → 1/0/1 → 1/1/0 · 2/1/1 → 3/2/1 → 5/3/2 | 5/0/5 → 5/0/5 → 5/0/5 · 5/0/5 → 5/0/5 → 5/0/5 | 70.1% → 76.6% → 74.5% · 68.1% → 74.3% → 71.5% | 4 → 5 → 4 · 4 → 5 → 4 |
| Controlled occlusion | botsort | 0.5 | 1/0/1 → 1/0/1 → 1/1/0 · 1/1/0 → 3/2/1 → 3/1/2 | 5/0/5 → 5/0/5 → 5/0/5 · 4/0/4 → 5/0/5 → 5/0/5 | 70.1% → 76.6% → 73.7% · 65.3% → 73.6% → 69.4% | 4 → 6 → 5 · 4 → 6 → 5 |
| Controlled occlusion | bytetrack | 1 irregular | 3/2/2 → 2/3/1 → 3/3/1 · 4/5/1 → 3/5/1 → 4/5/1 | 24/4/7 → 22/5/7 → 21/5/7 · 22/4/7 → 18/5/7 → 19/5/7 | 80.5% → 85.0% → 87.0% · 82.7% → 86.2% → 86.9% | 13 → 13 → 14 · 19 → 14 → 17 |
| Controlled occlusion | botsort | 1 irregular | 4/2/3 → 2/3/1 → 3/3/1 · 3/4/1 → 1/2/0 → 4/4/1 | 24/4/7 → 21/5/7 → 23/5/7 · 22/4/7 → 19/5/8 → 20/5/8 | 84.0% → 86.3% → 87.4% · 86.2% → 86.2% → 87.2% | 17 → 14 → 15 · 20 → 14 → 18 |

### Cadence totals by rate (E2)

A1 → round 0 → round 1. Tracked share is the mean of eight runs per rate. Other figures are sums over the same runs.

| fps | Mean tracked share | Proxy merges | Doorway | Zone |
| --- | --- | --- | --- | --- |
| 5 | 94.8% → 94.2% → 94.2% | 163 → 159 → 159 | 78/86/33 → 80/85/35 → 80/85/35 | 306/57/93 → 318/57/91 → 318/57/91 |
| 3 | 91.1% → 90.1% → 90.1% | 151 → 132 → 132 | 54/69/14 → 56/69/15 → 56/69/15 | 279/50/86 → 283/50/85 → 283/50/85 |
| 1 | 84.1% → 86.8% → 87.3% | 101 → 92 → 95 | 36/43/4 → 30/44/7 → 42/57/6 | 326/55/74 → 327/58/74 → 329/58/74 |
| 0.5 | 72.8% → 76.1% → 74.5% | 37 → 36 → 34 | 16/16/6 → 16/19/5 → 21/27/4 | 70/0/46 → 66/0/47 → 69/0/49 |
| 1 irregular | 83.6% → 86.4% → 87.4% | 100 → 78 → 89 | 29/36/7 → 27/45/3 → 43/51/4 | 274/49/70 → 253/54/75 → 259/54/75 |

### Stage measurements (E2)

Mean tracked share / sum of proxy merges. Intermediate stages are from round 0.

| fps | A1 | (a) time | (b) weak | (c) motion | (d) confirmation | C round 0 | C round 1 |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 5 | 94.8% / 163 | 94.3% / 143 | 94.3% / 151 | 94.3% / 151 | 94.0% / 151 | 94.2% / 159 | 94.2% / 159 |
| 3 | 91.1% / 151 | 89.7% / 98 | 89.9% / 108 | 89.9% / 108 | 89.4% / 108 | 90.1% / 132 | 90.1% / 132 |
| 1 | 84.1% / 101 | 78.4% / 51 | 78.7% / 51 | 84.5% / 92 | 87.0% / 91 | 86.8% / 92 | 87.3% / 95 |
| 0.5 | 72.8% / 37 | 64.8% / 19 | 65.1% / 22 | 71.3% / 36 | 76.0% / 45 | 76.1% / 36 | 74.5% / 34 |
| 1 irregular | 83.6% / 100 | 78.0% / 52 | 78.4% / 56 | 83.7% / 82 | 87.0% / 78 | 86.4% / 78 | 87.4% / 89 |

### START live-path replays (E2)

A1 → C. Doorway entries/exits/occupancy/unique. Open Space unique/qualified tracks.

| Clip | Head | Doorway sync | Doorway bounded | Open Space sync | Open Space bounded |
| --- | --- | --- | --- | --- | --- |
| Dense doorway | off | 14/12/4/11 → 14/12/4/11 | — | — | — |
| Dense doorway | fast | 14/12/4/8 → 14/12/4/8 | 14/12/4/10 → 14/12/4/10 | 21/26 → 21/26 | 24/26 → 24/26 |
| Dense doorway | quality | 14/12/4/10 → 14/12/4/10 | 14/12/4/11 → 14/12/4/11 | 22/26 → 22/26 | 24/26 → 24/26 |
| Controlled occlusion | off | 6/7/4/6 → 6/7/4/6 | — | — | — |
| Controlled occlusion | fast | 6/7/4/5 → 6/7/4/5 | 6/7/4/4 → 6/7/4/4 | 17/21 → 17/21 | 18/21 → 18/21 |
| Controlled occlusion | quality | 6/7/4/5 → 6/7/4/5 | 6/7/4/5 → 6/7/4/5 | 18/21 → 18/21 | 18/21 → 18/21 |

### Raw-cache fast-ReID spot check (E2)

A1 → round 0 → round 1. Controlled occlusion, ByteTrack, 1 fps at phase 0. The fixed START replays above have no pre-association tracker input.

| Queue | Doorway entries/exits/occupancy/unique | Zone visits/final presence/peak presence/unique | Qualified zone visits |
| --- | --- | --- | --- |
| sync | 3/3/1/3 → 3/4/2/3 → 5/6/2/3 | 24/5/7/13 → 24/5/7/14 → 24/6/7/17 | 20 → 21 → 22 |
| live | 3/3/1/3 → 3/4/2/3 → 5/6/2/3 | 24/5/7/13 → 24/5/7/14 → 24/6/7/17 | 20 → 21 → 22 |

### Live benchmark (E2)

20 s warmup, 60 s target. Fast and quality totals A/D/S/R record accepted/full-queue drops/stale request age/samples recorded.

| Workload | Cameras | Sample | Analysed fps per camera | Interval p50/p95/max ms per camera | CPU % | RSS median/max MiB | Fast A/D/S/R | Quality A/D/S/R |
| --- | ---: | --- | --- | --- | ---: | ---: | ---: | ---: |
| doorway | 1 | pre | 5.15 | 184 / 255 / 362 | 280.5 | 692.5 / 697.2 | 389/0/0/382 | 47/0/0/43 |
| doorway | 1 | post | 5.10 | 190 / 257 / 510 | 285.1 | 687.8 / 692.0 | 372/0/0/367 | 52/0/0/46 |
| doorway | 1 | round 1 | 5.31 | 182 / 245 / 308 | 286.3 | 689.2 / 693.4 | 393/0/0/388 | 52/0/0/48 |
| doorway | 4 | pre | 0.91 · 0.91 · 0.91 · 0.91 | 1039 / 1738 / 1795 · 1083 / 1503 / 1973 · 1058 / 1688 / 1922 · 1031 / 1704 / 1898 | 360.3 | 1216.0 / 1226.6 | 313/0/66/247 | 67/0/0/65 |
| doorway | 4 | round 1 | 0.91 · 0.91 · 0.89 · 0.91 | 956 / 1959 / 2208 · 945 / 1803 / 2009 · 976 / 1771 / 2219 · 972 / 1904 / 2131 | 361.1 | 1211.8 / 1234.9 | 319/0/101/224 | 76/0/0/83 |
| open-space | 1 | pre | 5.05 | 191 / 263 / 334 | 269.3 | 1263.0 / 1263.5 | 341/0/0/321 | 40/0/0/34 |
| open-space | 4 | pre | 0.91 · 0.91 · 0.89 · 0.89 | 957 / 1744 / 2347 · 993 / 1649 / 2432 · 965 / 1838 / 2067 · 965 / 1672 / 2326 | 351.0 | 1250.3 / 1256.6 | 234/0/0/178 | 59/0/0/35 |
| queue-pressure | 1 | pre | 5.19 | 189 / 245 / 327 | 263.1 | 1308.8 / 1309.0 | 56/81/25/0 | 41/115/14/3 |
| queue-pressure | 4 | pre | 0.93 · 0.95 · 0.93 · 0.93 | 955 / 1556 / 2307 · 968 / 1592 / 2080 · 945 / 1509 / 2333 · 951 / 1588 / 1920 | 355.7 | 1640.4 / 1643.5 | 224/0/115/24 | 59/0/0/27 |

## Batch D results

Live presence includes the hold, while stored occupancy and area history use observed presence only.

### Cadence matrix (E2)

Batch C round 1 → Batch D. Each cell shows visits / final live presence / peak live
presence, at phase 0 and phase 0.5 respectively. The 1 fps irregular schedule uses
seed 1962487. Both clips use cached pre-association detections and the live camera
manager with ReID off. All 40 pairs use the same sampled frames, and every doorway
result matches its post-C counterpart.

| Clip | Tracker | fps | Phase 0 · phase 0.5 |
| --- | --- | ---: | --- |
| Dense doorway | bytetrack | 5 | 57/10/13 → 57/11/15 · 53/9/13 → 53/10/14 |
| Dense doorway | bytetrack | 3 | 46/9/12 → 46/9/13 · 42/8/13 → 42/10/13 |
| Dense doorway | bytetrack | 1 | 57/9/11 → 46/10/13 · 56/9/11 → 48/11/13 |
| Dense doorway | bytetrack | 0.5 | 13/0/8 → 23/7/11 · 11/0/6 → 27/8/11 |
| Dense doorway | bytetrack | 1 irregular | 43/9/11 → 42/9/12 · 44/8/12 → 41/10/12 |
| Dense doorway | botsort | 5 | 50/10/13 → 50/11/14 · 53/8/14 → 53/9/14 |
| Dense doorway | botsort | 3 | 48/9/13 → 48/9/13 · 44/8/14 → 44/9/14 |
| Dense doorway | botsort | 1 | 58/9/11 → 44/10/13 · 54/9/11 → 45/11/13 |
| Dense doorway | botsort | 0.5 | 14/0/9 → 25/7/12 · 11/0/6 → 28/11/12 |
| Dense doorway | botsort | 1 irregular | 43/9/11 → 41/9/12 · 46/8/12 → 43/10/12 |
| Controlled occlusion | bytetrack | 5 | 26/5/10 → 26/5/10 · 26/5/9 → 26/5/9 |
| Controlled occlusion | bytetrack | 3 | 28/4/8 → 28/4/8 · 23/4/9 → 23/5/10 |
| Controlled occlusion | bytetrack | 1 | 24/6/7 → 25/6/8 · 28/5/8 → 23/5/10 |
| Controlled occlusion | bytetrack | 0.5 | 5/0/5 → 14/6/9 · 5/0/5 → 13/5/9 |
| Controlled occlusion | bytetrack | 1 irregular | 21/5/7 → 20/6/8 · 19/5/7 → 20/6/8 |
| Controlled occlusion | botsort | 5 | 25/5/10 → 25/5/10 · 28/5/9 → 28/5/10 |
| Controlled occlusion | botsort | 3 | 29/4/8 → 29/5/9 · 23/4/8 → 23/5/10 |
| Controlled occlusion | botsort | 1 | 25/6/7 → 24/6/8 · 27/5/8 → 22/5/10 |
| Controlled occlusion | botsort | 0.5 | 5/0/5 → 13/6/8 · 5/0/5 → 12/5/8 |
| Controlled occlusion | botsort | 1 irregular | 23/5/7 → 22/6/8 · 20/5/8 → 21/6/9 |

| fps | Visits / final / peak (sum) | Qualified visits (sum) |
| --- | --- | --- |
| 5 | 318/57/91 → 318/61/96 | 265 → 265 |
| 3 | 283/50/85 → 283/56/90 | 228 → 228 |
| 1 | 329/58/74 → 277/64/88 | 261 → 234 |
| 0.5 | 69/0/49 → 155/55/80 | 0 → 154 |
| 1 irregular | 259/54/75 → 250/62/81 | 224 → 216 |

At 5 and 3 fps the visit and qualification totals are identical. The presence
increases are brief holds during missing frames. At regular 1 fps, the dense clip
loses 42 split visit records across both trackers and phases. The occlusion clip
loses a net 10: one additional visit qualifies with a surviving interval and the
other runs consolidate previous fragments. The net loss across clips is 27 qualified
and 25 excluded records. The visit gap from 5 fps grows from 11 to 41, the peak gap
falls from 17 to 8, and final presence ends three above the 5 fps total of 61.
At irregular 1 fps the new grace bridges some fragmented segments, with a net decrease
of eight qualified and one excluded record. One additional confirmed visit appears in
each occlusion phase-0.5 run. Final and peak presence move toward their 5 fps
counterparts, while the visit gap grows from 59 to 68.

At 0.5 fps the realised interval is typically just above two seconds. The C result
contains 69 excluded records and zero qualified visits. The new grace lets
consecutive inside observations confirm and qualify, yielding 154 qualified records
and one exclusion. Final presence rises from zero to 55 and peak presence from 49 to
80. These are much closer to the 5 fps live presence totals of 61 and 96. The low-rate
trackers still supply fewer usable observations.

The selected visit grace is `min(5 s, max(configured grace, 2 × analysed interval))`.
The interval is the median of the latest seven accepted intervals after three have
been observed, with the latest valid interval used on warmup. Two intervals bridge a
nominal single miss even on the 0.5 fps schedule. The five-second ceiling keeps the
existing hard interruption threshold and covers two typical intervals of roughly
2.01 s at 0.5 fps. As a sensitivity check, 2.5 intervals returned 152/55/80 at 0.5 fps
and 248/65/88 at regular 1 fps. Two intervals recovered slightly more visits at 0.5
fps and kept the regular 1 fps total closer to its 5 fps reference. An isolated
slow frame after warmup uses the established median, and larger jitter can still
split a visit. Presence holds strictly below two intervals since the last inside
sighting. The four-second ceiling covers one miss at the tested 0.5 fps cadence
and expires before a five-second stream interruption.

### START Open Space replay (E2)

Both configured zones on each clip produce the same visit breakdown as START and
post-C. The final and peak samples include the approved live hold.

| Clip | Zone | Visits | Completed / incomplete / excluded | Qualified | Final / peak, C → D |
| --- | --- | ---: | --- | ---: | --- |
| Dense doorway | full | 44 | 0 / 37 / 7 | 37 | 8/13 → 11/13 |
| Dense doorway | centre | 24 | 1 / 18 / 5 | 19 | 2/4 → 2/5 |
| Controlled occlusion | full | 27 | 0 / 25 / 2 | 25 | 5/9 → 5/10 |
| Controlled occlusion | centre | 11 | 1 / 9 / 1 | 10 | 0/4 → 0/5 |

The unique-visitor replay uses the same fixed detections with synchronous and
bounded ReID. The columns give predicted unique / qualified tracks / unidentified tracks.
There are 38 physical tracks for the dense clip and 31 for controlled occlusion in
every run.

| Clip | Head | Synchronous, C → D | Bounded, C → D |
| --- | --- | --- | --- |
| Dense doorway | Fast | 21/26/0 → 21/26/0 | 24/26/0 → 22/26/0 |
| Dense doorway | Quality | 22/26/0 → 23/26/0 | 24/26/0 → 23/26/0 |
| Controlled occlusion | Fast | 17/21/1 → 15/21/1 | 18/21/4 → 18/21/1 |
| Controlled occlusion | Quality | 18/21/1 → 15/21/1 | 18/21/4 → 18/21/1 |

In the dense clip, synchronous fast ReID changes group membership with the same
total. Synchronous quality separates tracks 17 and 26. Both bounded runs move track 1
from its link with 8 to a link with 22 and also link tracks 3 and 25. Bounded fast
additionally links 2 and 34. These changes account for the net decreases of two
and one unique visitors, respectively.

In controlled occlusion, both synchronous runs end with groups {8, 10, 16, 21}
and {12, 28}. These tracks had occupied four groups with fast ReID and five with
quality. Both bounded runs associate three previously unidentified tracks. The
predicted total stays at 18 because unidentified tracks were already included
through the degraded-count path. Physical visits and qualification totals are identical
across each C and D pair. The replay measures grouping changes without identity labels.

A control disabled only ReID result acceptance on the missing frame. Across all
eight runs, the control reproduced the post-C predicted and unidentified totals.
The dense clip's bounded swap from track 8 to track 22 also occurred in the control,
with the same total. The extra links with accepted missing-frame samples account for
the bounded decreases.

### Open Space live benchmark (G5)

Dense doorway loop, Auto profile (Compatibility on OpenVINO), no viewers, 20 s warmup
and 60 s target. Each post-C and D measurement started in a fresh process on an idle
host. The published Batch C table had only pre-C Open Space rows, so the matched post-C
runs use `app/` and `scripts/` exported from `7eaa38e3` with the same environment and models.

| Cameras | Sample | Analysed fps total | Analysed fps per camera | CPU % | RSS median / max MiB |
| ---: | --- | ---: | --- | ---: | ---: |
| 1 | Pre-C sweep | 5.05 | 5.05 | 269.3 | 1263.0 / 1263.5 |
| 1 | Post-C, isolated | 5.03 | 5.03 | 269.6 | 693.6 / 699.4 |
| 1 | D, isolated | 5.05 | 5.05 | 267.4 | 690.8 / 695.9 |
| 4 | Pre-C sweep | 3.61 | 0.91 · 0.91 · 0.89 · 0.89 | 351.0 | 1250.3 / 1256.6 |
| 4 | Post-C, isolated | 3.55 | 0.90 · 0.88 · 0.90 · 0.88 | 356.3 | 1162.8 / 1180.9 |
| 4 | D, isolated | 3.62 | 0.91 · 0.91 · 0.90 · 0.90 | 352.8 | 1141.6 / 1152.0 |

G5 passes. Against the matched post-C runs, throughput rose 0.4% and 2.0%, CPU fell
0.8% and 1.0%, and median RSS fell 0.4% and 1.8%, respectively. All measurements
are valid. The pre-C figures came from a multi-workload process, which retained memory
between workloads. The isolated runs provide the matched RSS comparison.

Analysed interval p50 / p95 / max in ms, followed by the ReID outcomes. A/D/S/R means
accepted / full-queue drops / stale request age / samples recorded.

| Cameras | Sample | Interval per camera (ms) | Fast A/D/S/R | Quality A/D/S/R |
| ---: | --- | --- | ---: | ---: |
| 1 | Post-C | 192 / 263 / 357 | 308/0/0/293 | 41/0/0/37 |
| 1 | D | 191 / 255 / 389 | 317/0/0/317 | 38/0/0/37 |
| 4 | Post-C | 972 / 1715 / 2466 · 1010 / 1753 / 2295 · 1041 / 1786 / 2291 · 1044 / 1727 / 2354 | 243/0/0/215 | 71/0/0/59 |
| 4 | D | 994 / 1765 / 2018 · 1007 / 1753 / 1889 · 973 / 1661 / 1811 · 1018 / 1714 / 1788 | 248/0/0/238 | 62/0/0/61 |

### Final ML service gates

| Command | Result |
| --- | --- |
| `uv run ruff check .` | Passed |
| `uv run ruff format --check .` | Passed, 190 files already formatted |
| `uv run mypy .` | Passed, 190 source files |
| `uv run pyright` | Passed, 0 errors, warnings or information messages |
| `uv run pytest -q` | 690 passed, 10 xfailed, 37 subtests passed |

E1 flips both CL-ACC-002 cadence cases (2.1 and 2.5 s) and CL-ACC-009. The existing
Open Space simulator cases pass. The remaining strict xfails concern doorway sampling and
result age, crossing continuity and geometry, reversal cooldown, sequential lookalikes,
and same-day restore. Desktop gates and Playwright were outside this batch's scope because
the renderer, contract and browser workflows required no changes.

### Round 1 visit continuity and freshness (E1)

A visit stays active through the effective grace, or through five seconds from
its last observation when it has missed at most one analysed frame. With two or
more misses, the effective grace still applies. A returning stable track keeps
the original visit across a slow pair of intervals. Consecutive observations of
that stable track can also span a slow interval up to the hard interruption bound.
The median cadence estimator, the strict five-second stream interruption check,
and the configured grace are the same as in round 0.

The live hold covers the first analysed miss of a confirmed inside track. It ends
on the next miss, an outside observation, or four seconds from the last inside
observation, whichever happens first. The hold adds no dwell, co-visibility, or
new ReID work. An already submitted sample still goes through
the round-0 result checks.

The API and idle tick use the capture timestamp plus the effective visit grace
for camera freshness. Tests cover a single miss across 2.4 s and 1.75 s intervals,
repeated misses, the hold cap, 5 fps captures with 225 ms publication latency,
and staleness at the two-second floor and five-second cap.

### Round 1 cadence matrix (E2)

The `--live-four-camera` schedule uses 56 ordered completion intervals from
camera 2 of the matched post-C four-camera run. It includes the previous post-C
four-camera maximum of 2,466 ms and p95 of 1,786 ms at positions 10 and 24 so
both clips sample the historical tail. The resulting 58 intervals have p50
966.5 ms, p95 1,786 ms and max 2,466 ms. The schedule is stored as integer
milliseconds in `scripts/replay_cadence.py`. The two phases start at 0 and
0.5 s and select the first cached frame at or after each target time. The replay
uses numeric detections with ReID off.

Each cell gives visits / final live presence / peak live presence / qualified
visits. The live-shaped matrix compares C → D-r0 → D-r1. All three versions
used identical frame indexes and timestamps. All doorway results match across
the 32 compared runs, including the regular and seeded schedules.

| Clip | Tracker | Phase 0 | Phase 0.5 |
| --- | --- | --- | --- |
| Dense doorway | ByteTrack | 57/11/11/45 → 53/12/12/42 → 41/12/12/36 | 57/9/13/42 → 50/11/13/38 → 39/11/13/31 |
| Dense doorway | BoT-SORT | 58/9/10/42 → 54/10/12/40 → 42/11/12/36 | 59/9/12/44 → 52/11/12/41 → 41/11/13/33 |
| Controlled occlusion | ByteTrack | 24/4/7/21 → 24/5/8/21 → 17/6/9/17 | 24/4/7/22 → 24/5/8/22 → 21/6/9/19 |
| Controlled occlusion | BoT-SORT | 25/4/7/21 → 25/5/8/21 → 18/6/9/17 | 24/4/7/21 → 24/5/8/21 → 21/6/9/18 |

The regular and seeded schedules below show D-r1. Each cell gives phase 0 ·
phase 0.5. The seeded irregular run uses seed 1962487.

| Clip | Tracker | 1 fps regular | 0.5 fps regular | 1 fps seeded irregular |
| --- | --- | --- | --- | --- |
| Dense doorway | ByteTrack | 41/10/13/34 · 38/11/13/34 | 23/7/10/22 · 27/8/11/27 | 33/9/12/32 · 36/9/12/33 |
| Dense doorway | BoT-SORT | 39/10/13/32 · 35/11/12/30 | 24/7/12/24 · 28/11/12/28 | 36/9/12/33 · 35/9/14/33 |
| Controlled occlusion | ByteTrack | 25/6/8/24 · 23/5/10/22 | 13/6/9/13 · 13/5/9/13 | 19/5/8/17 · 19/6/8/16 |
| Controlled occlusion | BoT-SORT | 24/6/8/24 · 23/6/10/21 | 12/6/8/12 · 12/5/8/12 | 21/5/8/19 · 20/6/9/17 |

| Schedule | Totals, C → D-r0 → D-r1 |
| --- | --- |
| Live-shaped | 328/54/74/258 → 306/64/81/246 → 240/69/86/207 |
| 1 fps regular | 329/58/74/261 → 277/64/88/234 → 248/65/87/221 |
| 0.5 fps regular | 69/0/49/0 → 155/55/80/154 → 152/55/79/151 |
| 1 fps seeded irregular | 259/54/75/224 → 250/62/81/216 → 219/58/83/200 |

For the live-shaped schedule, D-r1 has 66 fewer visit records and 39 fewer
qualified records than D-r0. Final and peak live presence each rise by five in
the sum across runs. The lower visit totals put the live-shaped result farther
from the 5 fps visit total of 318. These are controlled cadence comparisons.

### Round 1 START Open Space replays (E2)

`replay_open_space` reproduced all D-r0 visit records aside from generated IDs.
The dense full-zone final live sample dropped from 11 to 10. Peak live samples
and every other final sample match. The hold timing changed 19/171 and
9/171 samples in the dense full and centre zones, and 13/200 and 2/200 in the
occlusion full and centre zones.

| Clip | Zone | Visits | Completed / incomplete / excluded | Qualified | Final / peak, D-r0 → D-r1 |
| --- | --- | ---: | --- | ---: | --- |
| Dense doorway | Full | 44 | 0 / 37 / 7 | 37 | 11/13 → 10/13 |
| Dense doorway | Centre | 24 | 1 / 18 / 5 | 19 | 2/5 → 2/5 |
| Controlled occlusion | Full | 27 | 0 / 25 / 2 | 25 | 5/10 → 5/10 |
| Controlled occlusion | Centre | 11 | 1 / 9 / 1 | 10 | 0/5 → 0/5 |

All eight `evaluate_unique_visitors` runs matched D-r0 on totals, identity group
membership and ReID outcomes. There were 38 physical tracks per dense run and
31 per occlusion run. The table gives predicted unique / qualified tracks /
unidentified tracks.

| Clip | Head | Synchronous | Bounded |
| --- | --- | --- | --- |
| Dense doorway | Fast | 21/26/0 | 22/26/0 |
| Dense doorway | Quality | 23/26/0 | 23/26/0 |
| Controlled occlusion | Fast | 15/21/1 | 18/21/1 |
| Controlled occlusion | Quality | 15/21/1 | 18/21/1 |

### Round 1 Open Space live benchmark (G5)

The dense-doorway loop ran on Auto (Compatibility, OpenVINO) with no viewers.
Each row used a fresh process on the same host, with 20 s warmup and 60 s of
measurement. The runs were sequential. The post-C and D-r0 app and script
exports used the same instrumentation as D-r1. Availability shares aggregate
the `area_state()` polls across cameras at approximately 100 ms intervals.

| Cameras | Version | Polls | Available | Presence `None` |
| ---: | --- | ---: | ---: | ---: |
| 1 | Post-C | 597 | 100.00% | 0.00% |
| 1 | D-r0 | 598 | 95.82% | 4.18% |
| 1 | D-r1 | 597 | 100.00% | 0.00% |
| 4 | Post-C | 2,356 | 100.00% | 0.00% |
| 4 | D-r0 | 2,364 | 76.23% | 23.77% |
| 4 | D-r1 | 2,360 | 83.98% | 16.02% |

D-r1 recovered 4.18 percentage points at one camera and 7.76 at four cameras.
At four cameras each D-r1 zone was available on 83.05–84.58% of polls. The
effective grace is measured from capture, so analysis and publication latency
consume part of the freshness window. The D-r1 four-camera median detector
latency was 810–880 ms per camera, with p95 of 1,719–1,820 ms. A delayed
publication can still let the previous capture age beyond the effective grace.
Post-C used a five-second timeout in `area_state()` and the configured grace
in its idle tick. D-r1 applies the effective grace on both paths.

| Cameras | Version | Analysed fps total | Analysed fps per camera | CPU % | RSS median / max MiB |
| ---: | --- | ---: | --- | ---: | ---: |
| 1 | Post-C | 5.12 | 5.12 | 265.7 | 692.9 / 696.7 |
| 1 | D-r0 | 5.20 | 5.20 | 272.9 | 695.6 / 700.6 |
| 1 | D-r1 | 5.22 | 5.22 | 272.7 | 691.8 / 696.6 |
| 4 | Post-C | 3.75 | 0.93 · 0.95 · 0.93 · 0.93 | 355.9 | 1138.3 / 1156.4 |
| 4 | D-r0 | 3.82 | 0.97 · 0.95 · 0.95 · 0.95 | 362.0 | 1149.3 / 1158.0 |
| 4 | D-r1 | 3.85 | 0.95 · 0.97 · 0.97 · 0.97 | 361.5 | 1149.4 / 1169.8 |

All six measurements are valid. G5 passed at one and four cameras on the
first D-r1 runs. Against the matched post-C numbers, throughput rose 1.95%
and 2.67%, CPU rose 2.63% and 1.57%, and median RSS changed −0.16% and +0.98%,
respectively. Peak RSS changed −0.01% and +1.16%.

### Round 1 ML service gates

| Command | Result |
| --- | --- |
| `uv run ruff check .` | All checks passed |
| `uv run ruff format --check .` | 190 files already formatted |
| `uv run mypy .` | No issues in 190 source files |
| `uv run pyright` | 0 errors, 0 warnings, 0 informations |
| `uv run pytest -q` | 695 passed, 10 xfailed, 37 subtests passed in 55.16 s |

The full service gate ran after the final source edit. Round 1 was confined to
ML service timing, tests and local evaluation tooling. Numeric logs and reports
are in `desktop-tanaw/ml-service/evaluation/results/batch-d/round-1/`.

### Round 2

D-R2-1 measures freshness from the monotonic time the latest analysed frame's
zone snapshot was first published. The timeout is the configured grace or
twice the longest of the last seven analysed capture intervals, whichever is
larger, capped at five seconds. This allows one overdue frame at the slow end
of recent cadence and gives every publication the full window after analysis.
Idle ticks and metadata refreshes reuse the deadline. The capture-time stream
interruption can end availability sooner and still finalizes visits on the
original schedule. `observed_at`, `last_observed_at`, visit expiry, the held
presence deadline and business-day attribution continue to use capture time.

The live-manager tests cover intervals up to 2.5 s at 0.9 s publication delay,
including a poll and an idle tick just before the next frame is published.
The existing delayed 5 fps test passed as written. The fast stall case now
checks the two-second floor after a delayed publication. The slow stall case
uses 2.6 s intervals to exercise the five-second cap. Both verify co-visibility
clears and the visit survives through the original capture-time boundary.

#### Open Space live benchmark (G5)

Both D-r2 workloads ran in fresh processes, sequentially on the same idle host
as round 1. Each used the dense-doorway loop, Auto (Compatibility, OpenVINO),
zero viewers, 20 s warmup, 60 s measurement and zone polls about every 100 ms.
The matched post-C rows are reused from round 1.

| Cameras | Version | Polls | Available | Presence `None` |
| ---: | --- | ---: | ---: | ---: |
| 1 | Post-C | 597 | 100.00% | 0.00% |
| 1 | D-r1 | 597 | 100.00% | 0.00% |
| 1 | D-r2 | 597 | 100.00% | 0.00% |
| 4 | Post-C | 2,356 | 100.00% | 0.00% |
| 4 | D-r1 | 2,360 | 83.98% | 16.02% |
| 4 | D-r2 | 2,368 | 100.00% | 0.00% |

Both D-r2 runs cleared the 99.5% availability target. Each four-camera zone
was available on all 592 of its polls.

| Cameras | Version | Analysed fps total | Analysed fps per camera | CPU % | RSS median / max MiB |
| ---: | --- | ---: | --- | ---: | ---: |
| 1 | Post-C | 5.12 | 5.12 | 265.7 | 692.9 / 696.7 |
| 1 | D-r2 | 5.30 | 5.30 | 265.9 | 689.9 / 696.1 |
| 4 | Post-C | 3.75 | 0.93 · 0.95 · 0.93 · 0.93 | 355.9 | 1138.3 / 1156.4 |
| 4 | D-r2 | 3.85 | 0.97 · 0.97 · 0.97 · 0.95 | 360.2 | 1150.1 / 1161.0 |

Both runs were valid and passed G5 on the first measurement.

| Cameras | FPS change | CPU change | Median RSS change | Peak RSS change |
| ---: | ---: | ---: | ---: | ---: |
| 1 | +3.52% | +0.08% | −0.43% | −0.09% |
| 4 | +2.67% | +1.21% | +1.04% | +0.40% |

#### START Open Space replay (E2)

The same caches and zone configs produced all 106 D-r1 visit records and all
742 live presence samples exactly, excluding generated visit IDs. Against the
original START output, the visit records are identical after excluding IDs and
ordering. The controlled-occlusion centre zone reverses two rows relative to
START, as it did in D-r1. The START output did not include presence samples.

| Clip | Zone | Visits | Qualified | Final / peak presence |
| --- | --- | ---: | ---: | ---: |
| Dense doorway | Full | 44 | 37 | 10 / 13 |
| Dense doorway | Centre | 24 | 19 | 2 / 5 |
| Controlled occlusion | Full | 27 | 25 | 5 / 10 |
| Controlled occlusion | Centre | 11 | 10 | 0 / 5 |

#### ML service gates

| Command | Result |
| --- | --- |
| `uv run ruff check .` | All checks passed |
| `uv run ruff format --check .` | 190 files already formatted |
| `uv run mypy .` | No issues in 190 source files |
| `uv run pyright` | 0 errors, 0 warnings, 0 informations |
| `uv run pytest -q` | 696 passed, 10 xfailed, 37 subtests passed in 33.88 s |

All five gates ran after the last source edit. Both targeted Playwright cases
in `open-space.spec.ts` passed for Open Space-only and mixed-camera occupancy.
Numeric logs and reports are in
`desktop-tanaw/ml-service/evaluation/results/batch-d/round-2/`.

## Batch E results

### Doorway continuity, cooldown and gallery binding (E1)

The counting resolver scores every eligible detection against every recent
physical generation before it makes any assignment. A confirmed link must
win for both the detection and the predecessor by at least 0.12. Source
agreement adds 0.06, so it cannot decide a geometric tie. Scores subtract
0.65 times observed travel and 0.35 times prediction error, both expressed in
mean box heights. The geometry gate requires a shorter-to-taller height
ratio of at least 0.52 and caps travel at the smaller of 26% of the frame
diagonal and the time-scaled allowance of 2.2 heights per second with a
0.85-height floor. This lets a plausible continuing source change direction
and rejects abrupt reassignments even inside the old 30% jump gate.

A different source, or any return after the short window of at most three
seconds, also needs a moving predecessor and a forward projection. The
smoothed speed must be at least 0.10 heights per second and the displacement
at least 0.12 heights. Up to three seconds the direction cosine must be at
least 0.15 and the prediction error at most 0.62 heights. After that the
corresponding bounds are 0.80 and 0.35 heights. Nearby unsupported geometry
can still veto a competing live source assignment. These bounds distinguish
trajectory evidence from a stationary singleton, permit the supported
source swap, and make input order irrelevant. A rejected or unresolved
observation starts its own generation with a new point, side history, pair
state, direction guard and cooldown.

The configured track TTL caps reacquisition at six seconds. At five seconds
the 4.15 s tracker budget has expired. ByteTrack and BoT-SORT return a
tentative observation and then a confirmed new source. The controlled
five-second case confirms at 5.5 s, where the stronger physical gate still
completes one entry and the gallery reports one visitor in both queue modes.
The 1 s and 3 s controls complete once. A five-second gap with insufficient
motion evidence and a 30-second gap both leave the pair incomplete.
Appearance can recognize a later qualified sighting.

A counted opposite pair rearms the prior direction only when the stable
sides flip outside the dead band for both line crossings. A same-line return
aborts the strong sequence. Single-line events and weak or incomplete pairs
retain the existing cooldown. This preserves the shared Entry/Exit balance
and the per-mode reporting definitions.

Doorway gallery observations, refresh and active exclusion use
`${event_scope}:physical:${generation}`. Here generation is the monotonic
ID allocated by the physical resolver, independent of raw tracker IDs and
appearance aliases. Appearance jobs carry it as their source and can link
two physical keys only on a validated inactive relink. The immutable
`DoorwayCrossing` carries the event ID, physical key and monotonic and wall
capture times. Its queued entry can redirect its evidence ID after a
validated appearance relink or swap; the crossing payload stays fixed.
The key fits the existing SQLite text column.

The orthogonal-appearance regression emits two entries and two visitor units
after a single raw source ID is reused. The same test on post-D emitted two
entries and one visitor. Other controls cover competing assignments in both
input orders, a rejected graft followed by a real crossing, a confirmed
active appearance swap while both entries are queued, an aborted pair,
and single-line jitter. The merged-box group fixture retains the three
independently observed trajectories. The fourth box has insufficient
evidence to bridge the incompatible shared source.

Five expected failures flipped across CL-ACC-005 (two tests), CXA-004 and
the F-08 and F-09 scenarios. Expected failures left are CL-ACC-003,
CL-ACC-004, CL-ACC-006, F-18 and F-28.

### Matched doorway cadence replay (E2)

Post-D was exported from tree `2932e855`. Each version ran both raw detection
caches and tracker profiles through `scripts/replay_cadence.py` with the
historical post-association caches as the merge proxy. All 48 pairs used the
same source frame indexes and timestamps. The seeded 1 fps schedule used
1962487. The live-shaped schedule reused Batch D's ordered intervals
(966.5 ms p50, 1,786 ms p95, 2,466 ms max). ReID was off and both versions
used the default centre line. The paired cooldown therefore has synthetic
E1 evidence, and the cadence differences trace to physical continuity and
the resulting single-line direction guards.

Each cell gives entries/exits post-D → E, the proxy merge count in both runs,
and the tracked share of boxes at or above counting confidence in both runs.
The raw detector-tracker proxy and tracked share match in every cell. The
Open Space output also matches in all 48 pairs.

| Clip | Schedule | Tracker | Phase 0 | Phase 0.5 |
| --- | --- | --- | --- | --- |
| Doorway | 5 fps | bytetrack | 12/15 → 11/15, 34, 94.1% | 12/13 → 9/14, 33, 93.7% |
| Doorway | 5 fps | botsort | 14/15 → 12/16, 39, 94.6% | 13/13 → 8/14, 31, 94.1% |
| Doorway | 3 fps | bytetrack | 8/9 → 9/10, 15, 90.9% | 10/12 → 8/10, 18, 90.2% |
| Doorway | 3 fps | botsort | 9/10 → 9/10, 14, 91.9% | 12/12 → 8/11, 14, 91.2% |
| Doorway | 1 fps | bytetrack | 6/10 → 7/8, 13, 87.2% | 4/7 → 4/5, 7, 87.5% |
| Doorway | 1 fps | botsort | 6/11 → 5/9, 11, 88.2% | 8/10 → 6/7, 15, 88.1% |
| Doorway | 0.5 fps | bytetrack | 2/5 → 2/4, 2, 75.4% | 3/6 → 2/3, 5, 75.2% |
| Doorway | 0.5 fps | botsort | 4/5 → 2/4, 3, 76.7% | 2/5 → 2/2, 6, 79.2% |
| Doorway | irregular | bytetrack | 6/9 → 5/8, 3, 87.1% | 7/9 → 7/9, 10, 87.7% |
| Doorway | irregular | botsort | 7/8 → 7/9, 2, 87.1% | 9/10 → 7/10, 10, 88.7% |
| Doorway | live-shaped | bytetrack | 8/7 → 7/4, 8, 86.2% | 8/11 → 5/8, 9, 85.6% |
| Doorway | live-shaped | botsort | 7/8 → 5/6, 5, 85.3% | 6/10 → 5/9, 10, 85.2% |
| Occlusion | 5 fps | bytetrack | 8/7 → 7/7, 12, 94.0% | 5/7 → 5/7, 6, 93.3% |
| Occlusion | 5 fps | botsort | 8/7 → 7/6, 1, 95.2% | 8/8 → 7/8, 3, 94.4% |
| Occlusion | 3 fps | bytetrack | 4/6 → 3/6, 18, 87.8% | 5/7 → 4/6, 20, 88.7% |
| Occlusion | 3 fps | botsort | 4/6 → 3/6, 18, 90.1% | 4/7 → 3/6, 15, 90.0% |
| Occlusion | 1 fps | bytetrack | 5/6 → 4/6, 13, 86.1% | 4/3 → 2/3, 11, 87.3% |
| Occlusion | 1 fps | botsort | 5/7 → 4/6, 14, 86.1% | 4/3 → 2/3, 11, 88.0% |
| Occlusion | 0.5 fps | bytetrack | 1/1 → 1/1, 4, 74.5% | 5/3 → 3/2, 4, 71.5% |
| Occlusion | 0.5 fps | botsort | 1/1 → 1/1, 5, 73.7% | 3/1 → 2/1, 5, 69.4% |
| Occlusion | irregular | bytetrack | 3/3 → 2/3, 14, 87.0% | 4/5 → 3/4, 17, 86.9% |
| Occlusion | irregular | botsort | 3/3 → 2/2, 15, 87.4% | 4/4 → 3/4, 18, 87.2% |
| Occlusion | live-shaped | bytetrack | 4/5 → 4/4, 21, 84.9% | 3/3 → 2/2, 15, 85.4% |
| Occlusion | live-shaped | botsort | 4/4 → 4/3, 23, 84.5% | 2/2 → 2/2, 18, 85.8% |

| Schedule | Entries/exits post-D → E | Proxy merges in each version |
| --- | --- | ---: |
| 5 fps | 80/85 → 66/87 | 159 |
| 3 fps | 56/69 → 47/65 | 132 |
| 1 fps | 42/57 → 34/47 | 95 |
| 0.5 fps | 21/27 → 15/18 | 34 |
| Seeded irregular 1 fps | 43/51 → 36/49 | 89 |
| Live-shaped | 42/50 → 34/38 | 109 |

### Batch C direction-guard residuals (E2)

Both reported exits now emit at the original frame and detector row. These
are single-line cases, so the cause is the physical state split.

| Run | Post-D trace | Batch E trace | Classification |
| --- | --- | --- | --- |
| Dense ByteTrack, irregular 1 fps, phase 0 | f334/r1 (16.77 s) set an exit cooldown on c8. f374/r0 (18.78 s) counted an entry on the same generation. f400/r8 (20.08 s) moved 522.8→475.1 but hit the exit cooldown through 20.37 s. | The unrelated transitions into f334/r1 and f374/r0 start fresh. f374/r0 seeds c28 without a cooldown. f400/r8 continues c28 and emits the exit along stock IDs 140/122. | Recovered loss at f400/r8. The two earlier changes are proxy phantom removals. |
| Dense ByteTrack, regular 1 fps, phase 0 | f758/r1 (38.06 s) counted exit on c8. f778/r1 (39.06 s) moved back across but hit the earlier entry cooldown. f798/r0 (40.07 s) was blocked by `exit_already_counted_for_track` after moving 491.9→450.4. | At f758/r1 the source association is unresolved and c60 seeds on the left. f778/r1 records an entry and f798/r0 records the exit on c60. Stock IDs 324/195 continue from f778/r1 to f798/r0. | Recovered loss at f798/r0. The f758/r1 exit is a separate proxy-supported new loss. The f778/r1 entry joins different stock paths. |
| Dense ByteTrack, irregular 1 fps, phase 0, stock source competition | The 32.44 s row f646/r1 was already on the left in its assigned generation. | f646/r1 remains on the left in its generation, 382.7→443.0, and emits no exit. | The separately documented stock source switch persists. |

### Cadence event ledger (E2)

Compare delivered direction at the same source frame index and zero-based
detector row. A minus or plus marks a post-D-only or E-only emission. Each
emitting segment lists the previous observed frame of its physical counter
ID and its two coordinates relative to x=480. The alternate-run column
shows what happened to the same detector row, including fresh state and
direction guards. Stock ByteTrack and BoT-SORT IDs come from the independent
9.96 fps traces used in C-R1-1. They are numeric proxies. A question mark
marks incomplete evidence. A supported proxy loss has at least one stock ID
shared across the emitting segment and measured endpoints that straddle the
line. A known-split proxy has available stock IDs but none shared.

There were 141 post-D-only emissions and 54 E-only emissions. Two pairs were
retimed. Among the other removals, 100 join different stock paths, 10 are
possible phantoms or jitter with incomplete corroboration, and 29 are
proxy-supported new losses. Of the additions, 16 recover a proxy-supported
transition and 36 are gains with their evidence noted below. The new losses
include conservative fresh starts at some crowded or sparse detections, so
the lower counts alone cannot establish an accuracy gain. No human-verified
crossing labels were available.

<details>
<summary>All 195 changed cadence event rows</summary>

#### Doorway · bytetrack · 5 fps · phase 0

| Event | Frame/row, source and physical ID in emitting run | Raw x | Stock proxy IDs (ByteTrack/BoT-SORT) | Counter x | Same row in other run | Classification |
| --- | --- | ---: | --- | ---: | --- | --- |
| +exit | f148/r7 s19 → f160/r4 s19 c19 | 476.2→472.9 | 44/39→44/39 | 475.8→473.6 | c11 source, 475.8→473.6, movement_below_threshold | Gain · Proxy support is incomplete |
| −exit | f148/r6 s42 → f204/r7 s54 c14 | 474.5→215.5 | 18/17→67/60 | 474.3→216.4 | c26 detector, fresh at 216.4 | Phantom removal · Available proxy IDs change across the emitting segment |
| −entry | f196/r10 s4 → f208/r7 s55 c4 | 452.4→524.1 | 4/4→70/62 | 452.1→524.2 | c27 detector, fresh at 524.2 | Phantom removal · Available proxy IDs change across the emitting segment |
| −exit | f308/r10 s69 → f316/r6 s88 c4 | 484.4→467.4 | 83/71→110/100 | 486.9→467.9 | c41 detector, fresh at 467.9 | Phantom removal · Available proxy IDs change across the emitting segment |
| +exit | f530/r8 s188 → f558/r2 s188 c76 | 486.6→440.3 | 256/214→253/3 | 490.3→439.1 | c23 source, 427.4→439.1, counted_exit, prior exit | Gain · Proxy IDs change |
| −exit | f566/r7 s6 → f570/r4 s34 c6 | 482.8→446.7 | 135/112→135/112 | 481.0→446.7 | c87 detector, fresh at 446.7 | Retimed · Same-direction track proxy at f582/r1 |
| +exit | f566/r7 s6 → f582/r1 s6 c6 | 482.8→422.5 | 135/112→135/112 | 481.0→423.6 | c6 source, 424.6→423.6, counted_exit, prior exit | Retimed · Same-direction track proxy at f570/r4 |

#### Doorway · botsort · 5 fps · phase 0

| Event | Frame/row, source and physical ID in emitting run | Raw x | Stock proxy IDs (ByteTrack/BoT-SORT) | Counter x | Same row in other run | Classification |
| --- | --- | ---: | --- | ---: | --- | --- |
| −entry | f196/r10 s51 → f208/r7 s53 c11 | 452.4→524.1 | 4/4→70/62 | 452.5→524.2 | c24 detector, fresh at 524.2 | Phantom removal · Available proxy IDs change across the emitting segment |
| −exit | f308/r10 s67 → f316/r6 s87 c11 | 484.4→467.4 | 83/71→110/100 | 488.2→467.9 | c33 detector, fresh at 467.9 | Phantom removal · Available proxy IDs change across the emitting segment |
| −entry | f404/r9 s56 → f420/r10 s136 c14 | 476.0→503.7 | 140/122→179/158 | 473.3→501.1 | c50 detector, fresh at 501.1 | Phantom removal · Available proxy IDs change across the emitting segment |
| +exit | f530/r8 s173 → f554/r4 s173 c67 | 486.6→429.7 | 256/214→253/3 | 490.3→429.2 | c23 source, 439.8→429.2, counted_exit, prior exit | Gain · Proxy IDs change |
| +exit | f1156/r0 s273 → f1160/r0 s273 c111 | 478.7→473.4 | 477/417→477/417 | 481.4→474.5 | c34 source, 481.4→474.5, exit_already_counted_for_track, prior exit | Gain · Proxy support is incomplete |

#### Doorway · bytetrack · 5 fps · phase 0.5

| Event | Frame/row, source and physical ID in emitting run | Raw x | Stock proxy IDs (ByteTrack/BoT-SORT) | Counter x | Same row in other run | Classification |
| --- | --- | ---: | --- | ---: | --- | --- |
| +exit | f62/r9 s21 → f82/r9 s21 c13 | 474.2→473.2 | 18/17→18/17 | 474.1→473.2 | c12 source, fresh at 473.2 | Gain · Proxy support is incomplete |
| −entry | f158/r5 s18 → f206/r5 s52 c11 | 445.2→523.4 | 4/4→70/62 | 448.7→522.9 | c23 detector, fresh at 522.9 | Phantom removal · Available proxy IDs change across the emitting segment |
| −entry | f402/r8 s100 → f414/r10 s132 c6 | 478.3→486.2 | 140/122→–/– | 478.2→487.4 | c53 detector, fresh at 487.4 | Phantom removal? · Proxy corroboration incomplete |
| −entry | f564/r9 s179 → f572/r8 s151 c4 | 426.1→634.1 | 253/3→–/– | 421.8→634.2 | c78 detector, fresh at 634.2 | Phantom removal? · Proxy corroboration incomplete |

#### Doorway · botsort · 5 fps · phase 0.5

| Event | Frame/row, source and physical ID in emitting run | Raw x | Stock proxy IDs (ByteTrack/BoT-SORT) | Counter x | Same row in other run | Classification |
| --- | --- | ---: | --- | ---: | --- | --- |
| +exit | f62/r9 s21 → f82/r9 s21 c12 | 474.2→473.2 | 18/17→18/17 | 474.1→473.2 | c12 source, fresh at 473.2 | Gain · Proxy support is incomplete |
| −entry | f158/r5 s18 → f206/r5 s51 c11 | 445.2→523.4 | 4/4→70/62 | 448.9→522.9 | c22 detector, fresh at 522.9 | Phantom removal · Available proxy IDs change across the emitting segment |
| −entry | f402/r8 s97 → f414/r10 s128 c15 | 478.3→486.2 | 140/122→–/– | 477.4→487.4 | c49 detector, fresh at 487.4 | Phantom removal? · Proxy corroboration incomplete |
| −entry | f568/r8 s108 → f572/r7 s6 c7 | 464.5→512.1 | 135/112→244/206 | 473.2→511.3 | c79 detector, fresh at 511.3 | Phantom removal · Available proxy IDs change across the emitting segment |
| −entry | f564/r9 s170 → f572/r8 s144 c4 | 426.1→634.1 | 253/3→–/– | 420.3→634.1 | c80 detector, fresh at 634.1 | Phantom removal? · Proxy corroboration incomplete |
| +exit | f604/r4 s6 → f608/r3 s6 c79 | 485.5→474.0 | 244/206→244/206 | 489.5→478.0 | c7 source, 489.5→478.0, exit_cooldown_active, prior entry | Retimed · Same-direction track proxy at f644/r1 |
| −exit | f640/r1 s6 → f644/r1 s6 c7 | 490.5→466.4 | 244/206→244/206 | 496.8→476.0 | c79 source, 496.8→476.0, exit_already_counted_for_track, prior exit | Retimed · Same-direction track proxy at f608/r3 |
| +entry | f644/r4 s108 → f648/r4 s108 c77 | 489.3→509.5 | 135/112→135/112 | 477.3→498.1 | c15 source, 477.3→498.1, entry_already_counted_for_track, prior entry | Gain · Proxy support is incomplete |
| −entry | f990/r2 s251 → f998/r8 s257 c31 | 453.4→522.4 | 370/322→370/322 | 438.9→517.6 | c96 detector, fresh at 517.6 | New loss · Proxy path changes sides |
| −entry | f1010/r2 s251 → f1018/r1 s251 c33 | 481.5→559.7 | 377/327→377/327 | 468.8→549.3 | c98 detector, fresh at 549.3 | Jitter removal? · The measured endpoints do not cross in that direction |

#### Doorway · bytetrack · 3 fps · phase 0

| Event | Frame/row, source and physical ID in emitting run | Raw x | Stock proxy IDs (ByteTrack/BoT-SORT) | Counter x | Same row in other run | Classification |
| --- | --- | ---: | --- | ---: | --- | --- |
| −entry | f154/r6 s33 → f214/r4 s41 c11 | 454.3→538.7 | 4/4→70/62 | 454.5→535.6 | c21 detector, fresh at 535.6 | Phantom removal · Available proxy IDs change across the emitting segment |
| +exit | f566/r7 s132 → f598/r7 s132 c57 | 482.8→453.5 | 135/112→135/112 | 486.6→454.4 | c4 motion, 428.1→454.4, movement_below_threshold, prior exit | Recovered loss · Proxy path changes sides and D supplied no count on the transition |
| +entry | f970/r0 s132 → f976/r0 s132 c73 | 450.2→492.9 | 358/311→358/311 | 480.9→491.1 | c4 source, 480.9→491.1, counted_entry, prior entry | Gain · Proxy path changes sides |
| +entry | f990/r2 s132 → f996/r7 s132 c75 | 453.4→497.7 | 370/322→370/322 | 484.0→495.2 | c4 source, 484.0→495.2, counted_entry, prior entry | Gain · Proxy path changes sides |

#### Doorway · botsort · 3 fps · phase 0

| Event | Frame/row, source and physical ID in emitting run | Raw x | Stock proxy IDs (ByteTrack/BoT-SORT) | Counter x | Same row in other run | Classification |
| --- | --- | ---: | --- | ---: | --- | --- |
| −exit | f34/r8 s4 → f40/r7 s16 c4 | 476.9→440.9 | 4/4→14/14 | 476.9→443.0 | c11 detector, fresh at 443.0 | Phantom removal · Available proxy IDs change across the emitting segment |
| +exit | f154/r7 s34 → f160/r4 s34 c17 | 474.2→472.9 | 44/39→44/39 | 474.6→473.3 | c4 source, 474.6→473.3, movement_below_threshold, prior exit | Gain · Proxy support is incomplete |
| −entry | f154/r6 s4 → f214/r4 s41 c11 | 454.3→538.7 | 4/4→70/62 | 455.4→535.6 | c21 detector, fresh at 535.6 | Phantom removal · Available proxy IDs change across the emitting segment |
| +exit | f606/r7 s112 → f612/r5 s112 c61 | 472.6→471.5 | 135/112→135/112 | 474.5→472.1 | c4 source, 474.5→472.1, movement_below_threshold, prior entry | Gain · Proxy support is incomplete |
| +entry | f644/r4 s112 → f652/r3 s112 c61 | 489.3→514.4 | 135/112→135/112 | 477.8→501.1 | c4 source, 477.8→501.1, entry_already_counted_for_track, prior entry | Gain · Proxy support is incomplete |
| −exit | f672/r2 s112 → f678/r1 s112 c4 | 468.0→461.0 | 135/112→135/112 | 482.4→468.7 | c61 source, 482.4→468.7, exit_cooldown_active, prior entry | Jitter removal? · The measured endpoints do not cross in that direction |

#### Doorway · bytetrack · 3 fps · phase 0.5

| Event | Frame/row, source and physical ID in emitting run | Raw x | Stock proxy IDs (ByteTrack/BoT-SORT) | Counter x | Same row in other run | Classification |
| --- | --- | ---: | --- | ---: | --- | --- |
| −entry | f196/r10 s41 → f210/r5 s43 c10 | 452.4→533.6 | 4/4→70/62 | 453.7→531.7 | c28 detector, fresh at 531.7 | Phantom removal · Available proxy IDs change across the emitting segment |
| −exit | f296/r4 s54 → f322/r2 s73 c10 | 513.3→449.7 | 83/71→110/100 | 513.1→453.2 | c36 detector, fresh at 453.2 | Phantom removal · Available proxy IDs change across the emitting segment |
| −exit | f1000/r9 s232 → f1006/r7 s235 c33 | 532.5→435.2 | 370/322→377/327 | 525.7→432.6 | c85 detector, fresh at 432.6 | Phantom removal · Available proxy IDs change across the emitting segment |
| −entry | f1006/r7 s235 → f1020/r0 s232 c33 | 435.2→561.3 | 377/327→377/327 | 432.6→559.0 | c84 source, 525.7→559.0, no transition | New loss · Proxy path changes sides |

#### Doorway · botsort · 3 fps · phase 0.5

| Event | Frame/row, source and physical ID in emitting run | Raw x | Stock proxy IDs (ByteTrack/BoT-SORT) | Counter x | Same row in other run | Classification |
| --- | --- | ---: | --- | ---: | --- | --- |
| −entry | f196/r10 s41 → f210/r5 s44 c13 | 452.4→533.6 | 4/4→70/62 | 453.7→531.7 | c27 detector, fresh at 531.7 | Phantom removal · Available proxy IDs change across the emitting segment |
| −exit | f296/r4 s54 → f322/r2 s72 c13 | 513.3→449.7 | 83/71→110/100 | 513.3→453.2 | c35 detector, fresh at 453.2 | Phantom removal · Available proxy IDs change across the emitting segment |
| −entry | f562/r8 s114 → f576/r3 s126 c5 | 389.5→627.3 | 253/3→289/244 | 409.5→627.5 | c60 detector, fresh at 627.5 | Phantom removal · Available proxy IDs change across the emitting segment |
| −entry | f588/r8 s87 → f616/r0 s87 c17 | 445.2→504.0 | 261/218→289/244 | 468.9→495.2 | c64 detector, fresh at 495.2 | Phantom removal · Available proxy IDs change across the emitting segment |
| +exit | f616/r0 s87 → f622/r7 s87 c64 | 504.0→462.1 | 289/244→289/244 | 495.2→471.3 | c17 source, 495.2→471.3, exit_cooldown_active, prior entry | Recovered loss · Proxy path changes sides and D supplied no count on the transition |
| −exit | f1000/r9 s207 → f1006/r7 s210 c35 | 532.5→435.2 | 370/322→377/327 | 525.7→432.6 | c80 detector, fresh at 432.6 | Phantom removal · Available proxy IDs change across the emitting segment |
| −entry | f1006/r7 s210 → f1020/r0 s207 c35 | 435.2→561.3 | 377/327→377/327 | 432.6→559.4 | c78 source, 525.7→559.4, no transition | New loss · Proxy path changes sides |

#### Doorway · bytetrack · 1 fps · phase 0

| Event | Frame/row, source and physical ID in emitting run | Raw x | Stock proxy IDs (ByteTrack/BoT-SORT) | Counter x | Same row in other run | Classification |
| --- | --- | ---: | --- | ---: | --- | --- |
| −exit | f300/r3 s8 → f340/r1 s8 c8 | 656.6→469.4 | 3/24→110/100 | 656.6→469.4 | c27 detector, fresh at 469.4 | Phantom removal · Available proxy IDs change across the emitting segment |
| +entry | f518/r5 s6 → f538/r3 s6 c46 | 481.2→494.3 | 244/206→244/206 | 481.2→494.3 | c3 source, 481.2→494.3, movement_below_threshold | Gain · Proxy support is incomplete |
| −entry | f558/r2 s8 → f578/r7 s8 c8 | 440.3→526.9 | 253/3→244/206 | 440.3→526.9 | c50 detector, fresh at 526.9 | Phantom removal · Available proxy IDs change across the emitting segment |
| −exit | f618/r2 s24 → f658/r7 s24 c4 | 495.8→358.1 | 289/244→244/206 | 495.8→358.1 | c57 detector, fresh at 358.1 | Phantom removal · Available proxy IDs change across the emitting segment |
| −exit | f738/r0 s8 → f758/r1 s8 c8 | 518.9→395.5 | 209/170→209/170 | 518.9→395.5 | c60 detector, fresh at 395.5 | New loss · Proxy path changes sides |
| +entry | f758/r1 s8 → f778/r1 s8 c60 | 395.5→491.9 | 209/170→324/195 | 395.5→491.9 | c8 source, 395.5→491.9, entry_cooldown_active, prior exit | Gain · Proxy IDs change |
| +exit | f778/r1 s8 → f798/r0 s8 c60 | 491.9→450.4 | 324/195→324/195 | 491.9→450.4 | c8 source, 491.9→450.4, exit_already_counted_for_track, prior exit | Recovered loss · Proxy path changes sides and D supplied no count on the transition |
| +exit | f1016/r6 s71 → f1036/r4 s71 c63 | 531.1→454.9 | 377/327→403/355 | 531.1→454.9 | c8 source, 531.1→454.9, exit_already_counted_for_track, prior exit | Gain · Proxy IDs change |
| −exit | f1056/r1 s71 → f1076/r9 s71 c8 | 526.6→408.7 | 403/355→–/– | 526.6→408.7 | c63 source, 526.6→408.7, exit_cooldown_active, prior entry | Phantom removal? · Proxy corroboration incomplete |

#### Doorway · botsort · 1 fps · phase 0

| Event | Frame/row, source and physical ID in emitting run | Raw x | Stock proxy IDs (ByteTrack/BoT-SORT) | Counter x | Same row in other run | Classification |
| --- | --- | ---: | --- | ---: | --- | --- |
| −exit | f300/r5 s4 → f340/r1 s31 c4 | 503.1→469.4 | 83/71→110/100 | 503.1→469.4 | c25 detector, fresh at 469.4 | Phantom removal · Available proxy IDs change across the emitting segment |
| −entry | f340/r1 s31 → f360/r6 s35 c4 | 469.4→544.5 | 110/100→140/122 | 469.4→544.5 | c27 detector, fresh at 544.5 | Phantom removal · Available proxy IDs change across the emitting segment |
| +entry | f340/r1 s31 → f380/r3 s31 c25 | 469.4→502.9 | 110/100→140/122 | 469.4→502.9 | c16 detector, fresh at 502.9 | Gain · Proxy IDs change |
| −entry | f400/r8 s31 → f420/r10 s31 c16 | 475.1→503.7 | 140/122→179/158 | 475.1→503.7 | c25 source, 475.1→503.7, entry_cooldown_active, prior exit | Phantom removal · Available proxy IDs change across the emitting segment |
| +entry | f518/r5 s6 → f538/r3 s6 c42 | 481.2→494.3 | 244/206→244/206 | 481.2→494.3 | c3 source, 481.2→494.3, movement_below_threshold | Gain · Proxy support is incomplete |
| −entry | f558/r2 s30 → f578/r7 s30 c8 | 440.3→526.9 | 253/3→244/206 | 440.3→526.9 | c46 detector, fresh at 526.9 | Phantom removal · Available proxy IDs change across the emitting segment |
| −exit | f738/r3 s56 → f758/r1 s56 c14 | 604.0→395.5 | 324/195→209/170 | 604.0→395.5 | c55 detector, fresh at 395.5 | Phantom removal · Available proxy IDs change across the emitting segment |
| +exit | f1016/r6 s70 → f1036/r4 s70 c60 | 531.1→454.9 | 377/327→403/355 | 531.1→454.9 | c4 source, 531.1→454.9, exit_already_counted_for_track, prior exit | Gain · Proxy IDs change |
| −exit | f1056/r1 s70 → f1076/r9 s70 c4 | 526.6→408.7 | 403/355→–/– | 526.6→408.7 | c60 source, 526.6→408.7, exit_cooldown_active, prior entry | Phantom removal? · Proxy corroboration incomplete |

#### Doorway · bytetrack · 1 fps · phase 0.5

| Event | Frame/row, source and physical ID in emitting run | Raw x | Stock proxy IDs (ByteTrack/BoT-SORT) | Counter x | Same row in other run | Classification |
| --- | --- | ---: | --- | ---: | --- | --- |
| −exit | f290/r7 s21 → f310/r9 s21 c11 | 575.0→479.9 | 44/39→83/71 | 575.0→479.9 | c24 detector, fresh at 479.9 | Phantom removal · Available proxy IDs change across the emitting segment |
| −exit | f608/r1 s43 → f648/r1 s43 c17 | 578.3→438.0 | 289/244→244/206 | 578.3→438.0 | c46 source, fresh at 438.0 | Phantom removal · Available proxy IDs change across the emitting segment |
| −entry | f888/r0 s43 → f928/r1 s66 c17 | 363.6→537.4 | 324/195→324/195 | 363.6→537.4 | c53 detector, fresh at 537.4 | New loss · Proxy path changes sides |
| +entry | f948/r0 s66 → f966/r0 s66 c53 | 473.2→546.5 | 353/307→353/307 | 473.2→546.5 | c17 source, 473.2→546.5, entry_cooldown_active, prior exit | Recovered loss · Proxy path changes sides and D supplied no count on the transition |

#### Doorway · botsort · 1 fps · phase 0.5

| Event | Frame/row, source and physical ID in emitting run | Raw x | Stock proxy IDs (ByteTrack/BoT-SORT) | Counter x | Same row in other run | Classification |
| --- | --- | ---: | --- | ---: | --- | --- |
| −exit | f290/r7 s20 → f310/r9 s20 c11 | 575.0→479.9 | 44/39→83/71 | 575.0→479.9 | c25 detector, fresh at 479.9 | Phantom removal · Available proxy IDs change across the emitting segment |
| −exit | f548/r3 s43 → f588/r8 s43 c15 | 706.4→445.2 | 274/228→261/218 | 706.4→445.2 | c45 detector, fresh at 445.2 | Phantom removal · Available proxy IDs change across the emitting segment |
| −entry | f628/r0 s46 → f648/r4 s46 c14 | 440.2→509.5 | 135/112→135/112 | 440.2→509.5 | c50 detector, fresh at 509.5 | New loss · Proxy path changes sides |
| −exit | f628/r1 s20 → f668/r9 s20 c11 | 711.5→387.8 | 209/170→244/206 | 711.5→387.8 | c52 detector, fresh at 387.8 | Phantom removal · Available proxy IDs change across the emitting segment |
| +exit | f668/r2 s47 → f688/r1 s47 c54 | 478.0→464.6 | 135/112→135/112 | 478.0→464.6 | c2 source, 478.0→464.6, exit_cooldown_active, prior entry | Gain · Proxy support is incomplete |
| −exit | f748/r0 s43 → f768/r3 s43 c15 | 580.5→380.4 | 324/195→209/170 | 580.5→380.4 | c58 detector, fresh at 380.4 | Phantom removal · Available proxy IDs change across the emitting segment |
| −entry | f1006/r7 s20 → f1086/r0 s20 c20 | 435.2→503.5 | 377/327→438/384 | 435.2→503.5 | c69 detector, fresh at 503.5 | Phantom removal · Available proxy IDs change across the emitting segment |

#### Doorway · bytetrack · 0.5 fps · phase 0

| Event | Frame/row, source and physical ID in emitting run | Raw x | Stock proxy IDs (ByteTrack/BoT-SORT) | Counter x | Same row in other run | Classification |
| --- | --- | ---: | --- | ---: | --- | --- |
| −exit | f558/r5 s47 → f598/r7 s53 c23 | 498.5→453.5 | 135/112→135/112 | 498.5→453.5 | c42 detector, fresh at 453.5 | New loss · Proxy path changes sides |

#### Doorway · botsort · 0.5 fps · phase 0

| Event | Frame/row, source and physical ID in emitting run | Raw x | Stock proxy IDs (ByteTrack/BoT-SORT) | Counter x | Same row in other run | Classification |
| --- | --- | ---: | --- | ---: | --- | --- |
| −entry | f400/r8 s29 → f440/r10 s29 c14 | 475.1→527.9 | 140/122→179/158 | 475.1→527.9 | c28 detector, fresh at 527.9 | Phantom removal · Available proxy IDs change across the emitting segment |
| −entry | f478/r0 s25 → f518/r3 s44 c13 | 473.0→514.6 | 3/24→204/209 | 473.0→514.6 | c34 detector, fresh at 514.6 | Phantom removal · Available proxy IDs change across the emitting segment |
| −exit | f558/r5 s45 → f598/r7 s51 c17 | 498.5→453.5 | 135/112→135/112 | 498.5→453.5 | c44 detector, fresh at 453.5 | New loss · Proxy path changes sides |

#### Doorway · bytetrack · 0.5 fps · phase 0.5

| Event | Frame/row, source and physical ID in emitting run | Raw x | Stock proxy IDs (ByteTrack/BoT-SORT) | Counter x | Same row in other run | Classification |
| --- | --- | ---: | --- | ---: | --- | --- |
| −exit | f300/r5 s18 → f340/r5 s18 c6 | 503.1→477.3 | 83/71→9/9 | 503.1→477.3 | c23 detector, fresh at 477.3 | Phantom removal · Available proxy IDs change across the emitting segment |
| −entry | f300/r4 s5 → f340/r8 s5 c4 | 444.5→546.6 | 9/9→118/75 | 444.5→546.6 | c21 detector, fresh at 546.6 | Phantom removal · Available proxy IDs change across the emitting segment |
| +exit | f340/r5 s18 → f380/r2 s18 c23 | 477.3→451.6 | 9/9→9/9 | 477.3→451.6 | c6 source, 477.3→451.6, exit_already_counted_for_track, prior exit | Gain · Proxy support is incomplete |
| −exit | f538/r3 s31 → f618/r5 s31 c15 | 494.3→458.9 | 244/206→135/112 | 494.3→458.9 | c36 detector, fresh at 458.9 | Phantom removal · Available proxy IDs change across the emitting segment |
| −exit | f618/r0 s46 → f658/r7 s46 c17 | 752.5→358.1 | 209/170→244/206 | 752.5→358.1 | c40 detector, fresh at 358.1 | Phantom removal · Available proxy IDs change across the emitting segment |
| −exit | f778/r1 s51 → f858/r0 s51 c18 | 491.9→442.0 | 324/195→324/195 | 491.9→442.0 | c47 detector, fresh at 442.0 | New loss · Proxy path changes sides |

#### Doorway · botsort · 0.5 fps · phase 0.5

| Event | Frame/row, source and physical ID in emitting run | Raw x | Stock proxy IDs (ByteTrack/BoT-SORT) | Counter x | Same row in other run | Classification |
| --- | --- | ---: | --- | ---: | --- | --- |
| −exit | f618/r0 s46 → f658/r7 s46 c18 | 752.5→358.1 | 209/170→244/206 | 752.5→358.1 | c35 detector, fresh at 358.1 | Phantom removal · Available proxy IDs change across the emitting segment |
| −exit | f738/r3 s50 → f778/r0 s50 c17 | 604.0→233.4 | 324/195→318/281 | 604.0→233.4 | c38 detector, fresh at 233.4 | Phantom removal · Available proxy IDs change across the emitting segment |
| −exit | f778/r1 s7 → f858/r0 s7 c6 | 491.9→442.0 | 324/195→324/195 | 491.9→442.0 | c41 detector, fresh at 442.0 | New loss · Proxy path changes sides |

#### Doorway · bytetrack · irregular · phase 0

| Event | Frame/row, source and physical ID in emitting run | Raw x | Stock proxy IDs (ByteTrack/BoT-SORT) | Counter x | Same row in other run | Classification |
| --- | --- | ---: | --- | ---: | --- | --- |
| −exit | f314/r1 s30 → f334/r1 s30 c8 | 542.4→452.2 | 30/75→110/100 | 542.4→452.2 | c26 detector, fresh at 452.2 | Phantom removal · Available proxy IDs change across the emitting segment |
| −entry | f334/r1 s30 → f374/r0 s30 c8 | 452.2→522.8 | 110/100→140/122 | 452.2→522.8 | c28 detector, fresh at 522.8 | Phantom removal · Available proxy IDs change across the emitting segment |
| +exit | f374/r0 s30 → f400/r8 s30 c28 | 522.8→475.1 | 140/122→140/122 | 522.8→475.1 | c8 source, 522.8→475.1, exit_cooldown_active, prior entry | Recovered loss · Proxy path changes sides and D supplied no count on the transition |
| −exit | f518/r3 s49 → f544/r4 s49 c8 | 514.6→465.0 | 204/209→253/3 | 514.6→465.0 | c44 detector, fresh at 465.0 | Phantom removal · Available proxy IDs change across the emitting segment |
| +exit | f580/r6 s49 → f606/r3 s49 c44 | 501.3→474.4 | 261/218→244/206 | 501.3→474.4 | c8 source, 501.3→474.4, exit_cooldown_active, prior entry | Gain · Proxy IDs change |
| −exit | f580/r3 s62 → f632/r9 s68 c6 | 526.8→382.7 | 244/206→289/244 | 526.8→382.7 | c53 detector, fresh at 382.7 | Phantom removal · Available proxy IDs change across the emitting segment |
| −exit | f646/r4 s49 → f672/r2 s49 c8 | 510.5→468.0 | 135/112→135/112 | 510.5→468.0 | c44 source, 510.5→468.0, exit_already_counted_for_track, prior exit | New loss · Proxy path changes sides |
| +exit | f908/r0 s8 → f974/r6 s8 c25 | 484.8→219.8 | 324/195→318/281 | 484.8→219.8 | c24 detector, fresh at 219.8 | Gain · Proxy IDs change |

#### Doorway · botsort · irregular · phase 0

| Event | Frame/row, source and physical ID in emitting run | Raw x | Stock proxy IDs (ByteTrack/BoT-SORT) | Counter x | Same row in other run | Classification |
| --- | --- | ---: | --- | ---: | --- | --- |
| −entry | f334/r1 s28 → f374/r0 s28 c8 | 452.2→522.8 | 110/100→140/122 | 452.2→522.8 | c26 detector, fresh at 522.8 | Phantom removal · Available proxy IDs change across the emitting segment |
| +exit | f374/r0 s28 → f400/r8 s28 c26 | 522.8→475.1 | 140/122→140/122 | 522.8→475.1 | c8 source, 522.8→475.1, exit_cooldown_active, prior entry | Recovered loss · Proxy path changes sides and D supplied no count on the transition |
| +entry | f400/r8 s28 → f426/r0 s28 c26 | 475.1→502.2 | 140/122→3/24 | 475.1→502.2 | c8 source, 475.1→502.2, entry_already_counted_for_track, prior entry | Gain · Proxy IDs change |
| −exit | f518/r3 s8 → f544/r4 s8 c12 | 514.6→465.0 | 204/209→253/3 | 514.6→465.0 | c44 detector, fresh at 465.0 | Phantom removal · Available proxy IDs change across the emitting segment |
| −exit | f558/r5 s52 → f580/r2 s65 c18 | 498.5→423.5 | 135/112→135/112 | 498.5→423.5 | c52 detector, fresh at 423.5 | New loss · Proxy path changes sides |
| +exit | f580/r6 s8 → f606/r3 s8 c44 | 501.3→474.4 | 261/218→244/206 | 501.3→474.4 | c12 source, 501.3→474.4, exit_cooldown_active, prior entry | Gain · Proxy IDs change |
| +exit | f908/r0 s28 → f974/r6 s28 c26 | 484.8→219.8 | 324/195→318/281 | 484.8→219.8 | c23 detector, fresh at 219.8 | Gain · Proxy IDs change |

#### Doorway · botsort · irregular · phase 0.5

| Event | Frame/row, source and physical ID in emitting run | Raw x | Stock proxy IDs (ByteTrack/BoT-SORT) | Counter x | Same row in other run | Classification |
| --- | --- | ---: | --- | ---: | --- | --- |
| −entry | f452/r10 s28 → f484/r7 s28 c12 | 217.7→512.8 | 178/157→204/180 | 217.7→512.8 | c37 detector, fresh at 512.8 | Phantom removal · Available proxy IDs change across the emitting segment |
| −entry | f568/r5 s50 → f590/r2 s8 c22 | 467.5→611.6 | 244/206→289/244 | 467.5→611.6 | c52 detector, fresh at 611.6 | Phantom removal · Available proxy IDs change across the emitting segment |

#### Doorway · bytetrack · live-shaped · phase 0

| Event | Frame/row, source and physical ID in emitting run | Raw x | Stock proxy IDs (ByteTrack/BoT-SORT) | Counter x | Same row in other run | Classification |
| --- | --- | ---: | --- | ---: | --- | --- |
| −exit | f488/r4 s32 → f524/r3 s32 c17 | 513.5→471.4 | 204/180→244/206 | 513.5→471.4 | c45 detector, fresh at 471.4 | Phantom removal · Available proxy IDs change across the emitting segment |
| +entry | f488/r8 s4 → f544/r3 s4 c42 | 482.1→540.3 | 179/158→135/112 | 482.1→540.3 | c16 source, 538.1→540.3, counted_entry, prior entry | Gain · Proxy IDs change |
| +exit | f544/r1 s32 → f562/r6 s32 c45 | 496.8→467.0 | 244/206→244/206 | 496.8→467.0 | c17 source, 496.8→467.0, exit_cooldown_active, prior entry | Recovered loss · Proxy path changes sides and D supplied no count on the transition |
| −exit | f562/r4 s4 → f622/r2 s4 c16 | 495.6→450.3 | 135/112→135/112 | 495.6→450.3 | c50 detector, fresh at 450.3 | New loss · Proxy path changes sides |
| −exit | f596/r4 s32 → f622/r7 s32 c17 | 502.9→462.1 | 244/206→289/244 | 502.9→462.1 | c51 detector, fresh at 462.1 | Phantom removal · Available proxy IDs change across the emitting segment |
| +exit | f656/r1 s32 → f676/r2 s32 c51 | 519.9→462.5 | 135/112→135/112 | 519.9→462.5 | c17 source, 519.9→462.5, exit_cooldown_active, prior entry | Recovered loss · Proxy path changes sides and D supplied no count on the transition |
| −entry | f996/r9 s80 → f1044/r6 s80 c25 | 332.3→567.2 | 375/327→377/327 | 332.3→567.2 | c70 detector, fresh at 567.2 | New loss · Proxy path changes sides |
| −exit | f1058/r0 s77 → f1076/r9 s77 c24 | 516.5→408.7 | 403/355→–/– | 516.5→408.7 | c73 detector, fresh at 408.7 | Phantom removal? · Proxy corroboration incomplete |
| −exit | f1122/r6 s91 → f1158/r0 s103 c12 | 555.1→478.2 | 474/355→477/417 | 555.1→478.2 | c86 detector, fresh at 478.2 | Phantom removal · Available proxy IDs change across the emitting segment |
| −entry | f1158/r0 s103 → f1180/r3 s91 c12 | 478.2→539.6 | 477/417→474/432 | 478.2→539.6 | c75 source, 555.1→539.6, no transition | Phantom removal · Available proxy IDs change across the emitting segment |

#### Doorway · botsort · live-shaped · phase 0

| Event | Frame/row, source and physical ID in emitting run | Raw x | Stock proxy IDs (ByteTrack/BoT-SORT) | Counter x | Same row in other run | Classification |
| --- | --- | ---: | --- | ---: | --- | --- |
| −entry | f562/r8 s28 → f578/r3 s70 c3 | 389.5→530.4 | 253/3→261/218 | 389.5→530.4 | c42 detector, fresh at 530.4 | Phantom removal · Available proxy IDs change across the emitting segment |
| −exit | f562/r4 s55 → f596/r9 s55 c13 | 495.6→449.7 | 135/112→135/112 | 495.6→449.7 | c43 detector, fresh at 449.7 | New loss · Proxy path changes sides |
| −exit | f596/r0 s70 → f622/r7 s70 c3 | 606.7→462.1 | 289/244→289/244 | 606.7→462.1 | c44 detector, fresh at 462.1 | New loss · Proxy path changes sides |
| +entry | f622/r7 s70 → f638/r4 s70 c44 | 462.1→485.8 | 289/244→244/206 | 462.1→485.8 | c3 source, 462.1→485.8, entry_cooldown_active, prior exit | Gain · Proxy IDs change |
| −entry | f638/r4 s70 → f656/r1 s70 c3 | 485.8→519.9 | 244/206→135/112 | 485.8→519.9 | c44 source, 485.8→519.9, entry_already_counted_for_track, prior entry | Phantom removal · Available proxy IDs change across the emitting segment |
| +exit | f656/r1 s70 → f676/r2 s70 c44 | 519.9→462.5 | 135/112→135/112 | 519.9→462.5 | c3 source, 519.9→462.5, exit_cooldown_active, prior entry | Recovered loss · Proxy path changes sides and D supplied no count on the transition |
| +entry | f892/r0 s70 → f910/r0 s70 c44 | 412.7→486.3 | 324/195→324/195 | 412.7→486.3 | c3 source, 412.7→486.3, entry_already_counted_for_track, prior entry | Recovered loss · Proxy path changes sides and D supplied no count on the transition |
| −entry | f946/r0 s70 → f964/r0 s70 c3 | 467.2→532.6 | 353/307→353/307 | 467.2→532.6 | c44 source, 467.2→532.6, entry_cooldown_active, prior exit | New loss · Proxy path changes sides |
| −entry | f996/r9 s86 → f1044/r6 s86 c23 | 332.3→567.2 | 375/327→377/327 | 332.3→567.2 | c62 detector, fresh at 567.2 | New loss · Proxy path changes sides |
| −exit | f1058/r0 s70 → f1076/r9 s70 c3 | 516.5→408.7 | 403/355→–/– | 516.5→408.7 | c44 source, 516.5→408.7, exit_already_counted_for_track, prior exit | Phantom removal? · Proxy corroboration incomplete |

#### Doorway · bytetrack · live-shaped · phase 0.5

| Event | Frame/row, source and physical ID in emitting run | Raw x | Stock proxy IDs (ByteTrack/BoT-SORT) | Counter x | Same row in other run | Classification |
| --- | --- | ---: | --- | ---: | --- | --- |
| −exit | f290/r4 s12 → f332/r1 s30 c9 | 517.3→447.3 | 83/71→110/100 | 517.3→447.3 | c29 detector, fresh at 447.3 | Phantom removal · Available proxy IDs change across the emitting segment |
| −entry | f332/r1 s30 → f374/r0 s12 c9 | 447.3→522.8 | 110/100→140/122 | 447.3→522.8 | c30 detector, fresh at 522.8 | Phantom removal · Available proxy IDs change across the emitting segment |
| −entry | f554/r9 s50 → f588/r5 s18 c17 | 478.5→611.5 | 244/206→289/244 | 478.5→611.5 | c58 detector, fresh at 611.5 | Phantom removal · Available proxy IDs change across the emitting segment |
| −exit | f572/r1 s7 → f588/r8 s7 c5 | 530.4→445.2 | 261/218→261/218 | 530.4→445.2 | c57 detector, fresh at 445.2 | New loss · Proxy path changes sides |
| −exit | f606/r0 s18 → f632/r9 s18 c17 | 577.4→382.7 | 289/244→289/244 | 577.4→382.7 | c59 detector, fresh at 382.7 | New loss · Proxy path changes sides |
| −exit | f740/r2 s26 → f768/r3 s26 c9 | 599.5→380.4 | 324/195→209/170 | 599.5→380.4 | c65 detector, fresh at 380.4 | Phantom removal · Available proxy IDs change across the emitting segment |
| +exit | f974/r0 s69 → f992/r2 s69 c70 | 486.0→455.0 | 358/311→370/322 | 486.0→455.0 | c9 source, 486.0→455.0, exit_already_counted_for_track, prior exit | Gain · Proxy IDs change |
| −entry | f1006/r7 s69 → f1024/r2 s79 c9 | 435.2→559.9 | 377/327→377/327 | 435.2→559.9 | c75 detector, fresh at 559.9 | New loss · Proxy path changes sides |
| +entry | f1006/r7 s69 → f1054/r5 s69 c70 | 435.2→481.4 | 377/327→403/355 | 435.2→481.4 | c29 detector, fresh at 481.4 | Gain · Proxy IDs change |
| −entry | f1054/r5 s69 → f1086/r0 s69 c29 | 481.4→503.5 | 403/355→438/384 | 481.4→503.5 | c70 source, 481.4→503.5, entry_already_counted_for_track, prior entry | Phantom removal · Available proxy IDs change across the emitting segment |

#### Doorway · botsort · live-shaped · phase 0.5

| Event | Frame/row, source and physical ID in emitting run | Raw x | Stock proxy IDs (ByteTrack/BoT-SORT) | Counter x | Same row in other run | Classification |
| --- | --- | ---: | --- | ---: | --- | --- |
| −entry | f554/r4 s28 → f572/r7 s28 c16 | 429.7→512.1 | 253/3→244/206 | 429.7→512.1 | c54 detector, fresh at 512.1 | Phantom removal · Available proxy IDs change across the emitting segment |
| −exit | f554/r5 s7 → f588/r8 s7 c18 | 707.8→445.2 | 274/228→261/218 | 707.8→445.2 | c57 detector, fresh at 445.2 | Phantom removal · Available proxy IDs change across the emitting segment |
| −exit | f606/r0 s48 → f632/r9 s48 c23 | 577.4→382.7 | 289/244→289/244 | 577.4→382.7 | c59 detector, fresh at 382.7 | New loss · Proxy path changes sides |
| +entry | f606/r3 s28 → f632/r0 s28 c54 | 474.4→523.7 | 244/206→244/206 | 474.4→523.7 | c16 source, 474.4→523.7, entry_cooldown_active, prior exit | Recovered loss · Proxy path changes sides and D supplied no count on the transition |
| +exit | f666/r2 s28 → f686/r1 s28 c54 | 487.5→463.4 | 135/112→135/112 | 487.5→463.4 | c16 source, 487.5→463.4, exit_already_counted_for_track, prior exit | Recovered loss · Proxy path changes sides and D supplied no count on the transition |
| −exit | f740/r2 s33 → f768/r3 s33 c5 | 599.5→380.4 | 324/195→209/170 | 599.5→380.4 | c64 detector, fresh at 380.4 | Phantom removal · Available proxy IDs change across the emitting segment |
| +exit | f974/r0 s71 → f992/r2 s71 c69 | 486.0→455.0 | 358/311→370/322 | 486.0→455.0 | c5 source, 486.0→455.0, exit_already_counted_for_track, prior exit | Gain · Proxy IDs change |
| −entry | f1006/r7 s71 → f1024/r2 s81 c5 | 435.2→559.9 | 377/327→377/327 | 435.2→559.9 | c74 detector, fresh at 559.9 | New loss · Proxy path changes sides |
| +entry | f1006/r7 s71 → f1054/r5 s71 c69 | 435.2→481.4 | 377/327→403/355 | 435.2→481.4 | c30 detector, fresh at 481.4 | Gain · Proxy IDs change |
| −entry | f1054/r5 s71 → f1086/r0 s71 c30 | 481.4→503.5 | 403/355→438/384 | 481.4→503.5 | c69 source, 481.4→503.5, entry_already_counted_for_track, prior entry | Phantom removal · Available proxy IDs change across the emitting segment |

#### Occlusion · bytetrack · 5 fps · phase 0

| Event | Frame/row, source and physical ID in emitting run | Raw x | Stock proxy IDs (ByteTrack/BoT-SORT) | Counter x | Same row in other run | Classification |
| --- | --- | ---: | --- | ---: | --- | --- |
| −entry | f152/r8 s24 → f228/r0 s24 c7 | 236.9→546.4 | 30/28→37/35 | 241.7→546.0 | c13 motion, 593.4→546.0, movement_below_threshold | Phantom removal · Available proxy IDs change across the emitting segment |
| −exit | f256/r7 s62 → f292/r5 s72 c13 | 488.4→415.7 | 53/48→85/79 | 485.7→416.4 | c23 detector, fresh at 416.4 | Phantom removal · Available proxy IDs change across the emitting segment |
| +entry | f356/r0 s18 → f360/r0 s18 c28 | 477.8→484.5 | 90/79→90/79 | 470.9→480.6 | c4 source, 470.9→480.6, entry_cooldown_active, prior exit | Recovered loss · Proxy path changes sides and D supplied no count on the transition |
| −entry | f460/r4 s86 → f510/r0 s88 c4 | 373.0→490.6 | 103/97→110/101 | 373.1→489.2 | c33 detector, fresh at 489.2 | Phantom removal · Available proxy IDs change across the emitting segment |
| +exit | f566/r3 s94 → f606/r0 s109 c37 | 571.3→476.0 | 121/109→138/124 | 569.5→471.8 | c21 detector, fresh at 471.8 | Gain · Proxy IDs change |

#### Occlusion · botsort · 5 fps · phase 0

| Event | Frame/row, source and physical ID in emitting run | Raw x | Stock proxy IDs (ByteTrack/BoT-SORT) | Counter x | Same row in other run | Classification |
| --- | --- | ---: | --- | ---: | --- | --- |
| −exit | f168/r8 s34 → f200/r6 s34 c4 | 485.8→393.4 | 44/42→59/53 | 492.3→392.3 | c19 detector, fresh at 392.3 | Phantom removal · Available proxy IDs change across the emitting segment |
| −entry | f192/r5 s6 → f256/r7 s55 c6 | 419.3→488.4 | 28/4→53/48 | 416.2→485.7 | c20 detector, fresh at 485.7 | Phantom removal · Available proxy IDs change across the emitting segment |
| −exit | f256/r7 s55 → f292/r5 s65 c6 | 488.4→415.7 | 53/48→85/79 | 485.7→416.4 | c23 detector, fresh at 416.4 | Phantom removal · Available proxy IDs change across the emitting segment |
| +exit | f566/r3 s81 → f606/r0 s91 c34 | 571.3→476.0 | 121/109→138/124 | 570.5→471.8 | c20 detector, fresh at 471.8 | Gain · Proxy IDs change |

#### Occlusion · bytetrack · 5 fps · phase 0.5

| Event | Frame/row, source and physical ID in emitting run | Raw x | Stock proxy IDs (ByteTrack/BoT-SORT) | Counter x | Same row in other run | Classification |
| --- | --- | ---: | --- | ---: | --- | --- |
| −exit | f258/r5 s64 → f294/r7 s14 c2 | 488.8→476.5 | 53/48→59/53 | 485.6→476.2 | c23 detector, fresh at 476.2 | Phantom removal · Available proxy IDs change across the emitting segment |
| +entry | f294/r7 s14 → f298/r1 s14 c23 | 476.5→486.9 | 59/53→59/53 | 476.2→484.5 | c2 source, 476.2→484.5, entry_cooldown_active, prior exit | Recovered loss · Proxy path changes sides and D supplied no count on the transition |
| +exit | f370/r0 s53 → f374/r0 s53 c11 | 477.2→458.1 | 90/79→90/79 | 480.4→466.6 | c6 source, 480.4→466.6, exit_already_counted_for_track, prior exit | Gain · Proxy support is incomplete |
| −entry | f458/r4 s102 → f512/r0 s107 c6 | 373.5→498.9 | 103/97→110/101 | 373.3→490.4 | c36 detector, fresh at 490.4 | Phantom removal · Available proxy IDs change across the emitting segment |

#### Occlusion · botsort · 5 fps · phase 0.5

| Event | Frame/row, source and physical ID in emitting run | Raw x | Stock proxy IDs (ByteTrack/BoT-SORT) | Counter x | Same row in other run | Classification |
| --- | --- | ---: | --- | ---: | --- | --- |
| −exit | f258/r5 s61 → f294/r4 s75 c6 | 488.8→415.8 | 53/48→85/79 | 485.8→416.6 | c24 detector, fresh at 416.6 | Phantom removal · Available proxy IDs change across the emitting segment |
| +exit | f370/r0 s13 → f374/r0 s13 c29 | 477.2→458.1 | 90/79→90/79 | 480.2→466.4 | c4 source, 480.2→466.4, exit_already_counted_for_track, prior exit | Gain · Proxy support is incomplete |
| −entry | f458/r4 s92 → f512/r0 s97 c4 | 373.5→498.9 | 103/97→110/101 | 373.3→490.4 | c34 detector, fresh at 490.4 | Phantom removal · Available proxy IDs change across the emitting segment |

#### Occlusion · bytetrack · 3 fps · phase 0

| Event | Frame/row, source and physical ID in emitting run | Raw x | Stock proxy IDs (ByteTrack/BoT-SORT) | Counter x | Same row in other run | Classification |
| --- | --- | ---: | --- | ---: | --- | --- |
| −entry | f460/r4 s86 → f512/r0 s90 c6 | 373.0→498.9 | 103/97→110/101 | 372.8→495.7 | c24 detector, fresh at 495.7 | Phantom removal · Available proxy IDs change across the emitting segment |

#### Occlusion · botsort · 3 fps · phase 0

| Event | Frame/row, source and physical ID in emitting run | Raw x | Stock proxy IDs (ByteTrack/BoT-SORT) | Counter x | Same row in other run | Classification |
| --- | --- | ---: | --- | ---: | --- | --- |
| −entry | f460/r4 s80 → f512/r0 s84 c11 | 373.0→498.9 | 103/97→110/101 | 372.8→495.7 | c28 detector, fresh at 495.7 | Phantom removal · Available proxy IDs change across the emitting segment |

#### Occlusion · bytetrack · 3 fps · phase 0.5

| Event | Frame/row, source and physical ID in emitting run | Raw x | Stock proxy IDs (ByteTrack/BoT-SORT) | Counter x | Same row in other run | Classification |
| --- | --- | ---: | --- | ---: | --- | --- |
| −entry | f244/r5 s48 → f256/r7 s62 c7 | 406.9→488.4 | 59/53→53/48 | 402.7→481.8 | c16 detector, fresh at 481.8 | Phantom removal · Available proxy IDs change across the emitting segment |
| −exit | f256/r7 s62 → f296/r4 s48 c7 | 488.4→412.4 | 53/48→85/79 | 481.8→411.4 | c12 source, 402.7→411.4, movement_below_threshold | Phantom removal · Available proxy IDs change across the emitting segment |

#### Occlusion · botsort · 3 fps · phase 0.5

| Event | Frame/row, source and physical ID in emitting run | Raw x | Stock proxy IDs (ByteTrack/BoT-SORT) | Counter x | Same row in other run | Classification |
| --- | --- | ---: | --- | ---: | --- | --- |
| −entry | f190/r5 s47 → f256/r7 s61 c7 | 419.9→488.4 | 28/4→53/48 | 426.0→481.8 | c15 detector, fresh at 481.8 | Phantom removal · Available proxy IDs change across the emitting segment |
| −exit | f256/r7 s61 → f296/r4 s69 c7 | 488.4→412.4 | 53/48→85/79 | 481.8→413.9 | c19 detector, fresh at 413.9 | Phantom removal · Available proxy IDs change across the emitting segment |

#### Occlusion · bytetrack · 1 fps · phase 0

| Event | Frame/row, source and physical ID in emitting run | Raw x | Stock proxy IDs (ByteTrack/BoT-SORT) | Counter x | Same row in other run | Classification |
| --- | --- | ---: | --- | ---: | --- | --- |
| −exit | f160/r2 s13 → f180/r1 s16 c8 | 527.4→440.9 | 11/4→13/13 | 527.4→440.9 | c13 detector, fresh at 440.9 | Phantom removal · Available proxy IDs change across the emitting segment |
| +exit | f140/r2 s11 → f180/r6 s11 c9 | 606.7→441.9 | 11/4→28/4 | 606.7→441.9 | c10 detector, fresh at 441.9 | Recovered loss · Proxy path changes sides and D supplied no count on the transition |
| −exit | f240/r0 s9 → f260/r2 s9 c6 | 508.3→441.4 | 37/35→37/35 | 508.3→441.4 | c16 detector, fresh at 441.4 | New loss · Proxy path changes sides |
| +exit | f538/r1 s11 → f558/r2 s11 c25 | 475.6→406.5 | 103/97→119/107 | 475.6→406.5 | c10 source, 475.6→406.5, counted_exit, prior exit | Gain · Proxy IDs change |
| −entry | f558/r2 s11 → f618/r0 s11 c10 | 406.5→482.1 | 119/107→138/124 | 406.5→482.1 | c29 detector, fresh at 482.1 | Phantom removal · Available proxy IDs change across the emitting segment |

#### Occlusion · botsort · 1 fps · phase 0

| Event | Frame/row, source and physical ID in emitting run | Raw x | Stock proxy IDs (ByteTrack/BoT-SORT) | Counter x | Same row in other run | Classification |
| --- | --- | ---: | --- | ---: | --- | --- |
| −exit | f160/r2 s13 → f180/r1 s16 c8 | 527.4→440.9 | 11/4→13/13 | 527.4→440.9 | c13 detector, fresh at 440.9 | Phantom removal · Available proxy IDs change across the emitting segment |
| +exit | f140/r2 s11 → f180/r6 s11 c9 | 606.7→441.9 | 11/4→28/4 | 606.7→441.9 | c10 detector, fresh at 441.9 | Recovered loss · Proxy path changes sides and D supplied no count on the transition |
| −exit | f240/r0 s9 → f260/r2 s9 c6 | 508.3→441.4 | 37/35→37/35 | 508.3→441.4 | c16 detector, fresh at 441.4 | New loss · Proxy path changes sides |
| −entry | f558/r2 s23 → f618/r0 s23 c13 | 406.5→482.1 | 119/107→138/124 | 406.5→482.1 | c29 detector, fresh at 482.1 | Phantom removal · Available proxy IDs change across the emitting segment |

#### Occlusion · bytetrack · 1 fps · phase 0.5

| Event | Frame/row, source and physical ID in emitting run | Raw x | Stock proxy IDs (ByteTrack/BoT-SORT) | Counter x | Same row in other run | Classification |
| --- | --- | ---: | --- | ---: | --- | --- |
| −entry | f150/r3 s10 → f230/r0 s10 c9 | 173.7→539.8 | 38/36→37/35 | 173.7→539.8 | c12 detector, fresh at 539.8 | Phantom removal · Available proxy IDs change across the emitting segment |
| −entry | f508/r5 s25 → f548/r1 s25 c9 | 456.5→512.5 | 110/101→62/47 | 456.5→512.5 | c22 detector, fresh at 512.5 | Phantom removal · Available proxy IDs change across the emitting segment |

#### Occlusion · botsort · 1 fps · phase 0.5

| Event | Frame/row, source and physical ID in emitting run | Raw x | Stock proxy IDs (ByteTrack/BoT-SORT) | Counter x | Same row in other run | Classification |
| --- | --- | ---: | --- | ---: | --- | --- |
| −entry | f150/r3 s10 → f230/r0 s10 c9 | 173.7→539.8 | 38/36→37/35 | 173.7→539.8 | c13 detector, fresh at 539.8 | Phantom removal · Available proxy IDs change across the emitting segment |
| −entry | f508/r5 s16 → f548/r1 s16 c11 | 456.5→512.5 | 110/101→62/47 | 456.5→512.5 | c25 detector, fresh at 512.5 | Phantom removal · Available proxy IDs change across the emitting segment |

#### Occlusion · bytetrack · 0.5 fps · phase 0.5

| Event | Frame/row, source and physical ID in emitting run | Raw x | Stock proxy IDs (ByteTrack/BoT-SORT) | Counter x | Same row in other run | Classification |
| --- | --- | ---: | --- | ---: | --- | --- |
| −entry | f340/r0 s23 → f380/r0 s23 c7 | 437.0→532.7 | 90/79→62/47 | 437.0→532.7 | c17 detector, fresh at 532.7 | Phantom removal · Available proxy IDs change across the emitting segment |
| −exit | f340/r1 s15 → f380/r1 s15 c6 | 581.9→409.8 | 62/47→90/79 | 581.9→409.8 | c16 detector, fresh at 409.8 | Phantom removal · Available proxy IDs change across the emitting segment |
| −entry | f538/r1 s27 → f618/r0 s27 c9 | 475.6→482.1 | 103/97→138/124 | 475.6→482.1 | c21 detector, fresh at 482.1 | Phantom removal · Available proxy IDs change across the emitting segment |

#### Occlusion · botsort · 0.5 fps · phase 0.5

| Event | Frame/row, source and physical ID in emitting run | Raw x | Stock proxy IDs (ByteTrack/BoT-SORT) | Counter x | Same row in other run | Classification |
| --- | --- | ---: | --- | ---: | --- | --- |
| −entry | f538/r1 s27 → f618/r0 s27 c8 | 475.6→482.1 | 103/97→138/124 | 475.6→482.1 | c18 detector, fresh at 482.1 | Phantom removal · Available proxy IDs change across the emitting segment |

#### Occlusion · bytetrack · irregular · phase 0

| Event | Frame/row, source and physical ID in emitting run | Raw x | Stock proxy IDs (ByteTrack/BoT-SORT) | Counter x | Same row in other run | Classification |
| --- | --- | ---: | --- | ---: | --- | --- |
| −entry | f458/r4 s20 → f518/r0 s20 c10 | 373.5→515.9 | 103/97→62/47 | 373.5→515.9 | c25 detector, fresh at 515.9 | Phantom removal · Available proxy IDs change across the emitting segment |

#### Occlusion · botsort · irregular · phase 0

| Event | Frame/row, source and physical ID in emitting run | Raw x | Stock proxy IDs (ByteTrack/BoT-SORT) | Counter x | Same row in other run | Classification |
| --- | --- | ---: | --- | ---: | --- | --- |
| −exit | f216/r0 s10 → f248/r0 s20 c8 | 636.2→457.7 | 37/35→37/35 | 636.2→457.7 | c17 detector, fresh at 457.7 | New loss · Proxy path changes sides |
| −entry | f458/r4 s15 → f518/r0 s15 c10 | 373.5→515.9 | 103/97→62/47 | 373.5→515.9 | c25 detector, fresh at 515.9 | Phantom removal · Available proxy IDs change across the emitting segment |

#### Occlusion · bytetrack · irregular · phase 0.5

| Event | Frame/row, source and physical ID in emitting run | Raw x | Stock proxy IDs (ByteTrack/BoT-SORT) | Counter x | Same row in other run | Classification |
| --- | --- | ---: | --- | ---: | --- | --- |
| −exit | f160/r2 s12 → f210/r6 s21 c9 | 527.4→390.0 | 11/4→59/53 | 527.4→390.0 | c17 detector, fresh at 390.0 | Phantom removal · Available proxy IDs change across the emitting segment |
| −entry | f452/r5 s21 → f528/r2 s21 c9 | 371.9→528.2 | 103/97→62/47 | 371.9→528.2 | c25 detector, fresh at 528.2 | Phantom removal · Available proxy IDs change across the emitting segment |

#### Occlusion · botsort · irregular · phase 0.5

| Event | Frame/row, source and physical ID in emitting run | Raw x | Stock proxy IDs (ByteTrack/BoT-SORT) | Counter x | Same row in other run | Classification |
| --- | --- | ---: | --- | ---: | --- | --- |
| −entry | f452/r5 s22 → f528/r2 s22 c12 | 371.9→528.2 | 103/97→62/47 | 371.9→528.2 | c25 detector, fresh at 528.2 | Phantom removal · Available proxy IDs change across the emitting segment |

#### Occlusion · bytetrack · live-shaped · phase 0

| Event | Frame/row, source and physical ID in emitting run | Raw x | Stock proxy IDs (ByteTrack/BoT-SORT) | Counter x | Same row in other run | Classification |
| --- | --- | ---: | --- | ---: | --- | --- |
| −exit | f168/r2 s10 → f190/r5 s10 c9 | 480.0→419.9 | 11/4→28/4 | 480.0→419.9 | c12 detector, fresh at 419.9 | New loss · Proxy path changes sides |

#### Occlusion · botsort · live-shaped · phase 0

| Event | Frame/row, source and physical ID in emitting run | Raw x | Stock proxy IDs (ByteTrack/BoT-SORT) | Counter x | Same row in other run | Classification |
| --- | --- | ---: | --- | ---: | --- | --- |
| −exit | f168/r2 s10 → f190/r5 s10 c9 | 480.0→419.9 | 11/4→28/4 | 480.0→419.9 | c12 detector, fresh at 419.9 | New loss · Proxy path changes sides |

#### Occlusion · bytetrack · live-shaped · phase 0.5

| Event | Frame/row, source and physical ID in emitting run | Raw x | Stock proxy IDs (ByteTrack/BoT-SORT) | Counter x | Same row in other run | Classification |
| --- | --- | ---: | --- | ---: | --- | --- |
| −exit | f156/r1 s11 → f178/r6 s12 c7 | 540.9→452.1 | 11/4→28/4 | 540.9→452.1 | c12 detector, fresh at 452.1 | New loss · Proxy path changes sides |
| −entry | f178/r6 s12 → f200/r0 s11 c7 | 452.1→637.8 | 28/4→37/35 | 452.1→637.8 | c9 source, 540.9→637.8, no transition | Phantom removal · Available proxy IDs change across the emitting segment |

</details>

### START-cache live doorway replay (E2)

`replay_tracking` reused the START post-association caches at 2.85 fps
(dense doorway) and 4.98 fps (controlled occlusion), using the live manager
with the default centre line and installed BoT-SORT provenance. The
historical START column is the original offline proxy, included as a
reference. The matched post-D → E column gives entries/exits/final shared
balance/unique visitors. The `live` rows use the bounded queue schedule.

| Clip | ReID | Queue | START offline E/X/balance | Post-D → E live E/X/balance/unique |
| --- | --- | --- | --- | --- |
| Doorway | off | sync | 13/12/3 | 14/12/4/11 → 9/12/3/9 |
| Doorway | fast | sync | 14/13/4 | 14/12/4/8 → 9/12/3/7 |
| Doorway | quality | sync | 14/13/4 | 14/12/4/10 → 9/12/3/8 |
| Doorway | off | live | 13/12/3 | 14/12/4/11 → 9/12/3/9 |
| Doorway | fast | live | 14/13/4 | 14/12/4/10 → 9/12/3/8 |
| Doorway | quality | live | 14/13/4 | 14/12/4/11 → 9/12/3/9 |
| Occlusion | off | sync | 6/7/4 | 6/7/4/6 → 7/5/5/7 |
| Occlusion | fast | sync | 6/7/4 | 6/7/4/5 → 7/5/5/5 |
| Occlusion | quality | sync | 6/7/4 | 6/7/4/5 → 7/5/5/6 |
| Occlusion | off | live | 6/7/4 | 6/7/4/6 → 7/5/5/7 |
| Occlusion | fast | live | 6/7/4 | 6/7/4/4 → 7/5/5/5 |
| Occlusion | quality | live | 6/7/4 | 6/7/4/5 → 7/5/5/6 |

Within each version, every movement occurs at the same source frame and
source ID across queue/head runs. The geometry-only trace reproduces all
of those movement rows. With ReID off, dense stable tracks rise from 28 to
105 and the occlusion clip rises from 24 to 41. This reflects both less
grafting between sources and more splits within reused sources. The event
ledger uses START's cached source ID as a weaker proxy than the independent
high-rate tracks in the cadence ledger.

<details>
<summary>All 14 changed START-cache movement rows</summary>

#### Doorway · START-cache tracking

| Event | Emitting frames and source IDs | Counter x | Other version on that frame/source | Classification |
| --- | --- | ---: | --- | --- |
| +exit | f154 s28 → f161 s28 c16 | 474.6→473.6 | c12 474.6→473.6, movement_below_threshold | Gain · Cached source continuity or crossing is unresolved |
| −entry | f196 s4 → f210 s38 c4 | 452.2→531.7 | c22 fresh at 531.7 | Phantom removal? · Different cached source IDs |
| −exit | f308 s47 → f329 s60 c4 | 490.0→445.3 | c33 fresh at 445.3 | Phantom removal? · Different cached source IDs |
| −entry | f399 s70 → f420 s95 c2 | 477.1→502.5 | c44 fresh at 502.5 | Phantom removal? · Different cached source IDs |
| −entry | f490 s43 → f497 s16 c16 | 406.2→562.6 | c52 fresh at 562.6 | Phantom removal? · Different cached source IDs |
| −exit | f504 s114 → f525 s129 c19 | 492.1→473.3 | c58 fresh at 473.3 | Phantom removal? · Different cached source IDs |
| +entry | f532 s129 → f539 s129 c58 | 482.9→495.0 | c19 482.9→495.0, entry_cooldown_active | Gain · Cached source continuity or crossing is unresolved |
| −entry | f574 s140 → f581 s16 c19 | 441.9→528.2 | c52 557.8→528.2, movement_below_threshold | Phantom removal? · Different cached source IDs |
| −entry | f588 s95 → f616 s95 c2 | 471.0→497.3 | c69 fresh at 497.3 | New loss? · Same cached source crosses |
| +exit | f616 s95 → f623 s95 c69 | 497.3→472.8 | c2 497.3→472.8, exit_cooldown_active | Recovered loss? · Same cached source crosses |
| −entry | f1008 s189 → f1015 s28 c27 | 436.3→624.5 | c87 fresh at 624.5 | Phantom removal? · Different cached source IDs |

#### Occlusion · START-cache tracking

| Event | Emitting frames and source IDs | Counter x | Other version on that frame/source | Classification |
| --- | --- | ---: | --- | --- |
| −exit | f168 s34 → f200 s34 c4 | 492.3→393.5 | c8 416.2→393.5, movement_below_threshold | New loss? · Same cached source crosses |
| −exit | f256 s55 → f292 s65 c13 | 485.7→416.4 | c21 fresh at 416.4 | Phantom removal? · Different cached source IDs |
| +entry | f540 s77 → f544 s77 c30 | 476.3→523.7 | c13 476.3→523.7, entry_already_counted_for_track | Recovered loss? · Same cached source crosses |


</details>

### START Open Space and unique-visitor replays (E2)

`replay_open_space` matched post-D for all 106 visits apart from generated
visit IDs, and for all 742 presence samples.

| Clip | Zone | Visits | Completed / incomplete / excluded | Qualified | Final / peak presence |
| --- | --- | ---: | --- | ---: | --- |
| Doorway | full | 44 | 0/37/7 | 37 | 10/13 |
| Doorway | center | 24 | 1/18/5 | 19 | 2/5 |
| Occlusion | full | 27 | 0/25/2 | 25 | 5/10 |
| Occlusion | center | 11 | 1/9/1 | 10 | 0/5 |

`evaluate_unique_visitors` matched post-D in all eight runs, including
sampled indexes, track membership, source spans and ReID outcome counters.
There were 69 source tracks and 38 physical tracks in each dense run, and
38 source tracks and 31 physical tracks in each occlusion run. Each result
gives predicted unique / qualified tracks / unidentified tracks.

| Clip | ReID | Queue | Post-D and E |
| --- | --- | --- | --- |
| Doorway | fast | sync | 21/26/0 |
| Doorway | quality | sync | 23/26/0 |
| Doorway | fast | live | 22/26/0 |
| Doorway | quality | live | 23/26/0 |
| Occlusion | fast | sync | 15/21/1 |
| Occlusion | quality | sync | 15/21/1 |
| Occlusion | fast | live | 18/21/1 |
| Occlusion | quality | live | 18/21/1 |

### Batch E ML service gates

| Command | Result |
| --- | --- |
| `uv run ruff check .` | All checks passed |
| `uv run ruff format --check .` | 190 files already formatted |
| `uv run mypy .` | Success, no issues found in 190 source files |
| `uv run pyright` | 0 errors, 0 warnings, 0 informations |
| `uv run pytest -q` | 721 passed, 5 xfailed, 37 subtests passed in 115.76 s |

All five commands ran after the last source edit. Batch E uses the existing
desktop contract and only changes service logic and service tests. The
cached benchmarks and reports use numeric output in
`desktop-tanaw/ml-service/evaluation/results/batch-e/`.

### Matched live benchmark (G5, E2)

Each measurement used a fresh process on the reference host, sequentially,
with the dense doorway loop, Auto (Compatibility/OpenVINO), zero viewers,
a 20 s warmup and a 60 s measurement window. Post-D used the source export
from `2932e855` and the same models and environment. Host CPU usage was
0.75% just before the E series. All nine runs were valid.

| Workload | Cameras | Version | Total analysed fps | Per-camera analysed fps | CPU % of one core | RSS median / max MiB |
| --- | ---: | --- | ---: | --- | ---: | ---: |
| Doorway | 1 | Post-D | 5.22 | 5.22 | 281.9 | 690.7 / 692.6 |
| Doorway | 1 | E | 5.42 | 5.42 | 287.9 | 688.8 / 691.1 |
| Doorway | 4 | Post-D | 3.75 | 0.95 · 0.93 · 0.93 · 0.93 | 363.7 | 1135.2 / 1150.2 |
| Doorway | 4 | E first | 3.40 | 0.85 · 0.85 · 0.85 · 0.85 | 371.5 | 1123.3 / 1144.9 |
| Doorway | 4 | E retry | 3.48 | 0.87 · 0.88 · 0.87 · 0.87 | 368.5 | 1166.9 / 1175.2 |
| Open Space | 1 | Post-D | 5.22 | 5.22 | 269.5 | 690.1 / 696.1 |
| Open Space | 1 | E | 5.23 | 5.23 | 271.9 | 691.5 / 696.6 |
| Open Space | 4 | Post-D | 3.90 | 0.98 · 0.97 · 0.98 · 0.97 | 359.4 | 1152.7 / 1166.6 |
| Open Space | 4 | E | 3.83 | 0.97 · 0.97 · 0.95 · 0.95 | 360.7 | 1151.1 / 1167.3 |

The first E four-camera doorway run was 9.33% slower in aggregate.
Camera 1 was 10.53% slower, triggering one repeat. The repeat was 7.20%
slower in aggregate and the largest per-camera drop was 8.77%.
G5 passed at both camera counts in both workloads. All Open Space polls
reported an available zone in both versions.

| Workload | Cameras | Total fps change | CPU change | Median RSS change | Peak RSS change |
| --- | ---: | ---: | ---: | ---: | ---: |
| Doorway | 1 | +3.83% | +2.13% | −0.28% | −0.22% |
| Doorway (retry) | 4 | −7.20% | +1.32% | +2.79% | +2.17% |
| Open Space | 1 | +0.19% | +0.89% | +0.20% | +0.07% |
| Open Space | 4 | −1.79% | +0.36% | −0.14% | +0.06% |

### Batch E round 1

#### Doorway continuity and regression controls (E1)

The resume audit matched the shared tree to `56387e00` apart from the
workflow state. Round 1 retains the two-pass resolver and the ReID-off replay
metric from that tree. It confirms short same-source observations first,
using the height ratio, time-scaled travel limit and frame-relative jump
cap. Once confirmed, a generation and its detection are removed from the
stitch contest. The remaining candidates must clear the motion gates and
win in both directions by 0.12. Failed absolute source claims start fresh.
A reciprocal exchange can reuse the two distinct generations only when
both source claims fail and each wins the other's motion match independently.
The equal-geometry and reciprocal-exchange controls run in both input orders.

A changed source can corroborate a short stitch with motion measured from the
counting points when the tracker's smoothed center lags. This requires two
prior updates, alignment with the blended velocity, a smaller prediction
error than the stationary estimate and overlap of the projected and current
boxes. The mutual margin still applies. For a late same-source return inside
the tracker's 4.15 s retention window, a slower moving predecessor can qualify
if the height ratio is at least 0.75 and projection reduces the error by at
least one eighth while staying within 0.20 box heights. A stationary
predecessor, a changed source at the same late interval and a source outside
tracker retention do not receive that fallback. The paired cooldown and
physical-generation crossing key remain as in round 0.

The ReID-off fragmentation triple is **stable counting tracks / splits /
stitches**. The first number counts distinct generations ever sent to the
tripwire counter. The other two count resolver decisions, including those
below counting confidence. A different source that starts fresh may add a
stable counting track without incrementing the split counter. The metric is
computed at the real manager entry point for both replay drivers.

#### Matched doorway benchmark (G5, E2)

Both post-D baselines were remeasured on the same host. Each benchmark had
its own process, Auto selecting Compatibility/OpenVINO, zero viewers, the
dense doorway loop, a 20 s warmup and a 60 s sample. Pre-run host CPU was
1.39% and 3.15% for the four- and one-camera post-D controls, respectively,
and 3.53%, 4.17% and 1.64% for the round-1 runs in chronological order.

| Cameras | Version | Total analysed fps | Per-camera analysed fps | CPU % of one core | RSS median / max MiB |
| ---: | --- | ---: | --- | ---: | ---: |
| 1 | Post-D | 6.02 | 6.017 | 260.2 | 689.0 / 692.5 |
| 1 | E-r1 | 6.02 | 6.017 | 262.1 | 688.7 / 689.6 |
| 4 | Post-D | 4.47 | 1.117 · 1.117 · 1.117 · 1.117 | 344.6 | 1144.3 / 1159.0 |
| 4 | E-r1 A | 4.13 | 1.033 · 1.033 · 1.033 · 1.033 | 338.7 | 1137.1 / 1153.1 |
| 4 | E-r1 B | 4.77 | 1.183 · 1.200 · 1.200 · 1.183 | 343.2 | 1134.9 / 1157.2 |

G5 passed for all three runs. Aggregate fps moved −7.61% and +6.71%
at four cameras and held at one. The largest per-camera decline was
7.46%. CPU and both RSS metrics stayed within 10% on every run.

Run A exceeded the 5% profiling threshold. The separate four-camera
diagnostic used a 20 s warmup and 40 s window for each version. The table
shows milliseconds per frame as p50 / p95. The camera-manager block
includes `track_people` and the shared detector wait.

| Block | Post-D wall | E-r1 wall | Post-D thread CPU | E-r1 thread CPU |
| --- | ---: | ---: | ---: | ---: |
| Resolver implementation | 0.086 / 0.180 | 0.138 / 0.231 | 0.087 / 0.183 | 0.139 / 0.231 |
| Counting resolver, including lock | 0.097 / 0.204 | 0.175 / 0.280 | 0.096 / 0.194 | 0.175 / 0.272 |
| Camera manager | 866.512 / 1885.518 | 858.712 / 1471.657 | 184.735 / 222.188 | 186.352 / 219.029 |
| Tracker and shared detector | 851.082 / 1868.724 | 842.550 / 1469.734 | 175.574 / 210.975 | 178.616 / 207.021 |
| Registry presence update | 0.029 / 0.081 | 0.031 / 0.055 | 0.030 / 0.067 | 0.031 / 0.052 |

Median resolver implementation cost rose by 0.052 ms of thread CPU.
The resolver scores only unresolved detections against unreserved
predecessors inside the reacquisition window. Each predecessor's rivals
are sorted once. The measured resolver cost is too small to explain the
run-A drop by itself. The repeated benchmark and separate profile showed
gains in aggregate throughput.

#### C-R1-1 residual crossings (E2)

The interrupted two-pass implementation dropped both recoveries, and both
remain open in the final replay. The critical source observations pass the
absolute gates, so reserving them preserves the earlier direction guards.
Round 0 recovered the two rows by splitting plausible same-source
assignments during rival comparison. Both raw-source switches are visible
in the independent stock proxy.

| Dense ByteTrack run | Round-1 trace | Result |
| --- | --- | --- |
| Irregular 1 fps, phase 0 | Source 30 stays on c16. f334/r1 counts an exit on high-rate IDs 110/100. f374/r0 counts an entry on 140/122. The 2.01 s same-source return moves 54.9 px with a 0.86 height ratio. | f400/r8 on 140/122 still hits `exit_cooldown_active` after moving 522.8→475.1 across the line. |
| Regular 1 fps, phase 0 | Source 8 stays on c27. f758/r1 counts an exit on 209/170. f778/r1 moves 45.2 px with a 0.87 height ratio in 1.00 s and changes to 324/195. | f778/r1 hits `entry_cooldown_active` and f798/r0 on 324/195 hits `exit_already_counted_for_track`. |
| Irregular 1 fps, phase 0, 32.44 s stock-source switch | f646/r1 remains on the left in its assigned generation. | The existing missed exit persists. |

A targeted correction would require identifying the underlying source
break at association time before the resolver receives the source ID.
The current resolver inputs provide no absolute geometry break at those
two transitions.

#### Doorway counts and resolver fragmentation (E2)

The 48 runs use both clips, both tracker profiles and both starting phases
with ReID off. The irregular schedule uses seed 1962487. The live-shaped
schedule reuses Batch D's measured interval sequence. Each matched run
uses identical raw detections, sampled frames and timestamps. Tracked
share, source-level proxy disagreement and all Open Space outputs match
across the three versions.

| Schedule | Entries/exits, post-D → E-r0 → E-r1 | Stable counting tracks/splits/stitches, post-D → E-r0 → E-r1 |
| --- | --- | --- |
| 5 fps | 80/85 → 66/87 → 67/86 | 249/2/381 → 651/153/55 → 502/27/105 |
| 3 fps | 56/69 → 47/65 → 46/65 | 235/7/313 → 550/126/71 → 441/34/102 |
| 1 fps | 42/57 → 34/47 → 37/57 | 183/3/72 → 418/216/5 → 282/69/15 |
| 0.5 fps | 21/27 → 15/18 → 18/23 | 161/0/28 → 316/145/1 → 255/77/0 |
| Seeded irregular 1 fps | 43/51 → 36/49 → 39/51 | 188/0/103 → 410/186/4 → 285/46/14 |
| Live-shaped | 42/50 → 34/38 → 34/48 | 182/4/91 → 426/221/4 → 308/91/14 |
| All runs | 284/339 → 232/304 → 241/330 | 1198/16/988 → 2771/1047/140 → 2073/344/250 |

<details>
<summary>Per-run doorway counts, entries/exits</summary>

| Clip | Schedule | Tracker | Phase 0, post-D → E-r0 → E-r1 | Phase 0.5, post-D → E-r0 → E-r1 |
| --- | --- | --- | --- | --- |
| Doorway | 5 fps | bytetrack | 12/15 → 11/15 → 11/14 | 12/13 → 9/14 → 9/14 |
| Doorway | 5 fps | botsort | 14/15 → 12/16 → 12/15 | 13/13 → 8/14 → 10/14 |
| Doorway | 3 fps | bytetrack | 8/9 → 9/10 → 7/10 | 10/12 → 8/10 → 8/10 |
| Doorway | 3 fps | botsort | 9/10 → 9/10 → 9/11 | 12/12 → 8/11 → 9/10 |
| Doorway | 1 fps | bytetrack | 6/10 → 7/8 → 6/10 | 4/7 → 4/5 → 4/7 |
| Doorway | 1 fps | botsort | 6/11 → 5/9 → 5/10 | 8/10 → 6/7 → 8/10 |
| Doorway | 0.5 fps | bytetrack | 2/5 → 2/4 → 2/5 | 3/6 → 2/3 → 3/5 |
| Doorway | 0.5 fps | botsort | 4/5 → 2/4 → 3/4 | 2/5 → 2/2 → 2/3 |
| Doorway | irregular | bytetrack | 6/9 → 5/8 → 6/10 | 7/9 → 7/9 → 7/9 |
| Doorway | irregular | botsort | 7/8 → 7/9 → 7/8 | 9/10 → 7/10 → 8/10 |
| Doorway | live-shaped | bytetrack | 8/7 → 7/4 → 7/5 | 8/11 → 5/8 → 5/11 |
| Doorway | live-shaped | botsort | 7/8 → 5/6 → 5/8 | 6/10 → 5/9 → 5/11 |
| Occlusion | 5 fps | bytetrack | 8/7 → 7/7 → 6/7 | 5/7 → 5/7 → 5/8 |
| Occlusion | 5 fps | botsort | 8/7 → 7/6 → 7/7 | 8/8 → 7/8 → 7/7 |
| Occlusion | 3 fps | bytetrack | 4/6 → 3/6 → 3/6 | 5/7 → 4/6 → 4/6 |
| Occlusion | 3 fps | botsort | 4/6 → 3/6 → 3/6 | 4/7 → 3/6 → 3/6 |
| Occlusion | 1 fps | bytetrack | 5/6 → 4/6 → 4/7 | 4/3 → 2/3 → 3/3 |
| Occlusion | 1 fps | botsort | 5/7 → 4/6 → 4/7 | 4/3 → 2/3 → 3/3 |
| Occlusion | 0.5 fps | bytetrack | 1/1 → 1/1 → 1/1 | 5/3 → 3/2 → 4/3 |
| Occlusion | 0.5 fps | botsort | 1/1 → 1/1 → 1/1 | 3/1 → 2/1 → 2/1 |
| Occlusion | irregular | bytetrack | 3/3 → 2/3 → 3/3 | 4/5 → 3/4 → 3/4 |
| Occlusion | irregular | botsort | 3/3 → 2/2 → 2/3 | 4/4 → 3/4 → 3/4 |
| Occlusion | live-shaped | bytetrack | 4/5 → 4/4 → 4/5 | 3/3 → 2/2 → 2/2 |
| Occlusion | live-shaped | botsort | 4/4 → 4/3 → 4/4 | 2/2 → 2/2 → 2/2 |

</details>

<details>
<summary>Per-run resolver fragmentation, stable counting tracks/splits/stitches</summary>

| Clip | Schedule | Tracker | Phase 0, post-D → E-r0 → E-r1 | Phase 0.5, post-D → E-r0 → E-r1 |
| --- | --- | --- | --- | --- |
| Doorway | 5 fps | bytetrack | 41/1/76 → 127/28/6 → 97/4/21 | 37/1/81 → 116/24/13 → 91/4/22 |
| Doorway | 5 fps | botsort | 39/0/66 → 112/31/6 → 83/6/17 | 38/0/74 → 115/30/11 → 81/2/22 |
| Doorway | 3 fps | bytetrack | 35/0/57 → 100/22/11 → 78/7/17 | 38/1/65 → 104/27/9 → 85/9/14 |
| Doorway | 3 fps | botsort | 37/2/52 → 91/21/8 → 73/5/13 | 40/0/48 → 94/26/9 → 72/6/14 |
| Doorway | 1 fps | bytetrack | 29/0/12 → 75/45/0 → 43/12/3 | 28/0/12 → 69/33/1 → 44/8/1 |
| Doorway | 1 fps | botsort | 28/0/18 → 75/41/1 → 47/11/6 | 25/1/10 → 73/45/0 → 42/13/1 |
| Doorway | 0.5 fps | bytetrack | 30/0/5 → 51/19/0 → 42/10/0 | 27/0/5 → 56/24/0 → 41/9/0 |
| Doorway | 0.5 fps | botsort | 26/0/3 → 55/31/0 → 43/17/0 | 24/0/5 → 52/27/0 → 42/15/0 |
| Doorway | irregular | bytetrack | 31/0/15 → 66/27/0 → 41/3/3 | 33/0/17 → 73/34/2 → 52/9/1 |
| Doorway | irregular | botsort | 29/0/15 → 65/32/0 → 42/6/2 | 30/0/20 → 82/49/2 → 49/8/4 |
| Doorway | live-shaped | bytetrack | 28/3/21 → 78/46/0 → 56/20/0 | 27/1/21 → 82/45/1 → 53/16/4 |
| Doorway | live-shaped | botsort | 27/0/15 → 70/36/0 → 51/14/2 | 28/0/20 → 78/45/1 → 50/16/6 |
| Occlusion | 5 fps | bytetrack | 24/0/22 → 48/10/8 → 42/4/5 | 24/0/23 → 47/12/4 → 39/3/6 |
| Occlusion | 5 fps | botsort | 22/0/18 → 41/9/4 → 33/2/5 | 24/0/21 → 45/9/3 → 36/2/7 |
| Occlusion | 3 fps | bytetrack | 24/2/26 → 40/3/10 → 37/2/13 | 19/1/24 → 37/6/11 → 31/2/14 |
| Occlusion | 3 fps | botsort | 23/0/21 → 44/10/6 → 35/3/9 | 19/1/20 → 40/11/7 → 30/0/8 |
| Occlusion | 1 fps | bytetrack | 18/0/8 → 33/13/0 → 30/7/0 | 19/1/1 → 30/12/1 → 24/6/2 |
| Occlusion | 1 fps | botsort | 18/0/9 → 32/12/1 → 29/6/1 | 18/1/2 → 31/15/1 → 23/6/1 |
| Occlusion | 0.5 fps | bytetrack | 14/0/2 → 26/11/0 → 20/5/0 | 14/0/3 → 27/12/0 → 23/7/0 |
| Occlusion | 0.5 fps | botsort | 14/0/2 → 24/10/0 → 19/4/0 | 12/0/3 → 25/11/1 → 25/10/0 |
| Occlusion | irregular | bytetrack | 17/0/10 → 31/8/0 → 28/5/0 | 15/0/9 → 32/15/0 → 24/6/1 |
| Occlusion | irregular | botsort | 16/0/9 → 30/8/0 → 26/5/2 | 17/0/8 → 31/13/0 → 23/4/1 |
| Occlusion | live-shaped | bytetrack | 16/0/3 → 27/11/0 → 22/6/0 | 20/0/5 → 31/11/1 → 27/6/1 |
| Occlusion | live-shaped | botsort | 16/0/3 → 29/13/0 → 22/6/0 | 20/0/3 → 31/14/1 → 27/7/1 |

</details>

#### Event ledger against post-D (E2)

Events match by source-frame index, detector row and direction. The
independent 9.96 fps ByteTrack and BoT-SORT observations were checked from
the last stable departure side to the emission, with a 0.35 s endpoint pad
for sampling skew. A supported passage crosses the 6 px dead band in the
emitted direction on an observed track shared by the endpoints. Missing
intervals longer than 0.31 s or implausible inter-observation travel break
the proxy path. A changed stock ID alone leaves the evidence undecided.

A post-D-only event is **P** for observed near-wire jitter or complete
local proxy coverage with no full passage, **L** for a supported loss,
and **?** for incomplete or conflicting evidence. An E-r1-only event is
a **recovery** when the proxy confirms the passage, a **gain** when the
event is additional with enough proxy evidence to assess it, and **?**
otherwise. Gains include jitter and should not be read as confirmed
crossings. The replay contains no human crossing labels.

| Schedule | P | L | Recoveries | Gains | ? removed | ? added |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| 5 fps | 3 | 1 | 2 | 4 | 19 | 5 |
| 3 fps | 3 | 2 | 3 | 1 | 13 | 0 |
| 1 fps | 0 | 1 | 3 | 0 | 11 | 4 |
| 0.5 fps | 2 | 2 | 0 | 0 | 4 | 1 |
| Irregular 1 fps | 0 | 1 | 0 | 0 | 6 | 3 |
| Live-shaped | 0 | 6 | 0 | 0 | 10 | 6 |
| All runs | 8 | 13 | 8 | 5 | 63 | 19 |

There are 84 post-D-only events, 32 E-r1-only events and zero retimed
pairs. The accuracy criterion remains open with 13 proxy-supported
losses and eight recoveries. At 5 fps, entries fell by 13 and exits rose
by one. The ledger accounts for all 34 changed 5 fps events individually,
including 24 with incomplete or conflicting proxy support.

<details>
<summary>All 116 changed cadence events</summary>

| Clip | Schedule | Tracker | Phase | Event | Observations and high-rate IDs | Raw x, px | Alternate run | Class | Evidence |
| --- | --- | --- | ---: | --- | --- | --- | --- | --- | --- |
| doorway | 5 fps | bytetrack | 0.0 | −exit | f148/r6 s42 [18/17] → f204/r7 s54 [67/60] c14 | 474.5→215.5 | c22 fresh at 216.4 | ? | proxy coverage incomplete |
| doorway | 5 fps | bytetrack | 0.0 | −entry | f196/r10 s4 [4/4] → f208/r7 s55 [70/62] c4 | 452.4→524.1 | c23 fresh at 524.2 | ? | proxy coverage incomplete |
| doorway | 5 fps | bytetrack | 0.0 | −exit | f308/r10 s69 [83/71] → f316/r6 s88 [110/100] c4 | 484.4→467.4 | c32 fresh at 467.9 | ? | proxy coverage incomplete |
| doorway | 5 fps | bytetrack | 0.0 | +exit | f530/r8 s188 [256/214] → f558/r2 s188 [253/3] c56 | 486.6→440.3 | c23 427.4→439.1, counted_exit | ? | proxy coverage incomplete |
| doorway | 5 fps | botsort | 0.0 | −entry | f196/r10 s51 [4/4] → f208/r7 s53 [70/62] c11 | 452.4→524.1 | c23 fresh at 524.2 | ? | proxy coverage incomplete |
| doorway | 5 fps | botsort | 0.0 | −exit | f308/r10 s67 [83/71] → f316/r6 s87 [110/100] c11 | 484.4→467.4 | c31 fresh at 467.9 | ? | proxy coverage incomplete |
| doorway | 5 fps | botsort | 0.0 | −entry | f404/r9 s56 [140/122] → f420/r10 s136 [179/158] c14 | 476.0→503.7 | c44 fresh at 501.1 | ? | proxy coverage incomplete |
| doorway | 5 fps | botsort | 0.0 | +exit | f530/r8 s173 [256/214] → f554/r4 s173 [253/3] c52 | 486.6→429.7 | c23 439.8→429.2, counted_exit | ? | proxy coverage incomplete |
| doorway | 5 fps | bytetrack | 0.5 | +exit | f62/r9 s21 [18/17] → f82/r9 s21 [18/17] c13 | 474.2→473.2 | c12 fresh at 473.2 | Gain | near-wire jitter, no supported full crossing |
| doorway | 5 fps | bytetrack | 0.5 | −entry | f158/r5 s18 [4/4] → f206/r5 s52 [70/62] c11 | 445.2→523.4 | c22 fresh at 522.9 | ? | proxy coverage incomplete |
| doorway | 5 fps | bytetrack | 0.5 | −entry | f402/r8 s100 [140/122] → f414/r10 s132 [–/–] c6 | 478.3→486.2 | c46 fresh at 487.4 | P | near-wire jitter, no supported full crossing |
| doorway | 5 fps | bytetrack | 0.5 | −entry | f564/r9 s179 [253/3] → f572/r8 s151 [–/–] c4 | 426.1→634.1 | c61 fresh at 634.2 | ? | proxy coverage incomplete |
| doorway | 5 fps | botsort | 0.5 | +exit | f62/r9 s21 [18/17] → f82/r9 s21 [18/17] c12 | 474.2→473.2 | c12 fresh at 473.2 | Gain | near-wire jitter, no supported full crossing |
| doorway | 5 fps | botsort | 0.5 | −entry | f158/r5 s18 [4/4] → f206/r5 s51 [70/62] c11 | 445.2→523.4 | c21 fresh at 522.9 | ? | proxy coverage incomplete |
| doorway | 5 fps | botsort | 0.5 | −entry | f402/r8 s97 [140/122] → f414/r10 s128 [–/–] c15 | 478.3→486.2 | c41 fresh at 487.4 | P | near-wire jitter, no supported full crossing |
| doorway | 5 fps | botsort | 0.5 | −entry | f568/r8 s108 [135/112] → f572/r7 s6 [244/206] c7 | 464.5→512.1 | c6 527.6→511.3, movement_below_threshold | ? | proxy coverage incomplete |
| doorway | 5 fps | botsort | 0.5 | −entry | f564/r9 s170 [253/3] → f572/r8 s144 [–/–] c4 | 426.1→634.1 | c30 708.0→634.1, movement_below_threshold | ? | proxy coverage incomplete |
| doorway | 5 fps | botsort | 0.5 | +exit | f604/r4 s6 [244/206] → f608/r3 s6 [244/206] c6 | 485.5→474.0 | c7 489.5→478.0, exit_cooldown_active | Recovery | botsort 206 at f608, bytetrack 244 at f608 |
| doorway | 5 fps | botsort | 0.5 | −exit | f640/r1 s6 [244/206] → f644/r1 s6 [244/206] c7 | 490.5→466.4 | c6 496.8→476.0, exit_already_counted_for_track | L | botsort 206 at f642, bytetrack 244 at f642 |
| doorway | 5 fps | botsort | 0.5 | +entry | f640/r2 s108 [135/112] → f648/r4 s108 [135/112] c46 | 467.8→509.5 | c15 477.3→498.1, entry_already_counted_for_track | Recovery | botsort 112 at f642, bytetrack 135 at f642 |
| doorway | 3 fps | bytetrack | 0.0 | −entry | f154/r6 s33 [4/4] → f214/r4 s41 [70/62] c11 | 454.3→538.7 | c20 fresh at 535.6 | ? | proxy coverage incomplete |
| doorway | 3 fps | bytetrack | 0.0 | +exit | f566/r7 s132 [135/112] → f598/r7 s132 [135/112] c43 | 482.8→453.5 | c4 428.1→454.4, movement_below_threshold | Recovery | botsort 112 at f568, bytetrack 135 at f568 |
| doorway | 3 fps | botsort | 0.0 | −exit | f34/r8 s4 [4/4] → f40/r7 s16 [14/14] c4 | 476.9→440.9 | c11 fresh at 443.0 | P | both local proxy trajectories observed, no full crossing |
| doorway | 3 fps | botsort | 0.0 | +exit | f154/r7 s34 [44/39] → f160/r4 s34 [44/39] c16 | 474.2→472.9 | c4 474.6→473.3, movement_below_threshold | Gain | near-wire jitter, no supported full crossing |
| doorway | 3 fps | botsort | 0.0 | −entry | f154/r6 s4 [4/4] → f214/r4 s41 [70/62] c11 | 454.3→538.7 | c20 fresh at 535.6 | ? | proxy coverage incomplete |
| doorway | 3 fps | botsort | 0.0 | +exit | f566/r7 s112 [135/112] → f606/r7 s112 [135/112] c39 | 482.8→472.6 | c4 442.5→474.5, movement_below_threshold | Recovery | botsort 112 at f568, bytetrack 135 at f568 |
| doorway | 3 fps | botsort | 0.0 | +entry | f638/r0 s112 [135/112] → f652/r3 s112 [135/112] c39 | 464.0→514.4 | c4 477.8→501.1, entry_already_counted_for_track | Recovery | botsort 112 at f642, bytetrack 135 at f642 |
| doorway | 3 fps | bytetrack | 0.5 | −entry | f196/r10 s41 [4/4] → f210/r5 s43 [70/62] c10 | 452.4→533.6 | c23 fresh at 531.7 | ? | proxy coverage incomplete |
| doorway | 3 fps | bytetrack | 0.5 | −exit | f296/r4 s54 [83/71] → f322/r2 s73 [110/100] c10 | 513.3→449.7 | c31 fresh at 453.2 | ? | proxy coverage incomplete |
| doorway | 3 fps | bytetrack | 0.5 | −exit | f1000/r9 s232 [370/322] → f1006/r7 s235 [377/327] c33 | 532.5→435.2 | c69 fresh at 432.6 | P | both local proxy trajectories observed, no full crossing |
| doorway | 3 fps | bytetrack | 0.5 | −entry | f1006/r7 s235 [377/327] → f1020/r0 s232 [377/327] c33 | 435.2→561.3 | c68 525.7→559.0, no transition | L | botsort 327 at f1012, bytetrack 377 at f1012 |
| doorway | 3 fps | botsort | 0.5 | −entry | f196/r10 s41 [4/4] → f210/r5 s44 [70/62] c13 | 452.4→533.6 | c23 fresh at 531.7 | ? | proxy coverage incomplete |
| doorway | 3 fps | botsort | 0.5 | −exit | f296/r4 s54 [83/71] → f322/r2 s72 [110/100] c13 | 513.3→449.7 | c28 fresh at 453.2 | ? | proxy coverage incomplete |
| doorway | 3 fps | botsort | 0.5 | −entry | f562/r8 s114 [253/3] → f576/r3 s126 [289/244] c5 | 389.5→627.3 | c44 fresh at 627.5 | ? | proxy coverage incomplete |
| doorway | 3 fps | botsort | 0.5 | −exit | f1000/r9 s207 [370/322] → f1006/r7 s210 [377/327] c35 | 532.5→435.2 | c60 fresh at 432.6 | P | both local proxy trajectories observed, no full crossing |
| doorway | 3 fps | botsort | 0.5 | −entry | f1006/r7 s210 [377/327] → f1020/r0 s207 [377/327] c35 | 435.2→561.3 | c59 525.7→559.4, no transition | L | botsort 327 at f1012, bytetrack 377 at f1012 |
| doorway | 1 fps | bytetrack | 0.0 | +exit | f1016/r6 s71 [377/327] → f1036/r4 s71 [403/355] c34 | 531.1→454.9 | c8 531.1→454.9, exit_already_counted_for_track | ? | proxy coverage incomplete |
| doorway | 1 fps | bytetrack | 0.0 | −exit | f1056/r1 s71 [403/355] → f1076/r9 s71 [–/–] c8 | 526.6→408.7 | c34 526.6→408.7, exit_cooldown_active | ? | proxy coverage incomplete |
| doorway | 1 fps | botsort | 0.0 | −exit | f300/r5 s4 [83/71] → f340/r1 s31 [110/100] c4 | 503.1→469.4 | c20 fresh at 469.4 | ? | proxy coverage incomplete |
| doorway | 1 fps | botsort | 0.0 | −entry | f340/r1 s31 [110/100] → f360/r6 s35 [140/122] c4 | 469.4→544.5 | c22 fresh at 544.5 | ? | proxy coverage incomplete |
| doorway | 1 fps | botsort | 0.0 | +entry | f340/r1 s31 [110/100] → f380/r3 s31 [140/122] c20 | 469.4→502.9 | c16 fresh at 502.9 | ? | proxy coverage incomplete |
| doorway | 1 fps | botsort | 0.0 | −entry | f400/r8 s31 [140/122] → f420/r10 s31 [179/158] c16 | 475.1→503.7 | c20 475.1→503.7, entry_cooldown_active | ? | proxy coverage incomplete |
| doorway | 1 fps | botsort | 0.0 | +exit | f1016/r6 s70 [377/327] → f1036/r4 s70 [403/355] c37 | 531.1→454.9 | c4 531.1→454.9, exit_already_counted_for_track | ? | proxy coverage incomplete |
| doorway | 1 fps | botsort | 0.0 | −exit | f1056/r1 s70 [403/355] → f1076/r9 s70 [–/–] c4 | 526.6→408.7 | c37 526.6→408.7, exit_cooldown_active | ? | proxy coverage incomplete |
| doorway | 1 fps | bytetrack | 0.5 | −entry | f888/r0 s43 [324/195] → f928/r1 s66 [324/195] c17 | 363.6→537.4 | c35 fresh at 537.4 | L | botsort 195 at f910, bytetrack 324 at f910 |
| doorway | 1 fps | bytetrack | 0.5 | +entry | f948/r0 s66 [353/307] → f966/r0 s66 [353/307] c35 | 473.2→546.5 | c17 473.2→546.5, entry_cooldown_active | Recovery | botsort 307 at f952, bytetrack 353 at f952 |
| doorway | 0.5 fps | bytetrack | 0.0 | +exit | f400/r8 s30 [140/122] → f440/r5 s30 [174/154] c23 | 475.1→59.4 | c15 475.1→59.4, no transition | ? | proxy coverage incomplete |
| doorway | 0.5 fps | bytetrack | 0.0 | −exit | f558/r5 s47 [135/112] → f598/r7 s53 [135/112] c23 | 498.5→453.5 | c34 fresh at 453.5 | L | botsort 112 at f568, bytetrack 135 at f568 |
| doorway | 0.5 fps | botsort | 0.0 | −entry | f478/r0 s25 [3/24] → f518/r3 s44 [204/209] c13 | 473.0→514.6 | c26 fresh at 514.6 | ? | proxy coverage incomplete |
| doorway | 0.5 fps | botsort | 0.0 | −exit | f558/r5 s45 [135/112] → f598/r7 s51 [135/112] c17 | 498.5→453.5 | c32 fresh at 453.5 | L | botsort 112 at f568, bytetrack 135 at f568 |
| doorway | 0.5 fps | bytetrack | 0.5 | −exit | f618/r0 s46 [209/170] → f658/r7 s46 [244/206] c17 | 752.5→358.1 | c27 fresh at 358.1 | ? | proxy coverage incomplete |
| doorway | 0.5 fps | botsort | 0.5 | −exit | f618/r0 s46 [209/170] → f658/r7 s46 [244/206] c18 | 752.5→358.1 | c27 fresh at 358.1 | ? | proxy coverage incomplete |
| doorway | 0.5 fps | botsort | 0.5 | −exit | f738/r3 s50 [324/195] → f778/r0 s50 [318/281] c17 | 604.0→233.4 | c29 fresh at 233.4 | ? | proxy coverage incomplete |
| doorway | irregular | bytetrack | 0.0 | +exit | f908/r0 s8 [324/195] → f974/r6 s8 [318/281] c8 | 484.8→219.8 | c24 fresh at 219.8 | ? | proxy coverage incomplete |
| doorway | irregular | botsort | 0.0 | −exit | f558/r5 s52 [135/112] → f580/r2 s65 [135/112] c18 | 498.5→423.5 | c31 fresh at 423.5 | L | botsort 112 at f568, bytetrack 135 at f568 |
| doorway | irregular | botsort | 0.0 | +exit | f908/r0 s28 [324/195] → f974/r6 s28 [318/281] c17 | 484.8→219.8 | c23 fresh at 219.8 | ? | proxy coverage incomplete |
| doorway | irregular | botsort | 0.5 | −entry | f568/r5 s50 [244/206] → f590/r2 s8 [289/244] c22 | 467.5→611.6 | c30 707.8→611.6, no transition | ? | proxy coverage incomplete |
| doorway | live-shaped | bytetrack | 0.0 | +entry | f488/r8 s4 [179/158] → f544/r3 s4 [135/112] c26 | 482.1→540.3 | c16 538.1→540.3, counted_entry | ? | proxy coverage incomplete |
| doorway | live-shaped | bytetrack | 0.0 | −exit | f562/r4 s4 [135/112] → f622/r2 s4 [135/112] c16 | 495.6→450.3 | c32 fresh at 450.3 | L | botsort 112 at f568, bytetrack 135 at f568 |
| doorway | live-shaped | bytetrack | 0.0 | −entry | f996/r9 s80 [375/327] → f1044/r6 s80 [377/327] c25 | 332.3→567.2 | c49 fresh at 567.2 | L | botsort 327 at f1012 |
| doorway | live-shaped | bytetrack | 0.0 | −exit | f1122/r6 s91 [474/355] → f1158/r0 s103 [477/417] c12 | 555.1→478.2 | c60 fresh at 478.2 | ? | proxy coverage incomplete |
| doorway | live-shaped | bytetrack | 0.0 | −entry | f1158/r0 s103 [477/417] → f1180/r3 s91 [474/432] c12 | 478.2→539.6 | c52 555.1→539.6, no transition | ? | proxy coverage incomplete |
| doorway | live-shaped | botsort | 0.0 | −entry | f562/r8 s28 [253/3] → f578/r3 s70 [261/218] c3 | 389.5→530.4 | c31 fresh at 530.4 | ? | proxy coverage incomplete |
| doorway | live-shaped | botsort | 0.0 | +entry | f622/r7 s70 [289/244] → f638/r4 s70 [244/206] c31 | 462.1→485.8 | c3 462.1→485.8, entry_cooldown_active | ? | proxy coverage incomplete |
| doorway | live-shaped | botsort | 0.0 | −entry | f622/r7 s70 [289/244] → f656/r1 s70 [135/112] c3 | 462.1→519.9 | c31 485.8→519.9, entry_already_counted_for_track | ? | proxy coverage incomplete |
| doorway | live-shaped | botsort | 0.0 | −entry | f996/r9 s86 [375/327] → f1044/r6 s86 [377/327] c23 | 332.3→567.2 | c45 fresh at 567.2 | L | botsort 327 at f1012 |
| doorway | live-shaped | bytetrack | 0.5 | −exit | f290/r4 s12 [83/71] → f332/r1 s30 [110/100] c9 | 517.3→447.3 | c24 fresh at 447.3 | ? | proxy coverage incomplete |
| doorway | live-shaped | bytetrack | 0.5 | −entry | f332/r1 s30 [110/100] → f374/r0 s12 [140/122] c9 | 447.3→522.8 | c9 517.3→522.8, counted_entry | ? | proxy coverage incomplete |
| doorway | live-shaped | bytetrack | 0.5 | −entry | f554/r9 s50 [244/206] → f588/r5 s18 [289/244] c17 | 478.5→611.5 | c38 fresh at 611.5 | ? | proxy coverage incomplete |
| doorway | live-shaped | bytetrack | 0.5 | +exit | f956/r0 s69 [353/307] → f992/r2 s69 [370/322] c45 | 507.9→455.0 | c9 486.0→455.0, exit_already_counted_for_track | ? | proxy coverage incomplete |
| doorway | live-shaped | bytetrack | 0.5 | −entry | f1006/r7 s69 [377/327] → f1024/r2 s79 [377/327] c9 | 435.2→559.9 | c49 fresh at 559.9 | L | botsort 327 at f1012, bytetrack 377 at f1012 |
| doorway | live-shaped | bytetrack | 0.5 | +entry | f1006/r7 s69 [377/327] → f1054/r5 s69 [403/355] c45 | 435.2→481.4 | c29 fresh at 481.4 | ? | proxy coverage incomplete |
| doorway | live-shaped | bytetrack | 0.5 | −entry | f1054/r5 s69 [403/355] → f1086/r0 s69 [438/384] c29 | 481.4→503.5 | c45 481.4→503.5, entry_already_counted_for_track | ? | proxy coverage incomplete |
| doorway | live-shaped | botsort | 0.5 | +exit | f956/r0 s71 [353/307] → f992/r2 s71 [370/322] c43 | 507.9→455.0 | c5 486.0→455.0, exit_already_counted_for_track | ? | proxy coverage incomplete |
| doorway | live-shaped | botsort | 0.5 | −entry | f1006/r7 s71 [377/327] → f1024/r2 s81 [377/327] c5 | 435.2→559.9 | c47 fresh at 559.9 | L | botsort 327 at f1012, bytetrack 377 at f1012 |
| doorway | live-shaped | botsort | 0.5 | +entry | f1006/r7 s71 [377/327] → f1054/r5 s71 [403/355] c43 | 435.2→481.4 | c30 fresh at 481.4 | ? | proxy coverage incomplete |
| doorway | live-shaped | botsort | 0.5 | −entry | f1054/r5 s71 [403/355] → f1086/r0 s71 [438/384] c30 | 481.4→503.5 | c43 481.4→503.5, entry_already_counted_for_track | ? | proxy coverage incomplete |
| occlusion | 5 fps | bytetrack | 0.0 | −entry | f152/r8 s24 [30/28] → f228/r0 s24 [37/35] c7 | 236.9→546.4 | c19 fresh at 546.0 | ? | proxy coverage incomplete |
| occlusion | 5 fps | bytetrack | 0.0 | −exit | f256/r7 s62 [53/48] → f292/r5 s72 [85/79] c13 | 488.4→415.7 | c24 fresh at 416.4 | ? | proxy coverage incomplete |
| occlusion | 5 fps | bytetrack | 0.0 | −entry | f460/r4 s86 [103/97] → f510/r0 s88 [110/101] c4 | 373.0→490.6 | c31 fresh at 489.2 | ? | proxy coverage incomplete |
| occlusion | 5 fps | bytetrack | 0.0 | +exit | f566/r3 s94 [121/109] → f606/r0 s109 [138/124] c35 | 571.3→476.0 | c21 fresh at 471.8 | ? | proxy coverage incomplete |
| occlusion | 5 fps | botsort | 0.0 | −entry | f192/r5 s6 [28/4] → f256/r7 s55 [53/48] c6 | 419.3→488.4 | c19 fresh at 485.7 | ? | proxy coverage incomplete |
| occlusion | 5 fps | botsort | 0.0 | −exit | f256/r7 s55 [53/48] → f292/r5 s65 [85/79] c6 | 488.4→415.7 | c22 fresh at 416.4 | ? | proxy coverage incomplete |
| occlusion | 5 fps | botsort | 0.0 | +exit | f566/r3 s81 [121/109] → f606/r0 s91 [138/124] c30 | 571.3→476.0 | c20 fresh at 471.8 | ? | proxy coverage incomplete |
| occlusion | 5 fps | bytetrack | 0.5 | +exit | f146/r6 s20 [28/26] → f178/r6 s20 [28/4] c8 | 642.3→452.1 | c6 453.7→453.0, exit_already_counted_for_track | ? | proxy coverage incomplete |
| occlusion | 5 fps | bytetrack | 0.5 | −exit | f258/r5 s64 [53/48] → f294/r7 s14 [59/53] c2 | 488.8→476.5 | c13 180.5→476.2, movement_below_threshold | P | near-wire jitter, no supported full crossing |
| occlusion | 5 fps | bytetrack | 0.5 | +entry | f242/r7 s39 [46/44] → f298/r1 s14 [59/53] c13 | 182.0→486.9 | c2 476.2→484.5, entry_cooldown_active | Gain | near-wire jitter, no supported full crossing |
| occlusion | 5 fps | bytetrack | 0.5 | +exit | f370/r0 s53 [90/79] → f374/r0 s53 [90/79] c11 | 477.2→458.1 | c6 480.4→466.6, exit_already_counted_for_track | Gain | both local proxy trajectories observed, no full crossing |
| occlusion | 5 fps | bytetrack | 0.5 | −entry | f458/r4 s102 [103/97] → f512/r0 s107 [110/101] c6 | 373.5→498.9 | c27 fresh at 490.4 | ? | proxy coverage incomplete |
| occlusion | 5 fps | botsort | 0.5 | −exit | f258/r5 s61 [53/48] → f294/r4 s75 [85/79] c6 | 488.8→415.8 | c19 fresh at 416.6 | ? | proxy coverage incomplete |
| occlusion | 5 fps | botsort | 0.5 | −entry | f458/r4 s92 [103/97] → f512/r0 s97 [110/101] c4 | 373.5→498.9 | c24 fresh at 490.4 | ? | proxy coverage incomplete |
| occlusion | 3 fps | bytetrack | 0.0 | −entry | f460/r4 s86 [103/97] → f512/r0 s90 [110/101] c6 | 373.0→498.9 | c21 fresh at 495.7 | ? | proxy coverage incomplete |
| occlusion | 3 fps | botsort | 0.0 | −entry | f460/r4 s80 [103/97] → f512/r0 s84 [110/101] c11 | 373.0→498.9 | c23 fresh at 495.7 | ? | proxy coverage incomplete |
| occlusion | 3 fps | bytetrack | 0.5 | −entry | f244/r5 s48 [59/53] → f256/r7 s62 [53/48] c7 | 406.9→488.4 | c15 fresh at 481.8 | ? | proxy coverage incomplete |
| occlusion | 3 fps | bytetrack | 0.5 | −exit | f256/r7 s62 [53/48] → f296/r4 s48 [85/79] c7 | 488.4→412.4 | c11 402.7→411.4, movement_below_threshold | ? | proxy coverage incomplete |
| occlusion | 3 fps | botsort | 0.5 | −entry | f190/r5 s47 [28/4] → f256/r7 s61 [53/48] c7 | 419.9→488.4 | c14 fresh at 481.8 | ? | proxy coverage incomplete |
| occlusion | 3 fps | botsort | 0.5 | −exit | f256/r7 s61 [53/48] → f296/r4 s69 [85/79] c7 | 488.4→412.4 | c17 fresh at 413.9 | ? | proxy coverage incomplete |
| occlusion | 1 fps | bytetrack | 0.0 | −exit | f160/r2 s13 [11/4] → f180/r1 s16 [13/13] c8 | 527.4→440.9 | c13 fresh at 440.9 | ? | proxy coverage incomplete |
| occlusion | 1 fps | bytetrack | 0.0 | +exit | f140/r2 s11 [11/4] → f180/r6 s11 [28/4] c9 | 606.7→441.9 | c10 fresh at 441.9 | Recovery | botsort 4 at f170 |
| occlusion | 1 fps | bytetrack | 0.0 | +exit | f538/r1 s11 [103/97] → f558/r2 s11 [119/107] c21 | 475.6→406.5 | c10 475.6→406.5, counted_exit | ? | proxy coverage incomplete |
| occlusion | 1 fps | bytetrack | 0.0 | −entry | f558/r2 s11 [119/107] → f618/r0 s11 [138/124] c10 | 406.5→482.1 | c25 fresh at 482.1 | ? | proxy coverage incomplete |
| occlusion | 1 fps | botsort | 0.0 | −exit | f160/r2 s13 [11/4] → f180/r1 s16 [13/13] c8 | 527.4→440.9 | c13 fresh at 440.9 | ? | proxy coverage incomplete |
| occlusion | 1 fps | botsort | 0.0 | +exit | f140/r2 s11 [11/4] → f180/r6 s11 [28/4] c9 | 606.7→441.9 | c10 fresh at 441.9 | Recovery | botsort 4 at f170 |
| occlusion | 1 fps | botsort | 0.0 | −entry | f558/r2 s23 [119/107] → f618/r0 s23 [138/124] c13 | 406.5→482.1 | c26 fresh at 482.1 | ? | proxy coverage incomplete |
| occlusion | 1 fps | bytetrack | 0.5 | −entry | f150/r3 s10 [38/36] → f230/r0 s10 [37/35] c9 | 173.7→539.8 | c12 fresh at 539.8 | ? | proxy coverage incomplete |
| occlusion | 1 fps | botsort | 0.5 | −entry | f150/r3 s10 [38/36] → f230/r0 s10 [37/35] c9 | 173.7→539.8 | c12 fresh at 539.8 | ? | proxy coverage incomplete |
| occlusion | 0.5 fps | bytetrack | 0.5 | −entry | f538/r1 s27 [103/97] → f618/r0 s27 [138/124] c9 | 475.6→482.1 | c16 fresh at 482.1 | P | near-wire jitter, no supported full crossing |
| occlusion | 0.5 fps | botsort | 0.5 | −entry | f538/r1 s27 [103/97] → f618/r0 s27 [138/124] c8 | 475.6→482.1 | c17 fresh at 482.1 | P | near-wire jitter, no supported full crossing |
| occlusion | irregular | bytetrack | 0.0 | +entry | f186/r4 s16 [28/4] → f232/r0 s16 [37/35] c12 | 432.7→515.2 | c7 636.2→515.2, no transition | ? | proxy coverage incomplete |
| occlusion | irregular | bytetrack | 0.0 | −entry | f458/r4 s20 [103/97] → f518/r0 s20 [62/47] c10 | 373.5→515.9 | c23 fresh at 515.9 | ? | proxy coverage incomplete |
| occlusion | irregular | botsort | 0.0 | −entry | f458/r4 s15 [103/97] → f518/r0 s15 [62/47] c10 | 373.5→515.9 | c22 fresh at 515.9 | ? | proxy coverage incomplete |
| occlusion | irregular | bytetrack | 0.5 | −exit | f160/r2 s12 [11/4] → f210/r6 s21 [59/53] c9 | 527.4→390.0 | c14 fresh at 390.0 | ? | proxy coverage incomplete |
| occlusion | irregular | bytetrack | 0.5 | −entry | f452/r5 s21 [103/97] → f528/r2 s21 [62/47] c9 | 371.9→528.2 | c16 fresh at 528.2 | ? | proxy coverage incomplete |
| occlusion | irregular | botsort | 0.5 | −entry | f452/r5 s22 [103/97] → f528/r2 s22 [62/47] c12 | 371.9→528.2 | c16 fresh at 528.2 | ? | proxy coverage incomplete |
| occlusion | live-shaped | bytetrack | 0.5 | −exit | f156/r1 s11 [11/4] → f178/r6 s12 [28/4] c7 | 540.9→452.1 | c11 fresh at 452.1 | L | botsort 4 at f170 |
| occlusion | live-shaped | bytetrack | 0.5 | −entry | f178/r6 s12 [28/4] → f200/r0 s11 [37/35] c7 | 452.1→637.8 | c7 540.9→637.8, no transition | ? | proxy coverage incomplete |

</details>

#### Stitch and split audit

Post-D could stitch with a zero winner margin using predicted distance and
box overlap. Its old source binding could also remain available after a
handoff. Round 1 requires a separated motion match and removes an old
binding when its generation is claimed by a different source. That
difference affects even a confident unchanged detector output, since a
new source can start a new physical generation without counting as a
split. At 5 fps, 27 splits coexist with 502 counter generations because
105 stitches replaced post-D's 381.

A decision-level comparison found 871 post-D cadence stitches whose
specific predecessor and observation no longer share a generation in
round 1. Another 74 occurred in the two START clips, counted once per
clip because the ReID-off queue results match. These are link-level
comparisons and include decisions below counting confidence.

| Evidence for the post-D edge | Cadence | START |
| --- | ---: | ---: |
| Locally continuous path on the high-rate proxy | 115 | 10 with nearest-frame IoU matching |
| Shared proxy ID with an observation gap or discontinuity | 32 | 2 |
| Both high-rate endpoints available and IDs differ | 472 | 55 |
| High-rate endpoint evidence incomplete | 252 | 7 |
| Total | 871 | 74 |

Of the 115 continuously supported cadence edges, 83 lack enough
resolver motion evidence, 22 continue on another source generation and
10 fail an absolute geometry gate. They remain continuity defects even
when they do not alter a crossing. The other edges include many cases
where endpoint IDs differ. That evidence alone cannot adjudicate a
crossing or prove the stitch was wrong.

Relative to the interrupted round, the measured-point rule restored seven
specific post-D stitches. Five have continuous high-rate support. The
other two are the same occlusion handoff in both tracker runs,
f410/r4→f452/r4. BoT-SORT 52 retains the trajectory with one 0.40 s gap,
during which its measured displacement is 0.09 box heights. The raw
points before and after remain on the same side of the wire. Five further
changes follow the original motion rule after earlier assignments change.
Four have continuous support, and the remaining dense 3 fps BoT-SORT
f764/r6→f844/r0 link has differing proxy IDs and needs corroboration.
These link changes yield three more stitches overall than the interrupted
round, alongside fewer splits. The late retained-source fallback also
restored the f778/r1→f858/r0 exit in both 0.5 fps, phase-0.5 tracker runs
without a different-source stitch.

| Reason for a counted split | Cadence E-r0 | Cadence E-r1 | START E-r0 | START E-r1 |
| --- | ---: | ---: | ---: | ---: |
| Short, physically plausible source lost the rival contest | 636 | 0 | 21 | 0 |
| Late source lacked a separated motion continuation | 375 | 307 | 14 | 12 |
| Height ratio below 0.52 | 16 | 16 | 1 | 1 |
| Travel exceeded its time-scaled or jump cap | 20 | 21 | 0 | 0 |
| Total | 1047 | 344 | 36 | 13 |

The diagnostic records give every split's old and new frame, source,
generation, high-rate IDs, elapsed time and physical gate values. It
also records missed different-source edges, including the competing or
reserved predecessor and candidate score where available.
[Generation starts](../../ml-service/evaluation/results/batch-e/round-1/generation-starts.csv) ·
[Missed post-D stitches](../../ml-service/evaluation/results/batch-e/round-1/missed-post-d-stitches.csv) ·
[New round-1 stitches](../../ml-service/evaluation/results/batch-e/round-1/new-r1-stitches.csv)

Widening the short same-source jump cap to the older 30% in the numeric
diagnostic brought back both f1044/r6 entries, but also an extra exit on
a source with changing proxy paths and other unsupported edges. Loosening
the minimum speed for different-source stitches added mixed-evidence
links without recovering the targeted crossing. E-r1 retains the
stricter gates. A gradual late-return threshold recovered one further
supported exit in a diagnostic sweep, insufficient by itself to meet
the round-1 acceptance criterion.

#### START live-path replays (E2)

These are the fixed START post-association caches and the same live
manager configuration used in round 0. The tracking figures give
entries / exits / final shared balance / unique visitors. The live
queue is bounded. The post-D fast and quality columns reuse the matched
round-0 baseline runs. The ReID-off post-D and E-r0 runs were repeated to
add the explicit counter metric.

| Clip | ReID | Queue | Post-D → E-r1 |
| --- | --- | --- | --- |
| Doorway | off | sync | 14/12/4/11 → 10/11/3/10 |
| Doorway | fast | sync | 14/12/4/8 → 10/11/3/8 |
| Doorway | quality | sync | 14/12/4/10 → 10/11/3/9 |
| Doorway | off | live | 14/12/4/11 → 10/11/3/10 |
| Doorway | fast | live | 14/12/4/10 → 10/11/3/10 |
| Doorway | quality | live | 14/12/4/11 → 10/11/3/10 |
| Occlusion | off | sync | 6/7/4/6 → 7/6/5/7 |
| Occlusion | fast | sync | 6/7/4/5 → 7/6/5/6 |
| Occlusion | quality | sync | 6/7/4/5 → 7/6/5/6 |
| Occlusion | off | live | 6/7/4/6 → 7/6/5/7 |
| Occlusion | fast | live | 6/7/4/4 → 7/6/5/6 |
| Occlusion | quality | live | 6/7/4/5 → 7/6/5/6 |

The round-0 values 28/105 for the dense clip and 24/41 for occlusion are
the original `unique_stable_tracks` display-ID totals. The new metric
counts physical generations that reached the tripwire counter. Here it
gives stable counting tracks / splits / stitches.

| Clip | Queue | Post-D → E-r0 → E-r1 |
| --- | --- | --- |
| Doorway | sync | 31/3/62 → 92/29/10 → 71/8/13 |
| Doorway | live | 31/3/62 → 92/29/10 → 71/8/13 |
| Occlusion | sync | 21/0/22 → 33/7/5 → 30/5/5 |
| Occlusion | live | 21/0/22 → 33/7/5 → 30/5/5 |

The START `evaluate_unique_visitors` results match post-D in every field,
including sampled indexes, memberships, source spans and ReID outcomes.
Each value gives predicted unique / qualified physical tracks /
unidentified physical tracks.

| Clip | ReID | Queue | Post-D → E-r1 |
| --- | --- | --- | --- |
| Doorway | fast | sync | 21/26/0 → 21/26/0 |
| Doorway | quality | sync | 23/26/0 → 23/26/0 |
| Doorway | fast | live | 22/26/0 → 22/26/0 |
| Doorway | quality | live | 23/26/0 → 23/26/0 |
| Occlusion | fast | sync | 15/21/1 → 15/21/1 |
| Occlusion | quality | sync | 15/21/1 → 15/21/1 |
| Occlusion | fast | live | 18/21/1 → 18/21/1 |
| Occlusion | quality | live | 18/21/1 → 18/21/1 |

#### Round 1 ML service gates

| Command | Result |
| --- | --- |
| `uv run ruff check .` | All checks passed |
| `uv run ruff format --check .` | 190 files already formatted |
| `uv run mypy .` | Success, no issues found in 190 source files |
| `uv run pyright` | 0 errors, 0 warnings, 0 informations |
| `uv run pytest -q` | 728 passed, 5 xfailed, 39 subtests passed in 142.59 s |

All five commands ran after the last source edit. The five round-0
expected failures that flipped remain passing. The remaining five xfails
are CL-ACC-003, CL-ACC-004, CL-ACC-006, F-18 and F-28.

### Batch E round 2

#### Provisional doorway handoff (E1)

A different source can seed a new physical generation when the predecessor
is unclaimed and its source is absent, the detection has no existing source
binding, and the geometry passes the same absolute gates as a stitch. The
link must be inside the short window (3 s by default), lack stitch motion
evidence, and win both short-window rankings by the existing 0.12 margin.
Measured point travel must be at most **0.15 times the mean box height**.
The resolver uses its centroid for a predecessor with only one observation.

The threshold sweep holds the rankings fixed. A bound of 0.10 admits 20
paths with continuous high-rate support and 14 whose endpoint IDs differ
in both proxies. At 0.15 those figures are 24 and 21. Increasing from
0.15 to 0.20 adds seven continuously supported paths and 20 with differing
proxy IDs. No bound tested, including an uncapped distance, changes the
single-wire event rows. The 0.15 cutoff keeps the absolute proximity
requirement for paired-line deployments while admitting more supported
paths than 0.10.

The counter begins at the successor's own first observation. It retains
compatible stable sides and a pending paired sequence with its original
frame, timestamp and strength. A side disagreement or segment intersection
drops inherited progress for that line. Spanning either wire invalidates
the pending pair. Each predecessor's sequence is consumed once. The
physical resolver retains the consumption flag if the predecessor's
counter state later expires. The successor starts with empty cooldowns
and no counted direction. Confirmed stitches, physical keys and
Open Space keep their round-1 behaviour.

#### Doorway cadence matrix and event ledger (E2)

Each schedule includes both clips, both stock trackers and both starting
phases. The irregular schedule uses seed 1962487. The live-shaped schedule
uses the existing measured intervals. The figures are post-D → E-r1 → E-r2.
Fragmentation means stable counting tracks / splits / stitches.

| Schedule | Entries / exits | Fragmentation |
| --- | --- | --- |
| 5 fps | 80/85 → 67/86 → 67/86 | 249/2/381 → 502/27/105 → 502/27/105 |
| 3 fps | 56/69 → 46/65 → 46/65 | 235/7/313 → 441/34/102 → 441/34/102 |
| 1 fps | 42/57 → 37/57 → 37/57 | 183/3/72 → 282/69/15 → 282/69/15 |
| 0.5 fps | 21/27 → 18/23 → 18/23 | 161/0/28 → 255/77/0 → 255/77/0 |
| Irregular 1 fps | 43/51 → 39/51 → 39/51 | 188/0/103 → 285/46/14 → 285/46/14 |
| Live-shaped | 42/50 → 34/48 → 34/48 | 182/4/91 → 308/91/14 → 308/91/14 |
| All runs | 284/339 → 241/330 → 241/330 | 1198/16/988 → 2073/344/250 → 2073/344/250 |

The ReID-off matrix has the same observation-level events in E-r1 and
E-r2. The revised ledger uses the round-1 P/L/? method and adds reasons
for each undecided row. It has 84 post-D-only and 32 candidate-only
events, with zero retimed pairs.

| Schedule | P | L | Recoveries | Gains | ? removed | ? added |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| 5 fps | 3 | 1 | 2 | 4 | 19 | 5 |
| 3 fps | 3 | 2 | 3 | 1 | 13 | 0 |
| 1 fps | 0 | 1 | 3 | 0 | 11 | 4 |
| 0.5 fps | 2 | 2 | 0 | 0 | 4 | 1 |
| Irregular 1 fps | 0 | 1 | 0 | 0 | 6 | 3 |
| Live-shaped | 0 | 6 | 0 | 0 | 10 | 6 |
| All runs | 8 | 13 | 8 | 5 | 63 | 19 |
| Change from E-r1 | 0 | 0 | 0 | 0 | 0 | 0 |

| Reason for ? | Removed | Added |
| --- | ---: | ---: |
| Both stock trackers change endpoint IDs | 59 | 18 |
| An endpoint is absent in both stock trackers | 4 | 0 |
| Shared proxy ID without a supported local traversal | 0 | 1 |

Fifteen post-D-only entries and two candidate-only entries account for
the 13-entry gap at 5 fps. Thirteen of the removals start a fresh counting
generation at the event observation. The two other removals occur on an
existing generation whose prior and current points stay on the same side.

| Clip | Ledger event rows at 5 fps | Class | Count |
| --- | --- | --- | ---: |
| Doorway | − f208/r7 and f206/r5 in both profiles, − f420/r10 and f572/r7 in BoT-SORT | ? Both proxy endpoint IDs change | 6 |
| Doorway | − f572/r8 in both profiles | ? Endpoint missing | 2 |
| Doorway | − f414/r10 in both profiles | P near-wire jitter | 2 |
| Occlusion | − f228/r0, f510/r0 and f512/r0 in ByteTrack, − f256/r7 and f512/r0 in BoT-SORT | ? Both proxy endpoint IDs change | 5 |
| Doorway | + f648/r4 in BoT-SORT | Recovery | 1 |
| Occlusion | + f298/r1 in ByteTrack | Gain with near-wire jitter | 1 |

The historical raw-cache matrix and START replay both use one main wire.
A provisional handoff has no unfinished pair to carry in those runs.
The old and new observations cannot supply the two endpoints of a single
crossing, because firing on that displacement would weaken F-08. The
proxy-supported loss criterion remains open at **13 losses vs eight
recoveries**, and 5 fps entries remain at **67 vs 80** post-D. The
f400/r8 and f798/r0 residual exits and the 32.44 s stock-source switch
remain Batch C limitations.

The numeric artifacts under `ml-service/evaluation/results/batch-e/round-2/`
include the full event ledger, the round-1-to-2 difference, the 5 fps entry
rows, the per-run matrix, fragmentation, handoff distances and proxy
evidence.

| Schedule | Resolver proposals | Seeds applied | Later counts on seeded generations | Seed-dependent counts |
| --- | ---: | ---: | ---: | ---: |
| 5 fps | 42 | 31 | 9 | 0 |
| 3 fps | 24 | 23 | 5 | 0 |
| 1 fps | 2 | 1 | 0 | 0 |
| 0.5 fps | 0 | 0 | 0 | 0 |
| Irregular 1 fps | 2 | 0 | 0 | 0 |
| Live-shaped | 2 | 1 | 0 | 0 |
| All runs | 72 | 56 | 14 | 0 |

The 14 later counts came from ten seeded generations. Every event matches
its E-r1 frame, raw detection row and direction. The seed-dependent
ledger has zero Recoveries, zero P and zero ?. The paired-line control
completes one entry in each input order.

#### ML service gates

| Command | Result |
| --- | --- |
| `uv run ruff check .` | All checks passed |
| `uv run ruff format --check .` | 190 files already formatted |
| `uv run mypy .` | No issues in 190 source files |
| `uv run pyright` | 0 errors, 0 warnings, 0 informations |
| `uv run pytest -q` | 740 passed, 5 xfailed, 39 subtests passed |

The gate suite includes the unchanged F-08 tie and singleton tests,
CXA-006, the five flipped controls, and the round-0 and round-1 E1
tests. Twelve round-2 cases cover a completed pair, a spanned line,
a different person farther away, ties in each ranking, cooldown and
age isolation, and a repeated attempt on the same predecessor.

#### Matched doorway benchmark (G5)

Each row used a fresh process, Auto selecting Compatibility/OpenVINO,
zero viewers, the dense doorway loop, 20 s warmup and 60 s measurement.
The four-camera post-D and E-r2 runs started at 2.65% and 1.77% host
CPU. The one-camera runs started at 1.26% and 1.38%.

| Cameras | Version | Aggregate analysed fps | Per-camera analysed fps | CPU % of one core | RSS median / max MiB |
| ---: | --- | ---: | --- | ---: | ---: |
| 4 | Post-D | 4.30 | 1.067 · 1.083 · 1.067 · 1.083 | 352.2 | 1155.5 / 1178.8 |
| 4 | E-r2 | 4.25 | 1.067 · 1.067 · 1.050 · 1.067 | 352.1 | 1147.2 / 1160.7 |
| 1 | Post-D | 5.97 | 5.967 | 269.5 | 690.3 / 692.7 |
| 1 | E-r2 | 5.98 | 5.983 | 273.7 | 691.0 / 694.3 |

G5 passes at both camera counts on the first comparison. At four cameras
the aggregate drop is 1.16%, and the steepest per-camera decline is 1.57%.
CPU declines 0.03%. At one camera aggregate throughput rises 0.17% and
CPU rises 1.56%. The largest RSS increase is 0.23% for the one-camera
maximum.

#### START cache replays

The matching versions use BoT-SORT, Balanced/OpenVINO, and the existing
3 fps doorway and 5 fps occlusion caches. Bounded refers to the replay
driver's `live` queue. Each cell is post-D → E-r1 → E-r2.

| Clip | ReID | Queue | Entries / exits / balance / unique visitors |
| --- | --- | --- | --- |
| Doorway | Off | Sync | 14/12/4/11 → 10/11/3/10 → 10/11/3/10 |
| Doorway | Fast | Sync | 14/12/4/8 → 10/11/3/8 → 10/11/3/8 |
| Doorway | Quality | Sync | 14/12/4/10 → 10/11/3/9 → 10/11/3/9 |
| Doorway | Off | Bounded | 14/12/4/11 → 10/11/3/10 → 10/11/3/10 |
| Doorway | Fast | Bounded | 14/12/4/10 → 10/11/3/10 → 10/11/3/10 |
| Doorway | Quality | Bounded | 14/12/4/11 → 10/11/3/10 → 10/11/3/10 |
| Occlusion | Off | Sync | 6/7/4/6 → 7/6/5/7 → 7/6/5/7 |
| Occlusion | Fast | Sync | 6/7/4/5 → 7/6/5/6 → 7/6/5/6 |
| Occlusion | Quality | Sync | 6/7/4/5 → 7/6/5/6 → 7/6/5/6 |
| Occlusion | Off | Bounded | 6/7/4/6 → 7/6/5/7 → 7/6/5/7 |
| Occlusion | Fast | Bounded | 6/7/4/4 → 7/6/5/6 → 7/6/5/6 |
| Occlusion | Quality | Bounded | 6/7/4/5 → 7/6/5/6 → 7/6/5/6 |

ReID-off fragmentation for sync and bounded is
31/3/62 → 71/8/13 → 71/8/13 for doorway, and
21/0/22 → 30/5/5 → 30/5/5 for occlusion.
Each doorway condition applies one seed, and each occlusion condition
applies three. Across the twelve runs, 24 seeds apply and none of
their generations later count. Every E-r2 movement matches its E-r1
sampled frame, tracker source ID and direction.

The following `evaluate_unique_visitors` figures are predicted unique /
qualified zone tracks / unidentified zone tracks.

| Clip | ReID | Queue | Post-D → E-r1 → E-r2 |
| --- | --- | --- | --- |
| Doorway | Fast | Sync | 21/26/0 → 21/26/0 → 21/26/0 |
| Doorway | Quality | Sync | 23/26/0 → 23/26/0 → 23/26/0 |
| Doorway | Fast | Bounded | 22/26/0 → 22/26/0 → 22/26/0 |
| Doorway | Quality | Bounded | 23/26/0 → 23/26/0 → 23/26/0 |
| Occlusion | Fast | Sync | 15/21/1 → 15/21/1 → 15/21/1 |
| Occlusion | Quality | Sync | 15/21/1 → 15/21/1 → 15/21/1 |
| Occlusion | Fast | Bounded | 18/21/1 → 18/21/1 → 18/21/1 |
| Occlusion | Quality | Bounded | 18/21/1 → 18/21/1 → 18/21/1 |

#### Bounded fast ReID cadence matrix

All 48 schedules were also replayed for each version with fast ReID and
the bounded queue. Every run matches its ReID-off movement times and
directions. The E-r2 trace matches every counter update and seed across
the two ReID modes. It records 72 proposals and 56 applied seeds, with
14 later counts on ten seeded generations. All 14 counts already appear
in E-r1. The P/L/? ledger and the zero seed-dependent completions hold in
both modes. E-r1 and E-r2 also agree on all doorway ReID outcomes, and
the Open Space output matches across the three versions.

| Schedule | Entries / exits / doorway unique visitors, post-D → E-r1 → E-r2 |
| --- | --- |
| 5 fps | 80/85/58 → 67/86/52 → 67/86/52 |
| 3 fps | 56/69/45 → 46/65/41 → 46/65/41 |
| 1 fps | 42/57/28 → 37/57/32 → 37/57/32 |
| 0.5 fps | 21/27/18 → 18/23/17 → 18/23/17 |
| Irregular 1 fps | 43/51/30 → 39/51/28 → 39/51/28 |
| Live-shaped | 42/50/31 → 34/48/26 → 34/48/26 |

### Batch E paired-line measurement

`--desktop-paired-lines` in both replay drivers validates the desktop defaults as a
`CameraStartRequest` and builds the counter through the live manager. Entry is at normalized
x = 0.42 and Exit at x = 0.58, both from y = 0.12 to 0.88. The pair can span up to 18 seconds,
the event cooldown is 3.6 seconds, and reverse direction is disabled. The geometry test checks
the replay against the desktop payload and the counter built by the live manager. With these
line names, entry is the right-to-left traversal and exit is left to right.

The three exports are post-D `2932e855`, E-r1 `aefb1467` and E-r2 `4af1a109`.
The older exports received the evaluation-only driver changes, including the ReID-off
fragmentation output for post-D. All 93 runtime files in the working tree matched the E-r2
snapshot byte for byte. The cadence matrix uses the same pre-association caches, both clips,
ByteTrack and BoT-SORT, and phases 0 and 0.5. The irregular schedule uses nominal 1 fps with
seed 1962487. The live-shaped schedule uses the measured four-camera intervals. Each revision
completed 48 ReID-off runs. An additional 48 E-r2 runs with bounded fast ReID matched the
ReID-off counting trace in every cell, including observations, fragmentation, seed proposals
and applied seeds.

#### Matched cadence runs

Each schedule sums eight runs across clips, trackers and phases. Fragmentation gives
stable counting tracks / splits / stitches. The stable count includes physical generations
that reached the counter, summed across independent runs.

| Schedule | Entries / exits, post-D → E-r1 → E-r2 | Tracks / splits / stitches, post-D → E-r1 → E-r2 |
| --- | --- | --- |
| 5 fps | 27/14 → 21/10 → 21/10 | 249/2/381 → 502/27/105 → 502/27/105 |
| 3 fps | 17/11 → 15/8 → 13/8 | 235/7/313 → 441/34/102 → 441/34/102 |
| 1 fps | 8/6 → 10/3 → 10/3 | 183/3/72 → 282/69/15 → 282/69/15 |
| 0.5 fps | 5/4 → 0/3 → 0/3 | 161/0/28 → 255/77/0 → 255/77/0 |
| Irregular 1 fps | 8/3 → 6/0 → 6/0 | 188/0/103 → 285/46/14 → 285/46/14 |
| Live-shaped | 12/7 → 10/2 → 10/2 | 182/4/91 → 308/91/14 → 308/91/14 |

#### Paired-line proxy ledger

The high-rate proxy uses the pinned stride-2 raw cache and high-rate ByteTrack and BoT-SORT
associations. A full traversal must start and finish beyond the two side margins, intersect
the actual drawn segments in the right order, and meet the 18-second pair gap. A path breaks
on an observation gap over 0.31 seconds or a displacement over 0.22 times the sum of adjacent
box heights. These continuity limits come from the round-1 proxy. Support also requires
the same continuous path at both replay endpoints and proxy intersections inside the two
counter crossing brackets, with 0.35 seconds of tolerance. The proxy traces passages.
The replay counter applies event cooldown.

The ledger matches exact source-frame, detection-row and direction keys first, then looks
for retimings with shared proxy passage evidence. P requires near-wire jitter or adequate
proxy coverage with no full crossing. A different stock ID by itself leaves the event
undecided. A supported removal is L and a supported addition is a Recovery. Gains are
additional events explained by unsupported motion or a duplicated proxy passage.

| Comparison | P | L | Recoveries | Gains | ? removed | ? added | Retimed |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Post-D → E-r1 | 0 | 4 | 0 | 0 | 39 | 9 | 0 |
| Post-D → E-r2 | 0 | 4 | 0 | 0 | 39 | 7 | 0 |
| E-r1 → E-r2 | 0 | 0 | 0 | 0 | 2 | 0 | 0 |

| Reason for ? | E-r1 removed / added vs post-D | E-r2 removed / added vs post-D |
| --- | ---: | ---: |
| Both stock trackers change endpoint IDs | 36/7 | 36/5 |
| An endpoint is absent in both stock trackers | 2/2 | 2/2 |
| Partial endpoint coverage without a continuous shared stock path | 1/0 | 1/0 |

The six 5 fps entry removals comprise one supported loss and five undecided rows. All
four exit removals at 5 fps are undecided. E-r2 has the same 5 fps event rows as E-r1.

In the ReID-off matrix, the resolver proposed 72 seeds. Of 58 attempts at counting-eligible
observations, 56 were applied and 20 carried a pending pair. A seed-disabled E-r2 counter
shadow received the same eligible observations and reproduced all E-r1 event rows.
E-r2 completed zero counts from seeded progress. E-r2 suppressed two E-r1 entries at
f234/r8 in the phase-0, 3 fps occlusion cell, once per tracker. At f194, generation 10
transferred its pending pair to generation 13 and could no longer complete it. Both
proxy trackers change endpoint IDs in these two rows, so both suppressions remain undecided.

The historical single-line control uses the same 5 fps dense doorway cell, ByteTrack,
phase 0, ReID off on E-r2. Its full result record matches round 2, including 11 entries,
14 exits and fragmentation of 97/4/21.

#### START cache replay

The dense doorway cache is nominally 3 fps and the occlusion cache is nominally 5 fps.
All 36 runs reused their BoT-SORT caches and used the live manager. Within each clip,
the counts below are identical for ReID off, fast and quality under both sync and
bounded queues. Balance is the final live doorway balance. Unique is the replay's
doorway unique visitor result.

| Clip | Entries / exits / balance / unique, post-D → E-r1 → E-r2 | ReID-off tracks / splits / stitches, post-D → E-r1 → E-r2 |
| --- | --- | --- |
| Dense doorway | 2/1/1/2 → 3/1/2/3 → 3/1/2/3 | 31/3/62 → 71/8/13 → 71/8/13 |
| Controlled occlusion | 2/1/1/2 → 1/1/0/1 → 1/1/0/1 | 21/0/22 → 30/5/5 → 30/5/5 |

| E-r2 replay | Proposed | Attempted | Applied | Carried pair | Recovery | P | ? |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Cadence, ReID off | 72 | 58 | 56 | 20 | 0 | 0 | 0 |
| Cadence, bounded fast | 72 | 58 | 56 | 20 | 0 | 0 | 0 |
| START, sync | 15 | 12 | 12 | 6 | 0 | 0 | 0 |
| START, bounded | 15 | 12 | 12 | 6 | 0 | 0 | 0 |

The three rightmost columns classify counts completed by a provisional seed. No
such count occurred in START or in either cadence matrix. The START seed-disabled
comparison found zero additional or suppressed events across all modes and queues.
`evaluate_unique_visitors` runs the Open Space zone path, so there was no
paired-line rerun for that script.

#### Acceptance

Acceptance item 4 remains open on the paired lines. Four supported losses exceed
zero recoveries, and E-r2 does not close the six-entry gap at 5 fps. The zero seeded
completions satisfy the no-phantom-completion check. The matrix and START tests exercise
the desktop geometry, with the unresolved rows limited by high-rate proxy coverage.

Per-clip, tracker and phase tables, the event ledger, the seed traces, and the START
reports are in `ml-service/evaluation/results/batch-e/paired/`.

### Batch E round 3

G6 selected the fallback after the guarded candidate added five phantom-classified
events on the historical single line. The fallback uses post-D doorway continuity
and retains F-09, F-10, fragmentation and the paired-line option. The guarded
candidate used a 0.01 margin on post-D's spatial score in both directions.
[Audit and test disposition](08-batch-E-review.md#round-3-response-codex)

#### Cadence replay

Each row sums eight ReID-off runs across the two clips, two trackers and phases
0 and 0.5. The irregular schedule uses seed 1962487. The tuples below are
post-D → E-r2 → guarded E-r3 → fallback. The post-D and E-r2 exports use
the same evaluation driver and desktop geometry option as the trial.

| Schedule | Paired entries/exits | Single entries/exits | Tracks/splits/stitches on each geometry |
| --- | --- | --- | --- |
| 5 fps | 27/14 → 21/10 → 29/14 → 27/14 | 80/85 → 67/86 → 81/90 → 80/85 | 249/2/381 → 502/27/105 → 255/1/444 → 249/2/381 |
| 3 fps | 17/11 → 13/8 → 16/10 → 17/11 | 56/69 → 46/65 → 54/68 → 56/69 | 235/7/313 → 441/34/102 → 248/3/365 → 235/7/313 |
| 1 fps | 8/6 → 10/3 → 8/6 → 8/6 | 42/57 → 37/57 → 44/57 → 42/57 | 183/3/72 → 282/69/15 → 185/3/78 → 183/3/72 |
| 0.5 fps | 5/4 → 0/3 → 5/4 → 5/4 | 21/27 → 18/23 → 20/27 → 21/27 | 161/0/28 → 255/77/0 → 161/0/34 → 161/0/28 |
| Irregular 1 fps | 8/3 → 6/0 → 7/3 → 8/3 | 43/51 → 39/51 → 46/52 → 43/51 | 188/0/103 → 285/46/14 → 195/0/109 → 188/0/103 |
| Live-shaped | 12/7 → 10/2 → 11/5 → 12/7 | 42/50 → 34/48 → 40/52 → 42/50 | 182/4/91 → 308/91/14 → 190/2/108 → 182/4/91 |
| Total | 77/45 → 60/26 → 76/42 → 77/45 | 284/339 → 241/330 → 285/346 → 284/339 | 1198/16/988 → 2073/344/250 → 1234/9/1138 → 1198/16/988 |

#### Cadence proxy ledger against post-D

The ledger uses the previously documented stock-tracker proxy for each
geometry and matches frame, detection row and direction before looking for
retimings on a shared proxy passage. Added events meeting the same phantom
evidence rule as a removed P are listed in the added-P column.

| Geometry and candidate | P removed | L | Recoveries | Gains | P added | ? removed | ? added | Retimed |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Paired, guarded E-r3 | 0 | 0 | 0 | 0 | 0 | 12 | 8 | 0 |
| Single, guarded E-r3 | 1 | 6 | 9 | 0 | 5 | 15 | 16 | 0 |
| Paired, fallback | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 |
| Single, fallback | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 |

| Reason for ? in guarded E-r3 | Paired removed/added | Single removed/added |
| --- | ---: | ---: |
| Both stock trackers change endpoint IDs | 10/5 | 11/16 |
| An endpoint is absent in both stock trackers | 1/3 | 4/0 |
| Partial endpoint coverage without a continuous shared stock path | 1/0 | 0/0 |

The added P rows are doorway f158/r7 exits at 5 fps phase 0.5 for both
trackers, doorway f488/r4 entry in live-shaped ByteTrack phase 0, and
occlusion f298/r1 entry and f374/r0 exit at 5 fps ByteTrack phase 0.5.
Three are near-wire jitter and two have adequate proxy coverage without a full
crossing. Every fallback cadence event matches post-D by frame, row and
direction. F-09 and F-10 caused zero entry or exit changes in these runs.

[Paired per-run table](../../ml-service/evaluation/results/batch-e/round-3/paired/fallback-report/matrix.md) ·
[Single per-run table](../../ml-service/evaluation/results/batch-e/round-3/single/fallback-report/matrix.md) ·
[Paired guarded event ledger](../../ml-service/evaluation/results/batch-e/round-3/paired/e-r3-report/cadence-event-ledger.csv) ·
[Single guarded event ledger](../../ml-service/evaluation/results/batch-e/round-3/single/e-r3-report/cadence-event-ledger.csv)

#### START caches

The START runs used the pinned BoT-SORT post-association caches at 2.85 fps
for the dense doorway and 4.98 fps for controlled occlusion. Each geometry and
clip ran ReID off, fast and quality under sync and bounded (`live`) queues.
The results give entries/exits/final shared balance/unique visitors.

All six ReID and queue combinations agree in each paired-line row.

| Paired lines | Post-D → E-r2 → guarded E-r3 → fallback | Tracks/splits/stitches in the same order |
| --- | --- | --- |
| Dense doorway | 2/1/1/2 → 3/1/2/3 → 3/1/2/3 → 2/1/1/2 | 31/3/62 → 71/8/13 → 35/0/81 → 31/3/62 |
| Controlled occlusion | 2/1/1/2 → 1/1/0/1 → 2/2/0/2 → 2/1/1/2 | 21/0/22 → 30/5/5 → 23/0/25 → 21/0/22 |

The guarded paired-line START ledger has 12 undecided additions, one doorway
entry and one occlusion exit in each mode and queue. Both stock trackers change
endpoint IDs in all 12 rows. P, L, recoveries, gains and retimings are zero.
All fallback paired-line events and aggregate figures match post-D.
[Paired START event ledger](../../ml-service/evaluation/results/batch-e/round-3/paired/e-r3-report/start-event-ledger.csv)

On the single line, entries/exits/balance and fragmentation agree across all
queue and ReID combinations within each clip and version.

| Single line | Entries/exits/balance, post-D → E-r2 → guarded E-r3 → fallback |
| --- | --- |
| Dense doorway | 14/12/4 → 10/11/3 → 12/13/3 → 14/12/4 |
| Controlled occlusion | 6/7/4 → 7/6/5 → 8/7/6 → 6/7/4 |

| Clip | Queue | ReID | Unique visitors, post-D → E-r2 → guarded E-r3 → fallback |
| --- | --- | --- | --- |
| Dense doorway | Both | Off | 11 → 10 → 10 → 11 |
| Dense doorway | Sync | Fast | 8 → 8 → 7 → 8 |
| Dense doorway | Sync | Quality | 10 → 9 → 9 → 10 |
| Dense doorway | Bounded | Fast | 10 → 10 → 7 → 9 |
| Dense doorway | Bounded | Quality | 11 → 10 → 8 → 10 |
| Controlled occlusion | Both | Off | 6 → 7 → 7 → 6 |
| Controlled occlusion | Sync | Fast and quality | 5 → 6 → 6 → 5 |
| Controlled occlusion | Bounded | Fast | 4 → 6 → 6 → 5 |
| Controlled occlusion | Bounded | Quality | 5 → 6 → 6 → 5 |

Fragmentation on the single line matches the paired-line table for every
version and clip.
[Full START table](../../ml-service/evaluation/results/batch-e/round-3/start-summary.md) ·
[Single START event ledger](../../ml-service/evaluation/results/batch-e/round-3/single/e-r3-report/start-event-ledger.csv)

The guarded single-line START ledger has 18 supported additions, 18 undecided
removals and six undecided additions. Both stock trackers change endpoint IDs
in every undecided row. P, L, gains and retimings are zero. These classifications
are per replay. The same event can appear in multiple queue and ReID combinations.
For both geometries, START cache rows are aligned to the pinned high-rate raw
rows before applying the geometry's existing stock-tracker proxy.

All 24 fallback START runs reproduce the post-D physical links, crossing frames,
detection rows, directions and balances. F-10 changes the estimated unique
count in three bounded single-line runs:

| Clip and ReID | Post-D → fallback unique | Gallery trace |
| --- | --- | --- |
| Dense doorway, fast | 10 → 9 | The 21.088 s entry on source 95 contributes an unidentified unit in post-D. The fallback resolves the entry through `physical:2`. Both versions have nine confirmed units. |
| Dense doorway, quality | 11 → 10 | The same 21.088 s entry resolves through `physical:2`. Both versions have ten confirmed units. |
| Controlled occlusion, fast | 4 → 5 | In post-D, the 18.075 s entry on source 65 is grouped with the 15.063 s entry on source 34. The fallback resolves the 18.075 s entry through `physical:13` as a separate unit. |

[Source-to-physical keys, paired](../../ml-service/evaluation/results/batch-e/round-3/paired/fallback-report/start-event-keys.csv) ·
[Source-to-physical keys, single](../../ml-service/evaluation/results/batch-e/round-3/single/fallback-report/start-event-keys.csv) ·
[Bounded gallery traces](../../ml-service/evaluation/results/batch-e/round-3/single/key-audit/)

#### Open Space unique visitors

The eight `evaluate_unique_visitors` reports match post-D field for field.
The values are estimated unique visitors / qualified zone tracks /
unidentified zone tracks, post-D → fallback.

| Clip | Queue | ReID | Result |
| --- | --- | --- | --- |
| Dense doorway | Sync | Fast | 21/26/0 → 21/26/0 |
| Dense doorway | Sync | Quality | 23/26/0 → 23/26/0 |
| Dense doorway | Bounded | Fast | 22/26/0 → 22/26/0 |
| Dense doorway | Bounded | Quality | 23/26/0 → 23/26/0 |
| Controlled occlusion | Sync | Fast and quality | 15/21/1 → 15/21/1 |
| Controlled occlusion | Bounded | Fast and quality | 18/21/1 → 18/21/1 |

#### Doorway live pipeline benchmark (G5)

Each measurement used a fresh process, the dense doorway clip, auto profile,
zero viewers, 20 seconds of warmup and 60 seconds of measurement. The replay
and test processes had finished. The earlier 5% CPU preflight timed out under
desktop and T3 activity, so the benchmark used a matched 7% quiet-host ceiling.
The measured pre-run utilisation was 5.86% and 5.85% for the four-camera pair,
then 5.48% and 6.35% for the one-camera pair.

| Cameras | Version | Aggregate analysed FPS | Per-camera FPS | CPU % of one core | RSS median/max MB |
| --- | --- | --- | --- | --- | --- |
| 4 | Post-D | 1.73 | 0.433 / 0.433 / 0.433 / 0.433 | 305.8 | 1140.2 / 1155.1 |
| 4 | Fallback | 3.25 | 0.800 / 0.817 / 0.817 / 0.817 | 323.5 | 1127.9 / 1148.8 |
| 1 | Post-D | 4.43 | 4.433 | 256.2 | 690.3 / 695.0 |
| 1 | Fallback | 4.85 | 4.850 | 258.9 | 687.1 / 689.3 |

Both pairs passed G5 on their first completed measurement. CPU rose by 5.79%
with four cameras and by 1.05% with one camera. Median and peak RSS decreased
in both pairs, and analysed FPS increased for every camera. Four-camera
throughput varied substantially between runs, which limits the precision of
any estimated performance gain.
[G5 runner log](../../ml-service/evaluation/results/batch-e/round-3/benchmark.log)

### Batch E guarded re-application

The re-applied runtime files match the retained guarded export byte for byte.
The ReID-off cadence matrix used the same raw cache fingerprints, schedules,
trackers and phases as round 3. The START tracking comparison used the same
post-association caches for doorway and occlusion, with ReID off, fast and
quality under synchronous and bounded queues.

| Replay | Geometry | Runs matched | Crossing rows matched | Entries/exits |
| --- | --- | ---: | ---: | ---: |
| Cadence | Desktop paired lines | 48 | 118 | 76/42 |
| Cadence | Historical single line | 48 | 631 | 285/346 |
| START tracking | Desktop paired lines | 12 | 48 | 30/18 |
| START tracking | Historical single line | 12 | 240 | 120/120 |

Every crossing row matched the guarded trial by source frame, detection row,
direction and running count for that direction. Final balances and doorway
unique-visitor estimates matched in all runs. The numeric traces also matched
byte for byte.

The eight Open Space `evaluate_unique_visitors` runs cover both clips, fast and
quality ReID, and both queues. The comparison uses all JSON fields in the
pinned post-D and round-3 fallback reports. The four-camera live benchmark is
deferred to Phase 5.

[Doorway comparison](../../ml-service/evaluation/results/batch-e/guarded/doorway-comparison.log) ·
[Open Space comparison](../../ml-service/evaluation/results/batch-e/guarded/open-space-comparison.log) ·
[Guarded re-application review](08-batch-E-review.md#guarded-re-application-codex)

## Batch F results

The resumed audit verified that the faster 1 fps admissions come from elapsed-time
sampling. The queue rejects a second request for a pending track and counts it as
`duplicate_submission`. Both replay schedules and the threaded worker go through
the manager's per-head admission and the shared queue core. The historical
`--legacy-remapping` control uses its own synchronous coordinator.

### Scheduling and quality-only policy (E1)

- Appearance eligibility uses monotonic capture time. The fast head requires
  at least one third of a second between requests and retains the buffer for
  10 seconds after its last observation. The quality head requires four
  seconds between requests, retains two samples, and has a 15-second buffer
  lifetime. At 5 analysed fps, the fast head can sample every second frame.
  At 1 fps it can sample every observed frame. Each result retains its own
  monotonic worker request and completion times.
- Movement and visit qualification are known before admission. Each head
  serves the first missing sample for a crossing or a qualified visit first,
  then the oldest eligible unserved track, with the stable ID as tie-break.
  First-sample priority survives an ineligible crop or a rejected submission
  and expires with the appearance buffer. A refused crop is reconsidered on
  a fresh eligible observation. Accepted
  work waits in the existing bounded queue with its own age limit. Sync and
  bounded replay drive the same manager admission path as the threaded
  worker.
- Pending entries use the shared analysed interval estimator to budget the
  remaining consensus and its poll, with the request's configured wait as
  the cold-start fallback. Five seconds bounds the enrichment delay while
  covering several analysed frames at the observed four-camera cadence.
  The immutable crossing ID, physical key and capture times stay with the
  original movement.
- The fast and quality work limits are 2.5 and six seconds, respectively.
  Queue age is checked at dispatch. Work age is checked at completion.
  Delivery age is measured from completion to poll, with a bound of twice
  the longest recent analysed interval clamped to 2.5–5 seconds. The
  absolute request-to-poll cap is eight seconds. Results must carry the
  original session, stream generation, run and exact source mapping. The
  Open Space missing-frame path still requires exactly one miss in an active
  visit without an observed departure. The doorway equivalent also requires
  the physical track to remain within its continuity lifetime.
- Two quality samples can match a confirmed same-day visitor in the
  compatible gallery at cosine 0.82 with a 0.05 lead over the next eligible
  candidate. A provisional winner leaves the observation unresolved.
  Exclusions include co-visible people, recent doorway entries without a
  known exit, and identities first seen at or after the event. Late refresh
  checks recent entries at both crossing and refresh time. Quality-only
  doorway refresh after midnight uses the stored observation's day. Unmatched or
  ambiguous observations use the existing unidentified path. The match
  persists on the physical observation and can bind later fast evidence to
  the same visitor after a restart. Quality-only matching uses the existing
  retention and leaves prototype learning to the fast-evidence path.
- Diagnostics report queue admissions, stale work, submission rejections
  by reason, failed or empty inferences, cancellations, and recorded samples.
  Admissions may subsequently become stale, fail or cancel. Rejected work
  was never admitted. These counters are shared with Batch I through the
  replay and benchmark path. The desktop ML contract remains version 4.

### Replay setup (E2)

Both source versions were rerun on the same local clips and pinned caches.
Post-E used the `00c99e28` export. Its 24 START and eight Open Space unique-visitor
cells reproduced the accepted post-E totals and queue counters.

START uses the live manager, balanced profile, BoT-SORT, OpenVINO and the
original 3 fps doorway and 5 fps occlusion schedules. It runs with the
desktop's paired lines and the historical single line. The Open Space
unique-visitor evaluator uses its monitored zone on the same clips.
Both cover the sync and bounded queue schedules. The separate 1 fps
bounded run uses the raw detection caches and both trackers, with paired
lines for the doorway. Input fingerprints and sampled frame indexes match.
The replay processors decoded the clips locally. The comparisons are E2
because the clips have no human-verified labels.

Every arrow compares accepted post-E → F. A single value means both runs match. A/S/R/F are accepted, stale, rejected and failed.

### START tracking and queue outcomes (E2)

| Geometry | Clip | Queue | ReID | Entries / exits / balance / unique | Fast A/S/R/F | Quality A/S/R/F |
| --- | --- | --- | --- | --- | --- | --- |
| paired | doorway | sync | off | 3/1/2/3 | 0/0/0/0 | 0/0/0/0 |
| paired | doorway | sync | fast | 3/1/2/3 | 269/0/0/0 → 802/0/0/0 | 0/0/0/0 |
| paired | doorway | sync | quality | 3/1/2/3 | 269/0/0/0 → 802/0/0/0 | 44/0/0/0 → 58/6/0/0 |
| paired | doorway | bounded | off | 3/1/2/3 | 0/0/0/0 | 0/0/0/0 |
| paired | doorway | bounded | fast | 3/1/2/3 | 235/0/0/0 → 304/29/498/0 | 0/0/0/0 |
| paired | doorway | bounded | quality | 3/1/2/3 | 235/0/0/0 → 304/31/498/0 | 44/1/0/0 → 60/6/0/0 |
| paired | occlusion | sync | off | 2/2/0/2 | 0/0/0/0 | 0/0/0/0 |
| paired | occlusion | sync | fast | 2/2/0/2 | 223/0/0/0 → 415/0/0/0 | 0/0/0/0 |
| paired | occlusion | sync | quality | 2/2/0/2 | 223/0/0/0 → 415/0/0/0 | 25/0/0/0 → 28/1/0/0 |
| paired | occlusion | bounded | off | 2/2/0/2 | 0/0/0/0 | 0/0/0/0 |
| paired | occlusion | bounded | fast | 2/2/0/2 | 182/0/3/0 → 202/18/409/0 | 0/0/0/0 |
| paired | occlusion | bounded | quality | 2/2/0/2 | 182/0/3/0 → 202/18/409/0 | 25/0/0/0 → 30/1/0/0 |
| single | doorway | sync | off | 12/13/3/10 | 0/0/0/0 | 0/0/0/0 |
| single | doorway | sync | fast | 12/13/3/7 → 12/13/3/6 | 269/0/0/0 → 802/0/0/0 | 0/0/0/0 |
| single | doorway | sync | quality | 12/13/3/9 → 12/13/3/10 | 269/0/0/0 → 802/0/0/0 | 44/0/0/0 → 58/6/0/0 |
| single | doorway | bounded | off | 12/13/3/10 | 0/0/0/0 | 0/0/0/0 |
| single | doorway | bounded | fast | 12/13/3/7 → 12/13/3/10 | 235/0/0/0 → 304/29/498/0 | 0/0/0/0 |
| single | doorway | bounded | quality | 12/13/3/8 → 12/13/3/9 | 235/0/0/0 → 304/31/498/0 | 44/1/0/0 → 60/6/0/0 |
| single | occlusion | sync | off | 8/7/6/7 | 0/0/0/0 | 0/0/0/0 |
| single | occlusion | sync | fast | 8/7/6/6 | 223/0/0/0 → 415/0/0/0 | 0/0/0/0 |
| single | occlusion | sync | quality | 8/7/6/6 | 223/0/0/0 → 415/0/0/0 | 25/0/0/0 → 28/1/0/0 |
| single | occlusion | bounded | off | 8/7/6/7 | 0/0/0/0 | 0/0/0/0 |
| single | occlusion | bounded | fast | 8/7/6/6 → 8/7/6/5 | 182/0/3/0 → 202/18/409/0 | 0/0/0/0 |
| single | occlusion | bounded | quality | 8/7/6/6 → 8/7/6/7 | 182/0/3/0 → 202/18/409/0 | 25/0/0/0 → 30/1/0/0 |

- paired lines match on 48 crossings across 12 runs by source frame, detector track, box and direction.
- single lines match on 240 crossings across 12 runs by source frame, detector track, box and direction.

### Open Space unique visitors and queue outcomes (E2)

| Clip | Queue | ReID | Unique / qualified / unidentified | Fast A/S/R/F | Quality A/S/R/F |
| --- | --- | --- | --- | --- | --- |
| doorway | sync | fast | 21/26/0 → 22/26/0 | 466/18/0/0 → 816/24/0/0 | 0/0/0/0 |
| doorway | sync | quality | 23/26/0 | 466/18/0/0 → 816/24/0/0 | 50/1/0/0 |
| doorway | bounded | fast | 22/26/0 → 22/26/1 | 294/40/335/0 → 301/48/515/0 | 0/0/0/0 |
| doorway | bounded | quality | 23/26/0 → 22/26/1 | 294/40/335/0 → 301/48/515/0 | 52/8/0/0 → 52/7/0/0 |
| occlusion | sync | fast | 15/21/1 → 16/21/1 | 286/1/0/0 → 408/2/0/0 | 0/0/0/0 |
| occlusion | sync | quality | 15/21/1 → 17/21/1 | 286/1/0/0 → 408/2/0/0 | 31/0/0/0 |
| occlusion | bounded | fast | 18/21/1 → 19/21/4 | 192/11/131/0 → 198/27/395/0 | 0/0/0/0 |
| occlusion | bounded | quality | 18/21/1 → 19/21/4 | 192/11/131/0 → 198/27/395/0 | 31/5/0/0 → 32/5/0/0 |

### Physical movement and dwell controls (E2)

| Replay | Geometry or zone | Compared runs or visits | Crossings or presence samples matched |
| --- | --- | --- | --- |
| Cadence, ReID off | paired | 48 runs | 118 crossings |
| Cadence, ReID off | single | 48 runs | 631 crossings |
| Open Space doorway | full | 44 visits | 171 presence samples |
| Open Space doorway | center | 24 visits | 171 presence samples |
| Open Space occlusion | full | 27 visits | 200 presence samples |
| Open Space occlusion | center | 11 visits | 200 presence samples |

### Bounded ReID at 1 fps (E2)

| Clip | Tracker | Mode | Manager path | Fast A/S/R/F | Quality A/S/R/F | Unique |
| --- | --- | --- | --- | --- | --- | --- |
| doorway | bytetrack | fast | doorway | 104/0/0/0 → 266/1/19/0 | 0/0/0/0 | 1 |
| doorway | bytetrack | fast | open_space | 83/2/0/0 → 252/7/14/0 | 0/0/0/0 | 24 → 23 |
| doorway | botsort | fast | doorway | 109/0/0/0 → 264/2/27/0 | 0/0/0/0 | 3 |
| doorway | botsort | fast | open_space | 86/5/0/0 → 254/10/17/0 | 0/0/0/0 | 21 → 19 |
| doorway | bytetrack | quality | doorway | 104/0/0/0 → 265/3/20/0 | 25/0/0/0 → 37/1/0/0 | 1 |
| doorway | bytetrack | quality | open_space | 83/2/0/0 → 252/7/14/0 | 25/1/0/0 → 40/2/0/0 | 24 → 23 |
| doorway | botsort | quality | doorway | 109/0/0/0 → 264/4/27/0 | 25/0/0/0 → 42/4/0/0 | 3 |
| doorway | botsort | quality | open_space | 86/5/0/0 → 254/10/17/0 | 26/1/0/0 → 38/2/0/0 | 21 → 20 |
| occlusion | bytetrack | fast | doorway | 53/0/0/0 → 153/4/5/0 | 0/0/0/0 | 0 |
| occlusion | bytetrack | fast | open_space | 41/1/0/0 → 139/6/3/0 | 0/0/0/0 | 19 → 18 |
| occlusion | botsort | fast | doorway | 54/0/0/0 → 153/4/5/0 | 0/0/0/0 | 1 |
| occlusion | botsort | fast | open_space | 39/1/0/0 → 139/4/1/0 | 0/0/0/0 | 19 → 18 |
| occlusion | bytetrack | quality | doorway | 53/0/0/0 → 153/4/5/0 | 14/0/0/0 → 22/1/0/0 | 0 |
| occlusion | bytetrack | quality | open_space | 41/1/0/0 → 139/6/3/0 | 14/1/0/0 → 22/1/0/0 | 19 → 18 |
| occlusion | botsort | quality | doorway | 54/0/0/0 → 153/4/5/0 | 14/0/0/0 → 20/1/0/0 | 1 |
| occlusion | botsort | quality | open_space | 39/1/0/0 → 139/4/1/0 | 14/1/0/0 → 20/1/0/0 | 19 → 18 |

The replay diagnostics include all rejection and staleness reasons.

| Clip | Tracker | ReID | Path | Head | Pending duplicate | Full queue | Invalid request | Invalid crop | Queue age | Completion age | Poll age | Absolute age | Not visible | Generation | Source changed |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| doorway | bytetrack | fast | doorway | fast | 0 → 19 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 → 1 | 0 | 0 |
| doorway | bytetrack | fast | open_space | fast | 0 → 14 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 → 1 | 0 | 1 → 4 |
| doorway | botsort | fast | doorway | fast | 0 → 27 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 → 2 | 0 | 0 |
| doorway | botsort | fast | open_space | fast | 0 → 17 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 → 2 | 0 | 3 → 6 |
| doorway | bytetrack | quality | doorway | fast | 0 → 20 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 → 2 | 0 | 0 → 1 |
| doorway | bytetrack | quality | doorway | quality | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 → 1 |
| doorway | bytetrack | quality | open_space | fast | 0 → 14 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 → 1 | 0 | 1 → 4 |
| doorway | bytetrack | quality | open_space | quality | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 1 |
| doorway | botsort | quality | doorway | fast | 0 → 27 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 → 3 | 0 | 0 → 1 |
| doorway | botsort | quality | doorway | quality | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 → 4 |
| doorway | botsort | quality | open_space | fast | 0 → 17 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 → 2 | 0 | 3 → 6 |
| doorway | botsort | quality | open_space | quality | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 1 |
| occlusion | bytetrack | fast | doorway | fast | 0 → 5 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 → 4 | 0 | 0 |
| occlusion | bytetrack | fast | open_space | fast | 0 → 3 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 1 → 4 |
| occlusion | botsort | fast | doorway | fast | 0 → 5 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 → 4 | 0 | 0 |
| occlusion | botsort | fast | open_space | fast | 0 → 1 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 1 → 2 |
| occlusion | bytetrack | quality | doorway | fast | 0 → 5 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 → 4 | 0 | 0 |
| occlusion | bytetrack | quality | doorway | quality | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 → 1 |
| occlusion | bytetrack | quality | open_space | fast | 0 → 3 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 1 → 4 |
| occlusion | bytetrack | quality | open_space | quality | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 1 |
| occlusion | botsort | quality | doorway | fast | 0 → 5 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 → 4 | 0 | 0 |
| occlusion | botsort | quality | doorway | quality | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 → 1 |
| occlusion | botsort | quality | open_space | fast | 0 → 1 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 1 → 2 |
| occlusion | botsort | quality | open_space | quality | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 1 |

### Replay findings

The 24 START runs have identical entries, exits, final balance and crossing
rows. Paired-line unique estimates match in all 12 runs. Six single-line
runs regroup the fixed entry events. The two bounded occlusion runs go in
opposite directions. Fast joins the 34.343 s entry with the 18.075 s and
25.707 s group. Quality separates the 13.054 s and 28.519 s entries.

The Open Space unique-visitor runs retain 26 qualified physical tracks on
doorway and 21 on occlusion. At the denser occlusion cadence, physical
tracks 9, 10 and 20 become unidentified in both bounded runs, and tracks
16 and 21 split. The event ledger lists every changed group with its
relative timestamp and physical track number, including groups whose
membership changed while the unique total stayed the same. Dwell
controls match every visit record and every presence sample. The 96
ReID-off cadence runs match every physical movement and dwell record.
The 1 fps run matches all physical crossings, visit-status totals and
presence samples.

[Event-by-event anonymous grouping changes](../../ml-service/evaluation/results/batch-f/replays-resumed/event-differences.md) ·
[Full replay comparison](../../ml-service/evaluation/results/batch-f/replays-resumed/report.md)

### Queue totals at 1 fps (E2)

| Manager path | Head | Accepted / stale / rejected / failed | Pending duplicates | Full queue |
| --- | --- | --- | --- | --- |
| doorway | fast | 640/0/0/0 → 1671/26/113/0 | 0 → 113 | 0 → 0 |
| doorway | quality | 78/0/0/0 → 121/7/0/0 | 0 → 0 | 0 → 0 |
| open_space | fast | 498/18/0/0 → 1568/54/70/0 | 0 → 70 | 0 → 0 |
| open_space | quality | 79/4/0/0 → 120/6/0/0 | 0 → 0 | 0 → 0 |

Fast work admitted across the 1 fps runs rose from 1,138 to 3,239
(2.85× aggregate and 2.4–3.6× across individual runs). The seconds-paced
buffer can request again on the next 1 fps observation. Every rejection
at this rate was a duplicate request for a task that the worker already
held. The counters recorded zero full-queue rejections, inference failures
and age expirations.
Stale outcomes came from visibility, source mapping or the session ending
during the drain. CL-ACC-004 covers the slower-delivery failure boundary
deterministically.

At the denser rates, bounded queue pressure varied by clip and mode.
For example, the paired doorway Quality fast head recorded 488 pending
duplicates and 10 full-queue rejections. Bounded Open Space Quality
recorded 509 and 6 on doorway and 393 and 2 on occlusion, respectively.

[Detailed 1 fps outcome counts, including cancellations](../../ml-service/evaluation/results/batch-f/replays-resumed/aggregate.md)

### Final ML gates (E1)

| Command | Result |
| --- | --- |
| `uv run ruff check .` | All checks passed |
| `uv run ruff format --check .` | 191 files already formatted |
| `uv run mypy .` | No issues in 191 source files |
| `uv run pyright` | 0 errors, 0 warnings, 0 informations |
| `uv run pytest -q` | 747 passed, 6 xfailed, 37 subtests passed |

CL-ACC-003 and CL-ACC-004 now pass directly. The six expected failures are
CL-ACC-006, the single-line stitch exit guard, both F-08 same-source swap
orders, F-18 and F-28. Batch F touched the Python ML service and evaluation
tooling. The desktop contract stays at version 4.

[Final gate logs](../../ml-service/evaluation/results/batch-f/gates-resumed/run.log)

### Live benchmark (G5)

The four-camera doorway repeat exceeded G5. The initial group had an invalid
Batch F startup window, so it was repeated. All four repeat windows were
valid. Mean aggregate analysed fps fell from 2.115 to 1.700 (−19.6%).
Per-camera fps fell by 19.0–20.3%. Process CPU rose 2.5%, median RSS rose 0.6%
and peak RSS rose 0.3%. The largest same-code spread on the repeat was
13.3%, below the 25% limit. The runner stopped at the repeated throughput
loss, before either Open Space repeat.

The one-camera doorway comparison was unmeasurable, with the two post-E
runs differing by 37.8% in fps. The one-camera Open Space comparison was
also unmeasurable. Its post-E fps spread was 165.9%, and its CPU means rose
13.8%, so it met the condition for a repeat. The four-camera Open Space
comparison had a startup-invalid post-E window. The pair means for
startup-invalid groups are recorded as diagnostics.

The matched post-E source was exported from tree `00c99e28`. All entries
below come from the resumed run. Replay and test processes were outside
the live measurement windows.

Each matched group ran post-E, F, F, post-E on the same i7-7600U host with the same local clip, Auto profile and zero viewers. Each run used a 20 s warmup and 60 s measurement window. Load is the host's 1/5/15-minute average immediately before each run. CPU is expressed as a percentage of one logical core.

| Workload | Cameras | Attempt | Order | Version | Host load | Aggregate fps | Per-camera fps | CPU % | Median RSS MiB | Peak RSS MiB | Window |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| doorway | 1 | 1 | 1 | post-E | 1.28/6.70/11.32 | 4.10 | 4.10 | 237.30 | 691.70 | 694.10 | Valid |
| doorway | 1 | 1 | 2 | F | 4.16/6.32/10.80 | 3.87 | 3.87 | 244.30 | 689.30 | 694.00 | Valid |
| doorway | 1 | 1 | 3 | F | 4.44/5.90/10.26 | 4.93 | 4.93 | 268.70 | 690.90 | 694.20 | Valid |
| doorway | 1 | 1 | 4 | post-E | 6.38/6.07/9.95 | 5.65 | 5.65 | 262.20 | 693.60 | 695.90 | Valid |
| doorway | 4 | 1 | 1 | post-E | 5.28/5.77/9.52 | 2.92 | 0.73/0.73/0.73/0.73 | 274.60 | 1148.10 | 1161.70 | Valid |
| doorway | 4 | 1 | 2 | F | 12.11/7.39/9.73 | 1.47 | 0.37/0.37/0.35/0.38 | 257.60 | 1118.20 | 1155.20 | not every camera was running when the window opened |
| doorway | 4 | 1 | 3 | F | 14.16/9.30/10.19 | 2.32 | 0.57/0.58/0.58/0.58 | 300.70 | 1128.50 | 1150.90 | Valid |
| doorway | 4 | 1 | 4 | post-E | 12.67/10.03/10.37 | 2.73 | 0.68/0.68/0.68/0.68 | 288.20 | 1127.30 | 1145.70 | Valid |
| doorway | 4 | 2 | 1 | post-E | 8.88/8.78/7.66 | 2.23 | 0.57/0.55/0.55/0.57 | 323.30 | 1132.20 | 1158.60 | Valid |
| doorway | 4 | 2 | 2 | F | 10.29/9.23/7.91 | 1.73 | 0.43/0.43/0.43/0.43 | 329.40 | 1131.50 | 1148.20 | Valid |
| doorway | 4 | 2 | 3 | F | 9.85/9.35/8.08 | 1.67 | 0.42/0.42/0.42/0.42 | 328.40 | 1140.00 | 1157.90 | Valid |
| doorway | 4 | 2 | 4 | post-E | 9.85/9.55/8.26 | 2.00 | 0.50/0.50/0.50/0.50 | 318.60 | 1125.70 | 1139.80 | Valid |
| open-space | 1 | 1 | 1 | post-E | 2.60/4.26/6.37 | 4.60 | 4.60 | 241.20 | 691.00 | 698.60 | Valid |
| open-space | 1 | 1 | 2 | F | 3.96/4.22/6.17 | 3.65 | 3.65 | 252.60 | 688.70 | 692.30 | Valid |
| open-space | 1 | 1 | 3 | F | 4.68/4.45/6.10 | 3.53 | 3.53 | 254.50 | 690.50 | 694.20 | Valid |
| open-space | 1 | 1 | 4 | post-E | 5.46/4.74/6.05 | 1.73 | 1.73 | 204.40 | 689.10 | 692.00 | Valid |
| open-space | 4 | 1 | 1 | post-E | 9.68/6.36/6.52 | 1.15 | 0.30/0.27/0.28/0.30 | 260.60 | 1123.30 | 1142.70 | not every camera was running when the window opened |
| open-space | 4 | 1 | 2 | F | 11.59/7.88/7.04 | 1.48 | 0.37/0.37/0.37/0.38 | 327.50 | 1126.20 | 1150.60 | Valid |
| open-space | 4 | 1 | 3 | F | 11.92/8.80/7.43 | 1.82 | 0.47/0.45/0.45/0.45 | 323.00 | 1131.60 | 1153.00 | Valid |
| open-space | 4 | 1 | 4 | post-E | 10.31/8.97/7.61 | 2.30 | 0.57/0.58/0.58/0.57 | 322.80 | 1131.00 | 1139.20 | Valid |

| Workload | Cameras | Attempt | Aggregate fps | CPU % | Median RSS MiB | Peak RSS MiB | Max same-code spread | G5 |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| doorway | 1 | 1 | 4.88 → 4.40 (-9.7%) | 249.75 → 256.50 (+2.7%) | 692.65 → 690.10 (-0.4%) | 695.00 → 694.10 (-0.1%) | 37.8% | Unmeasurable |
| doorway | 4 | 1 | 2.83 → 1.90 (-32.9%) | 281.40 → 279.15 (-0.8%) | 1137.70 → 1123.35 (-1.3%) | 1153.70 → 1153.05 (-0.1%) | — | Unmeasurable, invalid window |
| doorway | 4 | 2 | 2.12 → 1.70 (-19.6%) | 320.95 → 328.90 (+2.5%) | 1128.95 → 1135.75 (+0.6%) | 1149.20 → 1153.05 (+0.3%) | 13.3% | Regression |
| open-space | 1 | 1 | 3.17 → 3.59 (+13.4%) | 222.80 → 253.55 (+13.8%) | 690.05 → 689.60 (-0.1%) | 695.30 → 693.25 (-0.3%) | 165.9% | Unmeasurable |
| open-space | 4 | 1 | 1.72 → 1.65 (-4.3%) | 291.70 → 325.25 (+11.5%) | 1127.15 → 1128.90 (+0.2%) | 1140.95 → 1151.80 (+1.0%) | — | Unmeasurable, invalid window |

[Individual benchmark runs, host loads and pair means](../../ml-service/evaluation/results/batch-f/benchmark-resumed/report.md) ·
[Repeat and stop log](../../ml-service/evaluation/results/batch-f/benchmark-resumed/run-remaining.log)

### Batch F round 1

Fast ReID runs on one budget per camera. A token replenishes every second of
monotonic capture time, up to three tokens. Only an admitted crop consumes a
token. The burst can cover the three views of one doorway consensus while the
existing one-third-second spacing and queue still control submission and
delivery. The pending wait accounts for budget refill and the next analysed
poll, with the existing five-second cap. A budget deferral is tracked separately
from queue rejection.

Doorway entries request evidence while their consensus is pending. When Open
Space visits qualify, they request missing evidence for identification. A
confirmed visit within one second of qualification can bank one clean view,
because the last usable view can precede qualification. Open Space reserves the
last token for a first usable view. The first missing view of a crossing or
qualified visit retains priority, then ties follow the oldest unserved track.
Live cameras, sync replay and bounded replay use the same rule.

The fast consensus uses the first three usable samples. Later samples update
the recent-view buffer. A new crossing or visit can request a fresh view for an
already identified track. Otherwise a refresh is eligible once every 10
seconds. This matches the Open Space observation refresh interval and the
gallery's 10-second provisional decision window, bounding routine refresh to
one request per 10 seconds of an unchanged track. Reconnects and new runs keep
the original physical generation isolation and allow fresh evidence. The
quality-only policy, one-miss guard and four age limits stay in effect.

#### Bounded occlusion visit traces (E2)

Times refer to seconds into the replay. Each row shows the fast head. The
same trace occurs in Fast and Quality modes. All accepted samples shown below
completed inference. Each of the three visits in Quality mode also received
one valid quality sample at r0 and r1, below the two-sample quality-only
requirement.

| Visit | Post-E fast requests, completions and application | F-r0 fast requests and completions | F-r0 rejection and stale rule | F-r1 fast request / completion / application |
| --- | --- | --- | --- | --- |
| 9, 6.628 s | 7.833 → 8.821, applied 8.837 while source 26 was current. Two pending duplicates. | 7.833 → 9.204, polled 9.238. | Requests at 8.435, 8.636 and 9.038 were pending duplicates. Source 26 had changed to 38 before the admitted result's poll, so zero samples applied. | 8.033 / 8.233 / 8.234, while source 26 was still visible. |
| 10, 8.033 s | 9.038 → 9.621, applied 9.640. 11.247 → 11.821 completed and was rejected at poll. One pending duplicate. | 9.038 → 10.204 and 11.247 → 12.004, polled 10.243 and 12.050. | The 9.439 request was a pending duplicate. Both results polled after the one-miss window, so zero samples applied. | 9.038 / 9.238 / 9.238, on source 33. |
| 20, 25.707 s | 26.711 → 27.311, applied 27.314 on source 79. | 26.711 → 27.604, polled 27.715. | The result polled after the one-miss window, so zero samples applied. Later crops on source 82 failed eligibility. | 26.711 / 26.911 / 26.912, on source 79. |

The precise failure was source validity for track 9 and visibility for tracks
10 and 20. Queue contention shifted the delivery times. Queue age, work age,
poll age, absolute age, stream generation and the replay drain contributed
zero drops for these requests. The match against post-E can therefore retain
its valid evidence. The r1 reserve and the one-view qualification lead put
those requests back within a valid poll. In both bounded modes the three
visits settle as Identified, and occlusion returns from four unidentified
visits to one, matching post-E. The synthetic regression keeps the only clean
crop before qualification while other visits are competing for fast work.

[Post-E numeric trace](../../ml-service/evaluation/results/batch-f/round-1/trace-e-uv.log) ·
[F-r0 numeric trace](../../ml-service/evaluation/results/batch-f/round-1/trace-f0-uv.log) ·
[F-r1 numeric trace](../../ml-service/evaluation/results/batch-f/round-1/final-visits.log)

#### Six-entry single-line unit (E2)

The sync Fast unit in F-r0 was anchored to the two track 4 entries. Values
below are the winning and next eligible cosine at the link, when the decision
used gallery matching. Descriptor counts distinguish the kept track samples
from the gallery's learned views and prototypes.

| Entry joined to track 4's unit | Mechanism and time | Winner / runner-up / lead | Fast samples used or available |
| --- | --- | --- | --- |
| Track 4, 17.573 s | Existing binding on the same physical track | 1.0000 binding value, no runner-up | 5 kept, 9 applied by the second entry |
| Track 6, 32.686 s | Fast provisional reconciliation at its 34.092 s exit | 0.7943 / 0.7399 / 0.0544 | 5 kept, 21 applied by entry. 2 learned views / 2 prototypes against 6 / 3 |
| Track 8, 46.042 s | Fast direct match at its 39.715 s exit, then the existing binding at entry | 0.8276 / 0.6988 / 0.1288 | 5 kept and 35 applied at exit, 5 kept and 53 applied at entry |
| Track 29, 49.205 s | Fast provisional reconciliation at 59.749 s | 0.8967 / 0.7502 / 0.1465 | 3 at the delayed entry decision. 9 learned views / 2 prototypes against 10 / 3 |
| Track 29, same entry | A provisional record recreated on the last refresh also reconciled in the sweep | 0.7791 / 0.7136 / 0.0655 | 1 learned view / 1 prototype against 10 / 3 |
| Track 31, 53.071 s | Fast provisional reconciliation in the final sweep | 0.8114 / 0.7541 / 0.0573 | 3 at the delayed entry decision. 4 learned views / 2 prototypes against 10 / 3 |

The group boundaries differ from post-E at tracks 6, 29 and 31. Track 8
already shared an anonymous unit with track 4 in post-E. This run had the
quality head off. To test the sample-count effect, the same F-r0 sync
replay was repeated with only the first three accepted fast results per
stable appearance track forwarded to the resolver and appearance buffer.
Worker admissions stayed on the F-r0 schedule. The six-entry unit split
into the two entries from track 4 and four singleton units. At track 6's
exit the best score fell from 0.7943 to 0.6285, below the 0.76 reconciliation
threshold, and the eligible candidate changed. Track 29's corresponding
provisional settle fell from 0.8967 to 0.6328, with the track 4 candidate
at 0.6251. The six-entry grouping depended on the additional fast views
and their effects on the evolving gallery and appearance associations.

Round 1 bounds the sample supply and fixes the consensus at the first three
usable samples. A separate recent-view refresh keeps the existing ability to
learn a later consistent view. The E2 event ledger records the resulting
groupings and gaps in evidence.

[F-r0 link trace](../../ml-service/evaluation/results/batch-f/round-1/links-f0.log) ·
[F-r0 fixed-sample control](../../ml-service/evaluation/results/batch-f/round-1/links-f0-first3.log) ·
[F-r1 doorway trace](../../ml-service/evaluation/results/batch-f/round-1/links-final.log)

Post-E linked track 8 to track 4 by a later provisional reconciliation
(0.8211 against 0.7348, lead 0.0862). Track 31's post-E sweep reconciled to
track 6 (0.8055 against 0.7478, lead 0.0577). Track 29 did reconcile once to
track 4 before a late refresh recreated its provisional record. The
replacement settled separately, leaving track 29 alone in the final post-E
ledger. This explains why the final grouping differs even though some
earlier appearance links seem similar.

The final single-line doorway Fast result is 10 unique units in both queues
(post-E 7/7, F-r0 6/10). Track 23 regains a usable sample in bounded mode.
Track 6, both track 16 entries and track 21 have zero usable fast samples
before the wait expires in both modes. Their visible candidates before
deadline had occlusion above the existing 0.25 limit, or the track was
absent. The smallest observed occlusions were 0.377 for track 6, 0.457 and
0.272 for the two track 16 windows, and 0.578 for track 21. Other pending
entries for tracks 12, 23 and 28 settled with one or two valid samples under
the existing single-view fallback. In each queue, four of the 11 pending
events reached three-sample consensus within the wait. The controlled
CL-ACC-003 case supplies three eligible views and passes at 1 fps. The
single-line replay does not support a blanket assertion that every pending
entry reaches consensus within its wait.

[Post-E doorway trace](../../ml-service/evaluation/results/batch-f/round-1/links-post-e.log) ·
[Final fast pending-entry trace](../../ml-service/evaluation/results/batch-f/round-1/links-final.log)

#### Final service gates (E1)

| Command | Result |
| --- | --- |
| `uv run ruff check .` | All checks passed |
| `uv run ruff format --check .` | 192 files already formatted |
| `uv run mypy .` | No issues in 192 source files |
| `uv run pyright` | 0 errors, 0 warnings, 0 informations |
| `uv run pytest -q` | 752 passed, 6 xfailed, 37 subtests passed |

CL-ACC-003 and CL-ACC-004 pass. The six expected failures match round 0.
The changed implementation and tests are in the Python service.

[Final gate logs](../../ml-service/evaluation/results/batch-f/round-1/gates/run.log)

#### Replay matrix (E2)

The final source repeated both clips, both queues, all three START ReID
modes and both line geometries, plus the eight Open Space unique-visitor
runs. Clip and cache fingerprints and sampled frame indexes matched.
Round 1 repeats the post-E and r0 comparisons below using their accepted
local replay artifacts and reconciles every event by its physical key.
At 1 fps, the 16 bounded manager runs admitted 1,138 → 3,239 → 382 fast
samples, or 1.423 → 4.049 → 0.478 per camera-second. Every round-1 cell
admitted fewer than its post-E counterpart.

Paired START retains its counts and grouping by physical track. The two
occlusion entries at 10.042 s (track 7) and 14.862 s (track 6) change
from Identified to Unidentified in both queues and both enabled ReID
modes. Their total remains two anonymous units. Single-line occlusion
Fast separates the 13.054 s and 28.519 s entries that were grouped before.
Open Space occlusion retains one unidentified visit in both modes and
both queues, with more qualified visits receiving separate anonymous units.
The grouping ledger contains every changed unit and its entry or visit times.
All arrows are post-E → F-r0 → F-r1. Matching values appear once. A/S/R/F = admitted/stale/rejected/failed. Rates are admissions per camera-second.

#### START live path

| Lines | Clip | Queue | ReID | Entries/exits/balance | Unique | Fast A/S/R/F | Quality A/S/R/F |
| --- | --- | --- | --- | --- | --- | --- | --- |
| paired | doorway | sync | off | 3/1/2 | 3 | 0/0/0/0 | 0/0/0/0 |
| paired | doorway | sync | fast | 3/1/2 | 3 | 269/0/0/0 → 802/0/0/0 → 7/0/0/0 | 0/0/0/0 |
| paired | doorway | sync | quality | 3/1/2 | 3 | 269/0/0/0 → 802/0/0/0 → 4/0/0/0 | 44/0/0/0 → 58/6/0/0 → 60/0/0/0 |
| paired | doorway | bounded | off | 3/1/2 | 3 | 0/0/0/0 | 0/0/0/0 |
| paired | doorway | bounded | fast | 3/1/2 | 3 | 235/0/0/0 → 304/29/498/0 → 7/0/0/0 | 0/0/0/0 |
| paired | doorway | bounded | quality | 3/1/2 | 3 | 235/0/0/0 → 304/31/498/0 → 4/0/0/0 | 44/1/0/0 → 60/6/0/0 → 59/4/0/0 |
| paired | occlusion | sync | off | 2/2/0 | 2 | 0/0/0/0 | 0/0/0/0 |
| paired | occlusion | sync | fast | 2/2/0 | 2 | 223/0/0/0 → 415/0/0/0 → 2/0/0/0 | 0/0/0/0 |
| paired | occlusion | sync | quality | 2/2/0 | 2 | 223/0/0/0 → 415/0/0/0 → 2/0/0/0 | 25/0/0/0 → 28/1/0/0 → 30/0/0/0 |
| paired | occlusion | bounded | off | 2/2/0 | 2 | 0/0/0/0 | 0/0/0/0 |
| paired | occlusion | bounded | fast | 2/2/0 | 2 | 182/0/3/0 → 202/18/409/0 → 2/0/0/0 | 0/0/0/0 |
| paired | occlusion | bounded | quality | 2/2/0 | 2 | 182/0/3/0 → 202/18/409/0 → 2/0/0/0 | 25/0/0/0 → 30/1/0/0 → 30/1/0/0 |
| single | doorway | sync | off | 12/13/3 | 10 | 0/0/0/0 | 0/0/0/0 |
| single | doorway | sync | fast | 12/13/3 | 7 → 6 → 10 | 269/0/0/0 → 802/0/0/0 → 21/0/0/0 | 0/0/0/0 |
| single | doorway | sync | quality | 12/13/3 | 9 → 10 → 10 | 269/0/0/0 → 802/0/0/0 → 20/0/0/0 | 44/0/0/0 → 58/6/0/0 → 60/0/0/0 |
| single | doorway | bounded | off | 12/13/3 | 10 | 0/0/0/0 | 0/0/0/0 |
| single | doorway | bounded | fast | 12/13/3 | 7 → 10 → 10 | 235/0/0/0 → 304/29/498/0 → 21/0/0/0 | 0/0/0/0 |
| single | doorway | bounded | quality | 12/13/3 | 8 → 9 → 10 | 235/0/0/0 → 304/31/498/0 → 19/0/0/0 | 44/1/0/0 → 60/6/0/0 → 59/4/0/0 |
| single | occlusion | sync | off | 8/7/6 | 7 | 0/0/0/0 | 0/0/0/0 |
| single | occlusion | sync | fast | 8/7/6 | 6 → 6 → 7 | 223/0/0/0 → 415/0/0/0 → 15/0/0/0 | 0/0/0/0 |
| single | occlusion | sync | quality | 8/7/6 | 6 | 223/0/0/0 → 415/0/0/0 → 13/0/0/0 | 25/0/0/0 → 28/1/0/0 → 29/0/0/0 |
| single | occlusion | bounded | off | 8/7/6 | 7 | 0/0/0/0 | 0/0/0/0 |
| single | occlusion | bounded | fast | 8/7/6 | 6 → 5 → 7 | 182/0/3/0 → 202/18/409/0 → 15/0/0/0 | 0/0/0/0 |
| single | occlusion | bounded | quality | 8/7/6 | 6 → 7 → 6 | 182/0/3/0 → 202/18/409/0 → 14/0/0/0 | 25/0/0/0 → 30/1/0/0 → 29/1/0/0 |

All 288 crossings match by frame index, detector track, box and direction across 24 runs (48 paired and 240 single).

#### Open Space unique visitors

| Clip | Queue | ReID | Unique/qualified/unidentified | Fast A/S/R/F | Quality A/S/R/F |
| --- | --- | --- | --- | --- | --- |
| doorway | sync | fast | 21/26/0 → 22/26/0 → 22/26/0 | 466/18/0/0 → 816/24/0/0 → 57/2/0/0 | 0/0/0/0 |
| doorway | sync | quality | 23/26/0 → 23/26/0 → 22/26/0 | 466/18/0/0 → 816/24/0/0 → 57/2/0/0 | 50/1/0/0 |
| doorway | bounded | fast | 22/26/0 → 22/26/1 → 24/26/0 | 294/40/335/0 → 301/48/515/0 → 57/3/0/0 | 0/0/0/0 |
| doorway | bounded | quality | 23/26/0 → 22/26/1 → 23/26/0 | 294/40/335/0 → 301/48/515/0 → 57/3/0/0 | 52/8/0/0 → 52/7/0/0 → 52/7/0/0 |
| occlusion | sync | fast | 15/21/1 → 16/21/1 → 20/21/1 | 286/1/0/0 → 408/2/0/0 → 40/0/0/0 | 0/0/0/0 |
| occlusion | sync | quality | 15/21/1 → 17/21/1 → 20/21/1 | 286/1/0/0 → 408/2/0/0 → 40/0/0/0 | 31/0/0/0 |
| occlusion | bounded | fast | 18/21/1 → 19/21/4 → 20/21/1 | 192/11/131/0 → 198/27/395/0 → 40/0/0/0 | 0/0/0/0 |
| occlusion | bounded | quality | 18/21/1 → 19/21/4 → 20/21/1 | 192/11/131/0 → 198/27/395/0 → 40/0/0/0 | 31/5/0/0 → 32/5/0/0 → 32/5/0/0 |

#### Fast admissions at the 5 fps occlusion schedule

| Path | Queue | ReID | Admitted per camera-second |
| --- | --- | --- | --- |
| START paired | sync | fast | 5.573 → 10.371 → 0.050 |
| START paired | sync | quality | 5.573 → 10.371 → 0.050 |
| START paired | bounded | fast | 4.548 → 5.048 → 0.050 |
| START paired | bounded | quality | 4.548 → 5.048 → 0.050 |
| START single | sync | fast | 5.573 → 10.371 → 0.375 |
| START single | sync | quality | 5.573 → 10.371 → 0.325 |
| START single | bounded | fast | 4.548 → 5.048 → 0.375 |
| START single | bounded | quality | 4.548 → 5.048 → 0.350 |
| Open Space | sync | fast | 7.150 → 10.200 → 1.000 |
| Open Space | sync | quality | 7.150 → 10.200 → 1.000 |
| Open Space | bounded | fast | 4.800 → 4.950 → 1.000 |
| Open Space | bounded | quality | 4.800 → 4.950 → 1.000 |

#### Fast admissions at 1 fps and bounded queue detail

| Clip | Tracker | ReID | Path | Fast admissions per camera-second | Fast A/S/R/F | Quality A/S/R/F | Unique |
| --- | --- | --- | --- | --- | --- | --- | --- |
| doorway | bytetrack | fast | doorway | 1.733 → 4.433 → 0.000 | 104/0/0/0 → 266/1/19/0 → 0/0/0/0 | 0/0/0/0 | 1 |
| doorway | bytetrack | fast | open_space | 1.383 → 4.200 → 0.933 | 83/2/0/0 → 252/7/14/0 → 56/1/0/0 | 0/0/0/0 | 24 → 23 → 24 |
| doorway | botsort | fast | doorway | 1.817 → 4.400 → 0.033 | 109/0/0/0 → 264/2/27/0 → 2/0/0/0 | 0/0/0/0 | 3 |
| doorway | botsort | fast | open_space | 1.433 → 4.233 → 0.933 | 86/5/0/0 → 254/10/17/0 → 56/3/0/0 | 0/0/0/0 | 21 → 19 → 20 |
| doorway | bytetrack | quality | doorway | 1.733 → 4.417 → 0.000 | 104/0/0/0 → 265/3/20/0 → 0/0/0/0 | 25/0/0/0 → 37/1/0/0 → 38/0/0/0 | 1 |
| doorway | bytetrack | quality | open_space | 1.383 → 4.200 → 0.933 | 83/2/0/0 → 252/7/14/0 → 56/1/0/0 | 25/1/0/0 → 40/2/0/0 → 40/2/0/0 | 24 → 23 → 24 |
| doorway | botsort | quality | doorway | 1.817 → 4.400 → 0.017 | 109/0/0/0 → 264/4/27/0 → 1/0/0/0 | 25/0/0/0 → 42/4/0/0 → 38/0/0/0 | 3 |
| doorway | botsort | quality | open_space | 1.433 → 4.233 → 0.933 | 86/5/0/0 → 254/10/17/0 → 56/3/0/0 | 26/1/0/0 → 38/2/0/0 → 38/2/0/0 | 21 → 20 → 21 |
| occlusion | bytetrack | fast | doorway | 1.325 → 3.825 → 0.025 | 53/0/0/0 → 153/4/5/0 → 1/0/0/0 | 0/0/0/0 | 0 |
| occlusion | bytetrack | fast | open_space | 1.025 → 3.475 → 0.925 | 41/1/0/0 → 139/6/3/0 → 37/3/0/0 | 0/0/0/0 | 19 → 18 → 18 |
| occlusion | botsort | fast | doorway | 1.350 → 3.825 → 0.050 | 54/0/0/0 → 153/4/5/0 → 2/0/0/0 | 0/0/0/0 | 1 |
| occlusion | botsort | fast | open_space | 0.975 → 3.475 → 0.950 | 39/1/0/0 → 139/4/1/0 → 38/2/0/0 | 0/0/0/0 | 19 → 18 → 19 |
| occlusion | bytetrack | quality | doorway | 1.325 → 3.825 → 0.025 | 53/0/0/0 → 153/4/5/0 → 1/0/0/0 | 14/0/0/0 → 22/1/0/0 → 22/0/0/0 | 0 |
| occlusion | bytetrack | quality | open_space | 1.025 → 3.475 → 0.925 | 41/1/0/0 → 139/6/3/0 → 37/3/0/0 | 14/1/0/0 → 22/1/0/0 → 22/1/0/0 | 19 → 18 → 18 |
| occlusion | botsort | quality | doorway | 1.350 → 3.825 → 0.025 | 54/0/0/0 → 153/4/5/0 → 1/0/0/0 | 14/0/0/0 → 20/1/0/0 → 20/0/0/0 | 1 |
| occlusion | botsort | quality | open_space | 0.975 → 3.475 → 0.950 | 39/1/0/0 → 139/4/1/0 → 38/2/0/0 | 14/1/0/0 → 20/1/0/0 → 20/1/0/0 | 19 → 18 → 19 |

The 1 fps runs matched crossing times and directions, visit-status totals and presence samples. The rate denominator is sampled frames / 1 fps. The 5 fps denominator is the clip duration for START and 200 analysed frames / 5 fps for Open Space.

| Manager path | Head | A/S/R/F | Samples recorded | Cancelled | Pending duplicate | Queue full | Budget deferred | Stale reason counters |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| doorway | fast | 640/0/0/0 → 1671/26/113/0 → 8/0/0/0 | 628 → 1607 → 8 | 2 → 30 → 0 | 0 → 113 → 0 | 0 | 0 | 0 → not_visible 24, source_changed 2 → 0 |
| doorway | quality | 78/0/0/0 → 121/7/0/0 → 118/0/0/0 | 78 → 112 → 116 | 0 → 1 → 1 | 0 | 0 | 0 | 0 → source_changed 7 → 0 |
| open_space | fast | 498/18/0/0 → 1568/54/70/0 → 374/18/0/0 | 480 → 1488 → 356 | 0 → 26 → 0 | 0 → 70 → 0 | 0 | 0 → 0 → 604 | session 6, source_changed 12 → not_visible 6, session 16, source_changed 32 → session 6, source_changed 12 |
| open_space | quality | 79/4/0/0 → 120/6/0/0 → 120/6/0/0 | 75 → 113 → 113 | 0 → 1 → 1 | 0 | 0 | 0 | source_changed 4 → session 2, source_changed 4 → session 2, source_changed 4 |

#### Physical movement and dwell controls

| Path | Geometry or zone | Runs or visits | Crossings or presence samples |
| --- | --- | --- | --- |
| Cadence, ReID off | paired | 48 | 118 |
| Cadence, ReID off | single | 48 | 631 |
| Open Space doorway | full | 44 | 171 |
| Open Space doorway | center | 24 | 171 |
| Open Space occlusion | full | 27 | 200 |
| Open Space occlusion | center | 11 | 200 |

[Event-by-event anonymous grouping changes](../../ml-service/evaluation/results/batch-f/round-1/event-differences.md) ·
[Final replay tables](../../ml-service/evaluation/results/batch-f/round-1/replay-report.md)

#### G5 live pipeline

The groups used a 20-second warmup and 60-second measurement. Each group
ran post-E, F-r1, F-r1, post-E on the same hardware, Auto profile and zero
viewers. The source export matched tree `00c99e28`. All 24 windows were
valid and each records the host load immediately before running. The
two Open Space workloads passed. Neither doorway workload had a
comparable same-code spread at or below 25%, including its required
repeat. The four-camera doorway repeat's raw means improved on FPS and
rose on CPU. The spread leaves the G5 comparison inconclusive.

| Workload | Cameras | Attempt | Aggregate fps | CPU % | Median RSS MiB | Peak RSS MiB | Max same-code spread | G5 |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| doorway | 1 | 1 | 4.335 → 4.065 (-6.2%) | 237.450 → 226.500 (-4.6%) | 689.550 → 686.950 (-0.4%) | 692.100 → 691.650 (-0.1%) | 172.9% | Unmeasurable |
| doorway | 1 | 2 | 4.930 → 3.610 (-26.8%) | 241.750 → 216.750 (-10.3%) | 688.050 → 688.950 (+0.1%) | 691.750 → 692.400 (+0.1%) | 149.2% | Unmeasurable |
| doorway | 4 | 1 | 3.485 → 3.720 (+6.7%) | 319.800 → 330.300 (+3.3%) | 1127.800 → 1127.300 (-0.0%) | 1147.400 → 1142.600 (-0.4%) | 91.7% | Unmeasurable |
| doorway | 4 | 2 | 1.910 → 3.065 (+60.5%) | 273.850 → 313.700 (+14.6%) | 1116.600 → 1121.100 (+0.4%) | 1132.100 → 1139.550 (+0.7%) | 116.6% | Unmeasurable |
| open-space | 1 | 1 | 5.940 → 6.015 (+1.3%) | 261.350 → 253.700 (-2.9%) | 691.050 → 691.000 (-0.0%) | 696.400 → 694.200 (-0.3%) | 2.2% | Pass |
| open-space | 4 | 1 | 4.665 → 4.465 (-4.3%) | 351.900 → 351.850 (-0.0%) | 1158.050 → 1140.550 (-1.5%) | 1172.700 → 1159.050 (-1.2%) | 6.2% | Pass |

[Individual G5 runs, host loads, per-camera throughput and pair means](../../ml-service/evaluation/results/batch-f/round-1/g5/report.md) ·
[G5 runner log](../../ml-service/evaluation/results/batch-f/round-1/g5/run.log)

### Batch F round 2

E1 covers the live manager with synthetic tracks and both replay queue
modes. E2 compares the same cached detections and local ReID models from
post-E `00c99e28`, F-r0 `d2be177e`, F-r1 `a6d21278` and the round-2
candidate. The replay driver decodes clips locally. The trace records
anonymous physical tracks, sample ranks, decisions and scores. E3 is
unavailable because neither clip has human-verified identity labels.

#### Doorway evidence lifecycle (E1 and E2)

A paired bank starts when the first wire of an entry sequence is crossed.
The approach rule also admits usable views outside that wire within 24% of
frame width. The occlusion trace puts physical track 7 on usable crops
at normalized x ≈ 0.82–0.72 before the first wire, with heavy occlusion
from the first observed between-wire frames through its 10.042 s entry.
A legacy single wire uses a corridor extending 18% of frame width on each
side. Tracks 16 and 21 had usable views on the far side before a reversal and
occlusion. The trial with a 16% entry-side-only band left these entries
unidentified.

The bank is capped at three samples. The camera refills one credit per
capture-second, bursts to three and reserves the last credit for a first
usable view. Valid queued results stay with their physical track, stream
generation and bank frame. Paired sequence expiration, a paired completion
without an entry, a geometry update and a reconnect discard unused evidence.
A single-wire approach can continue through a reversal while the same track
stays in its corridor. A sample ages out after ten seconds in the bank.
Only an entry can transfer samples into its appearance buffer. A late
completion can transfer to the exact pending entry that claimed the bank.
The E1 tests exercise those transitions and check the establishment
observation and gallery tables before an entry consumes any evidence.

#### Open Space selection and controls (E1 and E2)

Open Space keeps three consensus slots. Within five seconds of the first
usable request, a newly completed sample can replace the lowest-ranked
sample. Ranking uses the existing confidence and box-height score after
edge clipping and occlusion eligibility checks. After the window, a usable
sample can fill an empty slot and update the recent-view descriptor. The
admission budget and triggers are the same as in F-r1.

The lost-merge trace contrasts the evidence at each visit on both clips.
Several F-r1 visits had only one fast view. For example, occlusion
`7@4.22 → 22@28.12` scored 0.807 with a 0.185 lead in post-E sync fast.
F-r1's best was 0.692 with a 0.187 lead, using one retained fast sample
on each track. The sync-fast `12@11.25 → 28@35.35` link went from 0.829
with a 0.084 lead to a 0.631 best attempt with a 0.054 lead and a different
winner. Track 28 had one fast sample in F-r1. In the `19 → 26` comparison,
F-r1 found a different winner (track 4 at 0.838, lead 0.097). The missing
links include direct gallery matches, provisional reconciliation, and
spatial re-acquisition. These comparisons identify scarce or different
evidence. Selecting among more than three usable early crops cannot explain
most of the losses.

An early probe tried extra replacement requests and a penalty on the weight
of clipped crops. Its bounded fast doorway run returned 28 unique units.
Unmodified F-r1 also returned 28 with the same replay-only inference reuse,
so the probe did not establish a weighting or scheduling effect. The final
implementation uses the existing crop weights and chooses among crops
admitted by the existing schedule.

#### Matched doorway replays (E2)

All 192 physical crossings in the 16 enabled runs kept their time,
direction and physical track. Input fingerprints and sampled frame indexes
matched. C/F/Z gives consensus, one- or two-fast-view fallback and zero
usable samples at settlement. Consensus requires three fast or two quality
views. Immediate decisions are excluded from the pending denominator.

| Lines | Clip | Queue | Mode | Post-E C/F/Z | F-r0 C/F/Z | F-r1 C/F/Z | F-r2 C/F/Z |
| --- | --- | --- | --- | --- | --- | --- | --- |
| Paired | Doorway | Sync | Fast | 0/0/0 | 0/0/0 | 1/2/0 | 0/3/0 |
| Paired | Doorway | Sync | Quality | 0/0/0 | 0/0/0 | 0/0/0 | 0/0/0 |
| Paired | Doorway | Bounded | Fast | 0/0/0 | 0/0/0 | 1/2/0 | 0/3/0 |
| Paired | Doorway | Bounded | Quality | 0/0/0 | 0/0/0 | 0/0/0 | 0/0/0 |
| Paired | Occlusion | Sync | Fast | 0/1/0 | 0/0/0 | 0/0/2 | 0/1/0 |
| Paired | Occlusion | Sync | Quality | 0/1/0 | 0/0/0 | 0/0/1 | 0/1/0 |
| Paired | Occlusion | Bounded | Fast | 0/1/0 | 0/1/0 | 0/0/2 | 0/1/0 |
| Paired | Occlusion | Bounded | Quality | 0/1/0 | 0/1/0 | 0/0/1 | 0/1/0 |
| Single | Doorway | Sync | Fast | 2/5/0 | 5/2/0 | 4/3/4 | 0/10/0 |
| Single | Doorway | Sync | Quality | 2/5/0 | 5/1/0 | 4/2/2 | 0/8/0 |
| Single | Doorway | Bounded | Fast | 0/7/0 | 0/5/1 | 4/3/4 | 0/10/0 |
| Single | Doorway | Bounded | Quality | 0/7/0 | 0/4/1 | 3/3/2 | 0/7/0 |
| Single | Occlusion | Sync | Fast | 3/0/0 | 2/0/0 | 2/5/0 | 1/3/0 |
| Single | Occlusion | Sync | Quality | 3/0/0 | 2/0/0 | 4/1/0 | 2/2/0 |
| Single | Occlusion | Bounded | Fast | 2/2/0 | 0/4/0 | 2/5/0 | 1/3/0 |
| Single | Occlusion | Bounded | Quality | 2/2/0 | 1/3/0 | 4/1/0 | 2/2/0 |

Round 2 matched post-E's zero unidentified entries. Round 1 had 24
unidentified entries across these same replay cells. Its 18 zero-sample
pending events fell to zero. In the single-wire dense doorway trace,
track 16 carried its 18.979 s fast sample into the 27.063 s entry and
track 21 carried samples from 23.548 and 28.820 s into the 30.929 s entry.
On paired occlusion, the bank supplied evidence for tracks 7 and 6 in
both modes and queues.

The consensus acceptance criterion **failed**. Single-wire pending
consensus fell from 10/20 to 3/26 in sync and from 4/22 to 3/25 in
bounded. Across all entries, including immediate decisions, consensus was
68/100 in post-E and 45/100 in round 2. Paired doorway Fast accounts for
six round-2 fallback decisions that already had consensus at the
post-E crossing. Those entries had enough usable evidence to obtain an
identity with the existing fallback.

The F-r0 six-entry unit stayed split in the sync Fast single-wire replay.
The 10.544 s and 17.573 s entries stayed on physical track 4's unit. The
entries from tracks 6, 8, 29 and 31 each remained separate. Both queues
recorded 10 unique units and zero unidentified entries in this cell.

[Full pending and all-entry breakdown](../../ml-service/evaluation/results/batch-f/round-2/resumed/doorway-consensus.md)

#### Open Space grouping (E2)

| Clip | Mode | Post-E sync / bounded | F-r1 sync / bounded | F-r2 sync / bounded | Final queue gap |
| --- | --- | --- | --- | --- | --- |
| Doorway | Fast | 21 / 22 | 22 / 24 | 22 / 24 | 2 |
| Doorway | Quality | 23 / 23 | 22 / 23 | 22 / 23 | 1 |
| Occlusion | Fast | 15 / 18 | 20 / 20 | 20 / 20 | 0 |
| Occlusion | Quality | 15 / 18 | 20 / 20 | 20 / 20 | 0 |

The fixed-count selection reproduced F-r1's grouping in all eight
matched runs. No new chain of three or more physical tracks appeared.
The doorway Fast queue agreement criterion **failed** by one unit.
The score, margin and sample ledger lists every post-E group split
by F-r1 and every pair added by F-r1. It includes direct, reconciliation,
quality and spatial comparisons where the corresponding matcher ran.

Inference reuse in a scratch replay produced a divergent bounded Fast
doorway count on both F-r1 and F-r2. Fresh-inference repeats gave 24
and identical groupings on each. Fresh reruns also resolved the one
single-wire bounded occlusion reference divergence against the earlier
round-0 record. The tables use these fresh results for the affected cells.

[Per-visit post-E and F-r1 match trace](../../ml-service/evaluation/results/batch-f/round-2/resumed/open-space-lost.md) ·
[Open Space grouping and admission controls](../../ml-service/evaluation/results/batch-f/round-2/resumed/open-space-control.md)

#### 1 fps workload and G5

| Bounded path | Camera-seconds | Post-E | F-r0 | F-r1 | F-r2 | Post-E → F-r2 per camera-second |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Doorway | 400 | 640 | 1,671 | 8 | 246 | 1.600 → 0.615 |
| Open Space | 400 | 498 | 1,568 | 374 | 374 | 1.245 → 0.935 |
| Combined | 800 | 1,138 | 3,239 | 382 | 620 | 1.423 → 0.775 |

The four-camera cadence proxy ran both trackers and both modes with
the bounded queues. Each camera-equivalent cell stayed below post-E
fast admissions. Doorway crossing times and directions, Open Space
presence samples and visit-status totals matched. The replay measures
admissions at 1 fps. The separate live doorway G5 stays deferred to
Phase 5. Open Space reused the round-1 admission schedule and the
matching replays admitted the same fast work, so the conditional G5
rerun did not apply.

[Per-cell 1 fps admission comparisons](../../ml-service/evaluation/results/batch-f/round-2/resumed/slow-admissions.md)

#### Final ML service gates

| Command | Result |
| --- | --- |
| `uv run ruff check .` | All checks passed |
| `uv run ruff format --check .` | 192 files already formatted |
| `uv run mypy .` | Success, no issues found in 192 source files |
| `uv run pyright` | 0 errors, 0 warnings, 0 informations |
| `uv run pytest -q` | 759 passed, 6 xfailed, 37 subtests passed |

CL-ACC-003 and CL-ACC-004 pass. The six carried expected failures
include the F-08 same-source swaps, the single-wire jitter case and F-28.
The round touches the Python service and cycle docs, so desktop and
Playwright checks did not apply.

[Final service gate logs](../../ml-service/evaluation/results/batch-f/round-2/resumed/gates/)
## Batch G-a

The comparison base is accepted post-F tree `cabd0b25fb034c26c892b29789a1e858d7b38c78`.
The isolated source export and numeric outputs are in
[evaluation/results/batch-g-a](../../ml-service/evaluation/results/batch-g-a/).
After the measurements, the export was moved to `trees/.post-f/` so the service's
root-level type checks only discover the working source tree.
[Batch file list](../../ml-service/evaluation/results/batch-g-a/changed-files.txt)

### Deterministic recovery and clock tests (E1)

The new fixture uses independent wall and monotonic time, synthetic tracks and vectors,
and SQLite failure injection. It covers the first crossing write, identity write and
commit failures, second-camera matching after rollback, an interrupted entry on camera
and service restart, an already-settled entry, a 15-minute wall reversal, a checkpoint
gap, and forward, reversed and tied commits on both sides of Manila midnight. The
existing Open Space rollback test also checks that its in-memory signatures match the
last commit. The test cases ran against the post-F export with its prior pending-entry
API. Eleven failed on post-F and three passed. The camera-start recovery and two tie
cases establish the existing behavior.

| ML service gate | Result |
| --- | --- |
| `uv run ruff check .` | All checks passed |
| `uv run ruff format --check .` | 194 files already formatted |
| `uv run mypy .` | No issues in 194 source files |
| `uv run pyright` | 0 errors, 0 warnings, 0 informations |
| `uv run pytest -q` | 773 passed, 6 xfailed, 37 subtests passed in 34.95 s |

[Gate logs](../../ml-service/evaluation/results/batch-g-a/gates/) ·
[Post-F reproduction](../../ml-service/evaluation/results/batch-g-a/e1/post-f.log)

### Matched live benchmarks (G5)

Run on the same host and session with the same local doorway clip, Auto profile,
zero viewers, 20 s warmup and 60 s measurement. Each group ran post-F, G-a, G-a,
post-F. A four-camera doorway repeat used the reverse order. All 20 measured
windows were valid. Preparatory runs are under `benchmark/calibration/`.
Same-version spread is the two-run range divided by the mean. The two spread
columns show post-F and G-a respectively.

| Workload | Cameras | Aggregate fps, post-F → G-a | Change | Post-F spread | G-a spread | Throughput result |
| --- | ---: | ---: | ---: | ---: | ---: | --- |
| Doorway | 1 | 4.76 → 4.35 | −8.6% | 27.9% | 26.4% | Unmeasurable |
| Doorway | 4 | 3.28 → 2.85 | −13.0% | 3.4% | 7.0% | Exceeded G5 in this group |
| Doorway repeat | 4 | 2.03 → 2.48 | +22.5% | 64.7% | 48.4% | Unmeasurable |
| Open Space | 1 | 4.88 → 5.27 | +8.1% | 13.3% | 0.0% | Unmeasurable |
| Open Space | 4 | 2.82 → 3.17 | +12.2% | 28.4% | 5.4% | Unmeasurable |

| Workload | Cameras | Process CPU %, post-F → G-a (spread F/G) | Median RSS MiB, post-F → G-a (spread F/G) | Peak RSS MiB, post-F → G-a (spread F/G) |
| --- | ---: | ---: | ---: | ---: |
| Doorway | 1 | 251.70 → 239.85 (14.0% / 16.3%) | 690.65 → 691.00 (0.2% / 0.4%) | 694.35 → 695.15 (0.2% / 0.3%) |
| Doorway | 4 | 343.00 → 335.70 (0.1% / 9.0%) | 1142.55 → 1139.90 (0.3% / 0.1%) | 1159.15 → 1157.85 (0.6% / 0.1%) |
| Doorway repeat | 4 | 312.70 → 332.25 (14.6% / 12.2%) | 1123.05 → 1133.95 (0.7% / 0.2%) | 1144.70 → 1152.45 (0.4% / 0.5%) |
| Open Space | 1 | 258.75 → 263.75 (2.5% / 1.6%) | 692.40 → 691.40 (0.5% / 0.5%) | 696.80 → 696.80 (0.3% / 0.0%) |
| Open Space | 4 | 326.40 → 352.65 (20.0% / 3.0%) | 1139.50 → 1146.70 (0.7% / 0.8%) | 1154.65 → 1160.80 (1.2% / 1.1%) |

CPU is a percentage of one logical core. The largest observed CPU increase was
8.0% and the largest RSS increase was 1.0%. The initial four-camera doorway
loss appeared on every camera (12.2–14.1%). Mean per-camera median detector lock
wait and native inference time were 728 → 805 ms and 257 → 289 ms. In the
reverse repeat, both timing measures changed in the opposite direction, to
1401 → 990 ms and 486 → 346 ms. That repeat's post-F throughput alone ranged
from 1.37 to 2.68 fps. **G5 is unmeasurable overall on this session.** The initial
four-camera doorway threshold crossing remains open for quiet-host validation.

[All initial windows and per-camera spreads](../../ml-service/evaluation/results/batch-g-a/benchmark/matrix.md) ·
[Reverse repeat](../../ml-service/evaluation/results/batch-g-a/benchmark/repeat/matrix.md)

### Desktop paired-line replays (E2)

Both trees ran the raw detection cadence matrix on the doorway and controlled
occlusion clips with ByteTrack and BoT-SORT, two phases per schedule, regular
rates of 5, 3, 1 and 0.5 fps, seeded irregular intervals and the four-camera
interval schedule. All 48 pairs matched their input fingerprints, sampled
frames, crossing rows, final balance and unique counts. Across those runs
each tree recorded 76 entries, 42 exits and 75 unique estimates. The Open
Space controls matched on 1,460 visits and 4,574 presence samples.

The cached live-manager path also matched in all 12 pairs using the same
post-association caches and desktop paired lines. Each clip ran BoT-SORT
with ReID off, Fast and Quality, in both the synchronous and live bounded
queues. Each doorway run recorded 3 entries, 1 exit, final balance 2 and
3 unique estimates. Each occlusion run recorded 2 entries, 2 exits, final
balance 0 and 2 unique estimates. Across those runs each tree recorded
30 entries, 18 exits and 30 unique estimates. Sampled frames and crossing
rows matched in every pair. The replays measure counting behavior and leave
accuracy unmeasured.

[Replay comparison](../../ml-service/evaluation/results/batch-g-a/replay-comparison.txt) ·
[Replay results](../../ml-service/evaluation/results/batch-g-a/replay/)


## Batch I

The comparison uses accepted post-H tree `bc3d60073043fbc69bb6e2829f605a1935831a9b`.
The baseline was exported with `git archive` to
`ml-service/evaluation/results/batch-i/trees/.post-h/`. The hidden directory
keeps the exported service out of the working tree's Python checks.
[Batch I evidence](../../ml-service/evaluation/results/batch-i/)

### Accelerated 12-hour soak (E1)

Both versions run the same `Simulation` and `LiveReplay` drivers with fake
monotonic and wall clocks, the real bounded ReID queue core and in-memory SQLite.
There are 1,080 40-second episodes through a doorway and an Open Space camera.
Each episode moves a track through the doorway lines, supplies a spatially
separate fragment with the same synthetic appearance, and holds an area visit
long enough to qualify. The simulator then advances without frames. The doorway
uses delayed fast and quality work, and the area polls a fast worker with 1.75 s
latency. Four three-hour checkpoints rebuild reporting, export a format-2 backup
and restore it in a separate ledger before reconnecting both streams. The
driver exercises session completion, queue shutdown and manager close.
[Soak harness](../../ml-service/evaluation/results/batch-i/.soak.py)

### Capture, counting and inference locks (E1 and live benchmark)

The fake doorway test delays a real WAL SQLite crossing write for 250 ms, then
releases it after independently requesting raw publication and model status.
Four concurrent detector contenders exercise the real shared inference-lock
boundary with prescribed 2–22 ms inference durations and periodic bursts.
The live probe instruments outermost lock acquisitions and releases around the
standard benchmark, including condition waits as separate released intervals.
The detector lock sample covers every acquisition during the window. The
counting-lock sample includes idle area checkpoints. The probe also times
crossing writes and the area checkpoint when those paths are exercised.
| WAL stall probe (ms) | Post-H | Batch I |
| --- | ---: | ---: |
| Raw publication | 299.99 | 0.05 |
| Model status | 298.00 | 16.87 |
| Capture/status lock hold p95 / max | 94.22 / 298.53 | 0.20 / 1.10 |
| Counting lock hold p95 / max | 259.80 / 305.48 | 322.22 / 377.32 |
| Detector lock hold p95 / max over the burst test | 22.19 / 58.63 | 22.11 / 47.10 |
| Detector lock wait p95 / max over the burst test | 37.71 / 81.62 | 37.39 / 70.69 |
| Per-camera analysed max gap, cameras 1–4 | 101, 90, 87, 88 | 82, 72, 75, 73 |

The injected stall justifies moving crossing and delayed-entry persistence
out of the capture/status lock. Counting still includes the write. The burst
test drove the same unmodified detector lock in both versions and the sequence
of contenders still depends on the host scheduler. All cameras made comparable
progress. The initial four-camera post-H real probe also showed cohort-wide
gaps, with 0.300–0.317 fps per doorway camera and 0.317–0.333 fps per Open Space
camera. Maximum per-camera gaps were 4.32, 5.24, 4.83 and 4.93 s for doorway and
4.96, 4.62, 5.17 and 3.98 s for Open Space. The live windows and burst probe
do not show one camera repeatedly missing its turn, so Batch I retains the
current admission policy.

[Lock and checkpoint probe](../../ml-service/evaluation/results/batch-i/.lock_probe.py) ·
[Post-H WAL numbers](../../ml-service/evaluation/results/batch-i/locks-fake-post-h-wal.json) ·
[Batch I WAL numbers](../../ml-service/evaluation/results/batch-i/locks-fake-candidate-wal.json) ·
[Initial four-camera post-H probe](../../ml-service/evaluation/results/batch-i/benchmarks/calibration-post-h.json)

### Matched live pipeline (G5)

The real-input comparison uses the 60 s local doorway clip for both workloads,
Auto profile, zero viewers, 20 s warmup and a 60 s measurement window. Each
workload and camera count uses post-H, Batch I, Batch I, post-H ordering in the
same host session. Per-camera completion intervals exclude warmup. CPU is
process CPU as a percentage of one logical core. Same-version spread is the
two-run range divided by the mean. Pair means use valid windows, and runs with
startup, stream-generation or capture-thread changes are recorded separately.
The benchmark runs local model inference. The output contains numeric metrics.
[Runner](../../ml-service/evaluation/results/batch-i/.bench-run.sh) ·
[Raw matched windows](../../ml-service/evaluation/results/batch-i/benchmarks/)

### Batch I, Claude's runs

Codex stopped on its usage limit, so Claude ran everything below on the final source (`I-interrupted`
`268b0cc2`, unchanged since). The comparison is against the post-H export
(`batch-i/trees/.post-h`, verified byte-equal to `bc3d6007` for the changed files). Outputs are in
`ml-service/evaluation/results/batch-i/claude/`. All scripts emit numbers only.

**Soak (E1).** Codex's `.soak.py` runs a synthetic 12 h with fake clocks and the live bounded queue. It has
1,080 episodes, a doorway and an Open Space camera, a backup export and restore every 3 h, and reconnects.

| Measure | Post-H | Batch I |
| --- | ---: | ---: |
| Resolver aliases, max / at close | 270 / 270 | 0 / 0 |
| Alias chain depth, max | 1 | 0 |
| Cached per-track bindings, active max / idle max / at close | 3,239 / 3,240 / 3,240 | 2 / 0 / 0 |
| Gallery / prototypes at close | 24 / 24 | 24 / 24 |
| RSS MiB, first / at close | 309.2 / 321.5 | 308.8 / 320.7 |
| Match p95 ms, first / last active sample | 0.94 / 0.38 | 0.37 / 0.34 |
| Threads, max / after close | 3 / 2 | 3 / 2 |
| Backup restore figures equal to source (4 checkpoints) | 4 / 4 | 4 / 4 |

Both versions end with 1,080 open doorway intervals. The synthetic episodes record entries only, so this is a
property of the fixture, not a leak. RSS growth is the same in both, which shows binding retirement does not
shrink the gallery.

**Deterministic lock probe (E1).** Codex's `.lock_probe.py fake` holds a real WAL SQLite crossing write open
for about 250 ms. It also includes a 4-contender burst on the unchanged detector lock. Each version ran twice
(run 1 / run 2).

| Measure | Post-H | Batch I |
| --- | ---: | ---: |
| Raw publication during the write, ms | 272.5 / 257.6 | 0.05 / 0.32 |
| Model status during the write, ms | 278.9 / 265.2 | 6.3 / 9.3 |
| Capture/status lock hold p95 / max, ms (run 1) | 91.5 / 295.3 | 0.17 / 1.11 |
| Counting lock hold max, ms (run 1) | 304.1 | 270.8 |
| Burst per-camera analysed gap max, ms (run 1) | 41.7–49.1 | 70.0–80.7 |
| Burst per-camera analysed gap max, ms (run 2) | 40.7–48.1 | 40.8–48.3 |
| Detector lock wait p95, ms (run 1 / run 2) | 32.5 / 32.1 | 35.5 / 32.4 |

- **Gap tail.** The run-1 tail did not repeat in run 2, where the two versions match. The detector lock and
  its scheduling are unchanged, so this is host scheduling noise. No camera repeatedly missed its turn, so no
  fairness change is justified.
- **Stall.** The injected stall shows that the write no longer blocks capture publication or status.

**Paired-line replays (E2).**

- **Cadence matrix.** `replay_cadence` ran on both clips with ByteTrack and BoT-SORT at 1, 3 and 5 fps,
  phases 0 and 0.5, Fast ReID, in sync and live queues: 48 runs per tree.
- **Result.** After timing fields were removed, the outputs were identical. Each tree has 106 entries and
  60 exits.
- **Cached live-manager path.** `replay_tracking` on the dense doorway at 3 fps, paired lines, Fast, sync
  and live gave identical crossing rows and identity updates per frame (171 frames each). Unique visitors
  were 3 in all four runs.
- **Remaining differences.** The only other differences are `analytics_fps`, which is timing, and
  `identity_active_tracks` after stop (10 → 0). The second one is intended: stop now forgets resolver tracks.

**Matched live pipeline (G5).**

- **Setup.** `.lock_probe.py real` wraps `benchmark_live_pipeline` with the real local doorway clip on both
  workloads. ReID work is therefore admitted, unlike Batch H's synthetic stream. Auto profile, zero viewers,
  20 s warmup, 60 s window, on a 4-CPU host. The order was post-H, Batch I, Batch I, post-H, followed by a
  reversed repeat (I, H, H, I) for both 4-camera workloads.
- **Fps** is aggregate analysed fps. **CPU** is process CPU as a percentage of one core. The **max gap** is
  the largest per-camera analysed interval in the window.

| Workload | Cameras | Valid windows (H / I) | Fps, post-H → Batch I | CPU % | Median RSS MiB | Max gap ms, post-H → Batch I | Result |
| --- | ---: | --- | --- | --- | --- | --- | --- |
| Doorway | 1 | 2 / 2 | 1.98 → 2.30 (+16%; H spread 15%) | 211.5 → 221.0 (+4.5%) | 692 → 691 | 1,052–2,385 → 1,335–1,438 | No loss |
| Doorway | 4 | 3 / 2 in reversed repeat | 3.595 → 3.60 (+0.1%) | 366.0 → 369.5 (+1.0%) | 1,134.5 → 1,140 (+0.5%) | 2,573–2,962 → 2,150–2,384 | **Pass** |
| Open Space | 1 | 2 / 2 | 3.92 → 3.68 (−6%); bimodal runs, 2.3–2.4 and 5.0–5.4 fps in both | 252.5 → 249.5 | 693 → 696.5 | 384–924 → 672–1,241 | Unmeasurable (spread about 75%); within-mode change −3% and −8% |
| Open Space | 4 | 4 / 4 | 3.54 → 3.46 (−2.3%) | 366.8 → 367.8 (+0.3%) | 1,152 → 1,158 (+0.5%) | 2,296–2,994 → 2,333–2,682 | **Pass** |

- **Excluded group.** The first 4-camera doorway group ran during a host load burst (load average about 17
  on 4 CPUs). Three of its four windows were invalid ("not every camera was running when the window
  opened") and are excluded. Its valid post-H window (1.55 fps) is far below the reversed repeat's 3.52–3.67.
- **Reversed repeat.** It ran at a load of 6–7, and all four of its windows are valid.
- **Fairness.** Per-camera analysed intervals and max gaps show no camera starved in either version.
- **Summary.** No measured fps, CPU or memory loss exceeds 10%.

**Targeted Playwright.** The browser specs `camera-preview`, `enterprise-camera-runtime`, `open-space` and
`unified-reporting` cover the contract 7 fixtures and the health fields: 23 passed (3.5 min). The Electron
fake sidecar change is exercised by the Phase 5 `test:electron` run.
