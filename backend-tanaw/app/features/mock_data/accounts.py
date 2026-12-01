"""The dataset's enterprise accounts and the existing accounts and settings it builds on."""

from dataclasses import dataclass
from datetime import datetime, timedelta

from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.features.accounts.models import (
    Account,
    AccountRole,
    AccountStatus,
    EnterpriseProfile,
    SystemConfiguration,
)
from app.features.activity_logs.service import resolve_activity_log_retention_days
from app.features.auth.system_settings import (
    ALLOWED_REPORT_DUE_DAYS,
    DEFAULT_REPORT_DUE_DAY,
    REPORT_DUE_DAY_SETTING_KEY,
    load_system_settings_values,
    resolve_choice,
)
from app.features.mock_data.catalog import ENTERPRISES, EnterpriseSpec
from app.features.mock_data.it_people import (
    CUYAB_MISTYPED_EMAIL,
    EXTRA_ENTERPRISES,
    JOANNA_NEW_EMAIL,
    LGU_PEOPLE,
)
from app.features.monitoring.alerts import resolve_camera_wait_minutes

SYSTEM_SETTINGS_ID = "default"
ENTERPRISE_TITLE = "Enterprise Account"
CONNECTED = "Connected"


# Addresses the IT side gives to accounts (personnel, extra places, asked-for email changes).
IT_EMAILS: tuple[str, ...] = (
    *(person.email for person in LGU_PEOPLE),
    JOANNA_NEW_EMAIL,
    *(spec.email for spec in EXTRA_ENTERPRISES),
    CUYAB_MISTYPED_EMAIL,
    "hello@sampaguitagardens.example",
    "admin@riversidesports.example",
    "palengke.sanpedro@sanpedromarket.example",
)


class MockDataError(RuntimeError):
    """The dataset cannot be written or removed; the message says what to do."""


@dataclass(frozen=True)
class DatasetSettings:
    due_day: int
    retention_days: int
    camera_wait_minutes: int


async def load_dataset_settings(db: AsyncSession) -> DatasetSettings:
    record = await db.scalar(
        select(SystemConfiguration).where(SystemConfiguration.id == SYSTEM_SETTINGS_ID)
    )
    values = load_system_settings_values(record)
    due_day = resolve_choice(
        values, REPORT_DUE_DAY_SETTING_KEY, ALLOWED_REPORT_DUE_DAYS, DEFAULT_REPORT_DUE_DAY
    )
    return DatasetSettings(
        due_day=due_day if isinstance(due_day, int) else DEFAULT_REPORT_DUE_DAY,
        retention_days=resolve_activity_log_retention_days(values),
        camera_wait_minutes=resolve_camera_wait_minutes(values),
    )


async def find_preparer(db: AsyncSession) -> Account:
    """The Staff account that reviews and consolidates: the earliest active, activated one."""
    staff = await db.scalar(
        select(Account)
        .where(
            Account.role == AccountRole.STAFF,
            Account.status == AccountStatus.ACTIVE,
            Account.activated_at.is_not(None),
        )
        .order_by(Account.created_at.asc(), Account.id.asc())
        .limit(1)
    )
    if staff is None:
        raise MockDataError(
            "No active LGU Staff account exists. Set TANAW_SEED_DEVELOPMENT_ACCOUNTS=true in "
            ".env, restart the backend so the development accounts are created, then run again."
        )
    return staff


async def find_collisions(db: AsyncSession, seeded_account_ids: set[str]) -> list[str]:
    """Catalog emails and enterprise names already used by accounts this dataset did not make."""
    emails = {spec.email.lower() for spec in ENTERPRISES} | set(IT_EMAILS)
    names = {spec.name.lower() for spec in ENTERPRISES} | {
        spec.name.lower() for spec in EXTRA_ENTERPRISES
    }
    problems: list[str] = []
    email_rows = await db.execute(
        select(Account.id, Account.email).where(func.lower(Account.email).in_(list(emails)))
    )
    for account_id, email in email_rows.tuples():
        if account_id not in seeded_account_ids:
            problems.append(f"The email {email} already belongs to another account.")
    name_rows = await db.execute(
        select(EnterpriseProfile.account_id, EnterpriseProfile.enterprise_name).where(
            func.lower(EnterpriseProfile.enterprise_name).in_(list(names))
        )
    )
    for account_id, name in name_rows.tuples():
        if account_id not in seeded_account_ids:
            problems.append(f"An enterprise named {name} is already registered.")
    return problems


async def active_staff(db: AsyncSession) -> list[Account]:
    """Staff accounts that receive submission notices, as ``create_role_notifications`` picks."""
    return list(
        await db.scalars(
            select(Account)
            .where(
                Account.role == AccountRole.STAFF,
                Account.status == AccountStatus.ACTIVE,
                Account.activated_at.is_not(None),
            )
            .order_by(Account.display_name.asc())
        )
    )


def enterprise_account(
    spec: EnterpriseSpec,
    *,
    account_id: str,
    enterprise_id: str,
    password_hash: str,
    device: str,
    last_check_in_at: datetime | None,
) -> Account:
    """The enterprise's account and profile as IT registered it in January 2024."""
    registered = spec.registered_at
    activated = registered + timedelta(days=1)
    return Account(
        id=account_id,
        email=spec.email.lower(),
        phone=spec.phone,
        password_hash=password_hash,
        role=AccountRole.ENTERPRISE,
        display_name=spec.name,
        title=ENTERPRISE_TITLE,
        status=AccountStatus.ACTIVE,
        activated_at=activated,
        password_changed_at=activated,
        created_at=registered,
        updated_at=activated,
        enterprise_profile=EnterpriseProfile(
            enterprise_id=enterprise_id,
            enterprise_name=spec.name,
            attraction_code=spec.attraction_code,
            attraction_description=spec.attraction_description,
            manager_name=spec.manager,
            barangay=spec.barangay,
            address=spec.address,
            latitude=spec.latitude,
            longitude=spec.longitude,
            location_updated_at=registered,
            building_capacity=spec.capacity,
            gateway_id=device,
            gateway_status=CONNECTED,
            opening_hours_json=spec.hours.model_dump_json(),
            last_check_in_at=last_check_in_at,
            created_at=registered,
            updated_at=activated,
        ),
    )
