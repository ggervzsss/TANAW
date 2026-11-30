import json
import sys
from pathlib import Path
from typing import Any

import pytest

from app.evaluation.count_metrics import bootstrap_mean, count_error, wilson
from scripts import score_counts

VIDEO = "a" * 64
CACHE = "b" * 64


def document(records: list[dict[str, Any]], clip: str = "test", video: str = VIDEO) -> dict:
    return {
        "schema_version": 1,
        "clip": clip,
        "source_fps": 10.0,
        "source_frame_count": 100,
        "video_sha256": video,
        "source_cache_sha256": CACHE,
        "records": [
            {"clip": clip, "verified": True, "verified_by": "R1", **record} for record in records
        ],
    }


def write_json(tmp_path: Path, name: str, value: Any) -> Path:
    path = tmp_path / name
    path.write_text(json.dumps(value), encoding="utf-8")
    return path


def source(name: str, format: str, **kwargs: Any) -> dict:
    return {"path": name, "format": format, **kwargs}


def manifest(tmp_path: Path, **bindings: Any) -> Path:
    return write_json(
        tmp_path, "manifest.json", {"clips": {"test": {"video_sha256": VIDEO, **bindings}}}
    )


def crossing(t: float, person: str, direction: str = "entry") -> dict:
    return {"kind": "crossing", "t_seconds": t, "person_ref": person, "direction": direction}


def review_window(end: float = 10) -> dict:
    return {"kind": "crossing_window", "start_seconds": 0, "end_seconds": end}


def ignore(scope: str, start: float, end: float) -> dict:
    return {"kind": "ignored_interval", "scope": scope, "start_seconds": start, "end_seconds": end}


def test_cli_refuses_every_non_true_verification_before_reading_predictions(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]
) -> None:
    records = document([crossing(0, "p1"), review_window(), crossing(1, "p2"), crossing(2, "p3")])
    records["records"][0]["verified"] = False
    records["records"][2].pop("verified")
    records["records"][3]["verified"] = 1
    path = write_json(tmp_path, "labels.json", records)
    output = tmp_path / "score.json"
    monkeypatch.setattr(
        sys,
        "argv",
        [
            "score_counts",
            "--labels",
            str(path),
            "--predictions",
            "missing.json",
            "--output",
            str(output),
        ],
    )
    assert score_counts.main() == 2
    captured = capsys.readouterr()
    assert not captured.out and not output.exists()
    refusal = json.loads(captured.err)
    assert "Every label record" in refusal["error"]
    assert refusal["verified_coverage"] == {
        "records": 4,
        "verified": 1,
        "excluded_unverified": 3,
        "excluded_by_kind": {"crossing": 3},
    }


def test_event_matching_is_one_to_one_maximum_cardinality_and_respects_review_spans(
    tmp_path: Path,
) -> None:
    labels = document(
        [
            review_window(5),
            ignore("crossings", 3, 3.2),
            crossing(1, "p1"),
            crossing(1.6, "p2"),
            crossing(2.9, "p3"),
            crossing(2.9, "p4", "exit"),
            crossing(3.1, "p5"),
        ]
    )
    path = write_json(tmp_path, "labels.json", labels)
    events = [
        {"t_seconds": t, "direction": direction, "track_id": i}
        for i, (t, direction) in enumerate(
            [
                (0.4, "entry"),
                (1.1, "entry"),
                (3.1, "entry"),
                (3.2, "entry"),
                (3.2, "entry"),
                (3.2, "exit"),
                (5.0, "exit"),
            ]
        )
    ]
    write_json(
        tmp_path,
        "cadence.json",
        {
            "input_fingerprints": {"video_sha256": VIDEO},
            "results": [
                {
                    "sampled_frame_indexes": [0, 10, 20],
                    "sampled_t_seconds": [0, 1, 2],
                    "doorway": {"entries": 5, "exits": 2, "crossings": events},
                    "open_space": {"presence_samples": [0, 0, 0], "zone_id": "main"},
                },
            ],
        },
    )
    result = score_counts.score(
        [path],
        manifest(tmp_path, crossings=source("cadence.json", "cadence", run=0)),
        event_tolerance=0.6,
    )
    assert result["clip_count"] == 1
    assert result["verified_coverage"]["verified"] == 7
    metrics = result["clips"]["test"]["crossings"]
    assert metrics["ignored_truth_crossings"] == 1
    assert metrics["prediction_crossings_outside_scoring"] == 2
    assert (metrics["entry"]["tp"], metrics["entry"]["fp"], metrics["entry"]["fn"]) == (2, 2, 1)
    assert [event["person_ref"] for event in metrics["entry"]["unmatched_truth"]] == ["p3"]
    assert [event["t_seconds"] for event in metrics["entry"]["unmatched_predictions"]] == [3.2, 3.2]
    assert metrics["exit"]["tp"] == 0 and metrics["exit"]["absolute_error"] == 0


