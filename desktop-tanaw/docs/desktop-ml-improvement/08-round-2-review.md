# Round 2 Review

Round 2 batches: 2A, 2B, 2C and 2D (Claude), and 2E plus R1-CL-1 (Codex).

- Codex's independent review of Claude's batches: `08-round-2-review-codex.md`.
- Claude's review of Codex's batches and validation of Codex's findings: this file.

## Claude's review of 2E (keyboard zone editing) and R1-CL-1

**2E.** Files: `OpenSpaceOverlay.tsx`, `OpenSpaceZoneControls.tsx`, `camera-setup.css`, plus
narrow wiring in `CameraSettingsPanel.tsx` and `CameraVideoPreview.tsx` and a midpoint helper
in `open-space-editor.ts` (each approved by Claude during the batch).

- A keyboard-only path exists: **Start zone** creates a centred box. **Add point**, or Enter /
  Space on a focused vertex, inserts the midpoint of the following edge and focuses the new
  vertex. Arrow nudges stay in bounds, delete moves focus to a neighbouring vertex, and the
  12-point limit applies.
- Claude reviewed the light and dark screenshots. The focus ring is visible, the help text
  explains the keys, and the point counter and toolbar sit below the feed.
- One pre-existing observation: the dialog's Undo button has no visible border in dark mode.
  The button predates this work (present at `ff2ef017`), so it is out of scope.
- Gates (Codex): type, lint, 499 unit tests, and `open-space.spec.ts` 7/7 (two new keyboard flows).

**R1-CL-1.** `bindEnterpriseContext` keeps the camera generation when the enterprise ID is
unchanged, and still invalidates on a different enterprise. The refreshed request is stored for
future recoveries. Three new recovery tests.

Verdicts: **2E Accept**, **R1-CL-1 Accept**.

## Validation of Codex's findings on Claude's batches

Every finding was checked against the code; each was reproduced by Codex with a probe or a
precise mechanism. All ten are accepted and fixed.

| ID | Severity | Verdict | Fix | Regression test |
| --- | --- | --- | --- | --- |
| R2-CX-001 | High | Confirmed | Dirty days moved from memory into a SQLite table, `establishment_dirty_days`, added to the canonical schema baseline (no new migration). Marks are written in the inputs' transaction and deleted in the same transaction as the rebuilt summaries. A failure or an outer rollback, such as a rejected report submission, keeps every mark, and a mark rolls back with its inputs. The throttle timestamp is advanced only on commit. | `test_a_failed_rebuild_keeps_every_days_work`, `test_a_rejected_outer_transaction_keeps_the_marks`, `test_a_mark_rolls_back_with_its_inputs` |
| R2-CX-002 | Medium | Confirmed | Covered by the same design. A fresh reader still sees the uncommitted deletion's marks, enters a write transaction, and waits on SQLite until the rebuild commits. The in-process rebuild lock was removed. | `test_a_fresh_reader_waits_for_a_rebuild_that_has_not_committed` |
| R2-CX-003 | High | Confirmed | Marks are durable, so startup cleanup, which rebuilds changed days before finalizing, applies pending work after a restart. Interval-only recovery no longer invents empty days. | `test_pending_work_survives_a_restart_and_is_rebuilt_before_finalizing` |
| R2-CX-004 | Medium | Confirmed | Restore rebuilds pending local days in the same write transaction before deciding which server days to restore. | `test_restore_never_finalizes_a_server_day_over_pending_local_inputs` |
| R2-CX-005 | Medium | Confirmed | `GET /metrics/establishment/summary?period=` reads fresh. Live date ranges keep the throttle. | `test_a_report_period_reads_a_fresh_summary` |
| R2-CX-006 | High | Confirmed (it explains the measured 4-camera freshness tail) | Processing accepts a slot frame only while it is at most 3 source-frame intervals old (at least 150 ms), or 0.5 s before the camera's rate is learned. The rate is learned from capture's per-frame demand checks. An older frame waits for its replacement, which capture converts while the loop waits. | `test_a_frame_left_in_the_slot_through_an_inference_is_not_analysed` |
| R2-CX-007 | Medium | Confirmed | Raw JPEG encodes are serialized per camera, with a re-check of the cache, so concurrent viewers share one encode. Raw stream subscribers are counted and released in the iterator's `finally`. A direct request keeps conversion for 1 s, down from 5 s. | `test_concurrent_raw_viewers_share_a_single_encode`, `test_raw_viewer_demand_ends_when_the_viewer_disconnects` |
| R2-CX-008 | Medium | Confirmed | Harness: `processed_fps` removed. Throughput is counted at detector completion. Frame-age percentiles come from the service's new per-completed-frame figures (`processing_frame_age_p50_ms` / `_p95_ms`, `frames_analysed`), with once-a-second samples only for the baseline. | n/a (tooling) |
| R2-CX-009 | Low | Confirmed | The ReID sharing key uses the canonical (`realpath`) model path. The concurrent first-load test uses an isolated model copy and asserts exactly one creation, non-null sessions and readiness. A symlink test was added. | `test_cameras_starting_together_load_a_model_once`, `test_a_symlink_to_a_model_shares_its_session` |
| R2-CX-010 | Medium | Confirmed | The notice is rebuilt on completed analyses in the current stream. It needs 30 s of history and computes the rate over a 30 s window. It turns on below 3.0 fps and off at 3.5 fps or more, is withdrawn after 15 s without a completed frame, and resets on reconnect, stop and start. | six tests in `test_processing_rate_telemetry.py` |

