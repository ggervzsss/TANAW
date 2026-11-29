import json
from datetime import UTC, datetime
from unittest.mock import AsyncMock, MagicMock

import pytest
from fastapi import HTTPException

from app.features.accounts.models import Account, AccountRole, AccountStatus, SystemConfiguration
from app.features.activity_logs.service import ALLOWED_LOG_RETENTION_DAYS
from app.features.auth import settings_router
from app.features.auth.schemas import SystemSettingsPayload
from app.features.auth.service import ALLOWED_LOGIN_ATTEMPT_LIMITS, ALLOWED_LOGIN_LOCK_MINUTES
from app.features.auth.system_settings import (
    SYSTEM_SETTING_RULES,
    SystemSettingValue,
    changed_system_settings,
    describe_setting_value,
    describe_system_settings_change,
    load_system_settings_values,
    merge_system_settings_values,
    resolve_busy_alert_percent,
    resolve_maintenance_notice,
    system_settings_consistency_errors,
    system_settings_patch_errors,
)
from app.features.monitoring.alerts import ALLOWED_CAMERA_WAIT_MINUTES


def test_system_settings_patch_preserves_unrelated_values() -> None:
    current: dict[str, str | bool | int] = {
        "security.loginAttemptLimit": 5,
        "display.timeFormat": "12-hour",
        "notifications.cameraSessionErrorAlerts": True,
    }

    updated = merge_system_settings_values(
        current, {"notifications.cameraSessionErrorAlerts": False}
    )

    assert updated == {
        "security.loginAttemptLimit": 5,
        "display.timeFormat": "12-hour",
        "notifications.cameraSessionErrorAlerts": False,
    }
    assert current["notifications.cameraSessionErrorAlerts"] is True


def test_every_allowed_setting_value_is_accepted() -> None:
    patch: dict[str, SystemSettingValue] = {
        "security.loginAttemptLimit": 10,
        "security.loginLockMinutes": 60,
        "logs.retentionDays": 365,
        "display.timeFormat": "24-hour",
        "display.dateFormat": "yyyy-MM-dd",
        "monitoring.cameraWaitMinutes": 5,
        "security.idleSignOutMinutes": 0,
        "monitoring.busyAlertPercent": 100,
        "notifications.cameraAlertRecipients": "admin-it",
        "reports.dueDay": 15,
        "maintenance.noticeEnabled": True,
        "maintenance.noticeMessage": "TANAW is updated tonight.",
        "maintenance.startsAt": "2026-12-01T22:00:00+08:00",
        "maintenance.endsAt": "",
    }

    assert system_settings_patch_errors(patch) == []
    for date_format in ("MMM d, yyyy", "d MMM yyyy", "MM/dd/yyyy", "yyyy-MM-dd"):
        assert system_settings_patch_errors({"display.dateFormat": date_format}) == []


@pytest.mark.parametrize(
    "patch",
    (
        {"notifications.cameraSessionErrorAlerts": True},
        {"security.loginAttemptLimit": 4},
        {"security.loginAttemptLimit": "5"},
        {"security.loginAttemptLimit": True},
        {"logs.retentionDays": 30},
        {"display.timeFormat": "military"},
        {"display.dateFormat": "dd.MM.yyyy"},
        {"monitoring.cameraWaitMinutes": 1},
        {"security.idleSignOutMinutes": 45},
        {"reports.dueDay": 31},
        {"notifications.cameraAlertRecipients": "everyone"},
        {"maintenance.noticeEnabled": "yes"},
        {"maintenance.noticeMessage": "x" * 241},
        {"maintenance.noticeMessage": 5},
        {"maintenance.startsAt": "tomorrow"},
        {"maintenance.endsAt": "2026-12-01T22:00:00"},
    ),
)
def test_unknown_keys_and_values_are_rejected(patch: dict[str, SystemSettingValue]) -> None:
    assert len(system_settings_patch_errors(patch)) == 1


def test_setting_rules_match_the_values_each_feature_accepts() -> None:
    def allowed(key: str) -> set[str | int]:
        return set(SYSTEM_SETTING_RULES[key].allowed_values)

    assert allowed("security.loginAttemptLimit") == set(ALLOWED_LOGIN_ATTEMPT_LIMITS)
    assert allowed("security.loginLockMinutes") == set(ALLOWED_LOGIN_LOCK_MINUTES)
    assert allowed("logs.retentionDays") == set(ALLOWED_LOG_RETENTION_DAYS)
    assert allowed("monitoring.cameraWaitMinutes") == set(ALLOWED_CAMERA_WAIT_MINUTES)


def test_activity_summary_names_only_the_settings_that_changed() -> None:
    current: dict[str, SystemSettingValue] = {
        "display.timeFormat": "12-hour",
        "logs.retentionDays": 180,
    }
    patch: dict[str, SystemSettingValue] = {
        "display.timeFormat": "24-hour",
        "logs.retentionDays": 180,
        "display.dateFormat": "d MMM yyyy",
    }

    changes = changed_system_settings(current, patch)

    assert [change.key for change in changes] == ["display.timeFormat", "display.dateFormat"]
    assert changes[1].previous is None
    assert (
        describe_system_settings_change("Jose Reyes", changes)
        == "Jose Reyes changed Time format and Date format."
    )
    assert describe_system_settings_change("Jose Reyes", []) == (
        "Jose Reyes saved system settings without changing them."
    )


