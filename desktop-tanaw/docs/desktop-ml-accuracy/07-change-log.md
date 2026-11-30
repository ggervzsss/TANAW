# Desktop ML accuracy change log

## Synthetic scenarios · Batch A1 · `app/evaluation/scenarios/`, `tests/test_scenarios.py`

Cached observations alone could not distinguish a missed crossing, physical continuity, or a
gallery decision. Synthetic boxes, source IDs and appearance vectors now drive the real camera
manager and temporary SQLite galleries with controlled capture and processing time.

E1 records 25 passing scenario cases and 9 strict expected failures. The latter cover F-01 (5),
F-08, F-09, F-18 and F-28 (1 each). The earlier reproductions were used as a test gate. The new scenarios
exercise both counting modes, two-camera counting, restart, restore and ReID queue load. Production
counting and storage policies stay as at START. Roll back the simulator and scenario tests together.

## Pre-association cache and cadence replay · Batch A1 · `app/evaluation/{raw_detection_cache,detection_association}.py`, `app/detection/yolo_detector.py`, `scripts/{build_detection_cache_raw,replay_cadence}.py`, `tests/test_cadence_replay.py`

The old cache was written after tracker association, where Ultralytics can replace the detector's
boxes with a subset. The cache builder reads the local clip with `predict`, recording post-NMS
person boxes at the START detector floor of 0.08. Both saved caches take every second source
frame, including empty samples. Cadence replay uses stock ByteTrack and BoT-SORT before sending
observations to the live manager. It records the source and model digests, settings fingerprint,
frame indexes, realised intervals and tracker YAML digest.

E1 covers empty samples, metadata and seeded scheduling. E2 records cadence sensitivity on both
clips. The confident-box share uses the association output's original detection indexes.
Fragmentation and merges are historical proxy disagreement, computed using one-to-one IoU
matches at shared source indexes. Production detector conversion uses the same code through an
extracted function. Roll back the cache tools, cadence script, converter extraction and their
tests together.

## Live-path replay parity · Batch A1 · `app/evaluation/{live_replay,replay_reid}.py`, `app/camera/camera_manager.py`, `scripts/{replay_tracking,evaluate_unique_visitors}.py`, `tests/test_scenarios.py`

The doorway replay used one resolver for appearance and motion, and applied appearance swaps
and remaps to the counter. The current doorway replay runs the live manager with the real
capture-time counting resolver and source-ID mapping. It applies the same ROI, tracking and
counting confidence rules. The Open Space unique-visitor evaluator shares this driver. Recorded files
open without the RTSP decoder options, and a truncated cached replay fails. Both
use temporary, memory-only SQLite databases and real storage transactions.

E1 compares direct live calls with replay through appearance changes, an empty frame,
ROI rejection, both confidence stages and delayed dispatch. E2 freezes current results
alongside the original `--legacy-remapping` outputs for reproducibility. The original standalone
Open Space dwell replay remains a historical proxy. Roll back the driver and both replay
entry points together.

## Deterministic ReID and diagnostics · Batch A1 · `app/reid/async_worker.py`, `app/evaluation/replay_queue.py`, `app/camera/camera_manager.py`, `scripts/benchmark_live_pipeline.py`, `tests/test_replay_queue.py`

Synchronous evaluation could admit every crop without the live worker's capacity or pending-key
checks and reported no outcome breakdown. Both drivers now use the same worker core. Sync uses
zero latency and unbounded capacity. Live models one task in flight per head plus 8 fast and 4
quality waiting slots, at 0.20 s fast and 0.45 s quality per task. Completions due at a frame
occur before its poll. The bounded tail advances 0.50 s. The doorway polls once more, and Open
Space applies results only against a real observed frame.

Tests use events to hold actual worker inference while the fast and quality queues fill and a
session changes, then verify bounded shutdown. Replay and benchmark output contain admission,
drop, cancellation, inference and result-use counters per head. A raised inference exception
is counted as failed. A model call that returns no vector is counted as empty. Optional
manager diagnostics break stale results down by session, request age, visibility, source,
area run or identity resolution and count samples recorded. The local API contract stays at
version 3. The benchmark records per-camera completion intervals and window deltas for ReID
outcomes. The orchestrator owns the idle live benchmark and performance comparison.

E1 verifies capacity, completion order and cancellation. E2 quantifies the effect of the pinned
queue schedule on cached real tracks. Roll back worker, diagnostics, replay adapters and queue
tests together.

## Frozen START evidence · Batch A1 · `01-environment-and-baseline.md`

Original, live-path synchronous, live-path bounded-queue and cadence outputs are stored under
the ignored `evaluation/results/accuracy-baseline/` directory with input fingerprints and sample
schedules. The four historical doorway movement references reproduce exactly. The label-dependent
tracking score still requires human-verified labels. E2 supports behaviour comparisons. E3
remains unavailable. The raw-cache generation and real-track replay read clips locally and keep
embeddings only in memory. Roll back the documentation together with the relevant replay change.

## Daily-only sex estimates (F-15 / CXA-021) · Batch B · `camera_manager.py`, `frame_renderer.py`, `camera_config.py`, `main.py`, desktop camera and preferences modules

Both camera modes computed a sex estimate for each track and attached it to the live display
record. That record reached the runtime API, WebSocket and developer overlay. The display path
now omits the estimate and the preview settings offer Detection details for tracker number,
tracking state and detection confidence. Local ML API contract 4 applies to both transports,
with matching versions in `api_contract.py`, `ml-service-contract.ts`,
`verify-ml-runtime.mjs` and `verify-installed-application.mjs`.

E1 verifies that synthetic tracks from either camera mode carry no sex estimate or evidence
in detections, HTTP runtime state or the authenticated WebSocket. The regression failed for both
modes before the fix. Camera integration tests cover daily male/female counts and
`sex_evidence_share` from doorway and Open Space observations. The existing quality and fast
heads still supply evidence for those totals. Renderer tests cover tracking labels and saved
Detection details preferences. The camera browser test exercises the preview and settings
in light and dark mode.

Each displayed track now skips sex estimation. The performance delta has not been measured.
The estimate and its developer switch were intentionally removed. Roll back the service,
renderer, version checks and tests together to restore contract parity. A rollback to
contract 3 would reintroduce the privacy defect.

## Verified count evaluation · Batch A2 · `evaluation/LABEL_FORMATS.md`, `labelling-protocol.md`, `app/evaluation/{count_*,label_clip_state}.py`, `scripts/{label_clip,score_counts,replay_cadence,replay_open_space,replay_tracking}.py`, `tests/test_{label_clip_state,score_counts,open_space_replay}.py`

The baseline replays exposed count changes and proxy disagreements, and lacked the verified
event, frame and identity records required to measure accuracy. The versioned schema and local
human annotator collect reviewed records with anonymous references and explicit coverage. The
scorer refuses unverified inputs and measures directional crossing errors, time-aligned presence,
visitor merges and splits, tracking switches and fragmentation. Replay exports include timestamped
cadence crossings, Open Space snapshots and normalized source geometry for tracking. Confidence
intervals use independent clip resampling and clip-level binomial trials. The optional anchor
comparison is offline. The existing strict F-11 and F-28 scenario failures remain in the suite.

Synthetic tests exercise annotation state, draft verification, event matching, ignored time spans,
presence alignment, visitor links, count errors and interval rules. E3 remains pending human-verified
labels. The reported changes concern offline tools and files. No production performance delta was
measured. Roll back the annotation and scoring tools, replay fields, tests and format documentation
together.

## Workload baseline · Batch C · `scripts/benchmark_live_pipeline.py`

The doorway-only baseline omitted the zone path and had little ReID queue pressure. The
benchmark accepts doorway, Open Space and queue-pressure workloads. Both zone workloads use
a full-frame ROI and inset polygon. Queue pressure delays each real ReID head by 1 s and uses
the production queue capacities and worker. The output records per-camera throughput,
completion intervals, CPU, RSS and ReID outcome counts. The 1- and 4-camera workloads run in
the same order before and after C.

E2 includes six valid pre-change runs. Queue pressure produced 196 full-queue drops with one
camera and 115 fast results discarded by request age with four cameras. The benchmark uses
temporary app data and numeric results. Roll back the workload options and report fields
together.

## Capture-time expiry (F-01, stage a) · Batch C · `app/detection/{cadence_tracker,yolo_detector}.py`, `app/tracking/analysed_interval.py`, `app/camera/camera_manager.py`, replay drivers

