"""Per-clip scoring for reviewed crossing, presence, tracking and visitor truth."""

from bisect import bisect_right
from collections import defaultdict
from collections.abc import Sequence
from math import sqrt
from random import Random
from statistics import mean
from typing import Any

from app.analytics.polygon import location
from app.evaluation.count_labels import (
    ClipLabels,
    Crossing,
    CrossingWindow,
    Direction,
    Frame,
    IgnoredInterval,
    Presence,
    Scope,
    Verification,
    Visibility,
    Visitor,
    VisitorInventory,
)
from app.evaluation.count_predictions import (
    AnchorZone,
    PredEvent,
    PredFrame,
    PredPresence,
    ReplayInputs,
    VisitorReport,
)
from scripts.evaluate_tracking import _match_frame

type Span = tuple[float, float]
type Report = dict[str, Any]
MIN_BOOTSTRAP_CLIPS = 10
BOOTSTRAP_REPLICATES = 2000
BOOTSTRAP_SEED = 2026
TIME_EPSILON = 1e-9


def rows[T: Verification](labels: ClipLabels, record_type: type[T]) -> list[T]:
    return [record for record in labels.records if isinstance(record, record_type)]


def count_error(truth: int, prediction: int) -> Report:
    error = abs(prediction - truth)
    return {
        "truth": truth,
        "predicted": prediction,
        "absolute_error": error,
        "percent_error": 100 * error / truth if truth else (100.0 if prediction else 0.0),
    }


def _ignored(labels: ClipLabels, scope: Scope) -> list[Span]:
    return [
        (row.start_seconds, row.end_seconds)
        for row in rows(labels, IgnoredInterval)
        if row.scope == scope
    ]


def _subtract(windows: list[Span], excluded: list[Span]) -> list[Span]:
    merged: list[Span] = []
    for start, end in sorted(windows):
        if merged and start <= merged[-1][1]:
            merged[-1] = (merged[-1][0], max(merged[-1][1], end))
        else:
            merged.append((start, end))
    for left, right in sorted(excluded):
        remaining = []
        for start, end in merged:
            if end <= left or start >= right:
                remaining.append((start, end))
            else:
                if start < left:
                    remaining.append((start, left))
                if end > right:
                    remaining.append((right, end))
        merged = remaining
    return merged


def _in_window(t: float, windows: Sequence[Span]) -> bool:
    return any(start <= t < end for start, end in windows)


def match_events(
    truth: list[Crossing], predictions: list[PredEvent], tolerance: float
) -> tuple[int, list[Crossing], list[PredEvent]]:
    """Maximum-cardinality matching for one clip, direction and reviewed time span."""
    truth = sorted(truth, key=lambda item: item.t_seconds)
    predictions = sorted(predictions, key=lambda item: item.t_seconds)
    i = j = hits = 0
    missing: list[Crossing] = []
    excess: list[PredEvent] = []
    while i < len(truth) and j < len(predictions):
        delta = predictions[j].t_seconds - truth[i].t_seconds
        if delta < -tolerance - TIME_EPSILON:
            excess.append(predictions[j])
            j += 1
        elif delta > tolerance + TIME_EPSILON:
            missing.append(truth[i])
            i += 1
        else:
            hits += 1
            i += 1
            j += 1
    return hits, missing + truth[i:], excess + predictions[j:]


def score_crossings(
    labels: ClipLabels,
    truth: list[Crossing],
    windows: list[CrossingWindow],
    predictions: list[PredEvent],
    tolerance: float,
) -> Report:
    reviewed = [(row.start_seconds, row.end_seconds) for row in windows]
    if any(not _in_window(label.t_seconds, reviewed) for label in truth):
        raise ValueError("A crossing label falls outside the verified crossing windows.")
    event_keys = {(row.t_seconds, row.direction, row.person_ref, row.line) for row in truth}
    if len(event_keys) != len(truth):
        raise ValueError("Duplicate crossing label. Review the clip before scoring.")
    active = _subtract(reviewed, _ignored(labels, "crossings"))
    if not active:
        raise ValueError("Crossing review windows contain no scorable time.")
    result: Report = {
        "reviewed_seconds": sum(end - start for start, end in active),
        "ignored_truth_crossings": sum(not _in_window(e.t_seconds, active) for e in truth),
        "prediction_crossings_outside_scoring": sum(
            not _in_window(e.t_seconds, active) for e in predictions
        ),
    }
    directions: tuple[Direction, Direction] = ("entry", "exit")
    for direction in directions:
        tp = 0
        fn: list[Crossing] = []
        fp: list[PredEvent] = []
        for span in active:
            hit, missing, excess = match_events(
                [e for e in truth if e.direction == direction and _in_window(e.t_seconds, [span])],
                [
                    e
                    for e in predictions
                    if e.direction == direction and _in_window(e.t_seconds, [span])
                ],
                tolerance,
            )
            tp += hit
            fn.extend(missing)
            fp.extend(excess)
        result[direction] = {
            **count_error(tp + len(fn), tp + len(fp)),
            "tp": tp,
            "fp": len(fp),
            "fn": len(fn),
            "unmatched_truth": [e.model_dump(exclude_none=True) for e in fn],
            "unmatched_predictions": [
                {"clip": labels.clip, **e.model_dump(exclude_none=True)} for e in fp
            ],
        }
    return result


