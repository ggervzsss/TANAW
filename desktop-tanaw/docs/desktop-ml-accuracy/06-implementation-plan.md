# Implementation Plan

## Owner gate decisions (2026-11-26)

| Gate | Item | Decision | Effect on this plan |
| --- | --- | --- | --- |
| G1 | F-05 | Hold briefly | Batch D includes the presence hold |
| G1 | F-16 display | No change | Batch H does **not** change the split display or add a threshold |
| G1/G2 | F-16 fast head | Keep fast | No change to model eligibility |
| G4 | F-15 | Remove and bump | Batch B removes the field and bumps the contract |
| G1+G4 | F-18, F-19 | Carry forward and disclose | Batch G changes the backup format (desktop and backend) and adds the disclosure |
| G1 | F-07 | Every day present | Batch D counts a qualified visit on each business day it was inside |

Finding ids refer to `05-consolidated-findings.md`. Codex implements each batch in a new
`delegate_task`. Claude reviews it (`08-batch-<x>-review.md`). Nothing is committed: batches are
separated by the changed-file lists in `00-workflow-state.md` and by `07-change-log.md`.

**Common rules for every batch**

- Root-cause fixes only, and minimal. Behaviour outside the batch's scope is preserved.
- Each strict-xfail reproduction the batch fixes loses its `xfail` marker in the same batch and
  must pass. Add any further tests that fail before the fix and pass after it.
- Run the ML fast gates (and the desktop ones if `src/` or `electron/` changes).
- After each batch, Claude re-runs:
  - the simulator suite;
  - the four START replays;
  - the Batch A cadence and bounded-queue replays.

  Any unexplained change in counts is a defect.
- Batches that touch the hot path (C, E, F, I) re-run `benchmark_live_pipeline` (1 and 4
  cameras) against the START table, for **G5** (≤ 10% loss).
- No new runtime dependency. No change to the counting model. No overlap handling.
- Privacy limits hold throughout: no footage to any provider, and no per-person demographics.

## Batch A: evidence foundation (tooling and tests only, no product behaviour change)

**Covers:** F-27 (with CL-ACC-011 replay parity), and the harness for F-01..F-14 and F-28.

**Root cause:** the replays run at 2.85–4.98 fps with synchronous ReID and cached tracker ids,
so they can't show cadence, queue or association effects. There are no label formats or
metrics for counts.

**Planned change**

1. **Scenario simulator** `ml-service/app/evaluation/scenarios/` (package) plus
   `tests/test_scenarios.py`. Deterministic synthetic box, track-id and embedding sequences with
   independent fake capture, wall and monotonic clocks. They drive the real `TripwireCounter`,
   `TrackIdentityResolver`, `AreaVisitTracker`, `UniqueVisitorRegistry` and
   `EstablishmentRegistry` (temporary SQLite). Where a scenario needs detection-to-track
   behaviour it also drives the real Ultralytics tracker with synthetic `Boxes`. Each scenario
   declares expected entries, exits, occupancy and unique visitors. It covers every case in
   prompt section 7.9:
   - occlusion for 1/5/30 s, under the same or a new id;
   - re-entry after 10 min and 3 h;
   - a crossing while the track is lost;
   - two people crossing in opposite directions;
   - a group of 4 with merged boxes;
   - a loiterer;
   - back and forth;
   - crossings between analysed frames at 0.5 and 1 fps;
   - an id swap at the line;
   - staff passing 30×;
   - a 10-person lookalike group;
   - one person on two cameras at different places;
   - a reconnect mid-crossing;
   - a tracker reset with id reuse;
   - a detector fallback;
   - crossings at 23:59:59 and 00:00:01 Manila;
   - a restart and a restore mid-day;
   - a full ReID queue.

   Scenarios that show a known defect are marked `xfail(strict=True)` with the finding id. The
   batch that fixes the defect removes the marker.
