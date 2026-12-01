"""Live per-camera figures follow the business day and the daily report's rules."""

import json
from collections.abc import Callable
from datetime import UTC, datetime, timedelta
from pathlib import Path
from typing import Any

from support.cameras import pipeline_config

from app.analytics.restored_day import RESTORED_BASELINE_KEY
from app.camera.camera_manager import CameraProcessingManager
from app.storage.local_database import LocalDatabase
from app.storage.repositories.establishment_repository import (
    EstablishmentRepository,
    business_date_for,
)
from app.storage.repositories.occupancy_event_repository import OccupancyEventRepository

# 10:00 Asia/Manila on 2026-11-10 (UTC+8).
MORNING = datetime(2026, 11, 10, 2, 0, tzinfo=UTC)
TODAY = "2026-11-10"
YESTERDAY = "2026-11-09"
# 00:00 Asia/Manila on 2026-11-10: where the Dashboard's day starts.
DAY_START = datetime(2026, 11, 9, 16, 0, tzinfo=UTC)


def _record(
    observation_id: str,
    *,
    at: datetime,
    camera_id: int = 1,
    kind: str = "entry",
    mode: str = "entrance_exit",
    visitor_id: str | None = None,
    confidence: str = "pending",
    track: str | None = None,
) -> dict[str, Any]:
    stamp = at.isoformat()
    return {
        "observation_id": observation_id,
        "business_date": business_date_for(at),
        "camera_id": camera_id,
        "analysis_mode": mode,
        "kind": kind,
        "track_key": f"{camera_id}:{track or observation_id}",
        "revision_id": None,
        "model_name": "fast@test:512",
        "visitor_id": visitor_id,
        "identity_confidence": confidence,
        "reid_decision": "test",
        "reid_score": None,
        "qualified": 1,
        "first_at": stamp,
        "last_at": stamp,
        "ended_at": stamp if kind == "exit" else None,
        "arrival_observed": 0,
        "departure_observed": 0,
        "payload_json": "{}",
        "sex_logit_sum": None,
        "sex_weight": 0.0,
        "sex_model": None,
    }


def _repository(tmp_path: Path) -> EstablishmentRepository:
    return EstablishmentRepository(LocalDatabase(str(tmp_path), "enterprise-a"))


def test_doorway_movements_count_only_the_business_day(tmp_path: Path) -> None:
    repository = _repository(tmp_path)
    # 23:50 and 23:55 Manila the evening before, then 00:05 and 10:00 today.
    late = datetime(2026, 11, 9, 15, 50, tzinfo=UTC)
    repository.save_observation(_record("y-in", at=late))
    repository.save_observation(_record("y-out", at=late + timedelta(minutes=5), kind="exit"))
    repository.save_observation(_record("t-in-1", at=late + timedelta(minutes=15)))
    repository.save_observation(_record("t-in-2", at=MORNING))
    repository.save_observation(_record("t-out", at=MORNING, kind="exit"))
    repository.save_observation(_record("other", at=MORNING, camera_id=2))

    today = repository.camera_day_figures(1, TODAY)
    yesterday = repository.camera_day_figures(1, YESTERDAY)

    assert (today["entries"], today["exits"]) == (2, 1)
    assert (yesterday["entries"], yesterday["exits"]) == (1, 1)


def test_restored_day_adds_this_cameras_share(tmp_path: Path) -> None:
    repository = _repository(tmp_path)
    baseline = {
        "business_date": TODAY,
        "source_breakdown": [
            {"camera_id": 1, "entries": 5, "exits": 3},
            {"camera_id": 2, "entries": 9, "exits": 9},
        ],
    }
    with repository.database.connection() as db:
        db.execute(
            "insert into establishment_daily_summaries "
            "(business_date, metrics_json, policy_version, finalized, updated_at) "
            "values (?,?,?,?,?)",
            (TODAY, json.dumps({RESTORED_BASELINE_KEY: baseline}), 1, 0, MORNING.isoformat()),
        )
    repository.save_observation(_record("t-in", at=MORNING))

    figures = repository.camera_day_figures(1, TODAY)

    assert (figures["entries"], figures["exits"]) == (6, 3)


