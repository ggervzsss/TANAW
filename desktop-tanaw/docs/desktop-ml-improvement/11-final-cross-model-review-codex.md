# Final independent cross-model review — Codex

**Recommendation: Not ready for human review.** The contract bump leaves a failing ML
test and blocks both distribution build paths at runtime verification. The renderer
backup path also needs an explicit compatibility check across service replacement.
The unattended performance gains and the targeted reliability fixes have evidence,
with the limits below.

I reviewed the uncommitted `ml-service-improvements` worktree against `ff2ef017`
(`origin/new-ui`), using the audit, plan, ledger, implementation reviews, benchmark
report and draft final report. The tracked diff at inspection was 52 files with 3,473
insertions and 653 deletions. There were 31 additional untracked source, test, and
documentation files before this review was added. All were under `desktop-tanaw/`.

## Final-fix verdicts

| Item | Verdict | Evidence |
| --- | --- | --- |
| R2F-CX-001 | **Verified** | The raw stream iterator owns its subscriber count and releases it in `finally`. Subscriber reads leave the direct-request demand timer alone. After acquiring the per-camera encode lock the reader selects the latest slot, checks the cache, and publishes a JPEG only for its still-current generation and a forward cursor. The queued-viewer and subscriber-demand regressions passed. [Iterator](../../ml-service/app/main.py#L351) · [Cache](../../ml-service/app/camera/camera_manager.py#L1034) · [Tests](../../ml-service/tests/test_live_camera_stream.py#L308) |
| R2F-CX-002 | **New issue** | The harness now launches N subscriber viewers per camera, reads reader-thread CPU from Linux `/proc`, and hooks frame hand-off and detector returns on both revisions. The timestamp origin changed between revisions, and failed, missing, or reconnecting cameras can evade the validity check. See FIN-CX-004 and FIN-CX-005. [Viewers](../../ml-service/scripts/benchmark_live_pipeline.py#L147) · [CPU](../../ml-service/scripts/benchmark_live_pipeline.py#L175) · [Hooks](../../ml-service/scripts/benchmark_live_pipeline.py#L206) |
| R2F-CX-003 | **Verified** | The capture worker increments the source index once per successful grab, before the demand decision or retrieve. A failed grab adds nothing. The mixed failed-retrieve regression passed. [Worker](../../ml-service/app/camera/capture_worker.py#L54) · [Test](../../ml-service/tests/test_capture_worker.py#L196) |
| R2F-CX-004 | **Verified** | The same 15-second gap threshold withdraws the warning and clears its history and latch when samples resume. The post-gap test passed and exercises the first new completion. [Rate logic](../../ml-service/app/camera/camera_manager.py#L1356) · [Test](../../ml-service/tests/test_processing_rate_telemetry.py#L146) |
| R2F-CX-005 | **Verified** | Both counting modes mark analysis after the detector returns. The completion recorder checks that flag after validating the stream generation. A separate one-frame probe through the actual calibration processing loop published a preview frame, with zero detector calls, zero completed analyses and empty analysis age percentiles. [Recorder call](../../ml-service/app/camera/camera_manager.py#L1234) · [Doorway](../../ml-service/app/camera/camera_manager.py#L1613) · [Open Space](../../ml-service/app/camera/camera_manager.py#L1998) |
| Raw-viewer cadence | **Verified** | `_viewer_grant_at` is taken from monotonic time at the grab demand check, compared against 0.9 times the configured preview interval. The regression grants all five scripted 20 fps grabs at a 24 fps preview setting. This verifies capture demand under that cadence. MJPEG delivery still depends on encoding and client consumption. [Demand](../../ml-service/app/camera/camera_manager.py#L1072) · [Test](../../ml-service/tests/test_live_camera_stream.py#L374) |
| FIN-1 | **New issue** | Both runtime constants and the browser/Electron health fixtures use 3. The Electron contract unit test accepts 3 and deliberately rejects 2 and 4. The managed startup and rebind negotiation reject 2. The Python default and test, two release scripts, and request dispatch still leave gaps. See FIN-CX-001 through FIN-CX-003. [Electron contract](../../electron/ml-service-contract.ts#L2) · [ML contract](../../ml-service/app/main.py#L58) · [Electron test](../../tests/unit/electron/ml-service-contract.test.ts#L15) |

## New findings

### FIN-CX-001 · High · Distribution verification rejects the bundled service

The bundled verifier still expects contract 2. Both Linux and Windows distribution runners
invoke `ml:bundle`, which runs it after PyInstaller. A healthy contract-3 binary is repeatedly
rejected until the verifier fails. The independently invoked installed-app verifier also
asserts 2 and fails after reading authenticated health. Synchronize both release probes with
the runtime contract and verify the release path. The ordinary Electron E2E suite exercises
a fake sidecar and its build command does not invoke `ml:bundle`. [Runtime verifier](../../scripts/verify-ml-runtime.mjs#L47) · [Installed verifier](../../scripts/verify-installed-application.mjs#L114) · [Bundle command](../../package.json#L38) · [Windows runner](../../scripts/run-distribution-build.mjs#L17) · [Linux runner](../../scripts/run-linux-distribution-build.mjs#L18)

### FIN-CX-002 · Medium · Python still pins contract 2 in a test and the health model

The real health builder explicitly sets 3. The test asserts that its constant is 2, failing
with `AssertionError: 3 != 2`. `HealthResponse` also defaults to 2, so the API schema and
any direct construction without an explicit override still describe the old contract.
The test and model need to agree with the runtime definition. [Failing assertion](../../ml-service/tests/test_api_contract.py#L63) · [Health model](../../ml-service/app/config/camera_config.py#L229) · [Health builder](../../ml-service/app/main.py#L397)

### FIN-CX-003 · Medium · Backup requests can bypass service compatibility negotiation

Managed Electron startup and bind have a compatibility check. An already-open renderer's
backup runner checks its session and the export's establishment, then dispatches the pending
write through the generic proxy. The proxy allows the route and forwards it without checking
the current process's negotiated contract or binding. A stale renderer-ready state during a
sidecar replacement can therefore send it to a reachable incompatible service that answers
the export. The supported renderer development fallback also permits a directly bound
contract-2 service to export reconciled data and receive this POST. The old export lacks a
ledger ID, and the old service responds with 404 for the new route. In that case the runner
retries and cloud backup stalls before its PUT. Gate these versioned backup operations on
the negotiated contract for the current service instance, and cover a mixed-version service
through the backup path. [Startup probe](../../electron/services/ml-service-supervisor.ts#L131) · [Generic proxy](../../electron/services/ml-service-supervisor.ts#L467) · [Context-ready gate](../../src/features/sync/hooks/useDesktopCloudSync.ts#L68) · [Export and scope](../../src/features/sync/services/local-backup.ts#L166) · [Pending write](../../src/features/sync/services/local-backup.ts#L308) · [Direct fallback](../../src/features/camera/services/ml-service.ts#L430)

### FIN-CX-004 · Medium · Frame-age origin differs across the benchmark revisions

The harness subtracts the frame's stored timestamp from hand-off time in both revisions.
At `ff2ef017`, the capture worker resizes then publishes without an explicit timestamp, and
the camera manager stamps the frame within the publication lock. The final worker stamps
after retrieval and before resize and lock acquisition. Thus final age includes resize and
publication delay that the baseline omits. An unchanged path can appear slower by that
amount, and the viewer-open difference cannot all be attributed to queuing or cadence.
Use the same capture or publish boundary in both revisions before claiming matched
percentiles, or disclose the different origins alongside the existing numbers.
Detector completion counts are a separate throughput measure. [Benchmark hand-off](../../ml-service/scripts/benchmark_live_pipeline.py#L210) · [Final timestamp](../../ml-service/app/camera/capture_worker.py#L76) · [Final publication](../../ml-service/app/camera/camera_manager.py#L1170) · [Reported method](10-final-benchmarks.md#method)

### FIN-CX-005 · Low · The benchmark can mark a failed scenario valid

The validity expression considers only cameras whose final status is `running`.
An all-failed or empty scenario yields `all([]) == True`. In a multi-camera run,
a reconnecting or absent camera can escape the detector-hook check. The remaining
pipeline can then produce plausible throughput and CPU savings for a requested camera
count it never sustained. Require expected camera coverage and explicit progress for
each measured camera, and flag reader turnover when interpreting thread CPU deltas.
The published rows show nonzero rates for every listed camera, so this is a harness
failure mode rather than evidence that a published row had zero work. [Result validation](../../ml-service/scripts/benchmark_live_pipeline.py#L320) · [Reader CPU](../../ml-service/scripts/benchmark_live_pipeline.py#L175)

## Independent assessment

| Area | Verdict | Evidence and limits |
| --- | --- | --- |
| Original objectives | **Partially** | The approved batches deliver concrete day boundary, backup, recovery, capture, and operator workflow changes. The broader brief includes detection, tracking and demographic accuracy, target accelerators, desktop performance and long-running stability. Those objectives have limited or no measurements this cycle. [Brief](audit-brief.md#5-primary-engineering-objectives) · [Approved plan](05-implementation-plan.md) |
| Validated findings | **Partially** | Spot checks support the main closed findings: pending-upload proof avoids reimporting a direct self-successor and ledger/revision checks guard acknowledgement (F-DATA-1); start identity and generation fence publication under the current establishment (F-DATA-2); queue barriers and saved profiles govern ordinary Stop, recovery and tripwire edits (F-REL-1/2); runtime fallback excludes failed pairs (F-REL-4); dirty markers commit with inputs and clear with rebuilt data (F-PERF-1). Targeted tests passed across these seams. Deferred and rejected items remain as recorded. The final contract and benchmark fixes have the open findings above. [Ledger](findings-ledger.md) · [Backup recovery](../../src/features/sync/services/local-backup.ts#L230) · [Start fencing](../../ml-service/app/camera/pipeline_manager.py#L288) · [Camera queue](../../electron/services/camera-command-queue.ts#L1) · [Fallback](../../ml-service/app/detection/yolo_detector.py#L357) · [Rebuild](../../ml-service/app/storage/repositories/establishment_repository.py#L108) |
| Measurable performance | **Partially** | The paced clip exercises real decode, detection, tracking, ReID and SQLite. On the tested CPU host, unattended results support large reader CPU savings (80–93%), four-camera detector throughput improvement (0.43 to 0.94 fps per camera) and lower four-camera RSS (1,599 to 1,243 MB). One-camera throughput was flat. The two-camera +31% figure is directional given the documented ±25% variation, thermal drift and sequential order. Per-extra-camera model RSS fell by about 25 MB for both profiles. The checkpoint's flat roughly 5 ms and code path support structural improvement. The 670 ms baseline was concurrently loaded, so the exact speedup and effects on writer wait and report read tails remain unverified. After the viewer fix, capture-thread CPU was roughly baseline with viewers, so the plan's 25% capture-CPU target was shown for unattended use only. One viewer pair was near parity (4.05 vs 4.13 fps) and one returned 2.58 vs 4.03 fps. Thermal effects are plausible and unconfirmed. The harness bypasses HTTP/browser overhead, and the viewer-open comparison remains open. [Live and component measurements](10-final-benchmarks.md) · [Acceptance targets](05-implementation-plan.md#2a-claude-checkpoint-off-the-write-path-f-perf-1-r7) |
| Counting consistency and accuracy | **Partially** | The four recorded fixed-detection replays preserve entries, exits and final occupancy (13/12/3, 14/13/4, 6/7/4, 6/7/4). The two local label templates contain 0/69 and 0/38 filled source-person mappings. No ground-truth accuracy comparison is possible. Fixed detections do not exercise changes in live sampling, runtime fallback, or ReID queue pressure. Targeted cases validate Manila date assignment, delayed identity enrichment and per-camera evidence. [Replay results](10-final-benchmarks.md#counting-regression-fixed-detections) · [Doorway timing tests](../../ml-service/tests/test_doorway_frame_time.py#L58) · [Day figures tests](../../ml-service/tests/test_camera_day_figures.py) |
| Regressions | **Not achieved** | FIN-CX-001 and FIN-CX-002 introduce reproducible verification failures. A mixed-version backup failure is possible as described in FIN-CX-003. No failure appeared in the other targeted tests. The post-fix viewer-open throughput outlier remains unresolved. |
| Maintainability | **Partially** | Shared start payload mapping, explicit queue and registry ownership, per-camera ReID state, and transactional rebuild state make intent clearer. The camera manager and supervisor grew substantially and now coordinate more state across locks and asynchronous operations. Three stale contract expectations plus the stale model default show the cost of version duplication. [Shared mapping](../../src/shared/camera-start-request.ts) · [Shared ReID](../../ml-service/app/reid/person_reid.py#L268) · [Camera manager](../../ml-service/app/camera/camera_manager.py) · [Supervisor](../../electron/services/ml-service-supervisor.ts) |
| Security and privacy | **Achieved for the managed flow reviewed** | Electron obtains reusable camera credentials in the main process and new intent writes store a scope and performance overrides. Legacy intent data is filtered on read and can remain in its existing encrypted record until a subsequent write. Managed local HTTP and WebSocket traffic use a launch token, and the renderer proxy restricts destination and route. Raw frames remain local. Backup mutations compare the establishment and ledger, and diagnostics redact RTSP userinfo and tokens. The pre-existing tokenless standalone mode and the backup-route lifecycle-lock gap (R1-CL-2) remain deferred. [Supervisor](../../electron/services/ml-service-supervisor.ts#L163) · [Intents](../../electron/stores/camera-counting-intent-store.ts#L92) · [Proxy policy](../../electron/ml-service-request-policy.ts#L23) · [HTTP auth](../../ml-service/app/main.py#L95) · [WebSocket auth](../../ml-service/app/main.py#L289) · [Backup scope](../../ml-service/app/api/reporting.py#L179) · [Log redaction](../../electron/ml-service-diagnostics.ts#L5) |
| Desktop workflows | **Partially** | Targeted tests cover report freshness, Stop and startup fencing, lost backup acknowledgements, fallback, and raw streaming. The supplied pre-bump results were 499 desktop unit tests, 68 browser E2E cases and 7 Electron E2E cases. Earlier review records keyboard zone creation and light/dark checks. The post-bump gates are the orchestrator's run and were pending during this review. Real camera reconnect, offline operation on target hardware and native installed workflows remain field checks. [Round 2 review](08-round-2-review.md) · [Workflow state](00-workflow-state.md) |
| Backend / portal and local HTTP compatibility | **Partially** | Tracked diff and untracked inventory contain zero backend or portal files. The renderer continues to send backend backup `schemaVersion: 1` and its existing revisioned upload fields. Ledger IDs, digests and pending markers are local ML details. A matched 3/3 desktop and service use the new routes and nullable counts together. Contract 2 is intentionally incompatible with the new desktop backup protocol. Managed negotiation and the remaining dispatch gap are distinguished in FIN-CX-003. [Renderer upload shape](../../src/features/sync/services/local-backup.ts#L78) · [Backend revision handling](../../../backend-tanaw/app/features/monitoring/backups.py#L43) · [Local API](../../ml-service/app/api/reporting.py#L186) |
| Packaging and SQLite | **Partially** | Canonical revision 001 includes `establishment_dirty_days` and the seeded `server_backup_state` ledger ID and pending-upload columns. Its checksum changes with the schema. Recreate existing development databases under the pre-production policy. Fresh schema tests passed. PyInstaller and electron-builder configuration are outside the diff. The bundle verification command and installed-app check reject contract 3, so the packaging workflow is affected. No distribution build or installed binary was run in this review. [Revision](../../ml-service/app/storage/migrations/revisions/revision_001_initial_schema.py#L138) · [Dirty table](../../ml-service/app/storage/establishment_schema.py#L50) · [Migration policy](../../../AGENTS.md#database-schema-and-migration-policy) |

## Open risks, in priority order

1. **Release and compatibility gates.** Resolve the stale contract checks, add mixed-version
   backup coverage, then confirm the final gates. The full build verification is separate
   from the Electron E2E build.
2. **Unmeasured real-world counting accuracy.** Label representative footage before drawing
   accuracy conclusions. This host's two- and four-camera rates also fall below the
   warning threshold. Improved throughput alone cannot establish accurate live counts.
3. **Preview-open throughput and target environment coverage.** Retain the 2.58 fps outlier
   as unresolved. Recheck with comparable timestamps and repeated pairs on target
   hardware, including real RTSP, Windows, accelerator paths and long-running monitoring.
4. **Busy-day SQLite contention.** A synthetic rebuild held the writer for about 483 ms
   at 6,000 observations and 12,000 intervals. The 15-second throttle covers interval-only
   live rebuilds. Fresh readers and observation changes can still trigger a full rebuild,
   so concurrent camera writer wait and report latency need measurement.
5. **Ambiguous backup outcomes.** D2 preserves current local data when an earlier upload
   cannot be proven from the latest server copy. This can forgo remote-only data in a
   multi-device race. The deferred route binding window is tracked separately in R1-CL-2.

## Review checks and conditions

- `git diff --check ff2ef017` passed. I scanned added tracked lines and every untracked file
  for credential literals, token/key formats, URL userinfo, binary data and large files.
  The credential-like matches were four synthetic literals in an Electron test. No
  real credentials, private footage, model weights, SQLite files, build outputs or
  large artifacts appeared. The review docs contain development paths, hardware,
  fixture names and summarized metrics. I found no sensitive records or secrets there.
- Targeted pytest observed **98 passed, 1 failed** across two runs. The failure is the
  stale assertion in FIN-CX-002. The targeting included stream, capture, telemetry,
  API contract, startup fencing, checkpoint, backup, fallback, business-day figures,
  doorway timing and fresh migration tests. I also ran the synthetic one-frame preview
  probe. The orchestrator owns the full gates. I did not run E2E, builds, benchmarks
  or the full pytest suite.
- Before handoff, resolve FIN-CX-001 through FIN-CX-003, confirm the post-bump gates, and
  update the benchmark and final report to qualify frame age, preview throughput,
  checkpoint timing and test results. The remaining hardware and accuracy limitations
  can accompany human review as explicitly scoped unknowns. No production-readiness
  conclusion follows from this review.

## Re-check of FIN-CX fixes

I re-checked the uncommitted worktree against `ff2ef017`. The verdicts below supersede
the original recommendation and finding status above.

| Finding | Verdict | Evidence |
| --- | --- | --- |
| FIN-CX-001 | **Verified** | Both verifiers now require contract 3. The Electron test compares their assertions and the Python constant against `ML_API_CONTRACT_VERSION`. The focused test passed. This verifies version alignment in source. The bundled and installed probes themselves were outside this re-check. [Runtime verifier](../../scripts/verify-ml-runtime.mjs#L47) · [Installed verifier](../../scripts/verify-installed-application.mjs#L114) · [Parity test](../../tests/unit/electron/ml-service-contract.test.ts#L64) |
| FIN-CX-002 | **Verified** | The Python constant is 3. The health builder and the model default use that constant. The Python API contract file passed all five tests, including the value, model default and authenticated health response. [Constant](../../ml-service/app/config/api_contract.py#L9) · [Builder](../../ml-service/app/main.py#L400) · [Model](../../ml-service/app/config/camera_config.py#L233) · [Tests](../../ml-service/tests/test_api_contract.py#L63) |
| FIN-CX-003 | **New issue** | The fix closes the original sequence where contract 2 answers the export. The shared `exportForSession` rejects a non-string ledger ID or missing pending marker before the flow can restore, acknowledge, write a pending marker or PUT. The old-export test passed. A contract-3 export followed by a contract-2 mutation is still possible for a reachable replacement. See FIN-CX-006. [Export guard](../../src/features/sync/services/local-backup.ts#L174) · [Old-export test](../../tests/unit/renderer/features/sync/services/local-backup.test.ts#L219) |
| FIN-CX-004 | **Not verified** | The benchmark report correctly places the old timestamp after resize inside publication and the new one after retrieval before resize and publication. Its claim that a lower measured age is a real improvement should be scoped to the observed runs. A higher age can reflect the extra work in the interval, whose contribution was not measured. The draft final report still presents the p95 table without the two timing boundaries. No matched-origin remeasurement is recorded. [Method](10-final-benchmarks.md#method) · [Final report table](12-final-report.md#10-before-and-after-performance) · [Final capture](../../ml-service/app/camera/capture_worker.py#L76) |
| FIN-CX-005 | **New issue** | For positive camera counts, the validity checks reject absent or failed edge cameras, zero detector progress, and reader thread turnover. Invalid runs carry reasons. A normal two-camera smoke run is consistent with those checks. The harness still accepts reconnects inside one reader thread and accepts an empty request when passed zero cameras. See FIN-CX-007. [Validity checks](../../ml-service/scripts/benchmark_live_pipeline.py#L332) |

### FIN-CX-006 · Medium · A backup mutation can reach a replacement contract-2 service

After a contract-3 export, later requests reuse the URL without pinning the service
instance. If contract 2 is reachable at that URL and bound to the same establishment
with a matching expected revision, especially in the standalone development flow,
there are three outcomes:

- A replacement before `POST /backup/local/pending` fails safely for the cloud write.
  Contract 2 has no pending route, so the renderer receives a failure before its PUT.
- A replacement before `POST /backup/local/restore` can merge into the replacement
  database and mark it reconciled. The request contains the establishment and expected
  revision and carries no ledger identity. An equal revision on a different database
  is enough for the older restore to proceed.
- A replacement before `POST /backup/local/revision` can return success and advance
  the wrong database's reconciliation state, including after the cloud PUT succeeded.
  An in-memory probe of the `ff2ef017` request model accepted the contract-3 request
  and discarded both `ledger_id` and `expected_pending_upload`. The baseline route
  then writes the revision after the establishment and revision checks. The renderer
  treats a successful response as acknowledgement.

Restore and acknowledgement can both mutate the replacement database. Ensure versioned mutations cannot be
accepted by contract 2 and require the restore to match the ledger that was exported.
Add a regression that swaps the responding service between export and mutation. The
baseline route and request model are at `ff2ef017:desktop-tanaw/ml-service/app/api/reporting.py:149`
and `ff2ef017:desktop-tanaw/ml-service/app/config/report_config.py:324`.
[Restore dispatch](../../src/features/sync/services/local-backup.ts#L272) ·
[Acknowledgement dispatch](../../src/features/sync/services/local-backup.ts#L227) ·
[Pending write before PUT](../../src/features/sync/services/local-backup.ts#L313) ·
[Generic proxy](../../electron/services/ml-service-supervisor.ts#L467)

### FIN-CX-007 · Low · Reader identity does not detect an in-thread reconnect

The same capture worker releases and reopens the source inside its outer loop.
`_mark_reconnecting` invalidates the stream generation while the native thread
survives. A camera can be running at both edges and complete detector calls before
and after the gap, with the same reader IDs. The result still says the whole window
was valid. An in-memory probe of the validity statements returned no reasons on
that input. The same probe returned no reasons for zero cameras, which the CLI
accepts. Compare each camera's stream generation across the window in addition to
checking reader identity, and require a positive camera count. The benchmark report
should describe reader turnover separately from reconnect detection. The published
rows predate the new validity rules. [Capture loop](../../ml-service/app/camera/capture_worker.py#L40) ·
[Reconnect handling](../../ml-service/app/camera/camera_manager.py#L1131) ·
[Generation telemetry](../../ml-service/app/camera/camera_manager.py#L879) ·
[Validity and CLI](../../ml-service/scripts/benchmark_live_pipeline.py#L332) ·
[Benchmark wording](10-final-benchmarks.md#method)

### Checks and recommendation

The contract and backup Vitest files passed **37 tests**. The Python API contract
file passed **5 tests**. The contract search across `desktop-tanaw` found contract 3
in the Python and Electron definitions, the two release verifiers and the positive
fixtures. The unit tests deliberately use 2 and 4 for rejection. There was no other
stale executable contract pin. The in-memory probes above ran without launching a
benchmark or replacing a service.

**Not ready for human review.** Close the mixed-version mutation window, correct the
harness reconnect check and final-report benchmark wording, and record the results
of the full gates. Keep the old benchmark rows qualified by their timestamp origins
and earlier validity rules. Report the packaged verification separately from the
Electron E2E run.

## Second re-check

| Finding | Verdict | Evidence |
| --- | --- | --- |
| FIN-CX-006 | **Verified** | Restore, pending writes and revision acknowledgements use only `POST /backup/local/ledger/{restore,pending,revision}`. The `ff2ef017` app reported contract 2 and returned 404 for all three requests in a TestClient probe. Its backup export was unchanged. With two fresh contract-3 databases bound to the same establishment at the same revision, all three requests carrying the first database's ledger received 409 from the second, whose export remained unchanged. The export guard remains in place. [Renderer routes](../../src/features/camera/services/ml-service.ts#L284) · [Export guard](../../src/features/sync/services/local-backup.ts#L175) · [Restore validation](../../ml-service/app/config/report_config.py#L314) · [API routes](../../ml-service/app/api/reporting.py#L158) |
| FIN-CX-007 | **Verified** | The harness reads the first and last `camera_states()` snapshots. Both revisions put `model_status()["stream_generation"]` in each camera's health via `_health_for_pipeline`. In `ff2ef017`, see `pipeline_manager.py:695,737–747` and `camera_manager.py:742–751,871,947`. The final reconnect path still advances the generation. An in-memory check of the harness statements accepted equal generations, rejected a generation change with the same reader ID and positive detector progress, and raised for zero and negative camera counts. [Window validation](../../ml-service/scripts/benchmark_live_pipeline.py#L333) · [Count guard](../../ml-service/scripts/benchmark_live_pipeline.py#L204) · [Final health](../../ml-service/app/camera/pipeline_manager.py#L859) · [Final generation](../../ml-service/app/camera/camera_manager.py#L879) · [Reconnect](../../ml-service/app/camera/camera_manager.py#L1131) |
| FIN-CX-004 | **Verified** | The benchmark method states that the baseline stamps during publication after resize and that the final worker stamps after successful retrieval before resize and publication. Section 10 of the final report now gives those same origins and states that the rows used the earlier detector-progress rule and were never rerun under the new checks. The origin shift lengthens the final measurement interval. Its size remains unmeasured, and the viewer-open difference remains unresolved. See FIN-CX-008 for a separate sampling-description issue. [Benchmark method](10-final-benchmarks.md#method) · [Final report](12-final-report.md#10-before-and-after-performance) · [Final capture](../../ml-service/app/camera/capture_worker.py#L76) |

A service replacement can receive a request because the renderer reuses the URL.
Contract 2 has no matching routes. For contract 3, restore carries the exported
ledger and checks it with the revision and expected null pending marker inside its
transaction. Pending and revision writes check the ledger, revision and expected
marker before writing. The scope is the logical SQLite ledger. An external copy
that preserves the ledger ID and matching state is indistinguishable to these
checks. Fresh databases generate new ledger IDs. The desktop search found the old
mutation paths only in historical Markdown and explicit rejection tests. No
renderer caller or E2E mock uses them. [Restore dispatch](../../src/features/sync/services/local-backup.ts#L272) ·
[Transactional guards](../../ml-service/app/storage/repositories/local_backup_repository.py#L66) ·
[Restore guard](../../ml-service/app/storage/repositories/local_backup_repository.py#L244) ·
[Ledger seed](../../ml-service/app/storage/migrations/revisions/revision_001_initial_schema.py#L138)

### FIN-CX-008 · Low · The benchmark method overstates which frames enter the age sample

The method says there is one sample per analysed frame. The age hook records at
hand-off. Throughput counts a detector return while the window is open. A frame
handed off just before the window closes can contribute to the age percentiles
while its detector call finishes after the window and contributes no throughput.
The harness comment also calls the stored timestamp the capture time in both
revisions. Describe the age percentiles as hand-off samples and refer to the
stored timestamp, whose origin differs by revision. This is a wording issue.
[Method](10-final-benchmarks.md#L25) ·
[Age and throughput hooks](../../ml-service/scripts/benchmark_live_pipeline.py#L217) ·
[Window close](../../ml-service/scripts/benchmark_live_pipeline.py#L287)

### Checks and recommendation

The focused Python runs passed **36 distinct tests** across API contract, local
backup and checkpoint rebuild. The focused Vitest run passed **36 tests** across
renderer backup and Electron request policy. The two TestClient probes and the
in-memory harness checks passed.

**Ready for human review once the orchestrator records passing full gates.**
FIN-CX-008 is a nonblocking documentation correction. The reported benchmark rows
retain their original timing origins and validity rule. Packaged runtime
verification and target-hardware behavior are outside this re-check.
