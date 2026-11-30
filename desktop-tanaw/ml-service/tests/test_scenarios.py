"""Synthetic, expected outputs evaluated by the shipped camera and registry paths."""

from collections.abc import Iterator
from contextlib import ExitStack
from dataclasses import replace
from datetime import UTC, datetime, timedelta
from math import cos, radians, sin
from pathlib import Path
from types import SimpleNamespace
from typing import Any
from unittest.mock import Mock, patch

import numpy as np
import pytest
from test_detector_runtime_fallback import _detector

from app.detection.yolo_detector import YoloPersonTracker
from app.evaluation.detection_association import DetectionAssociation
from app.evaluation.live_replay import ReplayClock
from app.evaluation.raw_detection_cache import RawDetectionFrame
from app.evaluation.replay_queue import ReIdQueueMode
from app.evaluation.scenarios import Figures, Person, Simulation, camera_request, settle_doorway
from app.reid.async_worker import ReIdResult
from app.storage.repositories.local_backup_repository import (
    export_local_backup,
    restore_local_backup,
)
from app.tracking.identity_resolver import EmbeddingResolution, ResolvedTrack


@pytest.fixture
def stack() -> Iterator[ExitStack]:
    with ExitStack() as resources:
        yield resources


def expected(sim: Simulation, figures: Figures) -> None:
    assert sim.figures(wall=sim.clock.wall_now()) == figures


@pytest.mark.parametrize("gap", [1, 5, 30])
@pytest.mark.parametrize("new_id", [False, True], ids=["same-id", "new-id"])
def test_open_space_occlusion_and_reacquisition(
    stack: ExitStack, tmp_path: Path, gap: int, new_id: bool
) -> None:
    sim = Simulation(tmp_path, stack)
    sim.start(camera_request(area=True, reid_mode="fast"))
    for index in range(9):
        sim.frame(0.5 * index, Person(1, 100))
    sim.frame(4.25)
    for index in range(29):
        sim.frame(4 + gap + 0.5 * index, Person(2 if new_id else 1, 102))
    expected(sim, Figures(0, 0, 1, 1))


@pytest.mark.parametrize("gap", [600, 10800], ids=["10-minutes", "3-hours"])
def test_same_day_reentry(stack: ExitStack, tmp_path: Path, gap: int) -> None:
    sim = Simulation(tmp_path, stack)
    sim.start(camera_request(reid_mode="fast"))
    sim.enter(0, 1)
    sim.leave(5, 1)
    sim.enter(gap, 2)
    expected(sim, Figures(2, 1, 1, 1))


def test_crossing_lost_between_analysed_frames(stack: ExitStack, tmp_path: Path) -> None:
    sim = Simulation(tmp_path, stack)
    sim.start(camera_request())
    association = DetectionAssociation("bytetrack")
    for t, x in [(0.0, 65), (0.5, 77), (1.0, None), (1.5, 163), (2.0, 164), (2.5, 165)]:
        people = () if x is None else (Person(1, x),)
        sim.frame(t, *people, association=association)
    expected(sim, Figures(1, 0, 1, 1))


def test_two_people_crossing_in_opposite_directions(stack: ExitStack, tmp_path: Path) -> None:
    sim = Simulation(tmp_path, stack)
    sim.start(camera_request())
    for t, (a, b) in enumerate(((80, 160), (120, 120), (160, 80))):
        sim.frame(t, Person(1, a, y=65), Person(2, b, y=175))
    expected(sim, Figures(1, 1, 0, 1))


def test_four_people_cross_with_a_merged_box(stack: ExitStack, tmp_path: Path) -> None:
    sim = Simulation(tmp_path, stack, height=480)
    sim.start(camera_request())
    people = (65, 170, 290, 400)
    sim.frame(0, *(Person(i, 80, y=y) for i, y in enumerate(people, 1)))
    sim.frame(1, Person(2, 120, y=220, height=440))
    sim.frame(2, *(Person(i, 160, y=y) for i, y in enumerate(people, 1)))
    expected(sim, Figures(4, 0, 4, 4))


