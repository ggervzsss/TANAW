# Desktop ML Accuracy · Codex Validation

Validated on [START](/home/ggervzsss/Projects/TANAW/desktop-tanaw/docs/desktop-ml-accuracy/01-environment-and-baseline.md:1), commit `1962487c206a8a94e0c34ad6d2a2302f6c15b132` on `desktop-ml-improvements`. The 13 Claude findings yield **5 Confirmed, 8 Revised, 0 Refuted**. The two requested CXA findings and one additional CXV finding are confirmed separately. E1 records a deterministic reproduction or a passing characterization at START. E2 here is limited to real cached box sequences through the installed tracker. Frequency, accuracy and site-specific effect size remain unmeasured. [Evidence standard](/home/ggervzsss/Projects/TANAW/desktop-tanaw/docs/desktop-ml-accuracy/00-implementation-prompt.md:159)

## Summary

| Finding | Verdict | Severity | Evidence now | Test or check | Affected figure |
| --- | --- | --- | --- | --- | --- |
| CL-ACC-001 | Revised | High | E2 + E1 | [test_sparse_walker_produces_a_countable_track](/home/ggervzsss/Projects/TANAW/desktop-tanaw/ml-service/tests/test_accuracy_reproductions.py:86) | Entries, exits and zone presence can fall. Unique visitors can fall if unseen or rise if a track splits. |
| CL-ACC-002 | Confirmed | High | E1 | [test_slow_open_space_frames_confirm_one_visit](/home/ggervzsss/Projects/TANAW/desktop-tanaw/ml-service/tests/test_accuracy_reproductions.py:111) | Open Space presence, qualified visits and unique visitors fall in the continuous slow-frame case. |
| CL-ACC-003 | Revised | Medium | E1 | [test_one_hz_doorway_has_consensus_by_pending_entry_deadline](/home/ggervzsss/Projects/TANAW/desktop-tanaw/ml-service/tests/test_accuracy_reproductions.py:140) | Fewer samples by the entry deadline. More degraded counts and lower sex evidence are possible. |
| CL-ACC-004 | Revised | Medium | E1 | [test_fast_result_ready_for_the_next_doorway_frame](/home/ggervzsss/Projects/TANAW/desktop-tanaw/ml-service/tests/test_accuracy_reproductions.py:193) | Fast identity and sex evidence fall. Repeat visitors can add degraded unique units. |
| CL-ACC-005 | Revised | Medium | E1 | [test_doorway_does_not_cross_between_distinct_people_on_a_stitch_tie](/home/ggervzsss/Projects/TANAW/desktop-tanaw/ml-service/tests/test_accuracy_reproductions.py:211), [test_distinct_doorway_entrant_does_not_inherit_predecessor_entry](/home/ggervzsss/Projects/TANAW/desktop-tanaw/ml-service/tests/test_accuracy_reproductions.py:234) | Phantom exits raise exits and may lower occupancy. Inherited entry history can suppress entries and lower occupancy. |
| CL-ACC-006 | Confirmed | Medium | E1 | [test_stationary_feet_do_not_cross_when_box_top_is_truncated](/home/ggervzsss/Projects/TANAW/desktop-tanaw/ml-service/tests/test_accuracy_reproductions.py:284) | False movements can raise entries or exits. Open Space edge presence can move in either direction. |
| CL-ACC-007 | Revised | Low | E1 | [test_tracking_confidence_filters_tracks_used_by_tanaw](/home/ggervzsss/Projects/TANAW/desktop-tanaw/ml-service/tests/test_accuracy_reproductions.py:300) | Too many tracks reach TANAW's continuity logic for a stricter request. The net impact on counts can go either way. |
| CL-ACC-008 | Confirmed | Medium | E1 | [test_open_space_presence_uses_observed_tracks_during_missing_grace](/home/ggervzsss/Projects/TANAW/desktop-tanaw/ml-service/tests/test_accuracy_reproductions.py:312) (passes) | Open Space and establishment live occupancy can dip during one missed sample. |
| CL-ACC-009 | Confirmed | Low | E1 | [test_open_space_keeps_a_result_through_one_missing_frame](/home/ggervzsss/Projects/TANAW/desktop-tanaw/ml-service/tests/test_accuracy_reproductions.py:333) | Less evidence for Open Space unique visitors and aggregate sex totals. Presence is independent of this result. |
| CL-ACC-010 | Revised | High | E0 | Source comparison | Offline results can miss cadence and queue effects. No direct production count changes. |
| CL-ACC-011 | Revised | Low | E1 live, E0 offline | [test_live_appearance_remap_preserves_partial_doorway_crossing](/home/ggervzsss/Projects/TANAW/desktop-tanaw/ml-service/tests/test_accuracy_reproductions.py:361) (passes) | Live tripwire state stays in place. Offline movement totals can diverge in either direction. |
| CL-ACC-012 | Revised | Low | E1 | [test_shared_balance_trace_with_missed_entry_or_exit](/home/ggervzsss/Projects/TANAW/desktop-tanaw/ml-service/tests/test_accuracy_reproductions.py:380) (passes) | A missed exit can inflate the live balance. A missed entry can depress it before the floor absorbs the error. |
| CL-ACC-013 | Confirmed | Medium | E1 mechanics, E0 site impact | [test_one_usable_sex_estimate_among_100_is_reported_as_even_split](/home/ggervzsss/Projects/TANAW/desktop-tanaw/ml-service/tests/test_accuracy_reproductions.py:408) (passes) | Daily and monthly male/female figures are pulled toward an even split. Total visitors stay at 100 in the fixture. |
| CXA-004 | Confirmed | Medium | E1 | [test_completed_paired_reversal_rearms_entry_without_waiting_for_cooldown](/home/ggervzsss/Projects/TANAW/desktop-tanaw/ml-service/tests/test_accuracy_reproductions.py:426) | One genuine movement and its occupancy delta are lost in the rapid alternating cycle. |
| CXA-021 | Confirmed | High | E1 API, E0 UI trace | [test_local_api_never_serializes_sex_evidence_on_a_track](/home/ggervzsss/Projects/TANAW/desktop-tanaw/ml-service/tests/test_accuracy_reproductions.py:448) | A person-level sex estimate is exposed through local runtime state and developer labels in both modes. Aggregate counts are unaffected by the exposure itself. |
| CXV-001 | Confirmed | High | E1 | [test_weak_detection_of_stationary_person_preserves_active_tracker_id](/home/ggervzsss/Projects/TANAW/desktop-tanaw/ml-service/tests/test_accuracy_reproductions.py:478) | A weak observation can break continuity, lowering movement and presence counts or fragmenting a repeat visitor. |