2. **Cadence replay** `scripts/replay_cadence.py`. It takes a detection cache, subsamples it to a
   target rate and sampling phase (and optionally irregular, live-like intervals), and re-runs
   the **real tracker** on the cached boxes. It then runs the live doorway path (counting
   resolver plus counter, with no counter remap, matching live) and the live Open Space path.

   It reports, per rate:
   - entries, exits and occupancy;
   - Open Space visits and presence;
   - the confident-box tracked share;
   - fragmentation and cross-reference merges, against the cache ids as a proxy.
3. **Bounded-queue ReID mode** for `replay_tracking` and `evaluate_unique_visitors`
   (`--reid-queue live`). It uses the real `AsyncReIdWorker` with the live queue sizes and a
   deterministic, injectable latency, and runs alongside the existing synchronous mode.
   Accepted, stale, dropped and unavailable results are counted.
4. **Counters:** add `reid_results_stale` (fast and quality) and per-camera analysed-interval
   p50/p95/max to the `benchmark_live_pipeline` output and the replay summaries.
5. **Label formats, protocol and tool:**
   - `evaluation/ground-truth/README.md` (tracked; describes the formats only, no data).
   - **Crossing events:** JSONL `{clip, t_seconds, direction, person_ref}`.
   - **Open Space presence:** samples `{clip, t_seconds, zone_id, count}`.
   - **Visitor identity:** the existing `source_people` map.
   - **Labelling protocol** `docs/desktop-ml-accuracy/labelling-protocol.md`.
   - **Annotator tool** `scripts/label_clip.py`. A **local OpenCV window for a human**, which
     steps frames and records keypresses to JSON. No agent runs it on footage.
   - **Pre-fills** come from numeric caches only. They're marked `"verified": false` and the
     metrics script ignores them.
6. **Metrics script** `scripts/score_counts.py`. It reports:
   - entries and exits as absolute and % error, with Wilson/bootstrap CIs over clips;
   - the Open Space presence MAE at sampled times;
   - unique visitors as count error, plus over-merge and over-split rates;
   - id switches and fragmentation;
   - the clip count.

   It refuses unverified labels.
7. **Replay parity (CL-ACC-011):** the doorway replay stops applying appearance remaps and swaps
   to the counter, matching live. A parity test drives the same synthetic sequence through the
   live path and the replay path.

**Files:**

- `ml-service/app/evaluation/` (new scenario modules);
- `scripts/replay_cadence.py`, `scripts/score_counts.py`, `scripts/label_clip.py`;
- `scripts/replay_tracking.py`, `scripts/evaluate_unique_visitors.py`,
  `scripts/benchmark_live_pipeline.py`;
- `app/evaluation/replay_reid.py`;
- `tests/`;
- `evaluation/ground-truth/README.md`;
- `docs/desktop-ml-accuracy/labelling-protocol.md`.

Make sure `.gitignore` still ignores label data.

**Evidence after:** E1 for each scenario. The cadence replay gives E2 baselines at START
behaviour for 1 and 0.5 fps. E3 stays unavailable.
**Performance risk:** none in production (tooling only). The replay parity change alters only
the offline doorway replay's numbers, so the START replay reference is re-recorded in both
forms.
**Rollback:** delete the new files and revert the script edits.

## Batch B: privacy hard limit (F-15)

**Root cause:** `_live_sex_estimate` puts a per-track probability, weight and model into
`DisplayTrack.sex_estimate`. It is serialised in runtime state over HTTP and WebSocket and drawn
by the developer overlay.

**Planned change**

- Remove person-level sex data from `DisplayTrack`, the runtime and detections schemas, the
  WebSocket payload and the desktop developer overlay.
- Aggregate daily counts stay.
- Bump the contract version in `ml-service/app/config/api_contract.py`,
  `electron/ml-service-contract.ts`, `scripts/verify-ml-runtime.mjs` and
  `scripts/verify-installed-application.mjs`. The parity test must pass.
