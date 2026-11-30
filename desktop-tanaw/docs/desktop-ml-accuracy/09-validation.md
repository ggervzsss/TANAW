# Phase 5 Validation

**Author:** Claude (`claude-opus-5-5`). Codex was at its usage limit when Phase 5 began. Under the owner's
2026-11-29 override, Claude ran every Phase 5 step. All numbers below come from Claude's runs.

**Final tree:** `post-I` (source equal to `I-interrupted` `268b0cc2`), plus the final-review fixes for FR-1,
FR-2 and FR-4 (snapshot `post-final-fixes` `1a8f60d2`).

- **Versions.** The ML API contract is 7 (it was 3 at START). The backup format is 2 (it was 1). The SQLite
  schema is unchanged in this cycle: revision 001 has no DDL diff.
- **Which tree each check ran on.** Replays, end-to-end suites and the benchmark ran on `post-I`. The fixes
  touch ML-service Python only. After them, Claude re-ran the ML gates and `ml:bundle`, and Codex re-ran the
  paired-line replay and the lock probe (section 8).

**Baseline for comparison:** `post-A1` `ff091004`, which is START's production behaviour plus the
evaluation tooling. Batch A1 changed no production behaviour (`08-batch-A1-review.md`). START itself
(`1962487c`) has no replay tooling, so the replays compare post-A1 with post-I using each tree's own scripts
and the same flags. Outputs are in `ml-service/evaluation/results/phase-5/` (ignored).

**Evidence level:**

- Replays and the benchmark are **E2**: behaviour on two local clips.
- No human-verified labels exist (`ground-truth/` holds templates only), so **accuracy is unmeasured (E3
  unavailable).** No figure below is an accuracy claim.
- A change in a count shows that behaviour changed. It does not show whether the count got closer to the
  truth.

## 1. Gates on the final tree

The ML gates were re-run after the last source edit (the final-review fixes). The desktop, backend and
portal gates ran on `post-I`; the fixes did not touch those trees.

| Area | Command | Result |
| --- | --- | --- |
| ML service | `uv run ruff check .` / `ruff format --check .` | All checks passed / 197 files already formatted |
| ML service | `uv run mypy .` / `uv run pyright` | No issues in 197 files / 0 errors, 0 warnings, 0 informations |
| ML service | `uv run pytest -q` (unit tests, scenario suite, strict-xfail reproductions) | 803 passed, 5 xfailed, 37 subtests passed after the fixes (796 on `post-I`) |
| Desktop | `npm run type` / `npm run lint` / `npm test` | Passed / passed / 85 files, 516 tests |
| Backend (last changed in G-c) | ruff, format, mypy, pyright, pytest | All pass. Claude's run and the final review's run: 471 passed, with 90 PostgreSQL-backed tests skipped because there is no local database. Codex's G-c run, against a disposable PostgreSQL 17: 561 passed, 0 skipped. |
| Portal (last changed in G-c, generated client only) | type / contracts:check / `npm test` | Passed / passed / 328 tests |
| Portal | `npm run lint` | **Fails:** pre-existing `lint:tailwind` `flex-shrink` at the unchanged `src/features/admin-dashboard/dashboard.css:260` |
| Desktop E2E | `npm run test:e2e`, then `npm run test:electron` | See section 4 |
| Packaged builds | `npm run ml:bundle`, Linux distribution | See section 5 |

**The mypy gate (FR-7).** For the final reviewer, the documented `uv run mypy .` failed. Claude's Phase 5
source exports under `evaluation/results/phase-5/trees/` were seen as duplicate `app` packages. They now live
in `phase-5/.trees/`, and the plain command passes on 197 files.

The five remaining xfails are strict reproductions of carried limitations:

- CL-ACC-006: stationary feet register as a crossing when the box top is truncated;
- the Batch E different-source stitch clears the single-line exit guard. This applies only without
  paired lines;
- F-08: a source-ID swap at the line, in two parametrisations;
- F-28: lookalike prototypes cascade across sequential visitors.