## Findings

### CL-ACC-001 · Sparse association and activation suppress countable tracks

Codex · detector tracker · High · confirmed defect

E2 for emitted-box coverage on cached sequences and E1 for a synthetic missed entry · high confidence in mechanism, medium in transfer to live scenes

**Root cause.** Ultralytics constructs ByteTrack and BoT-SORT from YAML. ByteTrack uses a unit step, advances one frame per update and checks expiry after association with a strict greater-than test. The configured 45 and 60 frames are nominally 45 and 60 seconds at 1 fps, 112.5 and 150 seconds at 0.4 fps, and about 48–49 and 64–65 seconds at START's 0.92–0.94 fps. Those are buffer durations. The final matching opportunity can extend beyond them. Both trackers use score-fused IoU with these configs. The first-stage cost bound of 0.78 requires `IoU × score ≥ 0.22`. The unconfirmed bound of 0.70 requires `IoU × score ≥ 0.30`. At score 0.35 the respective IoUs are about 0.629 and 0.857. New tracks activate immediately on update one. Later unconfirmed tracks can be repeatedly recreated when the next sampled box fails the bound. When a frame emits no tracks, the Ultralytics callback leaves the original detections in that frame's result. TANAW gives them negative IDs, ignores them for both counting resolvers and can draw them as unconfirmed in Entry/Exit. The person can be visible in the preview and absent from the count. [Tracker call](/home/ggervzsss/Projects/TANAW/desktop-tanaw/ml-service/app/detection/yolo_detector.py:281) · [ByteTrack YAML](/home/ggervzsss/Projects/TANAW/desktop-tanaw/ml-service/app/detection/tracker_configs/bytetrack.yaml:6) · [BoT-SORT YAML](/home/ggervzsss/Projects/TANAW/desktop-tanaw/ml-service/app/detection/tracker_configs/botsort.yaml:6) · [Construction](/home/ggervzsss/Projects/TANAW/desktop-tanaw/ml-service/.venv/lib/python3.14/site-packages/ultralytics/trackers/track.py:61) · [Empty output fallback](/home/ggervzsss/Projects/TANAW/desktop-tanaw/ml-service/.venv/lib/python3.14/site-packages/ultralytics/trackers/track.py:92) · [Activation](/home/ggervzsss/Projects/TANAW/desktop-tanaw/ml-service/.venv/lib/python3.14/site-packages/ultralytics/trackers/byte_tracker.py:119) · [Update time](/home/ggervzsss/Projects/TANAW/desktop-tanaw/ml-service/.venv/lib/python3.14/site-packages/ultralytics/trackers/byte_tracker.py:276) · [High-stage threshold](/home/ggervzsss/Projects/TANAW/desktop-tanaw/ml-service/.venv/lib/python3.14/site-packages/ultralytics/trackers/byte_tracker.py:325) · [Unconfirmed match and expiry](/home/ggervzsss/Projects/TANAW/desktop-tanaw/ml-service/.venv/lib/python3.14/site-packages/ultralytics/trackers/byte_tracker.py:359) · [BoT-SORT cost](/home/ggervzsss/Projects/TANAW/desktop-tanaw/ml-service/.venv/lib/python3.14/site-packages/ultralytics/trackers/bot_sort.py:210) · [Unit step](/home/ggervzsss/Projects/TANAW/desktop-tanaw/ml-service/.venv/lib/python3.14/site-packages/ultralytics/trackers/utils/kalman_filter.py:45) · [Negative IDs](/home/ggervzsss/Projects/TANAW/desktop-tanaw/ml-service/app/detection/yolo_detector.py:255) · [Resolver](/home/ggervzsss/Projects/TANAW/desktop-tanaw/ml-service/app/tracking/identity_resolver.py:156) · [Unconfirmed overlay](/home/ggervzsss/Projects/TANAW/desktop-tanaw/ml-service/app/camera/camera_manager.py:1784)

**Reproduction.** After one empty tracker update, a 32 px wide synthetic person moves across the tripwire in 40 px steps. ByteTrack and BoT-SORT return zero countable entries at 1 and 0.5 fps. The same trajectory with five times as many samples produces one entry in each control. The larger steps have zero adjacent IoU. The fixture tests startup continuity for a person appearing after a run has started. [Sparse-walker test](/home/ggervzsss/Projects/TANAW/desktop-tanaw/ml-service/tests/test_accuracy_reproductions.py:86)

I reran both numeric scratch probes. Rates in the table are the actual index-subsampled rates, and each ratio is emitted confident boxes over supplied boxes scoring at least 0.35. Each row reproduces Claude's rounded shares.

| Cache | Tracker | Original | Near 1 fps | Near 0.5 fps |
| --- | --- | --- | --- | --- |
| Controlled occlusion (4.98 / 1.00 / 0.50 fps) | ByteTrack | 1292/1335 (97%) | 235/270 (87%) | 94/130 (72%) |
| Controlled occlusion | BoT-SORT | 1300/1335 (97%) | 237/270 (88%) | 94/130 (72%) |
| Dense doorway (2.85 / 0.95 / 0.47 fps) | ByteTrack | 1482/1570 (94%) | 446/525 (85%) | 213/272 (78%) |
| Dense doorway | BoT-SORT | 1501/1570 (96%) | 449/525 (86%) | 220/272 (81%) |
| Walking crowd (3.00 / 1.00 / 0.50 fps) | ByteTrack | 551/657 (84%) | 112/236 (47%) | 46/122 (38%) |
| Walking crowd | BoT-SORT | 549/657 (84%) | 114/236 (48%) | 47/122 (39%) |