- Regenerate `src/contracts/generated/api.ts` if it is generated from the OpenAPI.

**Tests:** the CXA-021 strict-xfail flips to a pass. Add a desktop Vitest test that no overlay
label carries sex.

**Files:** `app/camera/camera_manager.py`, `frame_renderer.py`, `app/camera/models.py`,
`app/api/*`, contract files, the desktop overlay component and its tests.

**Gates:** G4 (contract bump). Targeted Playwright for the camera/developer-overlay screen,
light and dark.
**Evidence:** E1. **Performance:** removes per-track work. **Rollback:** revert the batch.

## Batch C: tracker cadence (F-01, F-02, F-03)

**Root cause:**

- Ultralytics 8.4.60 counts tracker time in updates (`max_frames_lost = track_buffer`, a unit
  Kalman step).
- The second-stage low-score match is unreachable with `fuse_score` (cost ≥ 0.75 > 0.5).
- IoU-only activation fails when boxes don't overlap between analysed frames.
- `tracking_confidence` is clamped to 0.08 and applied nowhere else.

**Planned change**, in this order, each step measured with the Batch A cadence replay and
scenarios before the next:

1. **TANAW tracker adapter** `app/detection/cadence_tracker.py`: thin subclasses of
   `BYTETracker` and `BOTSORT` that `_replace_trackers` installs.
   - (a) The lost-track budget is set in **seconds** and converted with the measured analysed
     interval (an EMA of frame timestamps), not the update count.
   - (b) The second stage uses IoU without score fusion, so weak boxes can extend a matched
     track, as the YAML comment intends.
2. **Low-cadence association and activation.**
   - (c) When the elapsed interval is above a threshold, blend IoU with a centre distance
     normalised by box height and elapsed time, with a hard gate.
   - (d) Allow a high-score new detection to activate on its second sighting under that same
     motion gate.

   Each step gets negative controls: strong competing matches, weak false positives and two
   people passing. Accept only if the cadence replay shows a higher tracked share **and** no
   increase in cross-reference merges, and the START-rate replays are unchanged or explained.
3. **`tracking_confidence`:** after (b) works, apply it to the tracks TANAW consumes (the
   detector keeps its internal floor). The request shape is unchanged.

**Tests:** the CL-ACC-001, CXV-001 and CL-ACC-007 xfails flip. Add cadence scenarios at 0.5, 1,
3 and 5 fps.

**Files:** `app/detection/yolo_detector.py`, new `cadence_tracker.py`, the tracker YAMLs, tests.

**Evidence:** E1 + E2 (cadence replay). **Performance:** small; benchmark for G5.
**Rollback:** the adapter sits behind the `_replace_trackers` install. Reverting restores the
stock trackers.

## Batch D: Open Space timing (F-04, F-06; F-05 and F-07 if G1 approves)

**Root cause:** `tick()` expires visits before the frame is applied, and the grace is fixed at
2 s. ReID results are matched against current-frame tracks only.

**Planned change**

- Apply the frame's observations before expiring the absent visits.
- Make the effective grace `max(gap_grace_seconds, k × measured analysed interval)`, with a cap.
- Keep results for tracks still alive in the counting resolver.
- **If G1 approves F-05:** presence includes confirmed visits missing for less than the
  effective grace.
- **If G1 decides F-07:** apply the chosen day-attribution rule to every day the visit touches.

**Tests:** the CL-ACC-002 and CL-ACC-009 xfails flip. Add slow-cadence, jitter and
midnight scenarios.

**Files:** `app/analytics/open_space.py`, `app/camera/camera_manager.py` (area path), tests.

**Evidence:** E1 + E2. **Performance:** none.
**Rollback:** revert. The grace change is local to `AreaVisitTracker`.

## Batch E: doorway counting state (F-08, F-09, F-10)

**Root cause:**

- The counting resolver stitches with no margin and carries a predecessor's crossing state,
  including on singleton stitches.
