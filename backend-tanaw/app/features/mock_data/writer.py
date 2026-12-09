"""Write the generated dataset into PostgreSQL in the caller's transaction.

Everything is planned by the pure generators first, then written with TANAW's own helpers
(enterprise ids, password hashing, report snapshots, consolidation rules, report and alert
codes from their sequences, alert rules). The realtime events the inserts queue are removed at
the end, so the live channel is not flooded with years of history.
"""

from collections import Counter
from dataclasses import dataclass
from datetime import datetime, timedelta
from pathlib import Path
from typing import Any
from uuid import uuid4

from sqlalchemy import select, text
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import get_settings
from app.core.password_policy import validate_password_policy
from app.core.security import hash_password
from app.features.accounts.models import (
    Account,
)
from app.features.accounts.service import generate_enterprise_id
from app.features.activity_logs.models import ActivityLog
from app.features.activity_logs.service import (
    activity_log_retention_cutoff,
)
from app.features.mock_data.accounts import (
    DatasetSettings,
    MockDataError,
    active_staff,
    enterprise_account,
    find_collisions,
    find_preparer,
    load_dataset_settings,
)
from app.features.mock_data.calendar import (
    desktop_missing_months,
    desktop_pending_months,
    manila_today,
    to_manila,
)
from app.features.mock_data.catalog import (
    DESKTOP_KEY,
    DESKTOP_LOGIN_ALIAS,
    ENTERPRISES,
    RANGE_START,
)
from app.features.mock_data.history import (
    enterprise_history,
    insert_snapshots,
    raise_fault_alert,
)
from app.features.mock_data.it_writer import write_it_data
from app.features.mock_data.marker import DatasetMarker, marker_row
from app.features.mock_data.records import (
    acceptance_log,
    generation_log,
    submission_log,
    submission_notification,
)
from app.features.mock_data.signatures import mock_declaration, mock_signature
from app.features.mock_data.snapshots import LOCAL_SYNC_STATUS, ReportPlan
from app.features.mock_data.telemetry import CameraFault, default_fault, device_id
from app.features.mock_data.workflow import (
    CONSOLIDATED,
    FINAL_REPORT_TITLE,
    PENDING_REVIEW,
    PREPARED_ROLE,
    FinalPlan,
    IntakePlan,
    WorkflowPlan,
    plan_workflow,
)
from app.features.monitoring.models import OperationalAlert
from app.features.notifications.models import UserNotification
from app.features.reporting.counting import complete_sum
from app.features.reporting.final_reports import (
    active_enterprise_ids,
    final_report_source_snapshot,
    generate_final_report_code,
    mark_source_consolidated,
)
from app.features.reporting.idempotency import report_submission_fingerprint
from app.features.reporting.intake import (
    lgu_role_label,
    month_from_submission,
    signed_declaration_columns,
    stored_report_payload,
    to_intake_report_summary,
)
from app.features.reporting.models import (
    EnterpriseReportSubmission,
    FinalReport,
    ReportSubmissionOperation,
)
from app.features.reporting.policies import (
    FINAL_REPORT_ARCHIVED_STATUS,
    final_report_consolidation_status,
    final_report_expected_enterprises,
)
from app.features.reporting.schemas import DesktopReportSubmissionIngest, IntakeReportSummary

# Staff see submission notices for reports received in this many days before the run.
NOTIFICATION_DAYS = 60
DEFAULT_BUNDLE_PATH = Path(__file__).resolve().parents[3] / ".mock-data" / "desktop-bundle.json"
CLEAR_OWN_REALTIME_EVENTS = text(
    "DELETE FROM realtime_outbox WHERE published_at IS NULL AND occurred_at = now()"
)


@dataclass(frozen=True)
class SeedResult:
    marker: DatasetMarker
    summary: dict[str, Any]
    desktop_reports: tuple[ReportPlan, ...]
    desktop_enterprise_id: str
    due_day: int


