# Batch B Review (Claude)

Batch diff: tree `post-A1` `ff091004` → `post-B` `9f68227b`. 31 files, +293 / −196.

## Verdict

**Accepted.** F-15 (CXA-021) is fixed: no person-level sex estimate is produced, serialised or
drawn anywhere. The daily aggregates are unchanged.

## What I checked

- **ML service.** The diff:
  - removes `_live_sex_estimate`;
  - removes `DisplayTrack.sex_estimate` and its two build sites (doorway, Open Space);
  - removes the runtime detections dump field and the `LiveSexEstimate` response model.

  `main.py` now builds HTTP runtime state and the WebSocket envelope through one function,
  `build_camera_states`, so both transports use the same schema. `_sex_evidence` (anonymous
  input to the daily aggregate) is untouched. `grep` finds no `sex_estimate` left in `app/`,
  `src/` or `electron/`. The only match is the replay's aggregate-only `sex_estimate()`, which
  returns daily counts.
- **Desktop.**
  - `track-labels.ts` keeps only the tracker, state and confidence line.
  - The "Male/female estimate" developer switch and the `demographics` setting are removed.
  - Stored settings with the old key are parsed safely, because the key is ignored.
  - The types and all fixtures are updated.
- **Contract 3 → 4** is bumped in all four places (`api_contract.py` with its reason,
  `ml-service-contract.ts`, both verify scripts) plus the test fixtures. The parity tests pass.
- **Gates (re-run by Claude):**
  - ML: ruff, format (177), mypy, pyright pass; pytest **611 passed, 25 xfailed**.
  - Desktop: type, lint pass; **502** tests pass.
  - Targeted Playwright `camera-preview` + `open-space`: **12/12** passed, including dark-mode
    cases. Codex also ran 32 targeted tests across 7 specs, all passing.
- **Benchmark (G5):**

  | Cameras | START fps | post-B fps | CPU | RSS |
  | --- | --- | --- | --- | --- |
  | 1 | 4.95 | 5.09 | 277% | 691 MB |
  | 4 | 0.92–0.94 | 0.89–0.91 | 357% | 1,223 MB |

  This is within noise, so G5 passes. Fast ReID at 4 cameras: 27 of 80 results stale (F-13 is
  still open, as expected).

## Packaged builds

The contract changed, so `npm run ml:bundle` and the distribution build need to run before
handover (prompt section 9). Scheduled for Phase 5.