## 2. Replays: START behaviour (post-A1) → final (post-I)

### 2.1 Live manager path, dense doorway at 3 fps and controlled occlusion at 5 fps

Each cell shows entries/exits/final occupancy, then unique visitors (u) and resolver stable tracks (st). The
geometry is a single line, the only one post-A1's tools support. BoT-SORT comes from `--tracker auto`.

| Clip | ReID | Queue | post-A1 | post-I |
| --- | --- | --- | --- | --- |
| Dense doorway | Fast | sync | 14/12/4 · u8 · st27 | 12/13/3 · u10 · st37 |
| Dense doorway | Fast | bounded | 14/12/4 · u10 · st29 | 12/13/3 · u10 · st37 |
| Dense doorway | Quality | sync | 14/12/4 · u10 · st27 | 12/13/3 · u10 · st40 |
| Dense doorway | Quality | bounded | 14/12/4 · u11 · st29 | 12/13/3 · u10 · st38 |
| Controlled occlusion | Fast | sync | 6/7/4 · u5 · st19 | 8/7/6 · u6 · st26 |
| Controlled occlusion | Fast | bounded | 6/7/4 · u4 · st23 | 8/7/6 · u6 · st26 |
| Controlled occlusion | Quality | sync | 6/7/4 · u5 · st19 | 8/7/6 · u6 · st26 |
| Controlled occlusion | Quality | bounded | 6/7/4 · u5 · st23 | 8/7/6 · u6 · st26 |

What this shows:

- **Sync and bounded agree on the doorway metrics in every post-I cell:** entries, exits, final occupancy and
  unique visitors. In post-A1 the unique counts differed by up to 2 (8 vs 10, and 5 vs 4).
- **Stable tracks still differ** for dense Quality (40 vs 38).
- **The doorway counts changed** (14/12/4 → 12/13/3, and 6/7/4 → 8/7/6). This table uses a single line, so
  it cannot show any effect of the paired-line geometry. Attributing a change to a particular batch is a
  hypothesis; the per-batch reviews tie specific changes to synthetic tests and traces.
- **More stable tracks** (27–29 → 37–40) is consistent with Batch E refusing ambiguous stitches. That too is
  a hypothesis for this table.
- **Which count is closer to the truth is unknown (E3).**

### 2.2 Open Space unique visitors (live manager)

Each cell shows predicted unique / qualified zone visits / unidentified visits / physical tracks.

| Clip | ReID | Queue | post-A1 | post-I |
| --- | --- | --- | --- | --- |
| Dense doorway | Fast | sync | 21/26/0/38 | 22/26/0/38 |
| Dense doorway | Fast | bounded | 24/26/0/38 | 24/26/0/38 |
| Dense doorway | Quality | sync | 22/26/0/38 | 22/26/0/38 |
| Dense doorway | Quality | bounded | 24/26/0/38 | 23/26/0/38 |
| Controlled occlusion | Fast | sync | 17/21/1/31 | 20/21/1/31 |
| Controlled occlusion | Fast | bounded | 18/21/**4**/31 | 20/21/**1**/31 |
| Controlled occlusion | Quality | sync | 18/21/1/31 | 20/21/1/31 |
| Controlled occlusion | Quality | bounded | 18/21/**4**/31 | 20/21/**1**/31 |

What this shows:

- **Unidentified bounded visits fell from 4 to 1 on the occlusion clip.** Contention no longer drops a
  visit's only evidence (Batch F, F-R1-2).
- **The sync/bounded gap narrowed but did not close.** In post-I, predicted unique visitors still differ by
  2 for dense Fast (22 vs 24) and by 1 for dense Quality (22 vs 23). The occlusion pairs agree. The largest
  post-A1 gap was 3 (21 vs 24).
- **The occlusion unique count rose from 17–18 to 20 of 21 qualified visits.** This is consistent with the
  carried Batch F limitation, where fewer fast views per person lost some same-day merges. Without labels it
  is unknown which grouping is right. The Batch F review compared against post-E (15/18 → 20), which is a
  different baseline from this post-A1 comparison.

