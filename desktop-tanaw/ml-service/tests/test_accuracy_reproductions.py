"""Phase 2 regressions driven by numeric inputs and a synthetic clock."""

import json
from collections.abc import Iterator
from datetime import UTC, datetime
from pathlib import Path
from types import SimpleNamespace
from typing import Any, cast
from unittest.mock import patch

import numpy as np
import pytest
import torch
from fastapi.testclient import TestClient
from support.cameras import (
    doorway_crossing,
    open_space_configuration,
    processing_session,
    track_result,
)
from ultralytics.engine.results import Boxes

from app.analytics.establishment_movements import daily_movements
from app.analytics.open_space import AreaVisitTracker
from app.analytics.visitor_sex import daily_sex_counts
from app.attributes.sex_estimator import SexEvidence
from app.camera.camera_manager import CameraProcessingManager
from app.camera.pipeline_manager import CameraPipelineRegistry
from app.config.camera_config import DetectionResponse
from app.config.service_settings import ServiceSettings
from app.counting.geometry import Centroid
from app.counting.tripwire_counter import TripwireCounter
from app.detection.yolo_detector import TrackResult, YoloPersonTracker
from app.evaluation.detection_association import DetectionAssociation
from app.evaluation.raw_detection_cache import RawDetectionFrame
from app.main import create_app
from app.reid import ReIdGeneration, ReIdResult
from app.tracking.identity_resolver import EmbeddingResolution

VECTOR = np.array([1.0, 0.0, 0.0], dtype=np.float32)
WALL_ANCHOR = datetime(2026, 11, 26, 1, tzinfo=UTC)
PERSON = track_result(11, (80, 30, 120, 150))


@pytest.fixture
def manager(tmp_path: Path) -> Iterator[CameraProcessingManager]:
    camera = CameraProcessingManager(str(tmp_path), camera_id=1)
    try:
        yield camera
    finally:
        camera.close()


def area_tracker() -> AreaVisitTracker:
    config = open_space_configuration().open_space
    assert config is not None
    return AreaVisitTracker(config, wall_anchor=WALL_ANCHOR, id_factory=lambda: "synthetic")


def walker_entries(profile: str, step: int, rate: float) -> int:
    association = DetectionAssociation(profile)
    counter = TripwireCounter()
    association.update(RawDetectionFrame(0, 0, 240, 200, ()), 0.15)
    for index, x in enumerate(range(55, 176, step), start=1):
        at = index / rate
        counter.begin_frame(at)
        tracks, _ = association.update(
            RawDetectionFrame(index, at, 240, 200, ((x - 16, 50, x + 16, 130, 0.9, 0),)), 0.15
        )
        for track in tracks:
            if track.track_id > 0:
                counter.update(track.track_id, track.counting_point, 240, 200)
    return counter.counts.entry


@pytest.mark.parametrize("profile", ["bytetrack", "botsort"])
@pytest.mark.parametrize("rate", [1.0, 0.5])
def test_sparse_walker_produces_a_countable_track(profile: str, rate: float) -> None:
    assert walker_entries(profile, step=8, rate=5.0 * rate) == 1
    assert walker_entries(profile, step=40, rate=rate) == 1


@pytest.mark.parametrize("interval", [1.0, 1.9, 2.0, 2.1, 2.5])
def test_slow_open_space_frames_confirm_one_visit(interval: float) -> None:
    tracker = area_tracker()
    presence = []
    for frame in range(20):
        tracker.update({1: (0.5, 0.5)}, frame * interval)
        presence.append(tracker.snapshot()["presence"])
    tracker.interrupt(20 * interval, "test_end")

    assert (presence, [visit["qualified"] for visit in tracker.drain()]) == (
        [0] + [1] * 19,
        [True],
    )


def reid_result(
    session_id: int, track_id: int, requested_at: float, run: str | None = None
) -> ReIdResult:
    return ReIdResult(
        session_id=session_id,
        track_id=track_id,
        source_track_id=PERSON.track_id,
        embedding=VECTOR,
        quality=0.9,
        requested_at=requested_at,
        completed_at=requested_at + 0.3,
        generation=ReIdGeneration(0, run),
    )


