# Local count evaluation formats

Batch A2 defines the inputs for E3 scoring. The examples below are synthetic. Keep all real
annotations, replay manifests and results inside the ignored `evaluation/ground-truth/` or
`evaluation/results/` directories. The [human labelling protocol](../../docs/desktop-ml-accuracy/labelling-protocol.md)
describes what to label and how to verify it.

## Label file, schema version 1

Use one `labels.json` per clip. The envelope carries `schema_version: 1`, an anonymous `clip`,
the `video_sha256` digest, `source_fps`, `source_frame_count` and a `records` array. A file made
with a detector cache also records `raw_cache_sha256` or `source_cache_sha256` for the
pre-association or legacy cache respectively. The latter is required to score legacy
`source_track_id` links. Clip, optional line and visit references are short ASCII identifiers
using letters, digits, hyphens or underscores. Person references use `p1`, `p2` and so on,
and are scoped to one clip. Zone IDs must match the replay configuration exactly.

Every record has `kind`, `clip`, `verified` and, when verified, `verified_by`. Enter reviewer
initials or an anonymous role such as `reviewer_A`. Drafts have literal `verified: false` and
omit `verified_by`. All records in a submitted file must carry literal `verified: true`. The
scorer reports excluded draft counts by kind and exits with code 2 before opening predictions
or writing scores if any submitted record has a false, missing or non-boolean verification
flag. Each record can be stored or exported as a JSON object. A frame record and its person
assignments are reviewed together.

Times are seconds on the source frame clock, with frame 0 at time 0 and frame *i* at
`i / source_fps`. Use the same constant-frame-rate source and geometry for labels and
replay. Intervals include the start and exclude the end, including when the end equals the
clip duration. These examples show the contents of `records`.

```jsonl
{"kind":"crossing_window","clip":"sample","start_seconds":0,"end_seconds":8,"verified":true,"verified_by":"reviewer_A"}
{"kind":"crossing","clip":"sample","t_seconds":2.4,"direction":"entry","person_ref":"p1","line":"door","verified":true,"verified_by":"reviewer_A"}
{"kind":"presence","clip":"sample","t_seconds":3,"zone_id":"main","count":1,"verified":true,"verified_by":"reviewer_A"}
{"kind":"ignored_interval","clip":"sample","scope":"presence","start_seconds":4,"end_seconds":5,"verified":true,"verified_by":"reviewer_A"}
{"kind":"visibility","clip":"sample","person_ref":"p1","start_seconds":1,"end_seconds":4,"verified":true,"verified_by":"reviewer_A"}
{"kind":"frame","clip":"sample","frame_index":30,"people":[{"id":"p1","bbox":[0.2,0.2,0.4,0.8],"detection_index":0}],"verified":true,"verified_by":"reviewer_A"}
{"kind":"visitor","clip":"sample","visit_ref":"v1","person_ref":"p1","source_track_id":42,"verified":true,"verified_by":"reviewer_A"}
{"kind":"visitor_inventory","clip":"sample","verified":true,"verified_by":"reviewer_A"}
```

- **Crossings.** A verified window asserts that all eligible crossings in that window are
  labelled, including windows with zero events. The optional line is descriptive.
  The scorer maximizes the number of one-to-one matches within the configured tolerance
  (default 1 second, inclusive). Each match is within one clip, one direction and one
  contiguous reviewed span. It walks the two time-ordered sequences and pairs the earliest
  eligible events. Anonymous person and line references remain available for review.
  Predictions outside the reviewed windows, and labels and predictions inside
  `scope: "crossings"` ignored intervals, are outside the scoring exposure. Remaining
  unmatched predictions and labels are reported as FP and FN, respectively.
- **Presence.** A label of zero means the reviewer saw an empty zone. Match by clip and zone
  to the latest replay snapshot at or before the sample, up to `--presence-max-age` seconds
  old (default 1). Stale, unavailable or missing snapshots are reported as unaligned. A
  snapshot cannot carry across a `scope: "presence"` gap. Report ignored and unaligned samples
  alongside MAE. Absolute percentage error is 0% when truth and replay are both zero, 100%
  when truth is zero and prediction is nonzero, and `100 × |prediction − truth| / truth` otherwise.
  This convention also applies to entries, exits and unique visitors.
