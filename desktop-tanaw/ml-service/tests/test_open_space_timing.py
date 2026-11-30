"""Open Space timing through the live manager, daily ledger, and report reads."""

from collections.abc import Iterator
from contextlib import ExitStack
from datetime import UTC, datetime, timedelta
from itertools import pairwise
from pathlib import Path
from typing import Any
from unittest.mock import patch

import numpy as np
import pytest

from app.camera.camera_manager import CameraProcessingManager
from app.evaluation.live_replay import ReplayClock
from app.evaluation.scenarios import Person, Simulation, camera_request
from app.identity.models import VisitorDecision
from app.reid.async_worker import ReIdGeneration, ReIdResult
from app.storage.repositories.establishment_repository import day_bounds

INSIDE = Person(1, 100)
OUTSIDE = Person(1, 40)
ZONE = {
    "polygon": [{"x": x, "y": y} for x, y in ((0.25, 0.2), (0.75, 0.2), (0.75, 0.8), (0.25, 0.8))]
}
MIDNIGHT = datetime(2026, 1, 15, 16, tzinfo=UTC)
BEFORE = "2026-01-15"
AFTER = "2026-01-16"


@pytest.fixture
def stack() -> Iterator[ExitStack]:
    with ExitStack() as resources:
        yield resources


def setup_area(
    tmp_path: Path, stack: ExitStack, *, wall: datetime | None = None, reid_mode: str = "fast"
) -> tuple[Simulation, CameraProcessingManager]:
    clock = ReplayClock(wall_start=wall) if wall is not None else ReplayClock()
    sim = Simulation(tmp_path, stack, clock=clock)
    driver = sim.start(camera_request(area=True, reid_mode=reid_mode, open_space=ZONE))
    manager = driver.manager
    stack.enter_context(
        patch.object(manager._reidentifier, "status", return_value={"reid_model_ready": True})
    )
    return sim, manager


def state(manager: CameraProcessingManager) -> dict[str, Any]:
    snapshot = manager.area_state()
    assert snapshot is not None
    return snapshot


def observations(sim: Simulation) -> list[dict[str, Any]]:
    with sim.registry.database.connection() as db:
        rows = db.execute(
            "select * from establishment_observations order by business_date,first_at"
        ).fetchall()
    return [dict(row) for row in rows]


def daily_unique(sim: Simulation, day: str) -> int:
    start, end = (datetime.fromisoformat(value) for value in day_bounds(day))
    return int(sim.registry.repository.summary(start, end)["unique_count"] or 0)


def test_slow_live_frames_keep_one_visit_at_grace_boundary(
    tmp_path: Path, stack: ExitStack
) -> None:
    sim, manager = setup_area(tmp_path, stack)
    for t in (0, 2.5, 5):
        sim.frame(t, INSIDE)
    [visit] = state(manager)["active_visits"]
    assert visit["qualified"]

    sim.frame(7.5)
    assert state(manager)["presence"] == 1
    assert state(manager)["observed_track_ids"] == []
    sim.frame(10, INSIDE)  # Five seconds exactly since the last sighting.
    [resumed] = state(manager)["active_visits"]
    assert resumed["visit_id"] == visit["visit_id"]
    assert resumed["uncertain_gap_count"] == 1


def test_one_miss_next_to_live_four_camera_jitter_keeps_one_visit(
    tmp_path: Path, stack: ExitStack
) -> None:
    sim, manager = setup_area(tmp_path, stack, reid_mode="off")
    for t in range(6):
        sim.frame(t, INSIDE)
    [visit] = state(manager)["active_visits"]
    tracker = manager._area_tracker
    assert tracker is not None

    # Live four-camera runs reach roughly 2.5 s, with a p95 near 1.75 s.
    sim.frame(7.4)
    assert tracker.grace_seconds == 2
    assert state(manager)["presence"] == 1
    assert state(manager)["active_visits"] == [visit]
    sim.clock.now = sim.clock.start + 8.75
    assert state(manager)["presence"] == 1
    sim.clock.now = sim.clock.start + 9
    assert state(manager)["presence"] == 0
    assert state(manager)["available"]

    sim.frame(9.15, INSIDE)
    [resumed] = state(manager)["active_visits"]
    assert resumed["visit_id"] == visit["visit_id"]
    assert resumed["uncertain_gap_count"] == 1
    assert len(observations(sim)) == 1