def test_open_space_visitors_equal_the_one_camera_report(tmp_path: Path) -> None:
    repository = _repository(tmp_path)
    area = {"camera_id": 1, "mode": "open_space", "kind": "area_visit"}
    # Never identified: counts once per physical track, as Reports count it.
    repository.save_observation(_record("unidentified", at=MORNING, **area))  # type: ignore[arg-type]
    # Waiting for an identity decision: left out.
    repository.save_observation(
        _record("provisional", at=MORNING, visitor_id="v-wait", confidence="low", **area)  # type: ignore[arg-type]
    )
    # Two sightings of one confirmed visitor count once.
    for index in range(2):
        repository.save_observation(
            _record(
                f"confirmed-{index}",
                at=MORNING + timedelta(minutes=index),
                visitor_id="v-1",
                confidence="high",
                **area,  # type: ignore[arg-type]
            )
        )

    report = repository.rebuild_day(TODAY, MORNING + timedelta(hours=1))

    assert repository.camera_unique_count(1, TODAY) == 2
    assert repository.camera_unique_count(1, TODAY) == report["unique_count"]
    estimate = repository.camera_day_figures(1, TODAY, "open_space")
    assert estimate["confirmed_unique_count"] == 1
    assert estimate["degraded_unique_count"] == 1


def test_identity_confirmed_on_another_camera_counts_here_too(tmp_path: Path) -> None:
    repository = _repository(tmp_path)
    repository.save_observation(
        _record("door", at=MORNING, camera_id=1, visitor_id="v-1", confidence="high")
    )
    # The zone's sighting is still low confidence, but the visitor is confirmed today.
    repository.save_observation(
        _record(
            "zone",
            at=MORNING,
            camera_id=2,
            mode="open_space",
            kind="area_visit",
            visitor_id="v-1",
            confidence="low",
        )
    )

    assert repository.camera_unique_count(2, TODAY) == 1
    # Camera figures are not additive: the same visitor appears on both cameras.
    assert repository.camera_visitor_estimate(1, TODAY)["estimated_unique_count"] == 1


def test_a_camera_switched_from_doorway_to_zone_keeps_the_two_measurements_apart(
    tmp_path: Path,
) -> None:
    repository = _repository(tmp_path)
    # Morning as a doorway: one unidentified entry and one exit.
    repository.save_observation(_record("door-in", at=MORNING))
    repository.save_observation(_record("door-out", at=MORNING, kind="exit"))
    # Afternoon as an Open Space zone: one confirmed visitor.
    repository.save_observation(
        _record(
            "zone",
            at=MORNING + timedelta(hours=4),
            mode="open_space",
            kind="area_visit",
            visitor_id="v-zone",
            confidence="high",
        )
    )

    assert repository.camera_unique_count(1, TODAY) == 1
    doorway = repository.camera_day_figures(1, TODAY, "entrance_exit")
    assert (doorway["entries"], doorway["exits"], doorway["estimated_unique_count"]) == (1, 1, 1)
    zone = repository.camera_day_figures(1, TODAY, "open_space")
    assert (zone["entries"], zone["exits"]) == (0, 0)


def _crossing_ledger(
    repository: EstablishmentRepository,
) -> tuple[OccupancyEventRepository, Callable[..., None], Callable[[], tuple[int, int]]]:
    """A doorway ledger, a crossing saved as cameras save it, and the two live visitor figures."""
    # The service's local data store opens the same file through its own LocalDatabase.
    database = repository.database
    ledger = OccupancyEventRepository(LocalDatabase(str(database.root.parents[2]), "enterprise-a"))
    assert ledger._database.path == database.path

    def cross(event_id: str, at: datetime, visitor: str | None = None) -> None:
        # Saved the moment it is crossed, before identification, as the visitor registry saves
        # it: with the day marked changed. The ledger waits for the identity decision.
        if visitor is None:
            ledger.append(
                {
                    "event_id": event_id,
                    "direction": "entry",
                    "camera_id": 1,
                    "reid_decision": "pending",
                },
                at.isoformat(),
            )
        with repository.database.transaction():
            repository.save_observation(
                _record(
                    event_id, at=at, visitor_id=visitor, confidence="high" if visitor else "pending"
                )
            )
            repository.mark_day_changed(TODAY, at)

    def visitors() -> tuple[int, int]:
        """(camera Live Metrics, Dashboard) visitors for today, as each live view reads them.

        Read straight away, inside the camera figures' cache window: a settled entry must
        refresh them at once rather than up to ``CAMERA_FIGURES_MAX_AGE_SECONDS`` later.
        """
        camera = repository.camera_visitor_estimate(1, TODAY)["estimated_unique_count"]
        dashboard = repository.summary(DAY_START, DAY_START + timedelta(days=1), fresh=False)
        return camera, dashboard["unique_count"]

    return ledger, cross, visitors