The walking-cache 1 fps slice contains 152 same-positive-ID pairs at or above the script's 0.25 confidence cut at both endpoints. Raw pair IoU is below 0.22 in 32.2% of pairs. Median and p90 centroid displacement are 0.19 and 0.77 first-box heights. These are raw pair geometry, while matching uses predicted geometry and fused costs. The scripts use one sampling phase, do not exercise irregular dispatch, and feed already tracked detections back into the tracker. The IoU script groups by cached ID, including any negative placeholder ID meeting its filter. An independent check found all 152 matched IDs in that slice were positive. The original cache can omit detector boxes or contain its own splits and merges. These selection effects have an unknown direction. The coverage ratio measures returned box slots, with cached reference IDs only available for emitted slots in the fragmentation totals. Ground-truth matches and counting outcomes are outside what the probe measures. [Claude's numeric method](/home/ggervzsss/Projects/TANAW/desktop-tanaw/docs/desktop-ml-accuracy/02-claude-architecture-review.md:9)

**User-visible impact.** The synthetic entry falls from one to zero. Missed activation can lower either movement total or the observed zone population. Fragmentation can add repeat visitors if ReID fails to recover continuity. Lost-track reuse can also merge distinct people.

**Proposed fix · Performance · Gates.** Separate the elapsed-time loss budget from motion association and measure both gates independently. Preserve confirmation or establish a separate false-activation budget before allowing single-observation activation. A custom distance function alone cannot change the hard-coded unconfirmed threshold, and a wider motion gate can worsen wrong-person assignment. Benchmark candidate-pool growth and the actual product path, including CXV-001. Run deterministic negative controls and both cadence and queue modes before selecting parameters. Apply G5 if the measured cost exceeds the performance budget.

### CL-ACC-002 · Slow frames repeatedly reset Open Space visits

Codex · Open Space · High · confirmed defect

E1 · high confidence

With the default 2 s grace, `update` ticks before applying current observations and discards unconfirmed visits that exceeded the grace. Live also pre-ticks via `_tick_area(has_frame=True)`, so reordering only `AreaVisitTracker.update` leaves a second expiry path. The >5 s interruption path is a separate bound. The 20-sample synthetic fixtures produce presence `0,1,…,1` and one qualified terminal visit at 1.0, 1.9 and 2.0 s. At 2.1 and 2.5 s they produce twenty zeros and zero visits. A single miss at the four-camera START cadence spans about 2.13–2.17 s between sightings. Widening the continuity budget also affects what qualifies for uninterrupted dwell and what happens when a person leaves unseen. Use a consistently ordered expiry rule across both calls with a bounded, validated same-track grace. Keep observed presence and dwell qualifications explicit and take G1 for a change to their definition. This work should be constant per active track. [Area defaults](/home/ggervzsss/Projects/TANAW/desktop-tanaw/ml-service/app/config/open_space_config.py:19) · [Visit expiry](/home/ggervzsss/Projects/TANAW/desktop-tanaw/ml-service/app/analytics/open_space.py:83) · [Live pre-tick](/home/ggervzsss/Projects/TANAW/desktop-tanaw/ml-service/app/camera/camera_manager.py:1941) · [Area frame path](/home/ggervzsss/Projects/TANAW/desktop-tanaw/ml-service/app/camera/camera_manager.py:1998) · [Slow-frame test](/home/ggervzsss/Projects/TANAW/desktop-tanaw/ml-service/tests/test_accuracy_reproductions.py:111)

**User-visible impact.** In this continuous-observation case zone presence is low by one and one qualified visit is missing. That can lower both establishment live occupancy and Open Space unique visitors. A confirmed visit split after a transient gap can instead inflate unique visitors if the gallery cannot merge it.

### CL-ACC-003 · Frame-based sampling can miss the doorway consensus deadline

Codex · ReID and daily unique visitors · Medium · confirmed defect

E1 for the deadline scenario · high confidence in timing, medium in effect on unique counts

**Root cause.** At a 9 fps target the fast interval is three updates, the quality interval 36 updates and its TTL 135 updates. At 1 analysed fps these are 3, 36 and 135 elapsed seconds respectively. The fast buffer retains the default 90-update TTL. On a clean doorway track first seen at t=0, fast submissions at 0, 3 and 6 s yield consensus at the next poll, about t=7 s. The quality pair, when enabled and eligible, becomes usable around t=37 s. Open Space records a result at the incremented area index, and `record_sample` overwrites `last_sampled_frame`. With next-frame polling that adds another update to the spacing between requests there. The doorway pending wait defaults to 2 s from crossing, with a flush on a later analysed frame. At timeout a final write can already use one clean fast sample and attach sex evidence independently of identity consensus. An early crossing can settle with little or no evidence. The claim that most entries settle with 0–1 samples has no measured rate. [Buffer configuration](/home/ggervzsss/Projects/TANAW/desktop-tanaw/ml-service/app/camera/camera_manager.py:584) · [Request and record clocks](/home/ggervzsss/Projects/TANAW/desktop-tanaw/ml-service/app/reid/appearance_buffer.py:95) · [Doorway poll order](/home/ggervzsss/Projects/TANAW/desktop-tanaw/ml-service/app/camera/camera_manager.py:1608) · [Area index order](/home/ggervzsss/Projects/TANAW/desktop-tanaw/ml-service/app/camera/camera_manager.py:2040) · [Pending wait](/home/ggervzsss/Projects/TANAW/desktop-tanaw/ml-service/app/config/camera_config.py:121) · [Flush](/home/ggervzsss/Projects/TANAW/desktop-tanaw/ml-service/app/camera/camera_manager.py:2313) · [Final observation evidence](/home/ggervzsss/Projects/TANAW/desktop-tanaw/ml-service/app/camera/camera_manager.py:2565)

