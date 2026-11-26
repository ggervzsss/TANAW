# Consolidated Findings (draft for peer challenge)

Inputs: `02-claude-independent-audit.md` (CL-, 12 findings) and
`03-codex-independent-audit.md` (CX-, 22 findings). Both were written
independently against `ff2ef017`. Claude validated each CX finding against the
code; the verdicts below are Claude's and are open to challenge by Codex in
`06-plan-review.md`.

## Overlap

The two audits barely overlap. Codex concentrated on lifecycle and data
correctness; Claude concentrated on measured performance.

| Shared theme | Claude | Codex | Merged as |
| --- | --- | --- | --- |
| Capture and preview work at decoded rate | CL-ML-003 (measured) | CX-ML-013 | F-PERF-2 |
| Global inference lock, no fairness | CL-ML-010 | CX-ML-009 | F-PERF-5 |
| Models resident per camera | CL-ML-002 (measured) | CX-ML-012 | F-PERF-3 |
| Supervisor error and rebind state | CL-DT-001 | CX-DT-004 | F-REL-3 |
| Unlabeled ground truth | CL-ML-009 | CX-ML-011 (part) | F-EVID-1 |

## Claude's validation of Codex findings

| ID | Codex severity | Verdict | Validated severity | Evidence checked |
| --- | --- | --- | --- | --- |
| CX-ML-001 | High | Confirmed | High | `pipeline_manager.py:289-338`: the requested start path holds no lifecycle lock, captures the enterprise, then inserts and binds the pipeline without rechecking the generation. A later same-ID start reuses it (`existing is not None`). `use_establishment_registry` attaches the *current* registry while the stores keep the old scope. |
| CX-INT-001 | High | Confirmed | High | `local-backup.ts:219-238`: a lost PUT response throws without recording the revision. The next upload gets a 409, then `reconciled=false`. Reconcile restores the device's own upload (`revision !== expected`). `local_backup_repository.py:262-283` merges it additively into today's unfinalized row (`restored_day.py:26-45`). |
| CX-ML-002 | High | **Rejected as a defect** | n/a (documented design) | The additive formula is the documented counting model (README "Live occupancy is that balance plus the people inside every Open Space area"). The product owner's standing decision is per-mode counting with no coverage roles or overlap handling. Keep as a documentation note: cameras must watch different places. |
| CX-DT-001 | High | Confirmed | High | `ml-service-supervisor.ts:273-294`: `followCountingChanges` has no case for `PATCH /camera/{id}/counting-config`. Resume sends `intent.payload` (`:256`) with the pre-edit lines. |
| CX-DT-002 | High | Confirmed | High | `:241` snapshots intents before `await Promise.all` (`:244`). A Stop completing in that window leaves the stale intent in the loop. A successful resume Start re-persists intent (`:570-572`). |
| CX-ML-003 | High | Confirmed | Medium | `yolo_detector.py:347-374` only walks lower profiles with the same requested runtime, so a broken OpenVINO stack re-selects OpenVINO, and Emergency has no fallback. Impact is total loss of counting, but only on hosts with a broken accelerator stack. |
| CX-ML-005 | Medium | Confirmed | Medium | `establishment_repository.py:261-270` counts only `identity_confidence='high'`. Reports add degraded units (`:295-306`). |
| CX-INT-003 | Medium | Confirmed | Medium, **deferred** | A health-only check-in needs a backend telemetry contract change with null measurements. Cross-component; needs the user's approval. |
| CX-DT-004 | Medium | Confirmed | Medium | `:315-327`: one rebind attempt; resume requires a bound enterprise. |
| CX-ML-006 | Medium | Confirmed | Low | Door writes use `datetime.now(UTC)` (`camera_manager.py:2186`). The skew is the processing delay (typically under 2 s), so it only matters across midnight or the hour while processing lags. |
| CX-ML-004 | Medium | Confirmed | Low | Fingerprint used as operation identity (`pipeline_manager.py:233-283`). The final state is correct in the reproduction. |
| CX-ML-007 | Medium | Confirmed | Medium | `yolo_detector.py:272-292` times lock wait plus inference. Needed to measure F-PERF-5 and to drive a low-FPS warning. |
| CX-ML-008 | Medium | Confirmed | Medium | `camera_manager.py:350-355` sets `_effective_profile` and ReID before `warmup()` (`:399-401`), which can change the detector profile. |
| CX-ML-009 | Medium | Confirmed hypothesis | Medium | Same as CL-ML-010. |
| CX-ML-010 | Medium | Confirmed | Medium, **needs approval** | Disclosing evidence coverage changes report presentation; reporting semantics need the user's approval. |
| CX-ML-011 | Medium | Confirmed | Low, deferred | Evaluator design choice. A paced harness is new tooling. |
| CX-ML-013 | Medium | Confirmed | Medium | Same as CL-ML-003, plus per-connection raw JPEG encode. |
| CX-DT-003 | Medium | Confirmed from source | Medium | `OpenSpaceOverlay.tsx`: no keyboard path to add a vertex. |
| CX-INT-002 | Medium | Confirmed | Low | `local_data_store.py:726-733`: `synced_at` only feeds a pending-events counter (`:308`). Telemetry uploads aggregates, so no data is lost. |
| CX-ML-012 | Low | Confirmed | Low, deferred | Trade-off against restart latency. Covered partly by F-PERF-3. |
| CX-ML-014 | Low | Confirmed | Low, deferred | Changing the effective threshold changes tracking behaviour. Document it instead. |
| CX-INT-004 | Low | Confirmed | Low | Retry scan limits before filtering. |

