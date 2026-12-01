"""Rows the reporting workflow leaves behind, with the exact wording TANAW itself writes.

The activity sentences and metadata follow the report endpoints (reporting/router.py) and the
staff notification on submission (notifications/service.py); only the times are the planned
ones instead of the moment of writing.
"""

import json
from datetime import datetime
from uuid import uuid4

from app.features.accounts.models import Account
from app.features.activity_logs.models import ActivityLog
from app.features.activity_logs.schemas import ActivityLogCreate
from app.features.mock_data.workflow import ACCEPTED_REMARKS, READY_TO_CONSOLIDATE
from app.features.notifications.models import UserNotification
from app.features.notifications.service import STAFF_REPORT_SUBMITTED_NOTIFICATION
from app.features.reporting.models import FinalReport
from app.features.reporting.policies import FINAL_REPORT_DRAFT_STATUS
from app.features.reporting.schemas import IntakeReportSummary

STAFF_ROLE_LABEL = "LGU Staff"
ENTERPRISE_ROLE_LABEL = "Enterprise Account"
REPORT_SOURCE_TYPE = "enterprise.report"


def activity_log(
    *,
    timestamp: datetime,
    group: str,
    severity: str,
    actor: str,
    actor_role: str,
    action: str,
    target: str,
    summary: str,
    source_id: str | None,
    metadata: dict[str, str | int | float | bool | None] | None,
    it_detail: str | None = None,
) -> ActivityLog:
    """An activity record checked by the same schema ``record_activity_log`` uses."""
    values = ActivityLogCreate.model_validate(
        {
            "group": group,
            "severity": severity,
            "actor": actor,
            "actorRole": actor_role,
            "action": action,
            "target": target,
            "summary": summary,
            "itDetail": it_detail,
            "sourceId": source_id,
            "metadata": metadata,
        }
    )
    return ActivityLog(
        id=str(uuid4()),
        timestamp=timestamp,
        activity_group=values.group,
        severity=values.severity,
        actor=values.actor,
        actor_role=values.actorRole,
        action=values.action,
        target=values.target,
        summary=values.summary,
        source_id=values.sourceId,
        it_detail=values.itDetail,
        metadata_json=json.dumps(values.metadata) if values.metadata else None,
        ip_address=None,
        user_agent=None,
        session_id=None,
    )


def submission_log(report: IntakeReportSummary, *, timestamp: datetime) -> ActivityLog:
    """``Submit Enterprise Report``, written when TANAW receives a desktop submission."""
    return activity_log(
        timestamp=timestamp,
        group="Reports",
        severity="Success",
        actor=report.enterprise,
        actor_role=ENTERPRISE_ROLE_LABEL,
        action="Submit Enterprise Report",
        target=report.enterprise,
        summary=f"{report.enterprise} submitted {report.code} for {report.period}.",
        source_id=report.id,
        metadata={
            "enterpriseId": report.enterpriseId,
            "period": report.period,
            "uniqueCount": report.metrics["unique"],
        },
    )


def acceptance_log(
    report: IntakeReportSummary, *, staff_name: str, timestamp: datetime
) -> ActivityLog:
    """``Report Ready to Consolidate``, written when Staff accept a report."""
    return activity_log(
        timestamp=timestamp,
        group="Reports",
        severity="Success",
        actor=staff_name,
        actor_role=STAFF_ROLE_LABEL,
        action=f"Report {READY_TO_CONSOLIDATE}",
        target=report.enterprise,
        summary=(
            f"{staff_name} marked {report.code} from {report.enterprise} as {READY_TO_CONSOLIDATE}."
        ),
        source_id=report.id,
        metadata={
            "enterpriseId": report.enterpriseId,
            "period": report.period,
            "remarks": ACCEPTED_REMARKS,
        },
    )


def generation_log(
    final: FinalReport, *, added: int, staff_name: str, timestamp: datetime
) -> ActivityLog:
    """``Generate Final Report``, written when Staff generate a month's consolidated report."""
    outcome = "a draft of" if final.status == FINAL_REPORT_DRAFT_STATUS else "the final"
    return activity_log(
        timestamp=timestamp,
        group="Reports",
        severity="Success",
        actor=staff_name,
        actor_role=STAFF_ROLE_LABEL,
        action="Generate Final Report",
        target=final.report_code,
        summary=(
            f"{staff_name} generated {outcome} {final.report_code} with "
            f"{added} newly accepted {'submission' if added == 1 else 'submissions'} "
            f"({final.enterprise_count} of {final.enterprise_total} enterprises)."
        ),
        source_id=final.report_code,
        metadata={
            "reportCount": added,
            "addedReportCount": added,
            "period": final.period,
            "status": final.status,
            "enterpriseCount": final.enterprise_count,
            "enterpriseTotal": final.enterprise_total,
        },
    )


def submission_notification(
    recipient: Account,
    report: IntakeReportSummary,
    *,
    sender: Account,
    created_at: datetime,
    read_at: datetime | None,
) -> UserNotification:
    """The "Enterprise Report Submitted" notice each Staff account gets for a submission."""
    return UserNotification(
        id=str(uuid4()),
        recipient_account_id=recipient.id,
        recipient_role=recipient.role.value,
        title=STAFF_REPORT_SUBMITTED_NOTIFICATION,
        message=f"{report.enterprise} submitted {report.code} for {report.period}.",
        notification_type=STAFF_REPORT_SUBMITTED_NOTIFICATION,
        severity="Info",
        source_type=REPORT_SOURCE_TYPE,
        source_id=report.id,
        target_id=report.id,
        target_period=report.period,
        created_by_account_id=sender.id,
        created_by_name=sender.display_name,
        read_at=read_at,
        created_at=created_at,
    )