def test_brief_hold_adds_no_dwell_scheduling_or_co_visibility(
    tmp_path: Path, stack: ExitStack
) -> None:
    sim, manager = setup_area(tmp_path, stack)
    with patch.object(
        manager, "_admit_track_embeddings", wraps=manager._admit_track_embeddings
    ) as schedule:
        for t in (0, 0.25, 0.5, 0.75, 1):
            sim.frame(t, INSIDE)
        before = schedule.call_count
        sim.frame(1.25)
        [held] = state(manager)["active_visits"]
        assert state(manager)["presence"] == 1
        assert held["estimated_dwell_ms"] == 1000
        assert held["observation_count"] == 5
        assert not held["qualified"]
        assert schedule.call_count == before
        assert sim.registry._present_tracks[1][1] == set()
        with sim.registry.database.connection() as db:
            assert (
                db.execute(
                    "select presence from area_presence_intervals order by interval_id desc limit 1"
                ).fetchone()[0]
                == 0
            )

        # A second analysed miss ends the hold even before the wall-clock cap.
        sim.clock.now = sim.clock.start + 1.5
        assert state(manager)["presence"] == 1
        sim.frame(1.5)
        assert state(manager)["presence"] == 0
        assert state(manager)["temporarily_missing"] == 1
        assert state(manager)["active_visits"] == [held]
    assert not any(row["qualified"] for row in observations(sim))


def test_zone_stays_available_between_delayed_five_fps_publications(
    tmp_path: Path, stack: ExitStack
) -> None:
    sim, manager = setup_area(tmp_path, stack, reid_mode="off")
    for index in range(10):
        at = index * 0.2
        sim.frame(at, INSIDE, processing_delay=0.225)
        sim.clock.now = sim.clock.start + at + 0.415
        assert state(manager)["available"]
        manager._tick_area(sim.clock.now)
        assert state(manager)["available"]
    assert state(manager)["presence"] == 1
    assert sim.registry._present_tracks[1][1]


def test_zone_stays_available_between_jittery_four_camera_publications(
    tmp_path: Path, stack: ExitStack
) -> None:
    sim, manager = setup_area(tmp_path, stack, reid_mode="off")
    delay = 0.9
    captures = (0, 1, 1.9, 3.65, 4.05, 6.55, 7.55, 9.3, 10.3, 12.8)
    for capture, next_capture in pairwise(captures):
        sim.frame(capture, INSIDE, processing_delay=delay)
        # Poll just before the next publication, including the slowest intervals.
        sim.clock.now = sim.clock.start + next_capture + delay - 0.001
        manager._tick_area(sim.clock.now)
        snapshot = state(manager)
        assert snapshot["available"]
        observed = sim.clock.wall_at(sim.clock.start + capture).isoformat()
        assert snapshot["observed_at"] == snapshot["last_observed_at"] == observed
    assert state(manager)["presence"] == 1
    assert sim.registry._present_tracks[1][1]


@pytest.mark.parametrize(("interval", "delay", "grace"), [(0.2, 0.9, 2), (2.6, 0, 5)])
def test_stalled_zone_becomes_unavailable_at_publication_deadline(
    tmp_path: Path, stack: ExitStack, interval: float, delay: float, grace: float
) -> None:
    sim, manager = setup_area(tmp_path, stack, reid_mode="off")
    last_frame = 6 * interval
    for index in range(7):
        sim.frame(index * interval, INSIDE, processing_delay=delay)
    tracker = manager._area_tracker
    assert tracker is not None
    assert tracker.grace_seconds == grace
    stalled_at = (sim.clock.start + last_frame + delay) + grace
    sim.clock.now = stalled_at - 0.001
    manager._tick_area(sim.clock.now)
    assert (state(manager)["available"], state(manager)["presence"]) == (True, 1)
    sim.clock.now = stalled_at
    assert (state(manager)["available"], state(manager)["presence"]) == (False, None)
    manager._tick_area(sim.clock.now)
    assert not tracker.available
    assert sim.registry._present_tracks[1][1] == set()
    assert len(state(manager)["active_visits"]) == 1
    sim.clock.now = sim.clock.start + last_frame + 5.001
    manager._tick_area(sim.clock.now)
    assert state(manager)["active_visits"] == []


