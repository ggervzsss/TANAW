# Batch A1 Review (Claude)

Batch diff: tree `pre-A1` `41f5395e` → `post-A1` `ff091004` (temporary-index snapshots, see
`00-workflow-state.md`). 21 files, +2,651 / −355.

## Verdict

**Accepted.** No production behaviour change was found. The evidence tooling the plan requires
is in place, and the frozen baselines exist.

## What I checked

1. **Production files.** Three changed, each reviewed line by line.
   - `app/detection/yolo_detector.py`: the box-to-`TrackResult` conversion moved into
     `person_track_results()`. It's byte-for-byte the same logic.
   - `app/reid/async_worker.py`: split into a `ReIdQueueCore` (admission, cancellation,
     execution, completion) and the threaded `AsyncReIdWorker`. Admission order, pending-key
     dedup, full-queue rejection, session cancellation and the close and drain loop are
     unchanged. Outcome counters were added (accepted, full-queue drop, duplicate, invalid,
     failed and empty inference, stale session, cancelled). The clock is injectable, with
     `monotonic` as the default.
   - `app/camera/camera_manager.py`:
     - the `TripwireCounter` construction moved into `_configured_counter()`, unchanged;
     - the two ReID poll loops in `_apply_reid_results` were merged into one loop over
       (fast, quality), in the same order with the same arguments and calls. The quality-only
       `record_quality_embedding_for_track` is kept;
     - the Open Space poll tags discard reasons;
     - `_reid_outcomes` stays `None` in production, so no live accounting work is added;
     - `QUALITY_REID_QUEUE_SIZE = 4` is a named constant, unchanged in value.
2. **Contract.** No local API shape change. The contract stays at v3, and the new counters go to
   benchmark and replay output only. That matches the plan's preference.
3. **Privacy.**
   - New numeric artifacts are under the ignored `evaluation/cache/` and `evaluation/results/`.
     `git check-ignore` confirms both, and no evaluation data shows as untracked.
   - The raw-cache builder outputs boxes and scores only.
   - No embeddings are persisted.
   - I didn't open any footage or image, and the delegate reported none opened.
4. **Gates (re-run by Claude after the batch):**
   - ruff: pass;
   - format: 177 files;
   - mypy: no issues in 177 files;
   - pyright: 0 errors;
   - pytest: **609 passed, 27 xfailed**, 37 subtests (START: 571 passed).
5. **Replays (re-run by Claude):**
   - The Open Space visits (44/24, 27/11) and the unique-visitor replays (21/22/17/18) equal
     START.
   - `replay_tracking` now **defaults to the live counting path**, giving doorway 14/12/4 and
     occlusion 6/7/4. `--legacy-remapping` reproduces START's 13/12/3; I checked the
     doorway-off case myself.
   - The doorway change from 13/12/3 to 14/12/4 is explained. The live path counts on the
     separate capture-time counting resolver and the business-day balance, while the legacy
     replay used the appearance resolver's remapped ids (CL-ACC-011). This is a measurement
     change, not a behaviour change. The live-path numbers are the reference from now on.
6. **Benchmark:** see below. It's needed because the ReID worker refactor runs on the live path.

## Evidence produced (E2, no labels)

**Cadence replay** on the new pre-association caches, with the real tracker and the live counting
path:

- Dense-doorway entries fall from 12–14 at 5 fps, to 9–13 at 3 fps, 5–7 at 1 fps, and 2–5 at
  0.5 fps.
- Open Space visits fall from about 50 to 12–14, with final presence 0, at 0.5 fps.
- The tracked share falls from 94–95% to 81–85% at 1 fps, and 65–79% at 0.5 fps.

This quantifies F-01 and F-04 on real box sequences. The phase spread (for example 9 vs 13
entries at 3 fps) shows how sensitive counts are to *which* frames get analysed.

**Bounded queue:** Open Space unique visitors on the doorway clip are 21 synchronous vs 24
bounded, so backpressure changes identity outcomes (F-14 and CX-ML-011).

## Observations for later batches (not defects in A1)

- **A1-OBS-1:** the cadence replay is the acceptance harness for C and D. C must raise the
  tracked share and the doorway counts at 1 and 0.5 fps without raising the proxy merges.
  Comparisons must use the same phases and seeds.
- **A1-OBS-2:** the START benchmark has no per-camera interval distribution. The post-A1 benchmark
  adds analysed-interval p50/p95/max. Re-take it as the reference for D's estimator.
- **A1-OBS-3:** the 27 xfails are the open defect list. Each later batch must flip its own and
  add no new unexplained xfail.

## Benchmark (post-A1, idle CPU): G5 passes

| Cameras | START fps | post-A1 fps | CPU START → post-A1 | RSS START → post-A1 |
| --- | --- | --- | --- | --- |
| 1 | 4.95 | 4.45, then repeats 5.14 and 5.03 | 270% → 265–283% | 691 → 692–694 MB |
| 4 | 0.92–0.94 | 0.90–0.91 | 361% → 359% | 1,233 → 1,217 MB |

The first 1-camera run (4.45, −10%) came straight after the gate and replay runs. The two repeats
are above START, so it's run-to-run or thermal variance (the previous cycle measured about ±25%).
The 4-camera difference of 2–3% is inside the noise. **G5 passes.**

**New live evidence from the A1 counters (E2, live pipeline, 4 cameras):**

- Analysed interval per camera: p50 1.006 s, p95 1.745 s, max 1.913 s.
- Fast ReID: 81 accepted, **21 discarded as stale by request age (26%)**, 62 samples recorded.
- Quality ReID: 16 accepted, 0 stale.
- 1 camera (~5 fps): 0 stale out of 345.

This confirms F-13 on the live pipeline. The reference for D's interval estimator is the 4-camera
p50/p95 above.
