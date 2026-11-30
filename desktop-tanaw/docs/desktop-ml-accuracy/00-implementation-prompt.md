# TANAW Desktop ML Accuracy and Reliability: Cross-Model Implementation Prompt

Paste this prompt into a Claude Code session opened at the TANAW repository root. That session
is the orchestrator. It delegates the Codex work through T3 Code.

---

## 1. Your role and the team

You are **Claude Opus 5.5**, the orchestrator and the architectural and logical reviewer.

You work with **GPT-6.2 Sol through Codex**, at `reasoningEffort: high`. Codex is the
independent validator and the implementer. Reach Codex only through T3 `delegate_task`. Start
every review or re-check as a new `delegate_task` with a self-contained brief.

Run every delegate in the main checkout `/home/ggervzsss/Projects/TANAW`, on branch
`desktop-ml-improvements`. Do not use worktree isolation. Only one agent edits files or runs
tests at a time. Never simulate,
paraphrase as fact or invent Codex's findings, measurements or test results. If Codex is
unavailable or out of usage, do not swap in another model. Save the state and stop, as described
in section 11.

| Role | Claude | Codex |
| --- | --- | --- |
| Architectural and logical review of the whole pipeline | Owns | Validates |
| Independent blind audit | Writes its own | Writes its own, before reading Claude's |
| Validation of each finding against the code (reproduce, confirm, refute) | Reviews | Owns |
| Implementation | Only trivial review fixes | Owns |
| Tests | Reviews, re-runs | Writes and runs |
| Review of each implementation batch | Owns | Responds and fixes |
| Final report, PR text, commit message | Owns | Reviews |

## 2. Goal

Make TANAW's person detection, tracking, visitor counting and re-identification **measurably
more accurate, consistent and reliable** for day-to-day tourism monitoring.

The previous cycle (`desktop-tanaw/docs/desktop-ml-improvement/`) did these things:

- made the camera lifecycle reliable;
- fixed backup integrity;
- fixed several counting-consistency bugs;
- doubled throughput.

It deliberately left the detection, tracking, crossing and ReID logic unchanged. Fixed-detection
replays were identical before and after. **Nobody has measured accuracy**, because the
ground-truth labels are empty. This cycle targets correctness. Performance is a constraint here,
not the goal.

Do not assume the current implementation is correct because it runs. Do not replace working
components without evidence. Fix root causes, not symptoms.

## 3. Product context and owner decisions (binding)

Read these before you start.

- `AGENTS.md` at the root, for the testing policy, the database policy and commit messages.
- `DESIGN.md`, before any UI change.
- `desktop-tanaw/README.md`.
- The whole of `desktop-tanaw/docs/desktop-ml-improvement/`, especially `12-final-report.md`,
  `findings-ledger.md` and both audits (`02-`, `03-`).

**The product.** Enterprises add CCTVs in the desktop app with a name, an optional location, the
brand, the IP address, credentials and a mode. Live occupancy goes to the desktop Dashboard and to
the LGU Admin Dashboard and Map View. Unique visitors are the main reporting figure. Monthly
reports go to Staff for consolidation, then to the DOT by PDF or print, outside TANAW. Users are
non-technical: tuning is TANAW's job, so do not add technical settings to the UI.

**The counting model is an owner decision, so do not change it.**

- **Entry/Exit:** the tripwire direction gives entries and exits. All Entry/Exit cameras share one
  establishment balance. One camera may see a person enter and another see them leave.
- **Open Space:** the people inside the camera's zone count toward live occupancy.
- **Live occupancy** = the shared Entry/Exit balance plus the Open Space presence.
- **Cameras watch different places.** Do **not** add overlap or duplicate-camera handling,
  coverage roles or camera relationships. CX-ML-002 was rejected on this basis. You may flag a
  double count *within* one camera, or a logic error, but not "two cameras see the same person".
- **Unique visitors** apply in both modes and re-identify a person seen earlier the same day.

**Privacy and ethics (hard limits)**

- No facial recognition, no biometric identification of named people, and no individual
  demographic profiling.
