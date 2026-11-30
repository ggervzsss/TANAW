# Claude Independent Audit

Agent: Claude Opus 5.5 (effort high), Agent A.
Baseline: `ml-service-improvements` at `ff2ef017` (= `origin/new-ui`).
Written before reading `03-codex-independent-audit.md`.

## Executive summary

The ML service is carefully engineered: per-camera pipelines, a shared
establishment gallery, credential redaction, bounded ReID queues, cached
hot-path reads, WAL SQLite, and a large unit-test suite. I found no
security defect that a renderer or a local attacker could exploit in the
packaged app.

The material problems are performance and long-running behaviour. They
matter on the target hardware (2 to 4 cameras, about 8 GB RAM, often
CPU only):

1. **The 1 Hz live checkpoint rebuilds the whole business day.** Its cost
   grows linearly with the day's data (measured 11 ms at 100 rows, 256 ms
   at 4,000, 670 ms at 10,000). It also holds the SQLite write lock that
   every camera's count write needs (CL-ML-001).
2. **Capture converts and resizes every source frame.** Processing uses
   2 to 9 frames per second, yet the capture loop does full BGR
   conversion and resizing at the camera's rate. Measured on a
   1080p20 clip: 53% of one core per camera, against 30% for decoding
   alone (CL-ML-003).
3. **Every camera loads its own detector and two ReID sessions.** Each
   added camera costs about 90 MB on Compatibility and about 155 MB on
   Balanced (measured) (CL-ML-002).
4. **Profile frame-rate targets are unreachable on CPU, and Auto ignores
   camera count.** One global inference lock serializes all cameras, so
   per-camera analytics FPS divides by camera count. Nothing warns the
   operator (CL-ML-004, CL-ML-010).
5. **Per-camera Entry and Exit tiles never reset at the business day
   boundary.** They also restore old values from earlier sessions, while
   the occupancy and visitor figures beside them are daily (CL-ML-006).

Counting accuracy cannot be measured yet. Both evaluation clips have
ground-truth templates whose labels are all `null` (CL-ML-009).

## Findings table

| ID | Severity | Classification | Title | Confidence |
| --- | --- | --- | --- | --- |
| CL-ML-001 | High | Measured performance bottleneck | 1 Hz occupancy checkpoint rebuilds the entire day under the DB write lock | High |
| CL-ML-002 | Medium | Measured performance bottleneck | Detector and both ReID models are loaded once per camera | High |
| CL-ML-003 | Medium | Measured performance bottleneck | Capture converts and resizes every source frame regardless of processing rate | High |
| CL-ML-004 | Medium | Optimization hypothesis (partly measured) | Profile FPS targets are unreachable on CPU; Auto ignores camera count; no low-FPS warning | Medium |
| CL-ML-005 | Medium | Confirmed reliability issue (impact unmeasured) | Camera state lock is held across gallery matching and DB writes, stalling frame publication | Medium |
| CL-ML-006 | Medium | Confirmed defect | Per-camera Entry / Exit counters never reset at the business day boundary | High |
| CL-ML-007 | Low | Maintainability / efficiency | Status building does filesystem availability scans per camera per poll | Medium |
| CL-ML-008 | Low | Optimization hypothesis | Redundant full-frame copy per processed frame | Medium |
| CL-ML-009 | Informational (blocking for accuracy claims) | Missing evidence | Ground-truth labels are unfilled templates | High |
| CL-ML-010 | Medium | Optimization hypothesis | One process-wide, non-FIFO inference lock gives no per-camera fairness | Medium |
| CL-DT-001 | Low | Confirmed reliability issue | A stale `mlServiceError` suppresses counting resume until a status probe clears it | Medium |
| CL-SEC-001 | Low | Confirmed security weakness (development only) | ML service accepts unauthenticated requests when no token is set on loopback | High |

## Detailed findings

### CL-ML-001: 1 Hz occupancy checkpoint rebuilds the entire day under the DB write lock

- Component: `ml-service` establishment analytics.
- Files: `app/camera/pipeline_manager.py:479-499` (summary loop),
  `app/storage/repositories/establishment_repository.py:708-765`
  (`checkpoint_occupancy`, unconditional `self.rebuild_day(...)` at about line 761),
  `establishment_repository.py:287-420` (`rebuild_day`).
