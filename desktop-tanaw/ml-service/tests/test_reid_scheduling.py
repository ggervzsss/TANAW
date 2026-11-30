"""Batch F controls using synthetic tracks and anonymous vectors."""

from collections import Counter
from contextlib import ExitStack
from dataclasses import replace
from datetime import UTC, datetime, timedelta
from pathlib import Path
from typing import Unpack
from unittest.mock import patch

import numpy as np
import pytest
from support.cameras import processing_session, track_result

from app.camera.camera_manager import CameraProcessingManager
from app.evaluation.live_replay import LiveReplay, ReplayClock
from app.evaluation.replay_queue import ReIdQueueMode, ReplayQueue
from app.evaluation.scenarios import Person, Simulation, camera_request
from app.identity.establishment_registry import EstablishmentRegistry
from app.identity.models import VisitorDecision
from app.reid import EmbeddingResult, ReIdGeneration, ReIdResult, TrackAppearanceBuffer
from app.reid.async_worker import ReIdTaskArguments

FAST = np.array([1.0, 0.0], dtype=np.float32)
QUALITY = np.array([1.0, 0.0, 0.0], dtype=np.float32)
ORTHOGONAL = np.array([0.0, 1.0], dtype=np.float32)
DAY = datetime(2026, 11, 25, 1, tzinfo=UTC)
PERSON = track_result(1, (25, 30, 65, 170))


@pytest.mark.parametrize("hz", [1, 5])
def test_appearance_pacing_is_capture_time_at_both_rates(hz: int) -> None:
    fast = TrackAppearanceBuffer()
    quality = TrackAppearanceBuffer(
        sample_interval_seconds=4,
        track_ttl_seconds=15,
        max_samples_per_track=2,
        stop_when_full=True,
    )
    taken: list[list[float]] = [[], []]
    for n in range(5 * hz):
        at = n / hz
        for buffer, times in zip((fast, quality), taken, strict=True):
            buffer.begin_frame(at)
            if buffer.should_sample(PERSON, 200, 200, at):
                buffer.mark_sample_requested(PERSON.track_id, at)
                # A late completion leaves the capture-time sampling interval unchanged.
                buffer.record_sample(PERSON.track_id, FAST, 1, at + 0.1, at + 0.18)
                times.append(at)
    assert taken[0] == ([0, 1, 2, 3, 4] if hz == 1 else [n / 5 for n in range(0, 25, 2)])
    assert taken[1] == [0, 4]
    fast.begin_frame(15)
    quality.begin_frame(15)
    assert fast.sample_count_for_track(1) == 0
    assert quality.sample_count_for_track(1) == 2
    quality.begin_frame(20)
    assert quality.sample_count_for_track(1) == 0


def test_crossing_priority_survives_an_ineligible_crop_and_a_rejected_request() -> None:
    buffer = TrackAppearanceBuffer()
    other = replace(PERSON, track_id=2)
    assert buffer.should_sample(other, 200, 200, 0)
    assert not buffer.should_sample(PERSON, 200, 200, 1, 0.5, evidence_needed=True)
    assert buffer.should_sample(PERSON, 200, 200, 2)
    assert buffer.should_sample(PERSON, 200, 200, 3)
    assert buffer.admission_priority(1) < buffer.admission_priority(2)
    buffer.mark_sample_requested(1, 3)
    buffer.record_sample(1, FAST, 1, 3, 3.2)
    assert buffer.should_sample(PERSON, 200, 200, 4)
    assert buffer.admission_priority(2) < buffer.admission_priority(1)