def score_presence(
    labels: ClipLabels, truth: list[Presence], predictions: list[PredPresence], max_age: float
) -> Report:
    ignored = _ignored(labels, "presence")
    by_zone: dict[str, list[PredPresence]] = defaultdict(list)
    for snapshot in predictions:
        by_zone[snapshot.zone_id].append(snapshot)
    zone_times: dict[str, list[float]] = {}
    for zone, series in by_zone.items():
        series.sort(key=lambda row: row.t_seconds)
        times = [row.t_seconds for row in series]
        if len(set(times)) != len(times):
            raise ValueError(f"Duplicate presence snapshot for zone {zone}.")
        if times[-1] >= labels.source_frame_count / labels.source_fps:
            raise ValueError("Presence snapshots extend beyond the source clip.")
        zone_times[zone] = times
    if len({(row.zone_id, row.t_seconds) for row in truth}) != len(truth):
        raise ValueError("Duplicate presence label for a zone and sample time.")
    errors: list[int] = []
    percent_errors: list[float] = []
    excluded = 0
    unaligned = []
    for sample in truth:
        zone, t = sample.zone_id, sample.t_seconds
        if _in_window(t, ignored):
            excluded += 1
            continue
        index = bisect_right(zone_times.get(zone, []), t + TIME_EPSILON) - 1
        pred = by_zone[zone][index] if index >= 0 else None
        if (
            pred is None
            or pred.count is None
            or t - pred.t_seconds > max_age + TIME_EPSILON
            or any(pred.t_seconds < right and left <= t for left, right in ignored)
        ):
            unaligned.append({"zone_id": zone, "t_seconds": t})
            continue
        errors.append(abs(sample.count - pred.count))
        percent_errors.append(count_error(sample.count, pred.count)["percent_error"])
    return {
        "mae": mean(errors) if errors else None,
        "mean_percent_error": mean(percent_errors) if percent_errors else None,
        "labelled_samples": len(truth),
        "ignored_samples": excluded,
        "aligned_samples": len(errors),
        "unaligned_samples": unaligned,
    }


def score_frames(
    labels: ClipLabels, truth: list[Frame], predictions: list[PredFrame], iou: float
) -> Report:
    ignored = _ignored(labels, "tracking")
    intervals: dict[str, list[Span]] = defaultdict(list)
    for row in rows(labels, Visibility):
        intervals[row.person_ref].append((row.start_seconds, row.end_seconds))
    visible: dict[str, list[Span]] = {}
    for person, spans in intervals.items():
        spans.sort()
        if any(a[1] > b[0] for a, b in zip(spans, spans[1:], strict=False)):
            raise ValueError(f"{person}: overlapping visibility intervals.")
        # Keep distinct intervals distinct, including directly adjacent spans.
        visible[person] = [part for span in spans for part in _subtract([span], ignored)]
    by_index = {frame.frame_index: frame for frame in predictions}
    expected = {frame.frame_index: frame for frame in truth}
    if len(expected) != len(truth):
        raise ValueError("Duplicate frame-truth index.")
    previous: dict[tuple[str, int], int] = {}
    gaps: set[tuple[str, int]] = set()
    switches = fragments = matched = visible_people = compared = excluded = 0
    for index, frame in sorted(expected.items()):
        t = index / labels.source_fps
        if _in_window(t, ignored):
            excluded += 1
            continue
        active = {
            person: span_id
            for person, spans in visible.items()
            for span_id, (start, end) in enumerate(spans)
            if start <= t < end
        }
        if active.keys() != {person.id for person in frame.people}:
            raise ValueError(f"Frame {index} people and verified visibility intervals disagree.")
        if index not in by_index:
            continue
        observed = by_index[index]
        people = [{"id": p.id, "bbox": list(p.bbox)} for p in frame.people]
        tracks = [{"track_id": t.track_id, "bbox": list(t.bbox)} for t in observed.tracks]
        assigned = {
            person["id"]: int(track["track_id"])
            for person, track in _match_frame(people, tracks, iou)
        }
        compared += 1
        matched += len(assigned)
        visible_people += len(people)
        for person_id, span_id in active.items():
            key = (person_id, span_id)
            track_id = assigned.get(person_id)
            if track_id is None:
                if key in previous:
                    gaps.add(key)
                continue
            if key in previous:
                switches += previous[key] != track_id
            if key in gaps:
                fragments += 1
                gaps.remove(key)
            previous[key] = track_id
    return {
        "labelled_frames": len(truth),
        "ignored_frames": excluded,
        "replay_aligned_frames": compared,
        "unaligned_frames": len(truth) - excluded - compared,
        "visible_person_frames": visible_people,
        "matched_person_frames": matched,
        "id_switches": switches if compared else None,
        "fragmentations": fragments if compared else None,
    }


