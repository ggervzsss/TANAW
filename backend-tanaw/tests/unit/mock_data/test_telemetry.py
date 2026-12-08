"""Generated check-ins look like the desktop app's own and cover the run day without gaps."""

import itertools
import json
from datetime import datetime, timedelta

from app.features.mock_data.calendar import MANILA, opening_time
from app.features.mock_data.catalog import (
    ENTERPRISES,
    ENTERPRISES_BY_KEY,
    FAULT_CAMERA_ID,
    FAULT_ERROR,
    FAULT_KEY,
)
from app.features.mock_data.history import check_in_moments, enterprise_history, snapshot_row
from app.features.mock_data.model import figures_at
from app.features.mock_data.telemetry import (
    CameraFault,
    check_in,
    default_fault,
    device_id,
    fault_start,
    today_moments,
)
from app.features.monitoring.alerts import camera_problems
from app.features.monitoring.schemas import DesktopTelemetryIngest

NOW = datetime(2026, 11, 30, 18, 0, tzinfo=MANILA)
MARKET = ENTERPRISES_BY_KEY[FAULT_KEY]
MAX_GAP = timedelta(seconds=600)


def test_the_run_day_is_covered_from_opening_to_the_run_time() -> None:
    for spec in ENTERPRISES:
        moments = today_moments(spec, NOW)
        opens = opening_time(spec, NOW.date())
        # Every place checked in just before the run, so the portal shows it connected.
        assert NOW - moments[-1] <= timedelta(seconds=5)
        assert all(moment <= NOW for moment in moments)
        if opens is None or opens > NOW:
            # Closed: the desktop app was left on over the last hour.
            assert NOW - moments[0] <= timedelta(hours=1, seconds=5)
        else:
            assert moments[0] == opens
        assert all(later - earlier <= MAX_GAP for earlier, later in itertools.pairwise(moments))


def test_a_run_just_after_midnight_stays_on_the_run_day() -> None:
    early = datetime(2026, 12, 1, 0, 20, tzinfo=MANILA)
    for spec in ENTERPRISES:
        moments = today_moments(spec, early)
        assert moments and all(moment.date() == early.date() for moment in moments)


def test_history_covers_42_days_only_while_open() -> None:
    bar = ENTERPRISES_BY_KEY["tricias"]
    moments = check_in_moments(bar, NOW)
    days = {moment.date() for moment in moments}
    assert min(days) == (NOW - timedelta(days=41)).date()
    # Closed on Mondays, open 16:00-24:00 otherwise; the run day is a Monday, when only the
    # desktop app left on checks in.
    past = [moment for moment in moments if moment.date() < NOW.date()]
    assert all(moment.weekday() != 0 for moment in past)
    assert all(moment.hour >= 16 for moment in past)
    first_day = [moment for moment in moments if moment.date() == min(days)]
    assert len(first_day) == 32


def test_check_in_carries_the_figures_since_midnight() -> None:
    spec = ENTERPRISES_BY_KEY["pacita"]
    moment = datetime(2026, 11, 28, 15, 0, tzinfo=MANILA)
    payload = check_in(spec, moment, device=device_id(spec))
    figures = figures_at(spec, moment)
    assert figures is not None
    assert payload.metrics.entries == figures.entries
    assert payload.metrics.exits == figures.exits
    assert payload.metrics.uniqueCount == figures.unique
    assert payload.metrics.confirmedUniqueCount == figures.unique
    assert payload.metrics.currentOccupancy == figures.occupancy
    assert payload.metrics.peakOccupancy == figures.peak
    assert payload.metrics.totalEvents == figures.entries + figures.exits
    assert payload.session.running and payload.session.status == "running"
    assert payload.session.error is None
    assert payload.monitoring.status == "running"
    assert payload.monitoring.healthyCameraCount == len(spec.cameras)
    assert payload.app is not None and payload.app.computerName == spec.computer_name
    assert payload.deviceId == device_id(spec)


def test_the_fault_camera_fails_from_its_start_on() -> None:
    fault = default_fault(NOW, 15)
    assert fault == CameraFault(FAULT_KEY, FAULT_CAMERA_ID, NOW - timedelta(minutes=50))
    before = check_in(MARKET, fault.since - timedelta(minutes=5), device="d", fault=fault)
    during = check_in(MARKET, NOW, device="d", fault=fault)
    next_day = check_in(MARKET, NOW + timedelta(days=1), device="d", fault=fault)
    assert before.monitoring.status == "running" and camera_problems(before) == []
    # It stays broken until the dataset is replaced.
    assert next_day.monitoring.status == "partial"
    assert during.monitoring.status == "partial"
    assert during.monitoring.errorCameraCount == 1
    assert during.monitoring.healthyCameraCount == during.monitoring.activeCameraCount == 1
    (problem,) = camera_problems(during)
    assert problem.key == str(FAULT_CAMERA_ID)
    assert problem.name == "Wet Section Entrance"
    assert problem.error == FAULT_ERROR
    # The place keeps counting: the session itself is fine, so it is not shown offline.
    assert during.session.status == "running" and during.session.error is None


def test_fault_start_respects_the_camera_wait_across_midnight() -> None:
    assert fault_start(NOW, 60) == NOW - timedelta(minutes=70)
    early = datetime(2026, 11, 30, 0, 20, tzinfo=MANILA)
    assert fault_start(early, 15) == datetime(2026, 11, 29, 23, 30, tzinfo=MANILA)


def test_stored_rows_match_what_ingest_stores() -> None:
    spec = MARKET
    payload = check_in(spec, NOW, device=device_id(spec))
    row = snapshot_row("account-1", spec, payload, NOW + timedelta(seconds=2))
    assert row["enterprise_profile_id"] == "account-1"
    assert row["camera_id"] == "1" and row["camera_name"] == "Main Entrance"
    assert row["captured_at"] == payload.capturedAt
    assert row["unique_count"] == payload.metrics.uniqueCount
    assert row["status"] == "running" and row["running"] is True and row["error"] is None
    stored = json.loads(str(row["payload_json"]))
    assert stored == payload.model_dump(mode="json")
    assert DesktopTelemetryIngest.model_validate(stored) == payload


def test_enterprise_history_collects_the_failing_check_ins() -> None:
    fault = default_fault(NOW, 15)
    history = enterprise_history(
        MARKET, "account-1", NOW, device="d", app_version="0.1.3", fault=fault
    )
    assert history.latest_received is not None and history.latest_received <= NOW
    assert history.failing
    assert all(received >= fault.since for received, _ in history.failing)
    assert history.failing[-1][0] >= NOW - timedelta(seconds=5)
    gaps = [later - earlier for (earlier, _), (later, _) in itertools.pairwise(history.failing)]
    assert all(gap <= MAX_GAP for gap in gaps)
