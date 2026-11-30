# Final Report: Desktop ML Accuracy Cycle

**Branch:** `desktop-ml-improvements`.

**Base:** `START` `1962487c`, the previous cycle's commit "harden camera lifecycle, backup integrity and ML
throughput". It is not yet in `new-ui`.

**Final tree:** `post-final-fixes` (temporary-index snapshot `1a8f60d2`). This is `post-I` plus the
final-review fixes for FR-1, FR-2 and FR-4.

**Interfaces:**

- Local ML API contract **7** (was 3 at START).
- Desktop backup format **2** (was 1).
- SQLite schema **unchanged**: revision 001, with no DDL diff in this cycle.
- PostgreSQL schema unchanged; no Alembic revision.

Nothing is committed.

**Authors:**

- **Claude** (`claude-opus-5-5`) acted as orchestrator and reviewer.
- **Codex** (`gpt-6.2-sol`, high) was the implementer and validator, through T3 `delegate_task`, for Batches
  A1 to H and most of I.
- Codex hit its usage limit six times. Claude finished Batch I and ran Phases 5 and 6 itself, under the
  owner's 2026-11-29 override (section 9).

## 1. Executive summary

The goal was more accurate and reliable person detection, tracking, visitor counting and re-identification,
under the owner's fixed counting model:

- Entry and Exit cameras share one balance.
- Open Space cameras contribute presence.
- Live occupancy is the balance plus presence.
- No overlap handling is added.

**What changed.** Twelve batches (A1, B, A2, C, D, E, F, G-a, G-b, G-c, H, I) and a final-review fix round
addressed the 30 consolidated findings (F-01..F-30):

- **Fixed:** 25, of which four only partly (F-08, F-21, F-24, F-25).
- **Bounded:** one (F-28).
- **Left as documented limitations or owner decisions:** four (F-11, F-16, F-29, F-30).

The work targets behaviour at the real live cadence, about 1 fps per camera with 4 cameras. The changes:

- **Tracker (Batch C):** ByteTrack and BoT-SORT now run on capture time, not video-frame time.
- **Open Space (Batch D):** visits survive a missed analysed frame.
- **Doorway (Batch E):** a changed tracker ID is stitched only on a clear winner.
- **ReID scheduling (Batch F):** work is paced in seconds and budgeted per camera.
- **Writes and caches (Batch G-a):** both survive failures and clock jumps.
- **Sync and restore (G-b, G-c):** both are scoped and versioned.
- **Sex reporting (Batch H):** each view counts once in the daily aggregate.
- **Long runs (Batch I):** they no longer accumulate resolver state, and a slow SQLite write no longer blocks
  a camera's capture.

**What is proven.**

- **Behaviour:** E1 deterministic tests and E2 replays on two local clips.
  - 803 ML tests pass, plus 5 strict reproductions of the remaining limitations.
  - In the live-path replays, sync and bounded ReID queues agree on the doorway counts in every cell.
  - Open Space unique visitors still differ by up to 2 between the queues (dense Fast 22 vs 24).
  - The full browser suite (70) passed.
  - The Electron suite (7) passed on its second run. The first run had one intermittent failure whose origin
    is unverified.
- **Speed:** in the measured START → final doorway comparison, throughput stays within the G5 limit of a 10%
  loss: −2.1% primary, −9.5% sensitivity at 4 cameras. Per-batch observations that remain unresolved are in
  section 5.
- **Accuracy is not measured.** No clip has human-verified labels, so this report makes **no accuracy claim**.
  Section 6 gives the honest fitness verdict, and section 8 says what labelling would unlock.

## 2. Process