def test_loiterer_does_not_complete_paired_crossing(stack: ExitStack, tmp_path: Path) -> None:
    sim = Simulation(tmp_path, stack)
    sim.start(camera_request())
    for t, x in enumerate((80, 94, 96, 99, 96, 92, 80) * 4):
        sim.frame(t, Person(1, x))
    expected(sim, Figures(0, 0, 0, 0))


@pytest.mark.parametrize(
    "next_source",
    [
        pytest.param(4, id="same-source"),
        pytest.param(
            20,
            id="different-source",
            marks=pytest.mark.xfail(
                strict=True,
                raises=AssertionError,
                reason="Batch E: a different-source stitch clears the single-line exit guard",
            ),
        ),
    ],
)
def test_single_line_jitter_after_a_stitch_does_not_count_another_exit(
    stack: ExitStack, tmp_path: Path, next_source: int
) -> None:
    sim = Simulation(tmp_path, stack, width=960, height=540)
    driver = sim.start(
        camera_request(tripwire_position=0.5, entry_line=None, exit_line=None), fps=5.0
    )
    counter = driver.manager._counter
    resolver = driver.manager._counting_track_resolver

    # Simplify the occlusion 5 fps ByteTrack phase 0.5 trace. Keep the exit,
    # nearby source handoff, and final jitter at frame 374 around x=480.
    route = [
        (4, 495, 232),
        (4, 470, 232),
        (4, 470, 232),
        (next_source, 453, 194),
        (next_source, 462, 344),
        (next_source, 475, 350),
        (next_source, 482, 353),
        (next_source, 483, 354),
        (next_source, 481, 355),
    ]
    for index, (source, x, y) in enumerate(route):
        sim.frame(index / 5, Person(source, x, y=y, width=104, height=228))
    if (counter.counts.entry, counter.counts.exit) != (0, 1):
        pytest.fail("The route must establish one exit before the jitter")
    if not resolver.source_mapping_matches(1, next_source):
        pytest.fail("The handoff must preserve the physical generation")
    if resolver.status()["identity_stitches"] != int(next_source != 4):
        pytest.fail("The route must stitch only when the source changes")

    sim.frame(len(route) / 5, Person(next_source, 467, y=361, width=104, height=228))
    assert (counter.counts.entry, counter.counts.exit) == (0, 1)


def test_back_and_forth(stack: ExitStack, tmp_path: Path) -> None:
    sim = Simulation(tmp_path, stack)
    sim.start(camera_request())
    for t, x in enumerate((88, 152, 88, 152)):
        sim.frame(t, Person(1, x))
    expected(sim, Figures(2, 1, 1, 1))


@pytest.mark.parametrize("fps", [1, 0.5])
def test_segment_crosses_between_analysed_frames(
    stack: ExitStack, tmp_path: Path, fps: float
) -> None:
    sim = Simulation(tmp_path, stack)
    sim.start(camera_request())
    sim.frame(0, Person(1, 80))
    sim.frame(1 / fps, Person(1, 160))
    expected(sim, Figures(1, 0, 1, 1))


@pytest.mark.parametrize("profile", ["bytetrack", "botsort"])
@pytest.mark.parametrize("fps", [1, 0.5])
def test_sparse_crossing_includes_tracker_association(
    stack: ExitStack, tmp_path: Path, profile: str, fps: float
) -> None:
    sim = Simulation(tmp_path, stack)
    sim.start(camera_request(entry_line=None, exit_line=None))
    association = DetectionAssociation(profile)
    sim.frame(0, association=association)
    for index, x in enumerate((55, 95, 135, 175), 1):
        sim.frame(index / fps, Person(1, x, height=80), association=association)
    expected(sim, Figures(1, 0, 1, 1))


@pytest.mark.parametrize("profile", ["bytetrack", "botsort"])
def test_sparse_clutter_never_activates_or_counts(
    stack: ExitStack, tmp_path: Path, profile: str
) -> None:
    sim = Simulation(tmp_path, stack)
    sim.start(camera_request())
    association = DetectionAssociation(profile)
    frames = (
        (Person(1, 70),),
        (),
        (Person(2, 166),),
        (),
        (Person(3, 80, confidence=0.24),),
        (Person(3, 120, confidence=0.24),),
        (Person(3, 160, confidence=0.24),),
    )
    for at, people in enumerate(frames):
        tracks = sim.frame(at, *people, association=association)
        assert all(track.source_track_id < 0 and not track.counting_eligible for track in tracks)
    expected(sim, Figures(0, 0, 0, 0))


