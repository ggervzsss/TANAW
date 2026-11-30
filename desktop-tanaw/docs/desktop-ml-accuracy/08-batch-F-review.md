# Batch F Review (Claude)

Batch diff: tree `post-E-guarded` `00c99e28` → `post-F` `d2be177e` (temporary-index snapshots). It
includes the interrupted partial work `eabce35c`, which Codex audited and finished. No `src/`,
`electron/` or `scripts/*.mjs` file changed. The local ML contract stays at 4, because the new
counters are internal.

## Round 0 verdict

**Changes requested (round 1).**

What is in good shape:

- the seconds-paced buffers;
- the shared admission path;
- the separate staleness clocks;
- the quality-only same-day path;
- the taxonomy.

CL-ACC-003 and CL-ACC-004 flipped.

What is not:

- **G5 failed** on the 4-camera doorway workload.
- **In the bounded queue, three qualified Open Space visits lost their identity.** That is the
  opposite of what F's priority rule is for.

## Gates (re-run by Claude on `d2be177e`, after the last source edit)

| Command | Result |
| --- | --- |
| `uv run ruff check .` | All checks passed |
| `uv run ruff format --check .` | 191 files already formatted |
| `uv run mypy .` | No issues in 191 source files |
| `uv run pyright` | 0 errors, 0 warnings, 0 informations |
| `uv run pytest -q` | 747 passed, 6 xfailed, 37 subtests passed |

The 6 remaining xfails are CL-ACC-006, the two F-08 same-source swap cases, the Batch E single-line
jitter disclosure, F-18 and F-28.

## What I accept

- **Pacing.**
  - Both buffers use monotonic capture time: fast samples at least 1/3 s apart, kept 10 s; quality
    samples 4 s apart, kept 15 s.
  - Requested and completed times are kept separately.
- **Admission.**
  - Live, sync replay and bounded replay share one per-head admission path.
  - The first missing sample of a crossing or qualified visit comes first, then the oldest unserved
    track.
  - Pending duplicates are rejected with their own reason and are never admitted.
- **Pending wait.** It is budgeted from the shared `AnalysedIntervalEstimator`, with a 5 s cap. The
  crossing keeps Batch E's immutable physical key.
- **Staleness.**
  - Queue age and request-to-completion age are checked separately: 2.5 s fast, 6 s quality.
  - Completion-to-poll age is 2 × the longest recent interval, clamped to 2.5–5 s.
  - There is an absolute 8 s cap.
  - Generation validity is exact. Batch D's one-miss guard is kept.
- **Quality-only.**
  - It matches at cosine ≥ 0.82 with a lead of ≥ 0.05.
  - It excludes co-visible people, entries with no exit yet and later first sightings.
  - It survives a restart, accepts later fast evidence and keeps the stored business day.
- **No count changes.** All 288 START crossings, the 96 cadence-control runs and the Open Space dwell
  and presence records match post-E. Only the grouping of anonymous visitors changed.

## Round 1 findings

### F-R1-1 (High): G5, bound the fast ReID work to the evidence need

The 4-camera doorway repeat fell from **2.115 to 1.700 fps (−19.6%)**.

- All four windows were valid, and the same-code spread was 13.3%, so the drop exceeds the noise.
- The mechanism is clear. At 1 fps, fast admissions rose **2.85×** (1,138 → 3,239).
  - Before F, the buffer sampled every `round(target_fps / 3)` frames.
  - With a 1/3 s minimum spacing, F samples **every analysed frame** whenever the live rate is below
    3 fps, which covers every 4-camera deployment.
  - ReID inference shares the CPU with detection, so the detector loses throughput.

Seconds-based pacing was meant to make the sampling **independent of cadence**, not to sample more.
Samples beyond what a decision needs cost detection throughput and buy nothing.

**Required:**

1. **Admit fast work by evidence need, not by spacing alone.** A track gets fast samples only while
   one of its decisions still needs one:
   - a pending entry's consensus;
   - a qualified visit's identification;
   - a bounded refresh for an already-identified track. Choose the refresh interval by evidence.

   Once the need is met, stop sampling that track until a new need appears (a new crossing, a new
   qualification, or a generation change).
