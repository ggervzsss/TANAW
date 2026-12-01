"""``mock-data``: generate, remove, inspect and keep alive the development dataset.

    mock-data on [--now ISO] [--bundle PATH]   replace any dataset with a fresh one
    mock-data off                              remove the dataset
    mock-data feed [--interval 30]             send live check-ins until the dataset goes
    mock-data status                           show what is there

Every command refuses to run in production and needs the database at the current migration.
"""

import argparse
import asyncio
import json
import logging
import os
import sys
from datetime import datetime
from pathlib import Path
from typing import Any

from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker

from app.core.config import get_settings
from app.db.migrations import DatabaseMigrationError, validate_database_migration_head
from app.db.session import AsyncSessionLocal, engine
from app.features.accounts.models import Account
from app.features.mock_data.accounts import MockDataError, find_collisions
from app.features.mock_data.bundle import build_desktop_bundle
from app.features.mock_data.calendar import to_manila
from app.features.mock_data.catalog import DEFAULT_ACCOUNT_PASSWORD
from app.features.mock_data.feeder import FEED_INTERVAL_SECONDS, run_feeder
from app.features.mock_data.marker import load_marker
from app.features.mock_data.removal import remove_dataset, remove_mock_data
from app.features.mock_data.writer import DEFAULT_BUNDLE_PATH, write_mock_data
from app.features.monitoring.alerts import utc_now
from app.features.monitoring.models import EnterpriseTelemetrySnapshot, OperationalAlert
from app.features.reporting.models import EnterpriseReportSubmission, FinalReport

PASSWORD_ENV = "TANAW_MOCK_ACCOUNT_PASSWORD"
BUNDLE_ENV = "TANAW_MOCK_BUNDLE_PATH"


def main(argv: list[str] | None = None) -> None:
    args = parse_args(argv)
    try:
        output = asyncio.run(run(args))
    except MockDataError as exc:
        raise SystemExit(str(exc)) from None
    except DatabaseMigrationError as exc:
        raise SystemExit(str(exc)) from None
    if output is not None:
        print(json.dumps(output, indent=2, sort_keys=True))


def parse_args(argv: list[str] | None = None) -> argparse.Namespace:
    parser = argparse.ArgumentParser(
        prog="mock-data", description="Manage TANAW's generated development dataset."
    )
    commands = parser.add_subparsers(dest="command", required=True)
    on = commands.add_parser("on", help="Generate the dataset, replacing any existing one.")
    on.add_argument(
        "--now",
        type=parse_now,
        default=None,
        help="Generate as of this ISO time (with an offset) instead of the current time.",
    )
    on.add_argument(
        "--bundle",
        type=Path,
        default=None,
        help=f"Where to write the desktop bundle (default {DEFAULT_BUNDLE_PATH}).",
    )
    commands.add_parser("off", help="Remove the dataset.")
    feed = commands.add_parser("feed", help="Send live check-ins until the dataset is removed.")
    feed.add_argument("--interval", type=float, default=FEED_INTERVAL_SECONDS)
    commands.add_parser("status", help="Show whether the dataset is present.")
    return parser.parse_args(argv)


def parse_now(value: str) -> datetime:
    try:
        moment = datetime.fromisoformat(value)
    except ValueError:
        raise argparse.ArgumentTypeError(
            "Use an ISO time such as 2026-11-30T18:00:00+08:00."
        ) from None
    if moment.tzinfo is None:
        raise argparse.ArgumentTypeError("Give the time with its offset, e.g. +08:00.")
    return moment


def account_password() -> str:
    return os.environ.get(PASSWORD_ENV) or DEFAULT_ACCOUNT_PASSWORD


def bundle_path(value: Path | None) -> Path:
    if value is not None:
        return value
    configured = os.environ.get(BUNDLE_ENV)
    return Path(configured) if configured else DEFAULT_BUNDLE_PATH