**Reproduction.** A clean 1 Hz synthetic track is visible from t=0, an entry is queued at t=1, and every requested result is ready 300 ms later for the following poll. At the t=3 deadline the track still lacks fast consensus despite three eligible samples having had time to complete under the intended cadence. The case drives the live sampling, poll and pending-entry paths without asserting a downstream gallery decision. [Consensus deadline test](/home/ggervzsss/Projects/TANAW/desktop-tanaw/ml-service/tests/test_accuracy_reproductions.py:140)

**User-visible impact.** Little evidence can increase provisional or degraded reports and cause repeated visitors to count again. Total movements keep their own ledger. Aggregate sex evidence can also be lower. The effect on a given day's split is unmeasured.

**Proposed fix · Performance · Gates.** Pace both buffers in monotonic time, retain separate requested and completed timestamps, and measure actual consensus and pending-age distributions before changing the hold. Confirm the resulting load on the live bounded queue. Per-second work can rise above START, so apply G5 if it exceeds budget.

### CL-ACC-004 · Fast results expire on poll age even when the worker finishes promptly

Codex · ReID · Medium · confirmed defect

E1 · high confidence in the age rule, medium in site impact

**Root cause.** The age check uses request-to-poll time and accepts exactly 2.5 s. The worker records `completed_at`, and the consumer's check does not read it. Entry/Exit polls at the start of the next analysis and uses its processing clock. It supplies the prior frame's processing-start timestamp as `requested_at` even though submission follows detection. Open Space supplies the analysed frame's observation timestamp and polls after the next detection step. The endpoint at 0.4 fps exactly can succeed if the relevant clock interval is exactly 2.5 s. A worker's 300 ms turnaround fits inside the poll gap and adds no separate 300 ms to that age check. The 6 s quality path and previously accepted evidence also qualify the claim that every entry degrades. [Doorway consumer](/home/ggervzsss/Projects/TANAW/desktop-tanaw/ml-service/app/camera/camera_manager.py:1608) · [Area consumer](/home/ggervzsss/Projects/TANAW/desktop-tanaw/ml-service/app/camera/camera_manager.py:2097) · [Request timestamp](/home/ggervzsss/Projects/TANAW/desktop-tanaw/ml-service/app/camera/camera_manager.py:2199) · [Age comparison](/home/ggervzsss/Projects/TANAW/desktop-tanaw/ml-service/app/camera/camera_manager.py:2409) · [Completion timestamp](/home/ggervzsss/Projects/TANAW/desktop-tanaw/ml-service/app/reid/async_worker.py:172)

**Reproduction.** A result completed at 0.3 s is kept when polled at 2.5 s. At 2.6 s it leaves zero retained samples and increments the stale counter to one. [Fast result test](/home/ggervzsss/Projects/TANAW/desktop-tanaw/ml-service/tests/test_accuracy_reproductions.py:193)

**User-visible impact.** More lost fast evidence can turn recognizable repeats into degraded unique units and lower the aggregate sex evidence share. This does not ensure a loss on every camera or every sample.

**Proposed fix · Performance · Gates.** Separate queue delay, execution, delivery and track lifetime. Retain only compatible session and track generations and enforce an absolute lifetime cap. Record accepted and stale results by reason and clock interval. Polling more often or widening retention needs live queue and memory verification, with G5 if performance exceeds budget.

### CL-ACC-005 · Ambiguous and singleton motion stitches share crossing state across people

Codex · Entry/Exit motion continuity · Medium · confirmed defect

E1 · high confidence in the two counterexamples, medium in frequency

**Root cause.** Doorway `motion_match_margin=0.0` allows exact score ties. The resolver first applies availability, age and distance gates, then awards the best state using a 72% distance and 28% IoU score. An accepted stitch reuses the stable ID and therefore its last point, line state and last counted direction. A wrong stitch with a single candidate survives even a positive ambiguity margin, because the runner-up score remains −1 and the candidate score is nonnegative. If an outward crossing is plausible geometrically, the inherited history may generate a false exit and rearm the next entry. Thus a nearby replacement alone does not guarantee a missed entry. [Doorway configuration](/home/ggervzsss/Projects/TANAW/desktop-tanaw/ml-service/app/camera/camera_manager.py:602) · [Counting ID by source](/home/ggervzsss/Projects/TANAW/desktop-tanaw/ml-service/app/camera/camera_manager.py:1623) · [Candidate assignment](/home/ggervzsss/Projects/TANAW/desktop-tanaw/ml-service/app/tracking/identity_resolver.py:179) · [Gates and score](/home/ggervzsss/Projects/TANAW/desktop-tanaw/ml-service/app/tracking/identity_resolver.py:311) · [Counter state](/home/ggervzsss/Projects/TANAW/desktop-tanaw/ml-service/app/counting/tripwire_counter.py:127) · [Same-direction guard](/home/ggervzsss/Projects/TANAW/desktop-tanaw/ml-service/app/counting/tripwire_counter.py:193)

**Reproduction.** The dense-doorway cache has up to 14 boxes per sample, all with positive IDs in its peak frame. In the synthetic tie, two equidistant lost predecessors give a new person a stale point across a single tripwire. The trace records one phantom exit. In a second fixture A enters and is lost. B appears nearby, walks around the finite tripwires without crossing outward, then crosses both inward. The shared state suppresses B's entry even after the cooldown. The trace records one entry instead of two. [Tie test](/home/ggervzsss/Projects/TANAW/desktop-tanaw/ml-service/tests/test_accuracy_reproductions.py:211) · [Singleton test](/home/ggervzsss/Projects/TANAW/desktop-tanaw/ml-service/tests/test_accuracy_reproductions.py:234)