- The cooldown isn't rearmed by a complete opposite transition.
- Establishment keys use `event_scope:source_track_id`, so they survive resolver splits.

**Planned change**

- Require absolute link evidence plus an ambiguity margin on doorway stitches. When continuity
  is unresolved, suspend the inherited `last_counted_direction` and pending sequence; keep the
  side history only for confident links.
- A complete, strongly observed opposite paired transition clears the earlier direction's
  cooldown. Jitter suppression is kept for single lines and aborted sequences.
- Assign a physical generation on each confirmed split and use it in the establishment track
  key. Queued entries keep their key.

**Tests:**

- The CL-ACC-005 (two tests) and CXA-004 xfails flip.
- New E1 for CXA-006: a split with orthogonal appearance gives two units.
- Positive controls: a real reacquisition after a 1 s and 3 s occlusion still counts once.

**Files:** `app/tracking/identity_resolver.py`, `app/counting/tripwire_counter.py`,
`app/camera/camera_manager.py`, tests.

**Evidence:** E1 + E2. **Performance:** constant. **Rollback:** revert.

## Batch F: ReID scheduling (F-12, F-13, F-14)

**Root cause:**

- Sampling intervals and TTLs are in target-rate frames.
- The pending-entry wait (2 s) is shorter than the consensus time at 1 fps.
- Staleness is request-to-poll age.
- Quality-only consensus isn't used by establishment matching.
- Queue rejections aren't prioritised.

**Planned change**

- Pace both appearance buffers in monotonic seconds, keeping separate requested and completed
  times.
- The pending wait becomes the time the consensus samples need at the measured rate, with a
  bounded cap.
- Staleness is judged on `completed_at` plus the track still being alive in the same generation,
  with an absolute cap.
- Prioritise the first sample of a crossing track or a qualified visit, then the oldest unserved
  track.
- Explicitly handle quality-only evidence in establishment matching.
- Report accepted, stale, rejected and failed work separately.

**Tests:** the CL-ACC-003 and CL-ACC-004 xfails flip. Add queue-saturation scenarios in both
replay modes.

**Files:** `app/reid/appearance_buffer.py`, `app/reid/async_worker.py`,
`app/camera/camera_manager.py`, `app/identity/establishment_registry.py`, tests.

**Evidence:** E1 + E2 (bounded-queue replay). **Performance:** per-second ReID work may rise
toward the design intent, so benchmark for G5. **Rollback:** revert.

## Batch G: data integrity, sync and restore (F-20..F-23; F-18 and F-19 per G1)

**Planned change**

- **F-20:** keep immutable, scoped retry state for a pending entry until its commit. Make
  gallery and area caches commit-aware (invalidated on rollback). Retries reuse the event id.
- **F-21:** a shared clock-discontinuity policy. Doorway refresh is robust to a wall-clock
  reversal (no `first_at > observed_at` rejection). Capture time stays immutable.
- **F-22 (CX-INT-002):** the telemetry acknowledgement is scoped to the enterprise and ledger,
  with an insertion-sequence watermark taken with the snapshot. The local API shape may gain a
  watermark (**G4** if it changes).
- **F-23 (CX-INT-004):** query pending submissions server-side (in the local SQLite) with stable
  paging and a keyed direct lookup. Separate transient retries from terminal rejection.
- **F-18 and F-19, only per G1:**
  - the backup carries a doorway carry-forward balance with its timestamp;
  - restore applies later movements in order;
  - a restored day discloses that same-day deduplication restarts;
  - the area tile includes the restored, source-scoped baseline.

  This touches the backup shape on desktop and backend, so **G4** applies.

**Tests:** failure-injection, delayed-acknowledgement, scope-switch, paging and restore
round-trip fixtures; backend tests if the backup shape changes.

**Files:** `app/camera/camera_manager.py`, `app/identity/*`, `app/storage/*`,
`app/api/reporting.py`, `src/features/sync/services/*`, possibly `backend-tanaw` backup
endpoints.