| Phase | Output |
| --- | --- |
| 0 · Baseline | `01-environment-and-baseline.md`: gates, replays and benchmark at START |
| 1 · Blind reviews | `02-claude-architecture-review.md` (CL-ACC-001..013), `03-codex-blind-audit.md` (CXA-001..024) |
| 2 · Validation | `04-codex-validation.md`: 5 confirmed, 8 revised, 0 refuted; strict-xfail reproductions |
| 3 · Plan | `05-consolidated-findings.md` (F-01..F-29), `06-implementation-plan.md`, `06-plan-review-codex.md` |
| 4 · Batches | `07-change-log.md`, `08-batch-*-review.md`. Every batch was reviewed by Claude, with gates re-run after its last source edit |
| 5 · Validation | `09-validation.md` |
| 6 · Final review | `10-final-review-codex.md` (see section 9), this report |

**Owner decisions (gates).**

- **G1 F-05 presence:** hold briefly.
- **G1 F-16 sex split display:** no change.
- **G1/G2 fast sex head:** keep.
- **G4 F-15 per-person sex:** remove it, and bump the contract.
- **G1+G4 F-18/F-19 restore:** carry forward and disclose.
- **G1 F-07 midnight:** count every day present.
- **G4 sync API and new counters:** approve all.
- **G6 Batch E:** one narrow round, then the guarded variant.
- **G6 Batch F:** accept with disclosure.

From 2026-11-29 the owner delegated option choices to Claude. Claude's decisions were:

- leave the pre-existing portal lint failure unfixed;
- record the intermittent Electron failure as open, with its origin unverified, instead of changing product
  code;
- keep the local per-view sex evidence and disclose it (FR-3, section 7). **This one is flagged for the
  owner to revisit.**

## 3. Findings and resolution

| Id | Finding | Resolution | Evidence |
| --- | --- | --- | --- |
| F-01 | Tracker cadence assumptions | **Fixed (C):** `CadenceByteTracker` with capture-time lost-track expiry (4.15 s), activation on analysed time | E1, E2 |
| F-02 | Second association stage unreachable with `fuse_score` | **Fixed (C):** weak non-fused stage | E1 |
| F-03 | `tracking_confidence` inert above 0.08 | **Fixed (C):** the setting now gates low-score association | E1 |
| F-04 | Open Space ends visits on a frame gap | **Fixed (D):** shared analysed-interval estimator bridges one missed analysed frame | E1, E2 |
| F-05 | Presence drops a visit for one missed frame | **Fixed per G1 (D):** brief capped hold in live presence; stored occupancy unchanged | E1 |
| F-06 | On-time ReID result discarded during a one-frame miss | **Fixed (D)** | E1 |
| F-07 | Visit qualifying after midnight counts only on the new day | **Fixed per G1 (D):** counted on each business day it was inside | E1 |
| F-08 | Doorway stitch shares crossing state across people | **Fixed for different-source stitches (E):** mutual-winner stitch and counted history cleared on stitch. **Same-source swap remains** (strict xfail) | E1, E2 |
| F-09 | Cooldown drops a complete fast reversal | **Fixed (E):** cooldown rearms after a complete strong reversal | E1 |
| F-10 | Gallery keys survive a split of a reused source id | **Fixed (E):** `{scope}:physical:{generation}` keys | E1 |
| F-11 | Truncated box registers a crossing | **Limitation:** carried (strict xfail CL-ACC-006) | E1 |
| F-12 | Sampling and consensus paced in frames | **Fixed (F):** paced in seconds | E1, E2 |
| F-13 | Staleness bound to cadence | **Fixed (F):** judged at completion: queue and request age, completion-to-poll age, an absolute 8 s limit, exact generation | E1 |
| F-14 | Queue pressure degrades a recognisable repeat | **Fixed (F):** per-camera fast budget with a reserved first-sample credit; quality-only same-day matching | E1, E2 |
| F-15 | Per-track sex estimate exposed | **Fixed (B):** removed from API, WebSocket and overlay; contract bumped | E1 |
| F-16 | Sex split always "estimated"; fast head misses its gates | **Owner decision: no change.** Disclosed (section 7) | E1 |
| F-17 | Same view counted more than once in sex totals | **Fixed (H):** anonymous view-key dedup before weighting | E1 |
| F-18 | Same-day restore loses the doorway balance | **Fixed per G1+G4 (G-c):** backup v2 checkpoint applied once | E1 |
| F-19 | Restored uniques lose dedup; tile omits restored baseline | **Fixed per G1 (G-c):** dedup-restart disclosure on the day; source-scoped tile baseline | E1 |
| F-20 | Enrichment retry lost; memory ahead of SQLite | **Fixed (G-a):** atomic first write, commit-aware publication, rollback invalidation, retry under the same event id, degraded settlement on restart | E1 |
| F-21 | Wall-clock jumps and commit order | **Fixed (G-a):** monotonic throttles, shared discontinuity policy, immutable capture time. Legacy ledger stays commit-ordered (needs G1) | E1 |
| F-22 | Telemetry acknowledges events outside its snapshot | **Fixed (G-b):** one-snapshot watermark, scoped acknowledgement | E1 |
| F-23 | Report retry pages history before filtering | **Fixed (G-b):** SQL-filtered keyset paging, scoped lookup, transient vs terminal failures | E1 |
| F-24 | Persistence under the capture/status lock; no fairness | **Fixed where measured (I):** doorway writes moved out of the capture/status lock. Fairness not needed (no starvation measured) | E1, benchmark |
| F-25 | Worker failures quietly degrade estimates | **Fixed for ReID (I):** failed and empty counters and a degraded flag. Native capture/detector items carried | E1 |
| F-26 | Aliases and bindings never retired | **Fixed (I):** retirement with SQLite reload; 12 h soak bounded | E1 |
| F-27 | Replays do not exercise live cadence, queue or doorway path | **Fixed (A1):** pre-association caches, cadence and live-path replays, bounded-queue harness, scenarios; paired-line geometry (E) | — |
| F-28 | Same-day matching can split repeats or merge lookalikes | **Bounded, not fixed:** scenario coverage; lookalike cascade is a strict xfail. No threshold change without E3 | E1 |
| F-29 | Detector profiles uncalibrated | **Documented:** no change without E3 | E0 |
| F-30 | Missed exits drift the shared balance upward | **Limitation:** carried; any change is G1 | E1 (characterised) |

