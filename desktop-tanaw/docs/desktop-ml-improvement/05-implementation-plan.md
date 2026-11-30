# Implementation Plan (revision 2, after peer review; awaiting user approval)

Revision 1 was drafted by Claude and reviewed by Codex in `06-plan-review.md`,
which returned 11 required and 2 suggested changes. All 13 are accepted here;
each batch notes the review items it absorbs (R1 to R13). Severity corrections
accepted from the review: CX-ML-003 stays **High**, CX-ML-006 stays **Medium**.

Priorities: correctness and data integrity, security, reliability, ML accuracy,
ML performance, desktop performance, maintainability, then UX.

## Global gates (every batch)

- ML: `uv run ruff check .`, `ruff format --check .`, `mypy .`, `pyright`, `pytest`.
- Desktop: `npm run type`, `npm run lint`, `npm test`.
- Backend: the full AGENTS.md command set, only if a batch touches `backend-tanaw`
  (none planned without approval).
- Counting regression: the four fixed-detection replays in `01` keep entries,
  exits and final occupancy at 13/12/3, 14/13/4, 6/7/4 and 6/7/4, unless the batch
  states a deliberate counting change.
- No new tests weakened or removed. No migration files; any SQLite schema change
  edits the canonical baseline (none expected unless 1B stores its marker in
  SQLite).
- Targeted Playwright specs whenever a screen, workflow or mocked request
  changes. Full `npm run test:e2e` then `npm run test:electron` before any PR
  (no PR is created automatically).
- One implementer per batch; the other agent reviews read-only; files are never
  edited by both agents concurrently (see the matrix).

## Owner decisions required before implementation

| # | Decision | Recommendation |
| --- | --- | --- |
| D1 | Approve this plan's scope (Rounds 1 and 2). | Approve. |
| D2 | Backup: what to do when this desktop's own upload cannot be verified because a later revision superseded it (R1). | Do not auto-merge additively in the ambiguous case; keep local data, record the server revision, and log a recoverable warning. A verified direct self-upload is acknowledged without restore. |
| D3 | Doorway event time: date crossings by decoded-frame time instead of database write time (CX-ML-006, R6). | Implement in Round 1 (batch 1E), so the new daily tiles and Reports share the correct day. |
| D4 | Optional extra scope (each needs explicit approval): demographic evidence-coverage disclosure in Reports (CX-ML-010); health-only portal check-in when the ML service is down (CX-INT-003, backend contract); Auto profile considering camera count. | Leave out of this cycle; revisit with labeled footage and a contract review. |

## Round 0: paced measurement harness (Claude, before any performance change; R10, R11)

A reproducible multi-camera baseline, run before Round 2 and again after it.

- `ffmpeg -re -stream_loop -1 -i <clip> -c copy -f mpegts udp://127.0.0.1:<port>`
  gives N real-time sources. The real service is started with a test app-data
  directory and token, bound to a disposable enterprise, given N Custom RTSP
  profiles pointing at the UDP URLs, and started through the HTTP API.
- It samples `/cameras/runtime` and process CPU / RSS for a fixed 120 s window
  after a 30 s warmup, at 1, 2 and 4 cameras, with the preview closed and open.
- It records per-camera analytics FPS, frame age, detector p50/p95, ReID queue
  drops, process CPU and RSS. The harness script is added under
  `ml-service/scripts/benchmark_live_pipeline.py` (tooling only; no runtime
  change). If UDP capture proves unreliable it falls back to a paced in-process
  source, and the report says so.

## Round 1: correctness, data integrity, reliability

### 1A (Codex): desired-state recovery in the Electron supervisor (F-REL-1/2/3; R2)

Files: `electron/services/ml-service-supervisor.ts`,
`electron/stores/camera-counting-intent-store.ts`, their unit tests.

- One ordered command lane per scoped camera for Start, Stop, delete, Stop All
  and resume, so a later operator action always reaches the service after an
  earlier one. The service's `/camera/start` returns `202` without blocking, and
  its Stop cancels pending starts (fenced by 1C), so ordering at dispatch plus 1C
  fencing makes the later action win.
- A desired-state generation per camera bumps on Stop, Stop All, delete, context
  change and service replacement. Responses, pruning and intent writes check it.
  Automatic resume never creates intent.
