"""Remove the generated dataset recorded in the marker, in foreign-key-safe order.

Besides the rows the dataset wrote, this removes what people or TANAW added for the generated
enterprises since (requests, alerts, new reports, check-ins, notifications and activity about
them), so the enterprise accounts can go. It never touches another enterprise's reports: when
Staff consolidated a real report into a generated month's report, removal stops and says so.
"""

from datetime import datetime
from typing import Any

from sqlalchemy import delete, or_, select
from sqlalchemy.engine import CursorResult
from sqlalchemy.ext.asyncio import AsyncSession

from app.features.accounts.models import (
    Account,
    AccountEmailChangeRequest,
    EnterpriseClosure,
    EnterpriseProfile,
    SystemConfiguration,
)
from app.features.activity_logs.models import ActivityLog
from app.features.auth.models import AccountActivationToken
from app.features.mail.models import EmailOutbox
from app.features.mock_data.accounts import MockDataError
from app.features.mock_data.marker import DatasetMarker, load_marker, load_marker_row
from app.features.mock_data.writer import CLEAR_OWN_REALTIME_EVENTS
from app.features.monitoring.models import (
    DesktopLocalBackup,
    EnterpriseTelemetrySnapshot,
    OperationalAlert,
)
from app.features.monitoring.runtime import OFFLINE_DAY_SOURCE_TYPE
from app.features.notifications.models import UserNotification
from app.features.reporting.models import (
    EnterpriseReportSubmission,
    FinalReport,
    FinalReportSource,
    ReportSubmissionOperation,
)
from app.features.requests.models import Request, RequestMessage


def _count(result: Any) -> int:
    return int(getattr(result, "rowcount", 0) or 0) if isinstance(result, CursorResult) else 0


async def remove_mock_data(db: AsyncSession) -> dict[str, Any] | None:
    """Delete the recorded dataset in the session's transaction (not committed).

    Returns what was removed, or None when no dataset is recorded.
    """
    marker = await load_marker(db)
    if marker is None:
        unreadable = await load_marker_row(db)
        if unreadable is not None:
            await db.delete(unreadable)
            await db.flush()
        return None
    return await remove_dataset(db, marker)