def intake_row(
    plan: IntakePlan, account: Account, request: DesktopReportSubmissionIngest | None = None
) -> EnterpriseReportSubmission:
    """The report row as the intake endpoint stores it on arrival (Pending Review), with the
    declaration and signature of ``request`` (the report's own upload unless given)."""
    request = request or submission_request(plan.report)
    profile = account.enterprise_profile
    if profile is None:
        raise RuntimeError("Enterprise account is missing its profile.")
    report = plan.report
    payload_json, payload_summary_json = stored_report_payload(
        report.payload, profile.attraction_code, profile.attraction_description
    )
    return EnterpriseReportSubmission(
        id=str(uuid4()),
        report_id=report.report_id,
        enterprise_profile_id=account.id,
        enterprise_profile=profile,
        enterprise_name=profile.enterprise_name,
        attraction_code=profile.attraction_code,
        attraction_description=profile.attraction_description,
        barangay=profile.barangay or "Unassigned",
        period=report.period,
        month=month_from_submission(report.period),
        submitted_at=report.submitted_at,
        entries=report.entries,
        exits=report.exits,
        peak_occupancy=report.peak_occupancy,
        unique_count=report.unique_count,
        status="Submitted",
        review_status=PENDING_REVIEW,
        remarks=None,
        notes=report.notes,
        sync_status=LOCAL_SYNC_STATUS,
        submitted_by_name=request.submittedBy.name,
        submitted_by_first_name=request.submittedBy.firstName,
        submitted_by_last_name=request.submittedBy.lastName,
        submitted_by_position=request.submittedBy.position,
        submitted_by_account_id=account.id,
        submitted_by_account_email=account.email,
        **signed_declaration_columns(
            request,
            payload_json=payload_json,
            account_id=account.id,
            account_email=account.email,
            received_at=report.received_at,
        ),
        payload_json=payload_json,
        payload_summary_json=payload_summary_json,
        updated_at=report.received_at,
    )


def submission_request(report: ReportPlan) -> DesktopReportSubmissionIngest:
    """The desktop's upload for the report, checked by the intake endpoint's own validation."""
    return DesktopReportSubmissionIngest.model_validate(
        {
            "submissionId": report.submission_id,
            "reportId": report.report_id,
            "period": report.period,
            "submittedAt": report.submitted_at,
            "entries": report.entries,
            "exits": report.exits,
            "peakOccupancy": report.peak_occupancy,
            "uniqueCount": report.unique_count,
            "notes": report.notes,
            "syncStatus": LOCAL_SYNC_STATUS,
            "submittedBy": {
                "firstName": report.submitted_by_first_name,
                "lastName": report.submitted_by_last_name,
                "position": report.submitted_by_position,
            },
            "declaration": mock_declaration(),
            "signature": mock_signature(report.submitted_by_name),
            "payload": report.payload,
        }
    )


def apply_review(row: EnterpriseReportSubmission, plan: IntakePlan, staff: Account) -> None:
    """Move the row to where Staff took it, with the remarks the portal sends, recording the
    staff account that accepted and consolidated it."""
    if plan.accepted_at is not None:
        row.reviewed_by_account_id = staff.id
        row.reviewed_by_name = staff.display_name
        row.reviewed_by_role = lgu_role_label(staff)
        row.reviewed_at = plan.accepted_at
    if plan.review_status == CONSOLIDATED:
        mark_source_consolidated(row, staff, plan.consolidated_at or plan.updated_at)
    else:
        row.review_status = plan.review_status
        row.remarks = plan.remarks
    row.updated_at = plan.updated_at


@dataclass
class _Written:
    rows: dict[tuple[str, str], EnterpriseReportSubmission]
    summaries: dict[str, IntakeReportSummary]
    finals: list[FinalReport]
    logs: list[ActivityLog]
    notifications: list[UserNotification]