### 2.3 Pre-association cadence matrix (ByteTrack and BoT-SORT, phases 0 and 0.5)

Each cell shows doorway entries/exits summed over runs, the summed doorway unique estimate (u) and the
summed Open Space zone visits (vis).

| Clip | Matrix | post-A1 | post-I, single line | post-I, desktop paired lines |
| --- | --- | --- | --- | --- |
| Dense doorway | ReID off, 5/3/1 fps (12 runs) | 119/129 · u104 · vis615 | 114/140 · u84 · vis546 | 36/17 · u36 · vis546 |
| Dense doorway | Fast, bounded, 1 fps (4 runs) | 25/31 · u15 · vis222 | 26/38 · u14 · vis153 | — |
| Dense doorway | Quality, bounded, 1 fps (4 runs) | 25/31 · u15 · vis222 | 26/38 · u14 · vis153 | — |
| Dense doorway | Fast or Quality, bounded, 5/3/1 fps (12 runs) | — | — | 36/17 · u36 · vis546 |
| Controlled occlusion | ReID off, 5/3/1 fps (12 runs) | 49/69 · u47 · vis296 | 65/75 · u55 · vis303 | 17/13 · u17 · vis303 |
| Controlled occlusion | Fast, bounded, 1 fps (4 runs) | 11/12 · u10 · vis104 | 18/19 · u11 · vis95 | — |
| Controlled occlusion | Quality, bounded, 1 fps (4 runs) | 11/12 · u10 · vis104 | 18/19 · u13 · vis95 | — |
| Controlled occlusion | Fast / Quality, bounded, 5/3/1 fps (12 runs) | — | — | 17/13 · u17 / u16 · vis303 |

What this shows:

- **Dense-clip Open Space visits fell**: 615 → 546 with ReID off, and 222 → 153 at 1 fps. This is consistent
  with Batch D's missed-frame bridge and Batch C's capture-time expiry rejoining fragments, but that is a
  hypothesis for this matrix.
- **Occlusion-clip visits did not all fall.** With ReID off they rose slightly (296 → 303); with ReID at
  1 fps they fell (104 → 95). The direction of the true error is unknown.
- **The paired-line column is production geometry.**
  - The desktop's default Entry and Exit lines require a complete two-line crossing, so many fewer doorway
    events count than with the single legacy line.
  - That is the intended paired-line behaviour, and each line pair is one physical crossing.
  - Post-A1's tooling has no paired-line option, so no before value exists for this column.
- **The cadence harness's doorway unique estimate** is a per-run gallery, not a cross-run figure.

### 2.4 Replays added by Batch I