async def remove_dataset(db: AsyncSession, marker: DatasetMarker) -> dict[str, Any]:
    accounts = list(marker.enterprise_account_ids)
    people = list(marker.lgu_account_ids)
    if accounts:
        # Hold the generated places so no live check-in lands between the deletes below.
        await db.execute(
            select(EnterpriseProfile.account_id)
            .where(EnterpriseProfile.account_id.in_(accounts))
            .with_for_update()
        )
    intake_ids = set(marker.intake_report_ids)
    if accounts:
        intake_ids |= set(
            await db.scalars(
                select(EnterpriseReportSubmission.id).where(
                    EnterpriseReportSubmission.enterprise_profile_id.in_(accounts)
                )
            )
        )
    final_ids = set(marker.final_report_ids)
    if intake_ids:
        final_ids |= set(
            await db.scalars(
                select(FinalReportSource.final_report_id).where(
                    FinalReportSource.intake_report_id.in_(intake_ids)
                )
            )
        )
    await refuse_mixed_final_reports(db, final_ids, intake_ids)
    await refuse_staff_actions_on_other_reports(db, people, intake_ids)
    final_codes = set(marker.final_report_codes)
    if final_ids:
        final_codes |= set(
            await db.scalars(select(FinalReport.report_code).where(FinalReport.id.in_(final_ids)))
        )
    alert_ids = set(marker.alert_ids)
    if accounts:
        alert_ids |= set(
            await db.scalars(
                select(OperationalAlert.id).where(
                    OperationalAlert.enterprise_profile_id.in_(accounts)
                )
            )
        )
    request_ids = set(marker.request_ids)
    if accounts:
        request_ids |= set(
            await db.scalars(select(Request.id).where(Request.enterprise_profile_id.in_(accounts)))
        )

    removed: dict[str, int] = {}
    notification_filters = [
        UserNotification.id.in_(marker.notification_ids),
        UserNotification.recipient_account_id.in_([*accounts, *people]),
        UserNotification.created_by_account_id.in_([*accounts, *people]),
        UserNotification.source_id.in_(marker.outbox_ids),
        UserNotification.source_id.in_([*intake_ids, *request_ids, *accounts]),
        *(
            (UserNotification.source_type == OFFLINE_DAY_SOURCE_TYPE)
            & UserNotification.source_id.startswith(f"{account_id}:", autoescape=True)
            for account_id in accounts
        ),
    ]
    removed["notifications"] = _count(
        await db.execute(delete(UserNotification).where(or_(*notification_filters)))
    )
    log_sources = [
        *intake_ids,
        *final_ids,
        *final_codes,
        *alert_ids,
        *request_ids,
        *accounts,
        *people,
        *marker.closure_ids,
    ]
    removed["activityLogs"] = _count(
        await db.execute(
            delete(ActivityLog).where(
                or_(
                    ActivityLog.id.in_(marker.activity_log_ids),
                    ActivityLog.source_id.in_(log_sources),
                )
            )
        )
    )
    removed["operationalAlerts"] = _count(
        await db.execute(delete(OperationalAlert).where(OperationalAlert.id.in_(alert_ids)))
    )
    removed["finalReportSources"] = _count(
        await db.execute(
            delete(FinalReportSource).where(
                or_(
                    FinalReportSource.final_report_id.in_(final_ids),
                    FinalReportSource.intake_report_id.in_(intake_ids),
                )
            )
        )
    )
    removed["finalReports"] = _count(
        await db.execute(delete(FinalReport).where(FinalReport.id.in_(final_ids)))
    )
    removed["reportSubmissionOperations"] = _count(
        await db.execute(
            delete(ReportSubmissionOperation).where(
                ReportSubmissionOperation.enterprise_profile_id.in_(accounts)
            )
        )
    )
    removed["intakeReports"] = _count(
        await db.execute(
            delete(EnterpriseReportSubmission).where(EnterpriseReportSubmission.id.in_(intake_ids))
        )
    )
    removed["telemetrySnapshots"] = _count(
        await db.execute(
            delete(EnterpriseTelemetrySnapshot).where(
                EnterpriseTelemetrySnapshot.enterprise_profile_id.in_(accounts)
            )
        )
    )
    await db.execute(
        delete(RequestMessage).where(
            or_(
                RequestMessage.request_id.in_(request_ids),
                RequestMessage.author_account_id.in_([*accounts, *people]),
            )
        )
    )
    removed["requests"] = _count(
        await db.execute(delete(Request).where(Request.id.in_(request_ids)))
    )
    removed["closures"] = _count(
        await db.execute(
            delete(EnterpriseClosure).where(EnterpriseClosure.enterprise_profile_id.in_(accounts))
        )
    )
    removed["desktopBackups"] = _count(
        await db.execute(
            delete(DesktopLocalBackup).where(DesktopLocalBackup.enterprise_profile_id.in_(accounts))
        )
    )
    removed["emails"] = _count(
        await db.execute(
            delete(EmailOutbox).where(
                or_(
                    EmailOutbox.id.in_(marker.outbox_ids),
                    EmailOutbox.account_id.in_([*accounts, *people]),
                )
            )
        )
    )
    await db.execute(
        delete(AccountActivationToken).where(
            or_(
                AccountActivationToken.id.in_(marker.token_ids),
                AccountActivationToken.account_id.in_([*accounts, *people]),
            )
        )
    )
    await db.execute(
        delete(AccountEmailChangeRequest).where(
            or_(
                AccountEmailChangeRequest.id.in_(marker.email_change_ids),
                AccountEmailChangeRequest.account_id.in_([*accounts, *people]),
            )
        )
    )
    removed["enterpriseAccounts"] = _count(
        await db.execute(delete(Account).where(Account.id.in_(accounts)))
    )
    removed["lguAccounts"] = _count(await db.execute(delete(Account).where(Account.id.in_(people))))
    if marker.settings_restore is not None:
        settings_row = await db.get(SystemConfiguration, "default")
        if settings_row is not None:
            restored_at = marker.settings_restore.get("updatedAt")
            settings_row.updated_by = marker.settings_restore.get("updatedBy")
            if restored_at:
                settings_row.updated_at = datetime.fromisoformat(str(restored_at))
    marker_record = await load_marker_row(db)
    if marker_record is not None:
        await db.delete(marker_record)
    await db.flush()
    removed["clearedRealtimeEvents"] = _count(await db.execute(CLEAR_OWN_REALTIME_EVENTS))
    return {
        "datasetId": marker.dataset_id,
        "desktopEnterpriseId": marker.desktop.get("enterpriseId"),
        "removed": removed,
    }


async def refuse_mixed_final_reports(
    db: AsyncSession, final_ids: set[str], intake_ids: set[str]
) -> None:
    """Stop when a consolidated report to be removed also holds another enterprise's report:
    deleting it would leave that report Consolidated with nothing to show for it."""
    if not final_ids:
        return
    mixed = list(
        await db.scalars(
            select(FinalReport.report_code)
            .where(
                FinalReport.id.in_(
                    select(FinalReportSource.final_report_id).where(
                        FinalReportSource.final_report_id.in_(final_ids),
                        FinalReportSource.intake_report_id.not_in(intake_ids),
                    )
                )
            )
            .order_by(FinalReport.report_code)
        )
    )
    if mixed:
        raise MockDataError(
            "Consolidated reports "
            + ", ".join(mixed)
            + " also include reports of enterprises you created, so the generated data cannot "
            "be removed without them. Reset the local database instead: docker compose down -v."
        )


async def refuse_staff_actions_on_other_reports(
    db: AsyncSession, people: list[str], intake_ids: set[str]
) -> None:
    """Stop when a generated LGU account accepted or consolidated another enterprise's report:
    the report keeps a link to that account, and who acted on a report can never be changed."""
    if not people:
        return
    acted_on = list(
        await db.scalars(
            select(EnterpriseReportSubmission.report_id)
            .where(
                or_(
                    EnterpriseReportSubmission.reviewed_by_account_id.in_(people),
                    EnterpriseReportSubmission.consolidated_by_account_id.in_(people),
                ),
                EnterpriseReportSubmission.id.not_in(intake_ids),
            )
            .order_by(EnterpriseReportSubmission.report_id)
        )
    )
    if acted_on:
        raise MockDataError(
            "Generated LGU accounts accepted or consolidated reports "
            + ", ".join(acted_on)
            + " of enterprises you created, so the generated data cannot be removed without "
            "them. Reset the local database instead: docker compose down -v."
        )