def test_fast_consensus_uses_three_quality_ranked_views_within_its_window() -> None:
    buffer = TrackAppearanceBuffer(
        max_samples_per_track=3, keep_first_samples=True, consensus_selection_seconds=5
    )
    small = replace(PERSON, bbox=(25, 50, 65, 130), confidence=0.6)
    larger = replace(small, bbox=(25, 40, 65, 150))
    confident = replace(larger, confidence=0.7)
    better = replace(PERSON, confidence=0.9)
    clipped = replace(better, bbox=(0, 0, 40, 170))
    for at, crop in enumerate((small, larger, confident)):
        buffer.record_sample(1, FAST, buffer.quality_score(crop, 240, 240), at)
    assert buffer.quality_score(small, 240, 240) < buffer.quality_score(larger, 240, 240)
    assert buffer.quality_score(larger, 240, 240) < buffer.quality_score(confident, 240, 240)
    assert buffer.quality_score(clipped, 240, 240) == 0
    buffer.record_sample(1, ORTHOGONAL, buffer.quality_score(better, 240, 240), 5, 5.3)
    assert [score for _, score in buffer.samples_for_track(1)] == [
        buffer.quality_score(crop, 240, 240) for crop in (better, confident, larger)
    ]

    best = replace(better, confidence=0.99)
    buffer.record_sample(1, ORTHOGONAL, buffer.quality_score(best, 240, 240), 5.1)
    kept = buffer.samples_for_track(1)
    assert len(kept) == 3
    np.testing.assert_array_equal(kept[0][0], ORTHOGONAL)
    np.testing.assert_array_equal(kept[1][0], FAST)
    assert kept[0][1] == buffer.quality_score(better, 240, 240)


@pytest.mark.parametrize("mode", ["sync", "live"])
def test_saturation_serves_crossing_then_oldest_unserved(
    tmp_path: Path, mode: ReIdQueueMode
) -> None:
    clock = ReplayClock()
    frame = np.zeros((200, 300, 3), dtype=np.uint8)
    order: list[tuple[int, bool]] = []
    with ExitStack() as stack:
        stack.enter_context(clock.activate())
        manager = CameraProcessingManager(str(tmp_path))
        stack.callback(manager.close)
        session = processing_session(1, reid_mode="quality")
        driver = LiveReplay(
            manager,
            session.config,
            clock,
            processing_fps=1,
            queue_mode=mode,
            stack=stack,
            fake_embedding=lambda _: EmbeddingResult(FAST, 0),
        )
        # Use one waiting slot per head so two of three submissions saturate the bounded queue.
        workers = tuple(
            ReplayQueue(
                model,
                capacity=1 if mode == "live" else 0,
                latency=0.1 if mode == "live" else 0,
                clock=clock.monotonic,
            )
            for model in (manager._reidentifier, manager._quality_reidentifier)
        )
        manager._reid_worker, manager._quality_reid_worker = workers  # type: ignore[assignment]
        for worker, buffer in zip(
            workers, (manager._appearance_buffer, manager._quality_appearance_buffer), strict=True
        ):
            stack.callback(worker.close)
            worker.begin_session(driver.session.session_id)
            cached = replace(PERSON, track_id=2)
            assert buffer.should_sample(cached, 300, 200, clock.now - 1)

        people = [replace(PERSON, track_id=track_id) for track_id in (1, 2, 3)]
        tracks = manager._identity_resolver.resolve(people, clock.now, 300, 200)

        def record_submit(worker: ReplayQueue) -> None:
            submit = worker.submit

            def observed_submit(**kwargs: Unpack[ReIdTaskArguments]) -> bool:
                accepted = submit(**kwargs)
                order.append((kwargs["track_id"], accepted))
                return accepted

            stack.enter_context(patch.object(worker, "submit", observed_submit))

        for worker in workers:
            record_submit(worker)
        manager._admit_track_embeddings(
            driver.session,
            frame,
            tracks,
            {3},
            clock.now,
            {},
            prequalification={1, 2},
        )
        initial = [(3, True), (2, True), (1, mode == "sync")]
        assert order == initial * 2
        assert all(worker.outcomes()["full_queue_drop"] == (mode == "live") for worker in workers)

        if mode == "live":
            clock.now += 1
            for worker in workers:
                worker.advance(clock.now)
            manager._doorway_physical_ids = {track.source_track_id for track in tracks}
            manager._apply_reid_results(driver.session, clock.now)
            order.clear()
            manager._admit_track_embeddings(
                driver.session, frame, tracks, {3}, clock.now, {}, prequalification={1, 2}
            )
            assert order == [(1, True), (1, True)]
            assert manager.reid_outcomes()["fast"]["budget_deferred"] == 1