## 4. Changes

Each entry gives the problem, root cause, solution, expected improvement and evidence level. The full
detail is in `07-change-log.md`.

- **A1 · Evaluation tooling.**
  - *Problem:* the old replays could not reproduce the live path, so no fix could be measured.
  - *Solution:* pre-association detection caches, a cadence replay that runs the real tracker, live-manager
    replays with sync and bounded queues, a deterministic queue harness, synthetic scenarios, and outcome
    counters.
  - *Expected improvement:* fixes measurable at E1/E2.
  - No production behaviour change.
- **B · Per-person sex removed (F-15).**
  - *Problem:* the local API exposed a per-track sex estimate, which breaks the hard privacy limit.
  - *Solution:* the field is removed end to end, and the contract is bumped.
  - *Expected improvement:* only daily aggregates exist. E1.
- **A2 · Labelling tools.** The count label format, `label_clip.py`, `score_counts.py` and the protocol.
  Tooling only.
- **C · Tracker on capture time (F-01..F-03).**
  - *Root cause:* Ultralytics trackers count frames, so at about 1 fps a person lost for one frame was
    expired or mis-associated.
  - *Solution:* `CadenceByteTracker` expires lost tracks on capture time, a weak non-fused stage was added,
    and sparse-update counting was introduced.
  - *Expected improvement:* fewer id switches and dropped crossings at live cadence. E1, E2.
- **D · Open Space timing (F-04..F-07).**
  - *Solution:* one shared analysed-interval estimator, a one-missed-frame bridge, a brief presence hold,
    freshness by snapshot publication, ReID results kept across one miss, and per-business-day attribution.
  - *Expected improvement:* fewer split visits and fewer presence flickers. E1, E2.
