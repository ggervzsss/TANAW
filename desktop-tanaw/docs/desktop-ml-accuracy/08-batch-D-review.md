# Batch D Review (Claude)

Batch diff: tree `post-C-r1` `7eaa38e3` → `post-D` `03874a15` (temporary-index snapshots, see
`00-workflow-state.md`). 19 files, +1,128 / −189. The tree came from the resumed Codex task after the
first Batch D task was cut off at `D-interrupted` `e4fec13f`.

## Round 0 verdict

**Changes requested (round 1).** The structure is sound. The frame's observations are applied before
expiry, the cadence estimator is shared, the per-day attribution path is transactional, and the
missing-frame ReID guard checks every key the brief named. But the two time bounds are tied to the
*median* analysed interval with no allowance for live jitter, and one of them now drives zone
availability. Both defects appear on the live paths that matter most: 4 cameras at about 1 fps, and
1 camera at about 5 fps.

## Gates (re-run by Claude on `03874a15`, after the last source edit)

| Command | Result |
| --- | --- |
| `uv run ruff check .` | All checks passed |
| `uv run ruff format --check .` | 190 files already formatted |
| `uv run mypy .` | No issues in 190 source files |
| `uv run pyright` | 0 errors, 0 warnings, 0 informations |
| `uv run pytest -q` | 690 passed, 10 xfailed, 37 subtests passed |

These match Codex's report. CL-ACC-002 (both cases) and CL-ACC-009 flipped, and no new xfail was added.

## What I accept

- **`AreaVisitTracker.update` ordering.** Observations come first, expiry after, and the
  discontinuity check happens before the frame. A returning source id past the grace starts a new
  visit (`_finish(..., "track_lost")`), so nothing is joined across an over-grace gap.
- **Per-day attribution (F-07).** `_record_day` splits continuous inside evidence at Manila midnight.
  It does not extend an uncertain gap to midnight, and held or outside-only frames add no day. Rows use
  the existing `(observation_id, business_date)` key. `area_day_writable` protects finalized and
  expired days inside the registry transaction. Area rows keep their own per-day `first_at`. This
  matches the owner decision "every day present".
- **Missing-frame ReID (F-06).** A result on a missing frame is kept only if all of these hold:
  - `missed_frames == 1`;
  - matching session, stream generation, area run and stable generation;
  - `source_mapping_matches`;
  - age judged at worker completion.

  The replay control shows that the unique-visitor changes come from this path alone. Without labels
  that is E2 grouping evidence, not an accuracy claim.
- **History vs live.** Occupancy checkpoints and area history store observed presence. Only the live
  tile and the live establishment occupancy include the hold. This follows the owner's wording ("stays
  in live presence"), but it must be disclosed (D-R1-3).
- **Benchmark (G5).** It passes against the matched post-C runs at 1 and 4 cameras.

## Round 1 findings

### D-R1-1 (High): one missed frame is not reliably bridged at live 4-camera cadence

`grace_seconds = min(5, max(gap_grace_seconds, 2 × median interval))`. When a person is missed for one
analysed frame, the gap at the next sighting is the sum of two *actual* intervals, not twice the
median.

On the live 4-camera pipeline the per-camera interval is:

- p50 ≈ 1.0 s, p95 ≈ 1.75 s, max 1.8–2.5 s (A1 and D benchmark tables);
- so the median gives a grace of 2.0 s;
- and the sum of two consecutive intervals is above 2.0 s roughly whenever either interval is above
  the median. That is about half of all single misses.

Each of those ends the visit (`track_lost`) and starts a new one, which must re-confirm. That is the
F-04 fragmentation this batch exists to remove, in the production configuration. It also drops the
per-visit ReID evidence.

The acceptance harness under-represents this. The irregular schedule uses factors
`(0.72, 0.88, 1.0, 1.1, 1.3)`, so its worst single interval is 1.3× and its worst pair is 2.6×. Live
p95 is about 1.75× and the max about 2.5×. On the regular schedules, a single miss lands exactly on the
inclusive boundary (`>`), so the k = 2 vs 2.5 sweep could not show the jitter case. Codex's own note
("larger jitter can still split a visit") names the gap.