@pytest.mark.parametrize("mode", ["sync", "live"])
def test_fast_admission_fills_consensus_then_rearms_for_a_crossing_and_refresh(
    tmp_path: Path, mode: ReIdQueueMode
) -> None:
    with ExitStack() as stack:
        sim = Simulation(tmp_path, stack)
        driver = sim.start(camera_request(reid_mode="fast"), queue=mode, fps=1)
        manager = driver.manager
        person = Person(1, 100)
        # No entry, no fast evidence.
        [track] = sim.frame(0, person)
        assert driver.workers[0].outcomes()["accepted"] == 0

        def admit(at: float) -> None:
            [display] = sim.frame(at, person)
            [resolved] = manager._identity_resolver.resolve(
                [replace(person.track(), track_id=display.track_id)],
                driver.clock.now,
                sim.width,
                sim.height,
            )
            image = np.ones((sim.height, sim.width, 3), dtype=np.uint8)
            manager._admit_track_embeddings(
                driver.session, image, [resolved], {track.track_id}, driver.clock.now, {}
            )

        for at in range(1, 7):
            admit(at)
        assert driver.workers[0].outcomes()["accepted"] == 3
        assert manager._appearance_buffer.sample_count_for_track(track.track_id) == 3
        initial = manager._appearance_buffer.embedding_for_track(track.track_id)

        manager._appearance_buffer.request_refresh(track.track_id, driver.clock.now + 1)
        admit(7)
        admit(8)
        assert driver.workers[0].outcomes()["accepted"] == 4
        for at in range(9, 18):
            sim.frame(at, person)
        assert driver.workers[0].outcomes()["accepted"] == 5
        sim.frame(18, person)
        np.testing.assert_array_equal(
            initial, manager._appearance_buffer.embedding_for_track(track.track_id)
        )
        assert driver.workers[0].outcomes()["accepted"] == 5


@pytest.mark.parametrize("mode", ["sync", "live"])
def test_fast_camera_budget_limits_saturated_work_with_priority(
    tmp_path: Path, mode: ReIdQueueMode
) -> None:
    with ExitStack() as stack:
        sim = Simulation(tmp_path, stack, width=1000)
        driver = sim.start(camera_request(reid_mode="fast"), queue=mode, fps=5)
        manager, worker = driver.manager, driver.workers[0]
        people = [Person(track_id, 60 * track_id) for track_id in range(1, 13)]
        image = np.ones((sim.height, sim.width, 3), dtype=np.uint8)
        order: list[int] = []
        submit = worker.submit

        def record(**kwargs: Unpack[ReIdTaskArguments]) -> bool:
            order.append(kwargs["track_id"])
            return submit(**kwargs)

        with patch.object(worker, "submit", record):
            for frame in range(11):
                at = driver.clock.start + frame / 5
                driver.clock.now = at
                tracks = manager._identity_resolver.resolve(
                    [person.track() for person in people], at, sim.width, sim.height
                )
                worker.advance(at)
                manager._doorway_physical_ids = {track.source_track_id for track in tracks}
                manager._apply_reid_results(driver.session, at)
                manager._admit_track_embeddings(
                    driver.session,
                    image,
                    tracks,
                    {12},
                    at,
                    {},
                    prequalification=set(range(1, 12)),
                )
        assert order == [12, 1, 2, 3, 4]
        assert manager.reid_outcomes()["fast"]["budget_deferred"] > 0
        assert worker.outcomes()["full_queue_drop"] == 0


def test_bounded_area_banks_first_view_before_qualification(tmp_path: Path) -> None:
    with ExitStack() as stack:
        sim = Simulation(tmp_path, stack, width=420)
        driver = sim.start(camera_request(area=True, reid_mode="fast"), queue="live", fps=5)
        others = [Person(1, 100), Person(2, 200, appearance=2)]
        target = Person(3, 300, appearance=3)
        for frame in range(17):
            at = frame / 5
            if at < 0.4 or at > 2.6:
                sim.frame(at, *others)
            else:
                # The visit qualifies, but the last clean crop is before qualification.
                sim.frame(at, *others, replace(target, confidence=0.9 if 1.4 <= at <= 1.8 else 0.4))
        driver.finish()
        with sim.registry.database.connection() as db:
            row = db.execute(
                "select qualified, identity_confidence from establishment_observations "
                "where track_key like '%:3'"
            ).fetchone()
        assert row is not None
        assert tuple(row) == (1, "high")