R1Z-CX-001 was verified by Codex.

## Codex verification of the fixes, and follow-up fixes

Codex's targeted check (`08-round-2-final-check-codex.md`) **verified R2-CX-001 to 006 and
R2-CX-009**. Its evidence:

- A month-boundary probe: a rejected submission kept its pending rebuild, and the refreshed
  snapshot then submitted successfully.
- No SQLite lock-order inversion.
- Concurrent embeddings matched with a worker closing mid-inference.

One synthetic rebuild held the SQLite writer for about 483 ms (6,000 observations, 12,000
intervals). That is now at most once per 15 s for interval-only changes, against every second
before. Camera write delay on a very busy day remains a workload question.

Five follow-up items were found and fixed:

| ID | Severity | Item | Fix | Regression test |
| --- | --- | --- | --- | --- |
| R2F-CX-001 | Medium | A queued raw viewer could re-encode an older frame over a newer cached one. Subscriber reads also refreshed the 1 s direct-request window. | The frame is chosen after taking the encode lock. The cache is never replaced by an older cursor. `wait_for_stream_frame(subscriber=True)`, used by the HTTP stream, does not touch the direct-request timer. | `test_a_queued_raw_viewer_never_replaces_a_newer_cached_frame`, `test_raw_subscribers_do_not_extend_the_direct_request_window` |
| R2F-CX-002 | Medium | The harness compared frame age differently across versions, capped viewers, and gave no capture-thread CPU. | Frame age is measured identically on every version, one sample per frame handed to analysis, through the hand-off method. N subscriber viewers per camera. Capture-thread CPU is read from `/proc`. A run is marked invalid if a running camera's detector hook counted nothing. | (tooling) |
| R2F-CX-003 | Low | A grabbed frame whose retrieve failed was not counted as a source frame. | Every successful grab counts. | `test_every_grabbed_frame_counts_even_when_its_retrieve_fails` |
| R2F-CX-004 | Medium | The notice revived on the first frame after a gap. | A gap longer than the sample window starts a new window and clears the latch. | `test_a_gap_in_completed_frames_starts_a_new_window` |
| R2F-CX-005 | Low | Calibration preview frames entered the analysis telemetry. | Only frames the detector analysed are recorded. | (covered by the existing processing-loop tests; preview publication unchanged) |

These follow-up fixes change code Codex reviewed. They are included in the final
cross-model review.

## Status

Round 2 closed after the follow-up fixes (ML gate re-run below). The final idle benchmark is
running, then the final cross-model review. Round 3 is not planned: no High or Critical
findings remain open.