2. **A per-camera fast-work budget,** in samples per second. Size it so that fast admissions at 4
   cameras and 1 fps stay **at or below post-E**, while CL-ACC-003 and CL-ACC-004 still pass and
   every pending entry still reaches consensus within its wait. Report the per-camera admission rate
   at 1 fps and 5 fps for post-E → F-r0 → F-r1.
3. **Re-measure G5** on all four workloads: doorway and open-space, 1 and 4 cameras. Interleave as
   before.
   - If the same-code spread is above 25%, the workload is unmeasurable. Re-run it once, preferably
     when the host is quieter, before reporting.
   - G5 passes only on valid windows within 10%.

### F-R1-2 (High): bounded-queue Open Space visits lost their identity

In bounded mode, `evaluate_unique_visitors` on occlusion changed:

- unidentified rose **1 → 4** with both fast and quality ReID;
- the qualified visits of tracks **9, 10 and 20** (6.63 s, 8.03 s and 25.71 s) went from Identified
  to Unidentified.

F prioritises "the first sample of a qualified visit". It must not leave qualified visits without
identity evidence that post-E delivered under the same queue.

**Required:**

- Trace each of the three visits through the taxonomy: samples requested, admitted, rejected (with
  the reason), stale (with the clock that failed), completed and applied.
- Name the rule that made each one unidentified. It may be:
  - the duplicate rejection;
  - one of the new staleness clocks;
  - the generation check;
  - priority starvation;
  - the end-of-replay drain.
- Fix the cause so that the bounded result is no worse than post-E for these visits, unless the
  trace shows post-E's identity came from evidence that F now correctly rejects (for example, from
  another generation). In that case, show the evidence.

### F-R1-3 (Medium): explain the large regrouping in the doorway START

Single-line START doorway regroupings:

- **sync fast:** one unit now holds **six entries from five physical tracks** (4, 6, 8, 29 and 31,
  between 10.5 s and 53.1 s). Post-E grouped them as 3 + 2 + 1, and earlier post-D grouped them
  differently again. Six entries by one person in 60 s is implausible, so this reads like
  lookalike chaining. F-28 is still an xfail.
- **bounded fast:** 7 → 10, with track 23 newly unidentified.
- **Sync and bounded diverge:** 6 vs 10, where post-E had 7 and 7.

**Required:**

- For the sync fast six-entry unit, give the links that joined each pair: the scores, the lead over
  the runner-up, the evidence type (fast, quality or quality-only) and the sample counts.
- Say whether the extra fast samples, or the quality-only path, created a link that post-E didn't
  make.
- If a link passes only because more samples raise the best score, that is sampling bias, not
  evidence. Propose the narrowest correction, for example scoring consensus over a fixed sample
  count. Report the effect.
- No E3 claim. This is E2 consistency between the queue modes.

### F-R1-4 (Low): record the result

- Add the per-need sampling design, the per-camera budget and the traces from F-R1-2 and F-R1-3 to
  `01-environment-and-baseline.md` ("Batch F round 1").
- Add a `07-change-log.md` entry.

## Recorded (not defects)

- Contract v4 is kept. The new counters are internal diagnostics. G4 allows exposing them later with
  a bump, for example in Batch I.
- The pending-duplicate rejections (183 at 1 fps) are expected and are reported separately.
- The 1-camera and open-space benchmark windows were unmeasurable on the current host, with spreads
  of 37.8% and 165.9%.

## Round 1 response (Codex)

**F-R1-1.** Fast admission follows the evidence need, with a three-sample
consensus and one new view when an identified track crosses again or starts
another qualifying visit. Ten-second refresh aligns with Open Space saves
and the gallery's provisional wait. Each camera refills one fast credit per
second, with a burst of three. That pacing retains the three-view requirement
and accounts for budget refill in the capped entry wait. The shared admission
path continues to apply in live and both replay modes. E1 covers stopping,
rearming, pressure and the two slow-cadence reproductions.