Ultralytics retained lost tracks for 45 or 60 tracker updates, allowing much older tracks to
compete when processing slowed. TANAW now installs its own ByteTrack or BoT-SORT adapter on
the first prediction in tracking mode. Startup, live fallback and cached replay share its
factory. Tracking-mode prediction and replacement own the camera's ID allocator while holding
the global inference lock. Reconnect clears association state and keeps the allocator's
high-water mark. Doorway, Open Space and both pre-association replay paths pass the capture
timestamp explicitly.

The adapter expires tracks before association at 4.15 s since the last observed box. This
allows one missing observation at 0.5 fps, including capture quantization. The intermediate
2.5 s cap lowered proxy merges at 1 and 0.5 fps but also lowered tracked share and could not
bridge a missing observation at 0.5 fps. The per-camera cadence estimator uses a seven-interval
median after three intervals. A gap over 5 s restarts warmup, while the current interval still
records the gap. Reconnect, session restart and tracker replacement clear the estimator.

E1 covers warmup, empty updates, both trackers, pre-association expiry, an irregular gap,
interleaved cameras, tracker replacement after ID allocation and a reconnect mid-pair.
E2 stage and final measurements are in the baseline report. The live benchmark measures the
combined performance of C. Roll back the adapter, allocator wiring and capture-time plumbing
together.

## Weak continuation (F-02 / CXV-001, stage b) · Batch C · `app/detection/cadence_tracker.py`, `tests/test_{accuracy_reproductions,cadence_tracker}.py`

The low-score stage used fused cost at most 0.5, although fusion makes the best possible cost
greater than 0.75 in this band. Weak observations now match unclaimed active tracks at IoU
of at least 0.5. Both score bands retain original detector row indexes after slicing. The low
band can extend an active ID. Initiation, confirmation and lost-track reacquisition use the
high band and keep their separate gates.

E1 verifies the 0.24 stationary continuation and distinct original rows when a high and weak
match coexist, for both trackers. E2 isolates the low-stage effect in the cadence replay.
Roll back the weak cost and row-index handling together.

## Sparse association (F-01, stage c) · Batch C · `app/detection/cadence_tracker.py`, `tests/test_scenarios.py`

Between slow observations, a real walker can move beyond the Kalman box's IoU gate. On
intervals over 0.45 s, the association gives active tracks first claim on high-score boxes,
then considers lost tracks. Within each pass, the pinned assignments have priority. Motion
rescue uses 25% IoU cost and 75% normalized centre speed. It caps displacement at 0.85 of the
shorter box height and speed at 0.9 such heights per second. The shorter height must be at
least 75% of the taller height. The cost limit is 0.92 and a rescue needs a margin of 0.16
over each track's and box's alternatives. The 0.45 s threshold stays above the observed
regular 3 and 5 fps replay intervals.

E1 covers an occluded crossing, opposite movers, and one box contested by an active and a
lost track. Stock high-score geometry and BoT-SORT behavior are checked at 5 fps. E2 records
proxy disagreement and the phase-level count changes in the baseline report. The benchmark
covers the combined performance. Roll back the sparse assignment and active-track priority
together.

## Two-sighting confirmation (F-01, stage d) · Batch C · `app/detection/cadence_tracker.py`, `tests/test_{accuracy_reproductions,cadence_tracker,scenarios}.py`

The unconfirmed stage used overlap alone and bypassed confirmation on the first frame.
A tentative track can now confirm on a second high-score observation under the sparse
motion gate. Existing established tracks claim eligible boxes before tentative tracks.
The first frame after startup, reconnect or live fallback also requires a second sighting.
This delays that first confirmed observation by one analysed frame. Doorway can still
show sufficiently confident unconfirmed boxes.

E1 covers the former sparse-walker and scenario failures in both trackers, isolated high-
and weak-score clutter, and shared candidates. The count and unique assertions run against
the live manager. E2 records the confirmation-stage result. Roll back the confirmation
change and its first-frame expectations together.

## Requested confidence (F-03 / CL-ACC-007) · Batch C · `app/detection/yolo_detector.py`, `app/evaluation/{detection_association,live_replay}.py`, `scripts/replay_cadence.py`

Tracking confidence previously reached the detector capped at 0.08 and had no higher
effect. The detector now uses its internal 0.08 floor and the request filters what reaches
TANAW's resolvers and display path. A weak matched box below that cutoff can preserve the
internal tracker ID. The counting confidence and the established geometry rules still
qualify confirmed observations for counts. The camera request shape is unchanged.

E1 covers low and high cutoffs, recovery through both resolvers and one actual paired
crossing. The post-association START replays reproduce all 18 synchronous and bounded
results with the same inputs. Roll back the live and replay confidence handling together.

## Replay and performance handoff · Batch C · `01-environment-and-baseline.md`

Across the replay matrix, mean tracked share rose from 84.1% to 86.8% at 1 fps and from
72.8% to 76.1% at 0.5 fps. Proxy merges summed across the same clips, trackers and phases
fell from 101 to 92 and from 37 to 36, respectively. The 0.5 fps controlled-occlusion
subset increased from 16 to 22 proxy merges. Regular 1 fps doorway entries fell from 36 to
30, exits rose from 43 to 44, and zone visits changed from 326 to 327 against the final
5 fps reference of 318. At 0.5 fps the sum of doorway movements rose from 32 to 35, while
zone visits fell from 70 to 66 and final zone presence stayed zero. F-04's dwell grace
still breaks visits at intervals over 2 s. The stage 5 fps replay changes follow earlier
expiry, restored weak continuation, startup confirmation and consumption confidence. The
motion gate stayed closed at all regular 5 fps intervals.

The raw-cache 1 fps ReID spot check produced one more exit and one more qualified zone
visit in both queue modes. Zone ReID recorded 35 rather than 30 fast samples on the changed
associations. The START post-association replays held their fixed input tracks and reproduced
all count and unique results. These are E2 behavior comparisons.

Ruff lint passed. Ruff format passed for 189 files. Mypy passed for 189 files and Pyright
reported zero errors. Pytest reported 659 passed, 13 expected failures, and 37 passing
subtests. Twelve expected failures covering CL-ACC-001, CXV-001, CL-ACC-007 and the F-01
scenarios became passing tests.

Round 0 paused after measuring the maximum interval on the first matched workload. With one doorway
camera, throughput was 5.15 to 5.10 fps, CPU was 280.5% to 285.1% of one core, and median
RSS was 692.5 to 687.8 MiB. Completion interval p50 was 184.0 to 189.7 ms, p95 was 255.3
to 257.3 ms, and the maximum was 361.8 to 509.7 ms (+40.9%). Quality results discarded
during identity resolution were 2 to 7. The measurement does not isolate the cause of the
maximum. The review completed the other workloads and matched the pre-C doorway throughput
at one and four cameras. G5 uses throughput, CPU and memory and was cleared for round 0.
Numeric reports are in `evaluation/results/batch-c/`, including `live-pre.json` and
`live-post-partial.json`. The repeat measurements are in [the Batch C review](08-batch-C-review.md).

Matched benchmark command, run from `desktop-tanaw/ml-service` with a separate JSON output
path for each run.

```sh
uv run python -m scripts.benchmark_live_pipeline \
  --clips evaluation/clips/cctv-dense-doorway-60s.mp4 \
  --workloads doorway open-space queue-pressure --cameras 1 4 \
  --warmup 20 --duration 60 --output /tmp/tanaw-c-pre.json
```

## Sparse observations and competing confirmations · Batch C round 1 · `app/detection/{cadence_tracker,yolo_detector}.py`, `app/evaluation/detection_association.py`, `tests/test_cadence_tracker.py`

Sparse Kalman updates lagged across the tripwire even when a source ID held. The live
and replay paths now use the current detector centroid as the counting point on valid
sparse frames. The tracker box still serves identity and display. The two tracker
profiles pass the same regression with an observed point across the wire and a
Kalman centroid on the original side (E1).

At slow cadence a tentative alternative can be close enough to confuse a match even
when its box height has changed. On confirmation intervals over 1.5 s, reachable
alternatives now contribute to the existing two-way margin even if they cannot be
selected due to height. The new competing-candidate test passes for both trackers
(E1). With the guard, the chosen 1.2 heights/s speed and 0.85–1.6 heights travel limit
stay within A1's aggregate proxy merge count at every tested rate. The wider gate
maintains the 0.75 acceptance ratio and 0.16 margin. The capture-time sweep retained
4.15 s. At 6 s regular 1 fps merges would be 102 against A1's 101. Roll back the
width and confirmation guard together. Revert the detector-point selection in both
the live and cached conversion paths if rolling back that geometry change.