- Resume builds the start payload from the persisted camera profile (`GET
  /cameras`) plus stored device-level overrides and credentials scope, through
  the same profile-to-request mapping the renderer uses (moved to a shared module
  if needed), not from the payload saved at the last Start.
- Post-crash rebind retries with bounded backoff, fenced to the initiating
  account, context and child process. The error string no longer gates resume
  once the service is compatible and bound.
- Tests: both network orderings of Stop against resume and against manual Start,
  tray Stop All, profile replacement, hot tripwire edit then service restart,
  account or process change during a retry, and unattended recovery with no
  renderer status poll.

### 1B (Codex): backup self-upload recognition (F-DATA-1; R1)

Files: `src/features/sync/services/local-backup.ts`, related hooks and types, tests;
local ML API and canonical SQLite baseline only if the marker is stored in SQLite.

- Before the PUT, persist one pending-upload marker, fenced to the local ledger
  identity (so a database reset invalidates it): enterprise, device ID, base
  revision, normalized capture instant, and a digest of the canonical payload
  fields as the server normalizes them (not a copy of the contents).
- On reconcile, a server copy that matches the marker (same device and
  enterprise, `revision === (base ?? 0) + 1`, matching digest and capture time) is
  acknowledged through the existing scoped compare-and-set, with no restore. The
  marker is cleared after success, and the flow converges if the acknowledgement
  committed without a response.
- Recovery and upload for one scope are serialized. Unresolved markers are
  reconciled before a new upload.
- Superseded or unverifiable pending upload: handled per owner decision D2.
- Tests: first and later revisions, server-normalized bodies, counts advancing
  during the PUT, restart before ack, ack failure before and after commit, reset
  with a reused device ID, scope switch, another device's direct successor, and a
  superseding revision.
- No backend change. An echoed `uploadId` would be stronger but needs contract
  approval.

### 1C (Claude): start operation identity and establishment fencing (F-DATA-2; R3)

Files: `ml-service/app/camera/pipeline_manager.py` (plus `camera_manager.py`
activation checks only), tests.

- Each accepted start gets an operation ID captured with its enterprise,
  generation and establishment registry. Publication of a new pipeline,
  activation of a retained one, and success or failure cleanup all check
  ownership first. A rejected new pipeline is closed outside the locks.
- Delete cancels a pending start even before a pipeline exists.
  Summary-worker creation becomes once-only under concurrent starts.
- Lock order is unchanged (registry, then camera). Cancellation never takes the
  registry lock under a camera lock. Slow construction, warmup and close stay
  outside locks that Stop, reporting and context changes need.
- Tests: barrier tests at construction, publication and warmup against Stop,
  Stop All, delete, bind and unbind, same-ID restart, and stale failure cleanup.
  After the race only the new scope receives writes, and valid starts stay
  responsive.

### 1D-1 (Claude): live figures match reports (F-COR-1, F-COR-2; R4)

Files: `camera_manager.py`, `establishment_repository.py`, tests;
`CameraLiveMetrics.tsx` copy ("Today") and its test.

- Per-camera Entry and Exit come from today's qualified movement rows for that
  camera (Asia/Manila day), including today's restored source-breakdown baseline
  when one exists. Zero after evidence, unavailable before, and the existing
  readiness states are kept. Caches are keyed by business date, scope and
  `change_version`; polling cost is measured on a 10,000-row day.
- Open Space unique visitors reuse the report's visitor-unit rule with the
  day-wide confirmed identity set. Camera figures stay non-additive. Report
  breakdown semantics are unchanged.
- `TripwireCounter` keeps crossing detection and its session counters for
  existing consumers.
- Tests: midnight, same-day restart, restored day, stopped and unconfigured
  camera, one-zone degraded and provisional cases, an identity shared across
  cameras, and equality with a freshly rebuilt report.

### 1D-2 (Claude, after 1D-1): finite detector fallback, one effective profile (F-REL-4, CX-ML-003 High; R5)

Files: `yolo_detector.py`, `detector_selection.py`, `camera_manager.py` (settings
derivation), `runtime_math.py`, tests.

- Fallback walks `detector_selection` candidates: viable same-profile
  runtime and model pairs first, then lower profiles. Attempted pairs are
  tracked, so a failed pair is never retried in the same start. The bound
  matches the candidate count. Explicit runtime policy is unchanged (`cuda` falls
  back to `cpu`; `cpu` is CPU only).