**Evidence:** E1. **Performance:** small. **Rollback:** revert. There's no schema migration
(pre-production policy: update SQLite 001 directly if a column is needed).

## Batch H: sex reporting (F-17; F-16 per G1/G2)

- **F-17:** deduplicate evidence by anonymous observation and sample provenance within the
  current retention, so one view counts once.
- **F-16:** the owner chose **no change** to the display and **keep** the fast head. Record it
  as a documented limitation in the final report. Nothing is implemented for it.

**Files:** `app/analytics/visitor_sex.py`, `app/identity/*`,
`src/features/reports/model/daily-origins.ts`, `components/VisitorDetails.tsx`, and tests.
Targeted Playwright on Reports, light and dark.

**Evidence:** E1 (aggregation). Accuracy stays E3-blocked. **Rollback:** revert.

## Batch I: long-run reliability (F-24, F-25, F-26)

- First a synthetic multi-hour soak with the simulator, accelerated with fake clocks. Measure
  memory, alias and binding counts, gallery size, open intervals and threads.
- **F-26:** retire aliases and bindings once no live reference or pending event remains.
- **F-25:** label failed and empty ReID work separately from completed work, and surface
  persistent evidence degradation in model status.
- **F-24:** measure lock hold times and per-camera max analysed gap under 4 cameras. Move
  persistence out of the capture/status lock **only if** the measured stalls justify it. Add
  fairness (per-camera round-robin admission) only if the max-gap tail shows starvation.

**Evidence:** E1 + benchmark. **Performance:** G5 check. **Rollback:** revert.

## Ordering and dependencies

A → B → C → D → E → F → G → H → I.

- **B** goes second because it is a hard-limit violation.
- **C** goes before D, E and F, because their parameters depend on the track stream it produces.
- **D, E and F** are independent of each other once C is done.
- **G, H and I** don't depend on the tracker.

## Explicitly not changed

- The counting anchor (F-11).
- ReID thresholds (F-28) and detector profiles (F-29). They need labels.
- The shared-balance floor (F-30).
- Staff handling (documented limitation).
- Overlap or duplicate-camera handling (owner decision).

## Revision 1: changes after the Codex plan review (`06-plan-review-codex.md`)

Verdict: approve with changes (9 blocking, 6 should-fix). **All 15 objections are accepted.** These
changes override the batch text above wherever they conflict.

**Additional owner decision (2026-11-26, G4):** approve all of the following, each with a local
ML contract bump in the batch that makes it:

- the telemetry acknowledgement snapshot (F-22);
- pending-report paging and direct lookup (F-23);
- the new health and ReID counter fields (A1, F, I).

### Batch sequence (revised)

A1 → B → A2 → C → D → E → F → G-a → G-b → G-c → H → I.

| Batch | Scope | Objections resolved |
| --- | --- | --- |
| **A1** | Simulator; live-path parity; pre-association cache; deterministic queue harness; counters; frozen baselines | 1, 2, 14 |
| **B** | Per-track sex removal plus contract bump | 13 |
| **A2** | Label formats, protocol, human annotator tool, metrics script | 3 |
| **C** | Tracker adapter (factory seam, capture timestamps, staged changes) | 4, 5 |
| **D** | One cadence estimator; Open Space timing; presence hold; per-day attribution | 6, 7 |
| **E** | Physical generation and continuity policy; cooldown rearm | 8 |
| **F** | ReID admission after movement is known; quality-only matching policy | 9 |
| **G-a** | Retry, recovery and clock (F-20, F-21 in full) | 12 |
| **G-b** | Sync contract (F-22 telemetry snapshot, F-23 pending paging) | 11 |
| **G-c** | Restore contract (F-18, F-19): versioned checkpoint, desktop and backend | 10 |
| **H** | Sex evidence provenance dedup (F-17); display and fast head unchanged | 13 |
| **I** | Soak; alias and binding retirement; outcome taxonomy; lock and fairness measurement | 13, 14 |

