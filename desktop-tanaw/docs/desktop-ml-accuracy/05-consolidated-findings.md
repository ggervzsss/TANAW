# Consolidated Findings

Sources:

- `02-claude-architecture-review.md` (CL-ACC-001..013, Claude, written blind);
- `03-codex-blind-audit.md` (CXA-001..024, Codex, written blind);
- `04-codex-validation.md` (Codex validation of every CL-ACC finding: 5 confirmed, 8 revised,
  0 refuted; plus CXA-004, CXA-021 and the new CXV-001).

Reproduction tests: `ml-service/tests/test_accuracy_reproductions.py` holds 12 strict-xfail
reproductions plus passing characterisations. All of them are synthetic, with no footage.

Evidence levels follow the prompt (E0 code reasoning, E1 deterministic test, E2 real cached
tracks, E3 labels). **E3 is unavailable for every item** (labels are empty).

Disagreements are settled on evidence, not by vote. They are noted in the **Resolution** column.

## Consolidated list

| Id | Title | Sources | Severity | Evidence | Status / batch |
| --- | --- | --- | --- | --- | --- |
| F-01 | Tracker association, activation and lost-track budget assume video cadence | CL-ACC-001, CXA-001 | High | E2 + E1 | Fix, Batch C |
| F-02 | ByteTrack/BoT-SORT low-score second stage is unreachable with `fuse_score` | CXV-001 | High | E1 (and Ultralytics source) | Fix, Batch C |
| F-03 | `tracking_confidence` is inert above 0.08 (CX-ML-014) | CL-ACC-007, CXA-015 | Low | E1 | Fix, Batch C |
| F-04 | Open Space ends every visit when analysed frames are more than `gap_grace` apart | CL-ACC-002 | High | E1 | Fix, Batch D |
| F-05 | Open Space live presence drops a confirmed visit for a single missed frame | CL-ACC-008, CXA-005 | Medium | E1 (characterised) | **G1**, Batch D |
| F-06 | Open Space discards an on-time ReID result during a one-frame miss | CL-ACC-009 | Low | E1 | Fix, Batch D |
| F-07 | An Open Space visit qualifying after midnight is attributed to the new day only | CXA-024 | Medium | E0 | **G1**, Batch D |
| F-08 | The doorway motion stitch shares crossing state across different people (ties and singletons) | CL-ACC-005, CXA-002 | Medium | E1 (2 tests) | Fix, Batch E |
| F-09 | The direction cooldown drops a complete fast reversal | CXA-004 | Medium | E1 | Fix, Batch E |
| F-10 | Doorway gallery keys survive the resolver's decision to split a reused source id | CXA-006 | High | E0 | Fix, Batch E (E1 test first) |
| F-11 | The box-centroid anchor lets a truncated box register a crossing | CL-ACC-006, CXA-003 | Medium | E1 | **Limitation this cycle** (see below) |
| F-12 | Appearance sampling and the consensus wait are paced in target-rate frames | CL-ACC-003, CXA-007 | Medium | E1 | Fix, Batch F |
| F-13 | ReID result staleness uses request-to-poll age, which is cadence-bound | CL-ACC-004 | Medium | E1 | Fix, Batch F |
| F-14 | Queue pressure and quality-only consensus can degrade a recognisable repeat | CXA-007 | High | E0 | Fix, Batch F |
| F-15 | **A per-track sex estimate is exposed in the local API and developer overlay** | CXA-021 | **High (hard limit)** | E1 | Fix, Batch B (**G4** for the contract bump) |
| F-16 | The sex split is shown as "estimated" at any evidence share; the fast head misses its gates | CL-ACC-013, CXA-020 | Medium | E1 mechanics | **G1 / G2**, Batch H |
| F-17 | Daily sex evidence can count the same view more than once | CXA-022 | Medium | E0 | Fix within the current semantics, Batch H |
| F-18 | A same-day backup restore loses the doorway balance carried into it | CXA-009 | High | E0 | **G1** (+ G4 if the backup shape changes), Batch G |
| F-19 | Restored unique totals lose same-day deduplication; the area tile omits the restored baseline | CXA-010 | High | E0 | **G1**, Batch G |
| F-20 | Delayed entry enrichment can lose its retry; in-memory gallery state can run ahead of SQLite | CXA-012 | High | E0 | Fix, Batch G |
| F-21 | Wall-clock jumps and cross-camera commit order disagree with event order | CXA-011 | Medium | E0 | Fix the refresh robustness, Batch G |
| F-22 | Telemetry acknowledges events outside the uploaded snapshot (CX-INT-002) | CXA-013 | Medium | E0 | Fix, Batch G |
| F-23 | Report retry pages history before filtering pending (CX-INT-004) | CXA-014 | Low | E0 | Fix, Batch G |
| F-24 | Persistence under the capture/status lock (CL-ML-005); no inference-lock fairness (CL-ML-010) | CXA-017 | Medium | E0 | Measure first, Batch I |
| F-25 | Some worker failures quietly degrade visitor estimates | CXA-018 | Medium | E0 | Fix the observability, Batch I |
| F-26 | Resolver aliases and per-track bindings have no same-run retirement | CXA-019 | Low | E0 | Fix plus soak, Batch I |
| F-27 | Replays don't exercise the live cadence, the bounded queue or the live doorway path | CL-ACC-010, CL-ACC-011, CXA-023 | High (evidence) | E0 | **Batch A** |
| F-28 | Same-day matching can split repeat visitors or merge lookalikes | CXA-008 | High (risk) | E0 | Scenario coverage in Batch A; no threshold change without E3 |
| F-29 | Detector profiles have no workload calibration | CXA-016 | Medium (risk) | E0 | No change without E3; documented |
| F-30 | Missed exits drift the shared balance upward | CL-ACC-012 | Low | E1 (characterised) | Limitation (any change is G1) |