async def run(args: argparse.Namespace) -> dict[str, Any] | None:
    if get_settings().is_production:
        raise MockDataError("Refusing to manage generated data in production.")
    async with engine.connect() as connection:
        await validate_database_migration_head(connection)
    if args.command == "on":
        return await turn_on(
            AsyncSessionLocal,
            now=args.now or utc_now(),
            password=account_password(),
            bundle=bundle_path(args.bundle),
        )
    if args.command == "off":
        return await turn_off(AsyncSessionLocal)
    if args.command == "status":
        return await dataset_status(AsyncSessionLocal)
    logging.basicConfig(level=logging.INFO, format="%(message)s", stream=sys.stdout)
    reason = await run_feeder(AsyncSessionLocal, interval=args.interval)
    logging.getLogger("tanaw.mock_data.feeder").info(reason)
    return None


async def turn_on(
    sessions: async_sessionmaker[AsyncSession],
    *,
    now: datetime,
    password: str,
    bundle: Path,
) -> dict[str, Any]:
    """Replace any dataset with a fresh one as of ``now`` in one transaction, then write the
    desktop bundle. Nothing is deleted when a generated email or name is already taken."""
    staged = bundle.with_name(f".{bundle.name}.partial")
    async with sessions() as db:
        previous = await load_marker(db)
        seeded = (
            set(previous.enterprise_account_ids) | set(previous.lgu_account_ids)
            if previous
            else set()
        )
        problems = await find_collisions(db, seeded)
        if problems:
            raise MockDataError(" ".join(problems))
        replaced = await remove_dataset(db, previous) if previous is not None else None
        result = await write_mock_data(db, now=now, password=password)
        desktop_bundle = build_desktop_bundle(
            now=now,
            enterprise_id=result.desktop_enterprise_id,
            reports=result.desktop_reports,
            due_day=result.due_day,
            generated_at=to_manila(now),
        )
        try:
            bundle.parent.mkdir(parents=True, exist_ok=True)
            staged.write_text(json.dumps(desktop_bundle, indent=1, sort_keys=True))
        except OSError as exc:
            raise MockDataError(f"Could not write the desktop bundle to {bundle}: {exc}") from exc
        await db.commit()
    staged.replace(bundle)
    return {
        **result.summary,
        "bundlePath": str(bundle),
        "bundleDays": len(desktop_bundle["days"]),
        "replaced": replaced,
    }


async def turn_off(sessions: async_sessionmaker[AsyncSession]) -> dict[str, Any]:
    async with sessions() as db:
        removed = await remove_mock_data(db)
        await db.commit()
    if removed is None:
        return {"status": "absent"}
    return {"status": "removed", **removed}


async def dataset_status(sessions: async_sessionmaker[AsyncSession]) -> dict[str, Any]:
    async with sessions() as db:
        marker = await load_marker(db)
        if marker is None:
            return {"status": "absent"}
        accounts = marker.enterprise_account_ids
        present = await db.scalar(select(func.count(Account.id)).where(Account.id.in_(accounts)))
        reports = await db.scalar(
            select(func.count(EnterpriseReportSubmission.id)).where(
                EnterpriseReportSubmission.enterprise_profile_id.in_(accounts)
            )
        )
        finals = await db.scalar(
            select(func.count(FinalReport.id)).where(FinalReport.id.in_(marker.final_report_ids))
        )
        latest = await db.scalar(
            select(func.max(EnterpriseTelemetrySnapshot.received_at)).where(
                EnterpriseTelemetrySnapshot.enterprise_profile_id.in_(accounts)
            )
        )
        alerts = list(
            await db.scalars(
                select(OperationalAlert.status).where(
                    OperationalAlert.enterprise_profile_id.in_(accounts)
                )
            )
        )
    return {
        "status": "present",
        "datasetId": marker.dataset_id,
        "generatedAt": marker.generated_at,
        "desktop": marker.desktop,
        "enterpriseAccounts": present,
        "intakeReports": reports,
        "finalReports": finals,
        "latestCheckIn": to_manila(latest).isoformat() if latest is not None else None,
        "alerts": {status: alerts.count(status) for status in sorted(set(alerts))},
        "fault": marker.fault,
    }