@pytest.mark.parametrize("mode", ["sync", "live"])
def test_doorway_pending_pair_banks_three_views_until_entry(
    tmp_path: Path, mode: ReIdQueueMode
) -> None:
    with ExitStack() as stack:
        sim = Simulation(tmp_path, stack)
        driver = sim.start(camera_request(reid_mode="fast"), queue=mode, fps=5)
        manager = driver.manager
        stack.enter_context(
            patch.object(manager._counter, "in_entry_approach_band", return_value=False)
        )
        speculative_resolve = stack.enter_context(
            patch.object(
                manager._identity_resolver,
                "record_embedding",
                wraps=manager._identity_resolver.record_embedding,
            )
        )
        for at, x in ((0, 64), (0.4, 83)):
            sim.frame(at, Person(1, x))
        assert not manager._doorway_banks
        assert driver.workers[0].outcomes()["accepted"] == 0

        for at, x in ((0.8, 105), (1.2, 112), (1.6, 119), (2, 126), (2.4, 130)):
            sim.frame(at, Person(1, x))
        [bank] = manager._doorway_banks.values()
        assert bank.sequence_frame is not None
        assert len(bank.samples) == 3
        assert driver.workers[0].outcomes()["accepted"] == 3
        assert manager.reid_outcomes()["fast"]["budget_deferred"] == 1
        assert manager._appearance_buffer.sample_count_for_track(1) == 0
        speculative_resolve.assert_not_called()
        with sim.registry.database.connection() as db:
            assert db.execute("select count(*) from visitor_identities").fetchone()[0] == 0
            assert db.execute("select count(*) from establishment_observations").fetchone()[0] == 0

        [track] = sim.frame(2.8, Person(1, 155))
        assert track.direction == "entry"
        assert not manager._doorway_banks
        assert manager._appearance_buffer.sample_count_for_track(track.track_id) == 3
        assert not manager._pending_entry_events


@pytest.mark.parametrize("release", ["expiry", "suppressed_entry"])
def test_doorway_unclaimed_bank_never_reaches_identity_evidence(
    tmp_path: Path, release: str
) -> None:
    with ExitStack() as stack:
        sim = Simulation(tmp_path, stack)
        driver = sim.start(
            camera_request(reid_mode="fast", paired_line_max_gap_seconds=1), queue="live", fps=5
        )
        manager = driver.manager
        stack.enter_context(
            patch.object(manager._counter, "in_entry_approach_band", return_value=False)
        )
        for at, x in ((0, 73), (0.4, 105), (0.8, 115)):
            sim.frame(at, Person(1, x))
        [(key, bank)] = manager._doorway_banks.items()
        assert len(bank.samples) == 1
        if release == "suppressed_entry":
            manager._counter.tracks[key].last_counted_direction = "entry"
            [track] = sim.frame(1, Person(1, 155))
            assert track.direction is None
        sim.frame(1.5, Person(1, 138))
        assert not manager._doorway_banks
        assert manager._appearance_buffer.sample_count_for_track(1) == 0
        assert manager.reid_outcomes()["fast"]["stale_bank_released"] == (release == "expiry")
        with sim.registry.database.connection() as db:
            assert db.execute("select count(*) from visitor_identities").fetchone()[0] == 0


def test_single_wire_banks_near_both_sides_of_the_wire(tmp_path: Path) -> None:
    with ExitStack() as stack:
        sim = Simulation(tmp_path, stack)
        driver = sim.start(
            camera_request(reid_mode="fast", entry_line=None, exit_line=None),
            fps=5,
        )
        for at in (0, 0.4):
            sim.frame(at, Person(1, 90), Person(2, 150, appearance=2), Person(3, 210, appearance=3))
        assert set(driver.manager._doorway_banks) == {1, 2}


def test_single_wire_entry_consumes_evidence_retained_during_reversal(tmp_path: Path) -> None:
    with ExitStack() as stack:
        sim = Simulation(tmp_path, stack)
        driver = sim.start(
            camera_request(reid_mode="fast", entry_line=None, exit_line=None),
            queue="live",
            fps=5,
        )
        manager = driver.manager
        sim.frame(0, Person(1, 140))
        sim.frame(0.4, Person(1, 130))
        [exiting] = sim.frame(0.8, Person(1, 108))
        assert exiting.direction == "exit"
        [bank] = manager._doorway_banks.values()
        assert len(bank.samples) == 2
        assert manager._appearance_buffer.sample_count_for_track(exiting.track_id) == 0

        [entering] = sim.frame(1.2, Person(1, 136))
        assert entering.direction == "entry"
        assert not manager._doorway_banks
        assert manager._appearance_buffer.sample_count_for_track(entering.track_id) == 2