- Width, default ReID, target FPS, cooldown and TTL frames, and sampling cadence
  are derived from the final selection before processing starts. Requested and
  effective fields stay distinct. Startup only; mid-stream failure is out of
  scope.
- Tests: missing assets, Emergency OpenVINO failure with CPU success, real
  demotion, exhaustion, repeated starts, preview-only, and explicit overrides.
  Windows and CUDA are verified by stubs only.

### 1E (Claude, after 1D, if D3 is approved): doorway events dated by frame time (CX-ML-006 Medium; R6)

Files: `camera_manager.py`, `occupancy_event_repository.py` call sites, tests.

- Carry a decoded-frame UTC instant (labelled local receipt time) with the
  monotonic capture time through the doorway path. Counting uses monotonic
  capture time, and the ledger plus establishment observation use the frame
  instant. ReID deadlines keep their own clocks. Add the same stale-frame cutoff
  Open Space uses.
- Tests: delayed inference across Manila midnight and an hour boundary, variable
  paired-line delay, late identity enrichment counted once on its original day,
  and stale reconnect generations.

## Round 2: performance, efficiency, UX

### 2A (Claude): checkpoint off the write path (F-PERF-1; R7)

Files: `establishment_repository.py`, `pipeline_manager.py`,
`local_backup_repository.py` (export freshness), tests.

- The checkpoint records every interval and marks the affected days changed
  (both days when an interval spans midnight). It does not rebuild inline.
- A single coalescing rebuild owner: background, read and cleanup paths share it.
  The pending map is popped only after a successful rebuild, so a failed or rolled
  back rebuild keeps its work. A forced reader waits for an in-progress rebuild
  instead of reading a stale summary. No rebuild mutex is taken while holding the
  SQLite writer in the opposite order, and report submission's in-transaction
  summary read stays valid.
- Freshness is added where a materialized summary is consumed without a flush
  today (backup export). Startup recovery includes interval-only days.
- Measured: checkpoint p50/p95, writer wait and report read latency at 100, 1,000
  and 10,000 rows on an idle re-measured baseline, then with the paced workload.
  Target: a checkpoint does not grow with day size and is under 20 ms at 10,000
  rows (provisional until the idle baseline is re-measured). Report reads must not
  absorb the old per-second cost.

### 2B (Claude): capture and raw preview on demand (F-PERF-2; R8)

Files: `capture_worker.py`, `camera_manager.py`, `main.py` (raw stream iterator),
tests.

- `grab()` every frame. `retrieve()` and resize by a demand rule that keeps a
  fresh frame ready near the next processing deadline, and for an active raw
  viewer at the preview interval. Failed `grab` and failed `retrieve` keep the
  current freshness and reconnect guarantees.
- Raw JPEGs are encoded once per camera, session, generation and frame, outside
  the camera lock, and shared across viewers. Disconnected viewers cause no work.
- Measured with the Round 0 harness at a matched processing rate, with 0, 1 and
  2 viewers: capture CPU at least 25% lower; frame-age p50/p95 no worse than
  baseline plus one frame interval. RTSP-specific behaviour is unverified unless
  a camera is available.

### 2C (Claude): shared ReID sessions (F-PERF-3, F-PERF-6; R9)

Files: `app/reid/*`, `camera_manager.py`, availability cache in
`yolo_detector.py`, tests.

- Share the loaded ORT session and immutable metadata under a key of model,
  provider and options, with reference counting. Readiness, errors, backoff,
  timing, queues and buffers stay per camera. A close timeout can never dispose
  of a session another camera is using.
- Cache model availability for status reads only. Start and selection checks stay
  authoritative.
- Measured at 1, 2 and 4 cameras through the real path. The per-camera RSS
  saving target (40 MB or more) is provisional until ReID-only savings are
  measured. Tests cover concurrent first load, retry, profile change, close during
  inference, and reuse by another camera.

### 2D (Claude): timing telemetry, then a low-processing-rate notice (F-PERF-4; R10)

Files: `yolo_detector.py`, `camera_manager.py`, Camera Monitoring UI files, tests,
targeted Playwright spec.

- Telemetry separates lock wait, locked inference, and end-to-end frame delay.
  Warmup samples are excluded. Existing health fields keep their meaning; new
  fields are added.
