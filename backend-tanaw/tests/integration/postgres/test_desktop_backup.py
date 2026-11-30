import json
from collections.abc import AsyncIterator
from datetime import UTC, datetime, timedelta
from typing import Any
from uuid import uuid4
from zoneinfo import ZoneInfo

import pytest
import pytest_asyncio
from sqlalchemy import delete, select

from app.features.accounts.models import (
    Account,
    AccountRole,
    AccountStatus,
    EnterpriseProfile,
)
from app.features.monitoring.backups import (
    DesktopBackupConflictError,
    get_desktop_backup,
    save_desktop_backup,
)
from app.features.monitoring.models import DesktopLocalBackup
from app.features.monitoring.schemas import DesktopBackupUpload
from tests.support.postgres import PostgresRuntime, open_postgres_runtime

TEST_PREFIX = "tanaw-backup-pg-"
TEST_EMAIL_PATTERN = f"{TEST_PREFIX}%@example.com"


@pytest_asyncio.fixture
async def postgres_runtime() -> AsyncIterator[PostgresRuntime]:
    async with open_postgres_runtime(_clean_rows) as runtime:
        yield runtime


async def _clean_rows(runtime: PostgresRuntime) -> None:
    async with runtime.sessions() as db:
        account_ids = list(
            await db.scalars(select(Account.id).where(Account.email.like(TEST_EMAIL_PATTERN)))
        )
        if account_ids:
            await db.execute(
                delete(DesktopLocalBackup).where(
                    DesktopLocalBackup.enterprise_profile_id.in_(account_ids)
                )
            )
            await db.execute(delete(Account).where(Account.id.in_(account_ids)))
        await db.commit()


@pytest.mark.asyncio
async def test_latest_backup_replaces_the_previous_copy_per_enterprise(
    postgres_runtime: PostgresRuntime,
) -> None:
    now = datetime.now(UTC)
    first = _enterprise("first")
    second = _enterprise("second")
    async with postgres_runtime.sessions() as db:
        db.add_all([first, second])
        await db.flush()

        assert await get_desktop_backup(db, first) is None
        saved = await save_desktop_backup(
            db, first, _upload(now - timedelta(hours=1), entries=5, base=None)
        )
        assert (saved.revision, saved.days, saved.drafts, saved.submissions, saved.cameras) == (
            1,
            1,
            1,
            1,
            1,
        )
        replaced = await save_desktop_backup(db, first, _upload(now, entries=9, base=1))
        assert replaced.revision == 2
        await save_desktop_backup(db, second, _upload(now, entries=2, base=None))
        await db.commit()

    async with postgres_runtime.sessions() as db:
        backup = await get_desktop_backup(db, first)
        assert backup is not None
        assert backup.revision == 2
        assert first.enterprise_profile is not None
        assert backup.enterpriseId == first.enterprise_profile.enterprise_id
        assert backup.capturedAt == now
        assert backup.days[0].metrics["entries"] == 9
        assert backup.schemaVersion == 2
        assert backup.doorwayCheckpoint is not None
        assert backup.doorwayCheckpoint.balance == 3
        assert backup.doorwayCheckpoint.throughAt == now
        assert backup.drafts[0].draftKey == "period:November 2026"
        assert backup.submissions[0].submissionId == "SUB-OCT"
        rows = await db.scalar(
            select(DesktopLocalBackup).where(DesktopLocalBackup.enterprise_profile_id == first.id)
        )
        assert rows is not None
        assert (rows.day_count, rows.submission_count) == (1, 1)
        assert rows.schema_version == 2
        assert json.loads(rows.payload_json)["doorwayCheckpoint"]["balance"] == 3
        other = await get_desktop_backup(db, second)
        assert other is not None
        assert other.revision == 1
        assert other.days[0].metrics["entries"] == 2


@pytest.mark.asyncio
async def test_a_delayed_upload_from_the_same_base_keeps_the_newer_copy(
    postgres_runtime: PostgresRuntime,
) -> None:
    now = datetime.now(UTC)
    enterprise = _enterprise("stale")
    async with postgres_runtime.sessions() as db:
        db.add(enterprise)
        await db.flush()
        await save_desktop_backup(db, enterprise, _upload(now, entries=4, base=None))
        await save_desktop_backup(db, enterprise, _upload(now, entries=9, base=1))

        with pytest.raises(DesktopBackupConflictError):
            await save_desktop_backup(
                db, enterprise, _upload(now - timedelta(hours=1), entries=1, base=1)
            )

        backup = await get_desktop_backup(db, enterprise)
        assert backup is not None
        assert (backup.revision, backup.days[0].metrics["entries"]) == (2, 9)