### Per-objection changes

1. **A1: association input and parity.** Add a local, ignored, versioned
   **pre-association cache**: post-NMS boxes from `model.predict` with person class 0, the
   detector's confidence floor, every frame including empty ones, dimensions, indexes, times,
   and detector settings plus model digest. It's generated locally by a headless script. The
   script reads the clip and writes numbers only; no agent views frames and nothing goes to a
   provider. The cadence replay runs the real tracker on that cache. The legacy caches stay as a
   labelled proxy.

   Both replay modes use the real camera manager counting path (or a shared production entry
   point). Parity is asserted for appearance swap and remap, ROI, both confidence gates, no-box
   updates and capture timestamps.

   Freeze START baselines in three forms before Batch C: the original, parity-correct
   synchronous, and parity-correct bounded-queue. Record input fingerprints, sampled indexes,
   interval distributions, phases and tracker profiles. `evaluate_tracking` stays
   label-dependent (noted in the replay matrix). Cache-id fragmentation and merges are reported
   as proxy disagreement only.
2. **A1: deterministic queue.**
   - The replay harness gets an injectable clock and a deterministic worker tick. The tick
     reuses the real admission, capacity, pending-key, cancellation and result logic, so the
     queue is refactored behind a testable core with no behaviour change.
   - The threaded worker is tested separately with synchronisation events: one task in flight
     plus full fast and quality queues, generation changes and a bounded final drain.
   - Outcome counters: accepted, full-queue drops, duplicate or invalid submissions, failed
     inference, empty inference, stale results by reason and per-head samples recorded.
   - Synthetic crops and vectors are used for the deterministic harness. Any real-track ReID run
     extracts crops locally and headlessly, outputs numbers only and persists no embeddings.
3. **A2: label formats and metrics.**
   - Reuse `evaluate_tracking`'s frame-truth format for id-switch and fragmentation metrics.
   - Crossings are matched one-to-one by clip, direction and time tolerance.
   - Presence samples carry explicit alignment and ignored intervals, plus a stated zero-count
     convention.
   - Report false merge and false split rates separately, plus unmatched crossings. Use
     bootstrap intervals only where the clip count supports them, and Wilson intervals only for
     binomial proportions.
   - Every scored record needs per-record human verification, and the report shows the verified
     coverage.
   - The format README goes **outside** the ignored `ground-truth/` directory
     (`evaluation/LABEL_FORMATS.md`).
   - The annotator is human-only and uses anonymous references. Its numeric pre-fills are marked
     unverified, it writes under ignored paths, and agents exercise it only on synthetic
     fixtures.
   - Add the sequential lookalike-chain scenario. The centroid-versus-floor-contact comparison
     stays an offline scoring option, and the F-11 xfail stays.
4. **C: adapter seam.**
   - One TANAW-owned tracker factory is used for first-use creation, replacement and the
     BoT-SORT → ByteTrack fallback. It's installed on the predictor before the first `track()`,
     so stock trackers are never created.
   - Every constructor, update and reset call stays inside `_GLOBAL_INFERENCE_LOCK` and
     `_own_track_ids()`, preserving the per-camera id high-water mark across replacement and
     reconnect.
   - The frame's **monotonic capture timestamp** is passed into tracker update in both modes.
   - Lost-track age is computed from the last observed capture time, before candidate
     association. This replaces an EMA conversion to update counts.
   - The pinned update stages that must be adapted are documented: high-score association, the
     low-score stage, unconfirmed confirmation and expiry. High-score and BoT-SORT-specific
     paths keep stock parity fixtures.
   - Tests:
     - the first frame, and warmup before the first track;
     - both trackers, and fallback after ids exist;
     - two interleaved cameras;
     - empty updates, an irregular over-age gap, and a reconnect mid-pair;
     - startup detector fallback and live tracker fallback as separate scenarios.
