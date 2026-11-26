# Round 1 Review

Round 1 batches: 1A (Codex), 1B (Codex), 1C, 1D-1, 1D-2 and 1E (Claude).
Each batch was reviewed read-only by the agent that did not implement it.

- Codex's review of Claude's batches: `07-round-1-review-codex.md` (10 findings).
- Claude's review of Codex's batches: this file, below.
- Claude's validation of Codex's findings: this file, below.

## Claude's review of 1A (Electron desired-state recovery)

Files: `electron/services/ml-service-supervisor.ts`,
`electron/services/camera-command-queue.ts` (new),
`electron/stores/camera-counting-intent-store.ts`, `electron/stores/auth-session-store.ts`,
`src/shared/camera-start-request.ts` (new, shared with the renderer),
`src/features/camera/services/ml-service.ts`, Electron unit tests.

What I checked:

- **Command ordering.** `CameraCommandQueue` gives each camera a FIFO lane, with a barrier
  for whole-service commands (bind, Stop All, profile replacement, performance profile). A
  rejected earlier command does not block later ones (`Promise.allSettled`). Stop All waits
  for every lane, and later commands wait for the barrier. Correct.
- **Fencing.** Stop, delete, account change and service replacement replace the
  per-camera generation map (or bump one entry). Resume checks the map identity, the
  generation and lane idleness immediately before dispatch. A Start response persists intent
  only while its generation is still current. Correct for the CX-DT-002 orderings.
- **Resume source.** Resume builds the request with `buildCameraStartPayload(profile,
  overrides)` from `GET /cameras`. I verified that profiles persist `rtsp`, `config.tripwires`,
  `roi`, `reverse` and the tracking fields (`local_data_serialization.py:51-113`). Intents now
  store only `processing_profile` and `reid_mode`. Legacy intent files are migrated in memory.
  This fixes CX-DT-001.
- **Rebind retry.** Retries at 2, 5, 15 and 30 s, then on the 60 s tick. Each try is fenced to
  the rebind record and runs inside the command barrier. A stale error string no longer blocks
  resume (`resumeCounting` checks `boundEnterpriseContext`). This fixes CX-DT-004 and CL-DT-001.
- **Credentials.** They stay in the main process. The intent store no longer keeps the start
  payload at all.
- **Tests run by Claude:** `npx vitest run tests/unit/electron tests/unit/renderer/features/camera`
  gave 38 files and 248 tests passed.

| ID | Severity | Finding | Disposition |
| --- | --- | --- | --- |
| R1-CL-1 | Low | `bindEnterpriseContext` (`ml-service-supervisor.ts`, `changeEnterpriseContext()`) invalidates every camera generation and clears `lastEnterpriseContext` on **every** `POST /context/enterprise`. That includes a re-bind to the same enterprise, which `EnterpriseShell.tsx:138-171` sends when the shell remounts or the user's display name changes. A manual Start pressed during that short window fails with "context changed, retry", and an in-flight crash rebind is cancelled. No data is wrong, only a transient error. | Deferred to the Round 2 Codex batch: bump the generation only when the enterprise ID changes. |

Verdict on 1A: **Accept** (R1-CL-1 is a follow-up).

## Validation of Codex's findings on Claude's batches