def score_visitors(labels: ClipLabels, truth: list[Visitor], prediction: VisitorReport) -> Report:
    source_people = {
        record.source_track_id: record.person_ref
        for record in truth
        if record.source_track_id is not None
    }
    if len({row.visit_ref for row in truth}) != len(truth) or len(source_people) != sum(
        row.source_track_id is not None for row in truth
    ):
        raise ValueError("Visitor labels repeat a visit reference or cache source track.")
    if source_people and (
        labels.source_cache_sha256 is None
        or labels.source_cache_sha256 != prediction.input_fingerprints.post_association_proxy_sha256
    ):
        raise ValueError("Visitor source IDs must use the same legacy cache digest as the replay.")
    person_visitors: dict[str, set[str]] = defaultdict(set)
    visitor_people: dict[str, set[str]] = defaultdict(set)
    unlinked_tracks = 0
    unidentified: set[str] = set()
    for track, visitor in prediction.track_visitors.items():
        sources = {
            source_people[s] for s in prediction.track_sources.get(track, []) if s in source_people
        }
        if not sources:
            unlinked_tracks += 1
            continue
        if visitor is None:
            unidentified.update(sources)
            continue
        visitor_people[visitor].update(sources)
        for person in sources:
            person_visitors[person].add(visitor)
    people = {record.person_ref for record in truth}
    merged = sum(len(group) > 1 for group in visitor_people.values())
    split = sum(len(group) > 1 for group in person_visitors.values())
    return {
        **count_error(len(people), prediction.predicted_unique),
        "over_merge": rate(merged, len(visitor_people)),
        "over_split": rate(split, len(person_visitors)),
        "unlinked_predicted_tracks": unlinked_tracks,
        "people_without_confirmed_prediction": len(people - person_visitors.keys()),
        "people_in_unidentified_tracks_only": len(unidentified - person_visitors.keys()),
    }


def rate(numerator: int, denominator: int) -> Report:
    return {
        "numerator": numerator,
        "denominator": denominator,
        "rate": numerator / denominator if denominator else None,
    }


def _anchor_comparison(
    labels: ClipLabels,
    truth: list[Presence],
    frames: list[PredFrame],
    zone: AnchorZone,
    max_age: float,
) -> Report:
    if not (samples := [row for row in truth if row.zone_id == zone.zone_id]):
        raise ValueError("The offline anchor zone needs verified presence samples.")
    output = {}
    for anchor in ("centroid", "floor_contact"):
        predictions = []
        for frame in frames:
            count = sum(
                location(
                    ((x1 + x2) / 2, (y1 + y2) / 2 if anchor == "centroid" else y2), zone.polygon
                )
                >= 0
                for x1, y1, x2, y2 in (track.bbox for track in frame.tracks)
            )
            predictions.append(
                PredPresence(t_seconds=frame.timestamp, zone_id=zone.zone_id, count=count)
            )
        output[anchor] = score_presence(labels, samples, predictions, max_age)
    return output


def score_clip(
    labels: ClipLabels,
    replay: ReplayInputs,
    event_tolerance: float,
    presence_max_age: float,
    iou: float,
    anchor_zone: AnchorZone | None,
) -> Report:
    result: Report = {}
    crossings, windows = rows(labels, Crossing), rows(labels, CrossingWindow)
    if crossings or windows:
        if not windows:
            raise ValueError(
                "Crossings need a verified crossing window, including zero-event windows."
            )
        result["crossings"] = score_crossings(
            labels, crossings, windows, replay.crossings(), event_tolerance
        )
    if presence := rows(labels, Presence):
        result["presence"] = score_presence(labels, presence, replay.presence(), presence_max_age)
    if frames := rows(labels, Frame):
        result["tracking"] = score_frames(labels, frames, replay.frames(), iou)
    visitors, inventory = rows(labels, Visitor), rows(labels, VisitorInventory)
    if visitors or inventory:
        if len(inventory) != 1:
            raise ValueError(
                "Unique visitors need one verified inventory, including zero-visitor clips."
            )
        result["visitors"] = score_visitors(labels, visitors, replay.visitors())
    if anchor_zone is not None:
        result["offline_anchor_comparison"] = _anchor_comparison(
            labels, presence, replay.frames(), anchor_zone, presence_max_age
        )
    return result


def bootstrap_mean(values: list[float], independent: bool) -> Report:
    interval = None
    if independent and len(values) >= MIN_BOOTSTRAP_CLIPS:
        rng = Random(BOOTSTRAP_SEED)
        draws = sorted(
            mean(rng.choices(values, k=len(values))) for _ in range(BOOTSTRAP_REPLICATES)
        )
        interval = [draws[49], draws[1949]]
    return {
        "clips": len(values),
        "mean": mean(values) if values else None,
        "bootstrap_95": interval,
    }


def wilson(successes: int, trials: int) -> list[float] | None:
    if not trials:
        return None
    proportion = successes / trials
    z = 1.959963984540054
    denom = 1 + z * z / trials
    midpoint = (proportion + z * z / (2 * trials)) / denom
    half_width = z * sqrt(proportion * (1 - proportion) / trials + z * z / (4 * trials**2)) / denom
    return [max(0.0, midpoint - half_width), min(1.0, midpoint + half_width)]