@pytest.mark.parametrize("profile", ["bytetrack", "botsort"])
@pytest.mark.parametrize("competitor", ["tentative", "lost"])
def test_established_track_claims_the_detection_once(
    stack: ExitStack, tmp_path: Path, profile: str, competitor: str
) -> None:
    sim = Simulation(tmp_path, stack)
    sim.start(camera_request())
    association = DetectionAssociation(profile)

    def frame(at: float, x: int, other: bool = False) -> list[int]:
        people = [Person(1, x)]
        if other:
            people.append(Person(2, 127))
        return [
            t.source_track_id
            for t in sim.frame(at, *people, association=association)
            if t.source_track_id > 0
        ]

    assert frame(0, 60, other=competitor == "lost") == []
    confirmed = frame(1, 72, other=competitor == "lost")
    active, *other_ids = confirmed
    assert len(other_ids) == (1 if competitor == "lost" else 0)
    assert frame(2, 82, other=competitor == "tentative") == [active]
    for at, x in enumerate((91, 115, 148, 170), 3):
        assert frame(at, x) == [active]
    expected(sim, Figures(1, 0, 1, 1))


@pytest.mark.parametrize("profile", ["bytetrack", "botsort"])
def test_sparse_opposite_movers_keep_distinct_sources(
    stack: ExitStack, tmp_path: Path, profile: str
) -> None:
    sim = Simulation(tmp_path, stack)
    sim.start(camera_request())
    association = DetectionAssociation(profile)
    assignments: dict[int, int] = {}
    for at, (left, right) in enumerate(((54, 186), (70, 170), (110, 130), (150, 90), (181, 59))):
        people = (Person(1, left, y=60, height=80), Person(2, right, y=180, height=80))
        tracks = sim.frame(at, *(people if at % 2 else people[::-1]), association=association)
        if at == 0:
            assert all(
                track.source_track_id < 0 and not track.counting_eligible for track in tracks
            )
            continue
        observed = {int(track.centroid[1] >= 120): track.source_track_id for track in tracks}
        if at == 1:
            assignments = observed
        assert len(tracks) == len(set(observed.values())) == 2
        assert observed == assignments
    expected(sim, Figures(1, 1, 0, 1))


@pytest.mark.xfail(
    strict=True,
    raises=AssertionError,
    reason="F-08: the swap is inside post-D's same-source jump gate and bypasses stitching",
)
@pytest.mark.parametrize("reverse_order", [False, True])
def test_source_id_swap_at_the_line(stack: ExitStack, tmp_path: Path, reverse_order: bool) -> None:
    sim = Simulation(tmp_path, stack)
    sim.start(camera_request())
    frames = [
        (Person(1, 80, y=65), Person(2, 160, y=175)),
        (Person(1, 120, y=95), Person(2, 120, y=145)),
        (Person(2, 160, y=65), Person(1, 80, y=175)),
    ]
    for at, people in enumerate(frames):
        sim.frame(at, *(people[::-1] if reverse_order else people))
    expected(sim, Figures(1, 1, 0, 1))


@pytest.mark.parametrize("reverse_order", [False, True])
def test_doorway_geometry_tie_preserves_same_source_continuations(
    stack: ExitStack, tmp_path: Path, reverse_order: bool
) -> None:
    sim = Simulation(tmp_path, stack)
    driver = sim.start(camera_request())
    resolver = driver.manager._counting_track_resolver
    first = (Person(1, 62, y=90), Person(2, 178, y=150))
    sim.frame(0, *(first[::-1] if reverse_order else first))
    bindings = resolver._source_to_stable.copy()
    assert set(bindings) == {1, 2}
    frames = [
        (Person(1, 102, y=90), Person(2, 138, y=150)),
        (Person(1, 120), Person(2, 120)),
    ]
    for at, people in enumerate(frames, start=1):
        sim.frame(at, *(people[::-1] if reverse_order else people))
    assert resolver._source_to_stable == bindings
    assert driver.resolver_fragmentation() == {
        "stable_counting_tracks": 2,
        "splits": 0,
        "stitches": 0,
    }
    expected(sim, Figures(0, 0, 0, 0))