def _it_account() -> Account:
    return Account(
        id="it-1",
        email="it@example.com",
        password_hash="hash",
        role=AccountRole.IT,
        display_name="Jose Reyes",
        title="IT Personnel",
        status=AccountStatus.ACTIVE,
    )


@pytest.mark.asyncio
async def test_saving_an_unknown_setting_is_rejected_before_anything_is_stored() -> None:
    db = MagicMock()
    db.scalar = AsyncMock()

    with pytest.raises(HTTPException) as raised:
        await settings_router.update_system_settings(
            SystemSettingsPayload(values={"display.dateFormat": "dd.MM.yyyy"}),
            _it_account(),
            db,
        )

    assert raised.value.status_code == 422
    db.scalar.assert_not_awaited()


@pytest.mark.asyncio
async def test_saving_settings_logs_the_changed_keys(monkeypatch: pytest.MonkeyPatch) -> None:
    record = SystemConfiguration(
        id="default", values_json=json.dumps({"display.timeFormat": "12-hour"})
    )
    db = MagicMock()
    db.scalar = AsyncMock(return_value=record)
    db.flush = AsyncMock()
    db.refresh = AsyncMock()
    record_log = AsyncMock()
    monkeypatch.setattr(settings_router, "record_auth_log", record_log)

    response = await settings_router.update_system_settings(
        SystemSettingsPayload(values={"display.timeFormat": "24-hour"}),
        _it_account(),
        db,
    )

    assert response.values == {"display.timeFormat": "24-hour"}
    log_kwargs = record_log.await_args.kwargs  # type: ignore[union-attr]
    assert log_kwargs["summary"] == "Jose Reyes changed Time format."
    assert log_kwargs["metadata"] == {"changedKeys": "display.timeFormat"}
    assert log_kwargs["it_detail"] == "display.timeFormat: 12-hour → 24-hour"


def test_a_new_settings_row_without_values_reads_as_empty() -> None:
    # Before the first save there is no row; a row made in this request has no values yet.
    assert load_system_settings_values(None) == {}
    assert load_system_settings_values(SystemConfiguration(id="default")) == {}


@pytest.mark.asyncio
async def test_the_first_save_creates_the_settings_row(monkeypatch: pytest.MonkeyPatch) -> None:
    db = MagicMock()
    db.scalar = AsyncMock(return_value=None)
    db.flush = AsyncMock()
    db.refresh = AsyncMock()
    monkeypatch.setattr(settings_router, "record_auth_log", AsyncMock())

    response = await settings_router.update_system_settings(
        SystemSettingsPayload(values={"security.loginAttemptLimit": 10}),
        _it_account(),
        db,
    )

    assert response.values == {"security.loginAttemptLimit": 10}
    stored = db.add.call_args.args[0]
    assert isinstance(stored, SystemConfiguration)
    assert json.loads(stored.values_json) == {"security.loginAttemptLimit": 10}
    assert stored.updated_by == "Jose Reyes"


@pytest.mark.asyncio
async def test_turning_on_the_notice_needs_a_message() -> None:
    db = MagicMock()
    db.scalar = AsyncMock(return_value=None)

    with pytest.raises(HTTPException) as raised:
        await settings_router.update_system_settings(
            SystemSettingsPayload(
                values={"maintenance.noticeEnabled": True, "maintenance.noticeMessage": "   "}
            ),
            _it_account(),
            db,
        )

    assert raised.value.status_code == 422
    assert "maintenance message" in str(raised.value.detail)


def test_maintenance_must_end_after_it_starts() -> None:
    values: dict[str, SystemSettingValue] = {
        "maintenance.startsAt": "2026-12-01T22:00:00+08:00",
        "maintenance.endsAt": "2026-12-01T21:00:00+08:00",
    }
    assert system_settings_consistency_errors(values) == [
        "The maintenance must end after it starts."
    ]
    values["maintenance.endsAt"] = "2026-12-01T23:30:00+08:00"
    assert system_settings_consistency_errors(values) == []


def test_maintenance_notice_shows_until_its_end() -> None:
    values: dict[str, SystemSettingValue] = {
        "maintenance.noticeEnabled": True,
        "maintenance.noticeMessage": " Updates tonight. ",
        "maintenance.startsAt": "2026-12-01T22:00:00+08:00",
        "maintenance.endsAt": "2026-12-01T23:30:00+08:00",
    }
    before_end = datetime(2026, 12, 1, 15, 0, tzinfo=UTC)  # 11:00 PM in Manila
    after_end = datetime(2026, 12, 1, 15, 31, tzinfo=UTC)

    notice = resolve_maintenance_notice(values, before_end)
    assert notice is not None
    assert notice.message == "Updates tonight."
    assert resolve_maintenance_notice(values, after_end) is None
    assert resolve_maintenance_notice({**values, "maintenance.noticeEnabled": False}) is None


def test_busy_alert_percent_falls_back_to_fifty() -> None:
    assert resolve_busy_alert_percent({}) == 50
    assert resolve_busy_alert_percent({"monitoring.busyAlertPercent": 25}) == 25
    assert resolve_busy_alert_percent({"monitoring.busyAlertPercent": 30}) == 50


def test_activity_detail_reads_each_kind_of_value() -> None:
    assert describe_setting_value(None) == "default"
    assert describe_setting_value(True) == "on"
    assert describe_setting_value("") == "none"
    assert describe_setting_value("x" * 80) == "x" * 57 + "..."