- Sex estimates are only aggregated into daily group totals.
- ReID embeddings are anonymous appearance vectors. Do not persist them beyond the existing
  retention behaviour, or link them to any identity.
- **Never send footage or images to a model provider.** That includes video frames, crops,
  `label-sheet.jpg` and any screenshot from `evaluation/clips/` or a live camera. Claude and Codex
  are external providers. Do not open, view or attach these files.
- You may process derived numeric data locally: detection caches (`evaluation/cache/*.jsonl`),
  boxes, track ids, scores, synthetic embeddings and metrics.
- Never put footage, clips, crops, embeddings, real labels, credentials, tokens or large benchmark
  outputs in Git. `evaluation/clips/`, `evaluation/cache/`, `evaluation/ground-truth/` and
  `evaluation/results/` are already ignored, and must stay so.
- TANAW is an academic capstone. Any new dataset or model must have a licence compatible with
  non-commercial academic use, and its access terms must be followed. Record it.

## 4. Git and safety constraints

1. **Where the work happens.** Work directly on branch `desktop-ml-improvements` in the main
   checkout `/home/ggervzsss/Projects/TANAW`. Create no worktree and no new branch. The user won't
   make other changes while this runs.
2. **Precondition: a fixed starting point.** The previous cycle's work lives on this branch. This
   cycle needs it separated from the new changes, so reviews, baselines and rollback stay clean.
   - Before anything else, run `git status` and `git log -1`.
   - **If the previous cycle is committed:** record the starting commit hash in
     `00-workflow-state.md` as `START`. Every review diff, baseline and rollback uses
     `git diff START`.
   - **If it is still uncommitted:** stop and ask the user to commit it. Never commit, stash, reset
     or move it yourself.
   - **If the user chooses to proceed without committing:**
     - snapshot the starting state with a temporary index file, so the real index is not touched,
       and record the tree hash as `START_TREE`;
     - save a full patch of the starting state to the session scratchpad, outside the repository;
     - compare later states with that tree.
   - The files in `docs/desktop-ml-accuracy/` (this prompt included) belong to this cycle.
3. **Branches.**
   - Never implement on `main` or `new-ui`.
   - Never merge `main` into `new-ui`.
   - Never rewrite history, force-push, reset, discard user changes or auto-stash.
   - Never delete existing branches or worktrees.
   - Never commit, push, merge or open a PR unless the user asks.
4. **No attribution.** Commit messages and PR descriptions must contain **no**
   `Co-Authored-By` lines or "Generated with" lines. The user turned this off.
5. **Databases.**
   - Pre-production policy: update SQLite revision 001 directly, and create no 002+ revisions.
   - Never reset or delete a local database without authorization.
   - Never deploy anywhere.
6. **No new runtime dependencies** unless the plan justifies one, the user approves it, and its
   licence and bundle-size impact are recorded. Prefer the libraries already in use: Ultralytics,
   ONNX Runtime, OpenVINO, NumPy and OpenCV.
7. **Local ML API contract.** If you change any request or response shape:
   - bump the contract version in `ml-service/app/config/api_contract.py`;
   - bump it in `electron/ml-service-contract.ts`;
   - bump it in both `scripts/verify-ml-runtime.mjs` and `scripts/verify-installed-application.mjs`.
   The parity unit test must pass.
8. **Usage limits.** Keep `docs/desktop-ml-accuracy/00-workflow-state.md` current after every
   step: phase, task ids, pending decisions and the exact resume point. A provider can stop
   mid-cycle.

## 5. Approval gates (ask the user and wait)

Use AskUserQuestion. Write each question so it can be understood on its own.

- **G1. Reporting semantics.** Any change to what a reported number means. Examples:
  - showing the demographic evidence share, or changing the 50/50 imputation (CX-ML-010);
  - changing the unique-visitor time window;
  - changing what counts as an entry;
  - changing the occupancy formula.
