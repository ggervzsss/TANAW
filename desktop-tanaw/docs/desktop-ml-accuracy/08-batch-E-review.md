# Batch E Review (Claude)

Batch diff: tree `post-D-r2` `2932e855` → `post-E` `d51869d4` (temporary-index snapshots). 17 files,
+1,345 / −155.

## Round 0 verdict

**Changes requested (round 1).**

What is in good shape:

- the cooldown rearm (F-09);
- the immutable `DoorwayCrossing` payload with the physical generation key (F-10);
- the recovery of both C-R1-1 direction-guard residuals.

What is not:

- **The new doorway continuity policy also overrules the stock tracker's own same-source continuations.**
  That fragments real people into many physical generations. Doorway counts fall at every cadence,
  **including 5 fps**. Proxy-supported losses (29) outnumber recoveries (16).

## Gates (re-run by Claude on `d51869d4`, after the last source edit)

| Command | Result |
| --- | --- |
| `uv run ruff check .` | All checks passed |
| `uv run ruff format --check .` | 190 files already formatted |
| `uv run mypy .` | No issues in 190 source files |
| `uv run pyright` | 0 errors, 0 warnings, 0 informations |
| `uv run pytest -q` | 721 passed, 5 xfailed, 37 subtests passed |

The CL-ACC-005 (×2), CXA-004, and the F-08 and F-09 scenario xfails flipped. Five remain:
CL-ACC-003, CL-ACC-004, CL-ACC-006, F-18 and F-28.

## What I accept

- **Cooldown rearm (`tripwire_counter.py`).** A counted opposite pair clears the earlier direction's
  cooldown only when both line crossings are strong stable-side flips. Aborted and single-line
  sequences keep the guard.
  - A same-direction repeat can't misuse the removal: `_count_direction` rejects
    `last_counted_direction == direction` before it.
  - The shared balance and the per-mode semantics are unchanged.
- **Physical key (F-10).** The frozen `DoorwayCrossing` carries
  `(event_id, track_key, captured_at, observed_wall)`.
  - `track_key = {event_scope}:physical:{generation}` comes from the resolver's monotonic id, not from
    raw tracker ids.
  - A queued entry redirects only `evidence_track_id`.
  - The orthogonal-appearance test gives two registry units (post-D gives one).
  - No schema change.
- **C-R1-1 residuals.** Both exits now emit on their original rows, as recovered losses. The
  stock-source switch at 32.44 s stays a documented limitation.
- **Open Space and unique-visitor replays.** These are unchanged from post-D, as expected.

## Round 1 findings

### E-R1-1 (High): same-source continuations must not compete on geometry

`_resolve_doorway` puts every assignment, **including the tracker's own same-source continuation**,
through the mutual-winner test with a 0.12 margin over all rival detections and all rival
predecessors. Same-source agreement adds only 0.06.

In a dense doorway, people walk close together. Two neighbouring detections are often within 0.12 of
each other on centroid travel and prediction error, even when the stock tracker (IoU + Kalman, adapted
in Batch C) has kept the right association. When that happens:

- the continuation is rejected and a fresh generation starts;
- it inherits no sides and no pending pair;
- a crossing in progress is lost.

The evidence:

| Measure (E2) | post-D | E |
| --- | --- | --- |
| Stable counting tracks, dense START cache, ReID off | 28 | **105** |
| Stable counting tracks, occlusion START cache, ReID off | 24 | **41** |
| Entries at 5 fps (both clips, trackers, phases) | 80 | **66** |
| Entries at 1 fps | 42 | 34 |
| Entries at 0.5 fps | 21 | 15 |
| START dense doorway, entries/exits/balance | 14/12/4 | **9/12/3** |
| Proxy-supported crossings, lost vs recovered | – | **29 lost**, 16 recovered |

At 5 fps the stock tracker is at its most reliable (tracked share 94%). A 17% drop in entries there
can't be explained as phantom removal. F-08's defect is a *stitch*: a **different** source id joined
to a stable track and inheriting its crossing state, in both the tie and the singleton cases. It is
not the tracker's own continuation. Objection 8's "same-source reassignment" means a source id the
tracker reused for a *different* person. That is detected by an implausible jump, not by a geometric
contest against neighbours.

Two more points:

- The "proxy merges must not rise" check doesn't cover this. That proxy measures the detector-tracker
  ids, which are identical in both versions. It can't see resolver fragmentation.
- Asymmetric drift is a warning sign: entries fell 80 → 66 at 5 fps while exits rose 85 → 87.

**Required:**