| ID | Codex severity | Claude verdict | Action |
| --- | --- | --- | --- |
| R1-CX-001 | High | **Confirmed**, kept High. Before the first ownership check, `CameraProcessingManager.start()` mutated state and persisted `starting`. Both failure branches persisted `failed` without checking ownership, and the cancellation helper persisted even on a closed pipeline. | Fixed: an early revocation check, failure branches return silently when the start was revoked or the pipeline closed, and a closed pipeline never persists. Test `CancelledStartStateTest` (a stopped camera stays `stopped` after its cancelled probe fails). |
| R1-CX-002 | Medium | **Confirmed by test**: during a slow Stop the camera still looked running, so the new Start was **rejected as a duplicate** and the Stop then completed. | Fixed: a per-camera stop lock is held by Stop and Stop All. A start waits for an in-progress Stop before deciding, and again before activation. Cameras being stopped are never treated as duplicates. Stop All clears only the fingerprints it stopped. The synchronous `start()` no longer waits for the startup lock while holding the lifecycle lock. Test `StopOrderingTest` (fails before the fix). |
| R1-CX-003 | Medium | **Rejected as a regression.** A running doorway camera with no crossings today has measured zero entries. The baseline also showed `0` from a fresh session counter. The tiles show `—` whenever the runtime is not ready (`CameraLiveMetrics.tsx:20-21`), and preview-only cameras are Open Space, which hides Entry and Exit. | No change. Documented here. |
| R1-CX-004 | Medium | **Confirmed.** Same-ID mode change mixed doorway and zone observations. | Fixed: figures are keyed by camera and analysis mode, and the day-wide confirmed set stays shared. Test for the mode switch. |
| R1-CX-005 | Medium | **Confirmed.** Per-camera full-day scans ran after every write, and `session()` read the database under the camera lock. | Fixed: one scan serves every camera and mode, over a narrow column projection in one read snapshot. After a change it rescans at most every 2 s (`CAMERA_FIGURES_MAX_AGE_SECONDS`), and `session()` reads figures before taking the camera lock. Measured under heavy load (load average 23): one scan for 4 cameras at 10k rows was 196 ms, against 141 ms for the baseline's four per-camera queries. The new path runs at most every 2 s, while the baseline ran on every write. Re-measured idle in Round 2. |
| R1-CX-006 | Medium | **Confirmed.** | Fixed: exhaustion clears the failed model. Test asserts `_model is None`. |
| R1-CX-007 | Medium | **Confirmed, downgraded to Low.** Packaging ships only size-specific OpenVINO exports (`electron-builder.json5` model filter), so the generic export exists only in old development trees. A corrupt export still falls back to PyTorch CPU in the same profile. | Deferred. |
| R1-CX-008 | Medium | **Confirmed.** | Fixed: the capture worker samples monotonic and UTC time right after decode and passes both with the frame. Processing uses the recorded UTC instant. Test in `test_capture_worker.py`. |
| R1-CX-009 | Medium | **Confirmed.** | Fixed: degraded and stale-session decisions take the crossing's frame instant. Test that an `entry_only` crossing at 23:59:58 Manila stores 2026-11-09 in both `recorded_at` and `payload_json.business_date`. |
| R1-CX-010 | Low | **Confirmed, Low.** Only the legacy `count_events` snapshot history is affected (`local_data_store.py:409`). Reports and the dashboard derive movements from establishment observations. | Deferred, documented. |

### Acceptance-criteria change (agreed by both agents)

The plan called for a 5 s stale-frame cutoff on the doorway path (1E). Both agents agree to
**keep late doorway frames from the current stream generation**. Crossings are now dated by
their frame, so a late frame is correct. A fixed cutoff could stop all doorway counting under
sustained load, for example four cameras on High Accuracy at about 1.4 s per inference on
this CPU. Frames from a previous stream generation remain rejected
(`_frame_is_current_locked`, existing reconnect tests).

## Claude's review of 1B (backup self-upload recognition)

Files: `src/features/sync/services/local-backup.ts`, the local ML client and types,
`ml-service/app/api/reporting.py` (`POST /backup/local/pending`, the revision route),
`app/config/report_config.py`, `app/storage/repositories/local_backup_repository.py`, the
canonical SQLite baseline `revision_001` (edited in place, as AGENTS.md requires), and tests.

What I checked:

- **Ledger identity.** `server_backup_state.ledger_id` is a random per-database ID, so a
  reset database never matches an old marker. The singleton row now exists from creation.
- **Upload flow.** A pending marker (device, base revision, capture instant, SHA-256 of the
  canonical payload) is written through compare-and-set **before** the PUT.
  - A 409 puts the previous marker back, so a timed-out earlier attempt can still be matched.
  - Success acknowledges and clears the marker in one transaction.
- **Reconcile.**
  - A direct successor from this device with the same capture time and digest is
    acknowledged, with no restore. This fixes CX-INT-001.
  - Anything else with a pending marker keeps local data, records the server revision and
    logs a warning (D2).
  - Without a marker, the existing restore path runs.
- **Restore.** It is refused while an upload is pending.
- **Serialization.** Recovery and upload are serialized per enterprise.

| ID | Severity | Finding | Disposition |
| --- | --- | --- | --- |
| R1-CL-2 | Low | The new `/backup/local/pending` and `/backup/local/revision` routes check the bound establishment (`_backup_database`) without the registry lifecycle lock. The former `record_backup_revision` path held that lock. A context switch at that instant can only write to the requested establishment's own database, which it validated against, so no cross-scope write is possible. | Accepted as Low; noted. |

Verdict on 1B: **Accept**.

The 1B gate run by Codex showed 3 Open Space identity test failures. They were caused by
Claude's 2 s figures cache (R1-CX-005 fix) returning a zone count from just before an
observation was saved. Fixed by dropping the live cache in `mark_day_changed`, which every
observation change calls. The 2 s bound now applies only to other writes, such as the 1 Hz
checkpoint. All 31 affected tests pass.

## Targeted re-check of the fixes (Codex) and second fixes (Claude)

Codex's re-check (`07-round-1-recheck-codex.md`) verified R1-CX-004, R1-CX-006 and R1-CX-009,
accepted the Low deferrals of R1-CX-007 and R1-CX-010, and found the lock graph free of
inversions. It reproduced four remaining problems. Claude validated each and fixed it:

| ID | Severity | Problem (reproduced by Codex) | Fix | Regression test |
| --- | --- | --- | --- | --- |
| R1R-CX-001 | High | A start paused at its initial `stop()` wrote `starting` to the retired enterprise after its pipeline closed. | Ownership is checked again after the initial stop, and inside each locked startup write (the `starting` state and the post-probe setup). Registry failure cleanup clears a fingerprint only while the start still owns the camera. | `test_a_start_paused_at_its_initial_stop_writes_nothing_after_close` |
| R1R-CX-002 | Medium | Stop All gated cameras one at a time, so it stopped a Start accepted for a later camera and rejected an identical one. | Stop All takes every snapshotted camera's stop lock up front, in camera ID order, and marks them all stopping. | `test_stop_all_never_stops_a_start_accepted_for_a_later_camera` |
| R1R-CX-003 | Medium | An in-flight figures scan republished a stale result after invalidation. Invalidation also ran before commit. | `LocalDatabase.after_commit()` runs callbacks only after a commit, never on rollback. `mark_day_changed` bumps an observation version after commit. A scan publishes with the version it read before scanning, so a change committed meanwhile invalidates it. The scan and the restored baseline share one read transaction. | `test_figures_refresh_as_soon_as_an_observation_change_commits`, `test_an_after_commit_callback_does_not_run_for_a_rolled_back_change` |
| R1R-CX-004 | Medium | The physical counting resolver used dispatch time, so a 4 s dispatch gap dropped a crossing from frames captured 0.3 s apart. | The counting resolver gets the frame's capture time. ReID scheduling and deadlines keep processing time. | `test_physical_track_continuity_uses_the_frames_capture_time` |
| R1-CX-003 | Medium (re-raised) | Codex held Claude to the plan's own wording, "unavailable before evidence". | **Accepted, reversing the earlier rejection.** Doorway Entry and Exit are `null` until the camera has evidence today: a saved doorway observation, a restored baseline, or an analysed frame. After that, zero is a measurement. | `test_doorway_tiles_are_unavailable_until_the_camera_has_evidence` |

## Final check (Codex) and third fixes (Claude)

Codex's final check (`07-round-1-final-check-codex.md`) verified R1R-CX-003 (cache
versioning, including a WAL probe across a commit) and R1R-CX-004 (capture-time resolver). It
accepted the 2 s bound for sample generation and retention writes. Three gaps remained, each
reproduced with barrier probes:

| ID | Severity | Gap | Fix |
| --- | --- | --- | --- |
| R1F-CX-001 | High | The start's initial `stop()` still persisted a session, and `finalize_pending_entries()` still ran, after the pipeline closed. | `stop(persist_if=...)` checks ownership under the camera lock before saving. Snapshot restore and pending finalization moved inside the locked ownership check. The regression now asserts an unchanged `updated_at` and a still-pending ledger row. |
| R1F-CX-002 | Medium | Stop All revoked pending starts and took its gates in separate steps. | Per-camera stop locks are replaced by marking cameras `_stopping` in the same `_lock` step that revokes their pending starts (Stop) or snapshots the pipelines (Stop All). Starts wait on a `Condition` until their camera is no longer stopping, both before deciding and before activation. |
| R1F-CX-003 | Medium | Frame evidence followed the session, not the business day. | `_last_analysed_business_date` comes from the analysed frame's capture time. It survives Stop and is reset on enterprise rebind. Zero shows only when that date is today. |

Codex's closing check (`07-round-1-closing-check-codex.md`) **verified all three**, with no
deadlock in its barrier probes. It reproduced two new items:

| ID | Severity | Item | Disposition |
| --- | --- | --- | --- |
| R1Z-CX-001 | Medium | An Open Space frame counted as doorway evidence, so after a same-day mode switch Entry / Exit showed 0 before any doorway frame was analysed. | Fixed: only frames analysed in Entry / Exit mode set the evidence date. Independent verification is deferred to the Round 2 review. |
| R1Z-CX-002 | Low | A revoked Open Space restart can still run area retention against the retired database after close. Retention deletes only rows already past their retention window. | Deferred (Low). |

**Round 1 closed.** Gates on the final code: ruff, format, mypy (160 files), pyright 0 errors,
pytest 532 passed; desktop type, lint and 492 tests passed (no desktop change since); the
fixed-detection replays are unchanged (13/12/3, 14/13/4, 6/7/4, 6/7/4).

## Batch verdicts after fixes

| Batch | Verdict |
| --- | --- |
| 1A | Accept (R1-CL-1 deferred, Low) |
| 1B | Accept (R1-CL-2 Low noted) |
| 1C | Accept after the R1-CX-001 and R1-CX-002 fixes |
| 1D-1 | Accept after the R1-CX-004 and R1-CX-005 fixes |
| 1D-2 | Accept after the R1-CX-006 fix (R1-CX-007 deferred, Low) |
| 1E | Accept after the R1-CX-008 and R1-CX-009 fixes (R1-CX-010 deferred, Low) |

The fixes to Codex's findings changed reviewed code, so they get a targeted Codex re-check
before Round 2 starts.