@pytest.mark.asyncio
async def test_a_second_desktop_with_a_newer_timestamp_cannot_replace_an_unmerged_copy(
    postgres_runtime: PostgresRuntime,
) -> None:
    now = datetime.now(UTC)
    enterprise = _enterprise("two-devices")
    async with postgres_runtime.sessions() as db:
        db.add(enterprise)
        await db.flush()
        # The first desktop saves the only recoverable copy.
        await save_desktop_backup(
            db, enterprise, _upload(now, entries=40, base=None, device="desktop-a")
        )

        # A second desktop that never merged it uploads a later, partial snapshot.
        with pytest.raises(DesktopBackupConflictError):
            await save_desktop_backup(
                db,
                enterprise,
                _upload(now + timedelta(hours=2), entries=1, base=None, device="desktop-b"),
            )

        backup = await get_desktop_backup(db, enterprise)
        assert backup is not None
        assert (backup.deviceId, backup.days[0].metrics["entries"]) == ("desktop-a", 40)

        # Once it merged revision 1, its upload is accepted.
        merged = await save_desktop_backup(
            db,
            enterprise,
            _upload(now + timedelta(hours=2), entries=41, base=1, device="desktop-b"),
        )
        assert merged.revision == 2


@pytest.mark.asyncio
async def test_v1_backup_can_be_read_and_replaced_by_a_balance_only_backup(
    postgres_runtime: PostgresRuntime,
) -> None:
    now = datetime(2026, 11, 16, 4, tzinfo=UTC)
    enterprise = _enterprise("cutover")
    async with postgres_runtime.sessions() as db:
        db.add(enterprise)
        await db.flush()
        db.add(
            DesktopLocalBackup(
                enterprise_profile_id=enterprise.id,
                revision=1,
                device_id="desktop-1",
                captured_at=now,
                received_at=now,
                schema_version=1,
                day_count=0,
                draft_count=0,
                submission_count=0,
                camera_count=0,
                payload_json=json.dumps(
                    {"schemaVersion": 1, "deviceId": "desktop-1", "capturedAt": now.isoformat()}
                ),
            )
        )
        await db.commit()

    async with postgres_runtime.sessions() as db:
        legacy = await get_desktop_backup(db, enterprise)
        assert legacy is not None
        assert legacy.schemaVersion == 1
        assert legacy.doorwayCheckpoint is None
        checkpoint = _upload(now, entries=0, base=1).doorwayCheckpoint
        payload = DesktopBackupUpload(
            schemaVersion=2, baseRevision=1, capturedAt=now, doorwayCheckpoint=checkpoint
        )
        assert (await save_desktop_backup(db, enterprise, payload)).revision == 2
        await db.commit()

    async with postgres_runtime.sessions() as db:
        restored = await get_desktop_backup(db, enterprise)
        assert restored is not None
        assert restored.schemaVersion == 2
        assert restored.days == []
        assert restored.doorwayCheckpoint == checkpoint


def _upload(
    captured_at: datetime, *, entries: int, base: int | None, device: str = "desktop-1"
) -> DesktopBackupUpload:
    values: dict[str, Any] = {
        "schemaVersion": 2,
        "deviceId": device,
        "capturedAt": captured_at,
        "baseRevision": base,
        "doorwayCheckpoint": {
            "version": 1,
            "businessDate": captured_at.astimezone(ZoneInfo("Asia/Manila")).date(),
            "balance": 3,
            "throughAt": captured_at,
        },
        "days": [
            {
                "businessDate": "2026-11-16",
                "finalized": False,
                "metrics": {"business_date": "2026-11-16", "entries": entries},
            }
        ],
        "drafts": [
            {
                "draftKey": "period:November 2026",
                "period": "November 2026",
                "payload": {"origins": {}},
                "updatedAt": captured_at,
            }
        ],
        "submissions": [
            {
                "reportId": "REP-OCT",
                "submissionId": "SUB-OCT",
                "period": "October 2026",
                "submittedAt": captured_at,
                "uniqueCount": 3,
                "payload": {"status": "Submitted"},
            }
        ],
        "cameras": [
            {
                "id": 1,
                "name": "Main entrance",
                "cameraHost": "192.168.1.21",
                "rtsp": "rtsp://192.168.1.21/stream2",
                "processingProfile": "auto",
                "confidence": 0.35,
                "config": {"tripwire": 50},
            }
        ],
    }
    return DesktopBackupUpload.model_validate(values)


def _enterprise(label: str) -> Account:
    suffix = uuid4().hex[:20]
    account_id = f"{TEST_PREFIX}{suffix}"[:36]
    return Account(
        id=account_id,
        email=f"{TEST_PREFIX}{label}-{suffix}@example.com",
        password_hash="integration-test-password-hash",
        role=AccountRole.ENTERPRISE,
        display_name=f"Backup {label}",
        title="Enterprise Representative",
        status=AccountStatus.ACTIVE,
        activated_at=datetime.now(UTC),
        enterprise_profile=EnterpriseProfile(
            account_id=account_id,
            enterprise_id=f"BACKUP-{label}-{suffix}",
            enterprise_name=f"Backup {label}",
            attraction_code="413",
            manager_name="Backup Manager",
            barangay="Nueva",
            building_capacity=100,
        ),
    )
