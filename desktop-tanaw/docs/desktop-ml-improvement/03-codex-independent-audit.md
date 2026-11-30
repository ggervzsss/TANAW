# TANAW Enterprise Desktop independent audit

## Executive summary

TANAW’s camera service can associate a queued start with the previous establishment after an account switch. Camera recovery can also reapply an old tripwire or restart a camera the operator just stopped. An interrupted cloud backup acknowledgement can make a desktop add its own counts back into the same business day. These faults affect establishment isolation, unattended monitoring and the integrity of submitted totals.

The live occupancy formula adds doorway balance and each camera’s zone presence. It can count the same people twice in a mixed or overlapping installation even when the same-day visitor gallery deduplicates them correctly. A detector startup failure also skips the usable CPU runtime for the current profile. Address the data and lifecycle defects before changing model sizes, thresholds or runtimes.

The audit used baseline ff2ef017c1e8235fb2dc54e5b326935706d5c3a2 on ml-service-improvements. The focused suites passed 73 Python tests and 4 Python subtests plus 35 desktop unit tests. Synthetic checks reproduced the camera-start race and same-device backup duplication. CPU model checks validated the two ReID and demographic-head pairs. Sustained performance, field accuracy and packaged execution remain unverified.

| ID | Severity | Classification | Title | Confidence |
| --- | --- | --- | --- | --- |
| CX-ML-001 | High | Confirmed security or reliability issue | A stale start can bind the next camera run to the previous establishment | High |
| CX-INT-001 | High | Confirmed defect | A lost backup acknowledgement can double the current day | High |
| CX-ML-002 | High | Confirmed defect | Mixed or overlapping camera coverage double-counts live occupancy | High |
| CX-DT-001 | High | Confirmed defect | Automatic recovery reuses pre-edit tripwires | High |
| CX-DT-002 | High | Confirmed security or reliability issue | Automatic resume can override an operator’s Stop | High |
| CX-ML-003 | High | Confirmed security or reliability issue | Detector failure skips same-profile CPU fallback | High |
| CX-ML-005 | Medium | Confirmed defect | Open Space reports more estimated visitors than its camera card | High |
| CX-INT-003 | Medium | Confirmed defect | ML outages prevent a healthy desktop from reporting a check-in | High |
| CX-DT-004 | Medium | Confirmed security or reliability issue | A failed post-crash rebind receives no automatic retry | High |
| CX-ML-006 | Medium | Confirmed defect | Doorway events use processing time for their business date | High |
| CX-ML-004 | Medium | Confirmed security or reliability issue | Identical start requests can reclaim a cancelled operation | High |
| CX-ML-007 | Medium | Confirmed defect | Inference telemetry combines queue wait, warmup and live work | High |
| CX-ML-008 | Medium | Confirmed defect | A fallback detector can keep the previous profile’s ReID and capture settings | High |
| CX-ML-009 | Medium | Optimization hypothesis | Process-wide inference serialization limits scheduling options | High for serialization, medium for expected gains |
| CX-ML-010 | Medium | Confirmed defect | Reports hide how much of the demographic split comes from missing evidence | High |
| CX-ML-011 | Medium | Maintainability improvement | Evaluation replay bypasses live ReID backpressure | High |
| CX-ML-013 | Medium | Optimization hypothesis | Capture and preview repeat work at the decoded frame rate | High for work performed, medium for expected gains |
| CX-DT-003 | Medium | Confirmed defect | Open Space vertices can only be created with a pointer | High from source |
| CX-INT-002 | Medium | Confirmed defect | Telemetry acknowledges rows outside the uploaded snapshot and scope | High |
| CX-ML-012 | Low | Optimization hypothesis | Stopped cameras keep resident model and worker resources | High for retention, medium for impact |
| CX-ML-014 | Low | Confirmed defect | Most supported tracking-confidence settings have identical effect | High |
| CX-INT-004 | Low | Confirmed defect | A long report history can hide undelivered submissions from retries | High for mechanics |

**Severity totals** · Critical 0 · High 6 · Medium 13 · Low 3 · Informational 0.

## Environment and execution paths