- The notice reads as a low processing rate (not an accuracy claim). Its
  threshold (provisionally 3 fps for 30 s) is set from Round 0 data. It counts
  fresh running samples only, ignores preview-only, start and reconnect periods,
  and clears on recovery or lost telemetry. DESIGN.md is followed; reviewed in
  light and dark.
- A fair scheduler is deferred unless the harness shows per-camera disparity.

### 2E (Codex): keyboard zone editing (F-UX-1; R12)

Files: `OpenSpaceOverlay.tsx`, `OpenSpaceZoneControls.tsx`, styles, tests,
targeted Playwright flow.

- Keyboard path from an empty zone to a saved polygon: start a zone with default
  vertices, an Add point action that inserts after the focused vertex (midpoint
  of the next edge), with focus moved to it. Bounds, maximum vertex count, focus
  after delete, and zoomed preview are covered. Light and dark review.

### Later follow-ups (not in this cycle; R13)

Pending-only report retry query (CX-INT-004) as a local sync follow-up; CL-ML-005
lock scope, re-measured after 2A; CL-ML-008; idle model disposal (CX-ML-012);
tracking-threshold semantics (CX-ML-014, documented only); telemetry ack
watermark (CX-INT-002). Documentation-only: the non-overlapping camera placement
assumption (CX-ML-002) and tokenless standalone mode (CL-SEC-001), in the
desktop README.

## Ownership and sequencing matrix (R11)

| Order | Batch | Implementer | Reviewer | Main files | Depends on |
| --- | --- | --- | --- | --- | --- |
| 1 | 1C | Claude | Codex | `pipeline_manager.py` (+ `camera_manager.py` activation) | none |
| 1 (parallel) | 1A | Codex | Claude | `ml-service-supervisor.ts`, `camera-counting-intent-store.ts` | wire contract unchanged; joint Start/Stop/rebind regression after 1C |
| 2 | 1B | Codex | Claude | `local-backup.ts` (+ SQLite baseline, local API only if needed) | after 1A (shared sync hooks); before 2A for backup paths |
| 2 (parallel) | 1D-1 | Claude | Codex | `camera_manager.py`, `establishment_repository.py`, `CameraLiveMetrics.tsx` | after 1C |
| 3 | 1D-2 | Claude | Codex | `yolo_detector.py`, `detector_selection.py`, `camera_manager.py` | after 1D-1 |
| 4 | 1E | Claude | Codex | `camera_manager.py` | after 1D-2; D3 |
| 5 | Round 0 harness | Claude | Codex | `scripts/benchmark_live_pipeline.py` | after Round 1 review |
| 6 | 2A | Claude | Codex | `establishment_repository.py`, `pipeline_manager.py`, `local_backup_repository.py` | after 1B, 1C, 1D-1 |
| 7 | 2B | Claude | Codex | `capture_worker.py`, `camera_manager.py`, `main.py` | after 1E |
| 8 | 2C | Claude | Codex | `app/reid/*`, `camera_manager.py` | after 2B |
| 9 | 2D | Claude | Codex | `yolo_detector.py`, `camera_manager.py`, monitoring UI | after 2C |
| 9 (parallel) | 2E | Codex | Claude | `OpenSpaceOverlay.tsx`, `OpenSpaceZoneControls.tsx` | none |

`camera_manager.py` and `pipeline_manager.py` follow one serial lane. Codex's
TypeScript lanes never touch Python files, and Claude's Python lanes never touch
the supervisor or backup TypeScript. Overlapping regression tests are noted in
each round review. Rollback: each batch is a separable diff; 2A depends on 1C's
summary-worker change, and 1E depends on 1D-2's settings derivation.

## Expected benefits (measured targets, all provisional until re-measured)

- Data integrity: no double-counted day after a lost backup response; no
  cross-establishment writes after a switch.
- Reliability: an operator's Stop always wins; recovered cameras use current
  calibration; recovery survives a failed rebind; a broken accelerator falls back
  to CPU.
- Consistency: per-camera tiles agree with Reports for the same day.
- Performance: checkpoint flat in day size (670 ms to under 20 ms at 10,000 rows);
  capture CPU at least 25% lower; RSS per extra camera lower (target set after
  measurement).
- No accuracy improvement is claimed. Counting accuracy needs labeled clips.

## Unverified assumptions

CUDA, Windows and packaged-runtime behaviour (stubs only); real RTSP cameras and
sub-stream resolutions; long-running and midnight behaviour beyond tests; any
counting-accuracy effect.
