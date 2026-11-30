# Batch C Review (Claude)

Batch diff: tree `C-interrupted` `92e94e9d` → `post-C-r0` `49047c04`. 20 files, +1,100 / −123.
Codex stopped at G5 on one metric (see the G5 section).

## Round 1

### What is sound

- **`cadence_tracker.py`** follows the pinned 8.4.60 `BYTETracker.update` stage by stage:
  - expiry moved before pool creation;
  - the high band goes through the tracker's own `get_dists`, Kalman filter and GMC, so BoT-SORT
    keeps its costs through the MRO `CadenceBotSort → CadenceByteTracker → BOTSORT`;
  - the weak band uses plain IoU at 0.5;
  - confirmation keeps the stock 0.7 threshold;
  - new tracks are initiated at `new_track_thresh` and always need a second sighting.
- The sparse rescue's **two-way margin** can't assign one box to two tracks. If two rows both
  picked the same column, each margin test would require the other to be ≥ 0.16 worse, which
  can't hold for both.
- Original detector indexes are kept in both bands, so `person_track_results` maps the
  right boxes.
- Trackers are created through `create_cadence_tracker` inside the caller's id context, and the
  class counter is restored after construction. The per-camera high-water mark survives
  replacement.
- `tracking_confidence` now filters what TANAW's resolvers receive. The detector keeps its 0.08
  floor, and the per-stage semantics are documented in `track_people`.