async def write_reports(
    db: AsyncSession,
    workflow: WorkflowPlan,
    accounts: dict[str, Account],
    *,
    staff: Account,
    now: datetime,
    log_cutoff: datetime,
) -> _Written:
    rows: dict[tuple[str, str], EnterpriseReportSubmission] = {}
    summaries: dict[str, IntakeReportSummary] = {}
    operations: list[ReportSubmissionOperation] = []
    for plan in workflow.intakes:
        account = accounts[plan.spec.key]
        request = submission_request(plan.report)
        row = intake_row(plan, account, request)
        summary = to_intake_report_summary(row)
        summaries[row.id] = summary
        rows[(plan.spec.key, plan.month.key)] = row
        operations.append(
            ReportSubmissionOperation(
                id=str(uuid4()),
                enterprise_profile_id=account.id,
                submission_id=plan.report.submission_id,
                request_fingerprint=report_submission_fingerprint(request),
                report_id=plan.report.report_id,
                intake_report_id=row.id,
                response_json=summary.model_dump(mode="json"),
                created_at=plan.report.received_at,
                completed_at=plan.report.received_at,
            )
        )
        apply_review(row, plan, staff)
        db.add(row)
    await db.flush()
    db.add_all(operations)

    logs: list[ActivityLog] = []
    for plan in workflow.intakes:
        row = rows[(plan.spec.key, plan.month.key)]
        summary = summaries[row.id]
        if plan.report.received_at >= log_cutoff:
            logs.append(submission_log(summary, timestamp=plan.report.received_at))
        if plan.accepted_at is not None and plan.accepted_at >= log_cutoff:
            logs.append(
                acceptance_log(summary, staff_name=staff.display_name, timestamp=plan.accepted_at)
            )

    finals: list[FinalReport] = []
    active = await active_enterprise_ids(db)
    for final_plan in workflow.finals:
        final = await write_final_report(db, final_plan, rows, active=active, staff=staff)
        finals.append(final)
        if final_plan.generated_at >= log_cutoff:
            logs.append(
                generation_log(
                    final,
                    added=len(final_plan.sources),
                    staff_name=staff.display_name,
                    timestamp=final_plan.generated_at,
                )
            )

    notifications: list[UserNotification] = []
    recipients = await active_staff(db)
    since = to_manila(now) - timedelta(days=NOTIFICATION_DAYS)
    for plan in workflow.intakes:
        if plan.report.received_at < since:
            continue
        row = rows[(plan.spec.key, plan.month.key)]
        for recipient in recipients:
            notifications.append(
                submission_notification(
                    recipient,
                    summaries[row.id],
                    sender=accounts[plan.spec.key],
                    created_at=plan.report.received_at,
                    read_at=plan.accepted_at,
                )
            )
    db.add_all(logs)
    db.add_all(notifications)
    await db.flush()
    return _Written(rows, summaries, finals, logs, notifications)


async def write_final_report(
    db: AsyncSession,
    plan: FinalPlan,
    rows: dict[tuple[str, str], EnterpriseReportSubmission],
    *,
    active: set[str],
    staff: Account,
) -> FinalReport:
    """The month's consolidated report, with TANAW's code, snapshot and completeness rules."""
    sources = [rows[(source.spec.key, plan.month.key)] for source in plan.sources]
    period_rows = [row for (_key, month), row in rows.items() if month == plan.month.key]
    expected = final_report_expected_enterprises(
        active, {row.enterprise_profile_id for row in period_rows}
    )
    final = FinalReport(
        id=str(uuid4()),
        report_code=await generate_final_report_code(db, plan.period),
        title=FINAL_REPORT_TITLE,
        period=plan.period,
        generated_on=plan.generated_at,
        prepared_by=staff.display_name,
        prepared_role=PREPARED_ROLE,
        status=final_report_consolidation_status(
            expected_enterprise_ids=expected,
            period_reports=[(row.enterprise_profile_id, row.review_status) for row in period_rows],
        ),
        archived_from_status=None,
        total_entry=complete_sum(row.entries for row in sources),
        total_exit=complete_sum(row.exits for row in sources),
        total_unique=sum(row.unique_count for row in sources),
        enterprise_count=len({row.enterprise_profile_id for row in sources}),
        enterprise_total=len(expected),
        updated_at=plan.generated_at,
    )
    db.add(final)
    await db.flush()
    db.add_all(final_report_source_snapshot(final.id, row) for row in sources)
    return final