**User-visible impact.** A false exit raises the exit total and can lower live occupancy above the zero floor. A missed second entry lowers entry totals and occupancy. Either error depends on geometry and the continuity evidence.

**Proposed fix · Performance · Gates.** Require stronger evidence before carrying a predecessor's trajectory across a line. Check candidate ambiguity and minimum absolute link evidence, including singleton links, and add clear positive controls for real reacquisition. Reset or suspend physical transition state when continuity is unresolved. Measure candidate work in crowded sequences. Take G1 if the definition of a valid entry changes.

### CL-ACC-006 · A centroid change can register as a physical crossing

Codex · geometry · Medium · accuracy risk

E1 for the doorway geometry · high confidence in mechanism, medium in typical exposure

The detector sets both centroid and counting point to the box centre. Entry/Exit uses that point and Open Space normalizes it to apply the polygon test. In a 200 × 200 synthetic scene, an unchanged bottom at y=120 and a top moving from y=0 to y=80 moves the centroid from y=60 to y=100, crossing paired lines at y=68 and y=88. The counter emits one entry from stationary feet. The reverse fixture would move the apparent geometry the other way. Pose and truncation can also make a bottom-centre proxy unstable. Compare candidate anchors with labelled geometry and existing calibrations before changing the default. A change to what a crossing or presence means needs G1. Constant work per box is expected. [Counting point](/home/ggervzsss/Projects/TANAW/desktop-tanaw/ml-service/app/detection/yolo_detector.py:262) · [Doorway point](/home/ggervzsss/Projects/TANAW/desktop-tanaw/ml-service/app/camera/camera_manager.py:1695) · [Open Space point](/home/ggervzsss/Projects/TANAW/desktop-tanaw/ml-service/app/camera/camera_manager.py:2014) · [Stationary-feet test](/home/ggervzsss/Projects/TANAW/desktop-tanaw/ml-service/tests/test_accuracy_reproductions.py:284)

**User-visible impact.** False movements can raise entry or exit counts and change occupancy. A false entry can reach the unique-visitor ledger. Open Space can also flicker at the zone edge. The fixture measures the doorway effect only.

### CL-ACC-007 · The tracking-confidence request saturates at 0.08

Codex · detector and association · Low · confirmed defect

E1 for the inert request interval · high confidence in mechanism, medium in count impact

**Root cause.** The detector passes `min(request, 0.08)` and applies no higher filter to returned scores. Requests below 0.08 still change the detector argument, within the permitted 0.01–0.95 range and the constraint that tracking confidence must be at most counting confidence. The default is 0.15 and the separate counting floor is 0.35. The lower-confidence rows can reach upstream continuity and presence-key updates before the counting-quality check. The rationale of protecting low-score matches is contradicted by CXV-001 under the pinned tracker and current YAMLs. [Request validation](/home/ggervzsss/Projects/TANAW/desktop-tanaw/ml-service/app/config/camera_config.py:94) · [Threshold ordering](/home/ggervzsss/Projects/TANAW/desktop-tanaw/ml-service/app/config/camera_config.py:150) · [Detector floor and output](/home/ggervzsss/Projects/TANAW/desktop-tanaw/ml-service/app/detection/yolo_detector.py:261) · [Continuity consumers](/home/ggervzsss/Projects/TANAW/desktop-tanaw/ml-service/app/camera/camera_manager.py:1620)

**Reproduction.** A fake detector supplies positive-ID boxes at 0.26 and 0.90. The real TANAW adapter returns both for requests of 0.10 and 0.30. The test expects the 0.26 track to reach TANAW only in the lower setting. [Tracking-confidence test](/home/ggervzsss/Projects/TANAW/desktop-tanaw/ml-service/tests/test_accuracy_reproductions.py:300)

**User-visible impact.** A stricter request does not remove lower-confidence context. Its downstream effect can go either way through continuity or identity. The fixture does not change the 0.35 counting floor or prove a change to movement totals.

**Proposed fix · Performance · Gates.** Define the public threshold separately from detector and tracker internals. Verify that a higher user-facing threshold can exclude downstream evidence while weak internal continuation still works. Use CXV-001 and the cadence tests together because filtering before physical continuity can introduce new fragmentation. No contract version change is needed if shape and types stay the same. G1 applies if the reporting definition changes.

### CL-ACC-008 · Open Space live presence excludes a confirmed visit during a missed observation

Codex · Open Space live occupancy · Medium · accuracy risk

E1 for the existing semantics · high confidence in behavior, medium in site effect

Presence is the size of `_fresh`. At 1 Hz, the passing trace confirms one qualified visit, removes its observation for one frame and shows presence zero, one temporarily missing track and one still-active visit. The next sighting at the exact 2 s grace boundary restores presence without ending the visit. The cache coverage share in CL-ACC-001 cannot be used as a frequency estimate of this flicker. The camera's zone presence feeds the establishment live total. An approved short hold could smooth isolated misses and overstate presence after an actual exit. G1 is needed before adopting a hold. Validate expiry and reported availability independently. [Presence and missing counters](/home/ggervzsss/Projects/TANAW/desktop-tanaw/ml-service/app/analytics/open_space.py:156) · [Establishment live input](/home/ggervzsss/Projects/TANAW/desktop-tanaw/ml-service/app/camera/pipeline_manager.py:649) · [Presence characterization](/home/ggervzsss/Projects/TANAW/desktop-tanaw/ml-service/tests/test_accuracy_reproductions.py:312)

### CL-ACC-009 · Open Space discards an on-time ReID result during a one-frame miss

Codex · Open Space ReID · Low · confirmed defect

E1 · high confidence in mechanism, medium in reporting effect

