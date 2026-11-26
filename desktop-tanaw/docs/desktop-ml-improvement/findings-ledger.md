# Findings Ledger

Statuses: Open, Validated, Planned, Implemented, Verified, Rejected, Deferred,
Blocked. "Validated" means confirmed against the code by the agent that did not
report it.

| ID | Source | Severity | Status | Batch / note |
| --- | --- | --- | --- | --- |
| F-DATA-1 / CX-INT-001 | Codex | High | Verified | 1B; ambiguous case: keep local, no merge (D2) |
| F-DATA-2 / CX-ML-001 | Codex | High | Verified | 1C |
| CX-ML-004 | Codex | Low | Verified | 1C (same ownership checks) |
| F-REL-1 / CX-DT-001 | Codex | High | Verified | 1A |
| F-REL-2 / CX-DT-002 | Codex | High | Verified | 1A |
| F-REL-3 / CX-DT-004, CL-DT-001 | Both | Medium / Low | Verified | 1A |
| F-REL-4 / CX-ML-003 | Codex | High | Verified | 1D-2 |
| CX-ML-008 | Codex | Medium | Verified | 1D-2 |
| F-COR-1 / CL-ML-006 | Claude | Medium | Verified | 1D-1 |
| F-COR-2 / CX-ML-005 | Codex | Medium | Verified | 1D-1 |
| CX-ML-006 | Codex | Medium | Verified (D3) | 1E |
| F-PERF-1 / CL-ML-001 | Claude | High | Verified | 2A; checkpoint 670 ms → 5 ms at 10k rows; durable dirty days (R2-CX-001..005 verified) |
| F-PERF-2 / CL-ML-003, CX-ML-013 | Both | Medium | Verified | 2B; unattended capture CPU −80..93%; R2-CX-006, R2F-CX-001/003 and the viewer cadence fix verified |
| F-PERF-3 / CL-ML-002 | Claude | Medium | Verified | 2C; ~25 MB less per extra camera (R2-CX-009 verified) |
| F-PERF-6 / CL-ML-007 | Claude | Low | Verified | 2C TimedValue availability cache |
| F-PERF-4 / CL-ML-004, CX-ML-007 | Both | Medium | Verified | 2D; R2F-CX-004/005 verified (11-…-codex.md) |
| F-PERF-5 / CL-ML-010, CX-ML-009 | Both | Medium | Deferred | Measure with Round 0 harness first |
| F-UX-1 / CX-DT-003 | Codex | Medium | Verified | 2E; Claude reviewed |
| CX-ML-002 | Codex | High (reported) | Rejected | Documented counting model; README note only |
| CX-ML-010 | Codex | Medium | Deferred | Owner declined for this cycle (D4) |
| CX-INT-003 | Codex | Medium | Deferred | Owner declined for this cycle (D4) |
| CX-INT-002 | Codex | Low | Deferred | Follow-up |
| CX-INT-004 | Codex | Low | Deferred | Local sync follow-up |
| CX-ML-011 | Codex | Low | Deferred | Round 0 harness covers the live-load gap |
| CX-ML-012 | Codex | Low | Deferred | Revisit after 2C |
| CX-ML-014 | Codex | Low | Deferred | Documented only |
| CL-ML-005 | Claude | Medium | Deferred | Re-measure after 2A |
| CL-ML-008 | Claude | Low | Deferred | Negligible benefit |
| CL-SEC-001 | Claude | Low | Deferred | README note only |
| F-EVID-1 / CL-ML-009 | Both | Info (blocking) | Blocked | Needs labeled clips from a person |
| R1-CL-1 | Claude (review of 1A) | Low | Verified | Fixed by Codex in Round 2; Claude reviewed |
| R1-CL-2 | Claude (review of 1B) | Low | Deferred | Backup routes check binding outside the lifecycle lock |
| R1-CX-001..006, 008, 009 | Codex (review of Claude) | High/Medium | Verified | See 07-round-1-review.md |
| R1-CX-003 | Codex | Medium | Verified | Entry / Exit unavailable before evidence |
| R1-CX-007 | Codex | Low | Deferred | Second OpenVINO export on the same runtime |
| R1-CX-010 | Codex | Low | Deferred | Legacy count_events history ordering |
| R1R-CX-001..004, R1F-CX-001..003 | Codex | High/Medium | Verified | Re-check rounds in 07 |
| R1Z-CX-001 | Codex | Medium | Verified | Verified in 08-round-2-review-codex.md |
| R1Z-CX-002 | Codex | Low | Deferred | Area retention after a revoked restart |
| R2-CX-001..006, 009 | Codex (review of Round 2) | High/Medium/Low | Verified | 08-round-2-final-check-codex.md |
| R2-CX-007, 008, 010 | Codex | Medium | Verified | Superseded by the R2F fixes, verified in the final review |
| R2F-CX-001, 003, 004, 005 | Codex | Medium/Low | Verified | 11-final-cross-model-review-codex.md |
| R2F-CX-002 | Codex | Medium | Verified via FIN-CX-004/005/007 | Benchmark harness; follow-up findings below |
| Viewer cadence (raw preview converted every other frame) | Claude (benchmark) | Medium | Verified | Regression test; Codex final review |
| FIN-1 ML API contract not bumped after 1B | Codex (final review, interrupted) | Medium | Verified | Bumped 2 → 3; follow-ups FIN-CX-001..003 |
| FIN-CX-001 Release verifiers still required contract 2 | Codex (final review) | High | Verified | Both scripts require 3; parity unit test across Electron, Python and both scripts |
| FIN-CX-002 Python test and HealthResponse default pinned 2 | Codex | Medium | Verified | Single constant in `app/config/api_contract.py` |
| FIN-CX-003 Backup could run against a contract-2 service | Codex | Medium | Verified | Export guard refuses an export without a ledger |
| FIN-CX-004 Frame-age origin differs between benchmark versions | Codex | Medium | Verified (disclosed) | Not re-measured; 10 and 12 state both origins |
| FIN-CX-005 Benchmark could mark a failed scenario valid | Codex | Low | Verified | Coverage, progress and reader-identity checks |
| FIN-CX-006 Mutation after a good export could reach a replaced service | Codex (re-check) | Medium | Implemented | Mutations moved to `/backup/local/ledger/*` (contract 2 answers 404, probed); restore carries and checks the ledger; verified in the second Codex re-check |
| FIN-CX-007 Benchmark missed in-thread reconnects and zero cameras | Codex (re-check) | Low | Verified | Stream-generation comparison; cameras ≥ 1 |
| FIN-CX-008 Frame-age wording said "per analysed frame" | Codex (second re-check) | Low | Implemented | Wording corrected in 10 |
| Viewer-open throughput outlier (2.58 fps once) | Claude (benchmark) | Unverified | Open | Not reproduced in the paired run; recheck on target hardware |