- **Baseline and structure.** The worktree is /home/ggervzsss/Projects/TANAW-ml-service-improvements. Electron main owns window, tray, safe storage, the service child and loopback proxies. Preload exposes named IPC calls and ref-counts local event listeners. React views are feature-scoped and route-lazy. The Python FastAPI service owns capture, detection, track state, establishment aggregation and SQLite. PostgreSQL, authenticated enterprise contracts and realtime events serve the central portal. The repository root standards, design guide, setup notes, desktop README, package manifests and CI configuration informed this audit. [Desktop README](../../README.md) · [Desktop main](../../electron/main.ts#L82) · [Preload](../../electron/preload.ts#L28) · [View modules](../../src/app/router/enterprise-view-modules.ts#L18) · [CI](../../../.github/workflows/pr-checks.yml#L49)
- **Host.** Linux Mint 22.3 x86_64, kernel 7.0.0-43-generic, i7-7600U at 2.80 GHz with 2 physical cores and 4 logical CPUs, Intel HD 620, 15 GiB RAM reported by free and 2 GiB swap. The capability probe reported 15,880 MiB system memory and no CUDA. OpenVINO enumerated CPU only. Node 24.22.3, uv 0.11.17, Python 3.14.5, PyTorch 2.13.0+cpu, torchvision 0.28.0+cpu, OpenVINO 2026.2.0, ONNX Runtime 1.26.0, OpenCV 4.13.0.92, Ultralytics 8.4.60, NumPy 2.4.6 and FastAPI 0.136.3. The desktop manifest requires Node 22.12+ and uses Electron 42.
- **Camera acquisition and scheduling.** The connection test ranks eligible brand streams. Start probes the selected RTSP URL, releases the probe and opens the URL again in a dedicated capture thread. FFmpeg uses TCP with configured open/read limits. Capture writes a single latest-frame slot under a condition. Per-camera processing takes the newest slot, runs YOLO then tracking and counting, and publishes frame-age/skipped-frame counters. Reconnect invalidates the frame generation and clears motion tracking when a new generation is processed. Reader, processor, encoder, and two bounded ReID input workers have independent lifecycles. The default configured and concurrent camera limits are both six and do not use host capacity. [Stream selection](../../ml-service/app/camera/stream_candidates.py) · [RTSP reader](../../ml-service/app/camera/stream_reader.py#L20) · [Capture worker](../../ml-service/app/camera/capture_worker.py#L34) · [Processing loop](../../ml-service/app/camera/camera_manager.py#L974) · [Capacity](../../ml-service/app/camera/pipeline_manager.py#L39)
- **Inference and identity.** YOLO11n/s/m exists as PyTorch weights and size-specific OpenVINO exports. The active detector is PyTorch CPU/CUDA or OpenVINO initialized with CPU. CUDA uses FP16. TensorRT and DirectML are capability flags with no selectable detector implementation. Linux pins CPU torch and torchvision, including when NVIDIA hardware is installed. Windows pins the CUDA 12.8 wheel index and can select CPU at runtime. The package provisions plain ONNX Runtime. Actual ReID on this host used CPUExecutionProvider with one intra-op thread per session. ByteTrack and BoT-SORT use persistent per-camera state. BoT-SORT’s built-in appearance and camera motion compensation are disabled. Separate TANAW fast and quality OSNet embeddings handle visitor identity with quality thresholds, bounded crop queues, consensus, provisional identities, and establishment-wide same-day matching. Quality buffers stop at two accepted samples. Physical counting and appearance identity use separate resolvers. [Dependencies](../../ml-service/pyproject.toml#L20) · [Detector execution](../../ml-service/app/detection/yolo_detector.py#L163) · [BoT-SORT config](../../ml-service/app/detection/tracker_configs/botsort.yaml#L1) · [ReID providers](../../ml-service/app/reid/person_reid.py#L173) · [Processing manager](../../ml-service/app/camera/camera_manager.py#L130) · [Identity settlement](../../ml-service/app/identity/establishment_registry.py#L398)
- **Counting and persistence.** Doorway processing applies the rectangular ROI and confidence before a paired finite-line crossing state machine with hysteresis, direction history, minimum track age and cooldown. One SQLite transaction covers the camera event and establishment observation. Daily door balance starts at zero in Asia/Manila and floors at zero as events arrive. Open Space tests tracking points against a normalized polygon, confirms presence over multiple observations and retains temporary misses for visit continuity. Its published presence uses freshly observed, confirmed tracks. A dwell-qualified visit contributes to reports through the shared identity registry. The one-second summary worker snapshots occupancy and rebuilds dirty days. Local SQLite scopes paths by enterprise, uses WAL initialization, foreign keys, short-lived connections and nested immediate write transactions. Expiring identities and observations have cleanup, and daily establishment summaries have 180-day retention. [Tripwire state](../../ml-service/app/counting/tripwire_counter.py#L91) · [Visit state](../../ml-service/app/analytics/open_space.py#L96) · [Atomic doorway write](../../ml-service/app/camera/camera_manager.py#L2130) · [SQLite policy](../../ml-service/app/storage/local_database.py#L23) · [Summary loop](../../ml-service/app/camera/pipeline_manager.py#L479) · [Retention](../../ml-service/app/storage/repositories/establishment_repository.py#L650)
- **Desktop and central integration.** The packaged renderer uses an isolated, sandboxed preload, navigation restrictions and an allowlisted JSON proxy. Camera credentials and session records use safeStorage. Linux plaintext keyring fallback is rejected. Service access uses a loopback token from Electron in managed mode, and FastAPI has HTTP and WebSocket checks. The renderer receives live state through an authenticated main-process WebSocket, while raw JPEGs use the app protocol. Dashboard and reports read SQLite-derived endpoints. Telemetry ingests under the authenticated profile. Report submission freezes the report snapshot locally and queues it before upload. The backend compares the establishment of the counting snapshot, uses scoped idempotency claims and handles intake/review. The backup uses a server-side revision check and a transactional local merge. The web portal consumes map, reporting and alert contracts and uses realtime events to invalidate relevant query caches. [Window security](../../electron/application-windows.ts#L140) · [Safe storage](../../electron/stores/secure-json-store.ts#L23) · [Local auth](../../ml-service/app/main.py#L93) · [Live proxy](../../electron/services/ml-report-live-events.ts#L84) · [Report intake](../../../backend-tanaw/app/features/reporting/intake.py#L48) · [Backend backup](../../../backend-tanaw/app/features/monitoring/backups.py#L35) · [Portal query](../../../frontend-tanaw/src/shared/services/operationalSync.ts#L69) · [Portal realtime](../../../frontend-tanaw/src/shared/realtime/eventRouter.ts#L56)
- **Operator workflows.** Source inspection covered sign-in, activation, the enterprise shell and settings routes, camera lifecycle and calibration controls, dashboard counts, report origins and upload states, notifications, tickets, profile, Developer Settings and Help Center. The desktop uses its own UI kit and retains TANAW’s Bai Jamjuree and Inter typography and civic palette. The main setup barrier found in the source is initial pointer-only polygon creation. Longer-term recovery depends on diagnosing the difference between the camera, ML service and central API, which are currently conflated in some status paths. [Routes](../../src/app/router/AppRouter.tsx#L96) · [Enterprise shell](../../src/app/layouts/EnterpriseShell.tsx#L83) · [UI kit](../../src/ui-kit/index.ts) · [Design guide](../../../DESIGN.md)
- **Packaging and tests.** PyInstaller freezes the service with tracker configs, OpenVINO native libraries and Linux timezone data. Electron Builder has Windows x64 NSIS and Linux x64 deb pipelines. Distribution validation covers renderer artifacts and runtime inputs. The Linux release verifier can run frozen CPU inference for all shipped detector formats and both ReID models. Source-level verification found no corresponding Windows CUDA deployment evidence. Unit suites cover geometry, identity, local data, backup, API, Electron supervision and renderer services. Browser and native Electron specs exercise operator workflows. Contract generation lives under backend-tanaw/scripts/contracts. [Freeze spec](../../ml-service/tanaw_ml_service.spec#L8) · [Frozen CPU verification](../../ml-service/app/runtime/verify_models.py#L14) · [Package scripts](../../package.json#L14) · [Contract tooling](../../../backend-tanaw/scripts/contracts/package.json#L6)

### Performance profile behavior

The selection probe used the installed asset paths and capability flags matching this host. Camera settings can override processing width, rate, backend and tracker through the service request. The table shows defaults before startup fallback. Rates are configuration targets.

| Profile | Detector | Default runtime order | Tracker | ReID | Width cap and target |
| --- | --- | --- | --- | --- | --- |
| Auto | Balanced with CUDA, Compatibility with OpenVINO, Emergency otherwise | Selected profile’s order | Selected profile’s tracker | Selected profile’s ReID | Host selected Compatibility/OpenVINO |
| Emergency / Low Power | YOLO11n, 480px, max 32 | OpenVINO, CPU, CUDA | ByteTrack | Fast | 640px, 7 fps |
| Compatibility | YOLO11n, 640px, max 64 | CUDA, OpenVINO, CPU | ByteTrack | Fast and quality | 640px, 9 fps |
| Balanced | YOLO11s, 640px, max 96 | CUDA, OpenVINO, CPU | BoT-SORT | Fast and quality | 960px, 12 fps |
| High Accuracy | YOLO11m, 640px, max 128 | CUDA, OpenVINO, CPU | BoT-SORT | Fast and quality | 960px, 12 fps |

Bare host CUDA and OpenVINO flags drive Auto. They give no assurance of model readiness, adequate device memory, hardware acceleration or performance at the current camera count. Package availability and source selection support keeping the existing runtimes for validation. Consider an alternate runtime, quantization, batching or GPU provider only after comparing accuracy, frame freshness, throughput and RAM/VRAM on matching scenes and target machines. The README’s separate demographic profile claim is inconsistent with the runtime table. Runtime selects the quality evidence when available in Compatibility and Balanced too. [Detector profile definitions](../../ml-service/app/detection/detector_selection.py#L53) · [Auto selection](../../ml-service/app/detection/detector_selection.py#L244) · [Camera ReID selection](../../ml-service/app/camera/runtime_math.py#L24) · [Evidence selection](../../ml-service/app/camera/camera_manager.py#L2221) · [README](../../README.md#L120)

## Detailed findings

### CX-ML-001 · A stale start can bind the next camera run to the previous establishment

- **Agent, component, severity, classification, confidence.** Agent B (Codex) · ML service camera registry and SQLite scope · High · Confirmed security or reliability issue · High.
- **Description and root cause.** A startup thread reads the enterprise and releases the registry lock before constructing and binding its pipeline. A context switch can drain the registry while it is still empty. The startup thread then publishes the old pipeline after the context generation changes. Startup cancellation prevents the first activation, but leaves the manager registered. A new start for the same numeric camera ID reuses it. Its camera store still targets the prior establishment. The shared establishment registry attachment is also selected separately from the captured scope.
- **Evidence.** In the no-database synthetic probe, a scope-a start paused in construction, the registry advanced to scope-b, and the old pipeline was published. The next valid scope-b start activated the same scope-a pipeline. The actual manager creates scoped stores in bind_enterprise and replaces the session store with the shared database only if scope matches. [Capture and publish](../../ml-service/app/camera/pipeline_manager.py#L289) · [Context switch](../../ml-service/app/camera/pipeline_manager.py#L128) · [Disposal](../../ml-service/app/camera/pipeline_manager.py#L428) · [Store binding](../../ml-service/app/camera/camera_manager.py#L258) · [Registry attachment](../../ml-service/app/camera/camera_manager.py#L203)
- **Reproduction.** Pause the startup between capturing scope A and publishing its pipeline. Bind B. Release the start, then start B’s camera with the same ID. The appendix records the synthetic outputs. No actual enterprise or footage was accessed.
- **User and operational impact.** New observations can enter the previous scope’s camera ledger and reporting can become inconsistent across the two scopes. Affects monitoring during the crossover and subsequent starts until disposal. **Performance impact.** Resource creation for stale work and potential duplicate worker lifetimes, with no wall-clock measurement.
- **Proposed solution, risks, and complexity.** Atomically publish a pipeline only if both captured scope and operation generation still match. Close rejected work outside the registry lock. Carry one captured scoped store and establishment registry together. Keep stream probing out of the global lifecycle section. Risk is introducing lock-order inversions or leaking a losing pipeline. Medium to high complexity.
- **Verification.** Barrier-based test with disposable stores for A and B. Assert that stale creation is closed, no A row appears after B starts, no B event goes to the A ledger, and a fresh B pipeline owns both stores.

### CX-INT-001 · A lost backup acknowledgement can double the current day

- **Agent, component, severity, classification, confidence.** Agent B (Codex) · Desktop cloud backup, ML SQLite restore, backend backup revisions · High · Confirmed defect · High.
- **Description and root cause.** The server commits a new revision before the desktop records the revision locally. If the response or local acknowledgement is lost, a later retry gets a 409 and reconciles the accepted revision as remote data. Reconcile compares revision numbers alone and ignores the accepted upload’s provenance. For an existing unfinalized same-day row without a restored baseline, restore adds the remote aggregates to the local aggregates.
- **Evidence.** The synthetic SQLite probe submitted the same 12-visitor, 12-entry snapshot as both the local day and the restored day. Restore returned success and persisted 24 unique visitors and 24 entries. Server revisions replace the per-enterprise backup. A same-device succeeded upload is indistinguishable from a new remote revision to the current client. [Upload and acknowledgement](../../src/features/sync/services/local-backup.ts#L219) · [Conflict retry](../../src/features/sync/services/local-backup.ts#L267) · [Reconcile](../../src/features/sync/services/local-backup.ts#L196) · [Same-day restore](../../ml-service/app/storage/repositories/local_backup_repository.py#L262) · [Additive merge](../../ml-service/app/analytics/restored_day.py#L26) · [Server CAS](../../../backend-tanaw/app/features/monitoring/backups.py#L58)
- **Reproduction.** Upload a backup during a day with observations, allow PUT to commit, then interrupt the response or local revision recording. Retry, reconcile the returned newer revision, and compare the local day before and after.
- **User and operational impact.** Duplicate visitor, movement and coverage totals can survive future rebuilds and flow into a submitted report. An ordinary timeout, app exit, or local-service restart can trigger it. **Performance impact.** Extra sync and rebuild work, unmeasured.
- **Proposed solution, risks, and complexity.** Persist a stable upload operation identity or fingerprint and use it to recognize the same still-present local data when reconciling. A true reinstall or database reset must remain eligible to restore a same-device backup. For overlapping datasets from multiple devices, explicitly preserve overlap/provenance or require one active writer. Risk is accidentally skipping a legitimate recovery when using device ID alone. High complexity across the backup contract.
- **Verification.** Cover committed-but-lost response, interrupted local revision write, same-day reinstall, overlapping devices and continued count rebuilds after recovery. Assert that recovery preserves both totals and the expected server revision.

### CX-ML-002 · Mixed or overlapping camera coverage double-counts live occupancy

- **Agent, component, severity, classification, confidence.** Agent B (Codex) · Establishment live occupancy, dashboard and telemetry · High · Confirmed defect · High.
- **Description and root cause.** Live aggregation treats each Open Space camera as a distinct physical occupancy contribution and adds the full doorway balance whenever a doorway is available. There is no overlap or containment input to that formula. The shared appearance gallery governs estimated visitors, while the live formula sums camera presence and doorway balance independently.
- **Evidence.** Five people enter through tracked doors, then appear in an interior zone. A door balance of five and an available area presence of five yields ten. Two cameras covering the same five zone occupants likewise yield ten. The sum becomes the checkpointed occupancy and the cloud current occupancy. This follows the documented additive behavior, exposing a design limitation for layouts the application presently accepts. [Contributions](../../ml-service/app/camera/pipeline_manager.py#L521) · [Final sum](../../ml-service/app/camera/pipeline_manager.py#L580) · [Historical checkpoint](../../ml-service/app/camera/pipeline_manager.py#L479) · [Cloud payload](../../src/features/sync/services/cloud-sync.ts#L107) · [LGU map](../../../backend-tanaw/app/features/monitoring/router.py#L284)
- **Reproduction.** Use two synthetic source states with occupancy five each for one shared population. Test doorway plus contained zone, overlapping zones, and genuinely disjoint zones separately.
- **User and operational impact.** Occupancy, daily peaks and busy signals can be materially inflated in valid physical layouts. Daily unique estimates can remain reasonable at the same time. **Performance impact.** Current sum is cheap. The impact is measurement correctness.
- **Proposed solution, risks, and complexity.** Define establishment occupancy sources explicitly. Allow doorway-balance coverage plus only disjoint area contributions, or group overlapping views and show their camera estimates with a partial establishment result. Treat cross-view live fusion as follow-up research requiring calibration and error measurement. Preserve the distinction between presence and deduplicated visitors. Confirm an official reporting semantics change with the user. Medium to high complexity.
- **Verification.** Ground-truth fixtures for disjoint, contained and overlapping coverage plus a two-door route. Check Dashboard, local peak, telemetry and LGU map consistently.

### CX-ML-003 · Detector failure skips same-profile CPU fallback

- **Agent, component, severity, classification, confidence.** Agent B (Codex) · ML detector selection and startup · High · Confirmed security or reliability issue · High.
- **Description and root cause.** Selection uses runtime capability flags and path existence. Once initialization begins, runtime failure tries lower model profiles only. It never tries an alternate backend for the current profile. Lower profiles may retry the same failing backend. Emergency has no lower profile. The live tracking path only switches tracker type after a BoT-SORT exception, including exceptions that may have come from inference.
- **Evidence.** The synthetic Emergency runtime failure returned False from the fallback method, even though yolo11n.pt exists. An importable OpenVINO package and present but unusable OpenVINO directory meet selection’s initial criteria. CUDA or driver issues likewise reach the same startup path. [Auto and candidate order](../../ml-service/app/detection/detector_selection.py#L244) · [Existence check](../../ml-service/app/detection/detector_selection.py#L289) · [Warmup](../../ml-service/app/detection/yolo_detector.py#L199) · [Fallback implementation](../../ml-service/app/detection/yolo_detector.py#L347) · [Live errors](../../ml-service/app/detection/yolo_detector.py#L221)
- **Reproduction.** Inject an OpenVINO compile failure for an Emergency model with an available PyTorch CPU asset. Inject a CUDA warmup error for Balanced. Assert the current behavior stops or demotes instead of trying a valid same-profile backend.
- **User and operational impact.** Reachable cameras can fail to count or unnecessarily change detector accuracy on computers with an unusable accelerator stack. **Performance impact.** Repeated warmups can delay startup. Duration and Windows failure modes are unmeasured.
- **Proposed solution, risks, and complexity.** Resolve an ordered list of profile/backend pairs. Validate the artifacts and mark failed pairs for a bounded retry window. Try the next backend before demoting the detector where appropriate. Separate tracker errors from inference runtime errors. Consider free VRAM, device compatibility and profile load for Auto. Medium complexity. Care is needed to cap extra startup time and to avoid retrying fatal media or data errors as accelerator errors.
- **Verification.** Stub load, fuse and predict failures. Verify CPU fallback, profile and tracker metadata, exhaustion, any midstream restart policy, and one-camera plus multi-camera packaged tests on supported Windows and Linux hardware.

### CX-ML-004 · Identical start requests can reclaim a cancelled operation

- **Agent, component, severity, classification, confidence.** Agent B (Codex) · ML startup cancellation · Medium · Confirmed security or reliability issue · High.
- **Description and root cause.** The pending map stores a configuration fingerprint. Stop removes it. A subsequent identical start reinstates the same value, which the first worker recognizes as its own. Its finally block can remove the newer request as well. Configuration equality and operation identity represent different facts.
- **Evidence.** In the deferred-thread probe, Start(old), Stop, Start(new) with identical fingerprints called only the old worker, and it saw itself as valid. [Pending fingerprint](../../ml-service/app/camera/pipeline_manager.py#L213) · [Ownership and cleanup](../../ml-service/app/camera/pipeline_manager.py#L255) · [Stop](../../ml-service/app/camera/pipeline_manager.py#L366)
- **Reproduction.** Delay the first startup thread until after Stop and the second identical request. Run the queued workers in order.
- **User and operational impact.** A previous operation may provide the status or result of a later start. The final desired state is running in this reproduction, so this defect alone does not demonstrate a final Stop violation. **Performance impact.** Stale startup work can delay the desired worker.
- **Proposed solution, risks, and complexity.** Give each accepted start a unique operation ID. Retain a separate fingerprint for duplicate detection. Guard activation and cleanup with the ID. Low to medium complexity. Maintain existing duplicate-click behavior.
- **Verification.** Test Start–Stop–Start with equal and unequal configurations, a stalled startup, old cleanup and cancellation during context rotation.

### CX-ML-005 · Open Space reports more estimated visitors than its camera card

- **Agent, component, severity, classification, confidence.** Agent B (Codex) · Open Space metrics and daily reports · Medium · Confirmed defect · High.
- **Description and root cause.** The zone’s Unique Visitors card uses confirmed visitor IDs only. Reports also count one degraded unit for each qualified track that never obtained an identity. Doorway cards already use an estimated count with both parts. The README and Open Space refresher claim that with one camera the count matches Reports.
- **Evidence.** For one ready Open Space camera with one dwell-qualified track and no usable embedding, SQL returns zero confirmed identities. Daily rebuild creates one degraded unit. The UI explicitly excludes uncertain identities in its tooltip but labels the result as the zone’s estimate. [Zone count source](../../ml-service/app/camera/camera_manager.py#L1503) · [Confirmed-only SQL](../../ml-service/app/storage/repositories/establishment_repository.py#L261) · [Degraded units](../../ml-service/app/storage/repositories/establishment_repository.py#L295) · [Visitor unit](../../ml-service/app/storage/repositories/establishment_repository.py#L766) · [Camera labels](../../src/features/camera/components/CameraLiveMetrics.tsx#L22) · [README](../../README.md#L44)
- **Reproduction.** Start a single configured zone with a ready ReID model, feed a qualified track with occluded or undersized crops, and compare zone count and report for that day.
- **User and operational impact.** Staff can interpret zero as no visitors and later see a larger report total for the same camera. **Performance impact.** Current and parity queries are unmeasured.
- **Proposed solution, risks, and complexity.** Reuse the establishment’s visitor-unit calculation for the camera estimate and expose the confirmed and degraded parts, or explicitly agree on a confirmed-only label and amend the documented guarantee. Preserve exclusion of provisional identities and absence of additive per-camera totals. Medium complexity.
- **Verification.** Unit and contract cases for zero, degraded-only, provisional, and confirmed-and-degraded visitors with a one-zone establishment and a multi-camera establishment.

### CX-ML-006 · Doorway events use processing time for their business date

- **Agent, component, severity, classification, confidence.** Agent B (Codex) · Doorway timing, count ledger and report periods · Medium · Confirmed defect · High.
- **Description and root cause.** The pipeline records decoded frame time and passes it to Open Space. The doorway branch drops it and uses monotonic processing time for the crossing state machine and wall time at the database write. Doorway processing also lacks Open Space’s five-second stale-frame rejection after inference.
- **Evidence.** Pause inference after reading a frame just before 00:00 Asia/Manila. Resume after midnight without reconnecting. The event time used for establishment day membership is the later time. The same choice can move an event across an hour boundary or stretch/compress a paired-line interval when compute waits vary. [Capture timestamp](../../ml-service/app/camera/camera_manager.py#L959) · [Dispatch](../../ml-service/app/camera/camera_manager.py#L1243) · [Door processing clock](../../ml-service/app/camera/camera_manager.py#L1273) · [Area stale check](../../ml-service/app/camera/camera_manager.py#L1662) · [Persistence timestamp](../../ml-service/app/camera/camera_manager.py#L2182)
- **Reproduction.** Supply decoded timestamps around a Philippine business-day boundary and hold detector completion across that boundary. Compare the ledger and establishment rollup to the actual frame sequence.
- **User and operational impact.** Delayed events can affect the wrong day or hour and may shift delivered figures at report boundaries. **Performance impact.** Mature-frame rejection may reduce useless inference or late writes. No delay distribution was measured.
- **Proposed solution, risks, and complexity.** Carry monotonic and stable UTC observation timestamps together through both modes. Use observation time for counting semantics and keep processing time for scheduling, age and queue expiry. Enforce a documented stale-frame policy. Medium complexity. Device clock jumps and events near reconnect need an explicit policy.
- **Verification.** Inject controlled capture/processing time skew, midnight, hour boundaries and reconnection. Assert physical crossing order, persisted time, daily balance and report periods.

### CX-ML-007 · Inference telemetry combines queue wait, warmup and live work

- **Agent, component, severity, classification, confidence.** Agent B (Codex) · Detector timing and health telemetry · Medium · Confirmed defect · High.
- **Description and root cause.** The inference clock starts before taking the process-wide inference lock and stops after model.track. That metric includes scheduling wait, preprocessing, detection and tracker work. Warmup predictions also enter the same samples whenever warmup runs after the last reset. Current processing-frame age stops at processing start and does not measure capture-to-count or capture-to-display.
- **Evidence.** The wrapper records elapsed time around the whole lock and model call. Three blank warmup calls write to the same telemetry deque. Normal initial startup clears these samples during reset, an important detail when interpreting an observed series. [Timing](../../ml-service/app/detection/yolo_detector.py#L271) · [Warmup sampling](../../ml-service/app/detection/yolo_detector.py#L295) · [Reset](../../ml-service/app/detection/yolo_detector.py#L132) · [Frame age](../../ml-service/app/camera/camera_manager.py#L1008)
- **Reproduction.** Block the global inference lock for a fixed interval while using an instant stub detector, then inspect the recorded sample. Verify that it reflects the lock wait and that frame age excludes completion.
- **User and operational impact.** Scenario comparisons can blame inference for scheduling contention and show fresh input despite stale output. **Performance impact.** Instrumentation issue. No baseline latency claimed.
- **Proposed solution, risks, and complexity.** Time lock wait, detection/tracking, frame end-to-end and warmup in separate bounded histograms. Document decoded-frame age versus camera-origin age. Medium complexity. Avoid excessive logging/cardinality and retain compatibility for existing status consumers.
- **Verification.** Deterministic fake-clock tests with warmup, lock wait and persistence delays, followed by a timed load run checking p50/p95 and wall-clock consistency.

### CX-ML-008 · A fallback detector can keep the previous profile’s ReID and capture settings

- **Agent, component, severity, classification, confidence.** Agent B (Codex) · Effective performance profile and processing manager · Medium · Confirmed defect · High.
- **Description and root cause.** The manager stores the effective profile, configures ReID and builds tracking parameters before detector warmup. Warmup can change the detector’s effective profile. The manager retains its earlier profile and ReID mode. Capture resize uses that retained profile. The processing loop gets the detector’s newer target rate, creating a mixed effective configuration.
- **Evidence.** Balanced can warm up unsuccessfully, reach Emergency, and retain 960px capture and both ReID models while detector status reports Emergency. [Pre-warmup configuration](../../ml-service/app/camera/camera_manager.py#L350) · [Warmup ordering](../../ml-service/app/camera/camera_manager.py#L399) · [Capture width callback](../../ml-service/app/camera/camera_manager.py#L161) · [Effective mode defaults](../../ml-service/app/camera/runtime_math.py#L24) · [Detector profile mutation](../../ml-service/app/detection/yolo_detector.py#L347) · [Processing cadence](../../ml-service/app/camera/camera_manager.py#L979)
- **Reproduction.** Use a fake tracker that downgrades from Balanced to Emergency during warmup and record capture width, ReID calls and status.
- **User and operational impact.** A computer can retain cost that the low-power fallback was meant to avoid. Model-card expectations and profile status are harder to interpret. **Performance impact.** Extra quality loading and potentially higher resize/crop work. No measured magnitude.
- **Proposed solution, risks, and complexity.** Publish one effective profile after detector readiness, then initialize dependent settings. Keep explicit user overrides where supported. Medium complexity. Preserve preview-only behavior and diagnostics while warmup is in flight.
- **Verification.** Test the final profile, width, tracker timing, ReID policy and health for every fallback and targeted override.

### CX-ML-009 · Process-wide inference serialization limits scheduling options

- **Agent, component, severity, classification, confidence.** Agent B (Codex) · Multi-camera YOLO/Ultralytics scheduling · Medium · Optimization hypothesis · High for serialization, medium for expected gains.
- **Description and root cause.** Each camera has its own detector and predictor, but takes the same lock around every complete model.track call and warmup prediction. Tracker IDs are process-wide in the dependency. TANAW swaps the ID counter around these calls as a correctness safeguard. Independent camera threads have no explicit fairness or frame deadline once queued for that lock.
- **Evidence.** Camera startup allocates independent trackers. Both CPU/OpenVINO and CUDA use the same lock. Once a copied frame leaves the latest slot, inference may wait behind other cameras. [Global lock and state](../../ml-service/app/detection/yolo_detector.py#L29) · [Track call and warmup](../../ml-service/app/detection/yolo_detector.py#L271) · [ID swap](../../ml-service/app/detection/yolo_detector.py#L314) · [Latest slot read](../../ml-service/app/camera/camera_manager.py#L1174)
- **Reproduction.** Profile one, two and four equal streams. Record per-camera lock wait, processed FPS, age and drops. Include an intentionally slow source and retain the track-ID isolation test.
- **User and operational impact.** Under saturation one camera can get poorer coverage, and more cameras can reduce per-camera rate. **Performance impact.** Structural contention is confirmed. Throughput, fairness, native thread oversubscription and the benefit of a new scheduler are unmeasured.
- **Proposed solution, risks, and complexity.** Start with instrumentation and a bounded fair scheduler holding only the newest work. If measurements justify it, separate shared detector execution from isolated tracking and benchmark bounded microbatches. Keep the dependency’s track-ID invariant until isolated another way. High complexity for a structural split. Batching can increase per-frame latency and alter accuracy.
- **Verification.** Sweep backend, resolution and scene density at one, two and four cameras under an 8 GB envelope. Compare p50/p95 frame age, coverage, IDs, CPU, RAM and VRAM where applicable.

### CX-ML-010 · Reports hide how much of the demographic split comes from missing evidence

- **Agent, component, severity, classification, confidence.** Agent B (Codex) · Aggregate demographic reporting · Medium · Confirmed defect · High.
- **Description and root cause.** A day with one usable visitor estimate becomes estimated for the whole day. Each unseen visitor is apportioned 50/50 under the documented statistical assumption. The service retains evidence share and model version, but the report-day view uses only the male/female sum check and renders a generic estimation tooltip. The numeric presentation cannot distinguish strong coverage from near-total imputation.
- **Evidence.** One usable score and 99 missing synthetic visitors produced 50 male, 50 female, estimated, with evidence_share 0.01. The model cards record balanced accuracy of 0.823808 and simulated share MAE of 0.037866 for fast, which misses both respective gates. Quality records 0.860889 and 0.027787 and passes those gates. These PA-100K card figures are reference metrics, with no deployment accuracy measurement. [Aggregation](../../ml-service/app/analytics/visitor_sex.py#L94) · [Report transformation](../../src/features/reports/model/daily-origins.ts#L85) · [Display](../../src/features/reports/components/VisitorDetails.tsx#L22) · [Fast card](../../ml-service/models/sex_head_fast.json) · [Quality card](../../ml-service/models/sex_head_quality.json)
- **Reproduction.** Build a report day from the synthetic low-coverage result and compare the signals available to the operator with a day that has evidence for most visitors.
- **User and operational impact.** An imputation-dominated appearance estimate can look as certain as a well-observed aggregate. Appearance scores do not establish a person’s sex or gender identity. **Performance impact.** Displaying existing aggregates adds negligible data. No timing measured.
- **Proposed solution, risks, and complexity.** Surface coverage and the imputation policy in the report review via the existing aggregate fields. Validate by camera angle, lighting, occlusion and representation where ground truth is available. Keep model/head fingerprint checks and aggregate semantics. Any change to official categories or submission gates requires user approval. Low to medium complexity for UI disclosure. Calibration policy changes have a larger evidence burden.
- **Verification.** Cases for zero, sparse and strong evidence, mixed heads, shifted distributions and restoration of aggregate records. Confirm official totals, privacy and accessible copy.

### CX-ML-011 · Evaluation replay bypasses live ReID backpressure

- **Agent, component, severity, classification, confidence.** Agent B (Codex) · Recorded-video evaluation and baseline reproducibility · Medium · Maintainability improvement · High.
- **Description and root cause.** The cached-video evaluator replaces the live asynchronous ReID workers with synchronous worker doubles. This is appropriate for isolating identity logic. It omits live queue contention, drops and completion scheduling. The two available track-label files are unfilled templates, so local replay results cannot establish ID or count accuracy by themselves.
- **Evidence.** Replay substitutes workers at lines 214–217. Live queues are bounded and reject a full queue. The source-people mappings have 38 and 69 tracks with no filled identities. Existing cached results are prior artifacts. [Replay substitution](../../ml-service/scripts/evaluate_unique_visitors.py#L211) · [Live queue behavior](../../ml-service/app/reid/async_worker.py#L52) · [Identity label scoring](../../ml-service/scripts/evaluate_unique_visitors.py#L354) · [Tracking/event evaluator](../../ml-service/scripts/evaluate_tracking.py#L45)
- **Reproduction.** Compare the same labeled clip in the deterministic evaluator and a bounded real-time capture run. Match requested rates and compare sample loss, identity decisions and report totals.
- **User and operational impact.** A favorable offline count result does not establish unattended performance or accuracy under load. **Performance impact.** Replay excludes some live bottlenecks by design.
- **Proposed solution, risks, and complexity.** Maintain the deterministic evaluator and add a reproducible, paced RTSP or capture harness using actual queue settings. Publish label provenance and threshold/config digests. Medium complexity. Private CCTV should remain on-device and labels should use anonymous IDs.
- **Verification.** Score hand-labeled people, boxes, line events and occupancy for cache replay and real-time pipeline runs. Report disagreements, frame scheduling and confounds.

### CX-ML-012 · Stopped cameras keep resident model and worker resources

- **Agent, component, severity, classification, confidence.** Agent B (Codex) · ML service resource lifecycle · Low · Optimization hypothesis · High for retention, medium for impact.
- **Description and root cause.** Stop joins capture, processing and encoder, clears frame buffers and ends ReID sessions. The registry retains the manager and its loaded YOLO and ReID sessions, and both ReID threads remain alive. Removal and enterprise rotation close the manager. Reusing the loaded model makes subsequent Start cheaper and can increase idle footprint.
- **Evidence.** Registry Stop retains the pipeline. Manager close, separate from Stop, closes the ReID workers. Detector and ONNX sessions cache their model objects. [Registry Stop](../../ml-service/app/camera/pipeline_manager.py#L366) · [Stop and close](../../ml-service/app/camera/camera_manager.py#L550) · [Model residency](../../ml-service/app/detection/yolo_detector.py#L163) · [ONNX session residency](../../ml-service/app/reid/person_reid.py#L161)
- **Reproduction.** Open and stop six distinct profiles or cameras one by one, then compare RSS/private bytes and threads to pre-start state. Repeat Start/Stop on the same camera.
- **User and operational impact.** May matter on a shared 8 GB desktop with several inactive cameras previously started. **Performance impact.** Retention is confirmed. No evidence of unbounded growth in ordinary fixed-camera use or quantified idle cost.
- **Proposed solution, risks, and complexity.** Measure resident versus restart cost. Use a bounded idle model cache or timed disposal if working-set pressure warrants it. Medium complexity. Preserve saved state and low restart latency.
- **Verification.** Repeat lifecycle tests with RSS plateau, bounded thread count, process restart and resource reclamation after remove or enterprise rebind.

### CX-ML-013 · Capture and preview repeat work at the decoded frame rate

- **Agent, component, severity, classification, confidence.** Agent B (Codex) · Capture, JPEG preview and desktop renderer · Medium · Optimization hypothesis · High for work performed, medium for expected gains.
- **Description and root cause.** Capture resizes every decoded frame even though analytical processing keeps only the newest at 7–12 fps by default. The desktop requests the raw stream. Each raw iterator copies and JPEG-encodes its requested frame, without the overlay encoder’s stream_fps pacing or shared JPEG cache. The overlay encoder also copies a frame before checking if anyone wants the overlay. Separate frame demand, capture pacing and JPEG production can reduce overhead.
- **Evidence.** Capture resizes prior to publishing. The raw MJPEG route calls a per-connection wait and encode. The renderer explicitly selects overlay=false. Original raw FPS, viewer count and JPEG sizes determine the impact. [Capture work](../../ml-service/app/camera/capture_worker.py#L43) · [Raw JPEG](../../ml-service/app/camera/camera_manager.py#L880) · [Overlay order](../../ml-service/app/camera/camera_manager.py#L1070) · [Stream iterator](../../ml-service/app/main.py#L350) · [Desktop URL](../../src/features/camera/services/ml-service.ts#L430)
- **Reproduction.** Use the same source and detection profile with preview closed, one mounted, then two clients. Count decode, resize and encode invocations, bytes/s and CPU by stage.
- **User and operational impact.** Preview use can compete with counting on low-power hosts. **Performance impact.** No measured CPU or bandwidth delta. High decoded FPS and multiple viewers are the best stress cases.
- **Proposed solution, risks, and complexity.** Pace preview explicitly, retain one demand-driven raw JPEG per generation and frame, and move resize to the consuming stage where safe. Keep immutable frame ownership and preserve live-only generation guards. Medium complexity. Lower preview FPS can hinder camera calibration, so measure with operators.
- **Verification.** Verify preview geometry and track alignment, stale-frame rejection, opening and closing, concurrent viewers and one/two/four-camera CPU and frame-freshness tests.

### CX-ML-014 · Most supported tracking-confidence settings have identical effect

- **Agent, component, severity, classification, confidence.** Agent B (Codex) · Detector and tracker configuration · Low · Confirmed defect · High.
- **Description and root cause.** The service accepts tracking_confidence up to 0.95 and describes it as a separate input from counting confidence. The detector passes min(requested, 0.08) to model.track. Tracker high, low and new-track thresholds are static YAML constants. For any requested value at or above 0.08, the knob leaves detector filtering unchanged. Values below 0.08 can admit detections to YOLO postprocessing that tracking still rejects at its configured low threshold.
- **Evidence.** The normal desktop request supplies 0.15. For requests of 0.15 and 0.35 with identical counting confidence both model.track calls use 0.08. [Request range](../../ml-service/app/config/camera_config.py#L90) · [Threshold clamp](../../ml-service/app/detection/yolo_detector.py#L271) · [ByteTrack thresholds](../../ml-service/app/detection/tracker_configs/bytetrack.yaml#L3) · [BoT-SORT thresholds](../../ml-service/app/detection/tracker_configs/botsort.yaml#L3) · [Desktop request](../../src/features/camera/services/ml-service.ts#L358)
- **Reproduction.** Use a stub YOLO model to record conf values for two valid requests. Compare live track identities with a boundary-confidence fixture when adding an effective setting.
- **User and operational impact.** Engineers can believe they tuned tracking when they changed only displayed/requested configuration. **Performance impact.** No measured change.
- **Proposed solution, risks, and complexity.** Define whether this setting controls new-track acceptance or detector filtering. If tuning is needed, tie it to a tracker-specific threshold while retaining low-score association. Otherwise document or remove the inert range through the proper contract process. Low to medium complexity. Changes affect fragmentation, false positives and count recall.
- **Verification.** Confirm debug values match actual runtime thresholds and evaluate weak detections, occlusion and new-track behavior at multiple settings.

### CX-DT-001 · Automatic recovery reuses pre-edit tripwires

- **Agent, component, severity, classification, confidence.** Agent B (Codex) · Electron supervisor, camera settings and durable start intent · High · Confirmed defect · High.
- **Description and root cause.** The normal tripwire-only Settings save hot-patches the saved profile and active worker without restarting. Electron’s durable start intent retains the full payload of the previous Start. The request-response observer updates intents for Start, Stop, camera deletion and performance-profile changes, with no update for a successful counting-config PATCH. Auto-resume reads the current camera list only to check that the ID exists and sends the old payload.
- **Evidence.** Settings calls updateCameraCountingConfig and returns success without a new Start in the hot-update case. Restart uses intent.payload. The SQLite profile remains newly calibrated while the resumed worker receives the old lines, ROI or reverse flag. [Settings save](../../src/features/camera/hooks/useCameraManagement.ts#L253) · [Profile and live worker update](../../ml-service/app/camera/pipeline_manager.py#L613) · [Restore loop](../../electron/services/ml-service-supervisor.ts#L238) · [Intent updates](../../electron/services/ml-service-supervisor.ts#L272) · [Payload storage](../../electron/stores/camera-counting-intent-store.ts#L28)
- **Reproduction.** Start a doorway camera, change its lines or direction only, wait for save acknowledgement, then restart the ML service while signed in. Compare the next Start request with the saved camera profile.
- **User and operational impact.** After a supervised recovery, operators can see saved calibration while counting follows old geometry or direction. **Performance impact.** None expected beyond the existing recovery work.
- **Proposed solution, risks, and complexity.** Use stored intent for the desired state and rebuild the start payload from the current profile and credential scope. If configuration and intent remain duplicated, revise them atomically after a successful patch. Medium complexity. Preserve native credentials, device-level performance defaults and backup-restored profiles.
- **Verification.** Exercise hot-update, ML crash, app restart, startup retry and credential rotation. Assert the payload geometry matches SQLite and the UI.

### CX-DT-002 · Automatic resume can override an operator’s Stop

- **Agent, component, severity, classification, confidence.** Agent B (Codex) · Electron supervisor and counting intents · High · Confirmed security or reliability issue · High.
- **Description and root cause.** Resume snapshots intents before network calls. A later Stop drops the durable intent, but an already-running loop still uses its stale copy after fetching profiles and camera states. The shared start helper persists every successful Start, including automatic recovery. A late recovery response can also restore intent previously cleared by Stop.
- **Evidence.** Intent is copied out of the store. Resume iterates that copy after awaits. Single-camera Stop forgets on response and the tray deletes all before calling Stop; neither fences the in-flight resume. Successful /camera/start re-remembers it. [Resume read and loop](../../electron/services/ml-service-supervisor.ts#L238) · [Manual stop handling](../../electron/services/ml-service-supervisor.ts#L272) · [Tray Stop](../../electron/services/ml-service-supervisor.ts#L513) · [Post-start persistence](../../electron/services/ml-service-supervisor.ts#L560) · [Snapshot copying](../../electron/stores/camera-counting-intent-store.ts#L77)
- **Reproduction.** Hold resume’s profiles response, complete operator Stop, then release a response listing the camera and its stopped runtime. Auto-resume still sends Start. Also hold a resume Start response until Stop has cleared the intent and then resolve it.
- **User and operational impact.** A camera may resume processing after an explicit operator Stop, affecting privacy expectations and unattended resource use. **Performance impact.** A stale operation can keep an extra capture and inference pipeline active.
- **Proposed solution, risks, and complexity.** Serialize desired-state transitions per scoped camera. Cancel or invalidate recovery on Stop, deletion and context rotation. Revalidate the intent immediately before dispatch, and keep automatic starts from creating intent. Ensure ordering at the service and Electron boundaries so a Stop after a sent but unacknowledged Start still wins. Medium complexity. Busy probes should not block Stop.
- **Verification.** Use deferred HTTP mocks for Start, Stop and rebind. Assert the next minute’s resume loop and a restarted process both leave the camera stopped.

### CX-DT-003 · Open Space vertices can only be created with a pointer

- **Agent, component, severity, classification, confidence.** Agent B (Codex) · Camera settings accessibility · Medium · Confirmed defect · High from source.
- **Description and root cause.** Creating an arbitrary polygon starts with pointer-based background placement and uses edge clicks to insert more points. Existing vertex handles have keyboard nudges and the adjacent buttons can delete, clear or reset to a box. There is no corresponding keyboard action to add an initial or extra vertex. Edge and whole-zone repositioning also use pointer drag only.
- **Evidence.** The background and edge handlers call the pointer gesture path. The only key handler on a vertex moves existing points. The editing tools have no Add Point control. [Polygon editing](../../src/features/camera/components/OpenSpaceOverlay.tsx#L94) · [Pointer targets and keyboard nudges](../../src/features/camera/components/OpenSpaceOverlay.tsx#L144) · [Zone controls](../../src/features/camera/components/OpenSpaceZoneControls.tsx#L24) · [Keyboard requirement](../../../DESIGN.md)
- **Reproduction.** With a supported camera preview, use only Tab, arrows and activation keys to draw a new irregular zone, add a fourth or fifth point and save. A reset box or moving its existing corners provides only a subset of the available geometry operations.
- **User and operational impact.** Keyboard-only operators cannot reproduce the same calibrated zone shapes and may need assistance. **Performance impact.** None expected.
- **Proposed solution, risks, and complexity.** Provide add/insert and select/move actions through accessible buttons or coordinate fields, keeping direct manipulation. Communicate keyboard operations and preserve focus when a vertex disappears or is inserted. Low to medium complexity. Avoid clutter in the preview and preserve visual contrast.
- **Verification.** Exercise keyboard-only and single-pointer alternatives in the rendered Electron settings at the minimum supported window size, light and dark mode, and with a screen reader.

### CX-DT-004 · A failed post-crash rebind receives no automatic retry

- **Agent, component, severity, classification, confidence.** Agent B (Codex) · Electron child-process supervision · Medium · Confirmed security or reliability issue · High.
- **Description and root cause.** Crash restart spawns the service and attempts the saved enterprise rebind once. A transient HTTP or timeout failure stores mlServiceError. The periodic resume returns while an error is set. Even if a later health probe clears the error, the fresh Python process is unbound and resume requires matching enterprise_id. The existing rebind is not retried in that healthy-but-unbound state.
- **Evidence.** Restart calls rebindEnterpriseContext once. rebind sets a general error on failure. The status payload can clear that error through a compatible-service probe, and resume terminates on an absent or different enterprise. [Crash loop](../../electron/services/ml-service-supervisor.ts#L296) · [Context rebind](../../electron/services/ml-service-supervisor.ts#L314) · [Resume guards](../../electron/services/ml-service-supervisor.ts#L238) · [Status clearing](../../electron/services/ml-service-supervisor.ts#L361)
- **Reproduction.** Crash the child under a supervisor test, allow the new process to answer health, fail its first enterprise bind once and make later requests healthy. Advance the retry clock and inspect bound state and camera starts.
- **User and operational impact.** A desktop can recover its child process while remaining unbound and silently missing future visitors until a manual rebind or restart. **Performance impact.** A bounded bind retry adds light local traffic.
- **Proposed solution, risks, and complexity.** Track healthy process, ready binding and desired camera recovery independently. Retry a transient bind failure with bounded backoff, fenced to the current account and service generation. Report durable local-data failures as actionable. Medium complexity.
- **Verification.** Simulate a single failed or timed-out bind, sign-out during retry, a slow startup handshake and a permanent local-data error. Confirm automatic rebind and resume only for retryable errors.

### CX-INT-002 · Telemetry acknowledges rows outside the uploaded snapshot and scope

- **Agent, component, severity, classification, confidence.** Agent B (Codex) · Desktop telemetry and local sync bookkeeping · Medium · Confirmed defect · High.
- **Description and root cause.** Desktop reads a summary, uploads that aggregate and then calls an unscoped local mark-events-synced endpoint. SQLite marks every pending count event at acknowledgement time. These can include events created after the snapshot. If the local binding changes during the HTTP wait, the downstream acknowledgement resolves through the new scope. Only backup sync pins both auth and scope throughout its workflow.
- **Evidence.** The enterprise guard runs before POST. The hook cancels backup on cleanup but does not cancel an in-flight telemetry call. The mark path takes neither a scope nor an event watermark. [Read, guard and acknowledgement](../../src/features/sync/services/cloud-sync.ts#L85) · [Effect cleanup](../../src/features/sync/hooks/useDesktopCloudSync.ts#L220) · [Local endpoint](../../ml-service/app/api/reporting.py#L135) · [Unbounded UPDATE](../../ml-service/app/storage/local_data_store.py#L726) · [Pinned backup contrast in implementation](../../src/features/sync/services/local-backup.ts#L55)
- **Reproduction.** Delay the telemetry acknowledgement, append a new event, then release it. Also switch a mock registry from A to B while the POST is pending and observe which database is marked.
- **User and operational impact.** Unsynced work can appear delivered without appearing in that upload, or another establishment’s pending flags can be cleared locally. Reports and raw events use separate workflows, so this does not establish report deletion or loss. **Performance impact.** Potential write contention for a bulk mark.
- **Proposed solution, risks, and complexity.** Bind telemetry reads and acknowledgement to an enterprise and snapshot watermark. Verify the expected scope under the ML lifecycle lock. Pin cloud auth and abort stale work as backup does. Medium complexity. Decide how same-timestamp inserts are ordered and preserve aggregate check-in semantics.
- **Verification.** Test delayed acknowledgement, catch-up, second check-ins, 401/logout, scope rotation and backend receipt of the correct aggregate.

### CX-INT-003 · ML outages prevent a healthy desktop from reporting a check-in

- **Agent, component, severity, classification, confidence.** Agent B (Codex) · Desktop telemetry, backend alerts and LGU live status · Medium · Confirmed defect · High.
- **Description and root cause.** Telemetry requires successful reads of profiles, live occupancy, daily summary and local metrics before making its central POST. If ML is unreachable or an essential local route fails, the cloud receives no indication that a healthy desktop is still connected. Its profile ages into offline, and camera-specific alert evaluation receives no current check-in. The renderer’s central connection tracker intentionally handles backend failures only.
- **Evidence.** The four local reads are required in Promise.all. Backend telemetry updates last_check_in_at and evaluates camera alerts on ingest. The map pin sets an open establishment offline after ten minutes without check-in. [Desktop reads](../../src/features/sync/services/cloud-sync.ts#L85) · [Cloud error mapping](../../src/features/sync/services/cloud-sync.ts#L139) · [Backend check-in](../../../backend-tanaw/app/features/monitoring/telemetry.py#L56) · [Alert intake](../../../backend-tanaw/app/features/monitoring/router.py#L79) · [Offline status](../../../backend-tanaw/app/features/monitoring/live_status.py#L65)
- **Reproduction.** Keep the test backend reachable while holding the local runtime offline. Advance beyond the stale/offline thresholds and confirm no new check-in or local-service-state alert arrives.
- **User and operational impact.** LGU staff may troubleshoot an internet or gateway problem while the desktop is online and the camera process is failing. **Performance impact.** A small health-only check-in would add bounded traffic during a failure.
- **Proposed solution, risks, and complexity.** Send a scoped check-in with service-unavailable state and null measurements when the local service cannot produce a trusted aggregate. Preserve captured-at freshness and add an explicit distinction between device connectivity and analytics health. Medium cross-contract complexity. Verify alerts and historical queries tolerate unavailable values.
- **Verification.** Exercise local-only, network-only and combined outages, an unbound service, and recovery with and without current frames. Verify desktop status, central check-in, alerts, and map presentation.

### CX-INT-004 · A long report history can hide undelivered submissions from retries

- **Agent, component, severity, classification, confidence.** Agent B (Codex) · Desktop reporting sync queue · Low · Confirmed defect · High for mechanics.
- **Description and root cause.** The retry loop asks for the newest 100 local submissions by default and filters synced and rejected statuses client-side afterwards. SQLite limits the mixed list before filtering. An older pending row behind 100 newer settled rows stops appearing in the retry scan.
- **Evidence.** Retry default is 100 and filters the result. SQLite orders the unfiltered history by submitted_at desc and applies limit. One report per month makes this unlikely on a fresh installation. Restored or aged histories should still honor pending work independently of history size. [Retry scan](../../src/features/sync/services/cloud-sync.ts#L168) · [SQLite order and limit](../../ml-service/app/storage/local_data_store.py#L798)
- **Reproduction.** Seed 100 newer settled reports and one older pending report in a test database. Run one background retry cycle and inspect attempted submission IDs.
- **User and operational impact.** An old report can stay pending indefinitely while newer reports synchronize. **Performance impact.** A pending-only query would avoid repeated serialization of settled rows and their camera breakdowns.
- **Proposed solution, risks, and complexity.** Query pending rows server-side with stable ordering and bounded pages. Preserve report history and direct retry APIs. Low to medium complexity. One permanently rejected or transiently failing row should have an explicit ordering policy.
- **Verification.** Test older pending, more than one page, idempotent remote replay, permanently rejected rows and recoverable network interruptions.


## Baseline evidence and verification limits

| Baseline area | Evidence collected | Still unverified |
| --- | --- | --- |
| Detection runtime | Host/provider enumeration, actual asset selection paths, ReID CPU warmup and head compatibility, synthetic runtime failure | Detector load and warmup times, real inference p50/p95, accelerator compatibility, throughput, CPU/GPU utilization, RAM/VRAM, precision/recall |
| End-to-end camera processing | Source trace of freshness, latest-frame behavior and queue limits. Existing unit tests and a deterministic startup interleaving | One, two and four paced streams, RTSP connection and reconnection latencies, end-to-end frame age, measured skip/drop rates, queue occupancy, decode and JPEG cost, per-camera fairness |
| Counting and identity | Unit tests for tripwire, detector, capture, pipeline and demographic logic. Source inspection of same-day identity, visitor fallback and rollups | Field entry/exit, occupancy and unique-count errors, identity switches, fragmentation, false merges and occlusion recovery with matched ground truth |
| Local persistence and cloud recovery | Synthetic same-day SQLite merge, desktop backup and sync unit tests, source trace of scoped SQLite and backend contracts | Database latency under monitoring writes, actual server or network fault injection, extended crash/sleep recovery, multi-device overlap, distributed transaction and restore stress |
| Desktop and packaging | Source review, focused Electron and renderer unit suites, package and verification scripts | Renderer and main-process startup, memory, render responsiveness, IPC and preview cost, light and dark rendered UX, keyboard and accessibility-tree checks, signed Windows installer, CUDA driver matrix, installed Linux keyring/deb and native lifecycle |
| Long-running and dependency assurance | Cleanup and release boundaries traced in source | Multi-hour/day memory growth, firmware and corrupt-stream variations, log retention under field load, current third-party advisories and installer/update validation |

Two recorded evaluation clips are available as MP4 files. Metadata inspection showed both as 1920×1080 at 239/12 fps, with durations 40.016736 s and 60.000000 s. The occlusion and dense-doorway caches and label sheets are present. The identity templates have 38 and 69 detector track IDs with no filled person IDs. A third cache and archived output exist without a matching source clip in the inspected clips directory. The audit inspected asset metadata, and the summary files are archived results.

The constrained CPU host and the separately coordinated baseline run precluded a sustained benchmark here. No real CCTV, Windows device, NVIDIA GPU, production backend or deployment test was used. TensorRT, FP16, OpenVINO GPU and quantization feasibility estimates require the target platform and comparable labeled clips. Source-only UX review used the project design guide and the Impeccable and UI/UX Pro Max checks relevant to calibration. A local Impeccable engine was unavailable through the checked path, and no UI or package build was started during the read-only audit. The production database and filesystem profiles were untouched. Pytest can create its temporary fixtures outside the checkout.

### Reproducible next baseline

1. Keep baseline commit, environment, asset hashes, decoder settings, profile, tracker, ReID, source resolution, decoded FPS and camera count with every run. Capture a cold start and a steady state separately. Run one, two and four streams serially as experiments on the host. Repeat on target Windows/CUDA and Linux CPU systems, and include the 8 GB working-set limit.
2. Label the available clips with anonymous source-person IDs, event frames, occupancy and direction, and add representative true negatives and single-door, multi-door, overlapping-zone and mixed-layout footage. Run scripts.replay_tracking with the documented --video, --output, --profile, --runtime, --tracker, --reid and --summary-output flags. Compare detection/track/movement JSONL using scripts.evaluate_tracking --ground-truth and --predictions. Run scripts.evaluate_unique_visitors with --cache, --video, --reid-mode and completed --labels to score duplicates and false merges.
3. Use a paced, separately scoped capture harness for real-time verification. Record camera open-to-first-frame, reconnect-to-first-fresh-frame, capture-to-count and capture-to-preview, detector and lock wait p50/p95, per-camera and aggregate FPS, dropped frames and ReID queues. Record per-process CPU and RSS/private bytes and GPU/VRAM only where available. Repeat with preview closed and visible. Run long enough to cross a Manila business-day boundary and observe a memory plateau.
4. Verify offline and crash transitions with disposable SQLite and test backend credentials. Record SQLite write/ack latency and inject cloud response loss, token expiry, local worker outage and sign-out separately. Verify report idempotency, backup provenance and the LGU display. Run focused browser/Electron workflow checks and the specified full suites before a PR. Retain the repository’s canonical migration-baseline policy if implementation later needs schema changes.

### Commands and observed outputs

Commands below cover executable checks and probes. Repository source reads are cited at the point of use. All commands ran from the audit worktree or its indicated app directory.

**Repository identity**

~~~text
$ git status --short --branch && git rev-parse HEAD
## ml-service-improvements
?? desktop-tanaw/docs/desktop-ml-improvement/
ff2ef017c1e8235fb2dc54e5b326935706d5c3a2

$ git status --short --branch --untracked-files=no && git diff --stat && git diff --cached --stat
## ml-service-improvements
~~~

The initial untracked directory held audit inputs. No other file in that directory was read.

**Host versions and clip metadata**

~~~text
$ uname -srmo
Linux 7.0.0-43-generic x86_64 GNU/Linux
$ cat /etc/os-release | head -6
NAME="Linux Mint"
VERSION="22.3 (Zena)"
ID=linuxmint
ID_LIKE="ubuntu debian"
PRETTY_NAME="Linux Mint 22.3"
VERSION_ID="22.3"
$ lscpu | rg 'Model name|CPU\(s\):|Thread\(s\)|Core\(s\)'
CPU(s):                                  4
Model name:                              Intel(R) Core(TM) i7-7600U CPU @ 2.80GHz
Thread(s) per core:                      2
Core(s) per socket:                      2
NUMA node0 CPU(s):                       0-3
$ free -h
               total        used        free      shared  buff/cache   available
Mem:            15Gi       8.3Gi       596Mi       970Mi       8.0Gi       7.2Gi
Swap:          2.0Gi       1.0Gi       1.0Gi
$ node -v
v24.22.3
$ uv --version
uv 0.11.17 (x86_64-unknown-linux-gnu)
$ desktop-tanaw/ml-service/.venv/bin/python -VV
Python 3.14.5 (main, May 10 2026, 19:28:16) [Clang 22.1.3 ]
$ lspci -nn | rg 'VGA|3D'
00:02.0 VGA compatible controller [0300]: Intel Corporation HD Graphics 620 [8086:5916] (rev 02)
00:13.0 Non-VGA unclassified device [0000]: Intel Corporation Sunrise Point-LP Integrated Sensor Hub [8086:9d35] (rev 21)
$ command -v nvidia-smi
[no output]
$ desktop-tanaw/ml-service/.venv/bin/python -B -c 'from importlib.metadata import version; print({k:version(k) for k in ("torch","torchvision","openvino","onnxruntime","opencv-python","ultralytics","numpy","fastapi","pytest")})'
{'torch': '2.13.0+cpu', 'torchvision': '0.28.0+cpu', 'openvino': '2026.2.0', 'onnxruntime': '1.26.0', 'opencv-python': '4.13.0.92', 'ultralytics': '8.4.60', 'numpy': '2.4.6', 'fastapi': '0.136.3', 'pytest': '9.1.1'}
$ for f in desktop-tanaw/ml-service/evaluation/clips/*.mp4; do ffprobe -v error -select_streams v:0 -show_entries stream=width,height,r_frame_rate:format=duration -of csv=p=0 "$f"; done
1920,1080,239/12
40.016736
1920,1080,239/12
60.000000
~~~

The initial template inspection invoked jq for the two files and returned “/bin/bash: line 1: jq: command not found” twice. Python then confirmed the template keys and unfilled counts. The initial capability inspection used Python stdin, and a Python 3.14 multiprocessing forkserver child emitted FileNotFoundError for the synthetic <stdin> path. The process still exited 0 and printed the same device/provider result as the subsequent clean invocation. The clean command and output follow.

~~~sh
PYTHONDONTWRITEBYTECODE=1 .venv/bin/python -B -c '
from app.runtime.hardware import get_runtime_capabilities
from openvino import Core
caps = get_runtime_capabilities()
keys = ("cuda_available", "cuda_memory_total_mb", "openvino_available", "onnxruntime_providers", "cpu_core_count", "system_memory_mb")
print({key: caps[key] for key in keys})
print("OpenVINO available devices", Core().available_devices)
'
~~~

~~~text
{'cuda_available': False, 'cuda_memory_total_mb': None, 'openvino_available': True, 'onnxruntime_providers': ['AzureExecutionProvider', 'CPUExecutionProvider'], 'cpu_core_count': 4, 'system_memory_mb': 15880}
OpenVINO available devices ['CPU']
~~~

**Focused unit suites**

The first command exited 4 because the detector tests live in test_yolo_detector.py. The corrected command exited 0.

~~~text
$ PYTHONDONTWRITEBYTECODE=1 MPLCONFIGDIR=/tmp YOLO_CONFIG_DIR=/tmp .venv/bin/python -B -m pytest -q -p no:cacheprovider tests/test_tripwire_counter.py tests/test_detector_selection.py tests/test_capture_worker.py tests/test_sex_estimator.py

no tests ran in 0.00s
ERROR: file or directory not found: tests/test_detector_selection.py

$ PYTHONDONTWRITEBYTECODE=1 MPLCONFIGDIR=/tmp YOLO_CONFIG_DIR=/tmp .venv/bin/python -B -m pytest -q -p no:cacheprovider tests/test_tripwire_counter.py tests/test_yolo_detector.py tests/test_capture_worker.py tests/test_sex_estimator.py tests/test_pipeline_manager.py
.................................................................... [ 93%]
.....                                                                    [100%]
73 passed, 4 subtests passed in 14.39s
~~~

From desktop-tanaw, exit 0.

~~~text
$ npm test -- --no-cache tests/unit/electron/ml-service-supervisor.test.ts tests/unit/renderer/features/sync/services/cloud-sync.test.ts tests/unit/renderer/features/sync/services/local-backup.test.ts

> desktop-tanaw@0.1.3 test
> vitest run --no-cache tests/unit/electron/ml-service-supervisor.test.ts tests/unit/renderer/features/sync/services/cloud-sync.test.ts tests/unit/renderer/features/sync/services/local-backup.test.ts

 RUN  v4.1.10 /home/ggervzsss/Projects/TANAW-ml-service-improvements/desktop-tanaw

 Test Files  3 passed (3)
      Tests  35 passed (35)
   Start at  20:16:27
   Duration  4.62s (transform 4.04s, setup 0ms, import 6.04s, tests 2.35s, environment 16ms)
~~~

**ReID asset and demographic-head smoke check**

From desktop-tanaw/ml-service, exit 0. The script checks existence of the selected PyTorch detector and runs actual ReID warmup. The detector path was only checked for existence by this command.

~~~sh
PYTHONDONTWRITEBYTECODE=1 MPLCONFIGDIR=/tmp YOLO_CONFIG_DIR=/tmp .venv/bin/python -B -m scripts.verify_model_assets --profile balanced --reid quality --require-sex-heads
~~~

~~~json
{
  "detector": {
    "exists": true,
    "model_name": "yolo11s",
    "path": "/home/ggervzsss/Projects/TANAW-ml-service-improvements/desktop-tanaw/ml-service/models/yolo11s.pt"
  },
  "missing": [],
  "processing_profile": "balanced",
  "ready": true,
  "reid_mode": "quality",
  "reid_models": {
    "fast": {
      "exists": true,
      "input_size": [
        128,
        256
      ],
      "model_name": "torchreid_osnet_x0_25_msmt17_onnx",
      "path": "/home/ggervzsss/Projects/TANAW-ml-service-improvements/desktop-tanaw/ml-service/models/person_reid_cpu.onnx",
      "required": true,
      "role": "low-latency appearance association"
    },
    "quality": {
      "exists": true,
      "input_size": [
        128,
        256
      ],
      "model_name": "torchreid_osnet_ain_x1_0_msmt17_onnx",
      "path": "/home/ggervzsss/Projects/TANAW-ml-service-improvements/desktop-tanaw/ml-service/models/person_reid.onnx",
      "required": true,
      "role": "higher-accuracy ambiguous track association and unique-visitor confirmation"
    }
  },
  "reid_runtime": {
    "fast": {
      "error": null,
      "providers": [
        "CPUExecutionProvider"
      ],
      "ready": true
    },
    "quality": {
      "error": null,
      "providers": [
        "CPUExecutionProvider"
      ],
      "ready": true
    }
  },
  "sex_heads": {
    "fast": {
      "exists": true,
      "matches_reid_model": true,
      "path": "/home/ggervzsss/Projects/TANAW-ml-service-improvements/desktop-tanaw/ml-service/models/sex_head_fast.npz",
      "version": "sex-head@274dd8bd1b1c56ef"
    },
    "quality": {
      "exists": true,
      "matches_reid_model": true,
      "path": "/home/ggervzsss/Projects/TANAW-ml-service-improvements/desktop-tanaw/ml-service/models/sex_head_quality.npz",
      "version": "sex-head@6f3b24e4732fdcf7"
    }
  },
  "sex_heads_required": true,
  "unusable": [],
  "unusable_sex_heads": []
}
~~~

**Synthetic decision, startup and report-evidence probe**

From desktop-tanaw/ml-service, exit 0. This runs production selection and registry methods with deliberately controlled dependencies. It starts no camera and opens no database.

~~~sh
PYTHONDONTWRITEBYTECODE=1 MPLCONFIGDIR=/tmp YOLO_CONFIG_DIR=/tmp .venv/bin/python -B - <<'PY'
import json
import threading
from pathlib import Path
from types import SimpleNamespace
from unittest.mock import patch

from app.analytics.visitor_sex import daily_sex_counts
from app.camera.pipeline_manager import CameraPipelineRegistry
from app.detection.detector_selection import select_detector
from app.detection.yolo_detector import YoloPersonTracker

registry = object.__new__(CameraPipelineRegistry)
registry._lock = threading.RLock()
registry._lifecycle_lock = threading.RLock()
registry._enterprise_id = "scope-a"
registry._enterprise_name = None
registry._context_generation = 1
registry._switching_context = False
registry._pipelines = {}
registry._pending_starts = {}
registry._start_locks = {}
registry._config_fingerprints = {}
registry._max_concurrent_cameras = 4
registry._app_data_dir = None
registry._establishment_registry = None
registry._start_summary_worker = lambda: None

def factory(*args, **kwargs):
    pipeline = SimpleNamespace(
        bind_enterprise=lambda enterprise_id, *args, **kwargs: setattr(pipeline, "scope", enterprise_id),
        close=lambda: None,
        start=lambda config, should_continue: setattr(pipeline, "activated", should_continue()),
        running=False,
        activated=False,
    )
    if registry._enterprise_id == "scope-a":
        registry._dispose_all_locked()
        registry._enterprise_id = "scope-b"
    return pipeline

registry._pipeline_factory = factory
config = SimpleNamespace(camera_id=1, model_dump_json=lambda: "same")
registry._pending_starts[1] = "same"
registry._run_requested_start(config, "same", 1)
stale_pipeline = registry._pipelines[1]
print("after-context-switch", registry._enterprise_id, stale_pipeline.scope, stale_pipeline.activated)
registry._pending_starts[1] = "same"
registry._run_requested_start(config, "same", registry._context_generation)
print("next-start", registry._enterprise_id, stale_pipeline.scope, stale_pipeline.activated)

registry._pipelines.clear()
registry._pipeline_factory = lambda *a, **k: SimpleNamespace(
    bind_enterprise=lambda *a, **k: None, close=lambda: None, running=False,
    start=lambda cfg, should_continue: print("accepted-fingerprint", cfg.marker, should_continue()),
)
queued = []
class DeferredThread:
    def __init__(self, *, target, args, **kwargs):
        queued.append((target, args))
    def start(self):
        pass

old = SimpleNamespace(camera_id=1, marker="old", model_dump_json=lambda: "same")
new = SimpleNamespace(camera_id=1, marker="new", model_dump_json=lambda: "same")
with patch("app.camera.pipeline_manager.threading.Thread", DeferredThread):
    registry.request_start(old)
    registry.stop(1)
    registry.request_start(new)
for target, args in queued:
    target(*args)

root = Path("models")
tracker_config = lambda p, t: Path("app/detection/tracker_configs") / (t + ".yaml")
caps = {"openvino_available": True, "cuda_available": False}
for profile in ("auto", "emergency", "compatibility", "balanced", "high_accuracy"):
    selection = select_detector(processing_profile=profile, runtime_backend="auto", tracker_profile="auto",
                                capabilities=caps, models_root=root, tracker_config_path=tracker_config)
    print("selection", profile, selection.effective_profile, selection.runtime_backend, selection.model_name)
tracker = object.__new__(YoloPersonTracker)
tracker._lock = threading.Lock()
tracker.effective_profile = "emergency"
print("emergency-runtime-fallback", tracker._fallback_after_runtime_failure(RuntimeError("synthetic load failure")))

sex = daily_sex_counts([{"visitor_id": "seen", "sex_model": "test", "sex_weight": 1, "sex_logit_sum": 1.0}],
                       {"seen"} | {f"unseen-{i}" for i in range(99)})
print("sex-low-evidence", sex)
for path in sorted(Path("evaluation/ground-truth").glob("*/labels.template.json")):
    labels = json.loads(path.read_text())
    print("ground-truth-template", path.parent.name, {k: type(v).__name__ for k, v in labels.items()})
    print("template-sample", str(labels)[:280])
PY
~~~

~~~text
after-context-switch scope-b scope-a False
next-start scope-b scope-a True
accepted-fingerprint old True
selection auto compatibility openvino yolo11n
selection emergency emergency openvino yolo11n
selection compatibility compatibility openvino yolo11n
selection balanced balanced openvino yolo11s
selection high_accuracy high_accuracy openvino yolo11m
emergency-runtime-fallback False
sex-low-evidence DailySexCounts(male_count=50, female_count=50, state='estimated', evidence_share=0.01, models=('test',))
ground-truth-template cctv-controlled-occlusion {'clip': 'str', 'cache': 'str', 'instructions': 'str', 'source_people': 'dict', 'source_spans': 'dict'}
template-sample {'clip': 'evaluation/clips/cctv-controlled-occlusion-40s.mp4', 'cache': 'evaluation/cache/cctv-controlled-occlusion-balanced-5fps.jsonl', 'instructions': 'Give every detector track (#ID in label-sheet.jpg) the name of the real person it shows, using the same name for the same per
ground-truth-template cctv-dense-doorway {'clip': 'str', 'cache': 'str', 'instructions': 'str', 'source_people': 'dict', 'source_spans': 'dict'}
template-sample {'clip': 'evaluation/clips/cctv-dense-doorway-60s.mp4', 'cache': 'evaluation/cache/cctv-dense-doorway-balanced-3fps.jsonl', 'instructions': 'Give every detector track (#ID in label-sheet.jpg) the name of the real person it shows, using the same name for the same person. Use null 
~~~

The combined initial capabilities/template probe additionally printed the following after the capability output.

~~~text
cctv-controlled-occlusion tracks 38 filled 0
cctv-dense-doorway tracks 69 filled 0
~~~

**In-memory SQLite backup merge**

From desktop-tanaw/ml-service, exit 0.

~~~sh
PYTHONDONTWRITEBYTECODE=1 .venv/bin/python -B -c '
import json
import sqlite3
from datetime import UTC, datetime
from app.storage.repositories.local_backup_repository import _restore_day
now = datetime(2026, 11, 25, 3, tzinfo=UTC)
date = "2026-11-25"
metrics = {"unique_count": 12, "confirmed_unique_count": 12, "qualified_observations": 12, "entries": 12, "exits": 2}
db = sqlite3.connect(":memory:")
db.row_factory = sqlite3.Row
db.execute("create table establishment_daily_summaries (business_date text primary key, metrics_json text, policy_version integer, finalized integer, updated_at text)")
db.execute("insert into establishment_daily_summaries values (?, ?, 1, 0, ?)", (date, json.dumps(metrics), now.isoformat()))
restored = _restore_day(db, {"business_date": date, "metrics": metrics}, now.date(), now)
result = json.loads(db.execute("select metrics_json from establishment_daily_summaries").fetchone()[0])
print("same-device-snapshot", "restored", restored, "unique", metrics["unique_count"], "->", result["unique_count"], "entries", metrics["entries"], "->", result["entries"])
'
~~~

~~~text
same-device-snapshot restored 1 unique 12 -> 24 entries 12 -> 24
~~~

**UI review tooling**

~~~sh
test -x "$HOME/.impeccable/bin/impeccable" && IMPECCABLE_BIN="$HOME/.impeccable/bin/impeccable" /home/ggervzsss/.agents/skills/impeccable/scripts/impeccable context --target desktop-tanaw/src/features/camera/components/OpenSpaceOverlay.tsx
~~~

Exit 1 with no output. The executable check failed and the launcher was not run. The design guide was read directly to preserve the read-only scope.

~~~text
$ python3 -B /home/ggervzsss/.agents/skills/ui-ux-pro-max/scripts/search.py 'dragging movements' --domain ux -n 2
## UI Pro Max Search Results
**Domain:** ux | **Query:** dragging movements
**Source:** ux-guidelines.csv | **Found:** 1 results

### Result 1
- **Category:** Accessibility
- **Issue:** Dragging Movements
- **Platform:** All
- **Description:** WCAG 2.2 AA requires a single-pointer alternative for author-controlled drag operations
- **Do:** Add buttons menus or tap-to-move controls and retain keyboard operation
- **Don't:** Make dragging the only way to reorder resize or select
- **Code Example Good:** Move up and Move down buttons beside drag handle
- **Code Example Bad:** drag handle only
- **Severity:** High
~~~