- **E · Doorway continuity (F-08..F-10).**
  - *Solution:* guarded mutual-winner stitching (margin 0.01, doorway only), counted history cleared on a
    stitch, cooldown rearm after a strong reversal, and physical-generation crossing keys.
  - *Expected improvement:* no state shared between different people at the line. E1, E2.
- **F · ReID scheduling (F-12..F-14).**
  - *Solution:* sampling paced in seconds, a per-camera fast budget (1 credit/s, burst 3), a doorway
    pre-crossing evidence bank kept out of the gallery until an entry claims it, a fixed 3-sample consensus,
    staleness judged at completion, and quality-only same-day matching.
  - *Expected improvement:* ReID work bounded on 4-camera hosts, and no evidence-starved entries. E1, E2.
- **G-a · Recovery and clocks (F-20, F-21).** Commit-aware writes and caches, retries and degraded
  settlement, and wall-clock robustness. E1.
- **G-b · Sync (F-22, F-23).** Scoped telemetry snapshot and acknowledgement, plus a paged outbox.
  Contract 5. E1.
- **G-c · Restore (F-18, F-19).**
  - Backup v2 with a doorway checkpoint, v1 read compatibility, the dedup-restart disclosure and a
    source-scoped tile.
  - The backend's Pydantic API schema accepts format 2, with no database column, and both OpenAPI clients
    are regenerated.
  - Contract 6. E1, plus PostgreSQL round trips.
- **H · Sex evidence dedup (F-17).** Anonymous view keys, deduplicated before weighting. E1.
- **I · Long runs (F-24..F-26).** Doorway writes outside the capture/status lock, ReID failure counters with
  a degraded flag, and alias and binding retirement. Contract 7. E1, plus the soak, lock probe and benchmark.
- **Final-review fixes (FR-1, FR-2, FR-4).**
  - **FR-1:** the counts shown and saved only include crossings committed to the ledger. A rejected or
    failed crossing no longer leaves an extra count.
  - **FR-2:** a correction recorded after a same-day restore takes effect, even when its time ties or
    precedes the checkpoint cutoff.
  - **FR-4:** a refresh without usable sex evidence no longer erases earlier evidence.
  - Evidence: E1, plus an unchanged paired-line replay and lock probe.

## 5. Before and after

The full tables are in `09-validation.md`. The headline E2 results compare post-A1, which has START's
behaviour, with the final code:

- **Queue consistency.**
  - In the live-path doorway replays, sync vs bounded unique visitors differed by up to 2 at START (dense
    Fast 8 vs 10, occlusion 5 vs 4). They agree in all 8 final cells, as do entries, exits and occupancy.
  - Stable tracks still differ for dense Quality (40 vs 38).
  - Open Space predicted uniques still differ by 2 for dense Fast (22 vs 24) and by 1 for dense Quality.
    The largest START gap was 3.
- **Open Space evidence.** Unidentified bounded visits on the occlusion clip fell from 4 to 1.
- **Visit grouping.** Dense-clip Open Space visits fell (222 → 153 at 1 fps), consistent with fragments
  rejoining. Occlusion-clip visits did not all fall: with ReID off they went 296 → 303. These are behaviour
  changes, and their direction against the truth is unknown.
- **Doorway on production paired lines:** 36 entries and 17 exits over 12 cadence runs, where each pair is
  one physical crossing. START tooling had no paired-line option.
- **Long run (Batch I soak, 12 simulated hours).** Resolver aliases went 270 → 0 and cached bindings
  3,240 → 0. Gallery and memory are unchanged.
- **Capture under a slow write.** Raw publication went about 265 ms → under 1 ms, and status about
  270 ms → under 10 ms.