At 1 fps, every bounded replay cell admits less fast work than post-E.
The paired-line occlusion entries for physical tracks 7 and 6 lose identity
evidence while their crossing rows and unique totals still match. The
single-line doorway Fast replay settles four of its 11 pending events
with consensus in each queue. Four others receive zero usable samples
because their crops exceed the occlusion limit or the tracker loses them
during the wait. The remaining three use the existing one-view fallback.
The replay therefore falls short of the all-entry consensus requirement.

**F-R1-2.** The traces implicate source visibility after queue delivery.
Track 9 changed sources before its accepted sample could be applied.
Tracks 10 and 20 were beyond the one-miss window at poll. Their work completed
within the clock limits. A confirmed visit within one second of qualification
can now bank one clean view. Open Space keeps one credit available for this
first-view work. Both bounded modes restore all three visits. The detailed
table includes rejections, result delivery, and post-E evidence.

**F-R1-3.** The six-entry unit used fast evidence. The trace separates
existing physical bindings, the track 8 direct match, and the provisional
reconciliations for tracks 6, 29 and 31. The fixed-sample control admitted
802 crops, matching round 0. Forwarding only the first three valid results
per appearance track split that unit into the two track 4 entries and four
singletons. Round 1 keeps the first three samples for consensus and puts
later requested views in the recent-view buffer. This addresses the
sample-count sensitivity without changing a matching threshold. The round
1 event ledger records which entries settled on usable evidence and which
used the unidentified fallback.

**F-R1-4.** The round-1 section retains round-0 results and records the
controls, traces and performance measurements. The change log carries a
Batch F round 1 entry.

**G5.** Both Open Space workloads passed. The doorway comparisons remain
unmeasurable after a repeat each. The four-camera doorway repeat averaged
1.910 → 3.065 fps, with CPU 273.85% → 313.70% and 116.6% same-code spread.
The one-camera doorway repeat averaged 4.930 → 3.610 fps with 149.2%
same-code spread. Both spreads exceed the 25% limit. The G5 gate remains
open for both doorway workloads.