Duplicate or out-of-order capture times previously returned empty association results.
The tracker now logs once, processes with its regular association stages and leaves
the last accepted cadence sample in place (E1). The next valid capture time resumes expiry and sparse
matching. Roll back the fallback and its timestamp regression together.

`cadence_tracker.py` adapts the association stages in Ultralytics 8.4.60's
`byte_tracker.py` under AGPL-3.0. The module header records the source and licence.
The existing Ultralytics runtime dependency already carries the AGPL-3.0 licence obligation.

The 40-run matrix and both 1 fps fast ReID queue replays are in the baseline
report (E2). From A1 through rounds 0 and 1, regular 1 fps entries/exits were
36/43 → 30/44 → 42/57 and tracked share was 84.1% → 86.8% → 87.3%.
The controlled-occlusion subset at 0.5 fps recorded 16 → 22 → 18 proxy merges.
Eight of eleven proxy-supported lost crossings appear again in round 1.
The remaining cooldown and sparse-association cases are recorded in the review.
One matched doorway benchmark per camera count measured 5.31 fps with one camera
and 3.62 fps total with four cameras. Pre-C totals were 5.15 and 3.65 fps.
CPU and median RSS were within 3% of pre-C at both camera counts. G5 is clear (E2).

Ruff lint and format passed. Mypy found no issues in 189 files. Pyright reported
zero errors, warnings and information messages. Pytest reported 664 passed,
13 expected failures and 37 passing subtests. Against the round-0 adapter, all five
added cases reproduced their intended failures in the timestamp fallback, the
measured crossing point and the competing confirmation.

## Open Space visit continuity and live presence · Batch D · `app/analytics/open_space.py`, `app/camera/{camera_manager,pipeline_manager}.py`, `app/tracking/analysed_interval.py`, `scripts/replay_open_space.py`, timing and establishment tests

F-04 and F-05. The manager and visit tracker expired visits before a slow frame could
confirm continuity. The manager now checks session and stream continuity before applying the
frame. The tracker applies observations before expiring absent visits, using two measured
analysed intervals with the configured grace as the minimum and a five-second ceiling.
Warmup uses the latest interval. After warmup, one slow frame cannot extend an established
grace by itself. A visit can continue through the grace boundary. Above the five-second stream
bound or on reconnect, the manager closes the run and resets tracking and cadence.

