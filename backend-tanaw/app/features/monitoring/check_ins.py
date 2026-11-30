"""One desktop check-in: store the telemetry snapshot and update the live alerts it affects."""

from datetime import datetime

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.features.accounts.models import Account, SystemConfiguration
from app.features.auth.system_settings import (
    load_system_settings_values,
    resolve_busy_alert_percent,
)
from app.features.monitoring.alerts import (
    evaluate_busy_alert,
    evaluate_camera_alerts,
    record_alert_events,
    resolve_camera_wait_minutes,
    utc_now,
)
from app.features.monitoring.schemas import DesktopTelemetryIngest, TelemetrySnapshotSummary
from app.features.monitoring.telemetry import ingest_telemetry

SYSTEM_SETTINGS_ID = "default"


async def record_desktop_check_in(
    db: AsyncSession,
    account: Account,
    payload: DesktopTelemetryIngest,
    *,
    now: datetime | None = None,
    busy_alerts: bool = True,
) -> TelemetrySnapshotSummary:
    """Store a check-in, then start or end the busy and camera alerts it shows (at ``now``,
    the time it arrived). ``busy_alerts=False`` leaves the busy alert alone."""
    snapshot = await ingest_telemetry(db, account, payload)
    moment = now or utc_now()
    record = await db.scalar(
        select(SystemConfiguration).where(SystemConfiguration.id == SYSTEM_SETTINGS_ID)
    )
    settings = load_system_settings_values(record)
    events = (
        await evaluate_busy_alert(
            db, account, payload, now=moment, trigger_percent=resolve_busy_alert_percent(settings)
        )
        if busy_alerts
        else []
    )
    events += await evaluate_camera_alerts(
        db, account, payload, now=moment, wait_minutes=resolve_camera_wait_minutes(settings)
    )
    await record_alert_events(db, events)
    return snapshot