- **Throughput, START → final, doorway clip, 4 interleaved windows each (`09-validation.md` §6).**
  - **1 camera:** +5.6% fps with 5.3% less CPU.
  - **4 cameras:** −2.1% fps over all valid windows (the primary result). A sensitivity check without
    START's first window gives −9.5%; nothing establishes a warm-up cause for that window. Both are within
    the G5 limit of a 10% loss, but the second is close to it.
  - **Memory** (mean of per-window median RSS): −0.8% at both camera counts.
  - **Unresolved per-batch observations:**
    - G-a's first 4-camera doorway group showed −13.0% with all windows valid; its reversed repeat was
      unstable.
    - G-c's first 1-camera Open Space pair showed +22.7% CPU with +43.4% throughput.
    - H's benchmark admitted no ReID work.
    - The cumulative comparison covers the doorway only.
  - **Release check:** if G5 clearance is needed for a release, repeat the matched 4-camera doorway and
    Open Space comparisons on a dedicated quiet host.

## 6. Real-world fitness verdict

- **Detection.**
  - *Unchanged models.* YOLO11 under OpenVINO, with profiles uncalibrated (F-29).
  - *Observed:* of the confident boxes above the counting threshold, the tracker kept 81–95% at 1–5 fps at
    START, and 87% at 1 fps in the final code. This measures tracker and detector agreement, not detector
    recall.
  - *Weakness:* a truncated box can still register a crossing (F-11).
  - *Verdict:* no evidence-based fitness claim is possible. Detector recall for small, occluded or
    low-light people is unknown until representative clips are labelled. A labelled pilot is the next step.
- **Tracking and counting.**
  - *Strength:* much more robust at the real live cadence than at START. The tracker uses capture time,
    visits bridge a missed frame, and doorway counting needs a complete paired crossing with guarded
    stitching.
  - *Remaining risk:* a source-ID swap inside the doorway band (F-08 residual) and very crowded doorways at
    about 1 fps, where people move more than a body height between analysed frames.
  - *Verdict:* behaviour is more consistent at the live cadence. Fitness for any reporting purpose is
    **not yet validated**: no human-verified counts exist.
- **ReID (unique visitors).**
  - *What it is:* an estimate based on anonymous appearance, labelled as estimated in the product.
  - *Observed:* doorway unique counts agree between queue modes in the tested cells, and ReID cost is
    bounded. In the Batch F replays, no doorway entry was left without evidence.
  - *Weakness:*
    - Open Space queue modes still differ by up to 2.
    - The Batch F budget gives each person fewer fast views. Against post-E, the occlusion unique count went
      15/18 → 20; against START (post-A1), 17–18 → 20.
    - Lookalikes can still cascade (F-28).
  - *Verdict:* unique visitors are an estimate that can drift either way: splits overcount and false merges
    undercount. Validate them on labels before relying on them.
- **Sex classification.**
  - *What it is:* reported only as daily group totals. No API, WebSocket, UI, report, backup or log carries
    a per-person or per-track estimate.
    - Locally, SQLite observation rows hold anonymous classifier evidence for the observation retention
      window. That is a per-observation logit sum, which predates this cycle, and per-view weighted logits
      with anonymous view keys, added by Batch H. These rows can be linked to an anonymous track or visitor
      id. This is the FR-3 disclosure (section 7).
  - *Strength:* each view now counts once.
  - *Weakness:* the fast head misses its accuracy gates, and the split is shown as "estimated" at any
    evidence share. Both are owner decisions (F-16).
  - *Verdict:* indicative only. **Not suitable** for any decision that depends on the split, until it is
    validated on labelled data.

## 7. Limitations and remaining manual validation

- **Accuracy is unmeasured (E3).**
- **Same-source ID swap at the line** (F-08 residual) and **single-line jitter after a stitch**. The second
  applies only without paired lines, which the desktop always sends.
- **Truncated-box crossing** (F-11). **Lookalike cascade** (F-28).
- **Batch F trade-off** (measured against post-E, the pre-Batch-F tree).
  - Doorway consensus share fell: 45/100 vs 68/100 of entries reach a 3-view consensus. The rest decide on
    1–2 views.
  - The doorway-clip Open Space Fast sync/bounded gap is 2.
  - Occlusion unique count went 15/18 → 20.