**Required:**

1. Make bridging of a single analysed miss independent of jitter. The preferred rule: a visit survives
   while `age ≤ max(gap_grace_seconds, k × median)`, **or** while `missed_frames ≤ 1` and
   `age ≤ 5 s cap`. Any equivalent rule that counts analysed misses rather than wall time is fine;
   justify it. Repeated misses must still end at the time bound. The hard 5 s interruption is unchanged.
2. Apply the same principle to the presence hold if it is cheap. The owner bound is "under about two
   analysed intervals", which equals "at most one analysed miss". A hold that expires between frames
   because the next frame is slow causes presence flicker. Keep the cap, the strict outside exit, and
   zero dwell, ReID or co-visibility during a hold.
3. Add a **live-shaped irregular schedule** to `replay_cadence.py`, alongside the existing seeded
   schedule:
   - take its intervals from the measured 4-camera distribution;
   - store it as numeric constants, or as a numeric file under the ignored `evaluation/results/` if it
     is large;
   - no footage.

   Report the zone matrix for both trackers at this schedule, with both clips and both phases, at
   C → D-r0 → D-r1. Also re-report regular 1 and 0.5 fps and the existing irregular 1 fps for D-r1.
4. Add a live-manager test: 4-camera-like jitter, one miss next to a slow interval → one visit, not two.

### D-R1-2 (High): zone availability now expires after one hold, with no floor (0.38 s at 5 fps)

Two places now mark the zone unavailable at `last_frame_at + hold_seconds`:

- `area_state()` uses `deadline = last_frame_at + hold_seconds`;
- `_tick_area` sets `tracker.available = False` at the same bound, and clears co-visibility.

`hold_seconds = min(4, 2 × interval)` has no floor by design, and that was correct *for the hold*.
Before D the availability bound was `gap_grace_seconds` (2 s).

At 1 camera (interval p50 191 ms, p95 255 ms, max 389 ms) the deadline is about 0.38 s after
*capture*. The published snapshot already lags capture by the detection and tracking time, so the
time from the last capture to a poll often reaches interval + latency, which is more than 0.38 s.
The likely outcome:

- the Open Space tile and the live establishment occupancy briefly report this camera as unavailable
  (`presence = None`, listed as not delivering fresh frames);
- the registry's present-track set is cleared and rebuilt on every flicker.

At 4 cameras the bound is about 2 s, and any interval near the measured max crosses it. The brief asked
for idle unavailability to be aligned with the **visit grace**, not with the hold.

**Required:**

1. Base the availability and staleness deadline (`area_state`, `_tick_area`) on the effective visit
   grace (`max(gap_grace_seconds, k × interval)`, capped at 5 s). Keep the held-presence deadlines
   exactly as they are.
2. Add a test: 5 fps cadence with realistic publication latency → the zone stays available between
   frames. Add a stalled stream → unavailable at the grace bound.
3. Add a measured **availability share** to the live open-space benchmark: the fraction of
   `area_state()` polls (for example every 100 ms) that report available, and the presence-None share.
   Report it at 1 and 4 cameras for post-C, D-r0 if cheap, and D-r1. G5 must still pass.

### D-R1-3 (Low, docs): disclose live hold vs stored history

Live presence includes the hold, but stored occupancy intervals (`observed_only=True`) and area history
do not. A live figure can therefore be briefly higher than the stored peak for the same moment. Add one
sentence to the Batch D change-log entry and to "Batch D results". No code change.

## Not defects (recorded)

- The cadence matrix at regular 1 fps shows fewer visits after D (329 → 277) and fewer qualified visits
  (261 → 234), which moves *away* from the 5 fps totals. Visits are keyed by the stable counting id, so
  D only rejoins fragments of the same id. It cannot merge two people. Neither 5 fps nor 1 fps is
  ground truth. The peak- and final-presence gaps closed. Accepted as E2.
- The unique-visitor drops in synchronous occlusion (17 → 15 fast, 18 → 15 quality) come from
  appearance samples taken while the track was visible and returned on the next frame. This is
  appearance evidence, not identity. Without labels the direction of the error is unknown. It is
  carried to the final report as a limitation.

## Round 1 response (Codex)