The worker drains results for the session, and the area consumer rejects one if its stable ID is missing from the current positive-ID tracks. A synthetic on-time result is polled on a single absent observation. The visit remains open and the same source and stable IDs return on the next observation. The appearance buffer still has zero samples. This can weaken Open Space matching, raising repeat counts or leaving an active visit temporarily unidentified, and reduce aggregate sex evidence. Movement and live presence use separate paths. Preserve or defer a result only while session, area run, stable generation, source mapping and age remain compatible. Track these misses separately, since the short-circuit can bypass the stale counter. A deferred buffer must stay bounded. [Worker poll](/home/ggervzsss/Projects/TANAW/desktop-tanaw/ml-service/app/reid/async_worker.py:89) · [Area result filter](/home/ggervzsss/Projects/TANAW/desktop-tanaw/ml-service/app/camera/camera_manager.py:2084) · [Evidence consumed at save](/home/ggervzsss/Projects/TANAW/desktop-tanaw/ml-service/app/camera/camera_manager.py:2659) · [Missing-frame result test](/home/ggervzsss/Projects/TANAW/desktop-tanaw/ml-service/tests/test_accuracy_reproductions.py:333)

### CL-ACC-010 · START replays do not reproduce the live cadence, queue or doorway association path

Codex · evaluation · High for this cycle · maintainability

E0 · high confidence in the coverage gap

**Root cause.** START's two baseline replays sample 2.85 and 4.98 fps, while four live cameras processed 0.92–0.94 fps. Fixed-cache doorway replay checks `sample_every` in the fingerprint, clamps requested sampling to at least 1 fps before rounding and reuses cached track rows without re-running tracker association. Its standalone ReID coordinator uses different buffer defaults and no live queue. The Open Space evaluator sets up sampling from replay fps and substitutes workers that always accept work and mark completion at request time. This evaluator does use the live area consumer, so a different slow input can exercise its time-based branches without simulating real latency or backpressure. The START benchmark summaries already report fast and quality dropped tasks, but omit `reid_results_stale`, which the health payload already has. [START rates](/home/ggervzsss/Projects/TANAW/desktop-tanaw/docs/desktop-ml-accuracy/01-environment-and-baseline.md:77) · [Replay cadence and cache check](/home/ggervzsss/Projects/TANAW/desktop-tanaw/ml-service/scripts/replay_tracking.py:125) · [Cached rows bypass tracking](/home/ggervzsss/Projects/TANAW/desktop-tanaw/ml-service/scripts/replay_tracking.py:214) · [Standalone buffers](/home/ggervzsss/Projects/TANAW/desktop-tanaw/ml-service/app/evaluation/replay_reid.py:62) · [Synchronous worker](/home/ggervzsss/Projects/TANAW/desktop-tanaw/ml-service/scripts/evaluate_unique_visitors.py:65) · [Worker and fps substitution](/home/ggervzsss/Projects/TANAW/desktop-tanaw/ml-service/scripts/evaluate_unique_visitors.py:212) · [Benchmark output](/home/ggervzsss/Projects/TANAW/desktop-tanaw/ml-service/scripts/benchmark_live_pipeline.py:321) · [Live stale metric](/home/ggervzsss/Projects/TANAW/desktop-tanaw/ml-service/app/camera/camera_manager.py:887)

**Reproduction.** Source trace and START results. No replay or benchmark was run for this finding. The synthetic cases for CL-ACC-001 through CL-ACC-004 cover the isolated mechanisms.

**User-visible impact.** This is a validation gap for entries, exits, Open Space presence, unique visitors and aggregate sex evidence. It has no direct effect on production figures.

**Proposed fix · Performance · Gates.** In Batch A, provide numeric fixed-track and re-tracking paths at several sampling phases plus irregular live-like intervals. Drive both synchronous and real bounded-worker scheduling with a deterministic fake embedder for unit tests. Report stale, dropped, accepted and unavailable results with per-camera gap distributions, and verify doorway motion parity from CL-ACC-011. Reuse the existing dropped counters. Isolate evaluation-only work from the production cost budget.

### CL-ACC-011 · The live manager preserves physical state, while the doorway replay remaps it

Codex · doorway and offline evaluation · Low · maintainability

E1 for live remap, E0 for offline divergence · high confidence

**Root cause.** The live manager preserves physical resolver and tripwire state on appearance swaps. For appearance remaps it moves samples, registry links and pending identity references. The offline `ReplayReIdCoordinator` calls both `counter.swap_tracks` and `counter.remap_track`, and the doorway replay supplies the remapped resolver IDs to the counter. These methods have active offline callers. Live appearance remaps still can change unique-visitor association and pending enrichment. [Live motion resolver](/home/ggervzsss/Projects/TANAW/desktop-tanaw/ml-service/app/camera/camera_manager.py:1620) · [Live remap handling](/home/ggervzsss/Projects/TANAW/desktop-tanaw/ml-service/app/camera/camera_manager.py:2418) · [Offline callers](/home/ggervzsss/Projects/TANAW/desktop-tanaw/ml-service/app/evaluation/replay_reid.py:260) · [Replay resolver and counter](/home/ggervzsss/Projects/TANAW/desktop-tanaw/ml-service/scripts/replay_tracking.py:241)

**Reproduction.** The passing synthetic test starts a paired movement on counting track 1, moves appearance from track 1 to track 2 through the live handler and completes exactly one entry on counting track 1. The offline call sites were inspected without running replay. [Live remap characterization](/home/ggervzsss/Projects/TANAW/desktop-tanaw/ml-service/tests/test_accuracy_reproductions.py:361)

**User-visible impact.** The tested live appearance remap does not transfer the movement in progress. Offline entry or exit totals can disagree with live logic in either direction, and a live remap can change identity-based reports through the gallery.

**Proposed fix · Performance · Gates.** Preserve the physical/appearance distinction and align the evaluation path when it is meant to represent production. Document any deliberately experimental replay mode. Add a parity test before removing or changing the offline callers. No production performance change is expected.

### CL-ACC-012 · Missing movement events bias the saturated shared balance

Codex · Entry/Exit balance · Low · reliability risk

