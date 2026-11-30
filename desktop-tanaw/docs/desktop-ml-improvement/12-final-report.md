# Final Report: TANAW Enterprise Desktop and ML Service Improvements

## 1. Executive summary

Two independent agents, Claude Opus 5.5 (orchestrator) and GPT-6.2 Sol via Codex (peer), both
at high reasoning:

- audited the desktop app and the local ML service;
- consolidated 34 findings into one plan;
- implemented two rounds of changes, each reviewed by the other model, with re-checks until
  no High finding remained open.

**Results on this host** (i7-7600U, CPU only):

- **Reliability.** An operator's Stop always wins over automatic recovery. Recovery uses the
  current tripwires. A failed rebind to the establishment is retried. Camera starts can no
  longer cross establishments.
- **Data integrity.** A lost backup acknowledgement no longer doubles a day. Rebuild work
  survives failures and restarts.
- **Consistency.** Per-camera live figures follow the business day and the report's rules.
- **Resilience.** A broken accelerator runtime falls back to CPU.
- **Performance.**
  - Four cameras analyse **2.2× as many frames each** (0.43 → 0.94 fps).
  - Capture threads use **80–93% less CPU**.
  - The ML process uses **356 MB less** with four cameras.
  - The per-second occupancy checkpoint fell **from 670 ms to 5 ms** at 10,000 rows.
- **UX.** A plain-language low-processing-rate notice. Keyboard-only Open Space zone drawing.

**Not achieved or not verifiable:**

- Counting accuracy: the ground truth is unlabelled.
- GPU, Windows and live RTSP behaviour: not available on this host.
- Packaged builds: not run. The release verifiers now accept contract 3, but neither the bundle
  nor an installer was built.

Codex's final review (resumed after its usage limit) and two re-checks found 8 more issues
(FIN-CX-001..008). All are fixed or disclosed. Its final recommendation: **ready for human
review** once the full gates pass, which they did (section 22).

Production readiness is not claimed.

## 2. Repository and branch configuration (verified)

| Item | Value |
| --- | --- |
| Development branch | `ml-service-improvements` (no upstream, so a bare push cannot reach `new-ui`) |
| Baseline | `ff2ef017` = `origin/new-ui` = local `new-ui` (unchanged) |
| Worktree | `/home/ggervzsss/Projects/TANAW-ml-service-improvements` |
| `main` / `new-ui` | Not modified (`new-ui` still `ff2ef017`; local `main` still `f16621bd`) |
| Commits made | None (all changes uncommitted, for human review) |

## 3 to 7. Baseline, audits, consolidation, plan

| Deliverable | Document |
| --- | --- |
| Baseline assessment | `01-environment-and-baseline.md` |
| Claude's independent audit (12 findings) | `02-claude-independent-audit.md` |
| Codex's independent audit (22 findings) | `03-codex-independent-audit.md` |
| Consolidated findings | `04-consolidated-findings.md` |
| Plan (approved 2026-11-25) | `05-implementation-plan.md` |
| Plan review | `06-plan-review.md` |

Owner decisions:

- **D2:** an unverifiable self-upload keeps local data.
- **D3:** doorway crossings are dated by frame time.
- **D4:** no optional scope.

## 8. Implementation summary by round

**Round 1: correctness, integrity, reliability** (`07-round-1-review.md`, four review passes)

| Batch | Owner | Change |
| --- | --- | --- |
| 1A | Codex | Per-camera ordered command lanes. Desired-state generations. Resume from the saved profile. Bounded rebind retry. Intents store only device overrides. |
| 1B | Codex | Ledger-scoped pending-upload marker. A direct self-successor is acknowledged without restore. D2 behaviour otherwise. |
| 1C | Claude | Start operation identity. Establishment-fenced publication and activation. Stop / Stop All gating. Delete cancels pending starts. |
| 1D-1 | Claude | Daily per-camera Entry / Exit ("Today"), unavailable before evidence. Open Space visitors match Reports. Mode-scoped figures. |
| 1D-2 | Claude | Detector fallback tries the same profile on another runtime before demoting. Profile-dependent settings follow the final detector. |
| 1E | Claude | Crossings dated by the frame's decode time. Capture-time physical continuity. |