async def write_mock_data(
    db: AsyncSession,
    *,
    now: datetime,
    password: str,
    settings: DatasetSettings | None = None,
) -> SeedResult:
    """Write the whole dataset as of ``now`` in the session's transaction (not committed)."""
    local_now = to_manila(now).replace(microsecond=0)
    try:
        password = validate_password_policy(password)
    except ValueError as exc:
        raise MockDataError(f"The enterprise account password is not allowed. {exc}") from None
    settings = settings or await load_dataset_settings(db)
    staff = await find_preparer(db)
    problems = await find_collisions(db, set())
    if problems:
        raise MockDataError(" ".join(problems))

    enterprise_ids = {spec.key: await generate_enterprise_id(db, spec.name) for spec in ENTERPRISES}
    account_ids = {spec.key: str(uuid4()) for spec in ENTERPRISES}
    devices = {spec.key: device_id(spec) for spec in ENTERPRISES}
    fault: CameraFault = default_fault(local_now, settings.camera_wait_minutes)
    app_version = get_settings().desktop_latest_app_version
    histories = {
        spec.key: enterprise_history(
            spec,
            account_ids[spec.key],
            local_now,
            device=devices[spec.key],
            app_version=app_version,
            fault=fault,
        )
        for spec in ENTERPRISES
    }
    password_hash = hash_password(password)
    accounts = {
        spec.key: enterprise_account(
            spec,
            account_id=account_ids[spec.key],
            enterprise_id=enterprise_ids[spec.key],
            password_hash=password_hash,
            device=devices[spec.key],
            last_check_in_at=histories[spec.key].latest_received,
        )
        for spec in ENTERPRISES
    }
    db.add_all(accounts.values())
    await db.flush()

    workflow = plan_workflow(enterprise_ids, local_now, due_day=settings.due_day)
    await refuse_open_final_reports(db, [final.period for final in workflow.finals])
    cutoff = activity_log_retention_cutoff(settings.retention_days, local_now)
    written = await write_reports(
        db, workflow, accounts, staff=staff, now=local_now, log_cutoff=cutoff
    )

    snapshot_count = 0
    for history in histories.values():
        await insert_snapshots(db, history.rows)
        snapshot_count += len(history.rows)
    fault_account = accounts[fault.enterprise_key]
    alert, alert_log_ids = await raise_fault_alert(
        db,
        fault_account,
        histories[fault.enterprise_key].failing,
        wait_minutes=settings.camera_wait_minutes,
    )

    it = await write_it_data(
        db,
        now=local_now,
        log_cutoff=cutoff,
        enterprises=accounts,
        password_hash=password_hash,
        due_day=settings.due_day,
        fault_since=fault.since if alert is not None else None,
    )

    desktop = accounts[DESKTOP_KEY]
    marker = DatasetMarker(
        dataset_id=str(uuid4()),
        generated_at=local_now.isoformat(),
        staff_account_id=staff.id,
        enterprise_account_ids=[accounts[spec.key].id for spec in ENTERPRISES]
        + it.extra_enterprise_ids,
        enterprise_keys={accounts[spec.key].id: spec.key for spec in ENTERPRISES},
        desktop={
            "accountId": desktop.id,
            "enterpriseId": enterprise_ids[DESKTOP_KEY],
            "email": desktop.email,
        },
        device_ids={accounts[spec.key].id: devices[spec.key] for spec in ENTERPRISES},
        fault=(
            {
                "accountId": fault_account.id,
                "enterpriseKey": fault.enterprise_key,
                "cameraId": fault.camera_id,
                "startedAt": to_manila(alert.started_at).isoformat(),
                "error": fault.error,
            }
            if alert is not None
            else None
        ),
        final_report_ids=[final.id for final in written.finals],
        final_report_codes=[final.report_code for final in written.finals],
        intake_report_ids=[row.id for row in written.rows.values()],
        activity_log_ids=[log.id for log in written.logs] + alert_log_ids + it.activity_log_ids,
        notification_ids=[notification.id for notification in written.notifications]
        + it.notification_ids,
        alert_ids=[alert.id] if alert is not None else [],
        lgu_account_ids=it.lgu_account_ids,
        request_ids=it.request_ids,
        outbox_ids=it.outbox_ids,
        token_ids=it.token_ids,
        email_change_ids=it.email_change_ids,
        closure_ids=it.closure_ids,
        settings_restore=it.settings_restore,
    )
    db.add(marker_row(marker))
    await db.flush()
    cleared = await db.execute(CLEAR_OWN_REALTIME_EVENTS)

    other_active = sorted(
        (await active_enterprise_ids(db))
        - {account.id for account in accounts.values()}
        - set(it.extra_enterprise_ids)
    )
    summary = dataset_summary(
        marker=marker,
        now=local_now,
        password=password,
        accounts=accounts,
        enterprise_ids=enterprise_ids,
        workflow=workflow,
        finals=written.finals,
        due_day=settings.due_day,
        counts={
            "enterpriseAccounts": len(accounts),
            "intakeReports": len(written.rows),
            "finalReports": len(written.finals),
            "telemetrySnapshots": snapshot_count,
            "staffNotifications": len(written.notifications),
            "activityLogs": len(written.logs) + len(alert_log_ids),
            "operationalAlerts": 1 if alert is not None else 0,
            "clearedRealtimeEvents": int(getattr(cleared, "rowcount", 0) or 0),
            "requests": len(it.request_ids),
            "lguAccounts": len(it.lgu_account_ids),
            "emails": len(it.outbox_ids),
            "itActivityLogs": len(it.activity_log_ids),
            "itNotifications": len(it.notification_ids),
        },
        alert=alert,
        staff=staff,
        other_active_enterprises=len(other_active),
    )
    summary["it"] = it.summary
    return SeedResult(
        marker=marker,
        summary=summary,
        desktop_reports=tuple(plan.report for plan in workflow.for_enterprise(DESKTOP_KEY)),
        desktop_enterprise_id=enterprise_ids[DESKTOP_KEY],
        due_day=settings.due_day,
    )