- **G2. Models.** Swapping or adding detector, ReID or sex-classifier weights, or retraining them.
- **G3. Dependencies.** A new runtime dependency, or a large bundle increase.
- **G4. Contract and schema.** A local API contract bump, a backend API change, or a schema change
  with cross-component impact.
- **G5. Performance.** A fix that costs more than 10% of analysed frames per second, or more than
  10% CPU or memory, against the `desktop-ml-improvements` baseline.
- **G6. Rounds.** More than 3 review rounds for one batch.
- **G7. Anything destructive, out of scope or paid.**

## 6. The evidence standard

Every claim gets one of these evidence levels. Label it in every document.

| Level | Meaning | Allowed claim |
| --- | --- | --- |
| E0 | Reasoning from the code only | "Likely defect", "expected improvement" |
| E1 | A deterministic test reproduces it (fails before, passes after) | "Defect confirmed and fixed" |
| E2 | A replay on cached real detections shows the change in count or identity behaviour | "Behaviour changed on real tracks by X" |
| E3 | Scored against human-verified ground truth | "Accuracy improved from X to Y" |

**Rules**

- **Never claim an accuracy improvement without E3.** Without labels, say "expected, unmeasured".
- **Agents must not create ground truth.** Neither Claude nor Codex may label identities, crossings
  or sex from footage, because doing so means viewing footage (section 3) and would be circular.
  - Write a labelling protocol and tooling for a human annotator (Phase 1, Batch A).
  - Pre-filled suggestions are allowed only from numeric data. They must be marked unverified and
    excluded from scoring until a person confirms them.
- **Freeze the baseline first.** Record replay outputs, scenario results and benchmark numbers at
  the starting point (`START`) before any fix, so every change has a before and an after.
- **Run replays in both modes.** Run them with the synchronous ReID workers the replay uses today,
  *and* with the live bounded queue (CX-ML-011). Results that only hold without backpressure do
  not count.

## 7. Investigation scope

Each item is a question to answer with evidence, not an assumed defect. File paths are under
`desktop-tanaw/ml-service/` unless stated.

### 7.1 Person detection

Files: `app/detection/yolo_detector.py`, `app/detection/detector_selection.py`,
`app/camera/frame_geometry.py`, `app/camera/capture_worker.py`, `app/runtime/hardware.py`.

- **Thresholds and settings.**
  - Check the confidence, NMS IoU (0.45), class filter, `imgsz` per profile (480 or 640),
    letterboxing and the aspect ratio of resized frames.
  - Are small, distant people lost at 480? Are overlapping people suppressed by NMS in crowds?
  - Would class-agnostic NMS or a different IoU help, and at what cost?
- **CX-ML-014.** `tracking_confidence` is clamped to `min(requested, 0.08)`, so the setting has no
  effect from 0.08 to 0.95. Decide what the setting should do, fix the root cause, and keep the
  desktop request compatible.
- **Profiles.**
  - Check how `auto` picks fast, balanced or quality, and whether that choice is right for 1 to 4
    cameras on CPU, OpenVINO iGPU or CUDA.
  - Check how OpenVINO and PyTorch outputs differ for the same weights (confidence calibration,
    FP16).
- **Lighting and angle.**
  - Look for low-light, backlight and IR handling, and for top-down or steep-angle cameras.
  - Propose preprocessing (for example CLAHE on luminance) only if it is cheap *and* replays or
    labelled data show a benefit.
  - Do not add speculative image filters.
- **False positives.** Look for mannequins, posters, reflections, statues and people on screens.
  Is there a minimum box size, aspect ratio or persistence requirement before a track counts?

### 7.2 Tracking and stability

Files: `app/detection/tracker_configs/bytetrack.yaml` and `botsort.yaml`,
`app/tracking/identity_resolver.py`, `app/tracking/lost_track_linker.py`,
`app/camera/frame_renderer.py` (box smoothing), and `app/camera/camera_manager.py`.