- **Frame truth.** Reuses `evaluate_tracking.py`'s `frame_index` and `people: [{id,bbox}]`
  structure. Batch A2 boxes use full-source normalized `[x1,y1,x2,y2]` coordinates.
  `detection_index` is the zero-based box index in that frame's named cache. Omit it for
  a manual box. Include everyone visible in the evaluation region on each reviewed frame,
  with an empty array when nobody is visible. Draft `candidates` may hold cache box
  suggestions. Verification clears them. Visibility records define continuous visible
  spans per person. Every person in a reviewed frame must agree with those spans. A
  `scope: "tracking"` ignored interval cuts continuity. Scoring uses shared source frame
  indexes and one-to-one box IoU matches (default minimum 0.5). A changed matched ID within
  a span is a switch. A matched–missed–matched run within a span is one fragmentation,
  even if the returning ID also switches. An unsampled or unreviewed frame contributes
  no miss.
- **Visitor identity.** One visitor record per labelled source track or untracked visit.
  The legacy evaluator's `source_people` map is equivalent to the per-source
  `source_track_id` → `person_ref` links. Assign the same person reference across repeat
  visits and track changes. Omit `source_track_id` when the person has no reliable cache
  link. The optional `t_seconds` marks a frame for review. A verified
  `visitor_inventory` attests that the entire clip's qualifying visitors were reviewed,
  including clips with zero visitors. Truth counts distinct person references. An
  over-merge is a predicted visitor linked to multiple people, divided by predicted
  visitors with verified links. An over-split is a person linked to multiple predicted
  visitors, divided by people with a confirmed prediction. Blank denominators produce
  `null`. The replay can link multiple source IDs through one physical track. The scorer
  retains every verified link and reports people without confirmed predictions and
  predicted tracks without verified links.

## Replay sources manifest

Give each clip an explicit input per metric. Paths are relative to the manifest directory
or absolute local paths. Omit bindings for metrics outside the annotation scope. Use matching
video, geometry, mode, thresholds and cadence for your evaluation question. A cadence report
can supply both crossings and presence. Choose its zero-based `results` index independently
per experiment.

```json
{
  "independent_clips": false,
  "clips": {
    "sample": {
      "video_sha256": "<64 lowercase hexadecimal characters>",
      "crossings": {"format":"cadence","path":"sample-cadence.json","run":0},
      "presence": {"format":"open_space","path":"sample-area.json"},
      "frames": {"format":"tracking","path":"sample-tracking.jsonl"},
      "visitors": {"format":"unique_visitors","path":"sample-unique.json"}
    }
  }
}
```

- `cadence` reads `replay_cadence.py`'s timestamped doorway crossings and Open Space
  presence snapshots from the selected run. For complete review windows, event totals
  reconcile to the run's entries and exits.
- `tracking` reads `replay_tracking.py`'s frame JSONL for crossing events or box sequences.
  Historical JSONL without geometry needs `"frame_size":[width,height]` for frame scoring
  and `"source_window":[left,top,width,height]` in normalized full-source coordinates if
  cropped. The current replay writes both fields of the frame size and the exact source
  window on every frame. Each event uses the source frame timestamp unless it provides
  its own `t_seconds`.
- `open_space` reads `replay_open_space.py`'s `presence_samples`. Regenerate older Open
  Space reports with only dwell visits and cadence reports missing event times or zone IDs
  before scoring the corresponding metric.
- `unique_visitors` reads `evaluate_unique_visitors.py`'s JSON output and its
  `predicted_unique`, `track_sources`, `track_visitors` and input fingerprints.
  Review the qualifying-visit definition of the replay you selected.

```sh
uv run python -m scripts.score_counts \
  --labels evaluation/ground-truth/sample/labels.json \
  --predictions evaluation/results/replay-sources.json \
  --output evaluation/results/count-score.json
```

The report gives reviewed and scored clip counts, records by kind, per-clip coverage and
metrics, and pooled aggregates. A pooled count error uses the difference between the two
totals. The mean clip errors also show mismatches that cancel in the pooled counts.
Only set `independent_clips: true` when each clip is an independent recording unit.
From 10 independent clips **with a usable result for a metric**, the scorer reports
a 95% percentile interval on the mean clip metric using 2,000 seeded draws of whole
clips with replacement. Below 10, the interval is `null`. A Wilson 95% interval is used
for the binomial proportion of independent clips with at least one FP or FN in a given
direction. Events, frames, people and visits within a clip can be correlated. Their rates
use clip bootstrap where shown.

To compare anchors offline, add `anchor_zone: {"zone_id":"main","polygon":[[x,y],...]}`
to a clip's replay binding, provide the tracking frames and presence samples, and pass
`--compare-presence-anchors`. Both comparisons use the same boxes and a full-source
normalized polygon. The scorer tests instantaneous occupancy with either the box centre
or bottom centre as a floor-contact proxy, and applies the same presence alignment and
MAE calculation. This geometry comparison leaves F-11 as a production limitation.