**Round 2: performance and UX** (`08-round-2-review.md`)

| Batch | Owner | Change |
| --- | --- | --- |
| 2A | Claude | The checkpoint records intervals only. Durable `establishment_dirty_days`, rebuilt in the summaries' transaction. Live reads throttle interval-only rebuilds to 15 s. Reports, exports and restore always read fresh. |
| 2B | Claude | Grab every frame; convert only for a waiting analysis loop or a preview viewer. A freshness gate. One JPEG encode per frame. |
| 2C | Claude | ReID ONNX sessions shared across cameras. Cached model-availability checks. |
| 2D | Claude | Detector lock wait and inference timed separately. Per-frame age telemetry. A sustained low-processing-rate notice. |
| 2E | Codex | Keyboard-only Open Space zone editing. |
| R1-CL-1 | Codex | Re-binding the same establishment no longer interrupts cameras. |

No Round 3 was needed: no High or Critical finding remained open after Round 2.

## 9. Cross-model review results

| Review | Findings | Outcome |
| --- | --- | --- |
| Round 1 Codex review | 10 | Fixed or deferred |
| Round 1 re-check | 4 | Fixed |
| Round 1 final check | 3 | Fixed |
| Round 1 closing check | 2 | 1 fixed, 1 Low deferred |
| Round 2 Codex review | 10 | Fixed (7 verified) |
| Round 2 final check | 5 | Fixed |
| Final review (interrupted by the usage limit) | 1 (FIN-1) | Fixed |
| Final review (resumed) | 5 (FIN-CX-001..005) | Fixed; FIN-CX-004 disclosed, not re-measured |
| Final re-check | 2 (FIN-CX-006, 007) | Fixed and verified |
| Second re-check | 1 (FIN-CX-008, wording) | Fixed |

Claude rejected one finding with evidence (CX-ML-002, the documented counting model) and
reversed one of its own rejections when held to the plan (R1-CX-003). See
`11-final-cross-model-review.md`.

## 10. Before-and-after performance

See `10-final-benchmarks.md`. Summary, Auto = Compatibility, unattended (no preview open):

| Cameras | Analysed fps / camera | Capture CPU | RSS | Frame age p95 |
| --- | --- | --- | --- | --- |
| 1 | 5.22 → 5.21 | 32% → 6% | 697 → 690 MB | 51 → 14 ms |
| 2 | 2.07 → 2.72 | 65% → 10% | 1,032 → 945 MB | ~50 → ~40 ms |
| 4 | 0.43 → 0.94 | 123% → 9% | 1,599 → 1,243 MB | ~68 → ~54 ms |

Model memory per extra camera: 90 → 65 MB (Compatibility) and 156 → 131 MB (Balanced).
Checkpoint at 10,000 rows: 670 → 5 ms.

How to read these numbers:

- **Frame age has different starting points.** The baseline stamps a frame after the resize,
  when it is published. The final version stamps it right after decode, before the resize and
  publication. A lower final age is therefore not inflated by the change of origin. The size of
  that origin difference was not measured, so a higher final age (with a preview open) is partly
  unexplained.
- **The rows were checked with the earlier validity rule.** That rule only required detector
  calls from every running camera. The harness now also rejects a missing, failed or reconnecting
  camera, and an empty scenario (FIN-CX-005, FIN-CX-007). The published rows were not re-run.
- **Variance is large.** It is about ±25% on this laptop, so the two-camera gain is directional.
- **The checkpoint baseline was measured under concurrent load**, so the 670 ms is an upper bound.
- **With a preview open**, capture CPU is about the same as baseline. One unreproduced run
  analysed 2.58 fps against the baseline's 4.03. Viewer-open throughput is unresolved.