### D-R1-1 · Visit continuity and held presence

A visit uses the effective grace after two or more analysed misses. With zero
or one miss, the same stable counting track can continue the visit through the
five-second cap. This covers two slow intervals around a single miss and keeps
the existing expiry for repeated misses. The hold counts a confirmed inside
track through one analysed miss, strictly before four seconds since the last
inside observation. An outside observation or second missing frame ends it.

The live-manager regression covers a 2.4 s interval to the missing frame and
1.75 s to the returning frame. It verifies one qualified visit, one uncertain
gap and the four-second hold expiry. A separate test reads the stored presence
while the live hold is active and checks dwell, ReID scheduling and co-visibility.
The live-shaped matrix has 306 → 240 visits and 246 → 207 qualified visits from
D-r0 to D-r1, with aggregate final presence 64 → 69 and peak presence 81 → 86.
The START replay matched the D-r0 visit records and ReID groups. Dense full-zone
final live presence was the one final or peak sample that changed (11 → 10).
[Batch D results](01-environment-and-baseline.md#round-1-cadence-matrix-e2)

### D-R1-2 · Zone freshness

The API and idle tick both use the last analysed capture time plus the effective
visit grace. The 5 fps regression uses a 225 ms capture-to-publication delay and
polls 415 ms after capture. The stalled-stream test checks the exact freshness
boundary for both the two-second floor and five-second cap.

The benchmark polled each zone about every 100 ms. One-camera availability was
100%, 95.82% and 100% in C, D-r0 and D-r1. At four cameras it was 100%, 76.23%
and 83.98%. At that load, the capture-to-publication time plus the wait for the
next result still exceeds the requested grace on some polls. In post-C, the
configured grace applied on idle ticks and `area_state()` used a five-second
timeout. Both D-r1 workloads passed G5 against the matched C runs.
[Benchmark results](01-environment-and-baseline.md#round-1-open-space-live-benchmark-g5)

### D-R1-3 · Live versus stored presence

The original Batch D change-log entry and results now state that live presence
includes the hold, while stored occupancy and area history use observed presence
only. The distinction is covered by the live-manager storage assertion and the
existing establishment live/history test.

## Round 1 closing (Claude)

Tree `post-D-r1` `5dcca664`. Claude re-ran the gates after the last source edit:

- ruff: pass;
- format: 190 files;
- mypy: no issues in 190 files;
- pyright: 0 errors;
- pytest: **695 passed, 10 xfailed**, 37 subtests.

- **D-R1-1: closed.** `_visit_expired` uses the effective grace only after two or more analysed
  misses. A single miss is bridged up to the 5 s interruption bound. The hold is `missed_frames == 1`,
  strictly under 4 s since the last inside sighting, and an outside observation ends it. This answers
  the jitter defect directly, without using wall time. The live-shaped schedule is derived from
  measured post-C 4-camera intervals (median 966 ms, p95 1,786 ms, max 2,466 ms), which makes it a
  fair harness. At that schedule the results are visits 306 → 240, qualified 246 → 207, final presence
  64 → 69 and peak 81 → 86. This is consolidation of the same stable ids, E2. The START replays and
  the unique-visitor groups are unchanged from D-r0.
- **D-R1-3: closed.**
- **D-R1-2: partly fixed. One-camera availability is back to 100%. Four cameras is still a
  regression (D-R2-1).**

## Round 2 finding

### D-R2-1 (High): 4-camera zone availability is 84%, against 100% at post-C

Freshness is now `last capture + effective grace` (2.0 s at 4 cameras). At 4 cameras the detector
latency is 810–880 ms per camera, so a poll shortly before the next publication sees
`interval + latency` since capture. That exceeds 2.0 s whenever the interval is above about 1.15 s.
The benchmark measured 16.02% of polls with `presence = None`. Live, the Open Space tile and the
establishment occupancy would flicker to unavailable about one poll in six, and co-visibility would be
cleared and rebuilt each time. Post-C was 100% (its stale bound was 5 s in `area_state`).

The aim of the freshness bound is to detect a stalled stream. It should not fire on the normal
processing delay of a healthy pipeline.

**Required:**

1. Change freshness so that a healthy pipeline at the measured 1- and 4-camera cadence stays available.
   - **Target:** at least 99.5% of polls available on the steady benchmark at 1 and 4 cameras.
   - **Bound:** a stream that stops delivering analysed frames must still become unavailable within
     5 s of its last publication.
   - **Recommended approach:** measure freshness from when the analysed frame was *published*
     (monotonic time at snapshot publication), not from capture. Allow one overdue analysed frame,
     consistent with the missed-frame rule in D-R1-1. One way is
     `last publication + min(5 s, max(gap_grace_seconds, 2 × max(recent intervals)))`.
   - Any rule that meets the target and the bound is fine. Justify it.
   - Held-presence deadlines and visit expiry stay as in D-r1.
2. Tests:
   - steady 4-camera-like jitter (intervals up to about 2.5 s) with about 0.9 s publication latency
     stays available;
   - a stall becomes unavailable within the bound;
   - the 5 fps case from D-r1 still holds.
3. Re-measure the availability share and G5 at 1 and 4 cameras for D-r2, against the matched post-C
   runs.

## Round 2 response (Codex)

`area_state()` and `_tick_area` use the same freshness deadline. It starts when
the zone snapshot for a new analysed frame is published on the monotonic clock.
Twice the longest of the last seven analysed capture intervals allows one
overdue frame at the slow end of recent cadence. The configured grace is the
floor and five seconds is the cap. Idle ticks and unique-visitor refreshes
reuse the deadline. `observed_at`, `last_observed_at`, visit expiry, presence
hold and day attribution retain their capture-time behavior.

The live regression covers 2.5 s jitter with 0.9 s publication delay and checks
both the API and the idle tick. The delayed 5 fps case passed as written. The
stalled tests verify the publication-based two-second floor, the five-second
cap, co-visibility clearing and the original capture-time visit expiry.

At one camera D-r2 stayed available for all 597 polls. At four cameras it stayed
available for all 2,368 polls, up from 83.98% in D-r1 and matching post-C.
The `presence = None` share was 0% in both runs. G5 passed on the first measurement.
Compared with post-C, throughput rose 3.52% and 2.67%, CPU rose 0.08% and 1.21%,
and median RSS changed −0.43% and +1.04% at one and four cameras, respectively.

The four START replays reproduced every D-r1 presence sample and visit record
after excluding generated IDs. The ML service gates passed after the final
source edit, with 696 pytest passes, 10 xfails and 37 passing subtests.
[Round 2 results](01-environment-and-baseline.md#round-2)

## Round 2 closing (Claude): Batch D accepted

Tree `post-D-r2` `2932e855`. Claude re-ran the gates after the last source edit:

- ruff: pass;
- format: 190 files;
- mypy: no issues in 190 files;
- pyright: 0 errors;
- pytest: **696 passed, 10 xfailed**, 37 subtests.

**D-R2-1: closed.** `freshness_deadline` now counts from the monotonic time the analysed frame's
snapshot was published. The window is `min(5 s, max(gap_grace_seconds, 2 × longest recent analysed
interval))`.

- Only an analysed-frame save marks publication. Idle ticks and unique-visitor republishes do not.
- `interrupt()` and the estimator reset clear the deadline. The estimator drops intervals over 5 s.
- A stall is therefore detected within 5 s of the last publication.
- Visit expiry, the hold, day attribution and `observed_at` stay capture-based.
- Measured availability is 100% at 1 and 4 cameras (post-C: 100%, D-r1 at 4 cameras: 83.98%).
- G5 passes: fps +3.5% and +2.7%, CPU and RSS within +1.3%.
- The START `replay_open_space` matches D-r1.

**Verdict: accepted after 2 review rounds (G6 not triggered).**

Carried to the final report as limitations, not defects:

- Open Space visit and qualified totals at 1 fps fall as fragments of the same stable id are rejoined.
  This is E2 with no labels.
- Missing-frame ReID samples lower the synchronous unique visitors on the occlusion clip (17/18 → 15).
  The direction of the error is unknown without labels.
- Live presence includes the brief hold, while stored occupancy does not.
- A stall at high cadence is now detected after 2 s (the configured floor), not 5 s.
