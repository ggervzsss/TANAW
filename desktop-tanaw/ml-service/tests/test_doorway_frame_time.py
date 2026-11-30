"""Doorway crossings are dated by their frame, not by when processing finished."""

import json
import time
from datetime import UTC, datetime
from pathlib import Path
from threading import Event
from typing import Any
from unittest.mock import patch

from support.cameras import doorway_crossing

from app.camera.camera_manager import CameraProcessingManager
from app.camera.models import PendingEntryEvent, ProcessingSession
from app.config.camera_config import CameraStartRequest, UniqueCountingMode
from app.counting.geometry import Centroid
from app.identity.establishment_registry import EstablishmentRegistry
from app.tracking import ResolvedTrack

# 23:59:58 Asia/Manila on 2026-11-09, two seconds before the business day ends.
BEFORE_MIDNIGHT = datetime(2026, 11, 9, 15, 59, 58, tzinfo=UTC)


def _door(
    tmp_path: Path, *, unique_counting_mode: UniqueCountingMode = "estimated_reid"
) -> tuple[CameraProcessingManager, ProcessingSession]:
    service = EstablishmentRegistry(str(tmp_path), "park")
    door = CameraProcessingManager(str(tmp_path), camera_id=1)
    door.bind_enterprise("park", restore_session=False)
    door.use_establishment_registry(service)
    door_config = CameraStartRequest(
        camera_id=1,
        stream_url="rtsp://192.168.1.10/stream2",
        unique_counting_mode=unique_counting_mode,
    )
    door._config = door_config
    session = ProcessingSession(1, door_config, Event(), "door-run")
    door._active_session = session
    return door, session


def _track() -> ResolvedTrack:
    return ResolvedTrack(
        1, 1, (10, 10, 80, 180), 0.9, Centroid(40, 90), Centroid(40, 90), "tracked", 1.0, "motion"
    )


def _observations(door: CameraProcessingManager) -> list[dict[str, object]]:
    registry = door._establishment_registry
    assert registry is not None
    with registry.database.connection() as db:
        return [
            dict(row)
            for row in db.execute(
                "select business_date,kind,first_at from establishment_observations"
            )
        ]


def test_crossing_processed_after_midnight_counts_on_the_day_its_frame_arrived(
    tmp_path: Path,
) -> None:
    door, session = _door(tmp_path)
    try:
        door._persist_count_event(
            session,
            _track(),
            "exit",
            crossing=doorway_crossing("late-exit", observed_wall=BEFORE_MIDNIGHT),
        )

        [observation] = _observations(door)
        assert observation["business_date"] == "2026-11-09"
        assert observation["first_at"] == BEFORE_MIDNIGHT.isoformat()
        with door._session_store._data_store._connection() as db:
            recorded_at = db.execute("select recorded_at from count_events").fetchone()[0]
        assert recorded_at == BEFORE_MIDNIGHT.isoformat()
    finally:
        door.close()


def test_entry_identified_after_midnight_keeps_its_crossing_day(tmp_path: Path) -> None:
    door, session = _door(tmp_path, unique_counting_mode="estimated_reid")
    try:
        now = time.monotonic()
        crossing = doorway_crossing("late-entry", observed_wall=BEFORE_MIDNIGHT)
        decision = door._prepare_unique_entry(session, _track(), now, crossing)
        assert isinstance(decision, PendingEntryEvent)
        door._persist_count_event(session, _track(), "entry", decision, crossing=crossing)

        # Identification settles later (here: forced), after the business day ended.
        door._flush_pending_entry_events(session, now + 60, force=True)

        observations = _observations(door)
        assert {row["business_date"] for row in observations} == {"2026-11-09"}
        assert len(observations) == 1
    finally:
        door.close()


def test_entry_only_crossing_dates_its_ledger_fields_by_the_frame(tmp_path: Path) -> None:
    door, session = _door(tmp_path, unique_counting_mode="entry_only")
    try:
        crossing = doorway_crossing("entry-only", observed_wall=BEFORE_MIDNIGHT)
        decision = door._prepare_unique_entry(session, _track(), time.monotonic(), crossing)
        assert not isinstance(decision, PendingEntryEvent)
        assert decision.business_date == "2026-11-09"
        door._persist_count_event(
            session,
            _track(),
            "entry",
            decision,
            crossing=crossing,
        )

        with door._session_store._data_store._connection() as db:
            recorded_at, payload = db.execute(
                "select recorded_at,payload_json from count_events"
            ).fetchone()
        assert recorded_at == BEFORE_MIDNIGHT.isoformat()
        assert json.loads(payload)["business_date"] == "2026-11-09"
    finally:
        door.close()


def test_physical_track_continuity_uses_the_frames_capture_time(tmp_path: Path) -> None:
    import numpy as np

    door, session = _door(tmp_path)
    try:
        seen: list[float] = []
        resolve = door._counting_track_resolver.resolve

        def record(tracks: Any, now: float, width: int, height: int) -> Any:
            seen.append(now)
            return resolve(tracks, now, width, height)

        captured = time.monotonic() - 4.0
        with (
            patch.object(
                door._tracker, "track_people", lambda frame, confidence, *, captured_at: []
            ),
            patch.object(door._counting_track_resolver, "resolve", record),
        ):
            door._detect_and_count_locked(
                session,
                np.zeros((90, 160, 3), dtype=np.uint8),
                0.15,
                observed_at=captured,
                observed_wall=BEFORE_MIDNIGHT,
            )
        # Four seconds of dispatch delay do not age the frame's tracks.
        assert seen == [captured]
    finally:
        door.close()