- **F-16 (owner decision):** the sex display and fast head are unchanged.
- **F-21:** the legacy incremental ledger stays commit-ordered. Aligning it would change reporting
  semantics (G1).
- **G-a:** a failed first crossing write loses that crossing. It shows as a camera error, and after FR-1
  the saved counter no longer includes it. Interrupted pending entries settle as degraded on restart.
- **FR-2 residual:** a doorway *movement* captured after a restore, whose wall time ties or precedes the
  checkpoint cutoff (a tie or a backward clock), stays out of the shared balance. Corrections are fixed.
- **F-30:** missed exits drift the shared balance upward. This is carried; any change would need G1.
- **Batch D:** live presence includes the brief hold, but stored occupancy history does not.
- **Batch H:** rows written before Batch H keep their original, possibly duplicated, sex weighting until they
  expire.
- **Batch I:** the counting lock still covers each crossing's SQLite write. A stalled write delays that
  camera's next analysed frame, though no longer its capture or status.
- **G-c, v1 restores:** a mixed-mode source row from a v1 backup has no area-only baseline. The tile can omit
  that restored Open Space estimate.
- **G-b/G-c:**
  - The telemetry snapshot and backup export or restore briefly hold the SQLite writer lock.
  - A restore is skipped if the server revision numbering restarts.
  - Restored ledger data survives a source rollback. An older backend rejects format 2.
- **CXA-018 native items:**
  - a blocked native capture read or detector call can outlive Stop;
  - a detector failure after startup ends that camera's loop;
  - a native ReID call can outlive close.
- **Electron:** once, under load, the development-mode logging spec showed "Camera service unavailable"
  after sign-in instead of the Dashboard. A sign-in and rebind race is plausible. Whether it predates this
  cycle is **unverified**. A second targeted run once missed the camera startup toast; that cause is also
  unverified.
- **Portal:** `lint:tailwind` fails on the unchanged `dashboard.css:260` (`flex-shrink` → `shrink`). It
  predates this cycle.
- **Packaging:** the installer and the installed-application verification were not built. No production
  `VITE_API_BASE_URL` is configured in this checkout.