5. **C: counting-level guards.**
   - Specify confidence effects per stage: initiate or confirm, continue, show, count.
   - F-02 stays isolated before F-03.
   - Negative controls, with exact movement and unique outcomes asserted:
     - high-score and weak isolated clutter;
     - an established competitor;
     - active and lost tracks competing for one box;
     - opposite movers;
     - one observation claimed by two stages.
   - Two-sighting confirmation is kept.
6. **D: one timing policy.**
   - A single monotonic analysed-interval estimator, built from accepted analysed frames (with
     warmup, jitter and reconnect rules), is shared by C, D and F. D depends on the estimator,
     not on C's tracker.
   - Pre-frame discontinuity and session checks are separated from post-observation expiry and
     checkpointing.
   - The approved hold is a bounded age since the confirmed visit was last seen *inside*. Idle
     availability and interruption are aligned with that bound, and there is no fixed 2 s floor
     at high cadence.
   - Fresh observations alone feed ReID, dwell and co-visibility. A held visit adds no dwell
     evidence.
   - An outside point, a missing detection, a stale stream and an interruption each have an
     explicit outcome. Observations are never joined across an over-cap gap just because a
     source id returns.
   - A missing-frame ReID result is retained only if session, stream, area run, stable
     generation and source mapping all match.
   - Live-manager acceptance tests cover each case above. The F-05 characterisation is updated
     to the approved expectation.
7. **D: per-day attribution (F-07).**
   - One physical visit is qualified once, then attributed transactionally to every Asia/Manila
     business day with inside evidence. That uses inside intervals with an explicit midnight
     boundary. An outside-only observation or a held presence can't qualify a new day.
   - Business dates go into the persistence decisions and the checkpoint signature, using the
     existing `(observation_id, business_date)` key. Each date's gallery and summary are
     refreshed separately, and finalised reports and retention are respected.
   - The registry and repository paths join Batch D. The wall-clock policy is coordinated with
     G-a.
8. **E: physical generation.**
   - Define confirmed and rejected continuity, including same-source reassignment. An
     untrusted observation starts a fresh physical state, with no inherited point, sides,
     pending pair or cooldown.
   - Ambiguity is checked per assignment across candidates and detections, with a
     doorway-specific policy.
   - One physical key is used for observation writes, active exclusion, refresh and true
     predecessor links. It is frozen with the event id and capture time before queueing; a
     validated appearance remap may redirect only that event's evidence. F and G-a consume this
     immutable payload.
   - Tests cover both input orders and the listed audit cases. The two-unit test asserts
     registry output.
9. **F: admission and quality-only policy.**
   - Collect eligible crops and evidence needs, determine movement and qualification, *then*
     admit per head, with a bounded wait and fairness.
   - Queue age, completion-to-poll age and generation validity are kept separate.
   - Specify the quality-only same-day matching path:
     - thresholds, ambiguity and exclusions;
     - linking to the same visitor when fast evidence arrives;
     - settlement and restart survival.

     The manager's fast-gated refresh and any registry or gallery changes are included.
   - The outcome taxonomy is shared with I. The bounded-queue replay uses the same admission
     logic.
