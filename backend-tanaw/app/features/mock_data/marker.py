"""The record of the generated dataset: one ``system_configuration`` row that lists what was
written, so the dataset can be removed exactly and the feeder knows what to keep alive.

Nothing a user sees reads this row; system settings use the "default" row only.
"""

import json
from dataclasses import dataclass, field
from datetime import datetime
from typing import Any

from sqlalchemy.ext.asyncio import AsyncSession

from app.features.accounts.models import SystemConfiguration

MARKER_ID = "mock-data"
MARKER_VERSION = 1


@dataclass
class DatasetMarker:
    dataset_id: str
    generated_at: str
    staff_account_id: str
    enterprise_account_ids: list[str]
    # Account id -> catalog key, so the feeder knows each place's visitor pattern.
    enterprise_keys: dict[str, str]
    desktop: dict[str, str]
    device_ids: dict[str, str]
    fault: dict[str, Any] | None
    final_report_ids: list[str] = field(default_factory=list)
    final_report_codes: list[str] = field(default_factory=list)
    intake_report_ids: list[str] = field(default_factory=list)
    activity_log_ids: list[str] = field(default_factory=list)
    notification_ids: list[str] = field(default_factory=list)
    alert_ids: list[str] = field(default_factory=list)
    # The IT side: LGU personnel, requests (including sign-in help from outside), emails,
    # activation links, email changes, closures, and the settings' "last changed" to restore.
    lgu_account_ids: list[str] = field(default_factory=list)
    request_ids: list[str] = field(default_factory=list)
    outbox_ids: list[str] = field(default_factory=list)
    token_ids: list[str] = field(default_factory=list)
    email_change_ids: list[str] = field(default_factory=list)
    closure_ids: list[str] = field(default_factory=list)
    settings_restore: dict[str, Any] | None = None

    @property
    def generated_at_time(self) -> datetime:
        return datetime.fromisoformat(self.generated_at)

    def to_json(self) -> dict[str, Any]:
        return {
            "version": MARKER_VERSION,
            "datasetId": self.dataset_id,
            "generatedAt": self.generated_at,
            "staffAccountId": self.staff_account_id,
            "enterpriseAccountIds": self.enterprise_account_ids,
            "enterpriseKeys": self.enterprise_keys,
            "desktop": self.desktop,
            "deviceIds": self.device_ids,
            "fault": self.fault,
            "finalReportIds": self.final_report_ids,
            "finalReportCodes": self.final_report_codes,
            "intakeReportIds": self.intake_report_ids,
            "activityLogIds": self.activity_log_ids,
            "notificationIds": self.notification_ids,
            "alertIds": self.alert_ids,
            "lguAccountIds": self.lgu_account_ids,
            "requestIds": self.request_ids,
            "outboxIds": self.outbox_ids,
            "tokenIds": self.token_ids,
            "emailChangeIds": self.email_change_ids,
            "closureIds": self.closure_ids,
            "settingsRestore": self.settings_restore,
        }

    @classmethod
    def from_json(cls, values: dict[str, Any]) -> DatasetMarker:
        return cls(
            dataset_id=str(values["datasetId"]),
            generated_at=str(values["generatedAt"]),
            staff_account_id=str(values.get("staffAccountId") or ""),
            enterprise_account_ids=[str(item) for item in values.get("enterpriseAccountIds", [])],
            enterprise_keys={
                str(key): str(value) for key, value in values.get("enterpriseKeys", {}).items()
            },
            desktop={str(key): str(value) for key, value in values.get("desktop", {}).items()},
            device_ids={str(key): str(value) for key, value in values.get("deviceIds", {}).items()},
            fault=values.get("fault"),
            final_report_ids=[str(item) for item in values.get("finalReportIds", [])],
            final_report_codes=[str(item) for item in values.get("finalReportCodes", [])],
            intake_report_ids=[str(item) for item in values.get("intakeReportIds", [])],
            activity_log_ids=[str(item) for item in values.get("activityLogIds", [])],
            notification_ids=[str(item) for item in values.get("notificationIds", [])],
            alert_ids=[str(item) for item in values.get("alertIds", [])],
            lgu_account_ids=[str(item) for item in values.get("lguAccountIds", [])],
            request_ids=[str(item) for item in values.get("requestIds", [])],
            outbox_ids=[str(item) for item in values.get("outboxIds", [])],
            token_ids=[str(item) for item in values.get("tokenIds", [])],
            email_change_ids=[str(item) for item in values.get("emailChangeIds", [])],
            closure_ids=[str(item) for item in values.get("closureIds", [])],
            settings_restore=values.get("settingsRestore"),
        )


def parse_marker(values_json: str | None) -> DatasetMarker | None:
    """The marker in a stored row, or None when the row is unreadable."""
    try:
        values = json.loads(values_json or "")
    except json.JSONDecodeError:
        return None
    if not isinstance(values, dict) or "datasetId" not in values:
        return None
    try:
        return DatasetMarker.from_json(values)
    except KeyError, TypeError, ValueError, AttributeError:
        return None


async def load_marker_row(db: AsyncSession) -> SystemConfiguration | None:
    return await db.get(SystemConfiguration, MARKER_ID, populate_existing=True)


async def load_marker(db: AsyncSession) -> DatasetMarker | None:
    row = await load_marker_row(db)
    return parse_marker(row.values_json) if row is not None else None


def marker_row(marker: DatasetMarker) -> SystemConfiguration:
    return SystemConfiguration(
        id=MARKER_ID, values_json=json.dumps(marker.to_json(), sort_keys=True), updated_by=None
    )
