import json
import logging
from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.db.session import get_db
from app.features.accounts.dependencies import (
    get_current_account,
)
from app.features.accounts.models import Account, AccountRole, SystemConfiguration
from app.features.accounts.service import (
    get_account_preferences,
    set_account_preferences,
)
from app.features.activity_logs.service import (
    record_activity_log as record_auth_log,
)
from app.features.auth.schemas import (
    AccountPreferences,
    MaintenanceNoticePayload,
    SystemSettingsPayload,
)
from app.features.auth.system_settings import (
    MAINTENANCE_MESSAGE_KEY,
    changed_system_settings,
    describe_setting_value,
    describe_system_settings_change,
    load_system_settings_values,
    merge_system_settings_values,
    resolve_maintenance_notice,
    system_settings_consistency_errors,
    system_settings_patch_errors,
)

logger = logging.getLogger(__name__)

SYSTEM_SETTINGS_ID = "default"
router = APIRouter(prefix="/auth", tags=["account settings"])


@router.get("/preferences", response_model=AccountPreferences)
async def get_preferences(
    account: Annotated[Account, Depends(get_current_account)],
) -> AccountPreferences:
    values = get_account_preferences(account)
    return AccountPreferences.model_validate(values)


@router.patch("/preferences", response_model=AccountPreferences)
async def update_preferences(
    payload: AccountPreferences,
    account: Annotated[Account, Depends(get_current_account)],
    db: Annotated[AsyncSession, Depends(get_db, scope="function")],
) -> AccountPreferences:
    values = get_account_preferences(account)
    patch_values = payload.model_dump(mode="json", exclude_unset=True)
    values.update(patch_values)
    set_account_preferences(account, values)
    await db.flush()
    return AccountPreferences.model_validate(values)


@router.get("/system-settings", response_model=SystemSettingsPayload)
async def get_system_settings(
    _: Annotated[Account, Depends(get_current_account)],
    db: Annotated[AsyncSession, Depends(get_db, scope="function")],
) -> SystemSettingsPayload:
    record = await db.scalar(
        select(SystemConfiguration).where(SystemConfiguration.id == SYSTEM_SETTINGS_ID)
    )
    return SystemSettingsPayload(
        values=load_system_settings_values(record),
        updatedBy=record.updated_by if record else None,
        updatedAt=record.updated_at if record else None,
    )


@router.get("/system-notice", response_model=MaintenanceNoticePayload)
async def get_system_notice(
    db: Annotated[AsyncSession, Depends(get_db, scope="function")],
) -> MaintenanceNoticePayload:
    """The maintenance notice, if one is on: the sign-in screens show it before anyone signs in."""
    record = await db.scalar(
        select(SystemConfiguration).where(SystemConfiguration.id == SYSTEM_SETTINGS_ID)
    )
    notice = resolve_maintenance_notice(load_system_settings_values(record))
    if notice is None:
        return MaintenanceNoticePayload()
    return MaintenanceNoticePayload(
        message=notice.message, startsAt=notice.starts_at, endsAt=notice.ends_at
    )


@router.patch("/system-settings", response_model=SystemSettingsPayload)
async def update_system_settings(
    payload: SystemSettingsPayload,
    account: Annotated[Account, Depends(get_current_account)],
    db: Annotated[AsyncSession, Depends(get_db, scope="function")],
) -> SystemSettingsPayload:
    if account.role != AccountRole.IT:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN, detail="IT Personnel access required."
        )
    patch = dict(payload.values)
    if isinstance(patch.get(MAINTENANCE_MESSAGE_KEY), str):
        patch[MAINTENANCE_MESSAGE_KEY] = str(patch[MAINTENANCE_MESSAGE_KEY]).strip()
    errors = system_settings_patch_errors(patch)
    if errors:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT, detail=" ".join(errors)
        )
    record = await db.scalar(
        select(SystemConfiguration).where(SystemConfiguration.id == SYSTEM_SETTINGS_ID)
    )
    if record is None:
        # The column default applies only on INSERT, so start the new row with no values.
        record = SystemConfiguration(id=SYSTEM_SETTINGS_ID, values_json="{}")
        db.add(record)
    current_values = load_system_settings_values(record)
    values = merge_system_settings_values(current_values, patch)
    errors = system_settings_consistency_errors(values)
    if errors:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT, detail=" ".join(errors)
        )
    changes = changed_system_settings(current_values, patch)
    record.values_json = json.dumps(values, sort_keys=True)
    record.updated_by = account.display_name
    await db.flush()
    await db.refresh(record)
    await record_auth_log(
        db,
        group="Settings & Maintenance",
        severity="Success",
        actor=account.display_name,
        actor_role="IT Personnel",
        action="Update System Settings",
        target="TANAW Configuration",
        summary=describe_system_settings_change(account.display_name, changes),
        source_id=record.id,
        it_detail=(
            "; ".join(
                f"{change.key}: {describe_setting_value(change.previous)}"
                f" → {describe_setting_value(change.value)}"
                for change in changes
            )
            or None
        ),
        metadata={"changedKeys": ",".join(change.key for change in changes)},
    )
    return SystemSettingsPayload(
        values=values,
        updatedBy=record.updated_by,
        updatedAt=record.updated_at,
    )