def test_one_hz_doorway_has_consensus_by_pending_entry_deadline(
    manager: CameraProcessingManager, monkeypatch: pytest.MonkeyPatch
) -> None:
    session = processing_session(1, camera_id=1, processing_fps=9.0)
    manager._active_session = session
    manager._effective_reid_mode = "fast"
    manager._configure_tracking_locked(session.config)
    results: list[ReIdResult] = []

    def submit(*, session_id: int, track_id: int, requested_at: float, **_: Any) -> bool:
        results.append(reid_result(session_id, track_id, requested_at))
        return True

    def poll(session_id: int) -> list[ReIdResult]:
        completed = [result for result in results if result.session_id == session_id]
        results.clear()
        return completed

    monkeypatch.setattr(manager._reid_worker, "submit", submit)
    monkeypatch.setattr(manager._reid_worker, "poll", poll)
    # A numeric stand-in is passed through the crop boundary without creating pixels.
    no_pixels = np.empty((200, 200, 0))
    monkeypatch.setattr("app.camera.camera_manager.crop_track", lambda *_: no_pixels)

    at = 0.0
    monkeypatch.setattr("app.camera.camera_manager.time", SimpleNamespace(monotonic=lambda: at))
    manager._doorway_physical_ids = {PERSON.track_id}
    for second in range(5):
        at = float(second)
        manager._doorway_cadence.observe(at)
        manager._apply_reid_results(session, at)
        [track] = manager._identity_resolver.resolve([PERSON], at, 200, 200)
        manager._counter.begin_frame(at)
        manager._appearance_buffer.begin_frame(at)
        if second == 1:
            crossing = doorway_crossing()
            decision = manager._prepare_unique_entry(session, track, at, crossing)
            manager._persist_count_event(session, track, "entry", decision, crossing=crossing)
        needed = {event.evidence_track_id for event in manager._pending_entry_events.values()}
        manager._admit_track_embeddings(session, no_pixels, [track], needed, at, {})

    pending = manager._pending_entry_events.get((session.session_id, "crossing"))
    assert pending is not None and pending.expires_at == 4.0
    assert manager._track_has_reid_consensus(track.track_id)


@pytest.mark.parametrize("interval", [2.5, 2.6])
def test_fast_result_ready_for_the_next_doorway_frame(
    manager: CameraProcessingManager, interval: float
) -> None:
    session = processing_session(1)
    [track] = manager._identity_resolver.resolve([PERSON], 0.0, 200, 200)
    manager._doorway_physical_ids = {PERSON.track_id}
    result = reid_result(session.session_id, track.track_id, 0.0)
    with patch.object(manager._reid_worker, "poll", return_value=[result]):
        manager._apply_reid_results(session, interval)

    assert (
        manager._appearance_buffer.sample_count_for_track(track.track_id),
        manager._reid_results_stale,
    ) == (1, 0)


@pytest.mark.parametrize("reverse_order", [False, True])
def test_doorway_does_not_cross_between_distinct_people_on_a_stitch_tie(
    manager: CameraProcessingManager,
    reverse_order: bool,
) -> None:
    session = processing_session(1)
    manager._configure_tracking_locked(session.config)
    resolver = manager._counting_track_resolver
    counter = manager._counter
    frames = [
        [track_result(11, (104, 65, 124, 95)), track_result(12, (104, 105, 124, 135))],
        [track_result(13, (76, 85, 96, 115))],
    ]

    for second, boxes in enumerate(frames):
        counter.begin_frame(float(second))
        for track in resolver.resolve(
            boxes[::-1] if reverse_order else boxes, float(second), 200, 200
        ):
            counter.update(track.track_id, track.counting_point, 200, 200)

    assert (counter.counts.entry, counter.counts.exit) == (0, 0)


@pytest.mark.parametrize("reverse_order", [False, True])
@pytest.mark.parametrize("two_predecessors", [False, True])
@pytest.mark.parametrize(("offset", "stitches"), [(1, 0), (2, 1)])
def test_doorway_stitch_requires_the_winning_margin_in_both_directions(
    manager: CameraProcessingManager,
    reverse_order: bool,
    two_predecessors: bool,
    offset: int,
    stitches: int,
) -> None:
    manager._configure_tracking_locked(processing_session(1).config)
    resolver = manager._counting_track_resolver
    exact = (450, 210, 510, 330)
    rival = (450, 210 + offset, 510, 330 + offset)
    # At 960 × 540 these offsets give score gaps of about 0.008 and 0.016.
    old_boxes, new_boxes = (
        ([rival, exact], [exact]) if two_predecessors else ([exact], [rival, exact])
    )
    for at, first_id, boxes in ((0.0, 11, old_boxes), (1.0, 21, new_boxes)):
        tracks = [track_result(source, box) for source, box in enumerate(boxes, first_id)]
        resolver.resolve(tracks[::-1] if reverse_order else tracks, at, 960, 540)

    assert resolver.status()["identity_stitches"] == stitches
    if stitches:
        predecessor, winner = (2, 21) if two_predecessors else (1, 22)
        assert resolver.source_mapping_matches(predecessor, winner)