The Batch I soak, lock and replay checks are in `01-environment-and-baseline.md` ("Batch I, Claude's
runs"). Post-H and post-I give identical crossing rows.

## 3. Scenario suite

The synthetic scenario suite (`app/evaluation/scenarios`, `tests/test_scenarios.py`) runs inside `pytest`
on the final tree: 796 passed, 5 strict xfails. Four of the five xfails are scenario cases (section 1).

It covers:

- doorway crossings, stitches and reversals;
- Open Space qualification and presence holds;
- midnight attribution;
- bounded-queue contention;
- commit and rollback recovery;
- backup v2 restore;
- sex view dedup;
- alias and binding retirement.

## 4. End-to-end suites

Run from `desktop-tanaw` in order, with no delegate running.

| Suite | Run | Result |
| --- | --- | --- |
| `npm run test:e2e` (browser) | 1 | **70 passed** (6.2 min) |
| `npm run test:electron` (full build, then the Electron config) | 1 | 6 passed, **1 failed**: `main-logging.spec.ts` "development: closed launch pipes …" |
| `main-logging.spec.ts` alone | 2 runs | 2 passed each time (built and development) |
| `npm run test:electron` | 2 | **7 passed** (3.8 min) |

**The intermittent Electron failure (origin unverified).** After sign-in, the development-mode window showed "Camera service
unavailable — The local ML service context changed" (from `electron/services/ml-service-supervisor.ts`)
instead of `.overview-layout` within the 8 s expectation.

- **What did not change.** Neither the supervisor nor the spec changed in this cycle (`git diff 1962487c`).
  The fake sidecar and the contract fixtures did change, and they can affect timing.
- **Plausible cause.** The message is the supervisor's guard for a request that arrives while the enterprise
  context is rebinding after sign-in. The run overlapped a CPU-heavy `pytest` run that Claude started.
- **Origin unverified.** The exact case was not run on START under comparable load, so it is unknown whether
  the failure predates this cycle. It is recorded as an open intermittent failure.
- **Decision (Claude, under the owner's delegation).** No product change in this cycle. Before a release, run
  the spec repeatedly on START and on the final tree under load. Fix it if it is a regression; otherwise make
  the Dashboard retry automatically after a rebind.
- **A second miss in the final-fix round.** Codex's targeted Playwright run once missed the camera startup
  toast. The case passed on a `new-ui` export and on a single-worker rerun. Its cause is also unverified.

## 5. Packaged builds

The contract changed (3 → 7) and the backup format changed (1 → 2), so packaged builds apply.

| Step | Result |
| --- | --- |
| `npm run ml:bundle` (model verification with quality ReID and sex heads, PyInstaller freeze, `verify-ml-runtime.mjs`) | **Passed.** The frozen service started, its health check passed, and it reported `api_contract_version` 7. Every bundled detector loaded under OpenVINO. Bundle size: 1,597 MiB. |
| `npm run build` (tsc and Vite) | **Passed** |
| `npm run dist:linux` → `deployment:validate` | **Not run to completion.** It stops with "VITE_API_BASE_URL is required when creating a TANAW desktop installer". |
| `npm run renderer:verify` | Stops on the same requirement |
| `builder:linux`, `release:verify:linux`, `verify-installed-application.mjs` | **Not run.** They depend on the step above. |

**Why the installer was not built.** This checkout has only `.env.production.example`, with no
production API URL. Claude did not invent one: an installer pointed at a guessed backend would be a
misleading artefact.

**To finish the installer:** set `VITE_API_BASE_URL` (in `.env.production.local` or the environment) and run
`npm run dist:linux`. On Windows, run `npm run dist`. Both run the installed-application verifier, which now
expects contract 7.

All build outputs (`ml-service/dist`, `ml-service/build`, `dist`, `dist-electron`) are Git-ignored.

## 6. Live benchmark: START → final

**Setup.**

- **Code.** Each tree ran its own `scripts.benchmark_live_pipeline`. START ran from a `git archive` export of
  `1962487c`; START has no `--workloads` option, and its default is the doorway workload. The final code ran
  with `--workloads doorway`.
- **Input.** The real local clip `cctv-dense-doorway-60s.mp4`, so detection and ReID run.
- **Settings.** Auto profile, zero viewers, 20 s warmup, 60 s measured window, on a 4-CPU host.
- **Order.** START, final, final, START, final, START, START, final, for each camera count.
- **Validity.** All 16 windows were valid.

| Cameras | START fps (4 windows) | Final fps (4 windows) | Change | CPU % of one core, START → final | RSS MiB (mean of per-window medians), START → final |
| --- | --- | --- | --- | --- | --- |
| 1 | 3.86 / 5.19 / 5.23 / 4.94 (mean 4.81) | 4.38 / 5.27 / 5.57 / 5.08 (mean 5.08) | **+5.6%** | 279.1 → 264.3 (−5.3%) | 713.9 → 708.2 (−0.8%) |
| 4 | 2.57 / 3.78 / 3.56 / 3.66 (mean 3.39) | 3.20 / 3.28 / 3.43 / 3.37 (mean 3.32) | **−2.1%** (primary, all valid windows); −9.5% in a sensitivity check without START's first window | 348.3 → 363.7 (+4.4%); +0.7% without that window | 1,168.1 → 1,158.2 (−0.8%) |

**Reading.**

- **1 camera.** The final code analyses more frames per second with less CPU and memory.
- **4 cameras, all valid windows.** Throughput is within the G5 limit (−2.1%).
- **START's first 4-camera window** ran at 2.57 fps and 310% CPU. The harness counts it as valid. Its lower
  load (3.8 against 6.5–7.0) does **not** establish a warm-up cause, so it stays in the primary result.
- **Sensitivity check.** Without that window the change is −9.5% fps and +0.7% CPU. That is within the 10%
  limit, but close to it.
- **Limits of this comparison.** This is a cumulative doorway comparison. It cannot isolate any batch, and it
  does not cover Open Space. Any attribution of the cost to particular batches is a hypothesis.
- **Unresolved per-batch observations.**
  - G-a's first 4-camera doorway group showed −13.0% with all windows valid. Its reversed repeat was unstable
    (+22.5%, 48–65% spread).
  - G-c's first 1-camera Open Space pair showed +22.7% CPU alongside +43.4% throughput. Its repeats were
    −2.7% and +0.9%.
  - H's own benchmark admitted no ReID work.
  - Batch I's reversed 4-camera repeat was +0.1% for doorway and −2.3% for Open Space.
- **Max gaps.** The final code's per-camera maximum analysed gap at 4 cameras is 2.2–3.2 s. START's harness
  did not report it.
- **Recommendation.** If release requires G5 clearance, repeat the matched 4-camera doorway and Open Space
  comparisons on a dedicated quiet host. Treat −9.5% as the conservative doorway figure.

Outputs: `ml-service/evaluation/results/phase-5/bench/`.

## 7. Accuracy

**Accuracy is unmeasured.** No clip has human-verified counts: every `source_people` value is `null`, and
`ground-truth/` holds templates only. The metrics script (`scripts/score_counts.py`, Batch A2) and the
labelling protocol (`labelling-protocol.md`) are ready.

Labelling would unlock the following:

- **Doorway counting:** entries and exits per crossing against verified events. Precision, recall and
  balance error with confidence intervals, per cadence (5/3/1 fps and live-shaped), on single and paired
  lines.
- **Open Space:** qualified visit count and presence error, including visits that cross midnight.
- **Unique visitors:** same-day re-identification pairs, with split and merge rates. These would settle the
  carried Batch F question of whether fewer fast views lost true merges or false ones.
- **Sex split:** per-day aggregate error. This would let the F-16 display and fast-head decision be judged
  on evidence.
- **Detector profiles:** CXA-016 calibration per workload.

A useful minimum is about 10 clips of 60 s per mode (doorway and Open Space), each at a different site or
time of day, labelled by two annotators following `labelling-protocol.md`.

## 8. Final-review fixes (Phase 6)

The fixes for FR-1 (committed doorway counts), FR-2 (corrections after a restore) and FR-4 (empty sex
refresh) were implemented by Codex and reviewed by Claude. Details are in `07-change-log.md`.

| Check | Result |
| --- | --- |
| ML gates, re-run by Claude after the last source edit | ruff passed; 197 files formatted; mypy reports no issues in 197 files; pyright reports 0 errors; pytest: 803 passed, 5 xfailed, 37 subtests |
| Paired-line cadence replay, before vs after the fixes (Codex) | 24 runs per version; all 83 crossing rows equal. Dense doorway 36 entries / 17 exits, occlusion 17 / 13. The JSON reports are byte-identical. |
| Lock probe under a 250 ms stalled write (Codex) | Raw publication 268.4 ms (post-H) → 0.03 ms. Status 271.0 ms → 2.4 ms. |
| `npm run ml:bundle`, re-run by Claude | **Passed.** Health check passed with contract 7; bundle size 1,597 MiB. |

Outputs: `ml-service/evaluation/results/final-fixes/` and `phase-5/ml-bundle-2.log`.
