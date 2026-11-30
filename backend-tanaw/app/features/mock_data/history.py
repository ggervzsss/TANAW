"""Stored desktop check-in history and the one camera fault of the dataset.

Past days get a check-in every 15 minutes while each place is open; the run day gets one every
5 minutes from opening to the run time. Rows are written directly with their own capture and
receive times (never through the ingest endpoint, which would stamp the run time on them). The
fault's alert is raised by TANAW's own camera alert rules, replaying the failing check-ins.
"""

import json
from dataclasses import dataclass, field
from datetime import datetime, timedelta
from uuid import uuid4

from sqlalchemy import insert, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.features.accounts.models import Account
from app.features.activity_logs.models import ActivityLog
from app.features.mock_data.calendar import manila_today, to_manila
from app.features.mock_data.catalog import EnterpriseSpec
from app.features.mock_data.telemetry import (
    HISTORY_DAYS,
    CameraFault,
    check_in,
    history_moments,
    received_after,
    today_moments,
)
from app.features.monitoring.alerts import (
    AlertEvent,
    evaluate_camera_alerts,
    record_alert_events,
)
from app.features.monitoring.models import EnterpriseTelemetrySnapshot, OperationalAlert
from app.features.monitoring.schemas import DesktopTelemetryIngest

INSERT_BATCH = 2000


@dataclass
class EnterpriseHistory:
    """One enterprise's stored check-ins, and the failing ones of the run day."""

    rows: list[dict[str, object]] = field(default_factory=list)
    failing: list[tuple[datetime, DesktopTelemetryIngest]] = field(default_factory=list)
    latest_received: datetime | None = None


def snapshot_row(
    account_id: str,
    spec: EnterpriseSpec,
    payload: DesktopTelemetryIngest,
    received_at: datetime,
) -> dict[str, object]:
    """The stored snapshot for a check-in, with the columns ``ingest_telemetry`` fills."""
    metrics = payload.metrics
    session = payload.session
    return {
        "id": str(uuid4()),
        "enterprise_profile_id": account_id,
        "enterprise_name": spec.name,
        "camera_id": str(session.cameraId) if session.cameraId is not None else None,
        "camera_name": session.cameraName,
        "captured_at": payload.capturedAt,
        "received_at": received_at,
        "entries": metrics.entries,
        "exits": metrics.exits,
        "current_occupancy": metrics.currentOccupancy,
        "peak_occupancy": metrics.peakOccupancy,
        "unique_count": metrics.uniqueCount,
        "confirmed_unique_count": metrics.confirmedUniqueCount,
        "degraded_unique_count": metrics.degradedUniqueCount,
        "total_events": metrics.totalEvents,
        "unsubmitted_events": metrics.unsubmittedEvents,
        "unsynced_events": metrics.unsyncedEvents,
        "running": session.running,
        "status": session.status,
        "error": session.error,
        "analytics_fps": payload.health.analyticsFps,
        "payload_json": json.dumps(payload.model_dump(mode="json"), sort_keys=True),
    }


def check_in_moments(spec: EnterpriseSpec, now: datetime) -> list[datetime]:
    """Every stored check-in time: the last 41 whole days and the run day up to ``now``."""
    today = manila_today(now)
    moments: list[datetime] = []
    for offset in range(HISTORY_DAYS - 1, 0, -1):
        moments.extend(history_moments(spec, today - timedelta(days=offset)))
    moments.extend(today_moments(spec, now))
    return moments


def enterprise_history(
    spec: EnterpriseSpec,
    account_id: str,
    now: datetime,
    *,
    device: str,
    app_version: str | None,
    fault: CameraFault | None,
) -> EnterpriseHistory:
    history = EnterpriseHistory()
    current = to_manila(now)
    for moment in check_in_moments(spec, now):
        payload = check_in(spec, moment, device=device, app_version=app_version, fault=fault)
        received = min(moment + received_after(spec, moment), current)
        history.rows.append(snapshot_row(account_id, spec, payload, received))
        if history.latest_received is None or received > history.latest_received:
            history.latest_received = received
        if any(camera.status == "error" for camera in payload.monitoring.cameras):
            history.failing.append((received, payload))
    return history


async def insert_snapshots(db: AsyncSession, rows: list[dict[str, object]]) -> None:
    for start in range(0, len(rows), INSERT_BATCH):
        await db.execute(insert(EnterpriseTelemetrySnapshot), rows[start : start + INSERT_BATCH])


async def raise_fault_alert(
    db: AsyncSession,
    account: Account,
    failing: list[tuple[datetime, DesktopTelemetryIngest]],
    *,
    wait_minutes: int,
) -> tuple[OperationalAlert | None, list[str]]:
    """Replay the failing check-ins through TANAW's camera alert rules, as each arrived.

    Returns the alert (Pending until the camera wait has passed, then Active) and the ids of
    the activity records written for it, dated when the alert became active.
    """
    if not failing:
        return None, []
    events: list[AlertEvent] = []
    for received, payload in failing:
        events += await evaluate_camera_alerts(
            db, account, payload, now=received, wait_minutes=wait_minutes
        )
    await record_alert_events(db, events)
    alert = await db.scalar(
        select(OperationalAlert)
        .where(OperationalAlert.enterprise_profile_id == account.id)
        .order_by(OperationalAlert.started_at.desc())
        .limit(1)
    )
    log_ids: list[str] = []
    for _change, started in events:
        logs = await db.scalars(select(ActivityLog).where(ActivityLog.source_id == started.id))
        for log in logs:
            log.timestamp = started.active_at or started.started_at
            log_ids.append(log.id)
    await db.flush()
    return alert, log_ids
