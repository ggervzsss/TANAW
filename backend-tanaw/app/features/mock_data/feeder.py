"""Keep the generated places checking in, as their desktop apps would, every 30 seconds.

Each tick sends one check-in for every generated place, built from the same daily model as the
stored history, through TANAW's own check-in handling (snapshot, gateway state and camera
alerts). Desktop apps stay on outside opening hours, so closed places check in too, with the
day's figures unchanged. The desktop enterprise's figures stay as they were at the run time:
from then on its real desktop app does the counting, and the feeder leaves it alone once that
app checks in. The loop stops when the dataset is removed or replaced.
"""

import asyncio
import logging
from collections.abc import Callable
from dataclasses import dataclass, field
from datetime import datetime

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker

from app.core.config import get_settings
from app.features.accounts.models import Account, AccountStatus
from app.features.mock_data.calendar import manila_today, to_manila
from app.features.mock_data.catalog import ENTERPRISES_BY_KEY
from app.features.mock_data.marker import DatasetMarker, load_marker
from app.features.mock_data.model import day_figures
from app.features.mock_data.telemetry import CameraFault, check_in
from app.features.monitoring.alerts import utc_now
from app.features.monitoring.check_ins import record_desktop_check_in
from app.features.monitoring.models import EnterpriseTelemetrySnapshot

FEED_INTERVAL_SECONDS = 30
# The busy rule compares the live count with the hour's average on past days, so the steady
# rise of a generated day (every opening hour, for instance) would read as busier than usual
# several times a day. The dataset shows one problem only (the camera fault), so the feeder
# leaves busy alerts alone; a real desktop app's check-ins still get them.
FEED_BUSY_ALERTS = False
logger = logging.getLogger("tanaw.mock_data.feeder")


@dataclass
class FeedState:
    dataset_id: str
    # Desktop enterprises whose real desktop app has taken over.
    handed_over: set[str] = field(default_factory=set)


@dataclass
class TickResult:
    sent: int = 0
    handed_over: int = 0
    failed: int = 0
    stop: str | None = None

    def line(self, moment: datetime) -> str:
        return (
            f"{to_manila(moment).isoformat(timespec='seconds')} check-ins sent {self.sent}, "
            f"desktop in use {self.handed_over}, failed {self.failed}"
        )


def marker_fault(marker: DatasetMarker) -> CameraFault | None:
    fault = marker.fault
    if not fault:
        return None
    return CameraFault(
        enterprise_key=str(fault["enterpriseKey"]),
        camera_id=int(fault["cameraId"]),
        since=datetime.fromisoformat(str(fault["startedAt"])),
        error=str(fault["error"]),
    )


async def desktop_took_over(
    db: AsyncSession, account_id: str, device: str, since: datetime
) -> bool:
    """Whether another desktop app (a different device id) checked in after the dataset."""
    other = await db.scalar(
        select(EnterpriseTelemetrySnapshot.id)
        .where(
            EnterpriseTelemetrySnapshot.enterprise_profile_id == account_id,
            EnterpriseTelemetrySnapshot.received_at > since,
            ~EnterpriseTelemetrySnapshot.payload_json.contains(f'"deviceId": "{device}"'),
        )
        .limit(1)
    )
    return other is not None


async def feed_once(
    sessions: async_sessionmaker[AsyncSession], state: FeedState, now: datetime
) -> TickResult:
    """Send this tick's check-ins. Each place is its own transaction, so one failure does not
    stop the others."""
    result = TickResult()
    async with sessions() as db:
        marker = await load_marker(db)
    if marker is None:
        result.stop = "The generated dataset was removed."
        return result
    if marker.dataset_id != state.dataset_id:
        result.stop = "The generated dataset was replaced."
        return result
    fault = marker_fault(marker)
    app_version = get_settings().desktop_latest_app_version
    for account_id in marker.enterprise_account_ids:
        spec = ENTERPRISES_BY_KEY.get(marker.enterprise_keys.get(account_id, ""))
        device = marker.device_ids.get(account_id)
        if spec is None or device is None:
            continue
        try:
            async with sessions() as db:
                if spec.is_desktop and (
                    account_id in state.handed_over
                    or await desktop_took_over(db, account_id, device, marker.generated_at_time)
                ):
                    state.handed_over.add(account_id)
                    result.handed_over += 1
                    continue
                account = await db.scalar(select(Account).where(Account.id == account_id))
                if account is None or account.status != AccountStatus.ACTIVE:
                    continue
                # The desktop enterprise counted nothing more after the run time.
                figures = (
                    day_figures(spec, manila_today(now), min(now, marker.generated_at_time))
                    if spec.is_desktop
                    else None
                )
                payload = check_in(
                    spec,
                    now,
                    device=device,
                    app_version=app_version,
                    fault=fault,
                    figures=figures,
                )
                await record_desktop_check_in(
                    db, account, payload, now=now, busy_alerts=FEED_BUSY_ALERTS
                )
                await db.commit()
                result.sent += 1
        except Exception:
            result.failed += 1
            logger.exception("Check-in for %s failed.", spec.name)
    return result


async def run_feeder(
    sessions: async_sessionmaker[AsyncSession],
    *,
    interval: float = FEED_INTERVAL_SECONDS,
    clock: Callable[[], datetime] = utc_now,
    max_ticks: int | None = None,
) -> str:
    """Feed until the dataset is removed or replaced (or ``max_ticks`` ticks have run).

    Returns why it stopped.
    """
    marker = None
    while marker is None:
        try:
            async with sessions() as db:
                marker = await load_marker(db)
        except Exception:
            logger.exception("Could not read the generated dataset; retrying.")
            await asyncio.sleep(interval)
            continue
        if marker is None:
            return "No generated dataset is present."
    state = FeedState(dataset_id=marker.dataset_id)
    ticks = 0
    while max_ticks is None or ticks < max_ticks:
        ticks += 1
        now = clock()
        try:
            result = await feed_once(sessions, state, now)
        except Exception:
            logger.exception("Check-in tick failed.")
        else:
            if result.stop is not None:
                return result.stop
            logger.info(result.line(now))
        if max_ticks is None or ticks < max_ticks:
            await asyncio.sleep(interval)
    return "Stopped after the requested number of ticks."