- Description: `_summary_loop` runs every second while any camera has
  started. Each run calls `checkpoint_occupancy`, which opens
  `begin immediate`, updates or inserts an occupancy interval, and then
  always calls `rebuild_day`. `rebuild_day` re-reads every qualified
  observation of the day and every overlapping occupancy interval. It
  `json.loads` each interval's `sources_json`, re-derives identities,
  movements, sex counts and per-camera breakdowns (with an
  O(cameras × rows) filter), and writes the daily summary.
- Root cause: the summary is rebuilt eagerly on every checkpoint instead
  of when its inputs change. `mark_day_changed` / `rebuild_changed_days`
  already exist for that.
- Evidence (measured, synthetic DB, this host, Codex audit running
  concurrently so absolute times are pessimistic; script:
  `scratchpad/bench/rebuild_day_bench.py`):

  | Observations / intervals today | Checkpoint median | p95 |
  | --- | --- | --- |
  | 100 / 100 | 11.5 ms | 13.8 ms |
  | 1,000 / 1,000 | 71.0 ms | 166.2 ms |
  | 4,000 / 4,000 | 255.9 ms | 270.2 ms |
  | 10,000 / 10,000 | 670.5 ms | 891.1 ms |

- Impact: CPU use rises through every busy day, up to about 25% to 67%
  of one core spent rebuilding the same summary. The rebuild runs inside
  a write transaction, so camera count writes (`_persist_count_event`,
  `observe`) wait on `busy_timeout` while holding their camera lock (see
  CL-ML-005). Each checkpoint also bumps `change_version`, invalidating
  the `today_balance` and per-camera estimate caches the 5 Hz WebSocket
  reads.
- Interval growth: `checkpoint_occupancy` inserts a new interval whenever
  the snapshot signature changes. That includes every change in an Open
  Space camera's presence. With Open Space cameras, intervals can
  outnumber observations. This is a hypothesis; it needs a long-run
  measurement.
- Proposed solution: make the checkpoint record the interval and
  `mark_day_changed` instead of rebuilding inline. Let the summary loop
  run `rebuild_changed_days` on a bounded cadence (for example at most
  every 15 to 30 s). Keep forced rebuilds where they are already needed
  (summary reads, report submission, day settle, startup
  `rebuild_recent_days`). Verify that report and dashboard reads rebuild
  pending days first.
- Risks: dashboard figures derived from intervals (peak occupancy,
  covered time) lag by up to the cadence. Reports must still read a
  fresh rebuild.
- Complexity: Low to Medium.
- Verification: the same benchmark (checkpoint cost flat in day size), and
  existing establishment and report tests. Add a regression test that a
  checkpoint without input changes does not rebuild, and that summaries
  read after a checkpoint are current.

### CL-ML-002: Detector and both ReID models are loaded once per camera

- Files: `app/camera/camera_manager.py:129-138` (each
  `CameraProcessingManager` constructs `YoloPersonTracker`, two
  `PersonReIdentifier`, two `AsyncReIdWorker` threads, and a
  `SexEstimator`), `app/detection/yolo_detector.py:183` (`YOLO(...)` per
  tracker), `app/reid/person_reid.py:175-207` (one ORT session per
  identifier).
- Evidence (measured RSS after warmup, OpenVINO detector plus fast and
  quality ReID; script `scratchpad/bench/model_memory_bench.py`;
  imports alone are 251 MB):

  | Profile | 1 camera | 2 | 3 | 4 | Per extra camera |
  | --- | --- | --- | --- | --- | --- |
  | Compatibility (yolo11n@640) | 580 MB | 670 MB | 760 MB | 850 MB | about 90 MB |
  | Balanced (yolo11s@640) | 647 MB | 802 MB | 958 MB | 1,114 MB | about 155 MB |

- Impact: on an 8 GB machine running Electron, a browser and the OS, four
  Balanced cameras use about 1.1 GB in the ML process. About 270 to 470
  MB of that is duplicate weights and runtime state. GPU hosts duplicate
  VRAM the same way (unmeasured; no NVIDIA GPU here).
- Proposed solution: share the stateless ReID ORT sessions (per model
  path) across cameras through a process-wide cache with reference
  counting, keeping per-camera workers and queues. ORT `InferenceSession.run`
  is thread-safe. Sharing the YOLO weights is harder: Ultralytics keeps
  trackers on the predictor, and the comment at `yolo_detector.py:273`
  documents the isolation choice. Defer it unless the measured gain
  justifies switching to detection plus per-camera tracker objects.