E1 for the event trace · high confidence

**Root cause.** All doorway events share a Manila business-day balance. The code orders events, applies corrections and floors each departure at zero. A missed entry can leave the reported balance low during the person's stay even when the later recorded exit hits the floor. A missed exit can leave the balance high. Saturation on later legitimate exits can absorb that excess, so persistence until midnight or manual correction is possible and depends on subsequent traffic. The raw movement totals still count the received events. [Business-day balance](/home/ggervzsss/Projects/TANAW/desktop-tanaw/ml-service/app/analytics/establishment_movements.py:15) · [Chronological fold and floor](/home/ggervzsss/Projects/TANAW/desktop-tanaw/ml-service/app/analytics/establishment_movements.py:51)

**Reproduction.** With two entries and one recorded exit, the shared balance is 1. Omitting one entry yields 0 at that point. Omitting the exit yields 2. An exit with zero balance leaves it at zero. [Shared balance characterization](/home/ggervzsss/Projects/TANAW/desktop-tanaw/ml-service/tests/test_accuracy_reproductions.py:380)

**User-visible impact.** Establishment occupancy can drift high after a missed exit or low after a missed entry. The direction and duration depend on traffic and corrections.

**Proposed fix · Performance · Gates.** Keep the established shared balance and use movement accuracy tests to reduce missed events. Document within-day drift with the existing correction. Any decay, alternative floor or formula change requires G1.

### CL-ACC-013 · One usable estimate can yield an even split labelled estimated

Codex · aggregate demographics · Medium · reporting-semantics risk

E1 for arithmetic and state · high confidence, with site impact unmeasured

The passing 100-visitor case has one usable synthetic estimate. The missing 99 contribute 0.5 each, rounding yields 50 male and 50 female, and the response records `estimated` and `sex_evidence_share=0.01`. Zero usable views produce `unavailable` on a nonempty day. The desktop daily report model accepts a nonnegative pair summing to the unique total and does not consider the evidence share. Model cards report 0.823808 balanced accuracy and 0.037866 simulated share MAE for fast, below the 0.85 accuracy gate and above the 0.03 MAE ceiling. Quality records 0.860889 and 0.027787 and passes both. Those card results describe the card dataset. Any minimum evidence policy or change to report semantics needs G1, and swapping or dropping an active model head needs the applicable G1/G2 decision. Faster sampling may change evidence coverage, with no guarantee about aggregate bias. [Daily arithmetic](/home/ggervzsss/Projects/TANAW/desktop-tanaw/ml-service/app/analytics/visitor_sex.py:94) · [Metrics payload](/home/ggervzsss/Projects/TANAW/desktop-tanaw/ml-service/app/analytics/visitor_sex.py:44) · [Desktop report model](/home/ggervzsss/Projects/TANAW/desktop-tanaw/src/features/reports/model/daily-origins.ts:85) · [Fast card](/home/ggervzsss/Projects/TANAW/desktop-tanaw/ml-service/models/sex_head_fast.json:19) · [Quality card](/home/ggervzsss/Projects/TANAW/desktop-tanaw/ml-service/models/sex_head_quality.json:19) · [Thin evidence characterization](/home/ggervzsss/Projects/TANAW/desktop-tanaw/ml-service/tests/test_accuracy_reproductions.py:408)

**User-visible impact.** Daily and monthly male/female subtotals move toward parity as evidence coverage falls. An over- or under-estimate for either category depends on the actual population mix. The unique total is unaffected by the allocation itself.

### CXA-004 · Cooldown drops a complete paired reversal

Codex · tripwire state machine · Medium · confirmed defect

E1 · high confidence

**Root cause.** Two valid line intersections consume the pending sequence before the direction-specific 3.6 s cooldown rejects the movement. The opposite counted direction changes `last_counted_direction` while the first direction's cooldown timestamp survives. [Direction guard and cooldown](/home/ggervzsss/Projects/TANAW/desktop-tanaw/ml-service/app/counting/tripwire_counter.py:179) · [Paired sequence](/home/ggervzsss/Projects/TANAW/desktop-tanaw/ml-service/app/counting/tripwire_counter.py:374) · [Default](/home/ggervzsss/Projects/TANAW/desktop-tanaw/ml-service/app/config/camera_config.py:118)

**Reproduction.** For a stable ID at x=30, 70, 30 and 70 at 1 s intervals, the lines at x=40 and x=60 should yield entry, exit and entry. The actual result is one entry, one exit and zero occupancy, compared with two entries, one exit and occupancy one. [Complete reversal test](/home/ggervzsss/Projects/TANAW/desktop-tanaw/ml-service/tests/test_accuracy_reproductions.py:426)

**User-visible impact.** A quick valid re-entry loses one entry and one unit of occupancy. The mirrored sequence can lose an exit and leave occupancy high where the balance has room to fall.

**Proposed fix · Performance · Gates.** Rearm a direction only after a strongly observed complete opposite transition. Preserve jitter suppression and test the mirrored direction, interrupted sequences and loitering. This needs constant work per state update and the movement regression tests. Take G1 if a geometry or reporting definition changes.

### CXA-021 · Local runtime state carries a person-level sex estimate

Codex · privacy and camera runtime · High · confirmed defect

E1 for both API payloads, E0 for the desktop presentation trace · high confidence