@pytest.mark.parametrize("mismatch", ["session", "stream", "run", "source", "none"])
def test_reid_requires_the_original_generation(tmp_path: Path, mismatch: str) -> None:
    clock = ReplayClock()
    with ExitStack() as stack:
        stack.enter_context(clock.activate())
        manager = CameraProcessingManager(str(tmp_path))
        stack.callback(manager.close)
        session = processing_session(1)
        manager._active_session = session
        manager._reid_outcomes = Counter()
        manager._stream_generation = 2
        manager._doorway_physical_ids = {PERSON.track_id, PERSON.track_id + 1}
        [track] = manager._identity_resolver.resolve([PERSON], clock.now, 200, 200)
        result = ReIdResult(
            session.session_id + (mismatch == "session"),
            track.track_id,
            track.source_track_id + (mismatch == "source"),
            FAST,
            1,
            clock.now - 0.5,
            clock.now - 0.25,
            ReIdGeneration(2 - (mismatch == "stream"), "other" if mismatch == "run" else None),
        )
        with patch.object(manager._reid_worker, "poll", return_value=[result]):
            manager._apply_reid_results(session, clock.now)
        assert manager._appearance_buffer.sample_count_for_track(track.track_id) == (
            mismatch == "none"
        )
        counters = manager.reid_outcomes()["fast"]
        assert counters["stale"] == (mismatch != "none")
        assert counters["stale_generation"] == (mismatch in {"stream", "run"})
        assert counters["stale_source_changed"] == (mismatch == "source")


def observe(
    registry: EstablishmentRegistry,
    key: str,
    seconds: int,
    *,
    fast: np.ndarray | None = None,
    quality: np.ndarray | None = None,
) -> VisitorDecision:
    at = DAY + timedelta(seconds=seconds)
    return registry.observe(
        observation_id=key,
        camera_id=1,
        track_key=key,
        analysis_mode="entrance_exit",
        kind="entry",
        qualified=True,
        first_at=at,
        observed_at=at,
        embedding=fast,
        model_name="fast-test",
        quality_embedding=quality,
        quality_model_name="quality-test",
    )


@pytest.mark.parametrize("restart", [False, True])
def test_quality_consensus_reuses_same_visitor_when_fast_arrives(
    tmp_path: Path, restart: bool
) -> None:
    registry = EstablishmentRegistry(str(tmp_path), "park")
    original = observe(registry, "first", 0, fast=FAST, quality=QUALITY)
    assert original.visitor_id is not None
    if restart:
        registry = EstablishmentRegistry(str(tmp_path), "park")
    repeated = observe(registry, "repeat", 45, quality=QUALITY)
    assert repeated.reid_decision == "matched_existing_quality_only"
    assert repeated.visitor_id == original.visitor_id
    if restart:
        registry = EstablishmentRegistry(str(tmp_path), "park")

    # A later fast view has no independent match. The durable physical-track
    # binding keeps it on the visitor already matched by quality consensus.
    registry.refresh_track(
        camera_id=1,
        track_key="repeat",
        observed_at=DAY + timedelta(seconds=46),
        embedding=ORTHOGONAL,
        model_name="fast-test",
        quality_model_name="quality-test",
    )
    registry.finalize_pending(DAY + timedelta(seconds=70))
    with registry.database.connection() as db:
        rows = db.execute(
            "select visitor_id, identity_confidence from establishment_observations order by first_at"
        ).fetchall()
    assert [tuple(row) for row in rows] == [(original.visitor_id, "high")] * 2


def test_quality_consensus_refuses_ambiguous_and_recent_latent_visitors(tmp_path: Path) -> None:
    registry = EstablishmentRegistry(str(tmp_path), "park")
    a = observe(registry, "first", 0, fast=FAST, quality=QUALITY)
    # The first visitor is still inside when the second person enters.
    b = observe(registry, "second", 3, fast=ORTHOGONAL, quality=QUALITY)
    assert a.visitor_id and b.visitor_id and a.visitor_id != b.visitor_id
    excluded = observe(registry, "overlap", 6, quality=QUALITY)
    assert excluded.visitor_id is None
    ambiguous = observe(registry, "ambiguous", 45, quality=QUALITY)
    assert ambiguous.reid_decision == "quality_only_ambiguous"
    assert ambiguous.visitor_id is None
    later_day = observe(registry, "another-day", 86400, quality=QUALITY)
    assert later_day.visitor_id is None