A confirmed visit missing after an inside observation stays in live occupancy while its age
is strictly below two intervals, capped at four seconds. An outside observation removes it
immediately. A stale stream becomes unavailable at that freshness bound. E1 covers the grace and
hold boundaries, isolated slow frames, observed exit and re-entry, source reuse, stale streams,
and confirmed but unqualified holds. Live presence includes the hold, while stored occupancy and
area history use observed presence only. Co-visibility, appearance scheduling and dwell use
observations. The matched Open Space benchmark measured 5.03 → 5.05 analysed fps at one camera
and 3.55 → 3.62 aggregate fps at four cameras. CPU and RSS stayed within the G5 limit at both
camera counts. The numeric replay and benchmark details are recorded in the baseline report.
[Batch D results](01-environment-and-baseline.md#batch-d-results)
Roll back the timing, publication and replay changes together.

## Open Space missing-frame ReID · Batch D · `app/camera/camera_manager.py`, `app/tracking/identity_resolver.py`, ReID and timing tests

F-06. The poller discarded an otherwise valid result whenever its track missed a frame. An
on-time result can now be recorded on the first missing frame if the session, stream,
area run, stable ID and resolver source mapping still match. Area runs keep stable ID
numbering within a session, and a new run resets the buffers. The consumer requires a living
visit within grace and checks whether the job completed by its deadline. It keeps no deferred
queue. The sample belongs to its original observed crop. E1 flips CL-ACC-009 and covers jobs
completed on time or late, mismapped results, wrong sessions, repeated misses and interrupted runs.
The replay comparison covers synchronous and bounded queues.
Roll back this filter and its source-mapping check together.

## Open Space business-day attribution · Batch D · `app/analytics/open_space.py`, `app/camera/camera_manager.py`, `app/identity/establishment_registry.py`, `app/storage/repositories/establishment_repository.py`, timing and ledger tests

F-07. A visit initially written on an earlier day stayed unqualified there when it first
qualified after midnight. The physical visit now records the days with inside evidence.
A pair of consecutive inside sightings crossing Manila midnight splits at that boundary.
Across an intervening miss or outside sighting, each date uses its observed inside
endpoint. A hold supplies no dated evidence.

The area checkpoint and all changed daily observations commit together under the existing
visit ID and business-date key. Each date resolves its own gallery and marks its own
reporting summary dirty. Dates and evidence participate in the checkpoint and write
signatures. The repository skips finalized and retention-expired dates. This uses the
existing capture-time timeline pending G-a. The clock-discontinuity check compares current
wall and monotonic clocks, so it excludes frame-processing delay. E1 covers qualification
before, at and after midnight, missing and outside midnight frames, three dates, same-day
deduplication, rollback and retry of identities and observations, finalization, retention and
tile/report totals. The area detail record remains one record per physical visit. Roll back
the dated checkpoint, registry and repository changes together.

## Open Space timing under live jitter · Batch D · `app/analytics/open_space.py`, `app/camera/camera_manager.py`, `scripts/{replay_cadence,benchmark_live_pipeline}.py`, `tests/test_{open_space_timing,cadence_replay}.py`

D-R1-1 and D-R1-2. Two actual intervals around one missed frame could exceed
twice the median, splitting the visit. The same median also set the hold and
could mark the camera stale between normal publications. A visit with at most
one analysed miss can survive until five seconds after its last observation.
Repeated misses use the effective time grace. A confirmed inside track holds
through one miss, under the original four-second cap, with immediate removal
on an outside observation. Camera availability uses the effective visit grace
from the last analysed capture, independent of the hold.

E1 covers visit continuity across the measured jitter, the hold limits and
observed history, a delayed 5 fps publication sequence, and the staleness
boundary. E2 adds a four-camera-shaped cadence replay and polls live zone
availability. Compared with D-r0, availability rose from 95.82% to 100.00% at
one camera and from 76.23% to 83.98% at four. G5 passed against matched post-C
runs. [Round 1 results](01-environment-and-baseline.md#round-1-visit-continuity-and-freshness-e1)

Roll back the visit, hold and freshness changes together. Keep the measurement
schedule and poll instrumentation to reproduce the original behavior.

## Zone freshness from snapshot publication · Batch D · `app/analytics/open_space.py`, `app/camera/camera_manager.py`, `app/tracking/analysed_interval.py`, `tests/test_open_space_timing.py`

D-R2-1. The capture-time freshness window could expire before a healthy
four-camera pipeline published its next analysed frame. A new frame's first
snapshot publication now starts a monotonic deadline. The window is twice the
longest of the last seven analysed capture intervals, with the configured grace
as a floor and five seconds as a cap. Idle ticks and metadata refreshes reuse
that deadline. Visit expiry, the presence hold and day attribution still use
capture time.

The live-manager tests cover delayed jittery publications, a fast stalled
stream and the five-second cap. In the steady benchmark, availability was
100% at both camera counts and four-camera `presence = None` fell from 16.02%
to 0%. G5 passed against matched post-C at both counts. The four cached START
replays matched D-r1 after excluding generated visit IDs.
[Round 2 results](01-environment-and-baseline.md#round-2)

## Doorway physical continuity (F-08) · Batch E · `app/tracking/identity_resolver.py`, `app/camera/camera_manager.py`, doorway scenarios and reproductions

Greedy source and singleton motion matches could join different bodies across
a tripwire and carry their direction guards forward. The doorway resolver now
requires plausible box scale, displacement and timing, with directional
prediction for a changed or late source. A candidate has to win by 0.12 for
both the detection and the predecessor. An unresolved observation starts
its own physical state. Both input orders, hard source reuse, simultaneous
competition, a supported source swap and supported returns at 1, 3 and
5 seconds have E1 coverage. At five seconds, the installed trackers'
confirmation delay is included in the control.

The 48 matched cadence runs contain 100 likely phantom removals, 10
uncertain phantom or jitter removals, 29 proxy-supported new losses, 16
recoveries, 36 gains and two retimings (E2). Both C-R1-1 residual exits emit
at their original detector rows. G5 passed. Aggregate doorway throughput
changed by +3.83% at one camera and −7.20% at four cameras on the required
retry. Roll back the doorway resolver, the physical generation consumers
and their tests together.
[Batch E cadence results](01-environment-and-baseline.md#matched-doorway-cadence-replay-e2)

## Paired reversal cooldown (F-09) · Batch E · `app/counting/tripwire_counter.py`, doorway scenarios and reproductions

The direction-specific cooldown discarded a complete rapid re-entry after
a counted exit. Both line crossings of a complete opposite pair now need
stable-side flips to clear the prior direction's cooldown. An aborted pair
and a single-line jitter cycle keep the existing protection. The rapid
alternating case now gives 2 entries, 1 exit and balance 1 (E1).
Roll back the strong-pair flag and rearm rule together.

## Doorway gallery generations (F-10) · Batch E · `app/camera/{models,camera_manager}.py`, doorway and registry tests

An establishment key built from a raw source ID could bind the next person
to a previous visitor after the resolver split the track. The physical
generation owns the key for observations, refresh, active exclusion and
predecessor links. The queued event stores the key with its ID and capture
times. A validated appearance relink or swap can redirect the event's
evidence while the event retains its physical key. The split with orthogonal
embeddings now contributes two registry units (E1). The delayed and
midnight tests cover immutable queued keys and attribution. Roll back the
physical key and immutable payload consumers as one change.
[Batch E results and performance](01-environment-and-baseline.md#batch-e-results)

## Source-first doorway continuity · Batch E round 1 · resolver, replays and tests

Reserve physically plausible continuations before comparing geometry for
stitches. Keep separate physical generations after an unconfirmed claim,
with a reciprocal exchange allowed only for two independently supported
handoffs. A measured-point projection corroborates a short stitch when
the tracked box lags. A close motion prediction can also support the
return of a slow source still within tracker retention. Add a ReID-off
fragmentation metric to the live-path replay summaries.

E1 preserves all five flipped expected failures and the tie, singleton,
source-swap and five-second confirmation controls. Round 1 reduces the
5 fps split count from 153 to 27. The proxy ledger still shows 13
supported losses and eight recoveries, and neither C-R1-1 residual exit
returns under source-first continuity. All ML gates and the repeated
one- and four-camera G5 measurements pass. Keep the resolver, replay
diagnostics and continuity controls together when reverting this round.
[Batch E round 1 results](01-environment-and-baseline.md#batch-e-round-1)

## Provisional doorway progress transfer · Batch E round 2 · resolver, counter and camera manager

Apply a one-time crossing-progress seed when a different-source observation
wins both short-window rankings, lacks motion support, and arrives within
0.15 mean box heights. Keep the new physical identity and establishment
key. Start counting at the first new observation, consume the predecessor's
pending pair, and discard inherited progress across a spanned line.
Preserve the original paired sequence age and strength. Keep counted
direction and cooldowns on their owning generation. Hoist the tracker
retention constant out of the link scoring function.

The paired-line, displaced-wire, separate-person, ambiguity, expiry and
cooldown controls pass with the existing F-08 guards. The historical
single-wire matrix retains the round-1 event ledger and leaves the
proxy loss/recovery and 5 fps acceptance checks open.
[Batch E round 2 results](01-environment-and-baseline.md#batch-e-round-2)

## Desktop paired-line replay · Batch E · replay drivers and geometry test

Add `--desktop-paired-lines` to the cadence and live tracking replays. Validate the
desktop's default lines, gap, cooldown and direction as a live camera start request.
The historical single-line control reproduces round 2 exactly.

The paired-line E-r2 ledger records four proxy-supported losses and zero recoveries
against post-D. E-r1 and E-r2 both report 21/10 entries/exits at 5 fps against 27/14
on post-D. Applied seeds complete zero counts in the cadence matrix.
[Batch E paired-line results](01-environment-and-baseline.md#batch-e-paired-line-measurement)

## Restore post-D doorway continuity · Batch E round 3 · resolver, counter and camera manager

The single-line replay classified five guard-enabled additions as phantoms under
the existing proxy, so G6 selected the fallback. Restore post-D source and motion
stitching with its original count history. Keep F-09 paired cooldown rearm,
F-10 physical crossing keys, fragmentation and the desktop paired-line replay.
Restore the F-08 strict xfails for ambiguous stitches, inherited entry history
and a source swap within the original jump gate.

[Batch E round 3 results](01-environment-and-baseline.md#batch-e-round-3)

## Guarded doorway continuity · Batch E · resolver, counter and camera manager

Restore the owner-selected round-3 trial. A different-source doorway stitch
must win both spatial rankings by at least 0.01. The manager clears the
counted direction and both cooldowns on that stitch, preserving the physical
track and any pending line sequence. Restore the passing F-08 tie and
inherited-entry reproductions. The same-source swap and single-line jitter
cases document the remaining limitations as strict xfails.

[Guarded re-application results](01-environment-and-baseline.md#batch-e-guarded-re-application)

## Appearance cadence and admission (F-12, F-14) · Batch F · camera manager, appearance buffer, replay drivers and scheduling tests

At slow analysed cadence, target-rate frame intervals stretched both heads'
sampling and made the doorway consensus timeout expire first. The buffers now
pace requests on monotonic capture time. Fast samples are spaced by at least
one third of a second and expire after 10 seconds without an observation.
Quality samples are spaced by four seconds, keep two samples, and expire after
15 seconds. Worker request and completion timestamps remain separate.

The manager collects eligible candidates, determines doorway movement or Open
Space qualification, then admits each head's first needed sample ahead of the
oldest eligible unserved track. Equal waits use the stable track ID. A crossing
keeps first-sample priority through an unusable crop or rejected request. Pending
entry enrichment estimates the time to collect and poll the remaining fast or
quality samples using the shared analysed cadence estimator. The configured
timeout is the cold-start fallback. The five-second cap allows several
observations at the measured four-camera cadence and bounds the time a doorway
entry can wait for identity evidence. The crossing retains Batch E's immutable
physical payload.

CL-ACC-003 and both sampling-rate controls pass (E1). Sync and bounded
saturation controls assert the same priority and the bounded queue retries an
unserved track before newer work. Live and bounded replay share the manager
admission path. The G5 benchmark measures the extra per-second work. Revert the
buffer, manager, replay and test changes together to restore target-rate
sampling and the configured fixed wait.

## ReID age and queue outcomes (F-13, F-14) · Batch F · camera manager, worker, replay queue and regression tests

Request-to-poll age penalized work that completed promptly between slow
analysed frames. Work now has separate queue and request-to-completion limits
of 2.5 seconds for fast and six seconds for quality. The completion-to-poll
bound is twice the longest recent analysed interval, clamped to 2.5–5 seconds.
The eight-second absolute limit bounds their combined lifetime. Both modes
require the matching session, stream and run stamps and the resolver's exact
source mapping. The Open Space one-miss guard still requires the active visit,
one miss and no observed departure.

CL-ACC-004 and the queue-expiry and generation controls cover these rules (E1).
The diagnostic taxonomy for
Batch I distinguishes queue-admitted work, stale work by reason, rejected
submissions by reason, failed or empty inferences, cancellations, and recorded
samples. The service's replay and benchmark diagnostics carry the new totals.
The local ML contract stays at version 4. Revert the queue, result validation
and replay diagnostics together to restore the previous age policy.

## Quality-only same-day matches (F-14) · Batch F · establishment registry, unique visitor registry, camera manager and regression tests

Previously, a track with two usable quality samples and no fast vector never
entered establishment matching. A quality-only consensus can now match an
existing confirmed same-day visitor in a compatible gallery at cosine 0.82
and a 0.05 lead over the next eligible candidate. Active and recently entered
visitors follow the existing exclusions. Late enrichment also excludes
observations that overlap the original event and applies the entry exclusion at
the original crossing time. Quality-only refresh after midnight enriches the
stored doorway day. Unmatched or ambiguous evidence
keeps the existing unidentified-count path until usable evidence arrives.

The matched observation stores its existing visitor ID transactionally. A
subsequent fast descriptor rebinds the same physical observation, including
after registry restart. Quality-only matches settle immediately against a
confirmed record, with the same gallery retention. The match, ambiguity,
same-day boundary, recent-entry exclusion and restart controls pass (E1).
Revert the registry and manager enrichment together to restore the fast-only
entry point.

## Replay and workload validation · Batch F · `01-environment-and-baseline.md`, ReID scheduling and queue tests

The resumed run replaces the partial performance data with matched interleaved
runs from the accepted Batch E tree and the completed Batch F source. E1 passes
all five service gates and promotes CL-ACC-003 and CL-ACC-004 from strict xfails.
E2 matches every physical crossing, qualification and presence control. It
records changed visitor groupings and 1,138 → 3,239 fast admissions at 1 fps.
All 183 new 1 fps submission rejections are pending duplicates.

The valid four-camera doorway repeat measured 2.115 → 1.700 aggregate analysed
fps (−19.6%), +2.5% process CPU and +0.6% median RSS. That crossed G5, so the
benchmark stopped before the Open Space repeats. The other initial groups
were unmeasurable under host load or startup. The benchmark and replay data
are evidence for this batch. Reverting Batch F restores the Batch E schedule,
result admission and visitor matching paths.

[Batch F validation record](01-environment-and-baseline.md#batch-f-results)

## Evidence-driven fast ReID admissions · Batch F round 1 · camera manager, appearance buffer and scheduling tests

A shared capture-time budget replenishes one fast sample per camera per second
and permits a three-sample burst. Doorway admissions follow pending consensus.
Open Space can bank one early view and reserves one budget credit for the
first view, so the worker can finish a short visit's evidence while it still
passes the source and visibility checks. Once the first three valid samples
settle consensus, a new decision or a ten-second refresh can request another
view. Later views enrich the existing recent-view buffer while preserving the
fixed consensus. The shared estimator includes budget refill in the existing
capped pending-entry wait. The queue reports budget deferrals separately.

The five service gates pass, including CL-ACC-003 and CL-ACC-004. The E2
bounded occlusion trace restores identity evidence for visits 9, 10 and 20
under both modes. Reverting round 1 restores round 0's seconds-only fast
admission and variable evidence window.

[Batch F round 1 validation](01-environment-and-baseline.md#batch-f-round-1)

## Pre-entry fast evidence and fixed-count selection · Batch F round 2

Round 1 first requested doorway fast samples at the crossing, after some
tracks had already lost their usable views. The camera manager now keeps up
to three fast samples against the physical track and its paired sequence or
single-wire corridor. The bank uses the existing refill and burst, releases
unused evidence on expiry or an uncounted paired completion, and transfers its
samples only when an entry claims them. The pending entry can accept an
in-flight sample from that same bank. The queue carries the bank's frame
token, and the regular appearance resolver sees no speculative result.

Open Space keeps the three highest-ranked usable views among samples already
admitted in the first five seconds of selection. Ranking reuses the
confidence, box height and clipping checks. The existing refresh can still
update the recent-view descriptor. E1 covers the budget, transfer, expiry,
single-wire reversal, absence of speculative identity writes and fixed-count
selection. The E2 record gives the admission, grouping and per-visit evidence
comparisons. Reverting the round-2 service changes restores the post-crossing
doorway schedule and Open Space's first-three selection.

[Batch F round 2 validation](01-environment-and-baseline.md#batch-f-round-2)
## Batch G-a · Doorway recovery and clock discontinuities

### Crossing and identity recovery · F-20

The tripwire can consume a physical crossing before its first write reaches SQLite.
A failed initial write now reports the event ID, direction, camera and captured time
in the failure log and the camera's existing failed status. SQLite rolls back the
whole write. The failed movement has a terminal status and is absent from the ledger.

A pending entry is queued only after its initial ledger and establishment writes commit.
Its frozen crossing, physical source and evidence reference stay scoped to the original
session; a validated appearance correction can still redirect that event's evidence.
Enrichment retries the original event ID and removes the pending item on commit.
After a failed enrichment, the item uses the existing appearance buffers without
requesting extra samples on behalf of the retry. Up to five seconds after the original
wait deadline, it can still retry with available evidence. After that it writes the
existing `degraded_pending` terminal decision. A normal final attempt without an
identified visitor records a degraded `unidentified` estimate in the raw ledger.

Stop attempts enrichment first and settles any remaining durable pending entries for
that camera as degraded. Enterprise bind on service restart also settles interrupted
entries before any camera starts. A camera start recovers its own interrupted entries
within an already-bound service. If storage is down during stop, the durable pending
rows remain eligible for startup recovery. Submitted or previously settled raw entries
do not admit late enrichment. Capture timestamps, movement rows and embedding retention
are preserved throughout settlement and retries.

The shared gallery lock spans SQLite commit and rollback. Rollback invalidates visitor
bindings, galleries and signatures before another camera can match. The next match
reloads committed identities and observations. Open Space publishes its dated
observation signatures and drains finished visits only after checkpoint commit.

E1 covers the failed initial write, failure after gallery mutation, SQLite commit
failure, a matching observation on a second camera after rollback, same-ID retry,
stop and restart, and an Open Space checkpoint rollback across Manila midnight.
Rollback of this batch should revert the recovery, cache and transaction changes
together. Movements lost at the first failed write and terminal decisions already
written to SQLite are outside the source rollback.

### Capture time and checkpoint continuity · F-21

Doorway refresh throttles with monotonic elapsed time. An observation captured after
a wall-clock reversal can enrich the last stored span of its open doorway entry on
the original business day. New movements keep their capture timestamps and Manila
business dates. Open Space retains its capture-time timeline and starts a new run
when wall elapsed time and monotonic elapsed time diverge by more than five seconds.

The occupancy checkpoint preserves previously committed intervals and skips wall
timestamps at or below their latest endpoint. A backward step breaks continuity.
Once wall time passes the endpoint, the next checkpoint starts a new interval
without filling the gap. The first checkpoint after a service restart also starts
a new interval. Normal short checkpoint continuity, including across midnight,
is measured against the same five-second limit. The live balance cache expires
at the next captured movement or correction, and a wall reversal can invalidate
the cached balance before the last included event.

E1 covers a 15-minute backward step after a doorway entry, checkpoints on both
sides of midnight, and cross-camera entry/exit commits in both orders. The shared
establishment balance uses capture order and processes entries before exits at a
tie. With a later exit committed first at zero, the establishment's balance ends
at zero and the legacy incremental ledger ends at one. The same discrepancy occurs
at a tie when the exit commits first. The legacy ledger remains commit-ordered.
Its occupancy consumers are raw metrics summary and history
(`GET /metrics/summary` and `GET /metrics/history`), legacy report submission
snapshots, and standalone camera occupancy and corrections. Operational telemetry
takes peak occupancy from the establishment summary and current occupancy from
the live establishment balance. Its raw summary read supplies only the unsubmitted
and unsynced event counters. Retrofitting event order into the legacy consumers
or changing ties requires an owner decision under G1. The batch uses local API
contract 4 and the existing SQLite schema.

Four-camera doorway throughput fell 13.0% in the first matched benchmark. The
reverse repeat had 64.7% post-F and 48.4% G-a spread, leaving G5 unmeasurable on
this session. All 48 paired-line cadence cases and 12 cached tracking cases
matched post-F for crossings, final balance and unique counts (E2). Revert the
clock helper, balance window and checkpoint logic together to roll back the code.
Already committed interval boundaries survive source rollback.
[Batch G-a evidence](01-environment-and-baseline.md#batch-g-a)

## Batch G-b · Telemetry acknowledgement and pending reports

### Telemetry snapshot · F-22

- `app/api/reporting.py`, `app/config/report_config.py`, `app/camera/pipeline_manager.py`,
  and `app/storage/repositories/telemetry_repository.py` provide one local snapshot for
  the enterprise, ledger ID, insertion-sequence watermark, materialized daily summary,
  doorway balance and event backlog totals. A single SQLite transaction rebuilds any
  due daily summaries and reads the persisted counts and scope. The live camera state
  used for presence is sampled under the same enterprise lifecycle lock before the
  SQLite writer is reserved, so the snapshot never waits for camera locks while holding
  the SQLite writer.
- `src/features/camera/services/ml-service*.ts` and `src/features/sync/services/cloud-sync.ts`
  pin the backend POST to the token and enterprise that started the check-in. They send
  the same aggregate payload to the server, then acknowledge locally with the saved
  enterprise, ledger and `count_events.id` bound. The acknowledgement checks the current
  binding and ledger and updates only unsynced IDs through that bound. The watermark is
  a decimal string at the local API boundary to preserve SQLite integer precision.
- E1. Post-G-a counted one event in the outgoing backlog and its bodyless acknowledgement
  marked two after an earlier-timestamped late insert. `test_local_sync.py` verifies the
  materialized summary and the insertion boundary, repeated acknowledgement, an enterprise
  switch and a new ledger for the same enterprise. Vitest verifies a failed POST and
  switches before and during upload, including the pinned authorization header.

### Report outbox · F-23

- `app/storage/local_data_store.py`, `app/storage/session_store.py`,
  `app/camera/local_operations_service.py`, `app/camera/pipeline_manager.py`, and the
  reporting API select pending rows in SQL before paginating by `report_id`. The direct
  lookup uses both the report and the persisted submission ID. Both calls and the local
  status writes require the same enterprise binding. The existing `/reports/local`
  history response and its callers remain available.
- Background delivery visits each page once per pass. HTTP 400, 409, 413 and 422 mark
  the specific submission rejected. Other item-level HTTP failures leave it pending
  for the next pass and let later items proceed. HTTP 401, 403, 429, or a failure with
  no HTTP response stops the pass. A local paging or status-write failure also stops
  the pass, with unconfirmed submissions eligible on retry. The interactive submission
  uses the same outcome rules and retains the existing submission ID for retries.
- E1. On post-G-a, a report behind 501 settled rows was missing from both bounded
  history queries. `test_local_sync.py` checks both history limits, the scoped lookup,
  and cursor progress after the previous page has been acknowledged. Vitest checks
  transient and terminal outcomes, the stop conditions, and retry with the same ID.

The G4-approved local contract moves from 4 to 5 in `app/config/api_contract.py`,
`electron/ml-service-contract.ts`, `scripts/verify-ml-runtime.mjs`, and
`scripts/verify-installed-application.mjs`. Renderer types, contract tests, preload
mocks and the fake sidecar use the new version. The changes require no SQLite schema,
backend API or generated backend contract changes. No G1 decision is needed.

The 1 Hz summary worker retains its checkpoint and rebuild schedule and shares the
existing occupancy calculation with the new on-demand route. There are no changes
to per-frame work or measurements of counting accuracy. Rollback restores the renderer,
sidecar and release verifier versions together, using post-G-a as the source baseline.
Any acknowledgements already applied remain in the ledger. No database reset is required.

Report history views and finalized raw-data cleanup still use the bounded history
query. The new outbox paging is for report submission retries. F-18/F-19 restore
semantics and their backup, Dashboard and Reports consumers remain for Batch G-c.

The ML gates passed with Ruff clean, 196 files formatted, mypy clean across 196
files, Pyright at zero errors, warnings and information messages, and pytest at 777
passed, six xfailed and 37 subtests passed. Desktop type and lint checks passed,
and Vitest passed 512 tests across 85 files. The targeted Playwright runs passed
all six browser cases in `unified-reporting.spec.ts` and both Electron cases in
`ml-report-live-events.spec.ts` and `reports-layout.spec.ts`. Full end-to-end suites
and packaging are reserved for Phase 5.


## Batch G-c · Backup and restore continuity

F-18 and F-19 implement the approved G1+G4 decision to carry the shared doorway balance forward and disclose the
restart of same-day visitor matching. Backup format 2 carries one typed aggregate checkpoint (checkpoint version 1)
for the current Manila business date. The local ML API is contract 6 in the sidecar, Electron, both release verifiers,
and their fixtures. The backend reads existing format-1 backups and the desktop can restore their daily totals. They
have no checkpoint. New uploads use format 2. The desktop can still verify a pending format-1 upload against its
original digest. Both backend OpenAPI clients were regenerated with the shared generator.

- **Cutoff and live balance.** The backup rebuilds dirty days and reads the ledger inside one SQLite transaction. The
  cutoff is the latest doorway movement or correction used in the live balance at that snapshot. It does not advance
  during inactivity. Replay saturates after each exit, uses entries before exits at a timestamp tie, and applies
  corrections last, in SQLite insertion order. Entry / Exit cameras all feed this replay. Restoring the checkpoint
  uses its balance once and applies only local events strictly after its cutoff. Local rows at or before the cutoff,
  including delayed writes and tied corrections, remain in the ledger and in daily movement totals. An aggregate
  cannot determine if those rows were already represented in the saved balance. A local event recorded while recovery
  was pending participates in live balance if its event time is after the cutoff. Re-export rolls forward the
  checkpoint with later effective movements and preserves it during a temporary backward clock step.
- **Persistence and retries.** The checkpoint is kept in the existing daily-summary JSON and uploaded in the existing
  PostgreSQL backup JSON. No database migration is needed. Same-day totals and the checkpoint are merged in the
  transaction that records the server revision. A transaction failure keeps the previous revision and totals.
  Repeated and older revisions are ignored. The first restored totals and first restored checkpoint each win for
  that day. A later revision can fill either missing component without adding overlapping aggregates or replacing
  a balance already in use. This lets a totals-only copy and a balance-only copy complement each other. On the next
  business day only the historical daily totals are restored. A checkpoint-only copy restores a usable same-day
  balance and a day record with local movement totals only.
- **Reports and Open Space.** Reports show that returning visitors may be counted again on the affected day. The
  disclosure survives rebuilds, finalization and re-export. The tile uses that camera's saved Open Space unique
  estimate, including when an imported camera is assigned a different local ID. The saved camera profile must
  resolve to a local camera for the tile to inherit its total. A matching numeric ID alone can point to a different
  camera. The live tile refreshes after the restore commits. The area estimate adds zero live presence. A format-1
  source can supply an area baseline when its saved breakdown covers Open Space alone. A format-1 mixed-mode
  source has no separate area total. Live occupancy still follows camera availability, including after a restore.
  Historical and hourly occupancy use local time intervals. The legacy movement ledger continues to serve the
  older camera-specific views. VAR1, VAR2M and VAR3M continue to receive the existing daily and submitted aggregates
  through their existing forms. The portal's changes are confined to generated backup declarations.
- **Reconciliation.** The canonical digest includes the complete version-2 checkpoint and normalizes equivalent
  offset timestamps to UTC with microsecond precision. The digest excludes transport capture time and ledger-only
  baseline data. A timed-out PUT can be acknowledged by a matching GET without merging its own aggregates.
- **Rollback.** Revert the restore and backup changes together with the backend schema contract, generated clients,
  sidecar, Electron, verifiers and fixtures. An older backend cannot read an already uploaded format-2 payload.
  Restored balances and totals already written to a ledger cannot be undone by reverting source. No ledger or
  developer database was reset. Gallery state and visitor-level data are outside the backup. Batch H's sex-evidence
  work and Phase 5's full acceptance suites are outside this batch.

Evidence is E1. The post-G-b scenario retained two daily entries after recovery and reported live occupancy of
one where two was expected. In a separate post-G-b area-only restore, the site retained its one estimated visitor,
the area tile showed zero, and the day lacked a deduplication disclosure. The G-c fixtures cover both regressions
with SQLite, along with checkpoint boundary cases, commit failure and the local routes. The renderer tests cover
version mapping and digest reconciliation. PostgreSQL tests exercise the backend backup service's format-2 JSON
persistence and format-1 readback. These tests exercise restore correctness. Camera accuracy remains unmeasured.

### Resumed validation

| Area | Checks | Result |
| --- | --- | --- |
| ML service | Ruff check and format, mypy, Pyright | Clean, 196 files formatted and type-checked, Pyright 0 errors and 0 warnings |
| ML service | `uv run pytest -q` | 786 passed, 5 xfailed, 37 subtests passed |
| Desktop | `npm run type`, `npm run lint`, `npm test`, `npm run contracts:check` | Passed, including 516 unit tests across 85 files |
| Backend | Ruff check and format, mypy, Pyright | Clean, 209 files formatted and type-checked, Pyright 0 errors and 0 warnings |
| Backend | `uv run pytest` | 561 passed with 5 deprecation warnings. All 89 PostgreSQL integration tests passed against a disposable local PostgreSQL 17 container initialized with Alembic 0001. |
| Portal | `npm run type`, `npm test`, `npm run contracts:check` | Passed, including 328 unit tests across 58 files |
| Portal | `npm run lint` | Failed on the pre-existing `flex-shrink` canonicalization at `src/features/admin-dashboard/dashboard.css:260:3`. Post-G-b fails at the same byte-identical stylesheet. The architecture subcommand passed when run independently. |

Browser Playwright passed 19 cases across `unified-reporting.spec.ts` (7),
`unified-metrics.spec.ts` (5) and `open-space.spec.ts` (7). The restore case checked
that the disclosure appeared only on the restored day in light and dark mode.
Rendered contrast for the disclosure was 5.13:1 in light mode and 9.11:1 in dark mode.

The full desktop build preceded three targeted Electron cases. `dashboard-interactions.spec.ts`,
`ml-report-live-events.spec.ts` and `reports-layout.spec.ts` each passed. In the initial invocation,
the Dashboard and Reports test workers received SIGKILL at shutdown. The absolute Playwright output
path contained the sidecar workspace path, which matched Electron's process ownership check when
it inspected the parent of the fake sidecar. The rerun used the relative output path
`test-results/batch-g-c-electron`. Dashboard and Reports also passed on the post-G-b export.

[Gate logs](../../ml-service/evaluation/results/batch-g-c/gates/resumed/)

### Matched live benchmark (G5)

The comparison uses post-G-b tree `0381795973fca96b5165a8750909b4099668577e` and G-c on the same
host with the same synthetic 1080p input, Auto profile, zero viewers, 20 seconds of warmup and
60 seconds of measurement. All 12 windows were valid. The synthetic input exercises inference and
the periodic SQLite work. The populated restore cases use the deterministic ledger fixtures above.
CPU is expressed as a percentage of one logical core.

| Workload | Cameras | Aggregate analyzed fps, base → G-c | Process CPU, base → G-c | Peak RSS MiB, base → G-c |
| --- | ---: | ---: | ---: | ---: |
| Doorway | 1 | 4.37 → 4.28 (−2.1%) | 218.8 → 212.3 (−3.0%) | 677.1 → 673.5 (−0.5%) |
| Doorway | 4 | 3.65 → 3.67 (+0.5%) | 256.1 → 262.3 (+2.4%) | 1097.5 → 1105.4 (+0.7%) |
| Open Space | 1 | 3.02 → 4.33 (+43.4%) | 173.7 → 213.1 (+22.7%) | 675.5 → 676.5 (+0.1%) |
| Open Space | 4 | 3.73 → 3.82 (+2.4%) | 256.7 → 258.3 (+0.6%) | 1114.1 → 1094.3 (−1.8%) |
| Open Space, reverse order | 1 | 4.43 → 4.23 (−4.5%) | 218.3 → 212.5 (−2.7%) | 673.7 → 673.3 (−0.1%) |
| Open Space, confirmation | 1 | 4.38 → 4.38 (0.0%) | 216.5 → 218.5 (+0.9%) | 673.4 → 672.8 (−0.1%) |

The first one-camera Open Space pair exceeded the G5 CPU threshold during a large throughput
increase. Native inference took 224.5 ms at the median on the first post-G-b window and
178.0–196.0 ms in its repeats. G-c's one-camera Open Space throughput ranged from 4.23 to
4.38 fps throughout. The two repeat pairs met the throughput, CPU and RSS thresholds. The
initial CPU increase did not reproduce. These windows do not establish full-day or peak-load
performance.

[Benchmark logs and per-camera measurements](../../ml-service/evaluation/results/batch-g-c/benchmark/resumed/)

## Batch H · Daily sex evidence provenance

F-17 addresses overlapping evidence across observations. A doorway entry, its refresh,
and a linked exit can reuse the same retained views. The daily reducer now takes the
union of views before calculating quality-weighted visitor probabilities and rounding
the group totals. A view shared by two counting units goes to the confirmed binding
when available. Between equally confident bindings, the quality head wins. Remaining
ties follow capture time and observation ID. The selected head on each observation
continues to prefer quality evidence with fast as fallback.

The anonymous view key is the first 128 bits of SHA-256 over the camera session UUID
(doorway) or area run UUID (Open Space), original physical track generation and exact
monotonic request time encoded as a hexadecimal float. Doorway banking and appearance
remaps preserve the original source and time. Observation IDs, visitor IDs, model
versions and embedding contents are outside the key. The two heads can score the same
request, so they share its key. The selected head and model are stored alongside the
evidence. Using the receiving observation ID would give the same view a new key at each
write.

The keys and weighted contributions live in the existing private observation JSON.
The observation upsert replaces them together with the evidence columns and preserves
both when the update carries no model. A provenance-only update also marks the day for
rebuild. SQLite purges the payload with its observation at the existing 30-day cutoff.
Deduplication is scoped to each Manila business day, preserving evidence attribution
for an observation carried across midnight. Reports, sync and backup receive daily
aggregates. The local API stays at contract 6, backup at format 2 and the SQLite schema
requires no migration.

**F-16 owner decision.** The existing estimate display and fast-head eligibility are
retained. Reports can show a split based on thin coverage without surfacing the evidence
share or applying a minimum-coverage threshold. The fast model card records 0.8238
balanced accuracy and 0.0379 simulated share mean absolute error, outside its respective
0.85 and 0.03 gates. E3 on representative tourism footage remains blocked.

**Rollback and limits.** Revert the sample provenance, observation upsert, daily reducer
and fixtures together. The original evidence columns remain readable. Rows already
stored as aggregate-only lack recoverable view keys and retain their original weighting.
Finalized and submitted totals retain their existing lifecycle. Batch I's soak and alias
retirement remain outside this batch.

**E1.** A synthetic doorway entry and stitched exit carry four distinct views, with one
view scored by both heads. The fixture injects an enrichment write failure, retries the
same entry, refreshes it twice across UTC midnight and reopens SQLite before the final
daily rebuild. Post-G-c reports 0 male and 1 female. Batch H reports 1 male and 0 female.
Both report one unique visitor, one entry and one exit. Separate fixtures cover Manila
midnight, evidence expiry, backup exclusion, unresolved bindings, repeated request results,
evidence-free refreshes, a provenance-only update and parity for distinct views.

[Synthetic before and after logs](../../ml-service/evaluation/results/batch-h/e1/)

| Gate | Result |
| --- | --- |
| `uv run ruff check .` and `uv run ruff format --check .` | Passed. 196 files already formatted. |
| `uv run mypy .` and `uv run pyright` | 196 files with no mypy issues. Pyright 0 errors, 0 warnings, 0 informations. |
| `uv run pytest -q` | 792 passed, 5 xfailed, 37 subtests passed. |
| `npm run type`, `npm run lint` and `npm test` | Passed. Vitest 516 tests across 85 files. |
| Browser Playwright | 11 passed across `unified-reporting.spec.ts` and `enterprise-reports-history.spec.ts`, including the light and dark Reports cases and captures. |

Full end-to-end suites are reserved for Phase 5. Packaged builds were skipped because
the models, assets and contracts retain their existing versions.

[Gate logs](../../ml-service/evaluation/results/batch-h/gates/)

### Matched live benchmark (G5)

The comparison uses the ML service exported with `git archive` from post-G-c tree
`f311d2bfdcbc66579cddb1e2ae3694fee0e1a7b6`. Both versions ran the same synthetic
1080p input and model files on the same host, with Auto profile, zero viewers,
20 seconds of warmup and 60 seconds of measurement. The initial pass ran post-G-c
first. The repeat reversed the version order for each workload. Three affected
configurations received a confirmation pair. CPU is a percentage of one logical core.

| Workload | Cameras | Pair | Analysed fps, post-G-c → H | Process CPU, post-G-c → H | Peak RSS MiB, post-G-c → H |
| --- | ---: | --- | ---: | ---: | ---: |
| Doorway | 1 | Initial | 4.25 → 5.20 (+22.4%) | 212.0 → 209.9 (−1.0%) | 675.9 → 672.3 |
| Doorway | 1 | Reverse | 4.53 → 5.00 (+10.4%) | 207.4 → 209.3 (+0.9%) | 673.0 → 674.3 |
| Doorway | 4 | Initial | 3.65 → 3.77 (+3.3%) | 253.2 → 232.2 (−8.3%) | 1106.7 → 1093.3 |
| Open Space | 1 | Initial | 4.48 → 5.17 (+15.4%) | 217.7 → 215.0 (−1.2%) | 673.6 → 673.4 |
| Open Space | 1 | Reverse | 3.75 → 2.87 (−23.5%) | 184.2 → 202.9 (+10.2%) | 675.6 → 675.5 |
| Open Space | 1 | Confirmation | 2.92 → 2.97 (+1.7%) | 208.2 → 207.8 (−0.2%) | 676.9 → 676.2 |
| Open Space | 4 | Initial | 3.53 → 4.65 (+31.7%) | 242.6 → 243.4 (+0.3%) | 1095.1 → 1100.0 |
| Open Space | 4 | Reverse | 2.13 → 5.10 (+139.4%) | 209.7 → 249.9 (+19.2%) | 1118.8 → 1095.8 |

Nineteen of 22 windows were valid. Cameras were still starting when the measurement
opened in the two later four-camera doorway H windows and the four-camera Open Space
post-G-c confirmation. Capture threads also changed during the doorway reverse window.
Those pairs are excluded from the table. The one-camera Open Space confirmation did
not reproduce the reverse pair's throughput loss or CPU increase. In four-camera Open
Space, the mean of per-camera median detector inference times on post-G-c changed from
249.8 ms to 423.6 ms between valid windows. The four-camera raw CPU threshold was crossed
in the pair with the higher analysed frame rate. G5 is inconclusive for this session.
The synthetic stream admitted zero ReID tasks, so these windows do not measure the
cost of aggregating populated evidence.

[Benchmark commands and per-camera measurements](../../ml-service/evaluation/results/batch-h/benchmark/)

## Long-run reliability (F-24, F-25, F-26) · Batch I

**F-24 (E1 and live benchmark).** An injected SQLite stall during a doorway
crossing held up both capture publication and a status read on post-H. Crossing
and delayed enrichment persistence now run outside the capture/status lock.
The counting lock keeps each frame's state together. A separate doorway write
lock orders the session and generation check, ledger commit and reconnect or
error transition. Crossing data and monitoring-state snapshots are captured
while the status lock is held. The crossing, its observation and its monitoring
snapshot still commit together. Pending state and the saved timestamp are
published after commit. The injected-stall test holds the write open while
capture and status complete, then checks the saved crossing and the reconnect
state. A burst test and the 4-camera clip measurements show long gaps across
the cohort with similar per-camera progress, so the detector retains its
serialized inference lock and current admission policy.

**F-25 (E1).** Both heads expose successful embeddings as completed tasks,
exceptions escaping the crop call as failed tasks, and calls returning no
embedding as empty tasks. This preserves Batch F's `failed_inference` and
`empty_inference` definitions. Provider errors already handled within the model
return no embedding and retain their underlying model status and error. After
three consecutive failed or empty attempts, that head's `*_reid_evidence_degraded`
flag turns on. A successful embedding clears it. Stale and rejected tasks and
cancellations use their existing outcome classes. A late result from an ended
session records as stale without influencing the next session's success,
failure, latency or degradation metrics. The signal describes usable model
output. Sample admission, generation fencing, per-track consensus and reporting
eligibility keep their existing rules.

The pre-approved G4 local API contract moves from 6 to 7 in
`app/config/api_contract.py`, `electron/ml-service-contract.ts`,
`scripts/verify-ml-runtime.mjs` and `scripts/verify-installed-application.mjs`.
The Python response schema, renderer health type, compatibility tests, browser
fixtures and Electron fake sidecar carry the new fields and version where
applicable. Backup format 2 and SQLite revision 001 still apply.

**F-26 (E1).** A resolver retargets its source mappings and flattens alias
chains when tracks merge. Live processing keeps an alias while a source mapping
or pending doorway entry still refers to it. Shared gallery caches trim
bindings per camera after frames, during idle processing and at stop. The
retained keys cover recent resolver tracks, active or unsaved Open Space visits
and pending crossing events. Eviction covers stashed days and the retired
track's last learned view. A later observation can reload its day-scoped
binding from SQLite before matching. The same-day reload regression covers an
observation crossing the cache's day boundary and verifies that one camera's
retirement leaves another camera's binding available. Gallery and prototype
retention follow the existing policy.

**Rollback.** Revert Batch I together and pair the restored contract-6 desktop
with its matching sidecar. Cache and telemetry changes are in memory. The
transaction still writes the existing SQLite and backup formats.

**CXA-018 items carried into the final report.**

- A permanently blocked native capture read can outlive the bounded stop join.
  The warning and existing reconnect behavior remain. Consumers include the
  camera monitor and raw preview, stream settings, and Dashboard presence and
  occupancy where a stopped camera contributes observations.
- A blocked native detector call can delay Stop while it waits for counting;
  the process-wide inference lock can also delay other cameras. Live tracker
  fallback is still the existing BoT-SORT-to-ByteTrack path. A detector failure
  after startup can end the processing loop. Consumers include the camera
  controls and overlay, runtime health, Dashboard occupancy, and same-day
  visitor figures used in Reports, backup and telemetry.
- A native ReID call that outlives the bounded close can still leave its worker
  alive until the call returns. Runtime diagnostics expose worker liveness and
  evidence degradation, while native interruption and orphan-thread recovery
  are deferred. Affected consumers are runtime diagnostics, estimated unique
  visitor counts and daily aggregate sex estimates.

**Authorship and completion (Claude).** Codex wrote the code and the text above. It hit its usage limit
before it finished the replays, the benchmark and the targeted Playwright runs
(snapshot `I-interrupted` `268b0cc2`). Under the owner's 2026-11-29 override, Claude completed the batch:

- **No code edits.** Claude reviewed the partial code and changed no source.
- **Numbers re-run.** Claude re-ran every gate and measurement after the last source edit. The soak, lock,
  replay and G5 numbers in `01-environment-and-baseline.md` ("Batch I, Claude's runs") are Claude's. Codex's
  earlier runs under `batch-i/` are kept only as history.
- **Review.** The review in `08-batch-I-review.md` is therefore a self-review of Codex's code, with Claude's
  own measurements. This is disclosed in the final report.

## Final-review fixes (FR-1, FR-2, FR-4)

- **FR-1 (E1).** The tripwire can detect a crossing before the generation is checked or the
  write commits. The overlay and ordinary session snapshots use committed counts during that
  window. Each crossing writes its prospective counts to the ledger and monitoring snapshot
  in the same transaction as the establishment observation. After commit, the camera publishes
  the counts, any pending entry and the saved timestamp under one short capture/status lock
  hold. Stale writes and failures discard the tentative increment. A failed first write still
  consumes the detection and surfaces a failed camera state. Regressions cover a reconnect
  before the write lock and a reconnect waiting on a write, failures in both the ledger and
  session snapshot writes, and two crossings in one frame with only the first committed.
- **FR-2 (E1).** A same-day restore now saves the destination's last correction row ID alongside
  the local checkpoint. Corrections inserted after that marker apply at the cutoff in insertion
  order if their timestamps tie or fall behind it. Reports retain the original audit timestamps.
  Backup export calculates the balance checkpoint afresh and omits the destination marker.
  Tests cover a tie, a later correction, cache invalidation, backward clock steps, re-export and
  reopening the database. Historical correction handling is unchanged. A post-restore doorway
  movement with a wall timestamp at or before the cutoff can still be excluded from the shared
  balance. The movement still contributes to the daily entry or exit total.
- **FR-4 (E1).** A named head with zero usable weight can still record availability on a first
  observation. On refresh it has the same effect as an absent head, preserving the prior logit
  sum, weight, head and view provenance. A positive-weight refresh can replace that evidence.
  Tests exercise all three refreshes and the resulting daily aggregate.

The focused regression run on the pre-fix export reproduced eight failing cases. The 250 ms
synthetic write stall measured raw publication at 268.435 ms on post-H and 0.034 ms with these
fixes. The corresponding status reads took 271.021 ms and 2.366 ms. These timings describe
one injected stall per version. [Probe and regression logs](../../ml-service/evaluation/results/final-fixes/)

The paired-line cadence replays (E2) matched every crossing row across ByteTrack and BoT-SORT,
three sample rates and two phases with Fast ReID and the live queue. The dense doorway clip
matched 53 crossing rows across 12 runs (36 entries and 17 exits), and the controlled occlusion
clip matched 30 across 12 runs (17 entries and 13 exits). Both before/after JSON reports were
byte-identical. [Replay comparison](../../ml-service/evaluation/results/final-fixes/replay-comparison.txt)

All five ML gates passed after the final source edit. Pytest recorded 803 passed, 5 expected
failures and 37 passed subtests. The first targeted browser run missed the camera startup toast.
That case passed on `new-ui` and on the final single-worker rerun, which also passed the restore
disclosure case. [Gate logs](../../ml-service/evaluation/results/final-fixes/gates/)

**Rollback.** Revert this fix round together to restore the post-I behavior. Contract 7, backup
format 2 and SQLite revision 001 use the same shapes. The destination marker is an extra field
in local summary JSON. Reverting can suppress same-day corrections at or before the restore
cutoff again.