## Codex has not yet validated Claude's findings

CL-ML-001 (High, measured), CL-ML-006 (Medium, confirmed defect), CL-ML-002,
CL-ML-003 and CL-ML-004 (measured). Codex's report does not cover the 1 Hz
inline day rebuild (it describes the loop as rebuilding "dirty days") or the
non-resetting per-camera Entry and Exit tiles.

## Merged list for planning

| Merged ID | Sources | Severity | Category |
| --- | --- | --- | --- |
| F-DATA-1 | CX-INT-001 | High | Data integrity: backup self-merge doubles today |
| F-DATA-2 | CX-ML-001, CX-ML-004 | High | Establishment isolation: stale start scope; start operation identity |
| F-REL-1 | CX-DT-001 | High | Resume uses stale tripwires |
| F-REL-2 | CX-DT-002 | High | Resume overrides operator Stop |
| F-REL-3 | CX-DT-004, CL-DT-001 | Medium | Rebind retry; stale error blocks resume |
| F-REL-4 | CX-ML-003, CX-ML-008 | Medium | Detector runtime fallback and one effective profile |
| F-COR-1 | CL-ML-006 | Medium | Per-camera Entry / Exit not daily |
| F-COR-2 | CX-ML-005 | Medium | Open Space card excludes degraded visitors |
| F-COR-3 | CX-ML-006 | Low | Door events dated at write time |
| F-COR-4 | CX-INT-004 | Low | Retry scan misses old pending reports |
| F-PERF-1 | CL-ML-001 | High | 1 Hz day rebuild under write lock |
| F-PERF-2 | CL-ML-003, CX-ML-013 | Medium | Capture converts every frame; per-connection raw JPEG |
| F-PERF-3 | CL-ML-002, CX-ML-012 | Medium | Duplicate ReID sessions per camera |
| F-PERF-4 | CL-ML-004, CX-ML-007 | Medium | Telemetry mixes lock wait and inference; no low-FPS warning |
| F-PERF-5 | CL-ML-010, CX-ML-009 | Medium | Inference fairness (measure first) |
| F-PERF-6 | CL-ML-007 | Low | Per-poll filesystem availability scans |
| F-UX-1 | CX-DT-003 | Medium | Keyboard polygon creation |
| F-EVID-1 | CL-ML-009, CX-ML-011 | Info (blocking) | No labeled ground truth |

Deferred or needing approval: CX-ML-002 (rejected, documented design),
CX-ML-010 (report presentation), CX-INT-003 (backend contract), CX-INT-002,
CX-ML-011, CX-ML-012, CX-ML-014, CL-ML-005 (re-measure after F-PERF-1),
CL-ML-008 (negligible), CL-SEC-001 (development only; add a warning log).