## 11. Counting accuracy evaluation

There is no labelled ground truth: both clips' label templates are empty. The fixed-detection
replays are identical before and after (13/12/3, 14/13/4, 6/7/4, 6/7/4). This shows the
counting logic is unchanged on identical tracks. It is **not** an accuracy measurement.

## 12. Automated test results

Final run, after every fix:

| Area | Baseline | Final |
| --- | --- | --- |
| ML ruff, format, mypy, pyright | pass | pass |
| ML pytest | 499 passed | **571 passed** (37 subtests) |
| Desktop type and lint | pass | pass |
| Desktop unit tests | 462 | **502 passed** (85 files) |
| Browser E2E (`npm run test:e2e`) | not run at baseline | **68 passed**, no flaky or retried tests |
| Electron E2E (`npm run test:electron`) | not run at baseline | **7 passed** |
| Fixed-detection replays | 13/12/3, 14/13/4, 6/7/4, 6/7/4 | identical |

## 13. Desktop UX improvements

- "Today at this camera" on the doorway tiles, with "—" before evidence.
- The plain-language low-processing-rate notice, reviewed in light and dark.
- Keyboard zone editing: Start zone, Add point, focus handling, a 12-point limit, reviewed
  in light and dark.

## 14. Architecture and maintainability

- One start and stop ownership model in the registry.
- Shared camera start-request mapping between the renderer and Electron.
- `LocalDatabase.after_commit()` for commit-aware side effects.
- Durable rebuild bookkeeping.
- `TimedValue` for status-poll caches.
- A paced live-pipeline benchmark: `ml-service/scripts/benchmark_live_pipeline.py`.

## 15. Security and reliability

- Credentials stay in the Electron main process, and counting intents no longer store
  payloads.
- Establishment isolation is tightened (1C fencing).
- Local ML access is still token-protected, and video stays local.
- No secrets in the diff (scanned).
- Reliability: see section 8 (1A, 1C, 1D-2, 2A).

## 16. Files and components changed

56 files modified (+3,572 / −669) and 33 new (12 source, test and tooling files, 21 documents),
all under `desktop-tanaw/`:

| Area | Files |
| --- | --- |
| Electron (Codex) | `electron/services/ml-service-supervisor.ts`, `electron/services/camera-command-queue.ts` (new), `electron/stores/camera-counting-intent-store.ts`, `electron/stores/auth-session-store.ts`, `electron/ml-service-contract.ts` (contract 3) |
| Release scripts | `scripts/verify-ml-runtime.mjs`, `scripts/verify-installed-application.mjs` (contract 3) |
| Renderer | `src/shared/camera-start-request.ts` (new), `src/features/camera/services/ml-service.ts` and `ml-service.types.ts`, `src/features/sync/services/local-backup.ts`, and camera components (`CameraLiveMetrics`, `CameraSettingsPanel`, `CameraVideoPreview`, `OpenSpaceOverlay`, `OpenSpaceZoneControls`, `camera-setup.css`, `utils/open-space-editor.ts`) |
| ML service | `app/camera/{camera_manager,capture_worker,models,pipeline_manager}.py`, `app/detection/{detector_selection,yolo_detector}.py`, `app/reid/person_reid.py`, `app/runtime/status_cache.py` (new), `app/storage/{establishment_schema,local_database,session_store}.py`, `app/storage/repositories/{establishment_repository,local_backup_repository}.py`, `app/storage/migrations/revisions/revision_001_initial_schema.py` (canonical baseline), `app/api/{establishment,reporting}.py`, `app/config/{api_contract (new),camera_config,report_config}.py`, `app/main.py` |
| Tests | 7 new Python test files, plus additions to existing Python, Vitest and Playwright suites |
| Tooling | `ml-service/scripts/benchmark_live_pipeline.py` |
| Docs | `docs/desktop-ml-improvement/` (workflow record) |

