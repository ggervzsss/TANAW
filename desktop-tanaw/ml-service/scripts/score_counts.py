"""Score numeric replay outputs against human-verified TANAW annotations."""

import argparse
import json
import sys
from collections import Counter
from math import isfinite
from pathlib import Path

from app.evaluation.count_labels import ClipLabels
from app.evaluation.count_metrics import (
    BOOTSTRAP_REPLICATES,
    BOOTSTRAP_SEED,
    MIN_BOOTSTRAP_CLIPS,
    Report,
    bootstrap_mean,
    count_error,
    rate,
    score_clip,
    wilson,
)
from app.evaluation.count_predictions import Manifest, ReplayInputs


class UnverifiedLabels(ValueError):
    def __init__(self, excluded: Counter[str], total: int) -> None:
        super().__init__("Refused to score. Every label record must have verified: true.")
        self.coverage = {
            "records": total,
            "verified": total - excluded.total(),
            "excluded_unverified": excluded.total(),
            "excluded_by_kind": dict(excluded),
        }


def load_verified(paths: list[Path]) -> list[ClipLabels]:
    raw = []
    excluded: Counter[str] = Counter()
    total = 0
    for path in paths:
        encoded = path.read_text(encoding="utf-8")
        payload = json.loads(encoded)
        if not isinstance(payload, dict) or not isinstance(payload.get("records"), list):
            raise ValueError(f"{path}: expected a label object containing a records array.")
        raw.append((path, encoded, payload))
        for row in payload["records"]:
            total += 1
            if not isinstance(row, dict) or row.get("verified") is not True:
                kind = row.get("kind") if isinstance(row, dict) else None
                excluded[kind if isinstance(kind, str) else "unknown"] += 1
    if excluded:
        raise UnverifiedLabels(excluded, total)
    labels = []
    for path, encoded, payload in raw:
        if type(payload.get("schema_version")) is not int or payload["schema_version"] != 1:
            raise ValueError(f"{path}: expected label schema_version 1.")
        labels.append(ClipLabels.model_validate_json(encoded))
    if len({item.clip for item in labels}) != len(labels):
        raise ValueError("Supply one label file per clip.")
    if len({item.video_sha256 for item in labels}) != len(labels):
        raise ValueError("A video digest occurs in more than one clip.")
    return labels


def _aggregate(per_clip: dict[str, Report], independent: bool) -> Report:
    result: Report = {}
    for direction in ("entry", "exit"):
        data = [clip["crossings"][direction] for clip in per_clip.values() if "crossings" in clip]
        if not data:
            continue
        any_error = sum(bool(row["fp"] or row["fn"]) for row in data)
        result[direction] = {
            **count_error(sum(row["truth"] for row in data), sum(row["predicted"] for row in data)),
            **{key: sum(row[key] for row in data) for key in ("tp", "fp", "fn")},
            "clip_absolute_error": bootstrap_mean([r["absolute_error"] for r in data], independent),
            "clip_percent_error": bootstrap_mean([r["percent_error"] for r in data], independent),
            "clips_with_event_errors": {
                **rate(any_error, len(data)),
                "wilson_95": wilson(any_error, len(data)) if independent else None,
            },
        }
    presence = [clip["presence"] for clip in per_clip.values() if "presence" in clip]
    if presence:
        aligned = [row for row in presence if row["aligned_samples"]]
        total = sum(row["aligned_samples"] for row in aligned)
        result["presence"] = {
            "mae": sum(row["mae"] * row["aligned_samples"] for row in aligned) / total
            if total
            else None,
            "aligned_samples": total,
            "labelled_samples": sum(row["labelled_samples"] for row in presence),
            "ignored_samples": sum(row["ignored_samples"] for row in presence),
            "unaligned_samples": sum(len(row["unaligned_samples"]) for row in presence),
            "clip_mae": bootstrap_mean([row["mae"] for row in aligned], independent),
        }
    tracking = [clip["tracking"] for clip in per_clip.values() if "tracking" in clip]
    if tracking:
        tracking_totals: Report = {
            key: sum(row[key] for row in tracking)
            for key in (
                "labelled_frames",
                "ignored_frames",
                "replay_aligned_frames",
                "unaligned_frames",
                "visible_person_frames",
                "matched_person_frames",
            )
        }
        for key in ("id_switches", "fragmentations"):
            values = [row[key] for row in tracking if row[key] is not None]
            tracking_totals[key] = sum(values) if values else None
            tracking_totals[f"clip_{key}"] = bootstrap_mean(values, independent)
        result["tracking"] = tracking_totals
    visitors = [clip["visitors"] for clip in per_clip.values() if "visitors" in clip]
    if visitors:
        result["visitors"] = {
            **count_error(
                sum(row["truth"] for row in visitors), sum(row["predicted"] for row in visitors)
            ),
            "clip_absolute_error": bootstrap_mean(
                [row["absolute_error"] for row in visitors], independent
            ),
            "clip_percent_error": bootstrap_mean(
                [row["percent_error"] for row in visitors], independent
            ),
        }
        for key in ("over_merge", "over_split"):
            result["visitors"][key] = {
                **rate(
                    sum(row[key]["numerator"] for row in visitors),
                    sum(row[key]["denominator"] for row in visitors),
                ),
                "clip_rate": bootstrap_mean(
                    [row[key]["rate"] for row in visitors if row[key]["rate"] is not None],
                    independent,
                ),
            }
    return result


