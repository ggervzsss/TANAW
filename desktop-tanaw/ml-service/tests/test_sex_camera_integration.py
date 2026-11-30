"""Doorway crossings and Open Space visits contribute evidence to the daily totals."""

import json
from dataclasses import replace
from datetime import UTC, datetime, timedelta
from pathlib import Path
from threading import Event
from typing import Any
from unittest.mock import patch

import numpy as np
import pytest
from support.cameras import doorway_crossing, open_space_configuration

from app.attributes import SexEstimator, write_sex_head
from app.attributes.sex_estimator import SexEvidence
from app.camera.camera_manager import CameraProcessingManager
from app.camera.models import DoorwayEvidenceBank, PendingEntryEvent, ProcessingSession
from app.config.camera_config import CameraStartRequest
from app.counting.geometry import Centroid
from app.identity.establishment_registry import EstablishmentRegistry
from app.reid.async_worker import ReIdResult
from app.storage.repositories.establishment_repository import (
    RETENTION_DAYS,
    business_date_for,
    day_bounds,
)
from app.storage.repositories.local_backup_repository import export_local_backup
from app.tracking import ResolvedTrack
from app.tracking.identity_resolver import EmbeddingResolution

VECTOR = np.array([1, 0, 0], dtype=np.float32)
TRACK = ResolvedTrack(
    1, 1, (10, 10, 80, 180), 0.9, Centroid(40, 90), Centroid(40, 90), "tracked", 1.0, "motion"
)
MIDNIGHT = datetime(2026, 11, 10, 16, tzinfo=UTC)


def estimator(
    tmp_path: Path, manager: CameraProcessingManager, fast: float, quality: float
) -> SexEstimator:
    """Heads that score VECTOR as female (positive) or male (negative) per embedding space."""
    heads = [
        write_sex_head(
            tmp_path / f"{name}.npz",
            embedding_space=space,
            weights=np.array([sign * 4.0, 0.0, 0.0]),
            bias=0.0,
            temperature=1.0,
        )
        for name, space, sign in (
            ("fast", manager._reidentifier.embedding_space, fast),
            ("quality", manager._quality_reidentifier.embedding_space, quality),
        )
    ]
    return SexEstimator(heads)


def test_evidence_prefers_the_quality_embedding_space(tmp_path: Path) -> None:
    manager = CameraProcessingManager(str(tmp_path), camera_id=1)
    try:
        manager._sex_estimator = estimator(tmp_path, manager, fast=1, quality=-1)
        manager._appearance_buffer.record_sample(1, VECTOR, 0.9, 1)
        fast_only = manager._sex_evidence(1, "run")
        assert fast_only is not None and fast_only.logit_sum > 0
        manager._quality_appearance_buffer.record_sample(1, VECTOR, 0.8, 2)
        preferred = manager._sex_evidence(1, "run")
        assert preferred is not None and preferred.logit_sum < 0
        empty = manager._sex_evidence(99, "run")
        assert empty is not None and empty.weight == 0 and empty.views is None
        assert manager.model_status()["sex_estimation_available"] is True
    finally:
        manager.close()


def test_without_heads_no_evidence_is_attached(tmp_path: Path) -> None:
    manager = CameraProcessingManager(str(tmp_path), camera_id=1)
    try:
        manager._sex_estimator = SexEstimator()
        manager._appearance_buffer.record_sample(1, VECTOR, 0.9, 1)
        assert manager._sex_evidence(1, "run") is None
        assert manager.model_status()["sex_estimation_available"] is False
    finally:
        manager.close()


