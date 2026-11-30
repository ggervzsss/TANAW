# Batch A2 Review (Claude)

Batch diff: tree `post-B` `9f68227b` → `post-A2` `cba32c3e`. 17 files, +2,725 / −7.

## Verdict

**Accepted.** It is tooling and documentation only, with no production module changed.

## What I checked

- **New files:**
  - `evaluation/LABEL_FORMATS.md` is tracked-eligible (outside the ignored `ground-truth/`;
    `git check-ignore` returns nothing).
  - `labelling-protocol.md`.
  - The `count_labels`, `count_metrics`, `count_predictions` and `label_clip_state` modules.
  - The `label_clip.py` GUI and the `score_counts.py` scorer.
- **Script edits:**
  - `replay_open_space.py` additionally exports `presence_samples`.
  - `replay_tracking.py` and `replay_cadence.py` export frame dimensions, source window and video
    digest, for scoring alignment.

  There is no behaviour change in the counting outputs.
- **Privacy:**
  - The annotator refuses headless use: it checks for a local X11 or Wayland socket and rejects
    offscreen Qt.
  - Its core is a pure module tested with synthetic arrays.
  - Labels go to the ignored `ground-truth/`.
  - Pre-fills are written `verified: false`.
  - The scorer exits 2 when any submitted record is unverified.
  - The tool was **not** run on footage.
- **Statistics rules:** bootstrap CIs only with ≥ 10 independent clips that have usable data;
  Wilson intervals for binomial proportions.
- **Gates (re-run by Claude):** ruff, format (185), mypy, pyright pass; pytest **624 passed,
  25 xfailed**.

## Remaining limitation

E3 still needs a human to annotate the clips with `label_clip.py` and the protocol. The final
report states this as the main manual step.