def score(
    label_paths: list[Path],
    manifest_path: Path,
    *,
    event_tolerance: float = 1.0,
    presence_max_age: float = 1.0,
    iou: float = 0.5,
    compare_presence_anchors: bool = False,
) -> Report:
    labels = load_verified(label_paths)
    if (
        not all(isfinite(number) for number in (event_tolerance, presence_max_age, iou))
        or min(event_tolerance, presence_max_age) < 0
        or not 0 < iou <= 1
    ):
        raise ValueError("Tolerances must be finite and non-negative and IoU must be in (0, 1].")
    manifest = Manifest.model_validate_json(manifest_path.read_bytes())
    per_clip: dict[str, Report] = {}
    counts: Counter[str] = Counter()
    for label_file in sorted(labels, key=lambda item: item.clip):
        clip = label_file.clip
        if clip not in manifest.clips:
            raise ValueError(f"{clip}: missing clip in predictions manifest.")
        sources = manifest.clips[clip]
        review_counts = Counter(row.kind for row in label_file.records)
        counts.update(review_counts)
        try:
            results = score_clip(
                label_file,
                ReplayInputs(manifest_path.parent, sources, label_file),
                event_tolerance,
                presence_max_age,
                iou,
                sources.anchor_zone if compare_presence_anchors else None,
            )
        except (ValueError, OSError) as error:
            raise ValueError(f"{clip}: {error}") from error
        per_clip[clip] = {"verified_records_by_kind": dict(review_counts), **results}
    aggregate = _aggregate(per_clip, manifest.independent_clips)
    if not aggregate:
        raise ValueError("No verified scoring windows, samples, frames or visitor inventories.")
    if compare_presence_anchors and not any(
        "offline_anchor_comparison" in row for row in per_clip.values()
    ):
        raise ValueError("Offline anchor comparison needs at least one configured anchor_zone.")
    return {
        "settings": {
            "event_tolerance_seconds": event_tolerance,
            "presence_max_age_seconds": presence_max_age,
            "iou_threshold": iou,
            "independent_clips_declared": manifest.independent_clips,
            "minimum_independent_clips_for_bootstrap": MIN_BOOTSTRAP_CLIPS,
            "bootstrap_draws": BOOTSTRAP_REPLICATES,
            "bootstrap_seed": BOOTSTRAP_SEED,
        },
        "clip_count": len(per_clip),
        "scored_clip_count": sum(
            any(key != "verified_records_by_kind" for key in row) for row in per_clip.values()
        ),
        "verified_coverage": {
            "records": counts.total(),
            "verified": counts.total(),
            "excluded_unverified": 0,
            "verified_by_kind": dict(counts),
        },
        "aggregate": aggregate,
        "clips": per_clip,
    }


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--labels", nargs="+", required=True, type=Path)
    parser.add_argument("--predictions", required=True, type=Path, help="Replay sources manifest.")
    parser.add_argument("--event-tolerance", type=float, default=1.0)
    parser.add_argument("--presence-max-age", type=float, default=1.0)
    parser.add_argument("--iou", type=float, default=0.5)
    parser.add_argument("--compare-presence-anchors", action="store_true")
    parser.add_argument("--output", type=Path, help="Optional local score report path.")
    args = parser.parse_args()
    try:
        report = score(
            args.labels,
            args.predictions,
            event_tolerance=args.event_tolerance,
            presence_max_age=args.presence_max_age,
            iou=args.iou,
            compare_presence_anchors=args.compare_presence_anchors,
        )
        encoded = json.dumps(report, indent=2, allow_nan=False) + "\n"
        if args.output is not None:
            args.output.parent.mkdir(parents=True, exist_ok=True)
            args.output.write_text(encoded, encoding="utf-8")
    except UnverifiedLabels as error:
        print(
            json.dumps({"error": str(error), "verified_coverage": error.coverage}), file=sys.stderr
        )
        return 2
    except (ValueError, OSError) as error:
        print(f"score_counts: {error}", file=sys.stderr)
        return 2
    print(encoded, end="")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