def test_doorway_entry_is_counted_as_female_from_its_evidence(tmp_path: Path) -> None:
    service = EstablishmentRegistry(str(tmp_path), "park")
    door = CameraProcessingManager(str(tmp_path), camera_id=1)
    try:
        door.bind_enterprise("park", restore_session=False)
        door.use_establishment_registry(service)
        door._sex_estimator = estimator(tmp_path, door, fast=1, quality=1)
        for frame in (1, 2, 3):
            door._appearance_buffer.record_sample(1, VECTOR, 0.9, frame)
        config = CameraStartRequest(camera_id=1, stream_url="rtsp://192.168.1.10/stream2")
        door._config = config
        session = ProcessingSession(1, config, Event(), "door-run")
        door._active_session = session
        door._persist_count_event(session, TRACK, "entry", crossing=doorway_crossing())
        with service.database.connection() as db:
            record = db.execute(
                "select business_date,sex_weight,sex_model from establishment_observations"
            ).fetchone()
        assert record["sex_weight"] > 0 and record["sex_model"].startswith("sex-head@")
        begin, end = (
            datetime.fromisoformat(value) for value in day_bounds(record["business_date"])
        )
        result = service.repository.summary(begin, end)
        assert (result["unique_count"], result["female_count"], result["male_count"]) == (1, 1, 0)
        assert result["entries"] == 1
        [day] = result["days"]
        assert day["sex_estimation_state"] == "estimated"
        assert day["sex_evidence_share"] == 1.0
    finally:
        door.close()


def test_open_space_visit_contributes_evidence_to_the_daily_counts(tmp_path: Path) -> None:
    service = EstablishmentRegistry(str(tmp_path), "park")
    manager = CameraProcessingManager(str(tmp_path), camera_id=1)
    try:
        manager.bind_enterprise("park", restore_session=False)
        manager.use_establishment_registry(service)
        manager._config = open_space_configuration()
        manager._area_run_id = "area-run"
        manager._sex_estimator = estimator(tmp_path, manager, fast=-1, quality=-1)
        manager._appearance_buffer.record_sample(1, VECTOR, 0.9, 1)
        first = (datetime.now(UTC) - timedelta(days=1)).replace(hour=1, minute=0, second=0)
        last = first + timedelta(seconds=5)
        date = business_date_for(first)
        manager._save_establishment_visits(
            [
                {
                    "visit_id": "area-visit",
                    "track_generation": 1,
                    "qualified": True,
                    "first_inside_at": first.isoformat(),
                    "last_observed_at": last.isoformat(),
                    "ended_at": last.isoformat(),
                    "arrival_observed": True,
                    "departure_observed": True,
                    "inside_days": {date: (first, last)},
                }
            ]
        )
        begin, end = (datetime.fromisoformat(value) for value in day_bounds(date))
        result = service.repository.summary(begin, end)
        assert (result["unique_count"], result["female_count"], result["male_count"]) == (1, 0, 1)
        assert result["entries"] == 0
        [day] = result["days"]
        assert day["sex_estimation_state"] == "estimated"
        assert day["sex_evidence_share"] == 1.0
    finally:
        manager.close()


def _day(service: EstablishmentRegistry, at: datetime) -> dict[str, Any]:
    begin, end = (datetime.fromisoformat(value) for value in day_bounds(business_date_for(at)))
    days: list[dict[str, Any]] = service.repository.summary(begin, end)["days"]
    [day] = days
    return day


def _counts(day: dict[str, Any]) -> tuple[int, int, int]:
    return day["unique_count"], day["male_count"], day["female_count"]