- **Frame-rate mismatch, the top hypothesis.**
  - The tracker configs use `track_buffer` 45 and 60 *frames*, plus IoU-based association tuned for
    video rates.
  - A camera now gets about 0.9 to 1 analysed frame per second with 4 cameras on the reference
    laptop, and about 0.4 before the last cycle.
  - Work out the real lost-track memory in seconds, how far people move between analysed frames,
    and whether Kalman and IoU association fails at that spacing. Failure would cause ID switches,
    fragmented tracks and duplicate crossings or visitors.
  - Determine whether the tracker is told the effective frame rate. If association depends on
    cadence, scale the parameters to the *measured* analysed rate.
- **Recovery.**
  - Check how `lost_track_linker` and `identity_resolver` re-link a track after occlusion.
  - Measure their false-link risk (two people merged) against their missed-link risk (one person
    split).
- **Track ids after a reset.** After a reconnect, a detector fallback, a profile switch or a
  tracker reset, can new tracker ids collide with ids still held in counter, open-space or identity
  state? Look for stale state that a reset must clear.
- **Box smoothing.** Smoothing must stay a display concern. Counting must use the true
  (unsmoothed) geometry, or a deliberately chosen one. Check which it uses.

### 7.3 Entry/Exit counting

File: `app/counting/tripwire_counter.py`.

- **Anchor and line test.**
  - Which point of the box is tested: the centroid, the bottom centre or the feet?
  - Is it robust when the box changes height because of occlusion or partial view?
- **Crossings between frames.**
  - At about 1 fps, does segment intersection catch a person who passes the line between two
    analysed frames?
  - What happens when the track is lost during the crossing and re-acquired on the other side
    under a new id?
- **Hysteresis and jitter.**
  - Check stable sides, the pending sequence and expiry, and paired lines.
  - Do people standing on the line, loitering or going back and forth cause extra counts?
- **`remap_track` and `swap_tracks`.** When identity resolution remaps or swaps ids, is the
  direction state carried correctly? Can a remap cause a double count or lose one?
- **Two people at once.** Two people crossing together in opposite directions, and a group crossing
  shoulder to shoulder with merged boxes.
- **The balance.** Check that the shared balance cannot go negative or drift during the day, how it
  behaves at midnight, and how it restores after a restart.

### 7.4 Open Space counting

Files: `app/analytics/open_space.py`, `app/analytics/polygon.py`, `app/api/open_space.py`,
`scripts/replay_open_space.py`.

- Presence debounce: does a box flickering at the zone edge, or a short detection drop, make
  presence jitter?
- Is the zone test on the feet point or the box overlap? Is it consistent with Entry/Exit?
- Is a visitor counted as unique after a minimum dwell time, or on the first frame? Are passers-by
  or false positives counted?
- Is Open Space presence consistent with the Reports and Dashboard figures after the last cycle's
  fix, including after a restart and a restore?

### 7.5 Unique visitors and ReID

Files: `app/identity/unique_visitor_registry.py`, `app/identity/establishment_registry.py`,
`app/identity/gallery_store.py`, `app/reid/person_reid.py`, `app/reid/appearance_buffer.py`,
`app/reid/async_worker.py`, `app/reid/model_registry.py`, `app/evaluation/replay_reid.py`,
`scripts/evaluate_unique_visitors.py`.

- **Matching.**
  - Check the similarity thresholds, gallery size and expiry, and how embeddings are aggregated
    (averaging or best-of-N).
  - Check the quality gating on crops: size, blur, occlusion and truncation at the frame edge.
- **Dropped work under load.** When the bounded ReID queue is full and work is dropped, what
  happens to the visitor? Possible outcomes:
  - counted as new (over-count);
  - not counted (under-count);
  - retried.
- **Over-count risks:**
  - the same person split by occlusion;
  - re-entry after a break;
  - a change of pose or lighting;
  - a person who appears on two cameras at *different* places, where the cross-camera gallery
    should merge them.
- **Under-count risks:**
  - tour groups or families in similar clothes;
  - staff in uniform;
  - a false merge that chains several people into one identity.
- **Staff and repeat passers.** Staff walking in and out all day inflate counts. Propose a solution
  only if it needs no facial recognition and no user configuration beyond what exists. Otherwise
  document it as a limitation.