def test_an_entry_still_being_identified_adds_no_visitor_until_it_is_decided(
    tmp_path: Path,
) -> None:
    repository = _repository(tmp_path)
    ledger, cross, visitors = _crossing_ledger(repository)
    cross("first", MORNING, visitor="v-1")
    assert visitors() == (1, 1)

    # A return visit: while identification runs, neither view shows an extra visitor.
    cross("return", MORNING + timedelta(minutes=5))
    assert visitors() == (1, 1)
    ledger.update_identity(
        "return",
        {
            "visitor_id": "v-1",
            "is_unique_entry": False,
            "reid_decision": "matched_existing",
            "identity_confidence": "high",
        },
    )
    cross("return", MORNING + timedelta(minutes=5), visitor="v-1")
    assert visitors() == (1, 1)

    # Someone who can never be identified still counts once, as soon as that is decided. Only
    # the ledger changes, so settling the entry itself must make the day count it.
    cross("stranger", MORNING + timedelta(minutes=9))
    assert visitors() == (1, 1)
    ledger.update_identity(
        "stranger",
        {
            "visitor_id": None,
            "is_unique_entry": True,
            "reid_decision": "unidentified",
            "identity_confidence": "degraded",
        },
    )
    assert visitors() == (2, 2)


def test_an_interrupted_entry_counts_once_recovery_settles_it(tmp_path: Path) -> None:
    repository = _repository(tmp_path)
    ledger, cross, visitors = _crossing_ledger(repository)
    cross("first", MORNING, visitor="v-1")
    # The service stopped while this entry was being identified.
    cross("interrupted", MORNING + timedelta(minutes=5))
    assert visitors() == (1, 1)

    # Binding the enterprise or starting a camera settles it as a degraded estimate.
    assert ledger.finalize_pending() == 1

    assert visitors() == (2, 2)


def test_exits_never_add_visitors(tmp_path: Path) -> None:
    repository = _repository(tmp_path)
    repository.save_observation(_record("out", at=MORNING, kind="exit"))

    figures = repository.camera_day_figures(1, TODAY)

    assert figures["exits"] == 1
    assert figures["estimated_unique_count"] == 0


def test_live_entry_tile_ignores_a_previous_days_session_counter(tmp_path: Path) -> None:
    manager = CameraProcessingManager(str(tmp_path), camera_id=1)
    try:
        manager.bind_enterprise("enterprise-a", restore_session=False)
        manager._config = pipeline_config(1)
        # Totals carried over from yesterday's session in the crossing counter.
        manager._counter.counts.entry = 40
        manager._counter.counts.exit = 38
        registry = manager._establishment_registry
        assert registry is not None
        now = datetime.now(UTC)
        registry.repository.save_observation(_record("today-in", at=now))

        counts = manager.counts()

        assert (counts["entry"], counts["exit"]) == (1, 0)
        # The crossing counter itself keeps its running totals.
        assert manager._counter.counts.entry == 40
    finally:
        manager.close()


def test_figures_refresh_as_soon_as_an_observation_change_commits(tmp_path: Path) -> None:
    repository = _repository(tmp_path)
    assert repository.camera_day_movements(1, TODAY) is None
    # A cached read inside the 2 s window must not hide a committed crossing.
    assert repository.camera_day_figures(1, TODAY)["entries"] == 0

    with repository.database.transaction():
        repository.save_observation(_record("door-in", at=MORNING))
        repository.mark_day_changed(TODAY, MORNING)
        before_commit = repository.database.observation_version

    assert repository.database.observation_version == before_commit + 1
    assert repository.camera_day_movements(1, TODAY) == (1, 0)


def test_an_after_commit_callback_does_not_run_for_a_rolled_back_change(tmp_path: Path) -> None:
    repository = _repository(tmp_path)
    try:
        with repository.database.transaction():
            repository.mark_day_changed(TODAY, MORNING)
            raise RuntimeError("write failed")
    except RuntimeError:
        pass
    assert repository.database.observation_version == 0


def test_doorway_tiles_are_unavailable_until_the_camera_has_evidence(tmp_path: Path) -> None:
    manager = CameraProcessingManager(str(tmp_path), camera_id=1)
    try:
        manager.bind_enterprise("enterprise-a", restore_session=False)
        manager._config = pipeline_config(1)

        assert (manager.counts()["entry"], manager.counts()["exit"]) == (None, None)

        # A frame analysed today with nobody crossing is a measured zero, even after a stop.
        today = business_date_for(datetime.now(UTC))
        manager._last_analysed_business_date = today
        assert (manager.counts()["entry"], manager.counts()["exit"]) == (0, 0)
        manager.stop()
        assert (manager.counts()["entry"], manager.counts()["exit"]) == (0, 0)

        # A frame analysed yesterday is no evidence for today.
        manager._last_analysed_business_date = "2000-01-01"
        assert (manager.counts()["entry"], manager.counts()["exit"]) == (None, None)
    finally:
        manager.close()