@pytest.mark.parametrize("refresh", ["empty", "absent", "usable"])
def test_observation_refresh_preserves_evidence_until_a_usable_replacement(
    tmp_path: Path, refresh: str
) -> None:
    service = EstablishmentRegistry(str(tmp_path), "park")
    at = MIDNIGHT - timedelta(minutes=1)
    evidence = SexEvidence(3.2, 0.8, "synthetic", views=(("original", 3.2, 0.8),))
    incoming = {
        "empty": SexEvidence(0.0, 0.0, "synthetic"),
        "absent": None,
        "usable": SexEvidence(-3.2, 0.8, "replacement", views=(("replacement", -3.2, 0.8),)),
    }[refresh]

    def observe(observed: datetime, sex_evidence: SexEvidence | None) -> None:
        service.observe(
            observation_id="visit",
            camera_id=1,
            track_key="area:1",
            analysis_mode="open_space",
            kind="area_visit",
            qualified=True,
            first_at=at,
            observed_at=observed,
            sex_evidence=sex_evidence,
        )

    observe(at, evidence)
    assert _counts(_day(service, at)) == (1, 0, 1)
    observe(at + timedelta(seconds=1), incoming)
    expected = incoming if refresh == "usable" else evidence
    assert expected is not None and expected.views is not None
    with service.database.connection() as db:
        record = db.execute(
            "select sex_logit_sum,sex_weight,sex_model,payload_json from establishment_observations"
        ).fetchone()
    assert (record["sex_logit_sum"], record["sex_weight"], record["sex_model"]) == (
        expected.logit_sum,
        expected.weight,
        expected.model,
    )
    assert json.loads(record["payload_json"])["sex_views"] == [
        expected.quality_head,
        [list(view) for view in expected.views],
    ]
    day = _day(service, at)
    assert day["sex_estimation_state"] == "estimated"
    assert day["sex_evidence_share"] == 1.0
    assert _counts(day) == ((1, 1, 0) if refresh == "usable" else (1, 0, 1))


def test_refresh_retry_and_stitched_exit_use_the_union_of_views(tmp_path: Path) -> None:
    service = EstablishmentRegistry(str(tmp_path), "park")
    manager = CameraProcessingManager(str(tmp_path), camera_id=1)
    try:
        manager.bind_enterprise("park", restore_session=False)
        manager.use_establishment_registry(service)
        manager._sex_estimator = estimator(tmp_path, manager, fast=1, quality=1)
        config = CameraStartRequest(camera_id=1, stream_url="rtsp://192.168.1.10/stream2")
        session = ProcessingSession(1, config, Event(), "door-run")
        manager._active_session, manager._config = session, config

        # UTC changes date during the visit, but the whole visit is on one Manila day.
        entry_at = datetime(2026, 11, 10, 23, 59, 58, tzinfo=UTC)
        origin, successor = "door-run:physical:1", "door-run:physical:2"
        entry = replace(doorway_crossing("entry", observed_wall=entry_at), captured_at=1.0)
        pending = manager._prepare_unique_entry(session, TRACK, 1.0, entry)
        assert isinstance(pending, PendingEntryEvent)
        manager._persist_count_event(session, TRACK, "entry", pending, crossing=entry)

        positive = np.array([0.5, np.sqrt(0.75), 0], dtype=np.float32)
        negative = positive.copy()
        negative[0] *= -1
        for index, vector in enumerate((positive, positive, negative), start=1):
            manager._appearance_buffer.record_sample(1, vector, 0.8, 1.0 + index / 10)

        with patch.object(manager._session_store, "update_event_identity", side_effect=OSError):
            manager._flush_pending_entry_events(session, 2.0, force=True)
        assert len(manager._pending_entry_events) == 1
        manager._flush_pending_entry_events(session, 2.1, force=True)
        assert not manager._pending_entry_events

        for elapsed in (2.0, 3.0):
            service.refresh_track(
                camera_id=1,
                track_key=origin,
                observed_at=entry_at + timedelta(seconds=elapsed),
                embedding=manager._appearance_buffer.embedding_for_track(1),
                model_name=manager._reidentifier.embedding_space,
                sex_evidence=manager._sex_evidence(1, session.event_scope),
                monotonic_at=elapsed,
            )
        assert _counts(_day(service, entry_at)) == (1, 0, 1)

        exit_at = entry_at + timedelta(seconds=5)
        manager._remember_track_key(1, origin, entry_at)
        manager._remember_track_key(2, successor, exit_at)
        # Quality completed late for the first fast request, then scored a new view on
        # the successor. The stitched exit prefers those two quality views.
        manager._quality_appearance_buffer.record_sample(1, positive, 0.8, 1.1)
        manager._quality_appearance_buffer.record_sample(2, negative, 1.0, 5)
        manager._apply_identity_resolution(EmbeddingResolution(1, remap_from=2, remap_to=1))
        exit_event = doorway_crossing("exit", observed_wall=exit_at, track_key=successor)
        manager._persist_count_event(session, TRACK, "exit", crossing=exit_event)

        # Instantiate a fresh service and let it build the day from the committed observations.
        reopened = EstablishmentRegistry(str(tmp_path), "park")
        day = _day(reopened, entry_at)
        assert (day["entries"], day["exits"], day["sex_evidence_share"]) == (1, 1, 1.0)
        assert _counts(day) == (1, 1, 0)
    finally:
        manager.close()


