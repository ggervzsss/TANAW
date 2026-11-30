import json
from collections.abc import Mapping
from dataclasses import dataclass
from datetime import UTC, datetime
from typing import Literal

from app.features.accounts.models import SystemConfiguration

SystemSettingValue = str | bool | int
SettingKind = Literal["choice", "flag", "text", "datetime"]

DEFAULT_DATE_FORMAT = "MMM d, yyyy"

IDLE_SIGN_OUT_SETTING_KEY = "security.idleSignOutMinutes"
ALLOWED_IDLE_SIGN_OUT_MINUTES = (0, 15, 30, 60, 120)
REPORT_DUE_DAY_SETTING_KEY = "reports.dueDay"
DEFAULT_REPORT_DUE_DAY = 10
ALLOWED_REPORT_DUE_DAYS = (5, 10, 15, 20)
BUSY_ALERT_PERCENT_SETTING_KEY = "monitoring.busyAlertPercent"
DEFAULT_BUSY_ALERT_PERCENT = 50
ALLOWED_BUSY_ALERT_PERCENTS = (25, 50, 100)
CAMERA_ALERT_RECIPIENTS_SETTING_KEY = "notifications.cameraAlertRecipients"
ALLOWED_CAMERA_ALERT_RECIPIENTS = ("admin", "admin-it")

MAINTENANCE_ENABLED_KEY = "maintenance.noticeEnabled"
MAINTENANCE_MESSAGE_KEY = "maintenance.noticeMessage"
MAINTENANCE_STARTS_AT_KEY = "maintenance.startsAt"
MAINTENANCE_ENDS_AT_KEY = "maintenance.endsAt"
MAINTENANCE_MESSAGE_MAX_LENGTH = 240


@dataclass(frozen=True)
class SystemSettingRule:
    """The values one system setting accepts, and the name people see in Activity.

    - choice: one of `allowed_values`;
    - flag: true or false;
    - text: plain text up to `max_length` characters (may be empty);
    - datetime: an ISO 8601 date and time with its offset, or "" for none.
    """

    label: str
    allowed_values: tuple[str | int, ...] = ()
    kind: SettingKind = "choice"
    max_length: int = 0


# Every key IT can save. Each consumer resolves its own default when a key is missing.
SYSTEM_SETTING_RULES: dict[str, SystemSettingRule] = {
    "security.loginAttemptLimit": SystemSettingRule("Failed sign-in limit", (3, 5, 10)),
    "security.loginLockMinutes": SystemSettingRule("Sign-in lock time", (5, 15, 30, 60)),
    IDLE_SIGN_OUT_SETTING_KEY: SystemSettingRule(
        "Automatic sign-out", ALLOWED_IDLE_SIGN_OUT_MINUTES
    ),
    "logs.retentionDays": SystemSettingRule("Keep activity", (90, 180, 365)),
    "display.timeFormat": SystemSettingRule("Time format", ("12-hour", "24-hour")),
    "display.dateFormat": SystemSettingRule(
        "Date format", (DEFAULT_DATE_FORMAT, "d MMM yyyy", "MM/dd/yyyy", "yyyy-MM-dd")
    ),
    "monitoring.cameraWaitMinutes": SystemSettingRule("Camera wait time", (5, 15, 30, 60)),
    BUSY_ALERT_PERCENT_SETTING_KEY: SystemSettingRule(
        "Busier than usual alert", ALLOWED_BUSY_ALERT_PERCENTS
    ),
    CAMERA_ALERT_RECIPIENTS_SETTING_KEY: SystemSettingRule(
        "Camera alert pop-ups", ALLOWED_CAMERA_ALERT_RECIPIENTS
    ),
    REPORT_DUE_DAY_SETTING_KEY: SystemSettingRule("Report due day", ALLOWED_REPORT_DUE_DAYS),
    MAINTENANCE_ENABLED_KEY: SystemSettingRule("Maintenance notice", kind="flag"),
    MAINTENANCE_MESSAGE_KEY: SystemSettingRule(
        "Maintenance message", kind="text", max_length=MAINTENANCE_MESSAGE_MAX_LENGTH
    ),
    MAINTENANCE_STARTS_AT_KEY: SystemSettingRule("Maintenance start", kind="datetime"),
    MAINTENANCE_ENDS_AT_KEY: SystemSettingRule("Maintenance end", kind="datetime"),
}


@dataclass(frozen=True)
class SystemSettingChange:
    key: str
    label: str
    previous: SystemSettingValue | None
    value: SystemSettingValue


@dataclass(frozen=True)
class MaintenanceNotice:
    """The notice every portal and the desktop app show while it is on and not yet over."""

    message: str
    starts_at: datetime | None
    ends_at: datetime | None


def load_system_settings_values(
    record: SystemConfiguration | None,
) -> dict[str, SystemSettingValue]:
    # A row created in this request has no values until it is flushed, so None means "empty".
    if record is None or not record.values_json:
        return {}
    try:
        values = json.loads(record.values_json)
    except json.JSONDecodeError:
        return {}
    if not isinstance(values, dict):
        return {}
    return {
        key: value
        for key, value in values.items()
        if isinstance(key, str) and isinstance(value, str | bool | int)
    }


def merge_system_settings_values(
    current: dict[str, SystemSettingValue], patch: dict[str, SystemSettingValue]
) -> dict[str, SystemSettingValue]:
    return {**current, **patch}