def test_outside_is_immediate_then_observed_reentry_starts_a_visit(
    tmp_path: Path, stack: ExitStack
) -> None:
    sim, manager = setup_area(tmp_path, stack)
    for t in (0, 1, 2):
        sim.frame(t, INSIDE)
    [visit] = state(manager)["active_visits"]
    sim.frame(3, OUTSIDE)
    assert (state(manager)["presence"], state(manager)["temporarily_missing"]) == (0, 0)
    sim.frame(3.25)
    assert state(manager)["presence"] == 0
    sim.frame(4, OUTSIDE)
    assert state(manager)["active_visits"] == []
    sim.frame(5, INSIDE)
    sim.frame(6, INSIDE)
    [new] = state(manager)["active_visits"]
    assert new["visit_id"] != visit["visit_id"]
    assert new["arrival_observed"]
    assert new["estimated_dwell_ms"] == 1000


def test_a_track_missing_past_grace_starts_new_dwell_on_its_return(
    tmp_path: Path, stack: ExitStack
) -> None:
    sim, manager = setup_area(tmp_path, stack, reid_mode="off")
    for t in (0, 0.5, 1, 1.5, 2):
        sim.frame(t, INSIDE)
    [previous] = state(manager)["active_visits"]
    for t in (2.5, 3, 3.5, 4):
        sim.frame(t)
    assert state(manager)["active_visits"] == [previous]
    sim.frame(4.125, INSIDE)
    assert state(manager)["active_visits"] == []
    sim.frame(5.125, INSIDE)
    [current] = state(manager)["active_visits"]
    assert current["visit_id"] != previous["visit_id"]
    assert current["estimated_dwell_ms"] == 1000


def test_a_slow_frame_without_analysed_misses_keeps_the_visit(
    tmp_path: Path, stack: ExitStack
) -> None:
    sim, manager = setup_area(tmp_path, stack, reid_mode="off")
    for t in (0, 0.5, 1, 1.5):
        sim.frame(t, INSIDE)
    [previous_track] = sim.frame(2, INSIDE)
    before = state(manager)
    [previous] = before["active_visits"]

    [returning_track] = sim.frame(4.5, INSIDE)
    assert returning_track.track_id == previous_track.track_id
    assert state(manager)["presence"] == 1
    [current] = state(manager)["active_visits"]
    assert state(manager)["run_id"] == before["run_id"]
    assert current["visit_id"] == previous["visit_id"]
    tracker = manager._area_tracker
    assert tracker is not None
    assert tracker.grace_seconds == 2


@pytest.mark.parametrize("reconnect", [False, True], ids=["over-cap", "reconnect"])
def test_reused_source_cannot_restore_old_visit_or_appearance(
    tmp_path: Path, stack: ExitStack, reconnect: bool
) -> None:
    sim, manager = setup_area(tmp_path, stack)
    for t in (0, 1, 2):
        [previous] = sim.frame(t, INSIDE)
    before = state(manager)
    driver = sim.cameras[1]
    prior_generation = ReIdGeneration(driver.generation, before["run_id"])
    if reconnect:
        driver.generation += 1
        with manager._lock:
            manager._invalidate_stream_frames_locked()
        assert state(manager)["presence"] is None
    at = 3 if reconnect else 7.25
    stale = ReIdResult(
        driver.session.session_id,
        previous.track_id,
        previous.source_track_id,
        np.array([1.0, 0.0]),
        0.9,
        sim.clock.start + 2,
        sim.clock.start + 2.1,
        prior_generation,
    )
    with patch.object(manager._reid_worker, "poll", return_value=[stale]):
        [current] = sim.frame(at, INSIDE)
        sim.frame(at + 0.25)
    assert current.source_track_id == previous.source_track_id
    assert current.track_id != previous.track_id
    assert state(manager)["run_id"] != before["run_id"]
    assert state(manager)["presence"] == 0
    assert manager._appearance_buffer.sample_count_for_track(current.track_id) == 0
    [old] = observations(sim)
    assert old["qualified"] and old["ended_at"] == before["active_visits"][0]["last_inside_at"]