async def refuse_open_final_reports(db: AsyncSession, periods: list[str]) -> None:
    """Stop before writing when Staff already have a consolidated report open for a month the
    dataset consolidates: TANAW keeps one open (not archived) report per month."""
    taken = list(
        await db.scalars(
            select(FinalReport.period)
            .where(
                FinalReport.period.in_(periods), FinalReport.status != FINAL_REPORT_ARCHIVED_STATUS
            )
            .order_by(FinalReport.period)
        )
    )
    if taken:
        raise MockDataError(
            "Consolidated reports already exist for "
            + ", ".join(taken)
            + ". Archive or delete them, or reset the database, then run this again."
        )


def dataset_summary(
    *,
    marker: DatasetMarker,
    now: datetime,
    password: str,
    accounts: dict[str, Account],
    enterprise_ids: dict[str, str],
    workflow: WorkflowPlan,
    finals: list[FinalReport],
    due_day: int,
    counts: dict[str, int],
    alert: OperationalAlert | None,
    staff: Account,
    other_active_enterprises: int,
) -> dict[str, Any]:
    desktop = accounts[DESKTOP_KEY]
    warnings: list[str] = []
    if other_active_enterprises:
        warnings.append(
            f"{other_active_enterprises} other active enterprise account(s) also exist; "
            "consolidated reports wait for them too, so past months stay Draft."
        )
    return {
        "status": "created",
        "datasetId": marker.dataset_id,
        "generatedAt": marker.generated_at,
        "range": {"start": RANGE_START.isoformat(), "end": manila_today(now).isoformat()},
        "desktopSignIn": {
            "username": DESKTOP_LOGIN_ALIAS,
            "email": desktop.email,
            "enterpriseId": enterprise_ids[DESKTOP_KEY],
            "password": password,
            "enterpriseName": desktop.display_name,
        },
        "preparedBy": staff.display_name,
        "enterprises": [
            {
                "name": account.display_name,
                "enterpriseId": enterprise_ids[key],
                "email": account.email,
            }
            for key, account in accounts.items()
        ],
        "desktopMonths": {
            "pending": [month.period for month in desktop_pending_months(now, due_day)],
            "missing": [month.period for month in desktop_missing_months(now, due_day)],
        },
        "reviewStatuses": dict(Counter(plan.review_status for plan in workflow.intakes)),
        "finalReportStatuses": dict(Counter(final.status for final in finals)),
        "counts": counts,
        "fault": (
            {
                "enterprise": alert.enterprise,
                "camera": alert.camera,
                "alertCode": alert.alert_code,
                "status": alert.status,
                "startedAt": to_manila(alert.started_at).isoformat(),
            }
            if alert is not None
            else None
        ),
        "warnings": warnings,
    }