No backend or web-portal files changed.

## 17. Resolved and unresolved findings

See `findings-ledger.md`.

- **Verified:** every High finding from both audits and all review rounds, including
  FIN-CX-001. Also R2F-CX-001..005, the viewer cadence fix, FIN-1 and FIN-CX-002, 003, 005, 006
  and 007.
- **Disclosed, not re-measured:** FIN-CX-004 (the frame-age origin differs between benchmark
  versions).
- **Local backup API (contract 3):** the backup writes moved to `POST /backup/local/ledger/{restore,pending,revision}`.
  A restore carries the exported ledger. A contract-2 service refuses all three (404, probed
  against `ff2ef017`).
- **Deferred (Low, or needing an owner decision):** CX-ML-010 and CX-INT-003 (D4), CX-INT-002,
  CX-INT-004, CX-ML-011, CX-ML-012, CX-ML-014, CL-ML-005, CL-ML-008, CL-SEC-001, R1-CX-007,
  R1-CX-010, R1-CL-2, R1Z-CX-002.
- **Rejected:** CX-ML-002 (the documented counting model; add a README note on camera
  placement).
- **Blocked:** counting accuracy (no labels).

## 18. Hardware and deployment limitations

- One 2-core, 4-thread laptop, CPU only.
- Not tested: OpenVINO on the iGPU (no driver), CUDA, TensorRT, Windows, real RTSP cameras,
  packaged installers, multi-hour runs, and a live run across midnight.
- This host saturates at 2 to 4 cameras.

## 19. Remaining manual validation

1. Label the two evaluation clips (templates exist), or provide labelled footage, then run
   `scripts.evaluate_tracking` and `evaluate_unique_visitors`.
2. Run `benchmark_live_pipeline.py` on target hardware (Windows, with and without NVIDIA),
   including the viewer-open scenario.
3. Real RTSP: reconnect, credential failure, sleep and resume.
4. A packaged Windows and Linux install. Recreate development SQLite databases (the schema
   baseline changed).
5. A long run across Asia/Manila midnight. Check the daily tiles and Reports.
6. Build the bundled ML runtime and an installer (`npm run ml:bundle`, then the distribution
   build) to run both release verifiers with contract 3.

## 20. Rollback

Everything is uncommitted on `ml-service-improvements`, and `new-ui` is untouched.

- Discard all of it: remove the worktree (`git worktree remove --force
  ../TANAW-ml-service-improvements`) and delete the branch.
- Revert one batch: revert that batch's files from the table above. Batches 2A and 2B depend on
  1C and 1E respectively.
- After any rollback that drops the schema change, recreate development SQLite databases.

## 21. Recommended next steps

1. Label the ground truth.
2. Run the packaged-build verification (section 19, item 6).
3. Benchmark on target hardware.
4. Consider Auto-profile selection by camera count (deferred D4).
5. Split `camera_manager.py` (now the largest module) along capture, telemetry and counting
   seams.

## 22. Final gate results

Run on 2026-11-26 after the last fix (FIN-CX-008 is wording only), in the worktree:

- ML service: ruff check, ruff format --check, mypy and pyright pass. pytest: 571 passed,
  37 subtests.
- Desktop: `npm run type` and `npm run lint` pass. `npm test`: 502 passed in 85 files.
- `npm run test:e2e`: 68 passed (5.6 min). No flaky or retried tests.
- `npm run test:electron`: 7 passed (3.5 min).
- Not run: packaged builds and installers (`ml:bundle`, distribution builds). The release
  verifiers were changed (contract 3) and are covered by a parity unit test only.

Codex's closing recommendation (`11-final-cross-model-review-codex.md`, "Second re-check"):
ready for human review once the full gates pass. Production readiness is not claimed.
