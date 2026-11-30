# Final Cross-Model Review

## Status

- **Claude's final assessment:** complete (below).
- **Codex's final independent assessment:** **complete**, in
  `11-final-cross-model-review-codex.md`. The first attempt ran out of OpenAI usage. Its only
  observation (FIN-1) was verified and fixed, and the rest of its partial work is not used. The
  review was resumed fresh on 2026-11-26, followed by two re-checks.

## Reconciliation with Codex

| Codex finding | Severity | Claude's view | Outcome |
| --- | --- | --- | --- |
| FIN-CX-001 Release verifiers required contract 2 | High | Agreed. Claude's contract-bump search missed `.mjs` scripts. | Fixed; parity unit test added; verified |
| FIN-CX-002 Python test and model default pinned 2 | Medium | Agreed; reproduced as the one pytest failure | Fixed with a single constant; verified |
| FIN-CX-003 Backup could run against a contract-2 service | Medium | Agreed | Export guard; verified |
| FIN-CX-004 Frame-age origin differs between versions | Medium | Agreed. The bias is against the final version. | Disclosed in 10 and 12; not re-measured (baseline worktree gone, ±25% host noise) |
| FIN-CX-005 Benchmark validity too weak | Low | Agreed | Fixed; verified |
| FIN-CX-006 Mutation after a good export could reach a replaced service | Medium | Agreed. The window is narrow, but restore and acknowledgement were not fail-safe. | Mutations moved to `/backup/local/ledger/*`; restore checks the ledger; verified (contract 2: 404, other ledger: 409) |
| FIN-CX-007 Benchmark missed in-thread reconnects | Low | Agreed | Fixed; verified |
| FIN-CX-008 Frame-age wording | Low | Agreed | Fixed |

No disagreement remained. Codex's closing recommendation: ready for human review once the full
gates pass. They did: ML 571, desktop 502, browser E2E 68, Electron E2E 7.

## Independently verified by Codex earlier

| Area | Verified in |
| --- | --- |
| All Round 1 High findings (lifecycle fencing, backup self-merge, resume ordering, tripwire recovery, detector fallback) | `07-round-1-closing-check-codex.md` and earlier checks |
| R2-CX-001..006 and 009 (durable dirty days, restore precedence, fresh report periods, frame freshness gate, ReID key) | `08-round-2-final-check-codex.md` |
| SQLite lock ordering, with no registry or writer inversion | `08-round-2-final-check-codex.md` |

## Verified by Codex in the final review

The items below were not yet verified when Claude wrote this assessment. All are now Verified
(see `11-final-cross-model-review-codex.md`).

| Change | Why it matters | Claude's own evidence |
| --- | --- | --- |
| R2F-CX-001 (raw JPEG cache never regresses; subscriber demand) | Preview correctness and CPU | 2 regression tests; stream suite 10/10 |
| R2F-CX-003 (source index counts failed retrieves) | Skip telemetry | Regression test |
| R2F-CX-004 (gap starts a new rate window) | Notice correctness | Regression test |
| R2F-CX-005 (preview frames excluded from analysis telemetry) | Telemetry correctness | Existing loop tests; code review |
| Raw-viewer cadence fix (grab to grab) | Preview-open frame age | Regression test; viewer benchmark 23/50 → 42/79 ms (within acceptance) |
| FIN-1: ML API contract 2 → 3 | An older service no longer passes as compatible with the new backup calls | Contract unit test (2 and 4 rejected); full gates and E2E re-run |

## Claude's assessment

| Question | Verdict | Evidence |
| --- | --- | --- |
| Original objectives achieved? | **Partially; the performance and reliability objectives are achieved** | See the areas below. ML accuracy could not be assessed (no labelled ground truth). |
| Validated findings resolved? | **Yes for all High findings**; Medium and Low items are fixed or deferred with reasons | `findings-ledger.md`: every High item is Verified. Deferred items are Low or need an owner decision. |
| Performance measurably improved? | **Yes, on this host** | `10-final-benchmarks.md`: 4 cameras analyse +119% per camera, capture CPU is −80% to −93%, RSS is −356 MB with 4 cameras, and the checkpoint is 670 ms → 5 ms. |
| Counting accuracy preserved? | **Preserved on fixed detections; not measured against truth** | The four replays are identical (13/12/3, 14/13/4, 6/7/4, 6/7/4). Ground-truth labels are empty. |
| New regressions? | **None known in the tested paths**; one unverified outlier | Full gates and both E2E suites pass after the final fixes. Packaged builds were not run. One viewer-open throughput outlier (2.58 fps) was not reproduced. |
| Maintainability | **Improved, with more surface area** | One ownership model for starts and stops, shared request mapping (`src/shared/camera-start-request.ts`), and durable rebuild bookkeeping. `camera_manager.py` grew (+500 lines), and is still the largest module. |
| Security and privacy | **Preserved** | Credentials stay in the main process. Intents no longer store payloads at all. Raw video stays local. No new network exposure. Establishment fencing is tighter (1C). No secrets in the diff (scanned). |
| Desktop workflows | **Functional** | Browser E2E 68/68 and Electron E2E 7/7 after every fix. The new keyboard zone flow and the low-rate notice are covered. |
| Backend / portal compatibility with `new-ui` | **Unchanged** | No `backend-tanaw` or `frontend-tanaw` files changed. Desktop-to-backend contracts are untouched. The desktop-to-local-ML contract is bumped to 3, and its backup writes use new ledger-scoped paths that a contract-2 service refuses. |
| Packaging | **Configuration unchanged; verifiers updated** | No PyInstaller or electron-builder change. Both release verifiers now require contract 3 (FIN-CX-001). The canonical SQLite baseline gained `establishment_dirty_days` and the 1B backup-state columns. Existing development databases need recreating (AGENTS.md pre-production policy). Packaged builds were not run. |

## Open risks (ranked)

1. **No labelled ground truth.** No accuracy claim is possible for counting, unique visitors
   or demographics. This is a blocker for any accuracy statement.
2. **Hardware coverage.** Results are from one 2-core laptop. CUDA, Windows, real RTSP,
   sub-streams and packaged installs are untested. A fresh benchmark is needed on target
   hardware.
3. **Busy-day writer hold.** One synthetic rebuild held the SQLite writer for about 483 ms
   (6k observations, 12k intervals). That is now at most every 15 s for interval-only
   changes, but camera writes can wait behind it on very busy days.
4. **Viewer-open throughput outlier** (unverified, not reproduced).
5. **This host saturates with 2 to 4 cameras.** The new low-rate notice tells operators so.
   Auto-profile policy by camera count was deferred (owner decision D4).
6. **Packaged builds not run.** The release verifiers changed and have only a parity unit test.

Production readiness is **not** claimed.
