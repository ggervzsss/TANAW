# Claude Architecture Review: Desktop ML Accuracy

Agent: Claude Opus 5.5 (orchestrator). Starting point `START` = `1962487c`. Written before reading
the Codex blind audit (`03-`).

## Method

- Read the detection, tracking, counting, Open Space, identity, ReID and sex-estimation paths
  under `desktop-tanaw/ml-service/app/`, plus the Ultralytics 8.4.60 tracker sources that TANAW
  runs (`.venv/.../ultralytics/trackers/byte_tracker.py`, `track.py`).
- **Numeric analysis only** of the three detection caches (`evaluation/cache/*.jsonl`). No frames,
  crops, label sheets or video were opened. Two scratch scripts (kept outside the repo):
  - `iou_gap.py`: for the same cached track id, the IoU and centroid movement between frames
    `k` apart, emulating 1, 0.5 and 0.4 analysed fps.
  - `tracker_cadence.py`: feeds the cached boxes into the real Ultralytics `BYTETracker` and
    `BOTSORT` with TANAW's YAML configs at the cache rate, ~1 fps and ~0.5 fps, and counts how
    many confident boxes (conf ≥ 0.35, the counting threshold) come back as tracks.
- One synthetic script drove the real `AreaVisitTracker` with a person standing still in the zone
  at different analysed intervals.
- Ground truth is empty (all `source_people` are `null`). **No accuracy claim below is E3.**

Caveat on the cache analysis: cached boxes are the *output* of a 3–5 fps tracker, not raw
detections. The analysis therefore under-states the problem, because people the original
tracker already lost are missing from the input. It's still E2 for "the tracker behaves this way
on real box sequences at lower cadence".

## Summary

The pipeline is carefully engineered for correctness under concurrency, but **several of its
time constants assume the video-rate cadence the replays use (3–5 fps), not the ~0.4–1 analysed
fps that the live system reaches with 2–4 cameras on CPU**. That mismatch is the main accuracy
risk and it has four separate symptoms:

| Id | Symptom at ~1 fps or below | Evidence |
| --- | --- | --- |
| CL-ACC-001 | ByteTrack/BoT-SORT never confirm many walking people, so they're never counted | E2 (cache) |
| CL-ACC-002 | Open Space visits are ended every frame once frames are > 2 s apart; presence 0 | E1-ready (synthetic) |
| CL-ACC-003 | Appearance sampling and consensus are paced in frames, so entries settle without ReID | E0 |
| CL-ACC-004 | Fast ReID results are discarded as stale when frames are ≥ 2.5 s apart | E0 |

The replays used as the regression reference run at 2.85 and 4.98 fps, so they can't see any of
this (CL-ACC-010).

## Findings

### CL-ACC-001 · Tracker association and activation fail at the live analysed rate

Claude · tracking · **High** · accuracy risk (likely defect)
Evidence E2 (real tracker on cached real boxes) · confidence high on mechanism, medium on size

**Root cause**

- Ultralytics 8.4.60 is not told the frame rate at all: `BYTETracker.__init__` sets
  `max_frames_lost = args.track_buffer` (`byte_tracker.py:278`). TANAW's `track_buffer` is 45
  (ByteTrack) and 60 (BoT-SORT) *frames* (`app/detection/tracker_configs/*.yaml`). At 1 fps that
  is 45–60 s of lost-track memory; at 0.4 fps, 112–150 s.
- Association is IoU only (`get_dists`, `byte_tracker.py:408`), with `fuse_score: true`, so the
  similarity is `IoU × score`; first-stage match needs `1 − IoU·score ≤ 0.78`.
- A new track starts **unconfirmed** and is only activated if the next frame matches it with
  IoU distance ≤ 0.7, which is hard-coded (`byte_tracker.py:~362`). Unconfirmed tracks are not
  returned (`x.is_activated` filter, `byte_tracker.py:391`). If a walking person's box does not
  overlap enough between two analysed frames, the track is removed and re-created every frame
  and **never emitted**. TANAW never sees that person.
- `yolo_detector.py:286-301` passes no cadence to the tracker, and the YAMLs have no cadence
  scaling.

**Reproduction (numeric, local)** `tracker_cadence.py` on the three caches. Share of confident
boxes (≥ 0.35) that come back as tracks:

| Cache | Tracker | Cache rate | ~1 fps | ~0.5 fps |
| --- | --- | --- | --- | --- |
| Controlled occlusion | ByteTrack | 97% | 87% | 72% |
| Dense doorway | ByteTrack | 94% | 85% | 78% |
| Walking crowd (gettyimages) | ByteTrack | 84% | **47%** | **38%** |
| Controlled occlusion | BoT-SORT | 97% | 88% | 72% |
| Dense doorway | BoT-SORT | 96% | 86% | 81% |
| Walking crowd (gettyimages) | BoT-SORT | 84% | **48%** | **39%** |

`iou_gap.py` gives the same picture. On the walking clip at ~1 fps, 32% of same-id box pairs have
IoU < 0.22 and the median centroid move is 0.19 box heights (p90 0.77).

**User-visible impact** Entry/Exit under-counts entries and exits (people who are never confirmed
can't cross). Open Space under-counts presence. Fragmented tracks inflate unique visitors when
ReID fails to re-link. It's worst for people walking briskly, at doorways and on 3–4 camera
installs. Its size in real counts is unmeasured (needs E3).

**Proposed fix** A cadence-aware tracker configuration owned by TANAW, without a new dependency:

- Scale `track_buffer` from seconds to frames using the **measured** analysed rate. The tracker
  objects take it at construction, so set `tracker.max_frames_lost` at runtime.
- Make the association tolerant of larger displacement at low cadence. Subclass `BYTETracker`
  (and `BOTSORT`) and override `get_dists` to blend IoU with a centre-distance term normalised
  by box height, gated by the elapsed time. Also relax the hard-coded unconfirmed-activation
  gate, or activate a high-score new track immediately (as frame 1 does) when the interval is
  long.
- Choose the parameters with the cadence replay from Batch A, not by guesswork. Accept only if
  the replays show more confirmed tracks *without* more cross-reference id merges.

Performance impact: negligible (association is a small matrix). Gates: none, unless the
parameters are exposed (they must not be).

### CL-ACC-002 · Open Space ends every visit when analysed frames are more than 2 s apart

Claude · Open Space · **High** · confirmed defect (synthetic reproduction)
Evidence E1-ready (deterministic script; pytest still to be written) · confidence high

**Root cause** `AreaVisitTracker.update` calls `tick(at)` *before* it applies the new
observations (`app/analytics/open_space.py:112`). `tick` ends any visit whose
`at − last_seen > gap_grace_seconds` (`open_space.py:101`; default 2.0 s, max 5 s,
`app/config/open_space_config.py:22`). When the analysed interval is longer than the grace, the
visit is ended before the frame that still shows the person is applied. Unconfirmed visits are
dropped silently (`_finish`, `open_space.py:85`). The person then starts a new unconfirmed visit
that never reaches `observations ≥ 2`.

**Reproduction** A person stands still at (0.5, 0.5) for 20 frames:

| Analysed interval | Presence per frame | Visits recorded |
| --- | --- | --- |
| 1.0 s | 0, 1, 1, 1, ... | 1 |
| 1.9 s | 0, 1, 1, 1, ... | 1 |
| **2.1 s** | 0, 0, 0, 0, ... | **0** |
| **2.5 s** | 0, 0, 0, 0, ... | **0** |

At ~0.9 fps one missed detection already makes a 2.2 s gap, so the visit ends and confirmation
restarts. That's also the source of presence flicker and of split visits.

**User-visible impact** Live occupancy (the Open Space part), dwell visits and Open Space unique
visitors are under-counted. They read **zero** on hosts that analyse a camera at < 0.5 fps (the
4-camera rate on the reference laptop before the last cycle). Split visits push unique visitors
up when ReID doesn't re-link them.

**Proposed fix** Make the grace relative to the observed cadence:

- Evaluate expiry against the larger of `gap_grace_seconds` and about 2.5 analysed intervals,
  measured from the tracker's own frame timestamps.
- Or apply the frame's observations before expiring the visits that are absent from it.

Keep `gap_grace_seconds` as the minimum. Also check the counting resolver's 3 s
`lost_track_ttl` (`camera_manager.py:602-607`), which has the same cadence assumption. Perf: none.
Gates: none. The meaning of "present" doesn't change.

### CL-ACC-003 · Appearance sampling and ReID consensus are paced in frames at the configured rate

Claude · ReID / unique visitors · **Medium-High** · likely defect
Evidence E0 · confidence medium-high

**Root cause** `_configure_tracking_locked` (`camera_manager.py:584-597`) converts seconds to
frames with the *configured target* rate (`_processing_fps(config.processing_fps,
target_processing_fps)`: 7–12 fps by profile), not the measured one:

- the fast buffer samples every `round(fps/3)` frames (3 frames at 9 fps, so 0.33 s intended);
- the quality buffer samples every `round(fps·4)` frames (36 frames, so 4 s intended), keeps 2,
  and has a TTL of `round(fps·15)` frames.

At 1 analysed fps these become **3 s, 36 s and 135 s**. Consensus needs 3 fast or 2 quality
samples (`FAST_REID_CONSENSUS_SAMPLES`, `QUALITY_REID_CONSENSUS_SAMPLES`,
`camera_manager.py:84-85`). A pending entry waits only `pending_reid_wait_seconds` = 2.0 s
(`camera_config.py:122`) before it settles (`_flush_pending_entry_events`,
`camera_manager.py:2313`). Three fast samples at 1 fps take about 6 s, so most entries settle
with 0–1 embeddings and the quality space is rarely used.

**User-visible impact** Unique visitors: more `degraded_no_embedding` and low-evidence decisions,
so new visitors are created that should have matched (over-count), plus provisional churn. Sex
estimates get fewer views per person, so the evidence share drops.

**Proposed fix** Express sampling intervals and TTLs in seconds and compare them with frame
timestamps (the buffers already receive the frame index; give them the frame time as well).
Wait for consensus by sample count *or* a time window scaled to cadence. Make the pending entry
wait at least the time one or two samples need at the measured rate, with a cap. Perf: same
number of embeddings per second of visibility as the design intended. Gates: none.

### CL-ACC-004 · Fast ReID results are discarded as stale at slow cadences

Claude · ReID · **Medium** · likely defect
Evidence E0 · confidence medium

**Root cause** A result is stamped `requested_at = now` when the frame is processed, and is only
polled at the *next* analysed frame (`_apply_reid_results`, `camera_manager.py:2358`). It's
dropped if older than `FAST_REID_RESULT_MAX_AGE_SECONDS` = 2.5 s (`camera_manager.py:79`, 2409).
When the per-camera interval is ≥ 2.5 s (0.4 fps), every fast result is stale by construction.
At ~1 fps the margin is ~1.4 s minus the worker latency. The benchmark harness doesn't report
`reid_results_stale`, so this was never measured.

**User-visible impact** No embeddings at all, so every entry is degraded and new: unique visitors
over-count, and sex evidence is lost. It applies on slow, multi-camera hosts.

**Proposed fix** Measure the staleness against the frame interval (for example, max age =
max(2.5 s, 1.5 × the measured interval)), or stamp the age by the *track* still being present
rather than by wall time. Add `reid_results_stale` to the benchmark output. Gates: none.

### CL-ACC-005 · The Entry/Exit counting resolver stitches with no ambiguity margin

Claude · Entry/Exit · **Medium** · accuracy risk
Evidence E0 · confidence medium

**Root cause** For Entry/Exit the counting resolver is created with `motion_match_margin=0.0`
(`camera_manager.py:603-607`). Then `best_score − second_score < 0` is never true
(`identity_resolver.py:343`), so a new source track is always stitched to the best lost track
within 0.18 of the frame diagonal and 3 s. The stitched stable id keeps the predecessor's
`TrackState` (`tripwire_counter.py:127-177`), including `point`, `line_sides` and
`last_counted_direction`.

**Failure modes (synthetic)**

1. A enters and is lost near the door. B appears at that spot within 3 s and also enters. B
   inherits `last_counted_direction == "entry"`, so `entry_already_counted_for_track` blocks it
   and the entry is **missed**.
2. A is lost on the inside, and B appears close by on the outside side of a single line. The
   movement segment from A's last point to B's first point intersects the line, so a **phantom**
   crossing is counted.

In dense doorways (the dense-doorway clip has up to 14 tracks per frame) both are plausible.

**Proposed fix** Use a margin (Open Space already uses 0.15). Do not carry
`last_counted_direction` into a stitched track unless the stitch is unambiguous. Validate with
the simulator scenarios "two people at the door", "group of 4" and "ID swap at line", and with
replays (crossing totals must not drop for unexplained reasons). Gates: none.

### CL-ACC-006 · The counting anchor is the box centroid

Claude · Entry/Exit and Open Space · **Low-Medium** · accuracy risk
Evidence E0 · confidence medium

`counting_point = centroid` (`yolo_detector.py:268-276`). When the lower body is occluded or cut
off by the frame edge, the centroid shifts by half the lost height. A line near a counter or
turnstile can then see side changes without movement, and Open Space edge flicker is worse.
Entry/Exit and Open Space use the same point, so they are consistent with each other. The
bottom-centre (ground contact) is the usual choice for oblique CCTV, but **changing it moves
every drawn line's effective position**. Recommendation: don't change it without labelled
crossings (E3). Make the anchor a single constant, so an evaluation can compare both. Gates:
none for the evaluation; a change of the default would need owner awareness (calibration shift).

### CL-ACC-007 · CX-ML-014: `tracking_confidence` has no effect

Claude · detection · **Low** · confirmed defect (carried over)
Evidence E0 (code is unambiguous) · confidence high

`conf=min(confidence, TRACKER_LOW_CONFIDENCE)` (`yolo_detector.py:293`) always passes 0.08,
because the request allows 0.01–0.95 and the default is 0.15. ByteTrack needs the low boxes for
its second association stage, so the root cause is that one knob is serving two meanings.

**Proposed fix**

- Keep the detector at `min(requested, 0.08)` so the tracker's low stage works.
- Apply `tracking_confidence` to what TANAW *uses*: drop returned tracks below it before
  resolution, while the tracker keeps them internally.

The request stays compatible. Settings below 0.08 keep their meaning. It's a small behaviour
change for values above 0.08. With the 0.15 default and 0.35 counting threshold, crossings are
expected to stay the same. But TANAW's resolvers would stop seeing boxes from 0.08 to 0.15,
which can change stitching, so verify it with a replay. Gates: none.

### CL-ACC-008 · Open Space presence counts only boxes seen in the current frame

Claude · Open Space · **Medium** · accuracy risk
Evidence E0 · confidence medium

`presence = len(self._fresh)` (`open_space.py:184`) counts only confirmed visits observed in the
latest frame. A single missed detection removes the person from live occupancy for the whole
interval. At 1 fps that's at least 1 s per miss, and with ~85% tracked share (CL-ACC-001) it's
frequent in crowds. `temporarily_missing` is computed but not added. Live occupancy therefore
flickers downward. **This is a G1 question** (what "present" means): counting a confirmed visit
that has been missing for less than one or two analysed intervals is consistent with the
definition, but it changes the reported figure. Propose it only after CL-ACC-001/002, then
re-measure.

### CL-ACC-009 · Open Space drops ReID results for a track missing from the current frame

Claude · ReID · **Low** · likely defect · E0

`_update_area_visitors` pops results from the worker and discards any whose track is not in this
frame's `current` (`camera_manager.py:2093-2104`). One missed detection loses an embedding that
cost a full inference. **Fix:** keep results for tracks that are still alive in the counting
resolver, not just those in the current frame.

### CL-ACC-010 · The evaluation harness does not exercise the production cadence or the live queue

Claude · evaluation · **High** (for this cycle) · maintainability / evidence gap · E0

- The replays use 2.85 and 4.98 fps caches (`replay_tracking.py` rejects a cache whose
  `sample_every` differs, through `validate_detection_cache`).
- ReID in `evaluate_unique_visitors.py` uses synchronous workers (CX-ML-011).
- The benchmark doesn't report `reid_results_stale`.

None of CL-ACC-001..004 can show up in the current regression references. **Batch A must
add:**

1. a cadence replay: subsample a cache to 1 / 0.5 fps and re-run the real tracker on the cached
   boxes, then the real counting and identity code;
2. the bounded-queue ReID mode;
3. stale and dropped counters in replay and benchmark output.

### CL-ACC-011 · `TripwireCounter.remap_track` and `swap_tracks` aren't used in production

Claude · Entry/Exit · **Low** · maintainability · E0

The camera manager never calls them (`grep` over `app/camera/`). ReID remaps move appearance
buffers, the visitor registry and establishment links (`_apply_identity_resolution`,
`camera_manager.py:2418-2446`), but never counting state, by design ("preserving motion counting
tracks"). So **a ReID remap cannot cause a double count or lose one**, which answers scope 7.3.
The methods are tested but dead. Either remove them or document that they are unused.

### CL-ACC-012 · Missed exits drift the shared balance upward during the day

Claude · Entry/Exit balance · **Low** · reliability risk · E0

The balance floors at zero on each exit (`tripwire_counter.py:213` per camera; the
establishment balance in `app/analytics/establishment_movements.py`). Missed entries are
absorbed by the floor, but missed exits accumulate until midnight or a manual correction. This
asymmetry is inherent to tripwire counting. CL-ACC-001 makes misses more frequent, so fixing it
reduces drift. **No change proposed** (any decay or cap changes the meaning: G1). Document it as
a limitation, alongside the existing occupancy-correction feature.

### CL-ACC-013 · CX-ML-010: the sex split is shown as "estimated" with thin evidence

Claude · sex estimation · **Medium** · reporting-semantics risk · E0

`daily_sex_counts` already computes `evidence_share` (`app/analytics/visitor_sex.py:106-113`)
and emits it as `sex_evidence_share`. A day with 1 usable view in 100 is still split close to
50/50 and labelled `estimated`. CL-ACC-003 and CL-ACC-004 lower the evidence share further on
slow hosts. **G1:** show the evidence share, and/or mark the split "insufficient evidence" below
a threshold. Separately, **G1/G2:** whether the `fast` head, which misses its own gates
(balanced accuracy 0.8238, share MAE 0.0379), may feed reported figures. Recommendation: report
the split only from `quality` evidence, or above a minimum evidence share.

## Checked and sound (no finding)

- **Class filter and NMS.** `classes=[0]` is applied in inference, so `agnostic_nms` is
  irrelevant. The NMS IoU of 0.45–0.55 per profile is standard. `max_det` of 32 (emergency) to 128
  is ample for one entrance. The effect of `imgsz` 480 vs 640 on small people needs E3.
- **Box smoothing.** `frame_renderer.py` has no smoothing. Counting uses the raw tracker boxes.
- **ReID remaps.** They never touch counting state (CL-ACC-011).
- **Track ids after a reset.** Ids are scoped per camera and per session:
  - each camera keeps its own Ultralytics id counter (`_own_track_ids`, `yolo_detector.py:324`);
  - session keys include a fresh `event_scope` UUID;
  - a reconnect (generation change) calls `reset_tracking(restart_ids=False)` and clears the
    resolvers and the counter's track states (`_forget_motion_after_gap`,
    `camera_manager.py:1552`).

  I found no collision path.
- **Dropped ReID work under a full queue.** `submit` returns False without marking the sample as
  requested (`async_worker.py:84-88`, `camera_manager.py:2203-2206`), so the next frame retries
  while the track is visible. The risk is staleness (CL-ACC-004), not silent loss.
- **Sex results stay aggregate.** The split is computed per day from summed probabilities. No
  per-person figure leaves `visitor_sex.py`.

## Not fully reviewed here (left to the Codex audit and validation)

- Sections 7.7 (CX-INT-002 and CX-INT-004 re-confirmation, the clock jump, transactions) and 7.8
  (CL-ML-005 lock scope, CL-ML-010 inference-lock fairness, per-track dictionary pruning and
  the multi-hour soak). Earlier ledger status: all deferred.
- Restart and restore identity persistence. The previous cycle covered it, so it needs scenario
  coverage rather than another review.
- `lost_track_linker.py` false-link vs missed-link rates. Its thresholds (`match_threshold`
  0.65, `max_gap_seconds` 10, distance growing 0.05/s) are time-based, so they're consistent
  with the cadence. Its rates need the simulator.

## Ranked top fixes

1. CL-ACC-010: Batch A evidence tooling (cadence replay, bounded-queue replay, counters).
2. CL-ACC-002: the Open Space expiry order and cadence-relative grace (simple, high impact).
3. CL-ACC-001: cadence-aware tracker association and activation.
4. CL-ACC-003: time-based appearance sampling, consensus and pending wait.
5. CL-ACC-004: cadence-relative ReID staleness.
6. CL-ACC-005: the counting-resolver stitch margin and state inheritance.
7. CL-ACC-007: the CX-ML-014 knob split.
8. CL-ACC-009: keep Open Space ReID results for live tracks.
9. CL-ACC-013, CL-ACC-008: G1 decisions.
10. CL-ACC-011: dead-code clean-up.

## Simulator scenarios that turn these into E1

- **CL-ACC-002:** a standing person at 0.4 / 0.9 / 1 fps, with one missed frame, must give
  presence 1 and one visit.
- **CL-ACC-001:** a walker at 1.4 m/s (0.2–0.8 box heights per frame) crossing at 1 fps and 0.5
  fps, through the real `BYTETracker`; the crossing is counted once.
- **CL-ACC-003, CL-ACC-004:** a person visible for 8 s at 1 fps and at 0.4 fps, with a fake
  worker at 300 ms latency; the entry settles with ≥ 1 embedding and no stale drops.
- **CL-ACC-005:** A is lost at the door and B appears there 1 s later, both entering; expect 2
  entries. A is lost inside and B appears outside; expect 0 phantom crossings.
- **CL-ACC-007:** the same detections with tracking_confidence 0.10 vs 0.30 give different
  returned tracks and identical tracker internals.
- **CL-ACC-009:** a result arrives while its track is missing for one frame; the sample is kept.