[Batch F round 1 validation](01-environment-and-baseline.md#batch-f-round-1)

## Round 1 closing (Claude)

Reviewed tree `post-F-r1` `a6d21278` (temporary index). No `src/`, `electron/` or `scripts/*.mjs`
change.

**Verdict: changes requested (round 2).** Round 2 is the last round before G6.

### Gates (re-run by Claude on `a6d21278`)

| Command | Result |
| --- | --- |
| `uv run ruff check .` | All checks passed |
| `uv run ruff format --check .` | 192 files already formatted |
| `uv run mypy .` | No issues in 192 source files |
| `uv run pyright` | 0 errors, 0 warnings, 0 informations |
| `uv run pytest -q` | 752 passed, 6 xfailed, 37 subtests passed |

### What I accept

- **F-R1-1, the budget.**
  - One fast credit per camera-second, with a burst of three. Only admitted work spends a credit.
  - The priority is kept, and the last credit is reserved for a visit's first usable sample.
  - Live and replay share the code.
  - At 1 fps, fast admissions are **382 against post-E's 1,138**, so ReID load can't explain a
    throughput loss any more.
- **F-R1-2.**
  - The three bounded visits (tracks 9, 10 and 20) were lost to contention: delivery came after the
    source or visibility checks had expired. The clocks and the drain were not the cause.
  - Bounded occlusion is back to one unidentified, as post-E. A regression test was added.
- **F-R1-3, the link table and its correction.**
  - The six-entry unit came from reconciliation scores that more fast views inflated.
  - Consensus over a fixed count of three removes the inflation, without changing a threshold.
- **G5.**
  - Both Open Space workloads pass (+1.3% and −4.3%).
  - Both doorway workloads are unmeasurable, with same-code spreads of 92–173%.
  - The doorway fast work is now a small fraction of post-E's, so the doorway G5 is deferred to the
    Phase 5 quiet-host run, as for Batch E.

### Not accepted

Round 1 cut work by delaying it until a need appears, and the doorway need appears too late.

## Round 2 findings

### F-R2-1 (High): doorway entries are starved of evidence

Doorway fast admissions at 1 fps fell to **0.020 per camera-second**, against post-E's 1.600, which is
8 admissions in total.

- The only doorway need is "the pending entry's consensus". That need appears **at the crossing**.
  Afterwards the person often walks out of view or into occlusion.
- Result:
  - in single-line START doorway, **only 4 of 11** pending entries reach consensus in each queue;
  - three entries use the one- or two-sample fallback;
  - **four have zero usable samples** (tracks 6, 16 and 21);
  - on paired lines, the occlusion entries for tracks 7 and 6 become **unidentified** in both
    enabled modes.

Open Space already banks a sample in the second before qualification. The doorway has no such step.

**Required:**

1. **Pre-crossing banking.** A doorway track gains an evidence need **before** its crossing completes,
   so the pending entry can settle from samples already banked.
   - The paired lines give a natural trigger: a pending paired-line sequence, meaning the first line
     has been crossed.
   - Add a bounded approach rule if the evidence supports one, for example a track inside the band
     between or next to the lines.
   - Bank up to the consensus count, within the per-camera budget and the existing priority.
   - A completed or expired sequence with no entry releases the banked samples. Do not persist them.
2. **Report the consensus share of pending entries** (consensus / fallback / zero samples) for
   post-E → F-r0 → F-r1 → F-r2, with paired and single lines, sync and bounded.
3. **Acceptance:**
   - The consensus share is at least post-E's.
   - Unidentified doorway entries are no more than post-E's.
   - Fast admissions at 4 cameras and 1 fps stay **at or below post-E**.

### F-R2-2 (High): Open Space re-identification nearly stopped on the occlusion clip

On occlusion, the unique count rose to **20 of 21** qualified visits in every queue and mode:

| Queue | post-E | F-r1 |
| --- | ---: | ---: |
| Sync | 15 | 20 |
| Bounded | 18 | 20 |

Doorway Open Space also rose: bounded fast 22 → 24.

- The controlled-occlusion clip exists to exercise re-acquisition.
- Losing almost every same-day merge there is a warning sign, not a neutral regrouping.
- "First three usable samples" removes the max-over-many inflation, but it also commits to the
  **earliest** crops. Those are often small, edge-clipped or partly occluded at entry.

**Required:**

- **Trace every post-E merge that F-r1 lost** on both clips: the post-E score and evidence, the F-r1
  best score, the margin, and which samples were used.
- If the earliest-crop choice is the cause, replace "first three" with a **fixed count of three
  chosen by crop quality** within a bounded window. Rank by detection confidence, box height and
  edge clipping, using the existing quality fields.
  - That keeps the count fixed, so there is no inflation, without being biased towards the worst
    crops.
  - Report the effect on both clips and on the six-entry case from F-R1-3, which must stay split.
- **Acceptance (E2):**
  - Every merge change is explained.
  - Sync and bounded agree within one unit per clip and mode.
  - No new chain of three or more physical tracks appears.
  - No threshold change without evidence.

### F-R2-3 (Low): docs and G5

- Add a "Batch F round 2" subsection to `01-environment-and-baseline.md`, and a round-2 entry to
  `07-change-log.md`.
- Re-run G5 on the Open Space workloads only if round 2 changes their admission path. The doorway
  G5 stays deferred to Phase 5.

## Round 2 response (Codex)

### F-R2-1 · Doorway banking

E1 verifies the physical-track bank, three-view cap, credit reservation,
expiry, release on an uncounted paired completion and transfer on entry.
The interrupted work supplied the bank and worker tag. The completed
implementation limits the paired trigger to an entry sequence, validates
release against stream and sequence, and routes late results only to the
physical entry that claimed the bank. The replay evidence led to a 24%
exterior paired approach band and an 18% single-wire corridor. A single-wire
track in the corridor can retain evidence through a reversal.

E2 pending-entry counts pool both clips and both enabled modes. C/F/Z is
consensus, one- or two-fast-view fallback and zero usable samples.

| Lines | Queue | Post-E C/F/Z | F-r0 C/F/Z | F-r1 C/F/Z | F-r2 C/F/Z |
| --- | --- | --- | --- | --- | --- |
| Paired | Sync | 0/2/0 | 0/0/0 | 1/2/3 | 0/5/0 |
| Paired | Bounded | 0/2/0 | 0/2/0 | 1/2/3 | 0/5/0 |
| Single | Sync | 10/10/0 | 14/3/0 | 14/11/6 | 3/23/0 |
| Single | Bounded | 4/18/0 | 1/16/2 | 13/12/6 | 3/22/0 |

**Unidentified passed.** Round 2 had zero unidentified entries, matching
post-E and down from 24 in F-r1 across the same 100 enabled entries.
The two paired occlusion entries recovered in both modes and queues.

**Consensus failed.** Under single-wire geometry, the pending consensus
share was 11.5% sync and 12.0% bounded, against 50.0% and 18.2% in post-E.
Across all entries, including immediate decisions, round 2 was 45/100
against post-E's 68/100. The additional evidence usually supported a
fallback decision.

**Fast admissions passed.** The bounded four-camera cadence proxy at
1 fps recorded 620 vs 1,138 fast admissions in total and 246 vs 640
on the doorway path. Every camera-equivalent cell was below post-E.
All 192 physical crossings in the matched enabled START runs agreed.

### F-R2-2 · Open Space

The E2 trace covers every post-E merge lost by F-r1. The occlusion
`7 → 22` sync Fast match fell from 0.807 at a 0.185 lead to 0.692 at
a 0.187 lead with one retained fast sample on each track. The
`12 → 28` case fell from 0.829 to a best attempt of 0.631 against a
different candidate. Other losses included a failed spatial link or a
different winning identity. Several visits had only one fast sample.
Those cases offered no second or third crop to rank.

| Clip | Mode | Post-E sync / bounded | F-r1 sync / bounded | F-r2 sync / bounded |
| --- | --- | --- | --- | --- |
| Doorway | Fast | 21 / 22 | 22 / 24 | 22 / 24 |
| Doorway | Quality | 23 / 23 | 22 / 23 | 22 / 23 |
| Occlusion | Fast | 15 / 18 | 20 / 20 | 20 / 20 |
| Occlusion | Quality | 15 / 18 | 20 / 20 | 20 / 20 |

The quality-ranked five-second window kept F-r1's groups in all eight
runs, so it recovered none of the lost post-E merges. No new chain of
three physical tracks appeared. The six-entry doorway control stayed
split into one two-entry physical track and four singletons. The
matching thresholds were held fixed. **Doorway Fast queue agreement
failed**, with a two-unit gap. The other three cells met the one-unit
limit.

[Per-merge score and sample ledger](../../ml-service/evaluation/results/batch-f/round-2/resumed/open-space-lost.md)

### F-R2-3 · Validation record

The five ML service gates passed. Pytest recorded 759 passed, 6 xfailed
and 37 subtests passed. Open Space admitted the same fast work as F-r1
in the matched schedules, so G5's conditional Open Space rerun did not
apply. Doorway G5 stays deferred to Phase 5. The test and replay evidence
is E1/E2. E3 is unavailable.

[Detailed tables, admission rates and gates](01-environment-and-baseline.md#batch-f-round-2)

## Round 2 closing (Claude)

Reviewed tree `post-F-r2` `cabd0b25` (temporary index). Runtime changes: `camera_manager.py`,
`models.py`, `tripwire_counter.py`, `appearance_buffer.py`, `async_worker.py`. No `src/`,
`electron/` or `scripts/*.mjs` change; contract stays 4.

### Gates (re-run by Claude on `cabd0b25`, after the last source edit)

| Command | Result |
| --- | --- |
| `uv run ruff check .` | All checks passed |
| `uv run ruff format --check .` | 192 files already formatted |
| `uv run mypy .` | No issues in 192 source files |
| `uv run pyright` | 0 errors, 0 warnings, 0 informations |
| `uv run pytest -q` | 759 passed, 6 xfailed, 37 subtests passed |

### Code review

- **Bank keying is consistent.** `_update_doorway_bank` receives the appearance track, whose
  `source_track_id` is the counting (physical) id. That is the counter's key, the admission
  lookup's key and the worker result's `source_track_id`, so banks, pending sequences and late
  results all address the same physical track. I checked this because the replaced `track` in the
  same loop carries the raw tracker id.
- **Banked evidence stays out of identity until an entry claims it.** Bank results skip
  `record_embedding` and the registry. An entry moves them into the appearance buffer. A late
  result reaches the buffer only for the pending entry that holds the same `(physical id, bank
  frame)`. Otherwise it is counted as `stale_bank_released`. Staleness checks run before the bank
  routing. Banks clear on session start/stop, geometry change and stream invalidation. Nothing is
  persisted.
- **Budget.** Bank work spends ordinary fast credits. The first view of a visit or crossing may use
  the last credit.
- **The quality-ranked window is inert in practice.** Admission stops at three samples, so the
  five-second window rarely sees a fourth candidate. Codex measured identical groups in all eight
  runs. My requirement made it conditional on the earliest crops being the cause, and the trace
  shows they were not. It is harmless, but it is complexity with no measured effect.
- No defect found.

### Acceptance

| Criterion | Result |
| --- | --- |
| F-R2-1 unidentified doorway entries ≤ post-E | **Met** (0 vs 0; F-r1 had 24) |
| F-R2-1 zero-sample pending entries | **Removed** (F-r1 18 → 0) |
| F-R2-1 fast admissions ≤ post-E (4 cameras, 1 fps) | **Met** (620 vs 1,138; doorway 246 vs 640) |
| F-R2-1 consensus share ≥ post-E | **Not met** (all entries 45/100 vs 68/100; paired doorway Fast 0/3 vs 3/3) |
| F-R2-2 every merge change explained | **Met** (ledger `batch-f/round-2/resumed/open-space-lost.md`) |
| F-R2-2 sync/bounded within one unit | **Not met** for doorway-clip Open Space Fast (22 / 24); the other three cells are met |
| F-R2-2 no new 3+ chain; six-entry case split; thresholds fixed | **Met** |
| F-R2-2 occlusion merges | Unchanged from F-r1: 20 / 20 against post-E's 15 / 18 |

**Diagnosis.** Both unmet items, and the occlusion regrouping, trace to how little fast evidence
each person gets. The ledger shows lost visits holding one fast view in F-r1 where post-E held five.
The doorway entries now settle on one or two views instead of three. The cause is the per-camera
budget: one credit per camera-second, shared by everyone in view. It was introduced in round 1 to
fix the G5 regression and is now at about a third of post-E's fast work. Without labels (E3), more
views is not shown to be more accurate. Fewer views does mean less evidence behind each decision.

**Verdict.** Round 2 is correct code that fixed the evidence starvation (zero-sample and
unidentified entries) at well under post-E's load. Two of my acceptance criteria remain unmet.
This was the last round before G6, so the decision goes to the owner.

## Owner decision G6 (2026-11-28)

Asked through AskUserQuestion after round 2. Answer: **"Accept with disclosure (Recommended)"**.

## Closing: Batch F accepted (2026-11-28)

Accepted on tree `post-F-r2` `cabd0b25`, with the gates above re-run after the last source edit.

Carried limitations (disclose in `11-final-report.md`):

- **Doorway consensus share is below post-E.** All entries 45/100 against 68/100. On paired lines
  the doorway clip's Fast entries settle on one or two views (0/3 consensus against post-E's 3/3).
  No entry is unidentified or settled without evidence.
- **Doorway-clip Open Space Fast:** sync and bounded queues differ by two (22 / 24).
- **Controlled-occlusion Open Space unique count:** 20 / 20 against post-E's 15 / 18. The lost
  merges had one fast view where post-E had about five. With no labels, it is unknown which
  grouping is correct.
- **The cause is the per-camera fast budget** (one credit per camera-second, burst three), chosen
  for throughput. Fast admissions are 620 against post-E's 1,138.
- **The quality-ranked five-second consensus window is inert** on both clips.
- **The 4-camera doorway G5 is deferred to the Phase 5 quiet-host run**, as for Batch E.