- **Persistence and recovery.** Check that identities persist correctly across a service restart,
  a crash, a restore (`app/analytics/restored_day.py`, `local_backup_repository.py`) and midnight.
- **Is it fit for real-world use?** Give an honest verdict, backed by E2 or E3 evidence, on whether
  the ReID model and approach are reliable enough for tourism sites, and where they break.

### 7.6 Sex classification

Files: `app/attributes/sex_estimator.py`, `app/analytics/visitor_sex.py`, the model cards
`models/sex_head_*.json`, `scripts/evaluate_sex_estimator.py`, and
`src/features/reports/model/daily-origins.ts` with `components/VisitorDetails.tsx` in the
desktop app.

- **Inference frequency and selection.** Check when a crop is classified, how many per identity,
  the quality gate, and the confidence threshold. Check how votes are aggregated per identity, and
  what happens when the identity merges or splits.
- **Accuracy.**
  - The `fast` head misses its own gates (balanced accuracy 0.8238, share MAE 0.0379). `quality`
    passes them.
  - Should `fast` ever produce reported figures? This is a G1 or G2 decision.
- **CX-ML-010.**
  - A day with 1 usable estimate and 99 missing is shown as 50/50 "estimated".
  - Propose how to expose the evidence share, behind G1.
- **Aggregation only.** Keep results aggregated. Never expose per-person sex anywhere.

### 7.7 Data integrity and synchronization

Files:

- `app/storage/` (the repositories, `local_data_store.py` and `local_database.py`);
- `app/camera/pipeline_manager.py`;
- `app/api/reporting.py`;
- `src/features/sync/services/cloud-sync.ts` and `local-backup.ts`;
- the backend endpoints these call.

- Is every counting event and identity write idempotent, ordered and stamped once with the frame
  time? What clock is used, and what happens if the system clock jumps?
- Are a crossing, the identity update and the daily summary written in one transaction? Do
  `after_commit` side effects only run after commit?
- **CX-INT-002.** Telemetry acknowledges rows outside the uploaded snapshot. **CX-INT-004.** Failed
  report deliveries can be hidden by history. Confirm or refute both, and fix them if they're in
  scope.
- After all the fixes, do Dashboard, Reports, the VAR forms, the cloud backup and the LGU telemetry
  agree for the same day?

### 7.8 Hidden bugs across the pipeline

- **`app/camera/camera_manager.py` (2,807 lines).**
  - Look for lock scope (CL-ML-005: the camera state lock is held during gallery matching and
    database writes), thread shutdown, and state not cleared on stop or restart.
  - Look for per-track dictionaries that are never pruned (memory growth over a 12-hour day).
- **The shared inference lock has no fairness** (CL-ML-010). Can one camera starve another, so that
  its crossings go unseen?
- Look for exceptions swallowed in worker threads, and for silent fallbacks that hide a failed model
  or camera.
- Duplicate events after a reconnect, or from both a live update and a rebuild.
- Long-run behaviour: run a synthetic multi-hour soak with the scenario simulator. Measure memory,
  gallery size, open intervals and thread count.

### 7.9 Tests and validation

Build a **scenario simulator** (Batch A): deterministic, synthetic sequences of boxes, track ids
and embeddings that drive the real counter, open-space, identity and registry code. It uses no
images, so it is safe for privacy and runs fast on CPU. It must cover at least these cases:

- **Occlusion and re-acquisition:**
  - occlusion for 1, 5 and 30 seconds, then re-acquired under the same or a new tracker id;
  - re-entry 10 minutes and 3 hours later;
  - a crossing during which the track is lost.
- **Line behaviour:**
  - two people crossing at the same time in opposite directions;
  - a group of 4 crossing with merged boxes;
  - a loiterer on the line;
  - someone going back and forth;
  - a crossing that falls between two analysed frames at 0.5 and 1 fps.
- **Identity:**
  - an ID swap at the line;
  - staff passing 30 times a day;
  - a tour group of 10 with near-identical embeddings;
  - one person on two cameras at different places.