def system_settings_patch_errors(patch: Mapping[str, SystemSettingValue]) -> list[str]:
    """List why a settings patch cannot be saved; an empty list means every value is allowed."""
    errors: list[str] = []
    for key, value in patch.items():
        rule = SYSTEM_SETTING_RULES.get(key)
        if rule is None:
            errors.append(f"{key} is not a system setting.")
            continue
        error = _value_error(value, rule)
        if error:
            errors.append(error)
    return errors


def system_settings_consistency_errors(values: Mapping[str, SystemSettingValue]) -> list[str]:
    """Rules that join several settings, checked on the values as they would be saved."""
    errors: list[str] = []
    message = values.get(MAINTENANCE_MESSAGE_KEY)
    if values.get(MAINTENANCE_ENABLED_KEY) is True and not (
        isinstance(message, str) and message.strip()
    ):
        errors.append("Write the maintenance message before turning the notice on.")
    starts_at = parse_setting_datetime(values.get(MAINTENANCE_STARTS_AT_KEY))
    ends_at = parse_setting_datetime(values.get(MAINTENANCE_ENDS_AT_KEY))
    if starts_at and ends_at and ends_at <= starts_at:
        errors.append("The maintenance must end after it starts.")
    return errors


def changed_system_settings(
    current: Mapping[str, SystemSettingValue], patch: Mapping[str, SystemSettingValue]
) -> list[SystemSettingChange]:
    return [
        SystemSettingChange(
            key=key,
            label=SYSTEM_SETTING_RULES[key].label if key in SYSTEM_SETTING_RULES else key,
            previous=current.get(key),
            value=value,
        )
        for key, value in patch.items()
        if current.get(key) != value
    ]


def describe_system_settings_change(actor_name: str, changes: list[SystemSettingChange]) -> str:
    if not changes:
        return f"{actor_name} saved system settings without changing them."
    labels = [change.label for change in changes]
    named = labels[0] if len(labels) == 1 else f"{', '.join(labels[:-1])} and {labels[-1]}"
    return f"{actor_name} changed {named}."


def describe_setting_value(value: SystemSettingValue | None) -> str:
    """How a value reads in Activity's IT detail: long messages are shortened."""
    if value is None:
        return "default"
    if isinstance(value, bool):
        return "on" if value else "off"
    if value == "":
        return "none"
    text = str(value)
    return text if len(text) <= 60 else f"{text[:57]}..."


def parse_setting_datetime(value: object) -> datetime | None:
    if not isinstance(value, str) or not value.strip():
        return None
    try:
        parsed = datetime.fromisoformat(value.strip().replace("Z", "+00:00"))
    except ValueError:
        return None
    return parsed if parsed.tzinfo is not None else None


def resolve_choice(
    values: Mapping[str, object] | None,
    key: str,
    allowed: tuple[str | int, ...],
    default: str | int,
) -> str | int:
    value = (values or {}).get(key)
    if isinstance(value, bool):
        return default
    return value if isinstance(value, str | int) and value in allowed else default


def resolve_busy_alert_percent(values: Mapping[str, object] | None) -> int:
    percent = resolve_choice(
        values,
        BUSY_ALERT_PERCENT_SETTING_KEY,
        ALLOWED_BUSY_ALERT_PERCENTS,
        DEFAULT_BUSY_ALERT_PERCENT,
    )
    return percent if isinstance(percent, int) else DEFAULT_BUSY_ALERT_PERCENT


def resolve_maintenance_notice(
    values: Mapping[str, object] | None, now: datetime | None = None
) -> MaintenanceNotice | None:
    """The notice to show now: on, with a message, and not past its end."""
    values = values or {}
    message = values.get(MAINTENANCE_MESSAGE_KEY)
    if values.get(MAINTENANCE_ENABLED_KEY) is not True or not isinstance(message, str):
        return None
    if not message.strip():
        return None
    starts_at = parse_setting_datetime(values.get(MAINTENANCE_STARTS_AT_KEY))
    ends_at = parse_setting_datetime(values.get(MAINTENANCE_ENDS_AT_KEY))
    current = now or datetime.now(UTC)
    if ends_at is not None and ends_at <= current:
        return None
    return MaintenanceNotice(message=message.strip(), starts_at=starts_at, ends_at=ends_at)


def _value_error(value: object, rule: SystemSettingRule) -> str | None:
    if rule.kind == "flag":
        return None if isinstance(value, bool) else f"{rule.label} must be on or off."
    if rule.kind == "text":
        if not isinstance(value, str):
            return f"{rule.label} must be text."
        if len(value.strip()) > rule.max_length:
            return f"{rule.label} must be {rule.max_length} characters or fewer."
        return None
    if rule.kind == "datetime":
        if value == "":
            return None
        if parse_setting_datetime(value) is None:
            return f"{rule.label} must be a date and time."
        return None
    if not _is_allowed_value(value, rule.allowed_values):
        choices = ", ".join(str(choice) for choice in rule.allowed_values)
        return f"{rule.label} must be one of: {choices}."
    return None


def _is_allowed_value(value: object, allowed_values: tuple[str | int, ...]) -> bool:
    if isinstance(value, bool):
        return False
    return any(type(value) is type(choice) and value == choice for choice in allowed_values)