- Risks: a shared session's lifetime must outlive every camera using it.
  Profile changes must still swap models.
- Complexity: Medium (ReID), High (detector).
- Verification: the same RSS benchmark, plus unit tests that two cameras
  share one session and that closing one camera keeps the other working.

### CL-ML-003: Capture converts and resizes every source frame regardless of processing rate

- Files: `app/camera/capture_worker.py:44-57` (`capture.read()` then
  `resize_for_processing` for every frame), `camera_manager.py:959-972`
  (publish replaces the latest frame, so all but the newest are
  discarded).
- Evidence (measured CPU time, 1920x1080 at 20 fps clip
  `cctv-dense-doorway-60s.mp4`, 300 frames; script
  `scratchpad/bench/capture_cost_bench.py`): `read()` plus resize to 960
  took 26.8 ms per frame (53% of one core at 20 fps). `grab()` alone
  took 15.2 ms per frame (30% of one core). The processing loop consumes
  at most `target_processing_fps` (7 to 12) and on this CPU about 2 fps
  (CL-ML-004).
- Impact: about 0.2 cores per 1080p20 camera are spent converting and
  resizing frames nobody uses. On a 2-core CPU with 4 cameras, that is
  close to one core.
- Proposed solution: `grab()` every frame to keep the decoder and RTSP
  buffer current. `retrieve()` and resize only when a consumer needs a
  newer frame: the processing loop has finished the previous one, or a
  raw preview viewer is active and its interval has elapsed. Keep the
  latest-frame semantics and freshness telemetry.
- Risks: frame freshness must not regress. Codecs where `grab()` does not
  decode are not a correctness risk because `retrieve()` decodes on demand.
- Complexity: Medium.
- Verification: capture CPU benchmark, frame freshness
  (`processing_frame_age_ms`), and existing capture-worker tests.

### CL-ML-004: Profile FPS targets are unreachable on CPU; Auto ignores camera count; no low-FPS warning

- Files: `app/detection/detector_selection.py` (`DETECTOR_PROFILES` targets
  7, 9, 12, 12 fps; `_auto_profile` uses only runtime availability),
  `yolo_detector.py:276` (global inference lock), `camera_manager.py:980-1044`
  (pacing never waits once inference exceeds the interval).
- Evidence: prior repository replays on this host (`evaluation/results/*-summary.json`)
  show yolo11s@640 on OpenVINO CPU averaging 504 to 529 ms per frame
  (about 2 fps) and yolo11m@640 1,359 ms. A fresh per-profile latency
  baseline is scheduled for Phase 0 (`01-environment-and-baseline.md`).
- Impact: with a global lock, N cameras share about 2 fps on Balanced
  here. Four cameras give about 0.5 fps each. Tracker buffers and
  association thresholds are tuned for higher rates, so counting quality
  degrades unseen. `analytics_fps` is reported, but nothing tells the
  operator that the rate is too low for reliable counting.
- Proposed solution: (a) surface a plain-language warning on Camera
  Monitoring when a camera's measured analytics FPS stays below a minimum
  for counting. (b) Consider the number of running cameras in Auto on
  CPU-only hosts, for example downgrading to Emergency above a measured
  threshold. (b) changes Auto semantics and needs approval and
  benchmarks.
- Risks: a lower profile reduces detection recall. Accuracy cannot be
  validated without labeled ground truth (CL-ML-009).
- Complexity: Low (warning), Medium (Auto policy).
- Verification: per-profile latency benchmark at 1, 2 and 4 simulated
  cameras.

### CL-ML-005: Camera state lock is held across gallery matching and DB writes

- Files: `camera_manager.py:113` (`_raw_frame_condition` shares
  `self._lock`), `camera_manager.py:2143-2171` (`_persist_count_event`
  holds `self._lock` and the registry `_atomic()` transaction around
  `registry.observe`, `append_event`, and `_persist_session_locked`
  (save plus reload)), `camera_manager.py:959-972` (`_publish_raw_frame`
  needs the same lock), `establishment_registry.py:147-319` (`observe`
  runs gallery refresh, exclusion queries, matching, save, reconcile).