- **Review independence:** Batch I and Phase 5 were completed by Claude (section 9).
- **FR-3, local sex evidence (Claude's decision; owner to revisit).** SQLite observation rows keep anonymous
  classifier evidence linked to an anonymous track or visitor id, for the observation retention window.
  - Per-observation sums existed at START. Batch H adds per-view values.
  - Nothing is exposed outside the local database.
  - The stricter alternative is to persist only daily aggregates. That would mean deduplicating in transient
    state and losing cross-restart dedup.
- **Manual validation still needed:**
  - a labelled pilot (section 8);
  - an installer build with the real API URL, then `verify-installed-application`;
  - a multi-hour soak on real cameras;
  - a check of the restore disclosure on a real same-day restore.

## 8. Next steps

1. **Label about 10 clips of 60 s per mode** with `label_clip.py` and `labelling-protocol.md`, then score them
   with `score_counts.py`.
   - This gives E3 counting precision and recall (crossings, presence, tracks and visitor associations) with
     confidence intervals, and settles the Batch F merge question.
   - Sex-split validation (F-16) and detector calibration (F-29) need separate labelled evidence and scoring.
     `score_counts.py` does not cover them.
2. **Tune the Batch F fast budget against labels.** There is headroom: 620 vs 1,138 fast admissions.
3. **Add a foot-point anchor that handles truncated boxes** (F-11), and resolve same-source swaps at the line
   (F-08).
4. **Run the intermittent Electron spec repeatedly on START and on the final tree under load.** Fix it as a
   regression if it reproduces only on the final tree; otherwise make the Dashboard retry automatically
   after a rebind. Fix the one-word portal lint.
5. **Owner decision on FR-3:** keep the disclosed local per-view sex evidence, or move to aggregate-only
   persistence.
6. **Decide G1** for the legacy ledger ordering (F-21), the missed-exit drift (F-30) and the native
   interruption items (CXA-018).
7. **Build and verify the installer** with the production API URL.

## 9. Authorship, independence and the final review

- **Codex limits.** Codex hit its usage limit six times: E r1, E r3, F r0, F r2, G-c r0 and I r0. Each time,
  Claude stopped orphaned processes and snapshotted the tree, and the work resumed in a new Codex task.
- **The owner's override.** On 2026-11-29 the owner asked Claude to take over when Codex runs out, so the
  implementation could finish.
- **What Claude then did:**
  - **Batch I:** finished it from Codex's partial code, with no source edits by Claude, and reviewed it.
  - **Phase 5:** ran all of it.
  - **Phase 6:** triaged the final review, wrote the documentation fixes and this report. Codex wrote the
    code fixes, and Claude reviewed them.
  - **Labelling:** all of that work is labelled as Claude's. None of it is presented as Codex's.
- **Consequence.** For Batch I and the validation, implementation and review were not independent.
- **Final review.** Codex's usage reset in time. Codex (`gpt-6.2-sol`, high) reviewed the whole diff
  independently and wrote `10-final-review-codex.md`. Its verdict was **not ready**, with nine findings.
  It reviewed code it largely wrote itself (A1–H, most of I), so it is a fresh review, not independent
  authorship.

  Triage, by Claude under the owner's delegation:

  | Finding | Severity | Outcome |
  | --- | --- | --- |
  | FR-1 · rejected crossing advanced the saved counter | High | **Fixed** (Codex; reviewed by Claude): committed-count publication, rollback on reject or failure, tests for both orderings |
  | FR-2 · correction after restore ignored | High | **Fixed:** a destination-local correction marker. The post-restore movement tie is disclosed (section 7). |
  | FR-3 · local per-view sex evidence | High | **Kept and disclosed.** Claude's decision; flagged for the owner. |
  | FR-4 · empty refresh erased evidence | Medium | **Fixed** |
  | FR-5 · replay conclusions overstated | Medium | **Fixed in the docs** (`09-validation.md` §2, sections 1, 5 and 6 here) |
  | FR-6 · G5 claims too broad | Medium | **Fixed in the docs:** all-valid result primary, sensitivity labelled, per-batch observations disclosed |
  | FR-7 · documented mypy failed | Medium | **Fixed:** exports moved to a hidden directory; plain `uv run mypy .` passes |
  | FR-8 · Electron flake origin unverified | Medium | **Fixed in the docs:** marked unverified, with a next step |
  | FR-9 · missing limitations and history | Low | **Fixed in the docs:** F-30, carried constraints, contract 3 → 7, schema unchanged, gate counts reconciled |

  After the fixes, Claude re-ran the ML gates (803 passed, 5 xfailed) and `ml:bundle`. Codex re-ran the
  paired-line replay (identical crossing rows) and the lock probe (`09-validation.md` §8).

## 10. Rollback

- **Source.** Each batch boundary is a temporary-index tree recorded in `00-workflow-state.md`. A batch patch
  is `git diff <prev-tree> <tree>`. Dependent batches roll back in reverse order.
- **Contract unit.** The local service, Electron, verifiers and fixtures roll back together as one contract
  unit. Each of these was bumped together:
  - B (3 → 4);
  - G-b (4 → 5);
  - G-c (5 → 6, plus backup format 1 → 2 and the backend schema with both generated clients);
  - I (6 → 7).
- **Data written by D, G-c, H and the fixes cannot be undone by reverting source:**
  - per-day attribution (D);
  - restored balances, disclosure flags and the correction marker (G-c, FR-2);
  - view-keyed sex evidence (H).
- **Database resets.** No database reset was done. Under the pre-production policy, development databases
  may be recreated with owner authorisation.
