# Human labelling protocol for desktop ML evaluation

This protocol prepares the human evidence required for E3 scoring. Work through the clip
locally and record the evidence in [the versioned label format](../../ml-service/evaluation/LABEL_FORMATS.md).

## 1. Prepare the evaluation set

1. Assign the recording an anonymous clip ID. In a local dataset manifest record each clip's
   source, SHA-256, rights holder or dataset provider, licence and access terms, anonymous
   camera/session code, source frame rate and dimensions, camera mode, and reviewed
   tripwire directions or zone geometry. TANAW is an academic capstone. Each new clip
   requires a licence that permits non-commercial academic use. Follow any limits on
   storage, review and redistribution. Record rights and permission before adding a clip.
2. Keep footage, crops, frames, detector caches, label files and the dataset manifest on
   the machine. Use the ignored subdirectories of `ml-service/evaluation/`. Use anonymous
   person references such as `p1`. Keep names, contact details, face data, identifying
   descriptions, demographic labels and identity embeddings out of annotations. Human
   annotators review the footage. Agents can work with synthetic fixtures or already
   derived numeric replay data.
3. Record the tripwire, inside/outside direction, zone polygon and qualifying-visit rule
   before review. Use a constant-frame-rate source. Plan the review windows and presence
   sample schedule before examining replay errors. For comparisons across replay
   cadences, use the same verified ground truth and alignment tolerances.

## 2. Label the clip

From `desktop-tanaw/ml-service`, a human at the machine can launch the local annotator.

```sh
uv run python -m scripts.label_clip \
  --video evaluation/clips/sample.mp4 --clip sample --reviewer reviewer_A \
  --geometry evaluation/ground-truth/sample/geometry.json
```

Press **Y** on the initial confirmation window. `--geometry` accepts local full-source
normalized overlays such as
`{"lines":{"door":[[0.5,0],[0.5,1]]},"zones":{"main":[[0.2,0.2],[0.8,0.2],[0.8,0.8],[0.2,0.8]]}}`.
Select the annotated line or zone with `--line door` or `--zone-id main`. To show cache boxes,
supply `--raw-cache` for pre-association detections or `--legacy-cache` for boxes with
detector source IDs. Cached boxes are suggestions. Review the underlying picture.

- **Browse.** **A/D** step a frame, **J/L** move roughly a second, and **G** then a zero-based
  source frame number and **Enter** jumps to that frame. **N** then a positive number and
  **Enter** selects the anonymous person reference.
- **Crossing.** Count a person once when the person's floor contact passes through the
  configured doorway from one side to the other. A partial step, jitter, movement along
  the doorway, and a same-side return count as zero. For a paired doorway, mark the
  completed passage at the far boundary. At the first frame where the passage is clear,
  press **E** for entry or **Q** for exit. Mark both people separately if two cross together.
  Mark the first reviewed frame with **M**, then the last reviewed frame with **W**.
  A complete reviewed window with no events establishes zero crossings.
- **Open Space presence.** Count the visible people whose floor contact is on or inside
  the zone at the chosen frame. Include a passer-by while inside. The qualifying-visit
  rule applies separately to unique visitors. Sample at fixed times, for example once per
  second, and add any predefined edge-case samples. At each frame press **C**, type the
  count including zero, and press **Enter**. Record separate zone IDs when applicable.
- **Tracking.** Use one anonymous reference per physical person for the clip. For each
  reviewed frame, choose a box with **B** and assign it to the active person with **P**.
  Drag a manual rectangle for a missed person or to correct a poorly fitting box.
  **Y** removes the active person's assignment. Use **Z** for a reviewed frame with
  zero people. **F** saves the frame's numeric suggestions as an unverified draft.
  Use **M** on the first visible frame and **I** on the last to record a visibility span
  for the active person. Start a separate span after total occlusion, out-of-view gaps or
  ambiguous identity. Use the same person reference after a gap only if continuity is clear.
- **Unique visitors.** Apply the selected replay's visit eligibility rule to the entire
  clip. Use motion continuity, reappearance timing, and non-identifying appearance cues
  to link a repeat visitor. A reused detector ID or similar clothing alone gives
  insufficient evidence. With a reviewed legacy source box selected, **S** binds the
  source ID to the active reference. Use **U** for a qualifying visit with no reliable
  source ID, including a missed visitor. Review each visit record. After reviewing the
  full inventory, press **T** and verify it, including when zero visitors qualified.
  Changes to visitor records require another inventory review.

If glare, blur or occlusion makes a crossing, zone count or frame assignment uncertain,
mark the span with **M**, then **O** for crossings, **K** for presence or **H** for tracking.
Verify the ignored interval itself and keep it as narrow as possible. Review both sides
of a crossing and adjacent frames around a zone edge. If a cache source ID represents
different people, keep a separate untracked visit record for each qualifying person
whose source link is ambiguous. If it is unclear whether a qualifying visitor was
counted twice in the inventory, leave the inventory draft and resolve it in adjudication
or withhold the clip from visitor scoring.

## 3. Verify and adjudicate

1. Use **R** to cycle saved records. Check the active record in the status area against
   the original footage. **V** verifies only that record using the initials or anonymous
   role supplied at launch. The tool saves each change locally to
   `evaluation/ground-truth/<clip>/labels.json`. **X** deletes the selected record
   and **Esc** closes the window. If a crash leaves a lock file, close any other
   annotator session before removing that clip's stale `labels*.lock` file.
2. Have a second human independently label at least 20% of the clips, with at least two
   clips when available. Include busy, sparse, low-light and ambiguous boundary or
   occlusion cases. Use separate `--pass-id pass_A` and `--pass-id pass_B` values for
   `labels.pass_A.json` and `labels.pass_B.json`. Keep replay outputs and the other
   pass out of the second review.
3. Compare the passes before consensus. Report directional crossing agreement using the
   scored time tolerance, presence exact agreement and mean absolute disagreement on
   shared sample times, and same-person agreement on a fixed set of visit pairs.
   Match anonymous references by reviewed trajectory across the passes. Record the
   number of compared events, samples and pairs along with ignored spans.
4. A human adjudicator reviews disagreements against the clip and verifies the consensus
   records in the scoring file. Keep the pass files local for audit. Score the consensus
   file with only the reviewed metrics and clip IDs. A clip with an unresolved draft
   remains outside the corresponding score until it is verified or its uncertain
   exposure is explicitly removed and reviewed.

## 4. Plan label volume

Start with at least **10 independently recorded clips with usable data for each metric**
for the clip bootstrap. Aim for 20–30 independent recordings across views, lighting and
activity levels as collection permits. Different clips cut from one sequence, multiple
camera views of the same activity and multiple replays of one clip share an underlying
recording unit. Count that unit once when declaring clips independent.

For the first comparison, aim for at least 30 verified entries and 30 verified exits,
100 presence samples spread over the independent clips, 30 visibility spans with multiple
reviewed frames, and 30 distinct verified visitors including repeat visits and lookalike
cases. Include verified zero-crossing windows and empty-zone samples. These are collection
targets. Interval width depends on the independent clip count and the variation between
clips. Report the denominators, exclusions and intervals with the point estimates.