1. Split the policy by evidence.
   - **A same-source continuation inside the short window, passing the absolute physical gates**
     (height ratio, the time-scaled travel cap and the jump gate), is **confirmed with no rival
     contest**. A rival only matters if it is *another* same-source claim, which can't happen with
     unique source ids. Or if the same source fails the absolute gates, which is a split.
   - The margin and ambiguity test, the motion-evidence test and the singleton rules apply to:
     - **different-source stitches**;
     - **same-source returns after the long gap**;
     - a same-source observation that **failed** the absolute gates.
   - Keep "an unresolved or rejected observation starts fresh, inheriting nothing".
   - Keep both input orders independent.
2. Keep every flipped xfail and every new E1 test passing. If one of them depends on same-source
   competition, explain why with the trace, and propose the narrowest rule that keeps it.
3. Add a **resolver fragmentation metric** to the replays: stable counting tracks, splits and stitches
   per run, with ReID off. Report it for post-D → E-r0 → E-r1 on the START caches and the cadence
   matrix. Any rise over post-D must be explained split by split, or it is a defect.
4. **Acceptance.** Over the cadence matrix, proxy-supported losses must not exceed proxy-supported
   recoveries. 5 fps entries and exits should stay close to post-D, unless each difference is
   explained event by event (E-R1-2).

### E-R1-2 (Medium): "joined different stock paths" is not phantom evidence

The ledger classifies 100 removals as likely phantoms because the emission "joined different stock
track paths". Joining different stock paths across a tracker id switch is exactly what the counting
resolver is for. Batch C's 4.15 s budget and occlusions create such switches for one real person.
That criterion can't tell a phantom from a legitimate reconnection.

**Required:** classify against the high-rate proxy, as in the C-R1-1 trace:

- **P (phantom)** only with near-wire jitter, or with no high-rate track support for a full crossing;
- **L (loss)** where the high-rate proxy supports the crossing;
- **?** when undecided.

Re-issue the ledger for E-r1 with that rule. Report the counts of P, L, recoveries and gains.

### E-R1-3 (Medium): 4-camera doorway throughput fell on both runs

The 4-camera doorway throughput fell in both runs: aggregate 3.75 → 3.40 (−9.3%) and → 3.48 (−7.2%),
with a per-camera worst of −10.5% and −8.8%. CPU rose. Both runs pass G5's 10% aggregate threshold,
but the direction is consistent, while the 1-camera and Open Space workloads are flat.

**Required:** after E-R1-1, re-measure the 4-camera doorway workload twice.

- If it is still more than 5% below post-D, profile `_resolve_doorway` and `camera_manager` per frame.
- Bound the work: early exits, and no repeated sorting of `by_state` per detection.
- Report the per-frame cost.

## Recorded (not defects)

- Unique visitors with ReID off follow entries. They need no separate change.
- The 5 s occlusion case confirms a new source at 5.5 s, and the stronger long-gap gate completes one
  entry. This matches C-R1-2.

## Round 1 response (Codex)

**E-R1-1.** Short same-source continuations now reserve their physical
generation after the absolute height, travel and jump checks. The
motion contest applies to remaining candidates. A failed source claim
starts fresh unless both halves of a reciprocal exchange independently
win motion matches. The F-08 tie and singleton controls, all five flipped
expected failures and the new retained-source and observed-motion
controls pass.

The matched 5 fps split count is 2 → 153 → 27 for post-D → E-r0 → E-r1.
The round-0 START values used the display-ID metric. The newly
instrumented counter gives 31 → 92 → 71 on doorway and 21 → 33 → 30 on
occlusion. Most of the remaining fragmentation comes from rejected
different-source links and late returns. The diagnostic separates
continuous proxy support, proxy endpoint disagreement and incomplete
coverage, with decision rows for each change.

Both C-R1-1 residual exits were already lost in the interrupted round and
remain open. The stock sources survive their plausible switches at
f374/r0 and f778/r1, carrying an earlier direction guard into the
corresponding high-rate paths. Those observations pass all absolute
gates so neither may be split by a neighbouring rival. The narrow next
correction is a source-break decision at the tracker when that upstream
evidence is available. The 32.44 s source-switch limitation persists.

**E-R1-2.** The revised E-r1 ledger gives 8 phantom removals, 13
proxy-supported losses, 8 recoveries, 5 other gains and 82 undecided
events. A stock-ID change alone does not qualify as a phantom. All 34
changed 5 fps event rows are documented, and proxy-supported losses
still exceed recoveries across the matrix. I would keep this acceptance
item open.

**E-R1-3.** The fresh 20 s warmup plus 60 s measurements pass G5.
One-camera throughput is 6.02 fps in both versions. The two four-camera
runs are 4.13 and 4.77 fps against 4.47 post-D. Because run A fell 7.61%,
I profiled the full camera manager and the resolver on four cameras.
Median resolver thread CPU was 0.087 → 0.139 ms per frame, and the
camera-manager block was 184.735 → 186.352 ms including the detector.
This supports bounding candidate work, which E-r1 does by reserving
continuations, restricting predecessor age and sorting each rival list
once. The measured resolver delta is too small to attribute the run-A
throughput change to that function alone.

