# TANAW Round 2 review

Reviewed batches 2A–2D in the `ml-service-improvements` checkout against `ff2ef017`, including new files. The review follows the [Round 2 plan](05-implementation-plan.md#round-2-performance-efficiency-ux), requirements 7–10 in the [plan review](06-plan-review.md#changes-to-the-implementation-plan), and the [paced baseline](01-environment-and-baseline.md#round-0-paced-multi-camera-baseline-live-pipeline).

| Batch | Verdict | Basis |
| --- | --- | --- |
| 2A · Checkpoint and rebuild | **Rework** | Committed inputs can disappear from the rebuild queue, readers can see a pre-commit summary, and startup can finalize stale data. |
| 2B · On-demand capture and raw preview | **Rework** | The processing slot can provide an old frame after a long inference, simultaneous viewers duplicate JPEG work, and the current measurements cannot establish the target. |
| 2C · Shared ReID sessions | **Accept with fixes** | Shared lifetime and per-camera state are sound in the inspected paths. Tighten the cache key and regression tests, and complete the isolated workload measurement. |
| 2D · Telemetry and notice | **Accept with fixes** | The timing fields distinguish capture-to-start, inference and capture-to-completion. The notice needs a fresh sample window and reconnect reset. |

## 2A · Checkpoint and rebuild

### R2-CX-001 · High · Rollback loses committed rebuild work

**Evidence.** `rebuild_changed_days()` removes the whole batch before work starts, restores only the failing day and later days on a rebuild exception, and updates the throttle timestamp before commit. A two-day midnight batch that failed on the second day rolled back both writes. The retry processed only the second day. An outer write transaction that raised after a successful rebuild also left the already-committed checkpoint absent from the next fresh summary. Report submission joins this transaction and can raise after the snapshot read on version, metrics or demographic validation. Conversely, a dirty mark is currently recorded before its input transaction commits and survives a rollback of those inputs.

**Suggested fix.** Keep dirty versions valid through the outer transaction and acknowledge the processed versions only on commit. Leave all previously committed marks available for retry after any rollback, and advance the throttle on commit. A dirty-day table updated in the same transaction as inputs and drained in the same transaction as summaries would also protect work across process exits. Test the later-day failure and a rejected report submission followed by a fresh read.

[Dirty mark and rebuild transaction](../../ml-service/app/storage/repositories/establishment_repository.py#L99) · [Outer transaction](../../ml-service/app/storage/local_database.py#L70) · [Submission validation](../../ml-service/app/storage/repositories/establishment_report_repository.py#L143)

### R2-CX-002 · Medium · A fresh reader can bypass a rebuild during commit

**Evidence.** Acquisition follows SQLite writer then rebuild lock, so the nested submission path has the correct lock order. The context managers exit in reverse order. When the rebuild lock is released, the dirty map is already empty and the transaction may still be uncommitted. I paused the writer at that boundary. A second initialized repository skipped the flush and its SQLite read returned the old peak of 3. The committed peak was 8. The existing concurrency test pauses inside `rebuild_day()`, before this window.

**Suggested fix.** Use the commit-aware dirty ownership from R2-CX-001 so a fresh reader still sees outstanding work or waits on the SQLite writer until the rebuild commits. Keep SQLite writer acquisition ahead of any rebuild mutex. Test the pre-commit window as well as a write racing a rebuild.

[Fast path and context managers](../../ml-service/app/storage/repositories/establishment_repository.py#L124) · [Summary read](../../ml-service/app/storage/repositories/establishment_repository.py#L659) · [Existing concurrency test](../../ml-service/tests/test_checkpoint_rebuild.py#L113)

### R2-CX-003 · High · Startup can finalize the stale summary before recovery

**Evidence.** Enterprise binding calls cleanup before rebuilding recent days. After simulating loss of the in-memory dirty set, I ran the startup sequence at 10:00 Manila the next day. Cleanup finalized the previous day's peak at 3, and recovery could not apply the committed peak of 8 because its upsert respects finalization. The interval probe also added an empty current day because one matching interval adds both candidate dates regardless of overlap. That extra row can affect `days_available` and becomes eligible for backup export.

**Suggested fix.** Recover candidate days before finalizing them, and derive candidates from actual observations and overlapping intervals. Cover an outage spanning more than one local day within retention, or recover all outstanding days from durable dirty markers. Preserve already-finalized imported or historical summaries. Test after the midnight grace period with an existing stale row and assert that recovery creates only dates with evidence.

[Bind order](../../ml-service/app/camera/pipeline_manager.py#L157) · [Interval-only recovery](../../ml-service/app/storage/repositories/establishment_repository.py#L162) · [Finalized upsert guard](../../ml-service/app/storage/repositories/establishment_repository.py#L635) · [Cleanup cutoff](../../ml-service/app/storage/repositories/establishment_repository.py#L827)

### R2-CX-004 · Medium · Restore can finalize a past day with local inputs still pending

**Evidence.** Export forces a rebuild, while restore decides whether a local day exists by querying materialized rows. If a past day's local inputs committed but its first rebuild is pending, restoring the server day inserts a finalized row and the eventual rebuild cannot incorporate the local inputs. I reproduced a server peak of 3 taking precedence over a pending local peak of 8 for a day with no materialized row. This can follow a failed first rebuild or a late observation for a previously empty day.

**Suggested fix.** Flush pending local summaries in the same SQLite write transaction before deciding which days to restore, or check authoritative local inputs in that transaction and honor the existing local-day precedence. Cover a past interval or observation with pending rebuild work and a conflicting backup day.

[Restore entry point](../../ml-service/app/camera/pipeline_manager.py#L1040) · [Restore transaction](../../ml-service/app/storage/repositories/local_backup_repository.py#L242) · [Past-day precedence and finalization](../../ml-service/app/storage/repositories/local_backup_repository.py#L284)

### R2-CX-005 · Medium · Report refresh uses the throttled dashboard summary

**Evidence.** The summary API sends both date ranges and explicit report periods through `fresh=False`. The report revision refresh calls that endpoint alone, while submission recomputes a fresh snapshot inside its write transaction. A month-boundary checkpoint extended the prior month's coverage from 2,000 to 4,000 ms. The two reads produced different snapshot versions without any intervening input change, so submission can reject a just-refreshed version.

**Suggested fix.** Route explicit report periods through the fresh path and retain the interval throttle for live date-range callers. Test the report endpoint and snapshot-version comparison with an interval crossing the month boundary inside the throttle window.

[Summary API](../../ml-service/app/api/establishment.py#L23) · [Throttled registry read](../../ml-service/app/camera/pipeline_manager.py#L194) · [Revision refresh](../../src/features/reports/hooks/useReportsWorkspace.ts#L130) · [Version check](../../ml-service/app/storage/repositories/establishment_report_repository.py#L159)

## 2B · Capture and raw preview

### R2-CX-006 · High · An unseen frame can sit in the slot through a long inference

**Evidence.** Processing accepts any newer publication ID without an age check. Capture can decide to retrieve frame B while the waiter is still marked as waiting for frame A. If processing takes A while B is being retrieved or resized, B is published into the slot during inference. With zero viewers the slot then stays at B until the next wait, whose predicate immediately accepts B. CPU scheduling or camera-lock contention can widen this race. The first-frame seed can age before the first processing read as well. The normal start path warms the model before launching capture, so the loop's warmup call is generally already satisfied. A reconnect seed can still sit while prior-generation work winds down. I injected a same-generation 1.5 s-old unseen slot and the actual wait returned it immediately. This supplies a steady-state mechanism consistent with the reported 1.1–1.6 s p95 against the sub-0.1 s baseline for that comparison. The probe does not attribute the entire measured tail to this mechanism.

**Suggested fix.** Gate processing on a newer publication whose capture age is within a bounded window tied to source cadence, with a jitter allowance and a fallback when the source rate is unknown. An old slot should leave demand active until its replacement, with age checked when handing the frame to processing. Track the requested frame cursor or a demand token to avoid extra retrievals for a waiter already satisfied. Allow a recent preview frame to satisfy the same predicate. Keep this fix before detector admission so valid doorway frames already in inference retain Round 1's late-frame policy. Add a scripted slow-inference test with an in-flight second retrieve, and test startup/reconnect seeds. Under steady capture the one-second wait is a timeout ceiling and publication wakes it early. Waiting for the next source frame can still add one source interval to each unbuffered cycle and should be measured at a matched rate.

[Capture demand and retrieval](../../ml-service/app/camera/capture_worker.py#L52) · [Manager demand rule](../../ml-service/app/camera/camera_manager.py#L1021) · [Normal startup warmup](../../ml-service/app/camera/camera_manager.py#L440) · [Processing wait](../../ml-service/app/camera/camera_manager.py#L1356)

### R2-CX-007 · Medium · Concurrent raw viewers duplicate encoding and demand outlives disconnect

**Evidence.** Two callers can miss the same cache entry, copy the same frame and enter the encoder before either stores a result. A two-reader probe with a barrier inside the encoder observed two invocations for one frame. The existing test reads sequentially. The timestamp demand also keeps conversion eligible for five seconds after the last raw request, with no release in the stream iterator when its final viewer disconnects.

**Suggested fix.** Reserve a single in-flight encode for each generation/frame under the camera lock and let concurrent readers share its result. Keep JPEG work outside that lock and invalidate in-flight results by generation. Track raw subscriber lifetime in the stream iterator with cleanup in `finally`, and test simultaneous readers and last-viewer disconnect.

[Raw JPEG cache](../../ml-service/app/camera/camera_manager.py#L994) · [Demand grace](../../ml-service/app/camera/camera_manager.py#L98) · [MJPEG iterator](../../ml-service/app/main.py#L350) · [Sequential cache test](../../ml-service/tests/test_live_camera_stream.py#L191)

### R2-CX-008 · Medium · The benchmark still reports an invalid processed rate

**Evidence.** `processed_fps` subtracts source skips from the delta of publication IDs. Under on-demand capture the two counters use different sequences, so the result can go negative with healthy analysis. A successfully grabbed frame whose retrieve fails is also omitted from the new source sequence. The independent `analysed_fps` hook is the better comparison, but currently counts detector entry and needs a sanity check if it reports zero while live telemetry reports activity. The baseline also calls `YoloPersonTracker.track_people`, so a zero there should prompt checking startup/readiness and the hook independently. The harness caps viewers at the camera count and opens at most one raw reader per camera, reports process-wide CPU only, and samples the last reported age once a second. That can weight a stale or long-running frame multiple times at low FPS.

**Suggested fix.** Use a consistent source sequence for skips and a separate completed-analysis counter or completion hook for throughput. Check that baseline/current camera activity agrees with the hook, and derive frame-age percentiles once per completed frame. Run zero, one and two readers on the same camera, measure capture-thread CPU, and record the lock-wait, inference and latency split with the final paced results. Add failed-grab and failed-retrieve coverage with demand changes. The reported four-camera tail exceeds the one-frame allowance even before these measurement fixes. Matched-rate capture CPU savings and live RTSP behavior remain unverified.

[Source accounting](../../ml-service/app/camera/capture_worker.py#L54) · [Detector counter](../../ml-service/scripts/benchmark_live_pipeline.py#L172) · [Viewer setup](../../ml-service/scripts/benchmark_live_pipeline.py#L194) · [Rate and age outputs](../../ml-service/scripts/benchmark_live_pipeline.py#L237)

## 2C · ReID sharing

### R2-CX-009 · Low · The ReID key and tests leave gaps in the sharing guarantee

**Evidence.** The key takes `model_source` as returned, so a model's symlink and its canonical filename can load separate sessions despite the same digest and providers. The concurrent first-load test allows zero creations and compares identities without asserting the sessions are loaded. All four values could be `None` and pass. The close test deletes an identifier after warmup and does not exercise an in-flight worker close. I verified matching embeddings from two concurrent requests against the real shared fast model on this host's CPU execution provider. The weak cache and strong wrapper references preserve lifetime while either wrapper or its worker is using the session. Per-camera readiness and backoff remain local, and the 60-second availability caches are used by status paths while start/selection looks at the model files.

**Suggested fix.** Canonicalize the model path before constructing the key. Make concurrent first-load assert one creation, successful readiness and a common non-null session for an isolated key. Add a load-failure retry, a model artifact or profile change, and a worker close while a peer runs inference. Use the planned isolated 1/2/4-camera measurement to attribute RSS savings to ReID sharing separately from capture changes.

[Cache key](../../ml-service/app/reid/person_reid.py#L174) · [Shared ownership](../../ml-service/app/reid/person_reid.py#L279) · [Concurrent load test](../../ml-service/tests/test_shared_reid_sessions.py#L61) · [Close test](../../ml-service/tests/test_shared_reid_sessions.py#L47)

## 2D · Telemetry and notice

### R2-CX-010 · Medium · The low-rate notice counts stalls and reconnect time

**Evidence.** One below-threshold FPS reading starts a wall-clock timer. Health can show the notice 30 seconds later without any new completed samples because the freshness window permits a five-minute-old frame. Stream invalidation clears the last processed timestamp but retains the timer. After reconnect, the first completed frame can immediately revive the old notice even if detector telemetry has been reset and FPS is unavailable. I reproduced both transitions with controlled timestamps. The 3.0–3.5 FPS band also retains a timer that has yet to raise a notice, so a short dip followed by that band can arm a sustained warning.

**Suggested fix.** Track completed samples within the current running generation. Require new, recent samples spanning the below-3 FPS interval before activating the notice, and use the 3.5 FPS recovery threshold after it activates. Reset the window on disconnect, stop, scope change and telemetry expiry. Keep an expiry that accommodates the slow rates observed in Round 0 while dropping a stalled window. Cover no samples after a dip, a transient dip into the hysteresis band, and reconnect through the first fresh window.

[Stream invalidation](../../ml-service/app/camera/camera_manager.py#L967) · [Notice timer and freshness](../../ml-service/app/camera/camera_manager.py#L1290) · [Current tests](../../ml-service/tests/test_processing_rate_telemetry.py#L60)

## Round 1 follow-up

**R1Z-CX-001 verified.** The evidence date is assigned only after a current-generation frame completes processing in Entry / Exit mode. I ran the processing loop with stubbed observations and a configured Open Space session, stopped it, and switched the same camera to Entry / Exit on the same business day. Without saved doorway movements, the two counts were unavailable until its first doorway frame, which produced measured zeros.

[Mode guard](../../ml-service/app/camera/camera_manager.py#L1170) · [Doorway evidence check](../../ml-service/app/camera/camera_manager.py#L699)

## Verification

- Targeted pytest passed all 33 tests covering checkpoint rebuild, establishment API, capture, live stream, ReID sharing, processing telemetry and doorway frame time.
- Targeted Vitest passed all 21 tests in `CameraMonitoringPanel.test.tsx`. I reviewed the low-rate Playwright scenario and mock without running a browser suite.
- Short independent probes used temporary SQLite databases, thread barriers, and synthetic frames. I used the reported paced measurements for the performance comparison and did not run a new paced benchmark.