def test_quality_consensus_cannot_match_a_later_first_sighting(tmp_path: Path) -> None:
    registry = EstablishmentRegistry(str(tmp_path), "park")
    later = observe(registry, "later", 45, fast=FAST, quality=QUALITY)
    earlier = observe(registry, "earlier", 0, quality=QUALITY)
    assert later.visitor_id is not None
    assert earlier.visitor_id is None


def test_late_quality_refresh_observes_recent_entry_exclusion_at_crossing(tmp_path: Path) -> None:
    registry = EstablishmentRegistry(str(tmp_path), "park")
    original = observe(registry, "first", 0, fast=FAST, quality=QUALITY)
    assert original.visitor_id is not None
    assert observe(registry, "repeat", 3).visitor_id is None
    registry.refresh_track(
        camera_id=1,
        track_key="repeat",
        observed_at=DAY + timedelta(seconds=60),
        embedding=None,
        model_name="fast-test",
        quality_embedding=QUALITY,
        quality_model_name="quality-test",
    )
    with registry.database.connection() as db:
        row = db.execute(
            "select visitor_id from establishment_observations where observation_id='repeat'"
        ).fetchone()
    assert row is not None and row["visitor_id"] is None


def test_quality_refresh_after_midnight_enriches_the_existing_doorway_day(tmp_path: Path) -> None:
    registry = EstablishmentRegistry(str(tmp_path), "park")
    original = observe(registry, "first", 0, fast=FAST, quality=QUALITY)
    assert original.visitor_id is not None
    assert observe(registry, "repeat", 14 * 3600 + 3598).visitor_id is None
    registry.refresh_track(
        camera_id=1,
        track_key="repeat",
        observed_at=DAY + timedelta(hours=15, seconds=1),
        embedding=None,
        model_name="fast-test",
        quality_embedding=QUALITY,
        quality_model_name="quality-test",
    )
    with registry.database.connection() as db:
        rows = db.execute(
            "select business_date, visitor_id from establishment_observations "
            "where observation_id='repeat'"
        ).fetchall()
    assert [tuple(row) for row in rows] == [(original.business_date, original.visitor_id)]


def test_quality_only_doorway_refresh_attaches_a_deferred_entry(tmp_path: Path) -> None:
    with ExitStack() as stack:
        sim = Simulation(tmp_path, stack)
        driver = sim.start(camera_request(reid_mode="quality"), fps=1.0)
        manager = driver.manager
        wall = sim.clock.wall_start
        sim.registry.observe(
            observation_id="seed",
            camera_id=1,
            track_key="seed",
            analysis_mode="entrance_exit",
            kind="entry",
            qualified=True,
            first_at=wall,
            observed_at=wall,
            embedding=FAST,
            model_name=manager._reidentifier.embedding_space,
            quality_embedding=QUALITY,
            quality_model_name=manager._quality_reidentifier.embedding_space,
        )
        with (
            patch.object(manager._reidentifier, "embed_crop", return_value=None),
            patch.object(
                manager._quality_reidentifier,
                "embed_crop",
                return_value=EmbeddingResult(QUALITY, 0),
            ),
        ):
            for step, x in enumerate((82, 112, 151, 160, 161, 162)):
                sim.frame(45 + step, Person(1, x, height=90 if step == 0 else 108))
            with sim.registry.database.connection() as db:
                pending = db.execute(
                    "select visitor_id from establishment_observations where observation_id!='seed'"
                ).fetchone()
            assert pending is not None and pending["visitor_id"] is None
            sim.frame(51, Person(1, 163))
        with sim.registry.database.connection() as db:
            rows = db.execute(
                "select visitor_id,track_key from establishment_observations order by first_at"
            ).fetchall()
        assert len(rows) == 2
        assert rows[0]["visitor_id"] is not None
        assert rows[1]["visitor_id"] == rows[0]["visitor_id"]
        assert "physical:" in rows[1]["track_key"]