- **Tests:** all 12 C-scoped strict-xfails now pass (CL-ACC-001, CXV-001, CL-ACC-007, every F-01
  scenario). New tests cover the factory, fallback, interleaved cameras, gaps and negative
  controls. pytest 659 passed, 13 xfailed (Codex's run; re-run pending below).
- The START fixed-cache replays (18) are unchanged, which is expected: they replay cached
  post-association ids.

### Findings (round 1)

**C-R1-1 · Unexplained doorway count changes at 1 fps (blocking).** Treat as a defect until
explained. The cadence matrix shows mixed changes:

| Clip, tracker, rate, phase | Change |
| --- | --- |
| Dense doorway, BoT-SORT, 1 fps, phase 0.5 | 7/8/0 → **3/7/0** |
| Dense doorway, ByteTrack, 1 fps, phase 0.5 | 7/8/0 → **5/6/1** |
| Controlled occlusion, BoT-SORT, 1 fps irregular, phase 0.5 | 3/4/1 → **1/2/0** |
| Dense doorway, ByteTrack, 1 fps irregular, phase 0 | 3/4/0 → **6/7/0** |

Aggregate 1 fps entries went from 36 to 30, *away* from the 5 fps proxy. For at least these
four runs, trace each crossing that appeared or disappeared: track ids, the stage that changed
the association, and the counter state. Classify each as one of:

- (i) a phantom removed, e.g. a false merge no longer drawing a segment across the line;
- (ii) a real crossing lost, and by what (the 4.15 s expiry, second-sighting delay,
  `tracking_confidence` filtering before the resolvers, a rescue margin rejection);
- (iii) a crossing gained.

Fix (ii) where the cause is in C.

**C-R1-2 · The stage (a) lost-track budget costs recall (blocking until justified).** On its own,
(a) cut the 1 fps tracked share from 84.1% to 78.4% and 0.5 fps from 72.8% to 64.8%, because
`LOST_TRACK_SECONDS = 4.15` replaced 45–60 frames (about 45–60 s at 1 fps). (c) and (d) then
recovered it.

Sweep `LOST_TRACK_SECONDS` over {4.15, 6, 9, 15} with the final (c)+(d) on the same matrix.
Report tracked share, proxy merges and doorway counts for each, plus the occlusion-5 s and
occlusion-30 s scenarios. Choose by tracked share and doorway counts toward the 5 fps proxy, with
merges not above A1. Justify the choice in the code comment.

**C-R1-3 · The motion gates exclude ordinary walkers (should-fix).**

- `_MAX_SPEED_HEIGHTS_PER_SECOND = 0.9` is about 1.5 m/s for a 1.7 m person, so a brisk walker
  (1.6–1.8 m/s) fails the gate.
- `_MAX_DISPLACEMENT_HEIGHTS = 0.85` means at 0.5 fps (dt 2 s) any walker over 0.43 heights/s
  can never be rescued. That's consistent with the flat 0.5 fps doorway counts.

Evaluate a wider gate (for example speed 1.2 and travel scaled by `dt` up to about 1.6 heights)
against the negative controls (opposite movers, clutter, competing candidates) and the matrix
(merges must not rise above A1). Keep the current values if the wider gate adds merges, and
document why.

**C-R1-4 · 0.5 fps controlled occlusion: proxy merges 16 → 22 (should-fix).** Explain the
merges that were added (which stage, which ids). If they come from (d) motion confirmation of
clutter, tighten it.

**C-R1-5 · A frame with a non-increasing capture time returns no tracks (minor).**
`CadenceByteTracker.update` returns an empty array when `cadence.observe()` rejects the
timestamp. Live frames are strictly increasing, but a defensive path shouldn't silently blank a
frame. Either assert or log once and process the frame without updating the cadence, with a
test.

**C-R1-6 · Licence note (minor).** `cadence_tracker.py` adapts AGPL-3.0 Ultralytics code.
Ultralytics is already a runtime dependency under AGPL-3.0, so this adds no new obligation.
Record the adaptation and its licence in `07-change-log.md` and the module header (already
present). Nothing to change in code.

### G5

The prompt's G5 is analysed fps, CPU or memory more than 10% worse. Codex's single post-change
row (1 camera, doorway) is within all three: fps −1.0%, CPU +1.6%, RSS −0.7%. The trigger was the
**max** analysed interval (362 → 510 ms), a single-sample tail inside a 60 s window. That isn't
a G5 metric, and the p95 is unchanged (255 → 257 ms). The remaining post-change workloads were
run by Claude (see below) to settle G5.

### G5 settled (Claude's benchmarks, post-C-r0)

| Workload | Cameras | pre-C (Codex) | post-C runs (Claude) | Detector inference p50 in the post-C runs |
| --- | --- | --- | --- | --- |
| doorway | 1 | 5.15 | 3.76 · **5.15** · 4.21 | — · 148 ms · 170 ms |
| doorway | 4 | 0.91 | 0.83–0.85 · **0.91** · 0.85–0.87 | — · 240–244 ms · 250–313 ms |
| open-space | 1 / 4 | 5.05 / 0.89–0.91 | 5.10 / 0.91–0.93 | |
| queue-pressure | 1 / 4 | 5.19 / 0.93–0.95 | 5.19 / 0.91–0.93 | |

- CPU is 259–363%, against 263–360% before.
- RSS is unchanged within ±3% (doorway 690 / 1,192–1,216 MB).
- One matched post-C doorway run **equals pre-C exactly** (5.15 and 0.91).
- The slower runs coincide with slower *detector inference*, which Batch C doesn't touch. The
  difference is host thermal or system variance, not tracker cost.
- Open Space and queue-pressure use the same tracker and are unchanged.

**G5 is not triggered.** The doorway max-interval tail (362 → 510–621 ms) is recorded as an
observation, not a gate.

## Round 1 response (Codex)

### C-R1-1 · Doorway crossing trace (E1, E2)

All sixteen regular and irregular 1 fps runs were traced against A1 using the same frame
indexes and detector rows. The tables below account for 78 events shared on the same
row and direction, 8 retimed on the same high-rate paths, 58 A1-only events and 60
round-0-only events. Among the 58 A1-only events, numeric evidence supports 44 phantom
or near-wire jitter removals, 11 lost crossings and 3 probable phantoms with incomplete
high-rate evidence. Of the 60 gained events, 33 have the same two high-rate IDs at
both endpoints, 25 join different high-rate IDs, and 2 have incomplete high-rate
evidence. These are E2 classifications using numeric proxies. The clips have no
human-verified crossing labels.

Sparse frames now use the measured detection centroid for the counting point (E1).
The Kalman box and its centroid still supply association, the identity resolvers and
display geometry. Detector rows are matched by the original indexes in both live
tracking and replay. Both reporting modes apply their existing confidence and
geometry rules to the new point.
The fix covers the controlled-occlusion BoT-SORT losses at 12.95 and 34.24 s, where the
same high-rate path crossed but the estimated x stayed on the prior side. It also
recovers the dense doorway BoT-SORT 27.51 s entry and lets the irregular ByteTrack
entry count at 45.59 s, before the 46.90 s height gate rejection. Together with the
wider motion gate, round 1 emits 8 of the 11 proxy-supported losses on their original
rows or on the same high-rate path nearby.

Three of the 11 remain unresolved. Irregular dense ByteTrack at 20.08 s still hits
the existing 3.6 s exit cooldown after a 16.77 s exit from a suspect association.
At 32.44 s, round 1 sources 49 and 68 still take different high-rate paths over the
critical interval, so neither counter sees the intended transition. A stock-cost
trial adding 0.15 times raw normalized travel reached 105 proxy merges at 1 fps and
39 at 0.5 fps, exceeding A1's 101 and 37. The regular dense ByteTrack 40.07 s
exit reaches the raw anchor on the left in round 1, but counter ID 8 has already
counted an exit and suppresses it. These residuals implicate sparse source
competition and the existing direction guard. The longer expiry and alternate
stock-cost trials exceeded the proxy merge ceiling.

The 0.15 output-confidence ablation used 0.08 at both resolver inputs while leaving
association untouched. All 16 runs preserved doorway counts and crossing
time/direction. Six runs changed persistent resolver IDs. The first-frame
two-sighting rule explains the missing startup events on the near-wire jitter path.
The traced 54.53 s lost rescue in dense BoT-SORT phase 0.5 fell short of the 0.16
margin (costs 0.270 and 0.424). Both high-rate trackers separated its endpoints, so
that A1 event did not warrant relaxing the margin.

### C-R1-2 · Lost-track time sweep (E2)

| Budget (s) | fps | Mean tracked share | Proxy merges | Doorway | Zone |
| --- | --- | --- | --- | --- | --- |
| 4.15 | 5 | 94.2% | 159 | 80/85/35 | 318/57/91 |
| 4.15 | 3 | 90.1% | 132 | 56/69/15 | 283/50/85 |
| 4.15 | 1 | 87.3% | 95 | 42/57/6 | 329/58/74 |
| 4.15 | 0.5 | 74.5% | 34 | 21/27/4 | 69/0/49 |
| 4.15 | 1 irregular | 87.4% | 89 | 43/51/4 | 259/54/75 |
| 6 | 5 | 94.3% | 163 | 79/86/34 | 319/56/91 |
| 6 | 3 | 90.3% | 144 | 55/68/15 | 289/52/85 |
| 6 | 1 | 87.6% | 102 | 40/58/6 | 326/59/73 |
| 6 | 0.5 | 75.6% | 34 | 24/30/5 | 69/0/49 |
| 6 | 1 irregular | 87.5% | 90 | 38/49/4 | 257/54/75 |
| 9 | 5 | 94.4% | 168 | 79/86/34 | 321/57/91 |
| 9 | 3 | 90.6% | 150 | 56/68/14 | 290/52/86 |
| 9 | 1 | 88.5% | 112 | 47/56/7 | 325/57/75 |
| 9 | 0.5 | 76.6% | 42 | 23/32/3 | 68/0/48 |
| 9 | 1 irregular | 88.0% | 98 | 39/49/4 | 258/54/75 |
| 15 | 5 | 94.4% | 174 | 80/85/34 | 323/55/91 |
| 15 | 3 | 90.7% | 156 | 56/69/15 | 292/52/87 |
| 15 | 1 | 88.7% | 120 | 45/56/6 | 330/58/75 |
| 15 | 0.5 | 76.3% | 47 | 23/31/3 | 68/0/47 |
| 15 | 1 irregular | 88.4% | 104 | 39/53/4 | 263/54/75 |

The sweep used the final confidence handling, sparse counting points and both motion
stages. Each row aggregates eight runs. Doorway figures are entries/exits/occupancy.
Zone figures are visits/final presence/peak presence. A1's merge ceilings ordered by
rate as above are 163, 151, 101, 37 and 100.

Kept **4.15 s**. At 6 s the regular 1 fps share rose from 87.3% to 87.6%, but the
merge proxy rose from 95 to 102, one above A1. The 9 and 15 s budgets also exceeded
A1 at 5, 1 and 0.5 fps. With 4.15 s, regular and irregular 1 fps doorway
movements were closer to the 5 fps proxy of 80/85 entries/exits than at 6 s.
The 4.15 s budget still covers a single missing observation at 0.5 fps, including
capture-time quantization.

The synthetic occlusion route used actual tracker association, the Open Space
manager and synthetic fast ReID in both synchronous and bounded queue modes.
The outcomes were identical across those modes and across both trackers. The
original track was ID 1. The outcome records the first two return observations
followed by final live presence and unique visitors (E1).

| Budget (s) | 5 s gap source IDs | 30 s gap source IDs | Final presence / unique, both gaps |
| --- | --- | --- | --- |
| 4.15 | no confirmed ID, then 2 | no confirmed ID, then 2 | 1 / 1 |
| 6 | 1, 1 | no confirmed ID, then 2 | 1 / 1 |
| 9 | 1, 1 | no confirmed ID, then 2 | 1 / 1 |
| 15 | 1, 1 | no confirmed ID, then 2 | 1 / 1 |

### C-R1-3 · Motion gate (E1, E2)

| fps | Mean tracked share | Proxy merges | Doorway | Zone |
| --- | --- | --- | --- | --- |
| 5 | 94.2% → 94.2% | 159 → 159 | 80/85/35 → 80/85/35 | 318/57/91 → 318/57/91 |
| 3 | 90.1% → 90.1% | 132 → 132 | 56/69/15 → 56/69/15 | 283/50/85 → 283/50/85 |
| 1 | 86.8% → 87.3% | 92 → 95 | 38/55/6 → 42/57/6 | 327/58/74 → 329/58/74 |
| 0.5 | 74.9% → 74.5% | 34 → 34 | 19/24/3 → 21/27/4 | 66/0/47 → 69/0/49 |
| 1 irregular | 86.4% → 87.4% | 78 → 89 | 39/52/4 → 43/51/4 | 253/54/75 → 259/54/75 |

Narrow → wider above, with the round-1 confirmation guard active and expiry at 4.15 s.
Adopted 1.2 shorter-box heights/s with a travel limit of 0.8 heights/s times time
since the last sighting, clamped to 0.85–1.6 heights. Selecting a match requires a
height ratio of at least 0.75 and a 0.16 two-way margin. The wider gate without the
round-1 confirmation guard produced 40 merges at 0.5 fps, exceeding A1's 37.
With the guard, wider and narrow both produce 34. The wider gate moves the 1 fps
and 0.5 fps doorway figures closer to the 5 fps proxy. Tracked share at 0.5 fps
fell by 0.4 percentage points compared with the guarded narrow gate. Both trackers
passed the eight opposite-mover, clutter, active-versus-tentative and active-versus-lost
controls. The full suite includes both new long-interval competing-candidate controls.

### C-R1-4 · Controlled occlusion at 0.5 fps (E1, E2)

The proxy counts each additional legacy ID that the replay assigns to one
source ID. In phase order 0, 0.5 per tracker, A1 had 4/4 and 4/4 merges,
round 0 had 5/5 and 6/6, and round 1 had 4/4 and 5/5 (16 → 22 → 18).
The association log identifies the following changes in round 0.

| Tracker and phase | Round-0 source and legacy IDs | Origin of added disagreement |
| --- | --- | --- |
| ByteTrack 0 | s6 → 4/8/36; s14 → 27/8 | Weak rows preserved s6 through 8.03 s until its 10.04 s stock assignment to legacy 36. Motion confirmed s14 on legacy 27 at 10.04 s and lost-stock reacquired it on legacy 8 at 14.06 s. |
| BoT-SORT 0 | s6 → 4/8/36/73; s14 → 27/8 | Same s6 and s14 changes. Weak continuation kept s6 available until active motion joined it to legacy 73 at 18.08 s. |
| ByteTrack 0.5 | s13 → 27/8; s23 → 65/77 | Active motion at 13.05 s linked s13 to 8 after stock confirmation on 27. Lost motion at 23.10 s joined s23 with 77 after stock confirmations on 65. |
| BoT-SORT 0.5 | s5 → 4/73; s13 → 27/8; s15 → 33/4/41; s22 → 65/77 | Active motion allowed s5 to bridge to the stock link at 21.09 s. s13 joined 8 via active motion at 13.05 s. s15 joined 4 via active motion at 15.06 s, then 41 via stock at 19.08 s. s22 joined 77 via lost motion at 23.10 s. |

The 10.04 s tentative match was ambiguous. The selected s14–row 0 candidate had
height ratio 0.854 and cost 0.403. The reachable s13 rival cost 0.389, but its
height ratio 0.729 excluded it from the margin calculation. Both high-rate
trackers assigned s14's starting and confirming detections to different paths.
For tentative motion after more than 1.5 s, round 1 considers reachable
height-rejected rivals when checking the margin. Candidate acceptance still
requires the normal height ratio. This removes the s14 confirmation in both
phase-0 runs. The synthetic rival test exercises that distinction. Residual
phase-0.5 proxy disagreements also involve established and lost assignments.

### C-R1-5 and C-R1-6 · Timestamp handling and licence (E1)

Fixed duplicate and out-of-order timestamps. The tracker warns once and processes
the frame through the regular association stages using the last accepted time for
observations. Its cadence and time-expiry decisions wait for the next valid
timestamp. The regression test checks both rejected timestamps, returned tracks,
the warning and resumed cadence. The change log records the adaptation of the
pinned Ultralytics 8.4.60 association stages under AGPL-3.0.

### Round-1 live doorway benchmark (E2)

The final tracker was run once at one and four cameras with 20 s warmup and a
60 s target. Both measurements were valid. Compared with pre-C, aggregate
throughput was 5.15 → 5.31 fps (+3.1%) at one camera and 3.65 → 3.62 fps (−0.8%)
at four cameras. CPU changed by +2.1% and +0.2%, and median RSS by −0.5% and
−0.3%, respectively. Four-camera completion intervals reached 1.96 s at p95
and 2.22 s at max. G5 is clear. The per-camera figures are in the
[baseline report](01-environment-and-baseline.md#live-benchmark-e2).

### Doorway event ledger at 1 fps (E2)

Each row follows the prior observation of the same counter ID into the event.
A1-only events have a minus sign, round-0-only events have a plus sign, and
retimed events have a double arrow. `s` is source track ID, `r` is the
zero-based detector row, and `c` is the tripwire counter ID. The numeric
coordinates in the observations column are measured box centres in pixels.
`h` lists the ByteTrack/BoT-SORT IDs from independent stock replays at
the raw 9.96 fps cache cadence. Missing IDs are marked `–`. `AS` and
`LS` are stock active and lost matches, `AM` and `LM` are their motion
rescues, `CS` and `CM` are stock and motion confirmation, and `first`
is stock first-frame activation. A `new` source remains tentative.
Counter state gives the estimated x used in A1 and round 0 and the latched
side relative to x=480 (`L`, `R`, or unset `0`). The alternate run's
column shows what happened to the same detector rows, including counter
initialization and direction guards.

`P` classifies a likely phantom or near-wire jitter removal. `L` marks a
lost crossing supported by the high-rate proxy. `G` is an event gained by
the replay, with its available support indicated. A question mark indicates
incomplete corroboration. An event on the same row in round 1 can have a
different predecessor than the one in A1.

#### Dense doorway, BoT-SORT, regular, phase 0.5

7/8/0 → 3/7/0 → 8/10/0. A1 and r0 share 7 events on the same detector row and direction.

| Event | Detector observations in the emitting run | Counter x and side | Same detector rows in the other run | Classification (E2) |
| --- | --- | --- | --- | --- |
| −exit c5 | 14.56 s11/r4 AS (517.3,146.9) h83/71 → 15.56 s5/r9 LS (479.9,127.0) h83/71 | 521.9 R→478.9 R | AS s5 c4 525.5 R→522.0 R movement_below_threshold → AM s20 c11 569.8 R→502.2 R | P · same proxy path approached the wire, but raw x ended inside the deadband. A1 resolver stitched sources 11 and 5. C gave row 9 to active motion source 20, whose estimate stayed right. · r1 emits on that row at 15.56 s c11 |
| −entry c9 | 15.56 s9/r5 AS (438.4,66.8) h9/9 → 16.57 s11/r6 LS (554.6,159.1) h118/75 | 440.4 L→548.6 R | AS s9 c8 443.7 L→440.5 L movement_below_threshold → AM s20 c11 502.2 R→529.6 R | P · both high-rate IDs changed · r1 emits on that row at 16.57 s c11 |
| −entry c17 | 24.50 s33/r9 AS (431.2,410.3) h3/24 → 25.51 s33/r0 AS (562.0,321.9) h209/170 | 444.2 L→517.1 R | AS s27 c6 480.6 R→443.6 L counted_exit → AS s34 c14 590.5 R→574.8 R | P · both high-rate IDs changed |
| −exit c20 | 24.50 s68/r8 CS (482.1,148.0) h179/158 → 26.51 s68/r1 LS (474.3,234.9) h244/206 | 483.1 0→475.0 0 | AS s5 c16 501.9 R→487.3 R → LS s20 c11 517.0 R→480.8 R movement_below_threshold | P · both high-rate IDs changed · r1 emits on that row at 26.51 s c2 |
| −entry c20 | 26.51 s68/r1 LS (474.3,234.9) h244/206 → 27.51 s68/r5 AS (492.8,217.3) h244/206 | 475.0 0→485.4 0 | LS s20 c11 517.0 R→480.8 R movement_below_threshold → AS s20 c11 480.8 R→486.1 R movement_below_threshold | L · shared proxy path. C kept source 20 after lost-stock recovery at 26.51 s. Its estimated x stayed 480.78 → 486.06 while raw x was 474 → 493. · r1 emits on that row at 27.51 s c2 |
| +exit c11 | 27.51 s20/r5 AS (492.8,217.3) h244/206 → 28.52 s20/r5 AS (467.5,280.3) h244/206 | 486.1 R→471.9 L | AS s68 c20 475.0 0→485.4 0 counted_entry → AS s68 c20 485.4 0→473.5 L exit_cooldown_active | G · same high-rate pair |
| −entry c21 | 29.52 s78/r8 LS (445.2,394.2) h261/218 → 30.53 s91/r1 CS (578.3,406.4) h289/244 | 445.8 L→584.9 R | new s62, no counter → AS s34 c14 595.9 R→583.5 R | P · both high-rate IDs changed · r1 emits on that row at 30.53 s c15 |
| +entry c11 | 31.53 s20/r0 AS (440.2,203.8) h135/112 → 35.55 s20/r5 LM (614.3,249.6) h324/195 | 444.3 L→588.4 R | LS s68 c20 442.4 L→437.8 L exit_cooldown_active → AS s101 c18 620.5 R→615.8 R movement_below_threshold | G · both high-rate IDs differ |
| −entry c24 | 50.51 s11/r7 AS (435.2,372.6) h377/327 → 54.53 s11/r0 LS (503.5,362.9) h438/384 | 428.7 L→493.8 R | AS s71 c17 406.1 L→423.0 L counted_exit → new s83, no counter | P · both high-rate IDs changed · r1 emits on that row at 54.53 s c20 |
| ↔exit c17→c17 | 39.56 s11/r1 AS (485.4,411.1) h324/195 → 41.57 s11/r0 LS (442.9,421.7) h324/195 | 497.4 R→456.7 L | 39.56 s57/r1 AS (485.4,411.1) h324/195 → 40.57 s57/r1 AM (387.2,422.6) h324/195 | Retimed on same high-rate pair. r0 counter x 494.4 R→415.8 L |

#### Dense doorway, ByteTrack, regular, phase 0.5

7/8/0 → 5/6/1 → 4/7/0. A1 and r0 share 4 events on the same detector row and direction.

| Event | Detector observations in the emitting run | Counter x and side | Same detector rows in the other run | Classification (E2) |
| --- | --- | --- | --- | --- |
| −exit c5 | 14.56 s11/r4 AS (517.3,146.9) h83/71 → 15.56 s5/r9 LS (479.9,127.0) h83/71 | 522.4 R→478.9 R | AS s12 c4 526.3 R→522.5 R movement_below_threshold → AM s21 c11 571.6 R→501.9 R | P · same proxy path approached the wire, but raw x ended inside the deadband. A1 stitched sources 11 and 5. C gave row 9 to active motion source 21, whose estimate stayed right. · r1 emits on that row at 15.56 s c11 |
| −entry c9 | 15.56 s9/r5 AS (438.4,66.8) h9/9 → 16.57 s11/r6 LS (554.6,159.1) h118/75 | 440.6 L→548.8 R | AS s9 c8 443.8 L→440.7 L movement_below_threshold → AM s21 c11 501.9 R→537.8 R | P · both high-rate IDs changed · r1 emits on that row at 16.57 s c11 |
| −exit c9 | 17.57 s11/r9 AS (550.9,127.1) h118/75 → 19.58 s9/r2 LS (446.7,78.4) h9/9 | 551.9 R→446.2 L | new s35, no counter → AS s9 c8 468.0 L→455.4 L movement_below_threshold | P · both high-rate IDs changed |
| −entry c5 | 18.58 s5/r3 AS (464.9,81.5) h9/9 → 20.59 s11/r5 LS (585.4,180.9) h138/121 | 468.2 L→583.6 R | AS s9 c8 470.5 L→468.0 L movement_below_threshold → AS s35 c15 585.7 R→583.4 R | P · both high-rate IDs changed |
| −entry c17 | 24.50 s7/r9 AS (431.2,410.3) h3/24 → 25.51 s7/r0 AS (562.0,321.9) h209/170 | 444.2 L→523.8 R | AM s21 c11 487.7 R→449.8 L counted_exit → AS s45 c18 518.6 R→545.5 R movement_below_threshold | P · both high-rate IDs changed |
| +exit c6 | 27.51 s28/r5 LM (492.8,217.3) h244/206 → 28.52 s28/r8 AS (464.5,188.6) h135/112 | 488.4 R→471.0 L | AS s45 c18 484.3 R→488.8 R movement_below_threshold → new s85, no counter | G · both high-rate IDs differ |
| −entry c21 | 27.51 s76/r1 CS (442.9,401.2) h253/3 → 28.52 s76/r1 AS (533.0,373.4) h261/218 | 454.9 L→515.6 R | LS s21 c11 449.8 L→441.2 L movement_below_threshold → AS s45 c18 615.1 R→560.0 R movement_below_threshold | P · both high-rate IDs changed |
| −exit c18 | 27.51 s45/r5 AS (492.8,217.3) h244/206 → 28.52 s45/r5 AS (467.5,280.3) h244/206 | 488.8 R→472.1 L | LM s28 c6 480.0 R→488.4 R movement_below_threshold → AM s21 c11 441.2 L→458.1 L movement_below_threshold | L · source 28 used lost motion at 27.51 s, then took row 8 in its next stock pass. Active motion gave the original row 5 to source 21, which already held the left side. · r1 emits on that proxy path at 30.53 s c11 |
| +entry c11 | 28.52 s21/r5 AM (467.5,280.3) h244/206 → 29.52 s21/r6 AS (520.7,293.8) h244/206 | 458.1 L→498.8 R | AS s45 c18 488.8 R→472.1 L counted_exit → LS s35 c1 564.4 R→525.7 R movement_below_threshold | G · same high-rate pair |
| +exit c18 | 30.53 s45/r1 AS (578.3,406.4) h289/244 → 32.54 s45/r1 AS (438.0,377.1) h244/206 | 585.3 R→455.5 L | AS s76 c21 593.0 R→594.7 R counted_entry → CS s91 c18 436.4 L→443.2 L counted_exit | G · both high-rate IDs differ |
| +entry c6 | 31.53 s28/r0 AS (440.2,203.8) h135/112 → 35.55 s28/r5 LM (614.3,249.6) h324/195 | 443.6 L→590.9 R | LS s45 c18 472.9 L→436.4 L counted_exit → LS s1 c23 619.0 R→614.4 R | G · both high-rate IDs differ |
| −exit c21 | 47.60 s91/r0 AS (473.2,363.4) h353/307 → 48.50 s91/r2 AS (402.5,370.0) h–/– | 493.1 R→439.2 L | AS s68 c23 504.2 R→498.5 R counted_entry → new s76, no counter | P? · observed segment did not cross in the emitted direction |
| +entry c25 | 50.51 s76/r7 AS (435.2,372.6) h377/327 → 51.51 s81/r0 CS (560.4,331.3) h377/327 | 430.8 L→559.4 R | AS s91 c21 421.5 L→429.9 L counted_exit → AS s1 c24 554.9 R→557.3 R movement_below_threshold | G · same high-rate pair |
| −entry c21 | 50.51 s91/r7 AS (435.2,372.6) h377/327 → 54.53 s91/r0 LS (503.5,362.9) h438/384 | 429.9 L→493.4 R | AS s76 c25 410.1 L→430.8 L → new s87, no counter | P · both high-rate IDs changed |
| ↔exit c21→c19 | 39.56 s91/r1 AS (485.4,411.1) h324/195 → 41.57 s91/r0 LS (442.9,421.7) h324/195 | 494.9 R→454.3 L | 39.56 s56/r1 AS (485.4,411.1) h324/195 → 40.57 s56/r1 AM (387.2,422.6) h324/195 | Retimed on same high-rate pair. r0 counter x 495.0 R→413.7 L |
| ↔exit c21→c29 | 57.54 s127/r0 AS (508.1,196.5) h477/417 → 58.54 s127/r1 AS (466.8,228.4) h477/417 | 516.7 R→475.1 R | 58.54 s81/r1 AS (466.8,228.4) h477/417 → 59.55 s81/r0 AS (442.6,286.7) h477/417 | Retimed on same high-rate pair. r0 counter x 480.8 R→451.5 L |

#### Controlled occlusion, BoT-SORT, irregular, phase 0.5

3/4/1 → 1/2/0 → 4/4/1. A1 and r0 share 2 events on the same detector row and direction.

| Event | Detector observations in the emitting run | Counter x and side | Same detector rows in the other run | Classification (E2) |
| --- | --- | --- | --- | --- |
| −exit c8 | 8.03 s16/r2 AS (527.4,266.4) h11/4 → 10.54 s25/r6 CS (390.0,137.7) h59/53 | 538.0 R→391.0 L | AS s12 c9 585.8 R→538.0 R → CS s23 c11 seed→391.0 L | P · both high-rate IDs changed |
| −exit c7 | 12.15 s22/r0 AS (501.4,424.4) h37/35 → 12.95 s22/r2 AS (442.6,429.1) h37/35 | 527.5 R→461.9 L | AM s12 c9 600.8 R→547.0 R → AS s12 c9 547.0 R→481.9 R | L · IDs held under active motion then stock. Estimated C x 546.97 → 481.86 stayed right while raw x 501 → 443 passed the line. · r1 emits on that row at 12.95 s c9 |
| −entry c8 | 18.28 s25/r0 AS (481.2,353.3) h90/79 → 19.28 s25/r0 AS (521.2,260.5) h62/47 | 471.0 L→504.3 R | AS s23 c11 445.1 L→470.3 L movement_below_threshold → AS s6 c5 559.7 R→528.5 R movement_below_threshold | P · both high-rate IDs changed |
| −entry c15 | 32.94 s18/r0 AS (432.4,350.4) h138/124 → 34.24 s17/r0 LS (506.7,313.8) h138/124 | 442.8 L→506.7 R | AS s6 c5 468.1 L→439.2 L counted_exit → AS s6 c5 439.2 L→477.2 L counted_exit | L · IDs held through active stock. Estimated C x 439.23 → 477.24 stayed left while raw x 432 → 507 crossed. · r1 emits on that row at 34.24 s c5 |
| ↔entry c13→c15 | 28.52 s27/r1 AS (464.0,94.9) h62/47 → 30.93 s48/r3 CS (512.6,95.8) h62/47 | 472.9 L→510.9 R | 28.52 s33/r1 AS (464.0,94.9) h62/47 → 29.62 s33/r2 AM (504.5,102.5) h62/47 | Retimed on same high-rate pair. r0 counter x 466.7 L→494.7 R |

#### Dense doorway, ByteTrack, irregular, phase 0.0

3/4/0 → 6/7/0 → 6/9/0. A1 and r0 share 2 events on the same detector row and direction.

| Event | Detector observations in the emitting run | Counter x and side | Same detector rows in the other run | Classification (E2) |
| --- | --- | --- | --- | --- |
| −exit c4 | 0.00 s4/r3 first (487.6,141.8) h4/4 → 1.00 s4/r6 AS (475.8,135.7) h4/4 | 487.6 R→477.4 R | new s4, no counter → CS s4 c4 seed→478.2 0 | P · startup confirmation removed the one-frame seed on a near-line path (raw x 467–488 in first 3 s) |
| +entry c4 | 9.34 s4/r6 AS (484.6,139.6) h44/39 → 10.04 s4/r5 AS (491.9,140.8) h44/39 | 482.3 0→488.9 R | AS s4 c4 477.5 R→482.2 R movement_below_threshold → AS s4 c4 482.2 R→488.9 R movement_below_threshold | G · same high-rate pair |
| +exit c8 | 15.77 s31/r1 AS (542.4,252.8) h30/75 → 16.77 s31/r1 AS (452.2,307.2) h110/100 | 547.1 R→467.4 L | AS s23 c15 583.0 R→554.9 R → CS s52 c4 510.1 R→455.6 L exit_already_counted_for_track | G · both high-rate IDs differ |
| −exit c4 | 18.78 s4/r0 LS (522.8,238.3) h140/122 → 20.08 s52/r8 LS (475.1,240.1) h140/122 | 522.4 R→473.6 L | LM s31 c8 467.4 L→496.4 R counted_entry → AS s31 c8 496.4 R→475.0 R exit_cooldown_active | L · same proxy continuation under source 31. Its 16.77 s exit set cooldown through 20.37 s, so the exit at 20.08 s was vetoed. |
| +exit c8 | 22.19 s31/r0 AS (487.3,372.7) h3/24 → 23.00 s31/r0 AS (484.0,377.3) h3/24 | 482.9 R→479.6 R | AS s23 c15 526.7 R→497.9 R → AS s23 c15 497.9 R→485.0 R | G · same high-rate pair |
| +entry c8 | 23.80 s31/r0 AS (483.8,396.5) h3/24 → 25.10 s31/r0 AS (589.1,383.5) h209/170 | 478.9 R→554.8 R | AS s23 c15 485.0 R→480.5 R → AS s23 c15 480.5 R→552.7 R | G · both high-rate IDs differ |
| +entry c20 | 23.80 s53/r7 CS (484.8,157.2) h179/158 → 25.10 s53/r2 AS (488.5,161.2) h179/158 | 484.5 0→487.4 R | LS s52 c12 603.2 R→485.2 R movement_below_threshold → AS s52 c12 485.2 R→488.5 R movement_below_threshold | G · same high-rate pair |
| +exit c4 | 27.31 s56/r4 AM (465.0,380.2) h253/3 → 28.02 s56/r2 AS (440.3,402.7) h253/3 | 492.0 R→446.6 L | new s90, no counter → CS s90 c20 seed→445.2 L | G · same high-rate pair |
| +exit c21 | 27.31 s62/r3 CM (540.3,117.8) h135/112 → 29.12 s69/r2 CM (423.5,185.1) h135/112 | 557.9 R→432.2 L | new s89, no counter → new s100, no counter | G · same high-rate pair |
| −entry c20 | 28.02 s90/r2 CS (440.3,402.7) h253/3 → 29.12 s90/r6 AS (501.3,396.3) h261/218 | 445.2 L→487.0 R | AS s56 c4 492.0 R→446.6 L counted_exit → AM s56 c4 446.6 L→466.7 L counted_exit | P · both high-rate IDs changed · r1 emits on that row at 29.12 s c8 |
| +entry c4 | 29.12 s56/r6 AM (501.3,396.3) h261/218 → 30.43 s56/r0 AM (577.4,405.0) h289/244 | 466.7 L→524.3 R | AS s90 c20 445.2 L→487.0 R counted_entry → LS s46 c4 527.3 R→578.3 R movement_below_threshold | G · both high-rate IDs differ |
| −exit c20 | 31.73 s90/r0 AS (523.7,360.3) h244/206 → 32.44 s90/r1 AS (443.0,375.4) h244/206 | 513.4 R→471.9 L | AS s67 c20 484.6 R→506.1 R counted_entry → AM s69 c21 445.1 L→444.0 L counted_exit | L · same high-rate path as source 67 at 31.73 s. The active stock pass assigned 67 to row 4 from another path, then active motion assigned row 1 to 69. Neither counter moved across the wire. |
| +exit c8 | 39.26 s31/r1 AS (491.4,403.2) h324/195 → 39.97 s31/r1 AS (452.3,417.8) h324/195 | 512.5 R→467.8 L | AS s4 c4 538.9 R→506.1 R movement_below_threshold → AS s4 c4 506.1 R→468.2 L exit_already_counted_for_track | G · same high-rate pair |
| −entry c4 | 45.59 s4/r0 AS (484.8,420.8) h324/195 → 46.90 s46/r0 LS (564.7,379.1) h324/195 | 461.0 L→565.3 R | AS s31 c8 417.4 L→459.5 L movement_below_threshold → new s88, no counter | L · same proxy path moved 485 → 565. The active motion height ratio was 0.732, below 0.75, and source 31 took row 5. Row 0 started 88. The prior filtered x was 459.50 although the observed x was 485. · r1 emits on that proxy path at 45.59 s c15 |
| +entry c8 | 45.59 s31/r0 AS (484.8,420.8) h324/195 → 47.90 s88/r0 CS (503.7,348.7) h353/307 | 459.5 L→515.9 R | AS s4 c4 420.0 L→461.0 L exit_already_counted_for_track → AS s46 c4 565.3 R→521.7 R counted_entry | G · both high-rate IDs differ |
| +exit c8 | 48.90 s88/r0 AS (486.0,357.2) h358/311 → 50.21 s88/r3 AS (422.3,399.8) h377/327 | 493.9 R→436.9 L | AS s46 c4 521.7 R→496.6 R counted_entry → LS s4 c28 seed→425.8 L | G · both high-rate IDs differ |

<details>
<summary>Other twelve 1 fps traces</summary>

#### Dense doorway, ByteTrack, regular, phase 0.0

6/8/0 → 6/8/0 → 6/10/0. A1 and r0 share 6 events on the same detector row and direction.

| Event | Detector observations in the emitting run | Counter x and side | Same detector rows in the other run | Classification (E2) |
| --- | --- | --- | --- | --- |
| −exit c4 | 0.00 s4/r3 first (487.6,141.8) h4/4 → 1.00 s4/r6 AS (475.8,135.7) h4/4 | 487.6 R→477.4 R | new s4, no counter → CS s4 c4 seed→478.2 0 | P · startup confirmation removed the one-frame seed on a near-line path (raw x 467–488 in first 3 s) |
| +exit c4 | 6.03 s4/r4 AS (475.6,134.0) h4/4 → 7.03 s4/r4 AS (458.7,134.2) h4/4 | 475.5 0→463.7 L | AS s4 c4 475.8 R→475.4 R movement_below_threshold → AS s4 c4 475.4 R→463.6 L exit_already_counted_for_track | G · same high-rate pair |
| −exit c4 | 15.06 s4/r5 LS (503.1,120.5) h83/71 → 17.07 s44/r1 CS (469.4,312.5) h110/100 | 505.8 R→465.7 L | AS s4 c4 514.1 R→507.2 R movement_below_threshold → AM s8 c8 668.1 R→532.0 R movement_below_threshold | P · both high-rate IDs changed · r1 emits on that row at 17.07 s c8 |
| −entry c4 | 17.07 s44/r1 CS (469.4,312.5) h110/100 → 18.08 s51/r6 CS (544.5,178.7) h140/122 | 465.7 L→545.0 R | AM s8 c8 668.1 R→532.0 R movement_below_threshold → AS s4 c16 539.2 R→544.6 R | P · both high-rate IDs changed |
| +exit c8 | 17.07 s8/r1 AM (469.4,312.5) h110/100 → 20.08 s8/r8 LM (475.1,240.1) h140/122 | 532.0 R→477.5 R | CS s44 c4 505.8 R→465.7 L counted_exit → AS s44 c4 498.7 R→480.7 R counted_entry | G · both high-rate IDs differ |
| +entry c8 | 20.08 s8/r8 LM (475.1,240.1) h140/122 → 21.09 s8/r0 AS (502.4,358.4) h3/24 | 477.5 R→490.6 R | AS s44 c4 498.7 R→480.7 R counted_entry → new s67, no counter | G · both high-rate IDs differ |
| −entry c16 | 24.00 s67/r0 AS (473.0,402.1) h3/24 → 25.00 s8/r0 LS (613.2,387.3) h209/170 | 475.0 R→615.2 R | AS s8 c8 481.4 R→472.1 L counted_exit → AS s4 c16 610.6 R→615.2 R | P · both high-rate IDs changed |
| +entry c8 | 28.02 s8/r2 LS (440.3,402.7) h253/3 → 29.02 s8/r7 AM (526.9,255.9) h244/206 | 439.1 L→498.1 R | LS s67 c21 seed→440.6 L → LS s2 c8 639.2 R→527.6 R movement_below_threshold | G · both high-rate IDs differ |
| −exit c22 | 28.02 s51/r9 LS (467.1,268.0) h244/206 → 30.03 s51/r7 LS (453.5,189.9) h135/112 | 474.5 0→454.8 L | new s57, no counter → new s62, no counter | P · both high-rate IDs changed · r1 emits on that row at 30.03 s c3 |
| −entry c21 | 28.02 s67/r2 LS (440.3,402.7) h253/3 → 31.03 s67/r2 LS (495.8,408.1) h289/244 | 440.6 L→485.7 L | LS s8 c8 472.1 L→439.1 L counted_exit → AS s24 c4 575.0 R→525.3 R movement_below_threshold | P · both high-rate IDs changed |
| +exit c4 | 31.03 s24/r2 AS (495.8,408.1) h289/244 → 33.04 s24/r7 LM (358.1,392.0) h244/206 | 525.3 R→394.6 L | LS s67 c21 440.6 L→485.7 L counted_entry → new s112, no counter | G · both high-rate IDs differ |
| +entry c8 | 36.05 s8/r1 AS (431.8,378.5) h135/112 → 37.05 s8/r0 AS (518.9,369.4) h209/170 | 444.8 L→493.1 R | AS s3 c3 464.8 L→439.2 L movement_below_threshold → LS s67 c16 595.7 R→517.4 R movement_below_threshold | G · both high-rate IDs differ |
| +exit c8 | 37.05 s8/r0 AS (518.9,369.4) h209/170 → 38.06 s8/r1 AS (395.5,364.3) h209/170 | 493.1 R→428.7 L | LS s67 c16 595.7 R→517.4 R movement_below_threshold → LS s3 c3 439.2 L→399.1 L movement_below_threshold | G · same high-rate pair |
| −exit c16 | 39.06 s67/r1 AS (491.9,400.2) h324/195 → 40.07 s67/r0 AS (450.4,418.7) h324/195 | 511.3 R→470.9 L | AS s8 c8 428.7 L→467.8 L counted_exit → AS s8 c8 467.8 L→455.2 L counted_exit | L · centroid or stable-side state did not cross |
| −entry c16 | 46.09 s67/r1 AS (491.2,422.8) h324/195 → 47.10 s79/r0 LS (585.5,365.8) h324/195 | 474.6 L→584.9 R | AS s8 c8 443.8 L→475.7 L movement_below_threshold → new s73, no counter | P? · observed segment did not cross in the emitted direction · r1 emits on that proxy path at 46.09 s c8 |
| +entry c8 | 47.10 s8/r5 AM (344.0,385.9) h–/307 → 48.00 s73/r0 CS (507.9,344.1) h353/307 | 387.7 L→523.4 R | new s122, no counter → LS s8 c16 584.9 R→507.9 R counted_entry | G · high-rate evidence inconclusive |

#### Dense doorway, BoT-SORT, regular, phase 0.0

5/7/0 → 5/8/0 → 6/11/0. A1 and r0 share 9 events on the same detector row and direction.

| Event | Detector observations in the emitting run | Counter x and side | Same detector rows in the other run | Classification (E2) |
| --- | --- | --- | --- | --- |
| −exit c4 | 0.00 s4/r3 first (487.6,141.8) h4/4 → 1.00 s4/r6 AS (475.8,135.7) h4/4 | 487.6 R→477.4 R | new s4, no counter → CS s4 c4 seed→478.2 0 | P · startup confirmation removed the one-frame seed on a near-line path (raw x 467–488 in first 3 s) |
| +exit c4 | 6.03 s4/r4 AS (475.6,134.0) h4/4 → 7.03 s4/r4 AS (458.7,134.2) h4/4 | 475.5 0→463.4 L | AS s4 c4 475.9 R→475.4 R movement_below_threshold → AS s4 c4 475.4 R→463.4 L exit_already_counted_for_track | G · same high-rate pair |
| +entry c8 | 28.02 s30/r2 LS (440.3,402.7) h253/3 → 29.02 s30/r7 AM (526.9,255.9) h244/206 | 432.2 L→493.0 R | LS s39 c8 467.7 L→432.2 L counted_exit → AS s43 c16 528.9 R→529.2 R movement_below_threshold | G · both high-rate IDs differ |
| −entry c25 | 32.03 s96/r0 AS (464.0,221.9) h135/112 → 37.05 s96/r0 LS (518.9,369.4) h209/170 | 462.5 L→516.8 R | AS s63 c19 457.8 L→462.5 L → AS s35 c4 598.3 R→544.6 R movement_below_threshold | P · both high-rate IDs changed |
| +exit c14 | 37.05 s57/r3 AS (604.0,301.4) h324/195 → 38.06 s57/r1 AM (395.5,364.3) h209/170 | 597.1 R→462.1 L | AS s65 c6 606.3 R→601.3 R movement_below_threshold → LS s8 c4 438.6 L→398.7 L movement_below_threshold | G · both high-rate IDs differ |
| −entry c25 | 45.09 s96/r0 AS (446.7,419.3) h324/195 → 46.09 s65/r1 LS (491.2,422.8) h324/195 | 444.0 L→492.1 R | AS s35 c4 433.9 L→438.9 L movement_below_threshold → AS s35 c4 438.9 L→468.9 L movement_below_threshold | L · centroid or stable-side state did not cross · r1 emits on that row at 46.09 s c4 |
| +entry c4 | 47.10 s35/r5 AM (344.0,385.9) h–/307 → 48.00 s73/r0 CS (507.9,344.1) h353/307 | 382.2 L→523.4 R | new s114, no counter → LS s65 c25 492.1 R→497.9 R counted_entry | G · high-rate evidence inconclusive |

#### Dense doorway, ByteTrack, irregular, phase 0.5

4/7/0 → 4/9/0 → 7/9/0. A1 and r0 share 7 events on the same detector row and direction.

| Event | Detector observations in the emitting run | Counter x and side | Same detector rows in the other run | Classification (E2) |
| --- | --- | --- | --- | --- |
| −entry c5 | 0.50 s5/r4 first (467.1,139.3) h4/4 → 2.31 s5/r5 LS (481.6,134.3) h4/4 | 467.1 L→480.5 L | new s5, no counter → AS s5 c4 seed→479.2 0 | P · startup confirmation removed the one-frame seed on a near-line path (raw x 467–488 in first 3 s) |
| +exit c4 | 6.43 s5/r4 AS (475.0,133.3) h4/4 → 7.23 s5/r6 AS (462.0,134.1) h4/4 | 475.6 0→466.2 L | AS s5 c5 476.3 L→475.5 L movement_below_threshold → AS s5 c5 475.5 L→466.1 L movement_below_threshold | G · same high-rate pair |
| +entry c4 | 9.74 s5/r4 AS (489.3,137.3) h44/39 → 10.54 s5/r4 AS (490.6,149.5) h44/39 | 485.4 L→489.4 R | AS s5 c5 476.6 L→485.3 L movement_below_threshold → AS s5 c5 485.3 L→489.3 R entry_already_counted_for_track | G · same high-rate pair |
| +exit c13 | 15.56 s23/r9 AM (479.9,127.0) h83/71 → 17.27 s35/r1 CM (485.1,319.8) h110/100 | 492.3 R→476.6 R | new s48, no counter → new s53, no counter | G · both high-rate IDs differ |
| +exit c17 | 24.30 s7/r7 AS (512.8,238.7) h204/180 → 26.51 s7/r1 LS (474.3,234.9) h244/206 | 505.6 R→477.0 R | AS s40 c1 507.1 R→510.6 R movement_below_threshold → LS s40 c1 510.6 R→482.4 R movement_below_threshold | G · both high-rate IDs differ |
| −exit c1 | 26.51 s40/r1 LS (474.3,234.9) h244/206 → 27.82 s40/r9 AS (478.5,248.1) h244/206 | 482.4 R→478.5 R | LS s7 c17 505.6 R→477.0 R counted_exit → AS s7 c17 477.0 R→474.4 R counted_exit | P? · observed segment did not cross in the emitted direction |
| +exit c23 | 30.93 s60/r1 AS (532.1,330.0) h244/206 → 32.23 s60/r0 AS (473.5,370.5) h244/206 | 521.2 R→476.7 R | AS s87 c20 523.3 R→529.0 R movement_below_threshold → AS s87 c20 529.0 R→489.4 R movement_below_threshold | G · same high-rate pair |
| −exit c22 | 57.74 s139/r0 AS (493.9,197.8) h477/417 → 58.44 s139/r1 AS (468.3,225.7) h477/417 | 505.8 R→472.4 L | AS s61 c24 542.2 R→511.4 R movement_below_threshold → AS s61 c24 511.4 R→483.0 R movement_below_threshold | L · centroid or stable-side state did not cross · r1 emits on that row at 58.44 s c4 |
| ↔exit c5→c6 | 23.50 s37/r0 AS (488.5,388.6) h3/24 → 24.30 s37/r0 AS (423.2,408.7) h3/24 | 481.7 R→436.9 L | 22.69 s28/r0 AS (479.6,372.5) h3/24 → 23.50 s28/r0 AS (488.5,388.6) h3/24 | Retimed on same high-rate pair. r0 counter x 481.4 R→479.8 R |

#### Dense doorway, BoT-SORT, irregular, phase 0.0

4/6/0 → 5/7/0 → 7/8/0. A1 and r0 share 6 events on the same detector row and direction.

| Event | Detector observations in the emitting run | Counter x and side | Same detector rows in the other run | Classification (E2) |
| --- | --- | --- | --- | --- |
| −exit c4 | 0.00 s4/r3 first (487.6,141.8) h4/4 → 1.00 s4/r6 AS (475.8,135.7) h4/4 | 487.6 R→477.4 R | new s4, no counter → CS s4 c4 seed→478.2 0 | P · startup confirmation removed the one-frame seed on a near-line path (raw x 467–488 in first 3 s) |
| +entry c4 | 9.34 s4/r6 AS (484.6,139.6) h44/39 → 10.04 s4/r5 AS (491.9,140.8) h44/39 | 482.1 0→488.7 R | AS s4 c4 477.5 R→482.0 R movement_below_threshold → AS s4 c4 482.0 R→488.6 R movement_below_threshold | G · same high-rate pair |
| −entry c14 | 16.77 s34/r1 AS (452.2,307.2) h110/100 → 18.78 s4/r0 LS (522.8,238.3) h140/122 | 465.2 L→522.0 R | AS s30 c8 543.8 R→465.2 L counted_exit → LS s4 c4 509.6 R→522.1 R movement_below_threshold | P · both high-rate IDs changed · r1 emits on that row at 18.78 s c8 |
| +entry c8 | 16.77 s30/r1 AS (452.2,307.2) h110/100 → 20.08 s30/r5 LM (582.3,302.1) h3/24 | 465.2 L→571.5 R | AS s34 c14 543.8 R→465.2 L counted_exit → AS s44 c4 643.6 R→601.6 R movement_below_threshold | G · both high-rate IDs differ |
| −entry c4 | 23.80 s44/r0 AS (483.8,396.5) h3/24 → 25.10 s44/r0 AS (589.1,383.5) h209/170 | 473.4 L→535.9 R | AS s30 c8 491.8 R→485.6 R counted_entry → AS s30 c8 485.6 R→548.1 R counted_entry | P · both high-rate IDs changed |
| +exit c4 | 27.31 s4/r4 AM (465.0,380.2) h253/3 → 28.02 s4/r2 AS (440.3,402.7) h253/3 | 484.8 R→456.4 L | new s87, no counter → AS s44 c4 589.1 R→492.4 R counted_entry | G · same high-rate pair |
| +exit c22 | 28.02 s53/r5 AS (498.5,136.6) h135/112 → 29.12 s68/r2 CM (423.5,185.1) h135/112 | 497.4 R→432.2 L | AS s72 c19 493.0 R→497.4 R counted_entry → new s96, no counter | G · same high-rate pair |
| +entry c4 | 29.12 s4/r6 AS (501.3,396.3) h261/218 → 30.43 s4/r0 AS (577.4,405.0) h289/244 | 479.7 L→534.9 R | AS s44 c4 492.4 R→493.2 R movement_below_threshold → AS s44 c4 493.2 R→543.0 R movement_below_threshold | G · both high-rate IDs differ |
| −entry c14 | 44.79 s4/r0 AS (412.7,419.2) h324/195 → 45.59 s89/r0 LS (484.8,420.8) h324/195 | 421.7 L→482.8 L | AS s30 c8 434.2 L→415.8 L counted_exit → AS s30 c8 415.8 L→457.8 L counted_exit | L · centroid or stable-side state did not cross · r1 emits on that row at 45.59 s c8 |
| +entry c8 | 45.59 s30/r0 AS (484.8,420.8) h324/195 → 47.90 s86/r0 CS (503.7,348.7) h353/307 | 457.8 L→515.9 R | LS s89 c14 421.7 L→482.8 L counted_entry → LS s89 c14 482.8 L→494.3 R entry_already_counted_for_track | G · both high-rate IDs differ |

#### Dense doorway, BoT-SORT, irregular, phase 0.5

4/6/0 → 4/9/0 → 9/10/0. A1 and r0 share 8 events on the same detector row and direction.

| Event | Detector observations in the emitting run | Counter x and side | Same detector rows in the other run | Classification (E2) |
| --- | --- | --- | --- | --- |
| −entry c5 | 0.50 s5/r4 first (467.1,139.3) h4/4 → 2.31 s5/r5 LS (481.6,134.3) h4/4 | 467.1 L→480.5 L | new s5, no counter → AS s5 c4 seed→480.4 0 | P · startup confirmation removed the one-frame seed on a near-line path (raw x 467–488 in first 3 s) |
| +exit c4 | 6.43 s5/r4 AS (475.0,133.3) h4/4 → 7.23 s5/r6 AS (462.0,134.1) h4/4 | 475.2 0→465.6 L | AS s5 c5 475.9 L→475.1 L movement_below_threshold → AS s5 c5 475.1 L→465.3 L movement_below_threshold | G · same high-rate pair |
| +entry c4 | 9.74 s5/r4 AS (489.3,137.3) h44/39 → 10.54 s5/r4 AS (490.6,149.5) h44/39 | 484.9 L→489.1 R | AS s5 c5 475.6 L→484.8 L movement_below_threshold → AS s5 c5 484.8 L→489.1 R entry_already_counted_for_track | G · same high-rate pair |
| +exit c13 | 15.56 s21/r9 AS (479.9,127.0) h83/71 → 17.27 s32/r1 CM (485.1,319.8) h110/100 | 490.2 R→476.6 R | new s44, no counter → new s49, no counter | G · both high-rate IDs differ |
| +exit c23 | 32.23 s52/r0 AS (473.5,370.5) h244/206 → 32.94 s52/r4 AS (355.3,388.7) h244/206 | 481.0 R→387.4 L | AS s40 c20 515.0 R→481.0 R → LS s35 c5 390.4 L→354.7 L counted_exit | G · same high-rate pair |
| ↔exit c2→c2 | 39.77 s2/r1 AS (473.3,412.3) h324/195 → 41.47 s2/r0 LS (430.4,419.9) h324/195 | 484.5 R→435.9 L | 38.76 s2/r0 AS (495.1,396.7) h324/195 → 39.77 s2/r1 AS (473.3,412.3) h324/195 | Retimed on same high-rate pair. r0 counter x 512.1 R→479.8 R |

#### Controlled occlusion, ByteTrack, regular, phase 0.0

3/3/1 → 3/4/2 → 5/6/2. A1 and r0 share 5 events on the same detector row and direction.

| Event | Detector observations in the emitting run | Counter x and side | Same detector rows in the other run | Classification (E2) |
| --- | --- | --- | --- | --- |
| +exit c6 | 12.05 s9/r0 AS (508.3,423.2) h37/35 → 13.05 s9/r2 AS (441.4,427.7) h37/35 | 534.0 R→460.6 L | new s31, no counter → CS s31 c10 seed→454.8 L | G · same high-rate pair |
| −entry c9 | 20.08 s31/r4 AS (351.6,381.6) h90/79 → 22.09 s27/r0 LS (525.0,410.8) h62/47 | 372.3 L→523.5 R | AS s11 c10 428.1 L→376.1 L → AS s23 c13 567.1 R→536.6 R movement_below_threshold | P · both high-rate IDs changed |
| +entry c15 | 34.04 s31/r0 AS (479.5,327.2) h138/124 → 35.05 s31/r0 AM (624.3,228.3) h138/124 | 470.7 L→572.9 R | AS s42 c15 448.0 L→470.7 L → LS s16 c6 652.4 R→631.0 R movement_below_threshold | G · same high-rate pair |

#### Controlled occlusion, ByteTrack, regular, phase 0.5

3/2/1 → 2/3/1 → 4/3/1. A1 and r0 share 2 events on the same detector row and direction.

| Event | Detector observations in the emitting run | Counter x and side | Same detector rows in the other run | Classification (E2) |
| --- | --- | --- | --- | --- |
| +exit c9 | 13.56 s14/r0 AS (499.2,354.4) h13/13 → 14.56 s14/r5 AM (449.9,250.1) h59/53 | 488.4 R→464.8 L | AS s17 c9 454.6 L→491.9 R counted_entry → AS s27 c10 436.1 L→450.0 L | G · both high-rate IDs differ |
| −entry c7 | 15.56 s28/r1 AS (477.0,399.9) h59/53 → 19.58 s28/r0 LS (523.5,303.9) h62/47 | 465.8 L→521.9 R | AS s23 c7 439.9 L→460.4 L counted_exit → AS s8 c6 556.6 R→528.0 R movement_below_threshold | P · both high-rate IDs changed |
| −entry c10 | 18.58 s27/r0 AS (477.2,352.8) h90/79 → 22.59 s27/r0 LS (539.3,412.0) h62/47 | 473.2 L→536.3 R | AS s14 c9 449.0 L→467.1 L counted_exit → AS s8 c6 542.4 R→534.6 R movement_below_threshold | P · both high-rate IDs changed |
| +entry c6 | 33.54 s8/r0 AS (443.0,339.7) h138/124 → 34.54 s8/r0 AM (540.1,289.5) h138/124 | 438.5 L→500.1 R | LS s8 c7 448.0 L→442.8 L exit_already_counted_for_track → LS s4 c17 627.0 R→546.4 R | G · same high-rate pair |
| ↔exit c7→c7 | 11.55 s11/r0 AS (539.8,405.0) h37/35 → 13.56 s28/r2 CS (432.5,424.1) h37/35 | 574.9 R→436.8 L | 10.54 s9/r0 AS (655.9,358.6) h37/35 → 12.55 s23/r0 CS (453.8,430.0) h37/35 | Retimed on same high-rate pair. r0 counter x 647.9 R→471.0 L |

#### Controlled occlusion, BoT-SORT, regular, phase 0.0

3/5/1 → 4/5/2 → 5/7/2. A1 and r0 share 6 events on the same detector row and direction.

| Event | Detector observations in the emitting run | Counter x and side | Same detector rows in the other run | Classification (E2) |
| --- | --- | --- | --- | --- |
| −entry c5 | 13.05 s31/r2 CS (441.4,427.7) h37/35 → 14.06 s10/r0 LS (608.2,198.8) h62/47 | 454.8 L→608.4 R | AS s9 c6 536.2 R→466.8 L counted_exit → CS s23 c13 seed→618.6 R | P · both high-rate IDs changed |
| +exit c8 | 15.06 s16/r1 AS (491.8,381.4) h59/53 → 16.07 s16/r2 AS (444.3,318.7) h90/79 | 489.8 R→462.9 L | AS s20 c6 478.2 L→489.8 R counted_entry → AS s27 c9 435.0 L→445.0 L | G · both high-rate IDs differ |
| −exit c5 | 18.08 s10/r1 AS (566.6,165.5) h62/47 → 19.08 s31/r1 LS (409.8,372.5) h90/79 | 565.7 R→410.6 L | AS s23 c13 580.6 R→568.1 R movement_below_threshold → AS s16 c8 472.4 L→437.1 L counted_exit | P · both high-rate IDs changed · r1 emits on that row at 19.08 s c8 |
| +entry c8 | 23.10 s16/r4 LS (373.0,393.1) h103/97 → 27.01 s16/r0 LM (585.3,310.2) h110/101 | 370.9 L→572.0 R | new s41, no counter → AS s16 c6 549.5 R→575.5 R counted_entry | G · both high-rate IDs differ |
| +entry c13 | 34.04 s23/r0 AS (479.5,327.2) h138/124 → 35.05 s23/r0 AM (624.3,228.3) h138/124 | 464.2 L→568.7 R | AS s20 c14 446.8 L→468.5 L counted_exit → new s56, no counter | G · same high-rate pair |

#### Controlled occlusion, BoT-SORT, regular, phase 0.5

2/2/1 → 2/3/1 → 4/3/1. A1 and r0 share 3 events on the same detector row and direction.

| Event | Detector observations in the emitting run | Counter x and side | Same detector rows in the other run | Classification (E2) |
| --- | --- | --- | --- | --- |
| +exit c9 | 13.56 s14/r0 AS (499.2,354.4) h13/13 → 14.56 s14/r1 AS (444.2,373.1) h13/13 | 480.7 L→458.8 L | AS s18 c9 455.6 L→484.8 L counted_entry → AS s27 c7 439.3 L→440.2 L counted_exit | G · same high-rate pair |
| −entry c10 | 18.58 s26/r0 AS (477.2,352.8) h90/79 → 19.58 s26/r0 AS (523.5,303.9) h62/47 | 474.8 L→510.5 R | AS s17 c10 453.1 L→470.2 L → AS s8 c6 555.6 R→526.9 R movement_below_threshold | P · both high-rate IDs changed |
| +entry c6 | 33.54 s8/r0 AS (443.0,339.7) h138/124 → 34.54 s8/r0 AM (540.1,289.5) h138/124 | 437.1 L→505.4 R | AS s26 c15 448.5 L→442.1 L exit_already_counted_for_track → LS s9 c16 626.0 R→545.3 R | G · same high-rate pair |

#### Controlled occlusion, ByteTrack, irregular, phase 0.0

3/2/2 → 2/3/1 → 3/3/1. A1 and r0 share 3 events on the same detector row and direction.

| Event | Detector observations in the emitting run | Counter x and side | Same detector rows in the other run | Classification (E2) |
| --- | --- | --- | --- | --- |
| −entry c7 | 13.56 s31/r2 AS (432.5,424.1) h37/35 → 14.36 s17/r0 LS (601.0,199.0) h62/47 | 439.9 L→600.6 R | AS s22 c7 469.2 L→439.9 L counted_exit → AS s12 c4 632.4 R→610.3 R movement_below_threshold | P · both high-rate IDs changed |
| −entry c9 | 18.78 s29/r0 AS (458.1,362.6) h90/79 → 21.39 s29/r0 LS (577.0,370.4) h62/47 | 461.7 L→552.5 R | AS s21 c10 459.3 L→461.7 L movement_below_threshold → AS s12 c4 552.1 R→565.1 R movement_below_threshold | P · both high-rate IDs changed |
| +exit c4 | 31.73 s12/r0 AM (465.9,348.5) h138/124 → 32.44 s12/r0 AS (440.0,350.2) h138/124 | 520.2 R→465.6 L | AS s11 c14 466.8 L→471.2 L → AS s11 c14 471.2 L→456.4 L | G · same high-rate pair |
| +entry c4 | 33.74 s12/r0 AS (446.7,335.8) h138/124 → 35.05 s12/r0 AM (624.3,228.3) h138/124 | 449.5 L→558.1 R | AS s11 c14 456.4 L→454.1 L → LS s17 c7 623.7 R→627.1 R movement_below_threshold | G · same high-rate pair |

#### Controlled occlusion, ByteTrack, irregular, phase 0.5

4/5/1 → 3/5/1 → 4/5/1. A1 and r0 share 5 events on the same detector row and direction.

| Event | Detector observations in the emitting run | Counter x and side | Same detector rows in the other run | Classification (E2) |
| --- | --- | --- | --- | --- |
| −entry c9 | 11.35 s18/r0 AS (450.0,336.5) h13/13 → 12.15 s18/r0 AS (501.4,424.4) h37/35 | 442.9 L→485.3 L | AS s14 c10 426.7 L→442.9 L movement_below_threshold → AS s11 c8 589.9 R→523.9 R | P · both high-rate IDs changed |
| −exit c7 | 11.35 s15/r1 AS (561.5,395.8) h37/35 → 12.15 s16/r6 LS (460.8,332.5) h13/13 | 589.9 R→460.3 L | AS s11 c8 650.6 R→589.9 R → AS s14 c10 442.9 L→456.3 L movement_below_threshold | P · both high-rate IDs changed |
| +entry c10 | 12.15 s14/r6 AS (460.8,332.5) h13/13 → 12.95 s14/r0 AS (487.4,352.8) h13/13 | 456.3 L→480.1 L | LS s16 c7 589.9 R→460.3 L counted_exit → AS s16 c7 460.3 L→473.8 L counted_exit | G · same high-rate pair |
| +exit c10 | 12.95 s14/r0 AS (487.4,352.8) h13/13 → 14.06 s14/r1 AS (471.9,362.1) h13/13 | 480.1 L→476.7 L | AS s16 c7 460.3 L→473.8 L counted_exit → AS s16 c7 473.8 L→468.4 L counted_exit | G · same high-rate pair |
| −entry c8 | 18.28 s25/r0 AS (481.2,353.3) h90/79 → 19.28 s25/r0 AS (521.2,260.5) h62/47 | 470.5 L→506.4 R | AS s22 c9 444.4 L→469.6 L movement_below_threshold → AS s8 c2 561.1 R→528.8 R movement_below_threshold | P · both high-rate IDs changed |
| ↔entry c15→c13 | 28.52 s31/r1 AS (464.0,94.9) h62/47 → 30.93 s60/r3 CS (512.6,95.8) h62/47 | 475.3 R→510.9 R | 28.52 s31/r1 AS (464.0,94.9) h62/47 → 29.62 s31/r2 AM (504.5,102.5) h62/47 | Retimed on same high-rate pair. r0 counter x 470.9 L→497.5 R |

#### Controlled occlusion, BoT-SORT, irregular, phase 0.0

4/2/3 → 2/3/1 → 3/3/1. A1 and r0 share 3 events on the same detector row and direction.

| Event | Detector observations in the emitting run | Counter x and side | Same detector rows in the other run | Classification (E2) |
| --- | --- | --- | --- | --- |
| −entry c7 | 13.56 s30/r2 AS (432.5,424.1) h37/35 → 14.36 s16/r0 LS (601.0,199.0) h62/47 | 439.2 L→600.5 R | AS s21 c7 469.2 L→439.2 L counted_exit → AS s11 c2 632.5 R→609.6 R movement_below_threshold | P · both high-rate IDs changed |
| −entry c8 | 15.77 s30/r2 LS (431.7,404.8) h59/53 → 20.08 s17/r0 LS (551.1,310.8) h62/47 | 429.7 L→548.0 R | AS s13 c8 484.0 L→451.2 L exit_already_counted_for_track → AS s11 c2 559.6 R→552.0 R movement_below_threshold | P · both high-rate IDs changed |
| −entry c9 | 20.08 s30/r4 LS (351.6,381.6) h90/79 → 22.19 s28/r0 LS (522.0,412.4) h62/47 | 355.5 L→516.4 R | AM s16 c9 459.9 L→393.8 L movement_below_threshold → AS s11 c2 564.0 R→538.3 R movement_below_threshold | P · both high-rate IDs changed |
| +exit c2 | 31.73 s11/r0 AM (465.9,348.5) h138/124 → 32.44 s11/r0 AS (440.0,350.2) h138/124 | 509.2 R→462.5 L | AS s11 c13 464.4 L→471.1 L → AS s11 c13 471.1 L→457.1 L | G · same high-rate pair |
| +entry c2 | 33.74 s11/r0 AS (446.7,335.8) h138/124 → 35.05 s11/r0 AM (624.3,228.3) h138/124 | 446.2 L→562.6 R | AS s11 c13 457.1 L→454.4 L → LS s17 c8 627.6 R→628.1 R movement_below_threshold | G · same high-rate pair |

</details>

## Round 1 closing (Claude)

Tree `post-C-r1` `7eaa38e3`. **Batch C is accepted after round 1** (1 of 3 rounds used).

- **C-R1-1:** explained. Of the 58 A1-only doorway events at 1 fps, Codex classified 44 as
  likely phantoms or near-wire jitter, 3 as probable phantoms and 11 as proxy-supported losses.
  Round 1 recovers 8 of the 11. The fix counts from the measured detection centroid when the
  update was sparse, because Kalman lag had hidden crossings. At video cadence the stock centroid
  is kept, and display and identity boxes stay Kalman. This matches prompt section 7.2 (counting
  on true geometry). The 3 residual losses are two direction-guard cases (carried into
  **Batch E**, F-08/F-09) and one stock-association source switch (documented limitation).
- **C-R1-2:** 4.15 s kept, with data. It's the only budget at or below A1's 1 fps proxy merges
  (95 vs 101; 6 s gives 102). The 5 s occlusion now gets a new id, which Batch E and the ReID
  resolvers must reconnect. The scenario still ends with one present and one unique visitor.
- **C-R1-3:** adopted a speed cap of 1.2 heights/s and a travel limit of 0.8 × dt, clamped to
  0.85–1.6 heights. The negative controls pass.
- **C-R1-4:** tentative confirmation after a 1.5 s gap lets height-rejected rivals veto. Merges at
  0.5 fps for controlled occlusion went 16 → 22 → 18.
- **C-R1-5, C-R1-6:** done.

**Cadence matrix A1 → r1** (doorway entries/exits summed over 8 runs; proxy merges):

| Rate | A1 | r1 |
| --- | --- | --- |
| 5 fps | 78/86, merges 163 | 80/85, merges 159 |
| 1 fps | 36/43, merges 101 | 42/57, merges 95 |
| 0.5 fps | 16/16, merges 37 | 21/27, merges 34 |
| 1 fps irregular | 29/36, merges 100 | 43/51, merges 89 |

Low-cadence counts move toward the 5 fps proxy while merges fall. This is **E2: behaviour changed
on real tracks. Accuracy is unmeasured (no labels).**

**Gates (re-run by Claude):** ruff, format (189), mypy, pyright pass; pytest **664 passed,
13 xfailed**.

**Benchmark (Codex, round 1):** doorway 5.31 fps (1 camera) and 3.62 aggregate (4 cameras),
against pre-C 5.15 and 3.65. CPU and RSS within 3%. G5 passes; Claude's earlier repeats agree.
