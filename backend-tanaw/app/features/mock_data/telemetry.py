"""Desktop check-ins built from the daily model, shaped like the desktop app's own telemetry.

A check-in carries the figures since local midnight at its capture time, the app build and
computer, the counting session, processing health and the state of every camera. The same
builder serves the stored history and the live feeder, so both agree with the reports.
"""

from collections.abc import Iterator
from dataclasses import dataclass
from datetime import date, datetime, timedelta

from app.features.mock_data.calendar import day_start, manila_today, open_intervals, to_manila
from app.features.mock_data.catalog import (
    FAULT_CAMERA_ID,
    FAULT_ERROR,
    FAULT_KEY,
    EnterpriseSpec,
)
from app.features.mock_data.daily import DayFigures
from app.features.mock_data.model import figures_at
from app.features.mock_data.seeds import seeded_random, seeded_uuid
from app.features.monitoring.schemas import DesktopTelemetryIngest

HISTORY_DAYS = 42
HISTORY_STEP = timedelta(minutes=15)
TODAY_STEP = timedelta(minutes=5)
# The latest check-in of every place is this close to the run time.
LATEST_CHECK_IN_LEAD = timedelta(seconds=3)
# A place closed at the run time has its desktop app left on: it checked in over this span.
IDLE_CHECK_IN_SPAN = timedelta(hours=1)
DEFAULT_APP_VERSION = "0.1.3"
PROCESSING_PROFILE = "balanced"
FAULT_MINUTES = 50
# The fault lasts at least this long past the camera wait, so its alert is already active.
FAULT_ACTIVE_MARGIN_MINUTES = 10


@dataclass(frozen=True)
class CameraFault:
    """One camera of a place stops counting from ``since`` until the dataset is replaced."""

    enterprise_key: str
    camera_id: int
    since: datetime
    error: str = FAULT_ERROR

    def applies(self, spec: EnterpriseSpec, moment: datetime) -> bool:
        return spec.key == self.enterprise_key and self.since <= moment


def device_id(spec: EnterpriseSpec) -> str:
    """The fixed id of the enterprise's desktop app install (the profile's gateway id)."""
    return str(seeded_uuid(seeded_random(spec.key, "desktop-device")))


def fault_start(now: datetime, wait_minutes: int) -> datetime:
    """When the faulty camera stopped: 50 minutes before the run, or long enough before it that
    the alert has passed the camera wait (the market is open around the clock)."""
    local_now = to_manila(now)
    minutes = max(FAULT_MINUTES, wait_minutes + FAULT_ACTIVE_MARGIN_MINUTES)
    return (local_now - timedelta(minutes=minutes)).replace(microsecond=0)


def history_moments(spec: EnterpriseSpec, day: date) -> Iterator[datetime]:
    """Check-in times of a past day: every 15 minutes while the place is open."""
    for begin, end in open_intervals(spec, day):
        moment = begin
        while moment < end:
            yield moment
            moment += HISTORY_STEP


def today_moments(spec: EnterpriseSpec, now: datetime) -> list[datetime]:
    """Check-ins of the run day: every 5 minutes from opening to ``now``, plus one just before
    ``now``. A place closed at the run time leaves its desktop app on, so it also checked in
    every 5 minutes over the last hour, which keeps it connected in the portal."""
    local_now = to_manila(now).replace(microsecond=0)
    today = manila_today(local_now)
    latest = local_now - LATEST_CHECK_IN_LEAD
    moments: set[datetime] = set()
    open_now = False
    for begin, end in open_intervals(spec, today):
        moment = begin
        while moment < end and moment <= latest:
            moments.add(moment)
            moment += TODAY_STEP
        open_now = open_now or begin <= latest < end
    if not open_now:
        moment = max(day_start(today), latest - IDLE_CHECK_IN_SPAN)
        while moment < latest:
            moments.add(moment)
            moment += TODAY_STEP
    if latest >= day_start(today):
        moments.add(latest)
    return sorted(moments)