@pytest.mark.parametrize("reverse_order", [False, True])
def test_doorway_geometry_tie_blocks_different_source_stitches(
    stack: ExitStack, tmp_path: Path, reverse_order: bool
) -> None:
    sim = Simulation(tmp_path, stack)
    driver = sim.start(camera_request())
    frames = [
        (Person(1, 62, y=90), Person(2, 178, y=150)),
        (Person(1, 102, y=90), Person(2, 138, y=150)),
        (Person(3, 120), Person(4, 120)),
    ]
    for at, people in enumerate(frames):
        sim.frame(at, *(people[::-1] if reverse_order else people))

    resolver = driver.manager._counting_track_resolver
    assert resolver.source_mapping_matches(3, 3)
    assert resolver.source_mapping_matches(4, 4)
    assert driver.resolver_fragmentation() == {
        "stable_counting_tracks": 4,
        "splits": 0,
        "stitches": 0,
    }
    for track_id in (3, 4):
        state = driver.manager._counter.tracks[track_id]
        assert state.first_seen_frame == state.last_seen_frame == 3
        assert state.pending_line is None
        assert state.last_counted_direction is None
        assert state.cooldown_until == {}
    expected(sim, Figures(0, 0, 0, 0))


@pytest.mark.parametrize("reverse_order", [False, True])
def test_two_detections_compete_for_one_doorway_predecessor(
    stack: ExitStack, tmp_path: Path, reverse_order: bool
) -> None:
    sim = Simulation(tmp_path, stack)
    driver = sim.start(camera_request())
    sim.frame(0, Person(1, 80))
    sim.frame(1, Person(1, 115))
    rivals = (Person(2, 160, y=110), Person(3, 160, y=130))
    sim.frame(2, *(rivals[::-1] if reverse_order else rivals))
    assert driver.manager._counting_track_resolver.status()["identity_stitches"] == 0
    expected(sim, Figures(0, 0, 0, 0))


@pytest.mark.parametrize(("gap", "x"), [(1, 160), (3, 180)])
def test_supported_doorway_reacquisition_completes_the_crossing_once(
    stack: ExitStack, tmp_path: Path, gap: int, x: int
) -> None:
    sim = Simulation(tmp_path, stack)
    driver = sim.start(camera_request(reid_mode="fast"))
    for index, point in enumerate((80, 92, 115)):
        sim.frame(index * 0.5, Person(7, point))
    sim.frame(1.25)
    sim.frame(1 + gap, Person(8, x))
    sim.frame(1.5 + gap, Person(8, x + 4))
    assert driver.manager._counting_track_resolver.source_mapping_matches(1, 8)
    settle_doorway(driver, 2 + gap)
    expected(sim, Figures(1, 0, 1, 1))


@pytest.mark.parametrize("gap", [5, 30])
def test_unobserved_doorway_gap_does_not_complete_an_unsupported_pair(
    stack: ExitStack, tmp_path: Path, gap: int
) -> None:
    sim = Simulation(tmp_path, stack)
    driver = sim.start(camera_request())
    sim.frame(0, Person(7, 80))
    sim.frame(1, Person(7, 110))
    sim.frame(1.5)
    sim.frame(1 + gap, Person(8, 160))
    assert driver.manager._counting_track_resolver.source_mapping_matches(2, 8)
    expected(sim, Figures(0, 0, 0, 0))