- Description: while a crossing is saved, this camera's capture thread
  cannot publish frames, and API reads of its counts, detections and
  model status block. The registry lock is shared by all cameras, so one
  camera's save also delays the others' saves. Combined with CL-ML-001,
  a save can wait behind a long checkpoint transaction.
- Classification: the lock scope is confirmed from code. The stall
  duration in production is unmeasured.
- Proposed solution: fix CL-ML-001 first, which removes the long write
  transactions. Then measure. Narrow the lock scope only if stalls remain
  (keep the session and generation check atomic with the write, but stop
  blocking `_publish_raw_frame`).
- Complexity: Medium to High (delicate concurrency; tests exist).

### CL-ML-006: Per-camera Entry / Exit counters never reset at the business day boundary

- Files: `camera_manager.py:327-331` and `375-377` (`start` restores the
  saved snapshot after `self._counter.reset()`), `camera_manager.py:2367-2391`
  (`_restore_saved_snapshot` copies `entry`, `exit`, `started_at` without
  a date check), `tripwire_counter.py:66-70` (counts reset only in
  `reset`), `src/features/camera/components/CameraLiveMetrics.tsx:20-21`
  and `51-54` (Entry and Exit tiles).
- Description: each camera's Entry and Exit tiles show `TripwireCounter`
  totals that accumulate across days and restarts. The neighbouring
  Establishment Occupancy and Estimated Visitors are today's figures, as
  is the README's "balance starts from zero each day". Reports use the
  establishment observations, so reports are not affected.
- Reproduction: start a camera, count entries, and leave it running past
  midnight Asia/Manila, the business-day boundary
  (`establishment_repository.py:62-63`), or restart it the next day.
  The tiles still show yesterday's totals plus today's.
- Proposed solution: serve per-camera Entry and Exit from today's
  establishment observations (`daily_movements` over the camera's rows,
  the same breakdown reports use), cached by `change_version`. Or reset
  the counter on business-date change and ignore snapshots from another
  business date. The first keeps live figures identical to reports.
- Complexity: Low to Medium. Verification: unit test across a day
  boundary, plus the camera monitoring Playwright spec.

### CL-ML-007: Status building does filesystem availability scans per camera per poll

- Files: `yolo_detector.py:89` (`get_detector_model_availability()` in
  every `status()`), `camera_manager.py:817` (`get_reid_model_availability()`),
  `pipeline_manager.py:699-747` (`camera_states` builds status for every
  camera), `main.py:288-320` (WebSocket rebuild every 200 ms while
  cameras run), `pipeline_manager.py:479` (1 Hz summary loop).
- Impact: several `Path.exists()` calls per profile per camera, 6 or more
  times a second. The cost is small but pure waste, and model files do
  not change at runtime.
- Proposal: cache availability (it is already treated as static for
  runtime capabilities). Low priority.

### CL-ML-008: Redundant full-frame copy per processed frame

- Files: `camera_manager.py:1195-1200` (`self._latest_raw_frame.copy()`).
  Capture publishes a new array per read (resize allocates; `read()`
  without an output buffer allocates). Rendering works on its own copy
  (`camera_manager.py:1160`).
- Impact: about 1 to 3 MB copied per processed frame. Small next to
  inference. Change only if a benchmark shows value.

### CL-ML-009: Ground-truth labels are unfilled templates

- Files: `evaluation/ground-truth/*/labels.template.json` (every
  `source_people` value is `null`). Prior result summaries contain counts,
  but no accuracy figures against truth.
- Impact: entry, exit, occupancy and unique-visitor error cannot be
  measured. Any accuracy improvement claim would be unsupported.
  Before-and-after comparisons can only check that counts are unchanged
  on fixed detections (replay with the detection cache).
- Needed: a person to label the two clips (the template and label sheet
  exist), or to supply labeled footage.

### CL-ML-010: One process-wide, non-FIFO inference lock gives no per-camera fairness

- Files: `yolo_detector.py:31` and `276-290`.
- Description: all detector calls for all cameras serialize on one
  `threading.Lock`. CPython locks are not FIFO. A camera whose loop
  re-enters inference immediately can win repeatedly. Serializing is
  reasonable on CPU, since each call already uses all inference threads.
  Fairness is not guaranteed, though.
