# Batch H Review (Claude)

Batch H covers sex reporting. F-17 deduplicates sex evidence by provenance. F-16 is recorded only, following the
owner's decision of "no change" to the display and "keep" for the fast head.

- **Implementation:** Codex `gpt-6.2-sol` (high), task
  `node:delegated-task:command%3Amcp%3A814d3b27-d675-4c29-a7d9-a2dc621466a9%3Adelegate-task%3A19697b46-970d-4eab-8381-9af91ae01a99`.
- **Codex's account:** `07-change-log.md` (Batch H).
- **Trees reviewed:** `post-H` `bc3d6007` against `pre-H` `0dc4349c`, compared in a temporary index.
- **Runtime changes:** `visitor_sex.py`, `sex_estimator.py`, `camera_manager.py`, `establishment_registry.py`,
  `appearance_buffer.py` and `establishment_repository.py`.
- **Unchanged:** no renderer or contract change (contract stays at 6, backup format at 2), and no schema change.

## Round 0 verdict: accepted

## Gates (re-run by Claude on `bc3d6007`, after the last source edit)

| Command | Result |
| --- | --- |
| `uv run ruff check .` / `ruff format --check .` | All checks passed / 196 files already formatted |
| `uv run mypy .` / `uv run pyright` | No issues in 196 files / 0 errors, 0 warnings, 0 informations |
| `uv run pytest -q` | 792 passed, 5 xfailed, 37 subtests passed |
| `npm run type` / `npm run lint` / `npm test` | Passed / passed / 85 files, 516 tests passed |

Codex ran the targeted Reports Playwright specs, `unified-reporting` and `enterprise-reports-history`: 11 passed in
light and dark mode. Claude did not re-run them.

## What I checked

### The view key
`sha256("{scope}:{source_track_id}:{requested_at.hex()}")[:32]`.

- **Scope.** For a doorway, `scope` is the session's event scope. For Open Space, it is the area run id.
- **Track and time.** `source_track_id` is the sample's original physical track. It is carried through the
  doorway bank, async results and stitches. `requested_at` is the admission call's single monotonic stamp, so the
  fast and quality heads share a key for the same crop.
- **Anonymity.** The key is anonymous. It uses no identity, biometric or person attribute, and it cannot be
  reversed into a visitor.

### Storage
- The observation payload now carries `[quality_head, [(key, weighted_logit, weight), ...]]` beside the existing
  `sex_logit_sum` and `sex_weight` columns. This is the same class of evidence the observation already stored, at
  view granularity. It expires with the observation record.
- An upsert without new sex evidence keeps the stored views.
- Observation payloads are not exposed by any API, report or backup. Codex added a backup privacy test.

### The dedup rule
- **Owner.** In `visitor_female_probabilities`, each view key is credited to exactly one owning row. The owner is
  chosen in this order: confirmed binding first, then the quality head, then the earliest row in capture order.
- **Contribution.** Each row then contributes only the views it owns.
- **Legacy rows.** Rows without view evidence keep their aggregate contribution.
- **Effect.** Dedup happens before weighting, so one view counts once. The daily output is still the summed visitor
  probabilities.

### Effect and privacy
- **Synthetic effect (E1).** A doorway visitor whose one view arrived through several paths moves from female to
  male once the duplicates are removed. The regression fails on post-G-c and passes here. Distinct-view parity,
  the midnight split and retention expiry are covered.
- **Privacy.** No per-person or per-track sex estimate is exposed anywhere. Reports and backups still receive
  daily aggregates only.

No defect found.

## G5

- **What Codex ran.** The matched benchmark produced 19 of 22 valid windows. Startup invalidated three, and
  throughput and CPU varied between repeats.
- **Why it says nothing about Batch H.** The synthetic stream admitted no ReID work, so Batch H's code path was
  not exercised.
- **The added cost.** One SHA-256 per kept sample when evidence is attached, which happens at most once per
  refresh per track. A per-view merge runs during the periodic day rebuild.
- **Status.** Recorded as **not exercised**. Batch H's cost joins the Phase 5 real-clip quiet-host run.

## Carried limitations (disclose in `11-final-report.md`)

- **F-16 (owner decision).** The sex split is shown as "estimated" at any evidence share, and the fast head keeps
  feeding reported figures although it misses its gates. Nothing is implemented for this.
- **Older rows.** Rows written before Batch H keep their original, possibly duplicated, weighting until they
  expire.
- **Accuracy.** Sex-split accuracy is unmeasured (E3).