def test_reused_source_with_orthogonal_appearance_counts_two_visitors(
    stack: ExitStack, tmp_path: Path
) -> None:
    sim = Simulation(tmp_path, stack)
    driver = sim.start(camera_request(reid_mode="fast"))
    sim.enter(0, 7, appearance=1)
    sim.enter(5, 7, appearance=2)
    settle_doorway(driver, 10)

    expected(sim, Figures(2, 0, 2, 2))
    with sim.registry.database.connection() as db:
        observations = db.execute(
            "select track_key, visitor_id from establishment_observations where kind = 'entry'"
        ).fetchall()
    assert len({row["track_key"] for row in observations}) == 2
    assert len({row["visitor_id"] for row in observations}) == 2
    assert all(row["visitor_id"] is not None for row in observations)


def test_abrupt_same_source_reassignment_starts_a_fresh_crossing(
    stack: ExitStack, tmp_path: Path
) -> None:
    sim = Simulation(tmp_path, stack)
    driver = sim.start(camera_request())
    sim.frame(0, Person(7, 80, height=80))
    sim.frame(1, Person(7, 160, height=80))
    # Exceed the restored jump limit (30% of the frame diagonal).
    sim.frame(1.2, Person(7, 60, height=80))
    state = driver.manager._counter.tracks[2]
    assert state.first_seen_frame == state.last_seen_frame == 3
    assert state.pending_line is None and state.cooldowns == {}
    sim.frame(2.2, Person(7, 160, height=80))
    expected(sim, Figures(2, 0, 2, 2))


def test_confirmed_active_appearance_swap_keeps_both_queued_crossing_keys(
    stack: ExitStack, tmp_path: Path
) -> None:
    sim = Simulation(tmp_path, stack)
    driver = sim.start(camera_request(reid_mode="fast"))
    manager = driver.manager
    sim.frame(0, Person(1, 80, y=62, appearance=0), Person(2, 80, y=178, appearance=0))
    sim.frame(1, Person(1, 160, y=62, appearance=0), Person(2, 160, y=178, appearance=0))
    original = manager._pending_entry_events.copy()
    assert len(original) == 2
    points = {i: state.point for i, state in manager._counter.tracks.items()}
    resolver = manager._identity_resolver
    first = np.array([1.0, 0.0], dtype=np.float32)
    second = np.array([0.0, 1.0], dtype=np.float32)
    at = sim.clock.now
    resolver.record_embedding(1, 1, first, at)
    resolver.record_embedding(2, 2, second, at)
    decision = None
    for offset in (0.1, 0.2, 0.3):
        decision = resolver.record_embedding(1, 1, second, at + offset)
        assert decision is not None
        manager._apply_identity_resolution(decision)
    assert decision is not None and decision.swapped
    for key, event in original.items():
        after = manager._pending_entry_events[key]
        assert after.crossing is event.crossing and after.track is event.track
        assert after.evidence_track_id == 3 - event.evidence_track_id
    assert {i: state.point for i, state in manager._counter.tracks.items()} == points


def test_staff_member_returns_thirty_times(stack: ExitStack, tmp_path: Path) -> None:
    sim = Simulation(tmp_path, stack)
    sim.start(camera_request(reid_mode="fast"))
    for i in range(30):
        t = i * 120.0
        sim.enter(t, i + 1)
        sim.leave(t + 5, i + 1)
    expected(sim, Figures(30, 30, 0, 1))


