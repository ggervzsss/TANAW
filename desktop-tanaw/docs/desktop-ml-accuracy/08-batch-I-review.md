# Batch I Review (Claude, self-review)

Batch I covers long-run reliability: F-24, F-25 and F-26.

**Authorship.**

- **Code:** written by Codex `gpt-6.2-sol` (high) in task
  `node:delegated-task:command%3Amcp%3Aa5d5f323-e34b-4412-8f67-eae2c3699f41%3Adelegate-task%3A53b9a382-e5d0-4f06-b1d8-c9ff3e45cbe6`.
- **Interruption:** the task stopped on Codex's usage limit before the replays, the benchmark and the
  Playwright runs.
- **Completion:** under the owner's 2026-11-29 override, Claude completed the batch. Claude reviewed the code,
  made no source edits, and ran every gate and measurement after the last source edit.
- **Separation lost:** for this batch, implementation-review separation is weaker than for A1–H. Claude
  reviewed Codex's code using only Claude's own measurements. This is disclosed in `11-final-report.md`.

**Trees:** `post-I` = `I-interrupted` `268b0cc2` for all source, plus docs. Compared against `pre-I`
`6409176b` and post-H `bc3d6007`.

**Contract:** 6 → **7** (G4 pre-approved for health and ReID counters). Bumped in all four places, plus the
response schema, the renderer types, the fixtures and the fake sidecar. Backup format 2 and SQLite 001 are
unchanged.

## Round 0 verdict: accepted

## Gates (run by Claude after the last source edit)

| Command | Result |
| --- | --- |
| ML `ruff check` / `ruff format --check` | All checks passed / 197 files already formatted |
| ML `mypy` / `pyright` | No issues in 197 files / 0 errors, 0 warnings, 0 informations |
| ML `pytest -q` | 796 passed, 5 xfailed, 37 subtests passed |
| Desktop `type` / `lint` / `npm test` | Passed / passed / 85 files, 516 tests passed |
| Targeted browser Playwright (4 specs) | 23 passed |

## What I checked

### F-24: capture and status no longer wait for SQLite

- **Lock order.** A new `_doorway_write_lock` orders the session and generation check, the ledger commit and
  any reconnect or error transition. The order is counting → doorway write → capture/status.
- **Short capture/status hold.** The crossing data and the monitoring snapshot are captured under `_lock`.
  The write itself runs outside `_lock`.
- **No deadlock.** Every acquisition I traced follows the order: `stop`, `update_counting_config`,
  `_mark_reconnecting` (capture thread, no lock held), `_set_session_error` (processing loop, no lock held),
  `_persist_count_event` and `_flush_pending_entry_events`.
- **Every frame-generation change is fenced.** All three `_invalidate_stream_frames_locked` callers now hold
  the doorway write lock. A write cannot run after an invalidation that it used to be serialised against.
- **Commit-aware publication from G-a is kept.** The pending entry and `session_updated_at` publish after
  commit.
- **Measured effect.** Under an injected 250 ms WAL write, raw publication fell from about 265 ms to under
  1 ms, and status from about 270 ms to under 10 ms. The counting lock still covers the write, by design.
- **No fairness change.** The burst gap tail differed in one run and matched in the repeat. Real 4-camera
  intervals show no starvation. Per plan, no round-robin admission was added.

### F-25: failed and empty ReID work are reported

- Health now reports completed, failed and empty tasks separately. `*_reid_evidence_degraded` turns on after
  three consecutive unusable attempts and clears on a success.
- Submission bookkeeping now happens under one lock. A late result from an ended session is counted as
  `stale_session` and is not delivered.

### F-26: aliases and bindings are retired

- **Alias retirement.**
  - On a merge, the resolver retargets `_source_to_stable` and flattens alias chains to one hop.
  - `retire_aliases` keeps an alias only while a source mapping or a pending doorway entry references it.
  - I checked that this cannot drop in-flight ReID evidence. `source_mapping_matches` requires the exact
    track id to still exist, so a result for a merged-away id was already rejected before Batch I. Aliases
    only redirect ids that are still live.
- **Binding retirement.**
  - `retain_track_bindings` drops a camera's cached bindings for keys that are no longer live.
  - The live keys are: resolver and counting tracks within their TTL, pending crossings, and active or
    unsaved Open Space visits.
  - A later observation reloads the day-scoped binding from SQLite.
  - Other cameras are untouched. Gallery retention is unchanged.
- **Soak.** Over 12 simulated hours, aliases went 270 → 0 and cached bindings 3,240 → 0. Gallery, RSS,
  threads and backup round trips are equal.

### Counts and speed

- **Counts are unchanged** (E2): 48 cadence runs per tree with 106 entries and 60 exits each, plus identical
  live-manager crossing rows and identity updates.
- **G5 passes** on valid 4-camera windows for both workloads: doorway +0.1% fps, Open Space −2.3% fps, CPU
  and RSS within ±1%. The 1-camera results are no loss or unmeasurable, with none beyond 10%.

No defect found.

## Carried limitations (disclose in `11-final-report.md`)

- **Weaker review for this batch:** self-review, as described under Authorship.
- **CXA-018 items not fixed:**
  - a blocked native capture read can outlive the stop join;
  - a blocked native detector call can delay Stop and other cameras through the process-wide inference lock;
  - a detector failure after startup ends that camera's loop;
  - a native ReID call can keep its worker alive past close.
  - Their consumers are listed in `07-change-log.md`.
- **The counting lock still covers each crossing's SQLite write.** A stalled write still delays that camera's
  next analysed frame. It no longer blocks capture or status.
- **The 4-camera doorway quiet-host G5 for E, F and G-a** is partly answered by this batch's valid reversed
  repeat, run at load 6–7. Phase 5 still runs the full matrix on the final tree.