10. **G-c: restore.**
    - A typed, versioned aggregate checkpoint holds the business date, the balance and a cutoff
      bound to the read snapshot, with a defined tie-break. It's applied exactly once in the
      shared live reducer, and only for the matching day. Daily movement totals are kept
      separately.
    - Define the behaviour for:
      - re-export after a restore;
      - repeated or older backups;
      - a balance-only backup;
      - digest stability when nothing changed.
    - The checkpoint, the restored totals and the backup revision are persisted in one
      transaction.
    - The dedup-restart disclosure is persisted as a day-level signal. The tile baseline is
      source-scoped from the saved Open Space breakdown and adds no live presence.
    - Contract surface:
      - local `GET /backup/local` and `POST /backup/local/ledger/restore`;
      - `report_config.py`, `restored_day.py`;
      - renderer `ml-service.ts` and its types, and the `local-backup.ts` mappings and digest;
      - backend `GET` and `PUT /operational/desktop/backup`, `monitoring/schemas.py` and
        `backups.py`.
    - **Format:** the backup moves to v2. Existing v1 server payloads are accepted on read and
      restore and treated as having no checkpoint. This is the pre-production cutover, and the
      rollback limit is documented. The checkpoint lives in the JSON payload, with no
      PostgreSQL column. SQLite changes, if any, edit revision 001.
    - Tests:
      - backend contract and Postgres round-trip tests;
      - both OpenAPI client copies regenerated;
      - portal contract, type, lint and unit gates if its generated tree changes;
      - local pytest and renderer Vitest;
      - targeted restore, Reports, Dashboard and Open Space flows.
11. **G-b: telemetry and pending reports.**
    - One local snapshot covers the aggregates, ledger, enterprise and the `count_events.id`
      sequence, read inside one boundary. The POST pins the authenticated enterprise. The
      acknowledgement is a guarded write through the saved sequence for the same enterprise and
      ledger. The watermark stays local.
    - F-23: SQL filtering before stable paging, a scoped direct lookup, per-item transient
      retries and a defined stop rule. The history endpoint is preserved.
12. **G-a: full F-20 and F-21 scope.**
    - Initial-write failure and stop/restart after the initial pending commit each recover or
      record an observable terminal outcome. Embedding retention isn't extended.
    - Caches and signatures are published on commit or invalidated on rollback, including
      decisions a second camera saw.
    - Refresh throttling uses monotonic time. Capture time stays immutable.
    - Define the occupancy-checkpoint behaviour under a backward clock. Characterise reversed and
      tied commits.
    - Any legacy incremental-ledger or cross-camera ordering work left out is recorded with its
      consumers. Tie semantics are not changed.
13. **B, H and I scopes.**
    - **B** removes the field from `camera_config.py`, the runtime and WebSocket schema
      (`main.py`), the renderer `ml-service.types.ts` and `track-labels.ts`, and the
      preload/fake-sidecar fixtures. It asserts the field is absent over HTTP and WebSocket for
      both modes and keeps the daily aggregates. It updates `test_sex_camera_integration.py` and
      the contract tests. B does not regenerate `api.ts`, which is backend-generated. Every local
      shape change in any batch bumps all four contract locations together.
    - **H** defines stable anonymous sample provenance and deduplicates *before* weighting,
      within the current retention. Display and fast head stay unchanged.
    - **I** reuses F's taxonomy. CXA-018 capture and detector concerns left out of I are listed
      in the final report.
14. **Benchmarks.**
    - Before C, extend the START matrix with an Open Space workload and a crowded,
      queue-pressured workload.
    - Run the matched 1- and 4-camera benchmark after C, D, E, F and I, and after A, B, G or H
      wherever they touch live per-frame or periodic work.
    - Track per-camera fps, interval tails, CPU, RSS, queue pressure and checkpoint and lock
      costs.
    - The soak covers live-state transitions, delayed results, alias depth, report and restore
      work, and worker shutdown.
    - Backend fast gates run in G-c.
    - The full browser suite, then the packaged Electron suite, run before handover.
15. **Rollback.**
    - Claude snapshots the tree at every reviewed batch boundary with a temporary index
      (`GIT_INDEX_FILE` in scratch; `git add -A`, `git write-tree`). The real index is never
      touched.
    - Each batch's patch is `git diff <prev-tree> <tree>`, saved with a manifest of added files.
    - Dependent batches are undone in reverse order. The local service, Electron, verifiers and
      fixtures roll back as one contract unit.
    - Data written by G-c and D (restored balances, per-day attribution) can't be undone by
      reverting source. This limit is documented, and no ledger reset or deletion happens
      without authorisation.