def _group(count: int, *, appearance: int | None = None) -> list[Person]:
    return [
        Person(i + 1, 55 + (i % 6) * 90, y=75 + (i // 6) * 120, appearance=appearance or i + 1)
        for i in range(count)
    ]


def test_group_of_ten_similar_people_are_co_visible(stack: ExitStack, tmp_path: Path) -> None:
    sim = Simulation(tmp_path, stack, width=560, height=280)
    sim.start(camera_request(area=True, reid_mode="fast"))
    for n in range(9):
        sim.frame(n * 0.5, *_group(10, appearance=1))
    expected(sim, Figures(0, 0, 10, 10))


@pytest.mark.xfail(
    strict=True,
    raises=AssertionError,
    reason="F-28: lookalike prototypes cascade across sequential visitors",
)
def test_sequential_lookalike_chain(stack: ExitStack, tmp_path: Path) -> None:
    vectors = {
        i: np.array([cos(radians(angle)), sin(radians(angle))], dtype=np.float32)
        for i, angle in enumerate((0, 32, 64), 1)
    }
    # adjacent similarities .848, endpoint similarity .438
    sim = Simulation(tmp_path, stack, vectors=vectors)
    sim.start(camera_request(reid_mode="fast"))
    for i in range(1, 4):
        sim.enter(i * 60, i, appearance=i)
        sim.frame(i * 60 + 7)
    expected(sim, Figures(3, 0, 3, 3))


def test_same_person_two_distinct_camera_locations(stack: ExitStack, tmp_path: Path) -> None:
    sim = Simulation(tmp_path, stack)
    sim.start(camera_request(reid_mode="fast"))
    sim.start(camera_request(2, area=True, reid_mode="fast"))
    sim.enter(0, 1)
    sim.leave(5, 1)
    for i in range(20):
        sim.frame(25 + i * 0.5, Person(2, 120), camera_id=2)
    expected(sim, Figures(1, 1, 1, 1))


def test_reconnect_invalidates_partial_crossing(stack: ExitStack, tmp_path: Path) -> None:
    sim = Simulation(tmp_path, stack)
    driver = sim.start(camera_request())
    sim.frame(0, Person(1, 80))
    sim.frame(1, Person(1, 120))
    driver.generation += 1
    sim.frame(2, Person(1, 160))
    sim.frame(3, Person(1, 120))
    sim.frame(4, Person(1, 80))
    expected(sim, Figures(0, 1, 0, 0))


def test_tracker_reset_with_reused_ids(stack: ExitStack, tmp_path: Path) -> None:
    sim = Simulation(tmp_path, stack)
    driver = sim.start(camera_request())
    sim.enter(0, 1)
    association = DetectionAssociation("bytetrack")
    box = (143, 66, 177, 174, 0.9, 0)
    association.update(RawDetectionFrame(0, 9, 240, 240, (box,)), 0.15)
    first, _ = association.update(RawDetectionFrame(1, 9.5, 240, 240, (box,)), 0.15)
    assert first[0].track_id == 1
    driver.generation += 1
    sim.frame(10, Person(1, 160), association=association)
    sim.frame(11, Person(1, 162), association=association)
    expected(sim, Figures(1, 0, 1, 1))


def test_tracker_fallback_midday_preserves_counts(stack: ExitStack, tmp_path: Path) -> None:
    sim = Simulation(tmp_path, stack)
    driver = sim.start(camera_request())
    sim.enter(0, 1)
    # Inject a BoT-SORT runtime error at the detector IO boundary; fallback selection and
    # the retry are the production path used by track_people.
    detector = YoloPersonTracker()
    detector.configure("balanced", "cpu", "botsort")
    model = Mock()
    model.predictor = SimpleNamespace(trackers=[object()])
    model.predict.side_effect = [RuntimeError("synthetic tracker failure"), []]
    with patch.object(detector, "_load_model", return_value=model):
        with patch.object(driver.manager._tracker, "track_people", detector.track_people):
            sim.frame(10)
    assert detector.effective_tracker == "bytetrack"
    assert model.predict.call_count == 2
    sim.enter(20, 2)
    expected(sim, Figures(2, 0, 2, 2))


def test_detector_runtime_fallback_midday_preserves_counts(
    stack: ExitStack, tmp_path: Path
) -> None:
    sim = Simulation(tmp_path, stack)
    driver = sim.start(camera_request())
    sim.enter(0, 1)
    with _detector(
        ["yolo11n.pt", "yolo11n_480_openvino_model"],
        fails=lambda _profile, runtime: runtime == "openvino",
    ) as (detector, attempts):
        detector.configure("emergency", "openvino")
        detector.warmup()
        assert attempts == [("emergency", "openvino"), ("emergency", "cpu")]
        with patch.object(detector, "_track_with_config", return_value=(None, None)):
            with patch.object(driver.manager._tracker, "track_people", detector.track_people):
                sim.frame(10)
    sim.enter(20, 2)
    expected(sim, Figures(2, 0, 2, 2))


def test_manila_midnight_uses_capture_wall_time(stack: ExitStack, tmp_path: Path) -> None:
    start = datetime(2026, 1, 15, 15, 59, 57, tzinfo=UTC)
    sim = Simulation(tmp_path, stack, clock=ReplayClock(wall_start=start))
    sim.start(camera_request())
    sim.frame(0, Person(1, 80))
    sim.frame(2, Person(1, 160), processing_delay=2.5)
    sim.frame(3.5, Person(2, 80), processing_delay=2)
    sim.frame(4, Person(2, 160), processing_delay=2)
    assert sim.figures(wall=start + timedelta(seconds=2)) == Figures(1, 0, 1, 1)
    assert sim.figures(wall=start + timedelta(seconds=4)) == Figures(1, 0, 1, 1)


def test_restart_reloads_the_same_day_gallery(stack: ExitStack, tmp_path: Path) -> None:
    sim = Simulation(tmp_path, stack)
    driver = sim.start(camera_request(reid_mode="fast"))
    sim.enter(0, 1)
    settle_doorway(driver, 10)
    driver.manager.close()
    # A new registry forces reloading the previously written synthetic gallery.
    sim.registry = type(sim.registry)(str(tmp_path), "synthetic")
    sim.start(camera_request(reid_mode="fast"))
    sim.enter(60, 1)
    expected(sim, Figures(2, 0, 2, 1))


def test_same_day_backup_restore_carries_balance(stack: ExitStack, tmp_path: Path) -> None:
    sim = Simulation(tmp_path, stack)
    driver = sim.start(camera_request())
    sim.enter(0, 1)
    wall = sim.clock.wall_now()
    sim.figures(wall=wall)
    backup = export_local_backup(sim.registry.database, wall)
    driver.manager.close()
    restored = Simulation(tmp_path / "restored", stack, clock=sim.clock)
    restore_local_backup(
        restored.registry.database,
        expected_revision=None,
        server_revision=1,
        days=backup["days"],
        drafts=backup["drafts"],
        doorway_checkpoint=backup["doorway_checkpoint"],
        now=wall,
    )
    restored.start(camera_request())
    restored.enter(60, 2)
    expected(restored, Figures(2, 0, 2, 2))


def test_fast_budget_and_full_quality_queue_keep_movement_and_presence(
    stack: ExitStack, tmp_path: Path
) -> None:
    sim = Simulation(tmp_path, stack, width=560, height=280)
    driver = sim.start(camera_request(area=True, reid_mode="quality"), queue="live", fps=12)
    for n in range(66):
        sim.frame(n / 12, *_group(12))
    expected(sim, Figures(0, 0, 12, 12))
    outcomes_by_head = driver.manager.reid_outcomes()
    assert outcomes_by_head["fast"]["budget_deferred"] > 0
    assert outcomes_by_head["fast"]["full_queue_drop"] == 0
    assert outcomes_by_head["quality"]["full_queue_drop"] > 0
    for outcomes in outcomes_by_head.values():
        assert outcomes["accepted"] > 0
        assert outcomes["samples_recorded"] > 0


@pytest.mark.parametrize("queue", ["sync", "live"])
def test_doorway_replay_matches_live_through_appearance_events_and_gates(
    queue: ReIdQueueMode,
    tmp_path: Path,
) -> None:
    cfg = camera_request(
        reid_mode="fast",
        paired_line_max_gap_seconds=1.5,
        roi={"left": 0, "top": 0, "width": 1, "height": 0.64},
    )
    sequence = [
        (
            0.0,
            0.0,
            Person(1, 80, y=70),
            Person(2, 80, y=200),
            Person(3, 80, y=120, confidence=0.25),
            Person(4, 80, confidence=0.06),
        ),
        (
            0.5,
            0.0,
            Person(1, 120, y=70),
            Person(2, 120, y=200),
            Person(3, 120, y=120, confidence=0.25),
            Person(4, 120, confidence=0.06),
        ),
        (0.75, 3.0, None, None, None, None),
        (
            1.0,
            3.0,
            Person(1, 160, y=70),
            Person(2, 160, y=200),
            Person(3, 160, y=120, confidence=0.25),
            Person(4, 160, confidence=0.06),
        ),
    ]

    def run(replay: bool) -> tuple[Figures, list[list[int]], float | None, list[str]]:
        with ExitStack() as stack:
            sim = Simulation(tmp_path / str(replay), stack)
            driver = sim.start(cfg, queue=queue)
            manager = driver.manager
            # Inject actual worker results at the no-box frame. Live applies both an
            # appearance remap and a swap, but counting owns a different resolver.
            original_poll = driver.workers[0].poll
            embedding = np.array([1.0, 0.0], dtype=np.float32)

            def poll(session_id: int) -> list[ReIdResult]:
                ready = original_poll(session_id)
                if sim.clock.now == sim.clock.start + 3.75:
                    return [
                        ReIdResult(
                            session_id,
                            1,
                            1,
                            embedding,
                            1.0,
                            sim.clock.now,
                            sim.clock.now,
                            manager._reid_generation(driver.session),
                        ),
                        ReIdResult(
                            session_id,
                            2,
                            2,
                            embedding,
                            1.0,
                            sim.clock.now,
                            sim.clock.now,
                            manager._reid_generation(driver.session),
                        ),
                    ]
                return ready

            def resolve(source: int, track: int, *_: object, **__: object) -> EmbeddingResolution:
                if sim.clock.now != sim.clock.start + 3.75:
                    return EmbeddingResolution(track_id=track)
                if source == 1:
                    return EmbeddingResolution(track_id=2, remap_from=1, remap_to=2)
                return EmbeddingResolution(track_id=2, swapped=True, swap_from=1, swap_to=2)

            applied: list[EmbeddingResolution] = []
            apply = manager._apply_identity_resolution

            def record_resolution(resolution: EmbeddingResolution) -> None:
                applied.append(resolution)
                apply(resolution)

            motion = manager._identity_resolver.resolve

            def remapped_tracks(*args: Any, **kwargs: Any) -> list[ResolvedTrack]:
                tracks = motion(*args, **kwargs)
                if sim.clock.now == sim.clock.start + 4:
                    return [replace(track, track_id=track.track_id + 10) for track in tracks]
                return tracks

            observed: list[list[int]] = []
            with (
                patch.object(manager._identity_resolver, "resolve", remapped_tracks),
                patch.object(driver.workers[0], "poll", poll),
                patch.object(manager._identity_resolver, "record_embedding", side_effect=resolve),
                patch.object(manager, "_apply_identity_resolution", record_resolution),
            ):
                image = np.zeros((240, 240, 3), dtype=np.uint8)
                for t, delay, *people in sequence:
                    assert isinstance(t, float) and isinstance(delay, float)
                    tracks = [person.track() for person in people if isinstance(person, Person)]
                    if replay:
                        display = driver.push(t, image, tracks, processing_delay=delay)
                    else:
                        at = sim.clock.start + t
                        sim.clock.now = at + delay
                        for worker in driver.workers:
                            worker.advance(sim.clock.now)
                        source_ids = [track for track in tracks if track.confidence >= 0.08]
                        with patch.object(
                            manager._tracker, "track_people", return_value=source_ids
                        ):
                            display = manager._detect_and_count(
                                driver.session,
                                image,
                                cfg.tracking_confidence,
                                cfg.counting_confidence,
                                observed_at=at,
                                observed_wall=sim.clock.wall_at(at),
                            )
                    observed.append([track.source_track_id for track in display])
            assert sum(item.remap_from is not None for item in applied) == 1
            assert sum(item.swapped for item in applied) == 1
            assert manager._counter.frame_index == 4
            with sim.registry.database.connection() as db:
                stamps = [
                    row[0] for row in db.execute("select first_at from establishment_observations")
                ]
            return (
                sim.figures(wall=sim.clock.wall_now()),
                observed,
                manager._counter.current_time,
                stamps,
            )

    live = run(False)
    assert run(True) == live
    assert live == (
        # The run ends while its one entry is still being identified: no visitor counted yet.
        Figures(1, 0, 1, 0),
        [[1, 2], [1, 2], [], [1, 2]],
        1001.0,
        ["2026-01-15T02:00:01+00:00"],
    )