def test_clip_boundaries_and_direction_block_event_matches(tmp_path: Path) -> None:
    paths = []
    clips = {}
    for i, (clip, truth, event) in enumerate(
        (
            ("first", [crossing(1, "p1")], {"direction": "exit"}),
            ("second", [], {"direction": "entry"}),
        )
    ):
        digest = str(i) * 64
        paths.append(
            write_json(tmp_path, f"{clip}.json", document([review_window(), *truth], clip, digest))
        )
        filename = f"{clip}.jsonl"
        write_json(
            tmp_path, filename, {"frame_index": 10, "timestamp": 1, "events": [event], "tracks": []}
        )
        clips[clip] = {"video_sha256": digest, "crossings": source(filename, "tracking")}
    sources = write_json(tmp_path, "manifest.json", {"clips": clips})
    aggregate = score_counts.score(paths, sources)["aggregate"]
    assert (aggregate["entry"]["tp"], aggregate["entry"]["fp"], aggregate["entry"]["fn"]) == (
        0,
        1,
        1,
    )
    assert aggregate["exit"]["percent_error"] == 100
    assert count_error(0, 0)["percent_error"] == 0


def test_presence_uses_preceding_fresh_same_zone_snapshot_and_never_bridges_ignored_time(
    tmp_path: Path,
) -> None:
    samples = [
        {"kind": "presence", "zone_id": zone, "t_seconds": t, "count": n}
        for zone, t, n in [
            ("main", 0.5, 2),
            ("main", 1, 0),
            ("main", 1.4, 3),
            ("main", 2.5, 1),
            ("main", 3.5, 2),
            ("main", 4, 0),
            ("main", 5, 1),
            ("main", 7, 1),
            ("other", 1, 0),
        ]
    ]
    path = write_json(tmp_path, "labels.json", document([*samples, ignore("presence", 2, 3)]))
    write_json(
        tmp_path,
        "area.json",
        {
            "video_sha256": VIDEO,
            "visits": [],
            "presence_samples": [
                {"zone_id": "main", "t_seconds": t, "count": n}
                for t, n in [(1, 4), (2.7, 6), (4, 0), (4.6, None)]
            ],
        },
    )
    result = score_counts.score(
        [path], manifest(tmp_path, presence=source("area.json", "open_space")), presence_max_age=2
    )
    checked = result["clips"]["test"]["presence"]
    assert checked["aligned_samples"] == 3 and checked["ignored_samples"] == 1
    assert checked["mae"] == pytest.approx(5 / 3)
    assert checked["mean_percent_error"] == pytest.approx((100 + 100 / 3) / 3)
    assert {r["t_seconds"] for r in checked["unaligned_samples"]} == {0.5, 1, 3.5, 5, 7}
    assert result["aggregate"]["presence"]["unaligned_samples"] == 5


def test_sparse_tracking_distinguishes_fragmentation_switches_and_real_disappearance(
    tmp_path: Path,
) -> None:
    box = [0.25, 0.25, 0.5, 0.75]
    truth = [
        {"kind": "frame", "frame_index": i, "people": [{"id": "p1", "bbox": box}]}
        for i in [0, 5, 12, 20, 25, 35]
    ]
    windows = [
        {"kind": "visibility", "person_ref": "p1", "start_seconds": a, "end_seconds": b}
        for a, b in [(0, 2.7), (3, 4)]
    ]
    path = write_json(
        tmp_path, "labels.json", document([*truth, *windows, ignore("tracking", 2.5, 3)])
    )
    # Cropped replay geometry maps the right half of a 100x100 replay to source x=0.25..0.5.
    traces = [
        {
            "frame_index": i,
            "timestamp": i / 10,
            "frame_width": 100,
            "frame_height": 100,
            "source_window": [0, 0, 0.5, 1],
            "events": [],
            "tracks": [] if track is None else [{"track_id": track, "bbox": [50, 25, 100, 75]}],
        }
        for i, track in [(0, 1), (5, None), (20, 2), (25, None), (35, 3)]
    ]
    (tmp_path / "tracks.jsonl").write_text("\n".join(map(json.dumps, traces)), encoding="utf-8")
    result = score_counts.score(
        [path], manifest(tmp_path, frames=source("tracks.jsonl", "tracking"))
    )
    tracking = result["clips"]["test"]["tracking"]
    assert tracking["replay_aligned_frames"] == 4
    assert tracking["unaligned_frames"] == 1 and tracking["ignored_frames"] == 1
    assert tracking["id_switches"] == 1 and tracking["fragmentations"] == 1