- **Lifecycle:**
  - a camera reconnect mid-crossing;
  - a tracker reset with id reuse;
  - a detector fallback mid-day;
  - a crossing at 23:59:59 and 00:00:01 Asia/Manila;
  - a service restart and a backup restore mid-day.
- **Load:** a full ReID queue under load.

Each scenario states its expected entries, exits, occupancy and unique visitors, and becomes a
pytest test. Logic checks belong in pytest or Vitest, not Playwright.

### 7.10 Cross-system consistency

- No regression in Reports, the Dashboard, the VAR1, VAR2M and VAR3M forms, cloud backup or restore,
  LGU telemetry, or the web portal.
- If a reported figure's meaning changes, that needs G1 first. Then update every consumer and its
  tests in the same batch.

## 8. Workflow

### Phase 0: Preconditions and baseline (Claude)

1. Do the section 4 precondition, and record `START` (or `START_TREE`). Confirm the current branch
   is `desktop-ml-improvements` in `/home/ggervzsss/Projects/TANAW`.
2. Record the environment in `01-environment-and-baseline.md`:
   - the hardware, Python and Node versions, the detector runtime and the profiles;
   - the full gates from section 9 at `START`, before any change;
   - the baseline of `benchmark_live_pipeline.py`;
   - the existing replay outputs (`evaluate_tracking`, `evaluate_unique_visitors`,
     `replay_tracking`, `replay_open_space`) on the cached detections.
3. Check whether the user has filled any labels in `evaluation/ground-truth/`. Note this as E3
   available or unavailable.

### Phase 1: Independent audits (in parallel, read-only)

- **Claude** writes `02-claude-architecture-review.md`: an architectural and logical review of
  section 7, with findings in the format of section 10.
- **Codex**, in a new `delegate_task`, writes `03-codex-blind-audit.md`. It covers the same scope,
  read-only, and **without** Claude's document. Brief Codex with sections 2, 3, 4, 6 and 7 and the
  section 10 format. Tell it not to run the E2E suites, and not to open images or video.

### Phase 2: Validation (Codex)

In a new `delegate_task`, give Codex Claude's review. For **each** Claude finding, Codex:

- confirms, refutes or revises it, with file and line evidence;
- where it's feasible, adds a failing test that reproduces it (E1), without fixing anything yet;
- states its confidence and the affected user-visible figures.

Output: `04-codex-validation.md`.

### Phase 3: Consolidation, plan and approval (Claude)

1. Reconcile both audits and the validation in `05-consolidated-findings.md`. Mark disagreements,
   and settle each with evidence, not by majority.
2. Write `06-implementation-plan.md` as ordered batches. For each batch, give:
   - the findings it covers and the root cause;
   - the planned change, and the files it touches;
   - the tests to add;
   - the evidence level expected after the change;
   - the performance risk;
   - the rollback path.

   **Batch A** is always the evidence foundation: the scenario simulator, a replay with the live
   bounded queue, crossing-event and Open Space presence label formats, a labelling protocol and
   tool for a human annotator, and a metrics script. That script reports:
   - entries and exits, as absolute and percentage error;
   - the Open Space presence error at sampled times;
   - unique visitors, as count error, plus over-merge and over-split rates;
   - ID switches and track fragmentation.
3. Collect every decision that needs a gate and ask the user. Do not implement gated items until the
   user answers.
4. Send Codex the plan for review in a new `delegate_task`, and resolve its objections. Then show the
   user a short summary of the plan before implementing.

### Phase 4: Implementation (Codex), with review by Claude

For each batch:

1. **Codex** implements it in a new `delegate_task`. Codex:
   - fixes root causes, keeps changes minimal and consistent with the architecture, and preserves
     behaviour that isn't in scope;
   - adds tests that fail before the fix and pass after it;
   - runs the fast checks for each area it touches (section 9);
   - updates `07-change-log.md` with one entry per significant change, in the section 10 change
     format.
