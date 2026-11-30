# Batch G-a Review (Claude)

Batch G-a covers retry, recovery and clock handling: F-20 and F-21 in full, plan item 12, and objection 12 of
`06-plan-review-codex.md`. Codex `gpt-6.2-sol` (high) implemented it in task
`node:delegated-task:command%3Amcp%3A2d90a54d-3646-4c7a-aec1-3000d67c22dd%3Adelegate-task%3A08a0d6e3-6704-4e54-b6a4-44a79ab841a4`.
Codex's account is in `07-change-log.md` (Batch G-a) and its numbers are in `01-environment-and-baseline.md` (Batch G-a).

Reviewed tree `post-G-a` `31cf4d03`, against `pre-G-a` `99de1ea1`, using a temporary index. There is no `src/`, `electron/`
or `scripts/*.mjs` change. The contract stays 4 and the SQLite schema is unchanged.

## Round 0 verdict: accepted

## Gates (re-run by Claude on `31cf4d03`, after the last source edit)

| Command | Result |
| --- | --- |
| `uv run ruff check .` | All checks passed |
| `uv run ruff format --check .` | 194 files already formatted |
| `uv run mypy .` | No issues in 194 source files |
| `uv run pyright` | 0 errors, 0 warnings, 0 informations |
| `uv run pytest -q` | 773 passed, 6 xfailed, 37 subtests passed |

## What I checked

- **The first write is atomic.**
  - `_persist_count_event` writes the establishment observation, the ledger row and the session state in one
    `_atomic()` transaction. Without an establishment registry, it now uses a real transaction whose rollback
    invalidates the standalone gallery. Before, it used `nullcontext`.
  - A pending entry joins `_pending_entry_events` only in `after_commit`, so a rolled-back crossing leaves no
    in-memory work behind.
  - A failure raises a `RuntimeError` naming the event id, direction, camera and capture time. The processing loop
    turns it into the camera's error state through `_set_session_error`.
  - Before this batch, the same exception also stopped the camera, without that context.
- **Enrichment retry.**
  - A pending event leaves memory only in `after_commit`.
  - A failed enrichment keeps the event under the same event id, marked `retrying`. Retrying events stop asking for
    ReID evidence and ignore late bank results.
  - After the normal wait plus `MAX_PENDING_REID_WAIT_SECONDS`, the event settles as `degraded_pending`.
  - `is_entry_pending` skips an entry that a report submission already settled.
  - `_resolve_unique_entry` takes `self._lock` again inside the flush. That is safe because `_lock` is an `RLock`.
- **Restart recovery.**
  - Binding an enterprise settles all interrupted pending entries as degraded. So do camera start and stop, scoped
    to the camera.
  - `finalize_pending` is now limited to entries and returns its row count, which is logged.
  - No embedding is persisted for recovery, so retention is unchanged.
- **Commit-aware caches.**
  - `LocalDatabase.after_rollback` runs on any exception that leaves the outermost transaction, including a failure
    at commit. Nested `transaction()` calls register in the outer transaction.
  - On rollback, `_refresh_registry` clears every registry, gallery version and placeholder, so a second camera
    reloads only committed identities.
  - Track links, `_last_sweep_at`, the refresh throttle and the Open Space `_area_observed`, pending and signature
    state now publish after commit.
  - The camera's area repository shares the registry's database, so these callbacks belong to the same transaction.
- **Clock handling.**
  - Doorway refresh throttles on monotonic time. A refresh under a backward wall step enriches the stored span. It
    never creates a crossing or re-dates one.
  - `clock_discontinuous` is shared by the Open Space run and the occupancy checkpoint.
  - An occupancy checkpoint at an earlier wall instant cannot overlap stored coverage. It resumes in a new interval.
  - The balance cache is reused only while the requested instant lies between the latest included movement and the
    next excluded one. It is never filled inside a transaction.
  - Tie order is unchanged: entries before exits.
- **Counts are unchanged.**
  - The 48 paired-line cadence pairs (76 entries and 42 exits per tree) match post-F in crossing rows, balances and
    unique counts.
  - So do the 12 cached live-manager pairs (30 entries and 18 exits per tree).
- **Callers.** The new enterprise-mismatch `ValueError` in `use_establishment_registry` is unreachable from
  `pipeline_manager`, which already checks the enterprise before attaching.

No defect found.

## G5

Codex ran the 1- and 4-camera benchmarks against post-F on one host and session, interleaved, with a reversed repeat.

- **The first 4-camera doorway group dropped 13.0%** (3.28 → 2.85 fps), with low spreads (3.4% / 7.0%).
- **In that group, native inference time rose too:** 257 → 289 ms per camera (+12%), with detector lock wait
  728 → 805 ms.
  - G-a does not touch the detector or inference. A matching rise in native inference points to host contention,
    not this code.
- **The reversed repeat moved the other way:** +22.5%, with both timing measures falling and post-F alone ranging
  1.37–2.68 fps.
- The other groups are within noise or positive.
- G-a adds no per-frame work outside crossings, pending flushes and failure paths.

I record G5 as **unmeasurable on this host**. The 4-camera doorway G5 for G-a joins Batches E and F in the
Phase 5 quiet-host run.

## Carried limitations (disclose in `11-final-report.md`)

- **A failed first write loses that crossing.** The counter has already consumed the transition. The failure stops
  the camera with an error that names the crossing. Nothing is silently lost, but the movement is not recovered.
- **Interrupted pending entries are settled as degraded unique estimates** on restart. No appearance evidence
  survives a restart, by design.
- **The legacy incremental ledger stays commit-ordered.** The establishment balance uses event time with entries
  before exits at a tie. Aligning the legacy consumers would change reporting semantics (G1). The consumers are
  recorded in `07-change-log.md`.
- **After a service restart,** the first occupancy checkpoint starts a new coverage interval instead of continuing
  the previous one.
- **After a rollback,** every gallery reloads from SQLite. A registry's in-memory provisional wait clocks restart.
  This happens only on failure paths.