@pytest.mark.parametrize(
    ("next_source", "expected_entries"), [(12, 2), (11, 1)], ids=["stitch", "continuation"]
)
def test_distinct_doorway_entrant_does_not_inherit_predecessor_entry(
    manager: CameraProcessingManager,
    next_source: int,
    expected_entries: int,
) -> None:
    session = processing_session(1)
    manager._configure_tracking_locked(session.config)
    manager._active_session = session
    manager._effective_reid_mode = "off"
    counter = TripwireCounter(
        exit_line=((0.45, 0.25), (0.45, 0.75)),
        entry_line=((0.55, 0.25), (0.55, 0.75)),
    )
    manager._counter = counter
    frame = cast(np.ndarray, SimpleNamespace(shape=(200, 200)))
    # A enters. At the handoff, either A continues or B appears nearby.
    # The next entrant walks around the ends of both tripwires and enters
    # again without crossing outward.
    route = [
        (11, 70, 110),
        (11, 130, 110),
        (11, 130, 110),
        (next_source, 130, 110),
        (next_source, 130, 145),
        (next_source, 130, 180),
        (next_source, 100, 180),
        (next_source, 70, 180),
        (next_source, 70, 145),
        (next_source, 70, 110),
        (next_source, 130, 110),
    ]
    for second, (source_id, x, y) in enumerate(route):
        at = float(second)
        source = track_result(source_id, (x - 10, y - 15, x + 10, y + 15))
        with (
            patch.object(manager._tracker, "track_people", return_value=[source]),
            patch("app.camera.camera_manager.time.monotonic", return_value=at),
        ):
            manager._detect_and_count_for_mode(session, frame, 0.15, 0.35, observed_at=at)

        if second in (2, 3):
            resolver = manager._counting_track_resolver
            assert resolver.source_mapping_matches(1, source_id)
            should_stitch = second == 3 and next_source != 11
            state = counter.tracks[1]
            assert state.first_seen_frame == 1
            assert resolver.status()["identity_stitches"] == int(should_stitch)
            if should_stitch:
                assert not resolver.source_mapping_matches(1, 11)
                assert (state.last_counted_direction, state.cooldowns, state.cooldown_until) == (
                    None,
                    {},
                    {},
                )
            else:
                assert (state.last_counted_direction, state.cooldowns, state.cooldown_until) == (
                    "entry",
                    {"entry": 2 + counter.event_cooldown_frames},
                    {"entry": 1.0 + counter.event_cooldown_seconds},
                )

    assert (counter.counts.entry, counter.counts.exit) == (expected_entries, 0)


def detector_tracks(
    rows: list[list[float]], requests: tuple[float, ...]
) -> list[list[TrackResult]]:
    boxes = Boxes(torch.tensor(rows), (200, 200))
    detector = YoloPersonTracker()
    with (
        patch.object(detector, "_load_model"),
        patch.object(detector, "_track_with_config", return_value=(boxes, None)),
    ):
        return [detector.track_people(np.empty(0), requested) for requested in requests]


@pytest.mark.xfail(
    strict=True, raises=AssertionError, reason="CL-ACC-006: stationary feet register as a crossing"
)
def test_stationary_feet_do_not_cross_when_box_top_is_truncated() -> None:
    counter = TripwireCounter(
        exit_line=((0.0, 0.34), (1.0, 0.34)),
        entry_line=((0.0, 0.44), (1.0, 0.44)),
    )
    for second, top in enumerate((0, 80)):
        [[track]] = detector_tracks([[80, top, 120, 120, 1, 0.9, 0]], (0.15,))
        counter.begin_frame(float(second))
        counter.update(track.track_id, track.counting_point, 200, 200)

    assert (counter.counts.entry, counter.counts.exit) == (0, 0)


def test_tracking_confidence_filters_tracks_used_by_tanaw() -> None:
    low, high = detector_tracks(
        [[50, 30, 80, 130, 1, 0.26, 0], [100, 30, 130, 130, 2, 0.9, 0]],
        (0.10, 0.30),
    )

    assert ([track.track_id for track in low], [track.track_id for track in high]) == (
        [1, 2],
        [2],
    )


def test_open_space_presence_uses_observed_tracks_during_missing_grace() -> None:
    tracker = area_tracker()
    observations = {1: (0.5, 0.5)}
    for at in (0.0, 1.0, 2.0):
        tracker.update(observations, at)
    assert tracker.snapshot()["presence"] == 1

    tracker.update({}, 3.0)
    snapshot = tracker.snapshot()
    assert (snapshot["presence"], snapshot["temporarily_missing"]) == (1, 1)
    assert not snapshot["observed_track_ids"]
    assert len(snapshot["active_visits"]) == 1
    assert snapshot["active_visits"][0]["qualified"] is True

    tracker.update(observations, 4.0)
    assert tracker.snapshot()["presence"] == 1
    assert tracker.drain() == []