@pytest.mark.parametrize("case", ["valid", "session", "source", "repeated_miss"])
def test_missing_frame_reid_requires_live_compatible_evidence(
    tmp_path: Path, stack: ExitStack, case: str
) -> None:
    sim, manager = setup_area(tmp_path, stack)
    for t in (0, 0.5, 1):
        [track] = sim.frame(t, INSIDE)
    driver = sim.cameras[1]
    if case == "repeated_miss":
        sim.frame(1.25)
    before = manager._appearance_buffer.sample_count_for_track(track.track_id)
    result = ReIdResult(
        driver.session.session_id + (case == "session"),
        track.track_id,
        track.source_track_id + (case == "source"),
        np.array([1.0, 0.0]),
        0.9,
        sim.clock.start + 1,
        sim.clock.start + 1.1,
        manager._reid_generation(driver.session),
    )
    with patch.object(manager._reid_worker, "poll", return_value=[result]):
        sim.frame(1.5)
    assert manager._appearance_buffer.sample_count_for_track(track.track_id) == before + (
        case == "valid"
    )


@pytest.mark.parametrize("completion_delay", [0.25, 3.0], ids=["on-time", "late"])
def test_missing_frame_reid_uses_completion_age(
    tmp_path: Path, stack: ExitStack, completion_delay: float
) -> None:
    sim, manager = setup_area(tmp_path, stack)
    sim.frame(0, INSIDE)
    [track] = sim.frame(2, INSIDE)
    sim.frame(4, INSIDE)
    before = manager._appearance_buffer.sample_count_for_track(track.track_id)
    requested_at = sim.clock.start + 2
    result = ReIdResult(
        sim.cameras[1].session.session_id,
        track.track_id,
        track.source_track_id,
        np.array([1.0, 0.0]),
        0.9,
        requested_at,
        requested_at + completion_delay,
        manager._reid_generation(sim.cameras[1].session),
    )
    with patch.object(manager._reid_worker, "poll", return_value=[result]):
        sim.frame(6)
    assert manager._appearance_buffer.sample_count_for_track(track.track_id) == before + (
        completion_delay < 1
    )


@pytest.mark.parametrize(
    "seconds_before", [1.5, 2.0, 3.5], ids=["qualifies-after", "qualifies-at", "qualifies-before"]
)
def test_visit_is_counted_on_both_days_and_matches_a_same_day_return(
    tmp_path: Path, stack: ExitStack, seconds_before: float
) -> None:
    sim, manager = setup_area(tmp_path, stack, wall=MIDNIGHT - timedelta(seconds=seconds_before))
    for t in range(7):
        sim.frame(t, INSIDE)
    [prior, today] = observations(sim)
    [visit] = state(manager)["active_visits"]
    assert state(manager)["presence"] == 1
    assert prior["observation_id"] == today["observation_id"] == visit["visit_id"]
    assert (prior["business_date"], today["business_date"]) == (BEFORE, AFTER)
    assert (prior["qualified"], today["qualified"]) == (1, 1)
    assert prior["last_at"] == (MIDNIGHT - timedelta(microseconds=1)).isoformat()
    assert today["first_at"] == MIDNIGHT.isoformat()
    assert (
        prior["visitor_id"] and today["visitor_id"] and prior["visitor_id"] != today["visitor_id"]
    )

    sim.frame(7, OUTSIDE)
    sim.frame(8, OUTSIDE)
    for t in range(16, 25):
        sim.frame(t, Person(2, 100))
    assert {row["visitor_id"] for row in observations(sim) if row["business_date"] == AFTER} == {
        today["visitor_id"]
    }
    assert state(manager)["unique_visitors_date"] == AFTER
    assert (
        daily_unique(sim, BEFORE)
        == daily_unique(sim, AFTER)
        == state(manager)["unique_visitors"]
        == 1
    )


@pytest.mark.parametrize("outside", [False, True], ids=["missing", "outside"])
def test_an_outside_or_missing_midnight_frame_cannot_start_a_day(
    tmp_path: Path, stack: ExitStack, outside: bool
) -> None:
    sim, manager = setup_area(tmp_path, stack, wall=MIDNIGHT - timedelta(seconds=2.5))
    for t in (0, 1, 2):
        sim.frame(t, INSIDE)
    sim.frame(3, *((OUTSIDE,) if outside else ()))
    assert state(manager)["presence"] == (0 if outside else 1)
    [prior] = observations(sim)
    assert prior["business_date"] == BEFORE
    assert daily_unique(sim, AFTER) == 0

    if outside:
        sim.frame(4, OUTSIDE)
        assert {row["business_date"] for row in observations(sim)} == {BEFORE}
    else:
        sim.frame(4, INSIDE)
        [prior, today] = observations(sim)
        assert prior["last_at"] == (MIDNIGHT - timedelta(seconds=0.5)).isoformat()
        assert today["first_at"] == (MIDNIGHT + timedelta(seconds=1.5)).isoformat()
        assert prior["observation_id"] == today["observation_id"]


