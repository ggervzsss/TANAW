from concurrent.futures import ThreadPoolExecutor
from contextlib import ExitStack, nullcontext
from datetime import UTC, datetime, timedelta
from pathlib import Path
from threading import Event
from typing import Any

import numpy as np
import pytest

from app.evaluation.scenarios import Person, Simulation, camera_request
from app.identity.establishment_registry import EstablishmentRegistry, _track_id
from app.identity.models import VisitorDecision
from app.tracking.identity_resolver import TrackIdentityResolver


def test_doorway_persistence_leaves_capture_and_status_responsive(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    # Use the production WAL database so the status query can see the last committed snapshot.
    monkeypatch.setattr("app.evaluation.scenarios.memory_databases", nullcontext)
    with ExitStack() as stack, ThreadPoolExecutor(max_workers=4) as pool:
        sim = Simulation(tmp_path, stack)
        driver = sim.start(camera_request())
        camera = driver.manager
        sim.frame(0, Person(1, 80))
        sim.figures()
        writing, release, reconnecting = Event(), Event(), Event()
        append = camera._session_store.append_event

        def delayed_append(payload: dict[str, object]) -> None:
            writing.set()
            assert release.wait(5)
            append(payload)

        def reconnect() -> None:
            reconnecting.set()
            camera._mark_reconnecting(driver.session, "synthetic disconnect")

        monkeypatch.setattr(camera._session_store, "append_event", delayed_append)
        crossing = pool.submit(sim.frame, 1, Person(1, 160))
        try:
            assert writing.wait(2)
            assert pool.submit(camera.model_status).result(timeout=1)["raw_frame_id"] == 0
            with camera._lock:
                assert camera._session_payload_locked()["counts"]["entry"] == 0
            image = np.zeros((1, 1, 3), dtype=np.uint8)
            pool.submit(camera._publish_raw_frame, driver.session, image).result(timeout=1)
            disconnect = pool.submit(reconnect)
            assert reconnecting.wait(1)
            assert camera.model_status()["stream_generation"] == driver.generation
            assert not disconnect.done()
        finally:
            release.set()
        crossing.result(timeout=2)
        disconnect.result(timeout=2)
        snapshot = camera._session_store.load_session()
        assert snapshot is not None and snapshot["status"] == "reconnecting"
        assert snapshot["counts"]["entry"] == camera._counter.counts.entry == 1
        assert sim.figures().entries == 1
        assert sim.figures().unique_visitors == 1


def test_reconnect_before_crossing_write_saves_only_committed_counts(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    with ExitStack() as stack:
        sim = Simulation(tmp_path, stack)
        driver = sim.start(camera_request())
        camera = driver.manager
        sim.frame(0, Person(1, 80))
        persist = camera._persist_count_event

        def reconnect_before_write(*args: Any, **kwargs: Any) -> VisitorDecision | None:
            assert camera._counter.counts.entry == 1
            camera._mark_reconnecting(driver.session, "synthetic disconnect")
            return persist(*args, **kwargs)

        monkeypatch.setattr(camera, "_persist_count_event", reconnect_before_write)
        displayed = sim.frame(1, Person(1, 160))
        snapshot = camera._session_store.load_session()
        assert snapshot is not None and snapshot["status"] == "reconnecting"
        assert snapshot["counts"]["entry"] == camera._counter.counts.entry == 0
        assert snapshot["counts"]["occupancy"] == camera._counter.counts.occupancy == 0
        assert not displayed
        with sim.registry.database.connection() as db:
            assert db.execute("select count(*) from count_events").fetchone()[0] == 0
        assert sim.figures().entries == 0


def test_second_crossing_failure_keeps_first_crossing_totals(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    with ExitStack() as stack:
        sim = Simulation(tmp_path, stack)
        driver = sim.start(camera_request())
        camera = driver.manager
        sim.frame(0, Person(1, 80), Person(2, 160))
        append = camera._session_store.append_event

        def fail_exit(payload: dict[str, object]) -> None:
            if payload["direction"] == "exit":
                raise OSError("second crossing failed")
            append(payload)

        monkeypatch.setattr(camera._session_store, "append_event", fail_exit)
        with pytest.raises(RuntimeError, match="Unable to persist exit crossing"):
            sim.frame(1, Person(1, 160), Person(2, 80))
        snapshot = camera._session_store.load_session()
        assert snapshot is not None
        counts = ("entry", "exit", "occupancy")
        assert tuple(snapshot["counts"][key] for key in counts) == (1, 0, 1)
        assert tuple(camera._counter.counts.as_dict()[key] for key in counts) == (1, 0, 1)
        with sim.registry.database.connection() as db:
            ledger = db.execute(
                "select direction,entry_count,exit_count,occupancy_count from count_events"
            )
            assert [tuple(row) for row in ledger] == [("entry", 1, 0, 1)]
        assert (sim.figures().entries, sim.figures().exits) == (1, 0)


def test_alias_retirement_keeps_pending_reference_through_a_chain() -> None:
    resolver = TrackIdentityResolver(source_only=True)
    first, second = np.eye(2, dtype=np.float32)
    resolver.resolve([Person(1, 80).track()], 0, 240, 240)
    resolver.record_embedding(1, 1, first, 0)
    resolver.resolve([Person(2, 90).track()], 1, 240, 240)
    resolver.record_embedding(2, 2, second, 1)
    resolver.resolve([Person(3, 100).track()], 2, 240, 240)
    resolver.record_embedding(3, 3, second, 2)
    assert resolver.canonical_track_id(3) == 2
    resolver.record_embedding(3, 2, first, 3)
    assert resolver.canonical_track_id(3) == 1

    resolver.retire_aliases({3})
    assert resolver.canonical_track_id(2) == 2
    assert resolver.canonical_track_id(3) == 1
    assert not resolver.source_mapping_matches(3, 3)
    assert resolver.source_mapping_matches(1, 3)
    resolver.retire_aliases(set())
    assert resolver.canonical_track_id(3) == 3
    assert resolver.resolve([Person(2, 90).track()], 4, 240, 240)[0].track_id == 1


def test_retiring_shared_bindings_preserves_other_cameras_and_reloads_durable_match(
    tmp_path: Path,
) -> None:
    registry = EstablishmentRegistry(str(tmp_path), "synthetic")
    first, second = np.eye(2, dtype=np.float32)
    previous_day = datetime(2026, 1, 15, 15, 55, tzinfo=UTC)

    def observe(camera: int, key: str, observed: datetime, vector: np.ndarray) -> str | None:
        return registry.observe(
            observation_id=key,
            camera_id=camera,
            track_key=key,
            analysis_mode="open_space",
            kind="area_visit",
            qualified=True,
            first_at=observed,
            observed_at=observed,
            ended_at=observed,
            embedding=vector,
        ).visitor_id

    visitor = observe(1, "doorway", previous_day, first)
    assert visitor is not None
    assert observe(1, "tomorrow", previous_day + timedelta(minutes=10), first) is not None
    other = observe(2, "other", previous_day + timedelta(minutes=10), second)
    assert other is not None
    [gallery] = registry._registries.values()
    retired = _track_id("1:doorway")
    assert any(retired in bindings for bindings in gallery._stashed_track_visitors.values())

    registry.retain_track_bindings(1, {"tomorrow"})
    assert all(retired not in bindings for bindings in gallery._stashed_track_visitors.values())
    assert gallery.visitor_id_for_track(_track_id("2:other")) == other
    assert observe(1, "doorway", previous_day, second) == visitor