def _monitoring(
    spec: EnterpriseSpec, moment: datetime, fault: CameraFault | None
) -> dict[str, object]:
    cameras: list[dict[str, object]] = []
    for camera in spec.cameras:
        failing = fault is not None and fault.applies(spec, moment) and camera.id == fault.camera_id
        cameras.append(
            {
                "cameraId": camera.id,
                "cameraName": camera.name,
                "status": "error" if failing else "running",
                "running": not failing,
                "error": fault.error if failing and fault is not None else None,
                "mode": camera.mode,
                "brand": camera.brand,
            }
        )
    errors = sum(1 for camera in cameras if camera["status"] == "error")
    healthy = len(cameras) - errors
    return {
        "status": "running" if not errors else "partial" if healthy else "error",
        "configuredCameraCount": len(cameras),
        "activeCameraCount": healthy,
        "healthyCameraCount": healthy,
        "startingCameraCount": 0,
        "stoppedCameraCount": 0,
        "errorCameraCount": errors,
        "cameras": cameras,
    }


def check_in(
    spec: EnterpriseSpec,
    moment: datetime,
    *,
    device: str,
    app_version: str | None = None,
    fault: CameraFault | None = None,
    figures: DayFigures | None = None,
) -> DesktopTelemetryIngest:
    """The check-in the desktop app sends at ``moment`` (figures since local midnight)."""
    local = to_manila(moment)
    day_figures = figures if figures is not None else figures_at(spec, local)
    rng = seeded_random(spec.key, local.isoformat(), "check-in")
    first_camera = spec.cameras[0]
    metrics: dict[str, object] = {
        "entries": 0,
        "exits": 0,
        "peakOccupancy": 0,
        "currentOccupancy": 0,
        "uniqueCount": 0,
        "confirmedUniqueCount": 0,
        "degradedUniqueCount": 0,
        "totalEvents": 0,
        "unsubmittedEvents": 0,
        "unsyncedEvents": 0,
        "firstEventAt": None,
        "lastEventAt": None,
    }
    if day_figures is not None:
        metrics.update(
            {
                "entries": day_figures.entries,
                "exits": day_figures.exits,
                "peakOccupancy": day_figures.peak,
                "currentOccupancy": day_figures.occupancy,
                "uniqueCount": day_figures.unique,
                "confirmedUniqueCount": day_figures.unique,
                "totalEvents": day_figures.entries + day_figures.exits,
                "firstEventAt": day_figures.first_event_at,
                "lastEventAt": day_figures.last_event_at,
            }
        )
    fps = round(rng.uniform(9.0, 12.0), 1)
    p50 = round(rng.uniform(18.0, 30.0), 1)
    return DesktopTelemetryIngest.model_validate(
        {
            "deviceId": device,
            "capturedAt": local,
            "app": {
                "version": spec.app_version or app_version or DEFAULT_APP_VERSION,
                "computerName": spec.computer_name,
            },
            "metrics": metrics,
            "session": {
                "running": True,
                "status": "running",
                "error": None,
                "cameraId": first_camera.id,
                "cameraName": first_camera.name,
                "updatedAt": local,
            },
            "health": {
                "analyticsFps": fps,
                "processingProfile": PROCESSING_PROFILE,
                "detectorP50Ms": p50,
                "detectorP95Ms": round(p50 * rng.uniform(1.6, 2.2), 1),
                "processingFrameAgeMs": round(rng.uniform(60.0, 180.0), 1),
                "processingFramesSkipped": 0,
                "modelReady": True,
                "reidReady": True,
                "qualityReidReady": True,
                "reidQueueDepth": 0,
                "qualityReidQueueDepth": 0,
            },
            "monitoring": _monitoring(spec, local, fault),
        }
    )


def received_after(spec: EnterpriseSpec, moment: datetime) -> timedelta:
    """How long after capture TANAW receives a check-in (1-3 seconds)."""
    rng = seeded_random(spec.key, to_manila(moment).isoformat(), "received")
    return timedelta(milliseconds=rng.randint(1000, 3000))


def default_fault(now: datetime, wait_minutes: int) -> CameraFault:
    """The dataset's one fault: the market's wet section camera, which stopped before the run."""
    return CameraFault(FAULT_KEY, FAULT_CAMERA_ID, fault_start(now, wait_minutes))