def test_midnight_qualification_retries_all_days_together(tmp_path: Path, stack: ExitStack) -> None:
    sim, manager = setup_area(tmp_path, stack, wall=MIDNIGHT - timedelta(seconds=1.5))
    sim.frame(0, INSIDE)
    [track] = sim.frame(1, INSIDE)
    [prior] = observations(sim)
    assert prior["qualified"] == 0
    previous_signatures = manager._area_observed.copy()
    previous_checkpoint = manager._area_last_signature
    embedding = np.eye(1, 64, dtype=np.float32)[0]
    for frame in range(3):
        manager._appearance_buffer.record_sample(track.track_id, embedding, 0.9, frame)
    observe = sim.registry.observe

    def fail_second_day(**kwargs: Any) -> VisitorDecision:
        decision = observe(**kwargs)
        if kwargs["first_at"] >= MIDNIGHT:
            raise OSError("test checkpoint failure")
        return decision

    with (
        patch.object(sim.registry, "observe", side_effect=fail_second_day),
        pytest.raises(OSError, match="test checkpoint failure"),
    ):
        sim.frame(2, INSIDE)
    assert observations(sim) == [prior]
    assert manager._area_observed == previous_signatures
    assert manager._area_last_signature == previous_checkpoint
    with sim.registry.database.connection() as db:
        assert db.execute("select count(*) from visitor_identities").fetchone()[0] == 0
    manager._save_area(sim.clock.now)
    manager._save_area(sim.clock.now, force=True)
    prior, today = observations(sim)
    assert (prior["business_date"], today["business_date"]) == (BEFORE, AFTER)
    assert prior["qualified"] == today["qualified"] == 1
    assert (
        prior["visitor_id"] and today["visitor_id"] and prior["visitor_id"] != today["visitor_id"]
    )
    assert daily_unique(sim, BEFORE) == daily_unique(sim, AFTER) == 1


def test_continuing_visit_persists_three_dated_slices(tmp_path: Path, stack: ExitStack) -> None:
    # Generate two days of valid capture timestamps without running inference for each sample.
    sim, manager = setup_area(
        tmp_path, stack, wall=MIDNIGHT - timedelta(seconds=20), reid_mode="off"
    )
    tracker = manager._area_tracker
    assert tracker is not None
    end = 86_440
    for t in range(0, end, 5):
        tracker.update({1: (0.5, 0.5)}, sim.clock.start + t)
    sim.frame(end, INSIDE)
    dates = (BEFORE, AFTER, "2026-01-17")
    rows = observations(sim)
    assert tuple(row["business_date"] for row in rows) == dates
    assert len({row["observation_id"] for row in rows}) == 1
    assert all(daily_unique(sim, day) == 1 for day in dates)
    assert sim.registry.repository.camera_unique_count(1, dates[-1]) == 1


def test_midnight_qualification_respects_a_finalized_day(tmp_path: Path, stack: ExitStack) -> None:
    sim, manager = setup_area(tmp_path, stack, wall=MIDNIGHT - timedelta(seconds=1.5))
    sim.frame(0, INSIDE)
    sim.frame(1, INSIDE)
    assert daily_unique(sim, BEFORE) == 0
    with sim.registry.database.transaction() as db:
        db.execute(
            "update establishment_daily_summaries set finalized=1 where business_date=?", (BEFORE,)
        )
    sim.frame(2, INSIDE)
    assert [(row["business_date"], row["qualified"]) for row in observations(sim)] == [
        (BEFORE, 0),
        (AFTER, 1),
    ]
    assert daily_unique(sim, BEFORE) == 0
    assert daily_unique(sim, AFTER) == 1
    assert state(manager)["unique_visitors"] == 1


def test_checkpoint_does_not_recreate_retention_expired_observations(
    tmp_path: Path, stack: ExitStack
) -> None:
    sim, manager = setup_area(tmp_path, stack, reid_mode="off")
    for t in (0, 1, 2, 3):
        sim.frame(t, INSIDE)
    assert len(observations(sim)) == 1
    sim.clock.now += timedelta(days=31).total_seconds()
    sim.registry.repository.cleanup(sim.clock.wall_now())
    assert observations(sim) == []
    # A delayed checkpoint uses its original evidence day and the current retention window.
    manager._save_area(sim.clock.now, force=True)
    assert observations(sim) == []