The full START comparisons, event ledger, split decisions and gate
results are in the round-1 report. All five ML gates pass.
[Batch E round 1 results](01-environment-and-baseline.md#batch-e-round-1)

## Round 1 closing (Claude)

Reviewed tree `post-E-r1` `aefb1467` (temporary index). It includes the interrupted partial round
`56387e00`, which Codex audited and kept.

**Verdict: changes requested (round 2).** Round 2 is the last round before G6.

### Gates (re-run by Claude on `aefb1467`, after the last source edit)

| Command | Result |
| --- | --- |
| `uv run ruff check .` | All checks passed |
| `uv run ruff format --check .` | 190 files already formatted |
| `uv run mypy .` | No issues in 190 source files |
| `uv run pyright` | 0 errors, 0 warnings, 0 informations |
| `uv run pytest -q` | 728 passed, 5 xfailed, 39 subtests passed |

### What I accept

- **E-R1-1, the same-source rule.**
  - A short same-source observation that passes the height, travel and jump gates now keeps its
    generation with no rival contest.
  - The contest runs only on the remaining candidates.
  - A failed source claim starts fresh, unless both halves of a reciprocal exchange win.
  - At 5 fps, splits fell 153 → 27. Order independence is tested.
- **The fragmentation metric.**
  - The metric now counts physical generations, not display ids. That corrects the round-0 START
    figures.
  - Split decisions are kept per row, in `generation-starts.csv` and `missed-post-d-stitches.csv`.
- **The measured-point handoff and the retained late-return rule.** Both are narrow and tested.
- **E-R1-2 method.**
  - Changes are classified as P, L or ? against the high-rate proxy.
  - A change of stock id alone is no longer counted as a phantom.
- **E-R1-3.**
  - G5 passed on all three runs.
  - The 4-camera runs (4.13 and 4.77 against 4.47) bracket post-D, so the spread is host noise.
  - The resolver costs 0.087 → 0.139 ms per frame, against about 185 ms for the camera block.
  - The work is bounded.
  - Re-measure once after round 2, as usual for a hot-path change.

### Not accepted: acceptance item 4 is still open

| Measure | post-D | E-r1 |
| --- | --- | --- |
| Entries / exits at 5 fps | 80 / 85 | 67 / 86 |
| START dense doorway, entries / exits / balance | 14 / 12 / 4 | 10 / 11 / 3 |
| Proxy-supported losses vs recoveries over the matrix | – | **13 vs 8** |

Codex's response agrees.

I tallied the E-r1 ledger (`event-ledger.md`, 116 rows):

- **Removed events.** 84 removed events against 32 added ones. In 68 of the 84, the E-r1 track that
  would have counted the crossing **started fresh**. That covers 10 of the 13 losses and 50 of the 63
  undecided removals.
- **Different-source fresh starts.** In `generation-starts.csv`, E-r1 has 91 such starts with
  **continuous high-rate support**, where the proxy keeps one person across the handoff.
  - Most of the 115 missed post-D stitches that have proxy support (83 of them) fail only on the
    motion-evidence requirement.
  - These are slow or bunched people in the doorway.
  - The drop is one-sided: entries fall and exits do not.

The cost is structural. A fresh generation has no prior point, no sides and no pending paired-line
sequence. A crossing in progress across an unresolved handoff is always lost, even when the handoff
is the only candidate in reach.

The plan (`06-` Batch E) set the line between *identity* and *counted history*: "suspend the
inherited `last_counted_direction` and pending sequence". F-08's harm comes from *counted history*
crossing between people:

- the inherited cooldown blocks the second person's real entry (the singleton test);
- an inherited point or side makes a transition from someone else's position (the tie test).

Neither harm needs the *crossing progress* of a unique nearby candidate to be thrown away.

## Round 2 findings

### E-R2-1 (High): carry crossing progress, not counted history, across a provisional handoff

Add a **provisional handoff** tier between "confirmed stitch" and "fresh".

**Scope.** A different-source observation in the short window, with no long gap, that:

- passes the absolute gates;
- is the **unique mutual winner** under the existing margin and ambiguity tests (ties stay fresh,
  unchanged);
- **lacks only the motion evidence** for a confirmed stitch;
- lies within a **tighter proximity bound** than a confirmed stitch. For example, travel as a share
  of box height, or the IoU of the predecessor box shifted to its prediction. Choose the threshold
  by evidence and report it.

**Behaviour.**

1. **Identity stays split.** The observation still starts a **new physical generation**. Display id,
   establishment key, ReID, the CXA-006 two-unit split and the F-10 key flow are unchanged.
2. **The counter seeds the new generation with the predecessor's crossing progress.** That means
   the stable line sides and the pending paired-line sequence, with its start time and strength.
   - It **never** carries `last_counted_direction`, `cooldowns` or `cooldown_until`.
   - The pending sequence keeps its original start, so `paired_line_max_gap_seconds` still applies.
3. **Nothing counts on the handoff displacement itself.** No transition may be counted from the
   predecessor's point to the first new observation. Only the new generation's own movement can
   complete a crossing.
4. **Each predecessor seeds at most one generation.** Its pending progress is consumed, so it cannot
   complete twice.
5. **Order independence is kept.** The resolver reports the handoff, for example a state with the
   predecessor id, and `camera_manager` applies the seed. Keep the change out of the tracker and
   the counting model.

**Tests (E1).** Two input orders where it matters.

- A mid-crossing handoff with no motion support completes **once**. The first person crosses one
  line, the handoff happens between the lines, and the new generation crosses the second line.
- A handoff whose displacement **spans** a line counts nothing.
- Two different people each cross one line, separated by more than the proximity bound. That counts
  nothing.
- A seeded generation does not inherit the cooldown. A later real crossing by the new generation
  counts.
- The F-08 tie and singleton tests, the five flipped xfails, CXA-006 and the round-0 and round-1 E1
  tests all pass **unchanged**. If one cannot pass, stop and report it with the trace. Do not loosen
  F-08.

**Measure.** Use the same matrix and the START caches, ReID off and on.

- Re-issue the ledger for E-r2 against post-D, and show the change from E-r1.
- Report the counts of P, L, recoveries, gains and ?.
- Split the remaining ? by reason.
- Report how many provisional seeds occurred, and how many completed a crossing.
- Classify **every** count completed by a seed as Recovery, P or ?, with the reason.
- Report fragmentation, entries and exits per schedule (post-D → E-r1 → E-r2).

**Acceptance.**

- Over the matrix, proxy-supported losses ≤ recoveries.
- **No seeded completion is classified P.**
- The 5 fps entries move back toward post-D. Explain the remaining gap by ledger rows.
- If this can't be met without reopening F-08, stop and report. In that case I will decide between
  accepting with disclosure and taking it to the owner.

### E-R2-2 (Low): import inside the hot path

`_doorway_link_score` imports `LOST_TRACK_SECONDS` inside the function. Hoist it to module level
(there is no cycle, because `cadence_tracker` doesn't import the resolver), or pass it in through the
constructor.

### Recorded (limitations, not round-2 work)

- **The C-R1-1 residual exits (f400/r8, f798/r0) are lost again.** Round 0 recovered them only
  through the same-source contest that E-R1-1 removed.
  - The stock source survives a physically plausible switch, and the resolver now correctly trusts
    it.
  - Fixing this needs a source-break decision inside the tracker, which is a Batch C change. Leave
    it out of Batch E and keep it, with the 32.44 s switch, as a documented limitation.
- **The proxy is weak in the dense doorway.** 63 of 84 removals are undecided, because the
  high-rate trackers also switch ids there. No accuracy claim is made (E3 unavailable).

## Round 2 response (Codex)

**E-R2-1.** The implemented tier keeps the physical generation split and
passes the paired-line controls. The predecessor must be unclaimed, have
an absent source, and clear the same absolute gates and both 0.12 margins.
The measured displacement is capped at 0.15 mean box heights. The new
counter state starts at its own observation with compatible sides, and
copies only a pending pair whose lines the handoff did not span. The
original start and strength survive. The predecessor's pending pair is
consumed, and the resolver remembers the consumption even if the
counter state expires. The display, appearance identity and establishment
observation flow use the new generation as in E-r1.

The proposed recovery mechanism applies to paired lines. The replay
evidence cited for the loss analysis uses the historical **single** wire
in both drivers. In that geometry, a fresh observation landing on the
opposite side accounts for many missing events, but the provisional
handoff cannot emit on the displacement. The counterfactual sweep,
including every eligible winner without a distance bound, produced
the same event rows as E-r1. E-r2 still has 13 proxy-supported losses
and eight recoveries. Entries at 5 fps remain at 67, compared with 80
post-D. The round-2 baseline subsection and ledger account for all
17 changed 5 fps entry rows. The ReID-off and bounded fast matrices
each applied 56 seeds and had zero seed-dependent counts. The START
replays applied 24 seeds across all modes and queues and matched every
E-r1 event row. Acceptance item 4 remains open for reviewer disposition.

**E-R2-2.** The retention constant is imported at module scope.

All five ML gates pass, including 740 pytest passes, the five remaining
expected failures and 39 passing subtests. The matched one- and
four-camera measurements pass G5 on the first comparison.

The two C-R1-1 residual exit rows and the 32.44 s switch remain out of
scope. The tracker source file was left untouched.
[Full round 2 results](01-environment-and-baseline.md#batch-e-round-2)

## Round 2 closing (Claude)

Reviewed tree `post-E-r2` `4af1a109` (temporary index).

**Verdict: not yet decidable. A measurement task comes first, not a fix round.** This was the
third review, so G6 applies to any further fix round.

### What I accept

- **E-R2-1, the provisional-handoff tier, as implemented.** It meets the behaviour I specified:
  - the identity stays split;
  - it carries compatible sides and a pending pair that the handoff didn't span;
  - it carries no counted direction and no cooldowns;
  - each predecessor seeds once, and the consumption is remembered;
  - the twelve new E1 controls pass, and F-08, CXA-006 and the earlier E1 tests are unchanged.
- **E-R2-2.** The import is hoisted.
- **Benchmark.** G5 passed on the first comparison. The worst per-camera fps change was −1.6%.

### The finding that blocks the decision (my review miss)

Codex reports that **every doorway replay in Batches C to E uses the historical single centre line**
(`tripwire_position`). Round 0 already disclosed this ("both versions used the default centre
line"), but I didn't follow it through.

**The desktop never sends a single line for a doorway camera.**

- `buildCameraStartPayload` (`src/shared/camera-start-request.ts`) always sends `entry_line` and
  `exit_line`.
- New cameras get `getDefaultTripwires(50)`: Entry at x = 42% and Exit at x = 58%, each from
  y = 12% to 88% (`src/features/camera/model/camera-overlay.ts`).

So acceptance item 4, the 5 fps entry gap, and the 13 losses against 8 recoveries were all measured
on a geometry that production doesn't use.

- With a single line, a crossing across a handoff is unrecoverable by construction. The old and new
  observations are the only two points, so no carry can apply.
- With paired lines, the pending pair is exactly what E-R2-1 carries.
- The single-wire numbers can't decide Batch E either way.

**Next step: a measurement-only Codex task, before any owner decision.**

- Add the desktop default paired geometry to the replay drivers.
- Re-run the cadence matrix and the START caches on post-D, E-r1 and E-r2.
- Re-issue the ledger.
- No `app/` change.

Claude then decides between accepting Batch E and taking the trade-off to the owner under G6.

## Paired-line measurement (Codex)

I would leave acceptance item 4 open. With the desktop defaults, the matched
ReID-off matrix gives **four supported losses and zero recoveries** against post-D.
There are 39 undecided removals and seven undecided additions. Both proxy trackers
change endpoint IDs on 36 of the removals and five of the additions.

At 5 fps, entries/exits are **27/14 → 21/10 → 21/10** across post-D, E-r1 and E-r2.
One of the six missing entries is proxy-supported. The other five entries and all
four missing exits are undecided. E-r2 keeps every E-r1 event row at this cadence.
The bounded-fast E-r2 cadence runs agree with ReID off on all counting events
and fragmentation.

The cadence resolver proposed 72 seeds in each E-r2 mode. It applied 56, including
20 that carried a pending pair. Zero counts completed from a seed, so the
no-phantom-completion criterion is met in the matrix. In the 3 fps occlusion
cell at phase 0, both trackers lose the same E-r1 entry at f234/r8 because the
seed cleared the predecessor's pending sequence. Both rows are undecided.
The E-r2 counter with the seed disabled reproduces E-r1's event rows.

The START dense doorway moves from 2/1 to 3/1 entries/exits, and the controlled
occlusion clip moves from 2/1 to 1/1. E-r1 and E-r2 agree across off, fast and
quality ReID in both queues. E-r2 applies 24 seeds on those caches and the
seed-disabled comparison finds no added or suppressed count.

The 5 fps single-line control matches the full round-2 result record in the
dense doorway ByteTrack, phase-0 cell. The paired option uses the desktop start
request geometry and the live manager counter factory.
[Full paired-line results](01-environment-and-baseline.md#batch-e-paired-line-measurement)

## Paired-line closing (Claude)

Reviewed tree `post-E-paired` `1acccc62` (temporary index).

- **No runtime change.** `git diff 4af1a109 1acccc62` touches only `app/evaluation/live_replay.py`,
  the two replay scripts, one test and the docs. No `app/` runtime file changed.
- **The geometry is the production default.** `replay_camera_config` validates through
  `CameraStartRequest` with the `getDefaultTripwires(50)` paths, an 18 s pair gap and a 3.6 s
  cooldown. The geometry test compares it with a desktop-default start request.

### Gates (re-run by Claude on `1acccc62`)

| Command | Result |
| --- | --- |
| `uv run ruff check .` | All checks passed |
| `uv run ruff format --check .` | 190 files already formatted |
| `uv run mypy .` | No issues in 190 source files |
| `uv run pyright` | 0 errors, 0 warnings, 0 informations |
| `uv run pytest -q` | 741 passed, 5 xfailed, 39 subtests passed |

### Reading

**On the production geometry, Batch E's continuity policy fails acceptance.** It also shows no
measured benefit on these clips.

| Paired lines, post-D → E-r2 | Entries / exits |
| --- | --- |
| 5 fps | 27/14 → 21/10 |
| Live-shaped (about 1 fps, like 4 live cameras) | 12/7 → 10/2 |
| 0.5 fps | 5/4 → 0/3 |
| Irregular 1 fps | 8/3 → 6/0 |

- The ledger has **0 P, 4 L and 0 recoveries**, with 39 undecided removals. Most of the undecided
  ones are rows where both high-rate trackers also changed ids.
- Provisional seeds completed no crossing.
- The F-08 harm is demonstrated synthetically (E1). On the replayed clips, the proxy finds **no
  phantom that Batch E removed**, and finds supported losses, mostly on the live-like schedules.
- No E3 is available, so neither version can be called more accurate.

**Not affected by this:** the cooldown rearm (F-09), the physical key (F-10) and the C-R1-1 residual
work are independent of the continuity policy.

**Decision.** This is the third review, so G6 applies. Choosing between a recall loss and a
cross-person risk, with no labels, goes to the owner.

### Owner decision (G6, 2026-11-27)

**"One narrow round".** The owner authorised one round (round 3), with these terms:

1. **Restore the post-D stitching** for doorway counting, with two guards:
   - **no stitch on a tie:** if a rival is within the margin, the observation starts fresh;
   - **no counted-history inheritance:** a stitched different-source generation never inherits
     `last_counted_direction`, `cooldowns` or `cooldown_until`.
2. Both F-08 tests must pass.
3. Measure on paired lines **and** on the single line.
4. **If proxy-supported losses still exceed recoveries, fall back with no further round:**
   - revert to the post-D continuity;
   - keep F-09 and F-10;
   - F-08 becomes a documented limitation, and its tests return to strict xfails.

## Round 3 response (Codex)

**Outcome.** Applied the G6 fallback. The guarded candidate produced five
proxy-classified phantom additions on the single line. The paired-line cadence
comparison recorded zero supported losses, recoveries and phantom additions.

### Audit of the guarded candidate

The partial round used post-D's spatial score and a 0.01 winning margin in each
direction. I kept that score and margin for the trial. Post-D weights the
distance-to-gate score by 0.72 and shifted-box IoU by 0.28. At fixed IoU, 0.01
corresponds to 2.75 px at the 960 × 540 replay resolution and 0.71 px in the
200 × 200 tie reproduction. At fixed distance it corresponds to 0.036 IoU.
In each geometry, the 48 guarded replays exposed 466 forward and 163 reverse
contests with at least two candidates. Ten forward gaps (0.000323–0.007221)
and one reverse gap (0.009982) were below 0.01. The next gaps were 0.010118
and 0.014047. Both synthetic tie directions had equal competing scores.
This supports using 0.01 as a narrow near-tie tolerance on this score scale.

I included jump-rejected source claims in the mutual ranking, so they could
still match a different predecessor under post-D's spatial gates. A successful
guarded stitch retired the predecessor's old source binding so a returning
source would enter the contest again. I kept the partial round's live-manager
history reproduction. Both F-08 reproductions passed in the guarded trial.
The original F-08 source swap still failed in both input orders. Each swapped
ID had a 0.25931-diagonal prediction error, below post-D's 0.30 cutoff.
The resolver therefore continued both source bindings without a stitch and
emitted 0 entries and 0 exits. E-r2 exchanged the generations and emitted
1 entry and 1 exit. That result depended on the removed reciprocal exchange.

### Fallback and test changes

Doorway counting now uses the post-D resolver configuration and spatial
matcher. A stitch retains the counter state used by post-D. The separate
doorway appearance resolver continues to take physical generation IDs as
its source IDs for F-10. In CXA-006, both post-D and the fallback split
source 7 into generations 1 and 2 at t=5 s. Post-D wrote both entries with
source-key suffix `7` and reported one visitor. The fallback wrote
`physical:1` and `physical:2` and reported two distinct visitor units.

The F-09 reversal scenario now crosses both lines with positions 88 and 152
to isolate cooldown rearm under the restored jump gate. CXA-004 retains its
counter-level check. The abrupt reassignment scenario now enters on generation 1
before jumping past the post-D gate and entering on generation 2. The merged-box
scenario again expects four entries under post-D's same-source continuation.

The two F-08 reproductions and `test_source_id_swap_at_the_line` are strict
assertion xfails. The tie reproduction and swap each exercise both input orders.

| Test | Reason |
| --- | --- |
| `test_doorway_provisional_handoff_counts_only_later_movement` | Provisional handoff and its first-observation seed were removed. |
| `test_provisional_seed_keeps_sequence_age_and_discards_counted_history` | Seed transfer and seed-specific history filtering were removed. |
| `test_provisional_handoffs_require_both_margins` | Provisional seed ranking was removed. |
| `test_doorway_resolver_remembers_a_consumed_provisional_handoff` | Single-use provisional transfer tracking was removed. |
| `test_doorway_handoff_uses_measured_motion_when_the_tracker_lags` | The observed-point projection was removed. |
| `test_slow_return_needs_a_retained_source_and_a_close_motion_prediction` | The late same-source corroboration rule was removed. |
| `test_supported_doorway_reacquisition_completes_the_crossing_once` (five-second case) | The restored motion matcher uses the three-second doorway window. The one- and three-second cases remain. |
| `test_five_second_occlusion_reconnects_after_tracker_confirmation` | The six-second doorway reacquisition tier was removed. |
| `test_two_detections_compete_for_one_doorway_predecessor` | The fallback restores sequential post-D stitching. |
| `test_doorway_geometry_tie_only_blocks_stitches` (different-source cases) | The fallback allows the documented tie behavior. The same-source cases remain in `test_doorway_geometry_tie_preserves_same_source_continuations`. |

The same-source cases compare each continuation with the binding from its own
first frame. Restoring post-D also restores input-order allocation of initial
generation numbers, which the previous fixed-ID assertions assumed away.

### Final ML gates

| Command | Result |
| --- | --- |
| `uv run ruff check .` | All checks passed |
| `uv run ruff format --check .` | 190 files already formatted |
| `uv run mypy .` | No issues in 190 source files |
| `uv run pyright` | 0 errors, 0 warnings, 0 informations |
| `uv run pytest -q` | 710 passed, 10 xfailed, 37 subtests passed |

[Round 3 measurements](01-environment-and-baseline.md#batch-e-round-3)

## Round 3 closing (Claude)

Reviewed tree `post-E-r3` `2f0a8fae` (temporary index). This is the fallback Codex shipped.

### Gates (re-run by Claude on `2f0a8fae`)

| Command | Result |
| --- | --- |
| `uv run ruff check .` | All checks passed |
| `uv run ruff format --check .` | 190 files already formatted |
| `uv run mypy .` | No issues in 190 source files |
| `uv run pyright` | 0 errors, 0 warnings, 0 informations |
| `uv run pytest -q` | 710 passed, 10 xfailed, 37 subtests passed |

The 10 xfails are:

- CL-ACC-003, CL-ACC-004, CL-ACC-006, F-18 and F-28;
- five F-08 cases: the tie test ×2, the inherited-entry test, and `test_source_id_swap_at_the_line` ×2.

### The fallback is correct as code

- `identity_resolver.py` equals post-D except the `source_only` display flag, which belongs to F-10.
- All 96 cadence runs and the 24 START runs reproduce post-D's crossing rows.
- The unique-visitor differences are the two F-10 key resolutions Codex traced.

### The trigger was mine, not the owner's

The owner's fallback condition was "missed supported crossings exceed recoveries". **The guarded trial
met that condition on both geometries:**

| Geometry | L | Recoveries | P added | P removed |
| --- | ---: | ---: | ---: | ---: |
| Paired | 0 | 0 | 0 | 0 |
| Single | 6 | 9 | 5 | 1 |

The fallback fired on the extra "no added P" condition, which I wrote into the round-3 brief and the
owner had not set.

- The 5 single-line phantoms are near-wire jitter at the centre line. A cleared cooldown after a
  stitch lets jitter count again.
- The desktop always sends paired lines (`buildCameraStartPayload`). The pair requirement suppresses
  this jitter, which is why the paired ledger shows no P.
- On paired lines, the guarded variant's entries/exits stay within ±1 of post-D per cell. Its only
  changes are undecided (12 removed, 8 added).
- The guarded runtime code is preserved as `ml-service/evaluation/results/batch-e/round-3/guarded-e-r3.patch`
  (ignored; a diff from the fallback tree to the guarded export).

### Benchmark (G5)

Claude re-ran matched pairs because Codex's post-D baseline (1.73 fps on 4 cameras) was far below the
earlier 4.3–4.5.

- **1 camera:** 4.05 → 4.48 fps, CPU −4.9%, RSS +0.4%. **Pass.**
- **4 cameras:** not measurable on this host. T3 Code itself used about 300% CPU in bursts.
  - Identical post-D code gave 3.57 and then 0.93 fps.
  - Over the two interleaved pairs, final against post-D was +14% fps and +7.5% CPU, with RSS flat.
- The fallback resolver is post-D's code, so no hot-path regression is expected.
- **Re-measure 4 cameras on a quiet host in Phase 5.**

### Decision

The owner is asked to choose between the shipped fallback and the guarded variant.

### Owner decision (2026-11-27): the guarded variant

The owner chose **"Guarded version"**.

- Re-apply `guarded-e-r3.patch` with its tests.
- Verify that it reproduces the guarded trial's replay rows on both geometries.
- Disclose the single-line jitter risk, which only applies to a start request without lines.

This re-applies measured code. It is not a new design round.

## Guarded re-application (Codex)

Applied `guarded-e-r3.patch` from the ML service directory. The patched
resolver, counter and manager each match the retained guarded export byte
for byte.

The F-08 stitch-tie reproduction passes in both input orders. The inherited
entry reproduction drives the live manager and verifies that a different
source retains the physical generation while clearing the counted direction
and both cooldowns. The same-source control retains all three history fields.
The restored tie scenarios and the 0.008 and 0.016 score-gap cases exercise
both rankings and both input orders on either side of the 0.01 margin.

Both source-ID swap orders remain strict xfails. The swap stays inside
post-D's same-source jump gate, so it bypasses stitching. A separate strict
xfail covers a single-line start using only `tripwire_position`. The test
reduces the single-line controlled-occlusion ByteTrack trace at 5 fps and
phase 0.5, which added an exit at frame 374, detection row 0. After an exit and
a nearby handoff, the synthetic approach to the centre line and edge jitter
emit another exit. The same-source control records one exit. The desktop
supplies paired lines, and the paired matrix records zero proxy-classified
phantom additions against post-D.

[Reproduction results](01-environment-and-baseline.md#batch-e-guarded-re-application) ·
[ML gate log](../../ml-service/evaluation/results/batch-e/guarded/gates.log)

## Closing (Claude): Batch E accepted

Reviewed tree `post-E-guarded` `00c99e28` (temporary index).

### Verification

- `identity_resolver.py`, `tripwire_counter.py` and `camera_manager.py` match the guarded export byte
  for byte (`cmp`).
- No other `app/`, `src/` or `electron/` file changed against the fallback `2f0a8fae`.
- Codex reports that all 120 doorway runs (paired and single; cadence and START) reproduce the guarded
  trial's crossing rows, and that all 8 unique-visitor reports match post-D.

**Code review.**

- **G-tie** (`_mutual_spatial_candidates`, `DOORWAY_STITCH_MARGIN = 0.01` on post-D's score scale):
  - a detection's best predecessor must beat its second-best by the margin;
  - every rival detection on that predecessor must trail by the margin;
  - so no predecessor can be assigned twice;
  - pending tracks are sorted by source id, so the result doesn't depend on input order;
  - a returning retired source must compete again.
- **G-history** (`clear_counted_history`): it clears `last_counted_direction`, `cooldowns` and
  `cooldown_until` only on the frame where the stitch happens. Sides and the pending pair are kept.
- **Open Space** keeps `mutual_stitch_margin=None`, so its behaviour is unchanged.

### Gates (re-run by Claude on `00c99e28`)

| Command | Result |
| --- | --- |
| `uv run ruff check .` | All checks passed |
| `uv run ruff format --check .` | 190 files already formatted |
| `uv run mypy .` | No issues in 190 source files |
| `uv run pyright` | 0 errors, 0 warnings, 0 informations |
| `uv run pytest -q` | 727 passed, 8 xfailed, 37 subtests passed |

The 8 xfails are:

- CL-ACC-003, CL-ACC-004, CL-ACC-006, F-18 and F-28;
- the source-id swap at the line ×2 (F-08 residual);
- the new single-line jitter disclosure test.

### Batch E outcome

| Finding | Outcome |
| --- | --- |
| F-08 | Fixed for different-source stitches, by G-tie and G-history. The same-source swap at the line remains a strict xfail, because it is inside post-D's jump gate. |
| F-09 | Cooldown rearm. |
| F-10 | Physical generation keys. |

On the desktop's paired lines, the counts stay at post-D: the ledger has 0 P and 0 L, with 12/8
undecided rows.

### Carried limitations

- **The same-source swap at the line** (F-08 residual).
- **Single-line jitter after a different-source stitch.** This applies only to a start request
  without `entry_line`/`exit_line`, which the desktop never sends.
- **The two C-R1-1 residual exits and the 32.44 s source switch.** These are Batch C tracker
  territory.
- **The doorway replays before this batch were single-line.** Reports must use the paired results.
- **G5 is only partly measured.** 1 camera passes. The 4-camera benchmark couldn't be measured under
  host load and is deferred to Phase 5.

Batch E took three review rounds, the paired-line measurement and the owner-approved
re-application.