def test_open_space_keeps_a_result_through_one_missing_frame(
    manager: CameraProcessingManager,
) -> None:
    config = open_space_configuration()
    session = processing_session(1, analysis_mode="open_space", open_space=config.open_space)
    manager._effective_reid_mode = "fast"
    resolver = manager._counting_track_resolver
    tracker = area_tracker()
    manager._area_tracker = tracker
    manager._area_run_id = "synthetic"
    manager._area_stream_generation = manager._stream_generation
    no_pixels = np.empty(0)
    for at in (0.0, 1.0):
        [track] = resolver.resolve([PERSON], at, 200, 200)
        tracker.update({track.track_id: (0.5, 0.5)}, at)
    assert tracker.observed_track_ids == {track.track_id}

    missing = resolver.resolve([], 2.0, 200, 200)
    tracker.update({}, 2.0)
    result = reid_result(session.session_id, track.track_id, 1.0, "synthetic")
    with (
        patch.object(manager._reid_worker, "poll", side_effect=[[result], []]),
        patch("app.camera.camera_manager.time.monotonic", return_value=2.0),
    ):
        manager._update_area_visitors(session, no_pixels, missing, tracker, 2.0)
        [resumed] = resolver.resolve([PERSON], 3.0, 200, 200)
        tracker.update({resumed.track_id: (0.5, 0.5)}, 3.0)
        with patch.object(manager, "_admit_track_embeddings"):
            manager._update_area_visitors(session, no_pixels, [resumed], tracker, 3.0)

    assert resumed.track_id == track.track_id
    assert manager._appearance_buffer.sample_count_for_track(resumed.track_id) == 1


def test_live_appearance_remap_preserves_partial_doorway_crossing(
    manager: CameraProcessingManager,
) -> None:
    counter = TripwireCounter(
        exit_line=((0.40, 0.0), (0.40, 1.0)),
        entry_line=((0.60, 0.0), (0.60, 1.0)),
    )
    manager._counter = counter
    for at, x in ((0.0, 30), (1.0, 50)):
        counter.begin_frame(at)
        assert counter.update(1, Centroid(x, 50), 100, 100) is None
    manager._appearance_buffer.record_sample(1, VECTOR, 0.9, 2)
    manager._apply_identity_resolution(EmbeddingResolution(track_id=2, remap_from=1, remap_to=2))

    assert manager._appearance_buffer.sample_count_for_track(2) == 1
    counter.begin_frame(2.0)
    assert counter.update(1, Centroid(70, 50), 100, 100) == "entry"


def test_shared_balance_trace_with_missed_entry_or_exit() -> None:
    day = "2026-11-26"

    def movement(kind: str, time: str) -> dict[str, Any]:
        at = f"{day}T{time}+08:00"
        return {
            "analysis_mode": "entrance_exit",
            "kind": kind,
            "visitor_id": None,
            "identity_confidence": "degraded",
            "arrival_observed": False,
            "departure_observed": False,
            "first_at": at,
            "last_at": at,
            "ended_at": None,
        }

    first_entry = movement("entry", "09:00:00")
    second_entry = movement("entry", "09:00:01")
    first_exit = movement("exit", "09:00:02")
    second_exit = movement("exit", "09:00:03")
    assert daily_movements([first_entry, second_entry, first_exit], day)["balance"] == 1
    assert daily_movements([second_entry, first_exit], day)["balance"] == 0
    assert daily_movements([first_entry, second_entry], day)["balance"] == 2
    assert daily_movements([second_entry, first_exit, second_exit], day)["balance"] == 0
    assert daily_movements([first_exit], day)["balance"] == 0


def test_one_usable_sex_estimate_among_100_is_reported_as_even_split() -> None:
    observations = [
        {"visitor_id": "v0", "sex_model": "synthetic", "sex_logit_sum": 4.0, "sex_weight": 1.0}
    ]
    visitors = {f"v{index}" for index in range(100)}
    result = daily_sex_counts(observations, visitors)

    assert (result.male_count, result.female_count, result.state, result.evidence_share) == (
        50,
        50,
        "estimated",
        0.01,
    )