- Classification: hypothesis. Needs a multi-camera benchmark that records
  per-camera analytics FPS.
- Proposal: only if measured starvation exists, a small fair scheduler
  (a ticket lock, or round-robin by camera).

### CL-DT-001: A stale `mlServiceError` suppresses counting resume

- Files: `electron/services/ml-service-supervisor.ts:240` (resume returns
  early if `mlServiceError`), `:527-529` (`stopAllCameraProcessing` sets
  it on any failure), `:669` and `:687`, `:361-368` (cleared only by
  a status probe).
- Impact: low. The renderer's 10 s status poll calls
  `getMlServiceStatusPayload`, which clears the error when the service is
  compatible. Without a renderer (minimized to tray, renderer reloaded or
  crashed), resume can stay blocked. Not reproduced.

### CL-SEC-001: Unauthenticated loopback service when no token is set

- Files: `app/main.py:61-62` and `97-109`, `app/config/service_settings.py:36-41`.
- Description: with `TANAW_ML_SERVICE_TOKEN` unset (a developer running
  `uv run python main.py`), every route, including `/camera/start` with
  credentials and backup export, is open to any local process. The
  Electron supervisor always sets a 256-bit token, so packaged builds are
  not affected.
- Proposal: document it, or refuse to start without a token unless an
  explicit development flag is set. Low.

## Areas reviewed with no material finding

- Electron security: `contextIsolation: true`, `nodeIntegration: false`,
  `sandbox: true`, window-open and navigation blocked
  (`application-windows.ts:139-148`). IPC handlers check the sender
  (`register-ipc-handlers.ts`). The ML proxy validates origin, path
  prefix, method and body size (`ml-service-request-policy.ts`).
- Credentials: OS-protected `safeStorage` with no basic-text fallback on
  Linux, atomic writes, and only metadata returned to the renderer
  (`camera-credential-store.ts`, `secure-json-store.ts`). Passwords are
  redacted before persisting session state (`camera_manager.py:2354-2365`).
  Restore refuses redacted configs.
- Service lifecycle: crash restart with backoff, rebind of the
  enterprise, periodic counting resume, and a power guard.
- Reconnect: exponential backoff capped at 15 s, a failing camera stays
  isolated, a manual Stop clears intent (`capture_worker.py`,
  supervisor `followCountingChanges`).
- Counting geometry: segment intersection plus side-change hysteresis,
  paired-line state machine, cooldowns, and a guard against line moves
  creating crossings (`tripwire_counter.py`). Well tested.
- Establishment identity: hashed track keys avoid cross-camera ID
  collisions (`establishment_registry.py:785`). Presence exclusion,
  re-entry exclusion, and day-boundary settlement exist.
- SQLite: WAL plus `synchronous=normal`, `busy_timeout`, per-database
  change versions for cache invalidation.
- Packaging: Windows and Linux manifests share one resource list. The
  Linux build maps the runtime name and depends on `lsof` and a keyring.

## Not verified, and why

- NVIDIA CUDA, TensorRT, FP16 and VRAM: no NVIDIA GPU on this host.
- Windows behaviour (cu128 torch path, `taskkill`, PowerShell scripts):
  Linux host only.
- OpenVINO on the Intel iGPU: OpenVINO reports only `CPU` here (no
  OpenCL / Level Zero driver).
- Real RTSP cameras, authentication failures, sleep and resume: no camera
  access. Reconnect logic was reviewed in code only.
- Counting accuracy: no labeled ground truth (CL-ML-009).
- Desktop UX (Phase 1 depth): reviewed only `CameraLiveMetrics` and the
  runtime update hooks. A visual review in light and dark mode is planned
  for the round that changes UI.
- Long-running memory growth over hours: not run.

## Commands run (non-destructive)

- `scratchpad/bench/rebuild_day_bench.py` (temporary directory database).
- `scratchpad/bench/model_memory_bench.py compatibility|balanced both`.
- `scratchpad/bench/capture_cost_bench.py evaluation/clips/cctv-dense-doorway-60s.mp4 960`.
- Runtime probes: OpenVINO 2026.2 devices `['CPU']`, ONNX Runtime 1.26
  providers `CPUExecutionProvider`, torch 2.13.0+cpu with 2 threads,
  Ultralytics 8.4.60, OpenCV 4.13.0.