**Root cause.** The live manager computes an estimate for individual positive-ID boxes in both modes and serializes the probability, evidence weight and model. The runtime state includes all detections, serialized through the HTTP response and token-gated WebSocket. Developer settings control drawing a label with Male/Female, percent and evidence on the individual box. They do not govern payload construction. The hard limit applies to local development surfaces as well as reports. [Doorway display record](/home/ggervzsss/Projects/TANAW/desktop-tanaw/ml-service/app/camera/camera_manager.py:1749) · [Area display record](/home/ggervzsss/Projects/TANAW/desktop-tanaw/ml-service/app/camera/camera_manager.py:2048) · [Individual estimate](/home/ggervzsss/Projects/TANAW/desktop-tanaw/ml-service/app/camera/camera_manager.py:2613) · [Serialization](/home/ggervzsss/Projects/TANAW/desktop-tanaw/ml-service/app/camera/camera_manager.py:783) · [Schema](/home/ggervzsss/Projects/TANAW/desktop-tanaw/ml-service/app/config/camera_config.py:359) · [Runtime state](/home/ggervzsss/Projects/TANAW/desktop-tanaw/ml-service/app/camera/pipeline_manager.py:810) · [HTTP endpoint](/home/ggervzsss/Projects/TANAW/desktop-tanaw/ml-service/app/main.py:269) · [WebSocket](/home/ggervzsss/Projects/TANAW/desktop-tanaw/ml-service/app/main.py:288) · [Overlay label](/home/ggervzsss/Projects/TANAW/desktop-tanaw/src/features/camera/model/track-labels.ts:15)

**Reproduction.** Fixed synthetic evidence drives both counting modes and the API's detection schema. Both serialize `female_probability=0.9820137900379085`, `evidence_weight=0.9` and the synthetic model name on the track. The privacy test expects no per-track sex estimate. The existing `test_live_estimate_is_shown_per_track_but_never_stored` asserts legacy behavior and needs alignment with the hard limit during implementation. [Privacy reproduction](/home/ggervzsss/Projects/TANAW/desktop-tanaw/ml-service/tests/test_accuracy_reproductions.py:448) · [Existing test](/home/ggervzsss/Projects/TANAW/desktop-tanaw/ml-service/tests/test_sex_camera_integration.py:108)

**User-visible impact.** A local runtime client can receive a sex estimate keyed to an individual detection. With the developer demographic setting enabled, preview users see a sex label and confidence on the person's box. This exposure has no direct effect on the aggregate split.

**Proposed fix · Performance · Gates.** Remove person-level sex data from the live detection path, schema and desktop overlay and preserve the approved aggregation. This removes per-track display work. Coordinate G4 for response shape and all contract version locations, and verify both runtime transports and supported desktop workflows. The aggregate retention and reporting limits remain binding.

### CXV-001 · Score fusion makes the low-confidence tracker stage unreachable

Codex · ByteTrack and BoT-SORT · High · confirmed defect

E1 · high confidence in both pinned configurations, medium in site impact

**Root cause.** Ultralytics 8.4.60 selects `track_low_thresh < score < track_high_thresh` for its second association. Both TANAW YAMLs set 0.08, 0.25 and `fuse_score: true`. The second stage applies `1 − IoU × score` to those boxes and uses a cost cutoff of 0.5. Even perfect IoU gives a cost above 0.75 for every eligible box. BoT-SORT inherits this stage without an override. The configuration comment promises weak-box continuity, and CL-ACC-007's proposed split assumes that continuity already works. [ByteTrack config](/home/ggervzsss/Projects/TANAW/desktop-tanaw/ml-service/app/detection/tracker_configs/bytetrack.yaml:1) · [BoT-SORT config](/home/ggervzsss/Projects/TANAW/desktop-tanaw/ml-service/app/detection/tracker_configs/botsort.yaml:1) · [Low confidence band](/home/ggervzsss/Projects/TANAW/desktop-tanaw/ml-service/.venv/lib/python3.14/site-packages/ultralytics/trackers/byte_tracker.py:290) · [Fused stage threshold](/home/ggervzsss/Projects/TANAW/desktop-tanaw/ml-service/.venv/lib/python3.14/site-packages/ultralytics/trackers/byte_tracker.py:337) · [Fused score formula](/home/ggervzsss/Projects/TANAW/desktop-tanaw/ml-service/.venv/lib/python3.14/site-packages/ultralytics/trackers/utils/matching.py:140) · [Inheritance](/home/ggervzsss/Projects/TANAW/desktop-tanaw/ml-service/.venv/lib/python3.14/site-packages/ultralytics/trackers/bot_sort.py:174)

**Reproduction.** Activate a stationary box at 0.90 confidence and supply the identical box at 0.24 on the next update. Both trackers emit zero rows where one continuation with the original ID is expected. [Weak continuation test](/home/ggervzsss/Projects/TANAW/desktop-tanaw/ml-service/tests/test_accuracy_reproductions.py:478)

**User-visible impact.** A weak observation cannot maintain active association through this stage. A later high score can still reacquire the old track. A longer weak interval can cause missed or false movements, lower zone presence, or split identities that inflate repeat visitors. The number of affected real scenes is unmeasured.

**Proposed fix · Performance · Gates.** Separate the second-stage IoU rule from high-stage score fusion, or validate a supported tracker setting that makes the second stage reachable. Turning off score fusion globally also changes first-stage and unconfirmed assignment, so test strong competing matches, weak false positives and new activation before adopting it. Compare cadence replay behavior and apply G5 if performance exceeds the budget.

## Verification

All five required commands ran from `desktop-tanaw/ml-service` on the final test file.

| Command | Exact result |
| --- | --- |
| `uv run ruff check .` | All checks passed. |
| `uv run ruff format --check .` | 166 files already formatted. |
| `uv run mypy .` | Success, no issues found in 166 source files. |
| `uv run pyright` | 0 errors, 0 warnings, 0 informations. |
| `uv run pytest -q` | 579 passed, 18 xfailed, 37 subtests passed in 38.70 s. |

An additional run of `uv run pytest -q tests/test_accuracy_reproductions.py --runxfail --tb=line` produced 18 intended assertion failures and 8 passing controls in 5.40 s. The 18 cases come from 12 strict-xfail test functions after parametrization. All expected failures reached their behavioral assertions.

The reproduction module uses synthetic boxes, track IDs, timestamps and vectors. The two scratch probes read numeric JSONL only. I ran no product replay, live benchmark, Playwright or E2E suite for Phase 2. The validation changes are the test module, this report and the workflow record.