2. **Claude** reviews the batch:
   - reads the batch's diff and re-runs the tests. Commit nothing, so use `git diff START` and
     the change log to separate batches. Record the changed files per batch in
     `00-workflow-state.md`;
   - re-runs the scenario suite and the replays, then compares them with the Phase 0 baseline;
   - writes `08-batch-<x>-review.md`.

   Treat any unexplained change in counts on the replays as a defect until it's explained.
3. Send Claude's findings back to Codex in a new `delegate_task` to fix. Claude fixes trivial items
   itself. Allow at most 3 rounds per batch (G6).
4. Re-run the benchmark after any batch that touches the hot path, and check it against G5.

### Phase 5: Validation (both)

1. Run the full gates from section 9.
2. Run the scenario suite, the replays (in both ReID modes) and the benchmark. Write
   before-and-after tables to `09-validation.md`.
3. If labels exist, score with the metrics script and report E3 results with confidence intervals
   and the clip count. Otherwise state plainly that accuracy is unmeasured and list what labelling
   would unlock.

### Phase 6: Final cross-review and report

1. Codex runs a final independent review of the whole diff, in a new `delegate_task`, and writes
   `10-final-review-codex.md`. Fix or disclose everything it finds, then re-run the affected gates.
2. Claude writes `11-final-report.md`. It covers:
   - the executive summary;
   - findings, and how each was resolved;
   - each change, as problem, root cause, solution and expected improvement, with its evidence
     level;
   - before-and-after tables;
   - the honest real-world fitness verdict for detection, ReID and sex classification;
   - the limitations and the remaining manual validation;
   - rollback;
   - the next steps.
3. Give the user:
   - a PR title and description for `desktop-ml-improvements` into `new-ui`, or the base the user
     names, with a testing summary and **no attribution lines**. The PR covers both cycles when
     both are unmerged, so describe each one;
   - a Conventional Commits message, such as `fix(desktop): ...` or `feat(ml): ...`, that covers
     every change made since `START` (all uncommitted changes), with **no attribution lines**.

   Do not commit.

## 9. Test gates (from AGENTS.md)

- **ML service**, from `desktop-tanaw/ml-service`: `uv run ruff check .`,
  `uv run ruff format --check .`, `uv run mypy .`, `uv run pyright`, `uv run pytest`.
- **Desktop**, from `desktop-tanaw`: `npm run type`, `npm run lint`, `npm test`.
- **Targeted Playwright** when a screen, workflow or mocked request changes. Review both light and
  dark mode.
- **Before handing over:** `npm run test:e2e`, then `npm run test:electron`. Run them only from the
  orchestrator, not in parallel with a delegate that is running tests.
- **A failure:**
  - run it on the base branch to see whether it predates the change;
  - treat flaky tests as defects to fix;
  - report anything unresolved.
- **Packaged builds** (`npm run ml:bundle` and the distribution build) are needed only if a model,
  an asset or the contract changes. Otherwise list them as not run.

## 10. Formats

**Finding:**

```text
ID · title
Agent · component · severity (Critical/High/Medium/Low) · classification
  (confirmed defect | likely defect | accuracy risk | reliability risk | maintainability)
Evidence level (E0–E3) · confidence
Root cause (file:line links)
Reproduction (test name or steps; synthetic only)
User-visible impact (which figure is wrong, in which direction, how often)
Proposed fix · performance impact · gates needed (G1–G7)
```

**Change log entry:**

```text
Change · batch · files
Original problem → root cause → solution
Expected improvement (and evidence level reached)
Tests added · performance delta · behaviour intentionally changed · rollback
```

## 11. Stop and resume

- **If a provider hits a usage limit, crashes or is interrupted:**
  - save the exact state in `00-workflow-state.md`: the phase, the batch, the task ids, the open
    findings, which files are modified, and the next command;
  - stop without guessing what the delegate would have produced.
- **On resume:**
  - re-read the state file and `git status`;
  - re-check that results are still current; any source edit since the last gate run makes it
    stale;
  - continue from the recorded point.
- **Never claim a gate passed** unless you ran it after the last source edit.
