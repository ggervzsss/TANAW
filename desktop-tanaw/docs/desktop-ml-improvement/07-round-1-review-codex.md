# Independent Round 1 implementation review

Reviewed batches 1C, 1D-1, 1D-2 and 1E on `ml-service-improvements` against `ff2ef017`, using the acceptance criteria in [the implementation plan](05-implementation-plan.md) and items 3–6 of [the plan review](06-plan-review.md).

| Batch | Verdict | Basis |
| --- | --- | --- |
| 1C | Rework | Publication and operation identity address the original reproductions. The real camera can still write after cancellation, and a Stop in progress can take down a later accepted Start. |
| 1D-1 | Accept with fixes | The day and report visitor units are correct for the covered single-mode cases. Availability, mode attribution and polling need fixes. |
| 1D-2 | Accept with fixes | Same-profile runtime recovery and final profile settings are in place. Exhaustion must clear the failed model, and fallback must honor multiple supported assets. |
| 1E | Accept with fixes | The counter and core event writes use frame timing. Capture needs to carry the actual UTC instant, and both ledger date and occupancy consumers need consistent semantics. |

## Findings

Paths under `app/` and `tests/` are relative to `desktop-tanaw/ml-service`.

1. **R1-CX-001 · High · A canceled startup still mutates and persists camera state.** [`camera_manager.py:312`](../../ml-service/app/camera/camera_manager.py#L312), [`camera_manager.py:340`](../../ml-service/app/camera/camera_manager.py#L340), [`camera_manager.py:409`](../../ml-service/app/camera/camera_manager.py#L409), [`camera_manager.py:496`](../../ml-service/app/camera/camera_manager.py#L496), [`pipeline_manager.py:396`](../../ml-service/app/camera/pipeline_manager.py#L396).

   The registry fences publication and final activation. Between them, the real camera calls Stop, restores the counter, finalizes pending ledger entries and persists `starting` before its first ownership check. Both failure handlers persist `failed` without checking ownership, and the cancellation helper itself persists `stopped` even on a closed pipeline. With a real manager and a blocked failing stream probe, I stopped the camera, observed `stopped`, released the probe and observed `failed`. Rebinding while that probe is blocked lets the same callback write to the retired establishment after its pipeline has closed. The same gap exists for an in-flight warmup failure. The registry's failure cleanup also checks pipeline identity alone, while a newer request can own the same retained pipeline.

   Check ownership under the camera lock before startup state or database mutations and after each out-of-lock probe and warmup, on both result branches. Leave cancellation state to the action that revoked ownership and guard registry failure cleanup with the operation and generation. A real manager with stubbed stream and model barriers should assert the persisted state and ledger writes in both establishments.

2. **R1-CX-002 · Medium · Stop and Stop All can stop a newer accepted Start.** [`pipeline_manager.py:233`](../../ml-service/app/camera/pipeline_manager.py#L233), [`pipeline_manager.py:441`](../../ml-service/app/camera/pipeline_manager.py#L441), [`pipeline_manager.py:481`](../../ml-service/app/camera/pipeline_manager.py#L481).

   Stop removes the pending operation and releases the registry lock before stopping the pipeline. Start admission bypasses the lifecycle lock and can publish an operation on that same pipeline in the gap. For a stopped retained pipeline, the newer operation can finish before the earlier Stop makes its call, leaving the newer accepted Start stopped and its fingerprint removed. Stop All has the same gap and clears every fingerprint afterwards, including a concurrent completion on a camera absent from its initial snapshot. The existing same-ID regression starts again after Stop returns. The synchronous registry entry point also waits for the camera startup lock while holding the lifecycle lock, which makes it wait behind an async probe and block reporting or Stop if that entry point is used.

   Give admission and lifecycle operations an explicit order per affected camera. Defer activation during Stop cleanup or detach the exact pipeline the Stop owns, and clear only the fingerprint it owns. Keep lifecycle locks out of waits for startup work. Place Start inside the Stop and Stop All barriers in the regression test.

3. **R1-CX-003 · Medium · Doorway measurements show zero before evidence.** [`establishment_repository.py:163`](../../ml-service/app/storage/repositories/establishment_repository.py#L163), [`camera_manager.py:650`](../../ml-service/app/camera/camera_manager.py#L650), [`CameraLiveMetrics.tsx:20`](../../src/features/camera/components/CameraLiveMetrics.tsx#L20).

   `daily_movements` exposes measurement availability, but the new query discards it and always returns integer movements. A scoped, configured manager with no observations reports Entry and Exit as zero. Once the renderer's runtime is ready, these values appear for a starting or preview-only camera with no prior evidence. Conversely, a real processed zero-person interval is valid evidence for zero, even without crossing rows. Today's restored source values and observed movements can remain available when the camera stops.

   Return nullable movement values with a per-camera evidence rule based on qualified movements, restored movement evidence or valid analytics coverage for today. Exercise unset-up, preview-only, measured zero, stopped and same-day restart states through the endpoint that feeds the tiles.

4. **R1-CX-004 · Medium · A camera changed from Doorway to Open Space can count earlier doorway visitors in its zone.** [`establishment_repository.py:137`](../../ml-service/app/storage/repositories/establishment_repository.py#L137), [`establishment_repository.py:316`](../../ml-service/app/storage/repositories/establishment_repository.py#L316), [`camera_manager.py:1565`](../../ml-service/app/camera/camera_manager.py#L1565), [`CameraLiveMetrics.tsx:40`](../../src/features/camera/components/CameraLiveMetrics.tsx#L40).

   Changing a profile's analysis mode is supported and retains the camera ID. The estimate attributes every qualified non-exit row for that ID and day to the selected tile, regardless of the row's mode. In particular, the new degraded-unit support makes earlier unidentified doorway entries show up as visitors observed in a newly configured Open Space zone. The inverse can also change the doorway estimate when that camera previously ran in Open Space mode.

   Filter the tile's attributable observations by measurement mode and keep the confirmed identity set day-wide. Include the mode in the cache key if one method serves both queries. Add a same-ID mode-change regression and keep the establishment report's source-breakdown semantics intact.

5. **R1-CX-005 · Medium · Polling rebuilds full-day figures per camera after unrelated writes.** [`establishment_repository.py:132`](../../ml-service/app/storage/repositories/establishment_repository.py#L132), [`local_database.py:48`](../../ml-service/app/storage/local_database.py#L48), [`camera_manager.py:722`](../../ml-service/app/camera/camera_manager.py#L722), [`pipeline_manager.py:757`](../../ml-service/app/camera/pipeline_manager.py#L757).

   After each committed checkpoint, each camera's cache misses. It reads all its qualified rows, reloads the establishment's confirmed ID set and replays every movement through `daily_movements`. The websocket reconstructs camera state every 200 ms while active. Its path calls `counts()` three times per camera, including once through `session()` with the camera lock held. The three SELECTs have no shared read transaction, so a write between them can also produce a mixed observation and identity snapshot. Concurrent misses can duplicate the scan. A four-camera probe over 10,000 qualified rows took a median 1,960 ms after invalidation and 0.031 ms with a warm cache. This was the repository query alone on a host running other review workloads.

   Share day-wide identity evidence across camera queries, use a single consistent SQL snapshot and keep the full-day scan outside the camera lock. Aggregate just the movement columns or use the same movement predicate without rebuilding balance when only volume is needed. Establish a measured full polling budget during writes and avoid invalidating identity and movement results solely for an occupancy checkpoint if feasible.

6. **R1-CX-006 · Medium · An exhausted warmup can reuse its failed detector on the next Start.** [`yolo_detector.py:128`](../../ml-service/app/detection/yolo_detector.py#L128), [`yolo_detector.py:212`](../../ml-service/app/detection/yolo_detector.py#L212), [`yolo_detector.py:358`](../../ml-service/app/detection/yolo_detector.py#L358).

   `_load_model` stores the YOLO instance before the prediction warmup. If the last candidate throws during prediction, fallback returns before clearing that instance. A subsequent configure clears the attempted pairs, but retains the model when the selection is identical. With a single Emergency CPU asset and a stubbed YOLO constructor, the first predictor failed permanently and the second constructor would have succeeded. Both starts failed and the constructor was called once.

   Clear the failed model even when no replacement candidate exists. Test exhaustion followed by a real configure and warmup through the model cache, with the stub failure during prediction and a successful second constructor.

7. **R1-CX-007 · Medium · Runtime fallback can skip a second usable asset on the same runtime.** [`detector_selection.py:143`](../../ml-service/app/detection/detector_selection.py#L143), [`detector_selection.py:297`](../../ml-service/app/detection/detector_selection.py#L297), [`yolo_detector.py:174`](../../ml-service/app/detection/yolo_detector.py#L174).

   The resolver supports both a size-specific and a generic OpenVINO export for one profile. It picks the first existing path and excludes the whole runtime when that path fails. A corrupt size-specific directory can therefore send a camera to CPU or fail startup even when the generic OpenVINO export is usable. Loading resolves the path again, so it has no way to honor selection of that second asset.

   Use the selected model path for loading and track failures by profile, runtime and resolved asset. Base the retry bound on the available candidates. Test two OpenVINO exports with a failure in the first, including a host without usable CPU weights.

8. **R1-CX-008 · Medium · The pipeline estimates receipt UTC at processing time.** [`capture_worker.py:44`](../../ml-service/app/camera/capture_worker.py#L44), [`camera_manager.py:994`](../../ml-service/app/camera/camera_manager.py#L994), [`camera_manager.py:1043`](../../ml-service/app/camera/camera_manager.py#L1043).

   The capture worker calls `read()`, resizes, then publishes. The raw slot records monotonic time after entering the camera lock. A camera-lock stall can move publication across a business or hour boundary even when decode already finished. At processing start, the service estimates UTC by subtracting monotonic age from the current wall clock. A wall-clock correction between receipt and dispatch shifts the saved crossing as well. The new tests inject an already-correct UTC instant at the persistence helpers, so neither failure is covered.

   Sample both clocks immediately after a successful decode and carry the pair with the frame ID and generation. Use capture monotonic time for crossing continuity and processing time for ReID deadlines. Test the actual processing path with an injected publication delay and a paired-line sequence with variable inference delay.

9. **R1-CX-009 · Medium · A crossing can carry two business dates in the same ledger row.** [`camera_manager.py:1984`](../../ml-service/app/camera/camera_manager.py#L1984), [`camera_manager.py:2010`](../../ml-service/app/camera/camera_manager.py#L2010), [`camera_manager.py:2227`](../../ml-service/app/camera/camera_manager.py#L2227).

   The `entry_only` and ReID-off paths build the ledger's visitor fields from the current business date, even when the recorded instant and establishment observation use the frame date. I persisted an `entry_only` crossing with frame time 23:59:58 Manila on November 9. SQLite stored November 9 in `recorded_at` and the processing day's date in `payload_json.business_date`. The degraded fallback during pending settlement has the same source of truth problem when no establishment decision is available.

   Derive crossing metadata and all ledger payload dates from the recorded crossing instant in one place, including degraded decisions, and preserve that date when updating identity fields. Assert both persisted dates and the establishment hourly movement for entry-only, ReID-off and delayed identification.

10. **R1-CX-010 · Low · Legacy occupancy snapshots use write order while their timestamps now use receipt order.** [`session_store.py:39`](../../ml-service/app/storage/session_store.py#L39), [`occupancy_event_repository.py:31`](../../ml-service/app/storage/repositories/occupancy_event_repository.py#L31), [`local_data_store.py:409`](../../ml-service/app/storage/local_data_store.py#L409).

    An older entry from a slow camera can commit after a later exit from another camera. The ledger clamps the exit at zero and then stores occupancy one after the entry. The legacy history sorts those snapshots by receipt time, so they now appear attached to an event sequence whose chronological final occupancy is zero. A delayed event can also move the singleton's `updated_at` backwards. Establishment Reports derive movement from observations and replay their own sequence.

    Keep state-update time distinct from event time. Use receipt-ordered movements, including corrections, for an event-time history, or retain write-time semantics for legacy snapshot consumers. Cover two cameras committing in reverse order around an hourly boundary.

## Original finding resolution

| Finding | Resolution | Evidence |
| --- | --- | --- |
| CX-ML-001 | Partially resolved | A new pipeline captures one registry and generation and cannot publish under a later establishment. The cross-establishment pipeline reuse path is closed. A canceled retained pipeline can still persist after its scope retires (R1-CX-001). |
| CX-ML-004 | Resolved for the reported reproduction | Stop followed by an identical Start gets distinct ownership and the old worker cannot clear the new pending request. The overlapping Stop race is separate (R1-CX-002). |
| CX-ML-005 | Resolved for the reported reproduction | A single Open Space camera includes degraded physical tracks and recognizes identities confirmed elsewhere, matching the tested establishment total. Same-ID mode changes still need isolation (R1-CX-004). |
| CX-ML-003 | Partially resolved | Emergency OpenVINO can recover to CPU, and demotion follows same-profile runtime attempts. Repeated starts and fallback between assets are incomplete (R1-CX-006 and R1-CX-007). |
| CX-ML-008 | Resolved | Capture width, default ReID, target FPS, tripwire frame settings and sampling cadence follow the final detector profile before activation. |
| CX-ML-006 | Partially resolved | Doorway counters use capture monotonic time, and the ordinary ledger and establishment event use the frame-derived instant. Receipt UTC, degraded dates and legacy chronology still need work (R1-CX-008 through R1-CX-010). |
| CL-ML-006 | Partially resolved | The Today labels and Manila-day movement totals are in place, including restored per-camera movements. A zero before evidence still looks like a measurement (R1-CX-003). |

## Acceptance coverage

- **1C.** The construction/rebind, Stop followed by identical Start and deletion-during-construction tests exercise baseline defects. The stopped-only test exercises pre-existing cancellation and the retained-pipeline test simulates its scope mismatch by writing an implementation detail. The summary-worker barrier starts callers together and leaves the timing of the internal read to scheduling, so the baseline can pass it. Add deterministic barriers around publication and real-camera startup state mutations. Include Stop All, a context disposal or shutdown, stale failure cleanup and a valid replacement requested before the stale worker returns. The ML registry has no standalone unbind endpoint. Existing startup activation keeps the cancellation callback lock-free, and I found no new registry/camera lock inversion on that path. An unused UUID plus object identity is redundant. A single operation token can carry the scope snapshot and ownership.
- **1D-1.** The day and restore tests exercise the new repository API. The open-space degraded and cross-camera cases fail under the baseline's confirmed-only query, and the seeded session-counter and Today-label assertions exercise visible baseline differences. Add end-to-end unit coverage of midnight rollover and restart on the manager, as well as readiness and mixed-mode cases. Compare a freshly rebuilt report's source movements after a restore. The exit-only contract is useful regression coverage even though the old doorway estimate already excluded exits.
- **1D-2.** The core recovery and demotion assertions distinguish the new fallback order. The explicit CPU test preserves a baseline behavior. The repeated-start test forces `_warmed_up=False` and stubs away the real model cache, which masks R1-CX-006. The camera adoption test checks the derived profile before activation and uses a helper call for width. Add actual cadence, TTL, preview-only and explicit overrides. Existing selection tests cover some missing-asset and explicit runtime cases. Accelerator failure tests here use stubs, so Windows and CUDA execution remain unverified.
- **1E.** Both new tests fail against the old helper signatures. They prove that an injected instant reaches storage. Frame capture, variable paired-line delays and hourly reporting still need coverage. The pending test forces settlement with no embedding and exercises the unresolved case. Extend it with evidence and verify one movement on the original day and one ledger row. Existing reconnect tests cover generation rejection and resetting a partial crossing. Exercise that path with the new timestamp pair.
- **1E cutoff decision.** I agree with retaining late doorway frames from the current generation. Delayed inference can still produce a valid crossing, and a fixed age cutoff can suppress sustained counting under contention. A disconnected generation must remain ineligible. The checked-in plan explicitly calls for a five-second cutoff, so record this as an acceptance change and cover both a late current-generation crossing and an old-generation frame in the same test group.

## Verification

- Scoped pytest run passed all 21 cases across the four new files.
- Camera Monitoring component Vitest run passed all 20 cases.
- The scoped tracked diff passed `git diff --check`.
- Standalone probes reproduced canceled-probe state mutation, pre-evidence zeros, a mismatched ledger business date and failed-model reuse. The startup and date probes exercised the real camera and store with stubbed inference.

- The 10,000-row polling probe distributed qualified observations with distinct high-confidence IDs across four cameras. Twelve iterations timed all four repository calls after a committed no-op update and again at the same version. Median wall time was 1,960 ms invalidated and 0.031 ms cached. These are synthetic, query-only measurements under concurrent host load. Full websocket latency remains unmeasured.
- The four documented Balanced replay totals matched the baseline. I independently ran both Dense Doorway cases and verified both Controlled Occlusion summaries from the implementation run, including the cache-reuse flag, sample FPS and ReID mode. The replay harness directly feeds a counter and therefore leaves the live capture path to separate tests.

| Clip | ReID | Entries | Exits | Final occupancy |
| --- | --- | ---: | ---: | ---: |
| Dense Doorway (3 FPS) | Off | 13 | 12 | 3 |
| Dense Doorway (3 FPS) | Fast | 14 | 13 | 4 |
| Controlled Occlusion (5 FPS) | Off | 6 | 7 | 4 |
| Controlled Occlusion (5 FPS) | Fast | 6 | 7 | 4 |