def test_doorway_bank_transfer_keeps_the_request_key_across_heads(tmp_path: Path) -> None:
    manager = CameraProcessingManager(str(tmp_path), camera_id=1)
    try:
        manager._sex_estimator = estimator(tmp_path, manager, fast=1, quality=-1)
        manager._doorway_banks[7] = DoorwayEvidenceBank(10, None, 1)
        manager._record_doorway_bank_result(
            ReIdResult(1, 1, 7, VECTOR, 0.9, 2.0, 2.1, doorway_bank_frame=10)
        )
        track = replace(TRACK, source_track_id=7)
        assert manager._update_doorway_bank(track, ["entry"], True, 200, 200, 1) == (7, 10)
        manager._appearance_buffer.record_sample(1, VECTOR, 0.9, 2.0, source_track_id=7)
        fast = manager._sex_evidence(1, "run")
        manager._quality_appearance_buffer.record_sample(1, VECTOR, 0.8, 2.0, source_track_id=7)
        quality = manager._sex_evidence(1, "run")
        new_session = manager._sex_evidence(1, "other-run")
        assert (
            fast and fast.views and quality and quality.views and new_session and new_session.views
        )
        assert len(fast.views) == 1
        assert fast.views[0][0] == quality.views[0][0]
        assert new_session.views[0][0] != quality.views[0][0]
        assert fast.model != quality.model
    finally:
        manager.close()


def test_manila_midnight_and_expiry_keep_only_daily_totals(tmp_path: Path) -> None:
    service = EstablishmentRegistry(str(tmp_path), "park")
    manager = CameraProcessingManager(str(tmp_path), camera_id=1)
    try:
        manager._sex_estimator = estimator(tmp_path, manager, fast=1, quality=1)
        manager._appearance_buffer.record_sample(1, VECTOR, 0.9, 1.0)
        evidence = manager._sex_evidence(1, "door-run")
        assert evidence and evidence.views
        key = evidence.views[0][0]
        before = MIDNIGHT - timedelta(seconds=1)
        after = MIDNIGHT + timedelta(seconds=1)
        service.observe(
            observation_id="entry",
            camera_id=1,
            track_key="door-run:physical:1",
            analysis_mode="entrance_exit",
            kind="entry",
            qualified=True,
            first_at=before,
            observed_at=before,
            embedding=VECTOR,
            sex_evidence=evidence,
        )
        service.refresh_track(
            camera_id=1,
            track_key="door-run:physical:1",
            observed_at=after,
            embedding=VECTOR,
            model_name="person_reid_onnx",
            sex_evidence=evidence,
        )
        assert _counts(_day(service, before)) == (1, 0, 1)
        assert _counts(_day(service, after)) == (1, 0, 1)
        backup = export_local_backup(service.database, after, repository=service.repository)
        assert len(backup["days"]) == 2
        assert key not in json.dumps(backup)

        service.cleanup(before + timedelta(days=RETENTION_DAYS + 1))
        with service.database.connection() as db:
            [(remaining_day, payload)] = db.execute(
                "select business_date,payload_json from establishment_observations"
            ).fetchall()
        assert remaining_day == business_date_for(after)
        assert key in payload

        service.cleanup(after + timedelta(days=RETENTION_DAYS + 1))
        with service.database.connection() as db:
            assert not db.execute("select 1 from establishment_observations").fetchall()
        assert _counts(_day(service, before)) == (1, 0, 1)
        assert _counts(_day(service, after)) == (1, 0, 1)
    finally:
        manager.close()