def test_visitor_scoring_counts_misses_and_detects_merges_inside_one_physical_track(
    tmp_path: Path,
) -> None:
    rows = [
        {"kind": "visitor", "visit_ref": f"v{i}", "person_ref": person, "source_track_id": track}
        for i, (person, track) in enumerate([("p1", 1), ("p2", 2), ("p1", 3), ("p3", None)])
    ]
    path = write_json(tmp_path, "labels.json", document([*rows, {"kind": "visitor_inventory"}]))
    replay: dict[str, Any] = {
        "input_fingerprints": {"video_sha256": VIDEO, "post_association_proxy_sha256": CACHE},
        "predicted_unique": 4,
        "track_visitors": {"11": "1", "12": "2", "13": "3", "14": None},
        "track_sources": {"11": [1, 2], "12": [3], "13": [9], "14": [2]},
    }
    sources = manifest(tmp_path, visitors=source("visitors.json", "unique_visitors"))
    write_json(tmp_path, "visitors.json", replay)
    visitors = score_counts.score([path], sources)["clips"]["test"]["visitors"]
    assert visitors["absolute_error"] == 1
    assert visitors["over_merge"] == {"numerator": 1, "denominator": 2, "rate": 0.5}
    assert visitors["over_split"] == {"numerator": 1, "denominator": 2, "rate": 0.5}
    assert visitors["people_without_confirmed_prediction"] == 1
    assert visitors["unlinked_predicted_tracks"] == 1
    replay["input_fingerprints"]["post_association_proxy_sha256"] = "e" * 64
    write_json(tmp_path, "visitors.json", replay)
    with pytest.raises(ValueError, match="same legacy cache digest"):
        score_counts.score([path], sources)


def test_small_or_non_independent_samples_have_no_bootstrap_and_wilson_is_binomial() -> None:
    assert bootstrap_mean([1] * 9, True)["bootstrap_95"] is None
    assert bootstrap_mean([1] * 10, False)["bootstrap_95"] is None
    assert bootstrap_mean([2] * 10, True)["bootstrap_95"] == [2, 2]
    assert bootstrap_mean([], True)["mean"] is None
    assert wilson(0, 0) is None
    assert wilson(0, 10) == pytest.approx([0.0, 0.277533])
    assert wilson(10, 10) == pytest.approx([0.722467, 1.0])


def test_optional_anchor_comparison_uses_identical_predictions_and_verified_labels(
    tmp_path: Path,
) -> None:
    labels = document([{"kind": "presence", "zone_id": "main", "t_seconds": 1, "count": 1}])
    path = write_json(tmp_path, "labels.json", labels)
    write_json(
        tmp_path,
        "tracks.jsonl",
        {
            "frame_index": 10,
            "timestamp": 1,
            "frame_width": 100,
            "frame_height": 100,
            "events": [],
            "tracks": [{"track_id": 5, "bbox": [40, 10, 60, 80]}],
        },
    )
    write_json(
        tmp_path,
        "area.json",
        {
            "video_sha256": VIDEO,
            "presence_samples": [{"zone_id": "main", "t_seconds": 1, "count": 0}],
        },
    )
    sources = manifest(
        tmp_path,
        frames=source("tracks.jsonl", "tracking"),
        presence=source("area.json", "open_space"),
        anchor_zone={"zone_id": "main", "polygon": [[0, 0.7], [1, 0.7], [1, 1], [0, 1]]},
    )
    result = score_counts.score([path], sources, compare_presence_anchors=True)
    metrics = result["clips"]["test"]["offline_anchor_comparison"]
    assert metrics["centroid"]["mae"] == 1
    assert metrics["floor_contact"]["mae"] == 0


def test_cadence_presence_uses_selected_run_and_preserves_unavailable_snapshots(
    tmp_path: Path,
) -> None:
    labels = [
        {"kind": "presence", "t_seconds": t, "zone_id": "main", "count": 0} for t in (0, 1, 2)
    ]
    path = write_json(tmp_path, "labels.json", document(labels))
    runs = [
        {
            "sampled_frame_indexes": [0, 10, 20],
            "sampled_t_seconds": [0, 1, 2],
            "doorway": {"entries": 0, "exits": 0},
            "open_space": {"zone_id": "main", "presence_samples": counts},
        }
        for counts in ([5, 5, 5], [0, None, 1])
    ]
    write_json(
        tmp_path, "cadence.json", {"input_fingerprints": {"video_sha256": VIDEO}, "results": runs}
    )
    source_manifest = manifest(tmp_path, presence=source("cadence.json", "cadence", run=1))
    result = score_counts.score([path], source_manifest)
    assert result["aggregate"]["presence"]["mae"] == 0.5
    assert result["clips"]["test"]["presence"]["unaligned_samples"] == [
        {"t_seconds": 1, "zone_id": "main"}
    ]
