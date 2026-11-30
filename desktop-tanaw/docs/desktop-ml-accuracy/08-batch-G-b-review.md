# Batch G-b Review (Claude)

Batch G-b covers the sync contract: F-22 telemetry snapshot and F-23 pending report paging. These are plan item 11
and objection 11 of `06-plan-review-codex.md`.

- Implemented by Codex `gpt-6.2-sol` (high) in task
  `node:delegated-task:command%3Amcp%3Af83a02a9-e841-4485-b58a-7bc6fe0e05b4%3Adelegate-task%3A138a1a60-2690-4f51-a61e-b77c5e25a104`.
- Codex's account is in `07-change-log.md` (Batch G-b).
- Reviewed tree `post-G-b` `03817959` against `post-G-a` `31cf4d03` (temporary index).
- **The local ML API contract moves from 4 to 5**, as pre-approved under G4. All four places are bumped, and the
  renderer types, preload mocks and fake sidecar are updated.
- No backend API, generated contract or SQLite schema change.

## Round 0 verdict: accepted

## Gates (re-run by Claude on `03817959`, after the last source edit)

| Command | Result |
| --- | --- |
| `uv run ruff check .` | All checks passed |
| `uv run ruff format --check .` | 196 files already formatted |
| `uv run mypy .` | No issues in 196 source files |
| `uv run pyright` | 0 errors, 0 warnings, 0 informations |
| `uv run pytest -q` | 777 passed, 6 xfailed, 37 subtests passed |
| `npm run type` | Passed |
| `npm run lint` | Passed (Tailwind canonical classes clean, 263 files) |
| `npm test` | 85 files, 512 tests passed |

Targeted Playwright runs are Codex's (not re-run by Claude):

- browser `unified-reporting.spec.ts`: 6 passed;
- Electron `ml-report-live-events.spec.ts` and `reports-layout.spec.ts`: 2 passed.

The full suites are Phase 5.

## What I checked

### Telemetry snapshot (F-22)

- `/metrics/telemetry-snapshot` reads everything inside one SQLite writer transaction (`begin immediate`):
  - the materialized summary (`fresh=False`);
  - today's balance and live occupancy;
  - the unsubmitted and unsynced counts;
  - the enterprise;
  - the ledger id;
  - `max(count_events.id)`.
- No other writer can be mid-transaction, so every id up to the watermark is committed.
- Camera states are collected before the writer lock, because they take pipeline locks.

### Acknowledgement

- `mark-synced` now takes `{enterprise_id, ledger_id, event_id_through}`.
- It checks the bound enterprise, checks the ledger inside its own transaction, and marks only
  `synced_at is null and id <= watermark`.
- A late insert, including one with an earlier wall timestamp, gets a higher id, stays unsynced and goes in the next
  check-in. The watermark never leaves the device.
- The renderer captures the token and enterprise at the start of the pass and pins the POST's `Authorization` to
  them. It refuses to acknowledge if the signed-in account changed.

### Pending reports (F-23)

- SQL filters `sync_status = 'pending_cloud_sync'` before keyset paging on `report_id`.
  - The only statuses in the schema are `pending_cloud_sync`, `synced` and `upload_rejected`. The new filter is
    therefore equivalent to the old client-side filter, with no row cap.
  - Removing rows during the pass cannot skip or repeat a page.
- The manual upload uses a scoped direct lookup instead of scanning the latest 500 submissions.
- Per-item results:

  | Case | Result |
  | --- | --- |
  | 400, 409, 413 or 422 | Terminal rejection recorded on that submission |
  | Any other HTTP status | The item stays pending; later items proceed |
  | 401, 403, 429, or no response | Stops the pass |

- The history endpoint and submission ids are unchanged.
- Report mutations and the raw-data purge now require the bound enterprise.

### Concurrency

- In-flight report uploads are keyed by base URL, enterprise and submission, so two enterprises cannot share an
  upload promise.

No defect found.

## Notes and carried limitations

- **The snapshot holds the SQLite writer lock while it reads.** Camera writes wait for it. The read uses the
  materialized summary, and the balance replays only today's events, so the hold should be short. It is not
  benchmarked, because the check-in is periodic, not per frame. Disclose it.
- **`list_pending_report_submissions` opens a read transaction,** but each row's camera breakdown is read on a
  separate connection. Submitted breakdowns do not change, so there is no observable effect.
- **History views and finalized raw-data cleanup still read the bounded history** of the latest 500 submissions.
  This is recorded in `07-change-log.md`.