## Resolved disagreements and revisions

| Topic | Claude said | Codex said | Resolution |
| --- | --- | --- | --- |
| F-01 fix shape | Override `get_dists`, relax the activation gate or activate immediately at low cadence | A custom distance alone can't change the hard-coded unconfirmed gate; wider gates raise wrong-person assignment; keep confirmation or budget false activations | **Codex's caution adopted.** Batch C separates (a) the time-based lost budget, (b) a reachable low-score stage (F-02) and (c) association and activation changes. Each gets negative controls (strong competing matches, weak false positives). Parameters are chosen from the cadence replay with id-merge counts as a guard. |
| F-03 fix | Post-filter returned tracks at `tracking_confidence`; the tracker keeps 0.08 internally | The low stage it relies on doesn't work (F-02); filtering before physical continuity can fragment | **Order fixed:** F-02 first, then F-03. Validate both with the cadence tests. |
| F-08 | A positive margin fixes it | Singleton wrong stitches survive any margin; inherited history may make a false exit, not only a missed entry | **Codex's revision adopted.** It needs absolute link evidence plus ambiguity checks, and suspends transition state when continuity is unresolved. |
| F-13 | Every result is stale at ≤ 0.4 fps | The 2.5 s boundary is inclusive; quality results (6 s) and earlier evidence soften "every entry degrades" | **Revised:** the size of the effect needs Batch A counters. The fix direction is unchanged. |
| F-11 / CL-ACC-011 | `remap_track`/`swap_tracks` are dead code | The offline replay coordinator *does* call them, so the doorway replay diverges from live | **Codex is right.** This is a replay-parity defect, folded into F-27. The methods stay until parity tests exist. |
| F-30 | Missed exits accumulate until midnight | Later saturated exits can absorb the excess; persistence depends on traffic | **Revised wording accepted.** Still a documented limitation. |

## Decisions not taking a gate

- **F-11 (counting anchor).** The E1 test shows a top-truncated, stationary box can produce a
  crossing. Moving the anchor to the bottom-centre shifts every calibrated line and is a change
  to what is measured. Without labelled crossings we can't tell whether it helps more than it
  hurts. **This cycle:** keep the centroid. Batch A's simulator and metrics compare both
  anchors, so the change can be decided with E3 later. The strict-xfail test stays as a known
  limitation.
- **F-28, F-29 (ReID thresholds, detector profiles).** No change without E3. Batch A adds the
  group, staff, re-entry and chain scenarios, so later calibration has a harness.
- **Staff.** There is no configuration-free, non-biometric way to identify staff. This is
  documented as a limitation (both audits agree).
- **Out of scope by owner decision.** Overlap between cameras and duplicate-camera handling.

## Gate decisions needed from the owner

| Gate | Item | Question |
| --- | --- | --- |
| G1 | F-05 | Live Open Space presence keeps a confirmed visit that has been missing for less than about two analysed intervals. |
| G1 / G2 | F-16 | Show the sex evidence share and mark low-evidence days; decide whether the fast head may feed reported figures. |
| G4 | F-15 | Remove the per-track sex field from the local API, which bumps the ML contract version. |
| G1 (+G4) | F-18, F-19 | A restore carries the doorway balance forward, and the restored day discloses the limit on same-day deduplication. |
| G1 | F-07 | The day attribution of an Open Space visit that spans midnight. |