def test_completed_paired_reversal_rearms_entry_without_waiting_for_cooldown() -> None:
    counter = TripwireCounter(
        exit_line=((0.40, 0.0), (0.40, 1.0)),
        entry_line=((0.60, 0.0), (0.60, 1.0)),
    )
    directions = []
    for second, x in enumerate((30, 70, 30, 70)):
        counter.begin_frame(float(second))
        directions.extend(counter.update_many(1, Centroid(x, 50), 100, 100))

    assert (directions, counter.counts.entry, counter.counts.exit, counter.counts.occupancy) == (
        ["entry", "exit", "entry"],
        2,
        1,
        1,
    )


def test_aborted_paired_reversal_keeps_entry_cooldown() -> None:
    counter = TripwireCounter(
        exit_line=((0.40, 0.0), (0.40, 1.0)),
        entry_line=((0.60, 0.0), (0.60, 1.0)),
    )
    for second, x in enumerate((30, 70, 50, 70)):
        counter.begin_frame(second * 0.5)
        counter.update_many(1, Centroid(x, 50), 100, 100)
    assert (counter.counts.entry, counter.counts.exit) == (1, 0)
    assert counter.tracks[1].cooldown_until == {"entry": 4.1}


def test_single_wire_reversal_keeps_jitter_cooldown() -> None:
    counter = TripwireCounter()
    for second, x in enumerate((43, 57, 43, 57)):
        counter.begin_frame(second * 0.5)
        counter.update_many(1, Centroid(x, 50), 100, 100)
    assert (counter.counts.entry, counter.counts.exit) == (1, 1)
    assert counter.tracks[1].last_reason == "entry_cooldown_active"


@pytest.mark.parametrize("mode", ["entrance_exit", "open_space"])
def test_local_api_never_serializes_sex_evidence_on_a_track(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch, mode: str
) -> None:
    registry = CameraPipelineRegistry(str(tmp_path))
    application = create_app(
        registry=registry, settings=ServiceSettings(access_token="launch-secret")
    )
    with TestClient(application) as client:
        manager = CameraProcessingManager(str(tmp_path), camera_id=1)
        registry._pipelines[1] = manager
        mode_config = open_space_configuration().open_space if mode == "open_space" else None
        session = processing_session(1, camera_id=1, analysis_mode=mode, open_space=mode_config)
        manager._config = session.config
        manager._active_session = session
        manager._effective_reid_mode = "off"
        monkeypatch.setattr(manager, "_sex_evidence", lambda _: SexEvidence(3.6, 0.9, "synthetic"))
        monkeypatch.setattr(manager._tracker, "track_people", lambda *_, **__: [PERSON])
        if mode == "open_space":
            manager._area_tracker = area_tracker()
            monkeypatch.setattr(manager, "_tick_area", lambda *_, **__: None)
            monkeypatch.setattr(manager, "_save_area", lambda *_, **__: None)

        dimensions_only = cast(np.ndarray, SimpleNamespace(shape=(200, 200)))
        with patch("app.camera.camera_manager.time.monotonic", return_value=1.0):
            manager._latest_tracks = manager._detect_and_count_for_mode(
                session, dimensions_only, 0.15, 0.35, observed_at=1.0
            )
        detections = manager.detections()
        serialized = DetectionResponse.model_validate(detections).model_dump(mode="json")
        response = client.get("/cameras/runtime", headers={"X-TANAW-ML-Token": "launch-secret"})
        assert response.status_code == 200
        [http_camera] = response.json()["cameras"]
        with client.websocket_connect("/camera/ws?access_token=launch-secret") as websocket:
            envelope = websocket.receive_json()
        assert envelope["type"] == "camera.states"
        [ws_camera] = envelope["data"]["cameras"]

        assert http_camera["analysis_mode"] == ws_camera["analysis_mode"] == mode
        for payload in (detections, serialized, http_camera["detections"], ws_camera["detections"]):
            [track] = payload["tracks"]
            assert track["source_track_id"] == PERSON.track_id
            track_json = json.dumps(track)
            for field in (
                "sex_estimate",
                "female_probability",
                "evidence_weight",
                "sex_evidence",
                "sex_logit_sum",
                "sex_weight",
                "sex_model",
            ):
                assert f'"{field}"' not in track_json


@pytest.mark.parametrize("profile", ["bytetrack", "botsort"])
def test_weak_detection_of_stationary_person_preserves_active_tracker_id(profile: str) -> None:
    association = DetectionAssociation(profile)
    for i, score in enumerate((0.9, 0.9, 0.24)):
        frame = RawDetectionFrame(i, i / 5, 240, 200, ((84, 50, 116, 130, score, 0),))
        tracks, indexes = association.update(frame, 0.15)
        if i > 0:
            assert indexes == {0}
            assert [track.track_id for track in tracks] == [1]
