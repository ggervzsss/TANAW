from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.db.session import get_db
from app.features.accounts.attractions import attraction_category
from app.features.accounts.dependencies import get_current_operational_account, require_roles
from app.features.accounts.enterprise import (
    enterprise_name,
    require_enterprise_profile,
)
from app.features.accounts.models import Account, AccountRole, AccountStatus, EnterpriseProfile
from app.features.activity_logs.service import record_activity_log as record_operational_log
from app.features.notifications.service import (
    STAFF_REPORT_SUBMITTED_NOTIFICATION,
    create_role_notifications,
)
from app.features.reporting.errors import (
    DuplicateReportPeriodError,
    InvalidReportWorkflowError,
)
from app.features.reporting.final_reports import (
    FINAL_REPORT_LIST_LIMIT,
    create_final_report,
    update_final_report_status,
)
from app.features.reporting.final_reports import (
    list_final_reports as list_final_report_records,
)
from app.features.reporting.idempotency import (
    claim_report_submission,
    complete_report_submission,
)
from app.features.reporting.intake import (
    PERIOD_REPORT_LIMIT,
    get_report_verification,
    ingest_report_submission,
    lgu_role_label,
    list_intake_report_months,
    list_intake_reports,
    report_declaration_log_summary,
    report_submission_log_metadata,
    report_submission_log_summary,
    update_report_status,
)
from app.features.reporting.schemas import (
    DesktopReportSubmissionIngest,
    FinalReportCreate,
    FinalReportStatusUpdate,
    FinalReportSummary,
    IntakeReportMonth,
    IntakeReportSummary,
    ReportStatusUpdate,
    ReportSubmissionVerification,
)

router = APIRouter(prefix="/operational", tags=["reporting"])

REPORTING_PERIOD_PATTERN = (
    r"^(January|February|March|April|May|June|July|August|September|October|November|December)"
    r" \d{4}$"
)

OperationalReadAccount = Annotated[
    Account, Depends(require_roles({"admin", "it", "staff", "enterprise"}))
]
EnterpriseAccount = Annotated[Account, Depends(require_roles({"enterprise"}))]
StaffWorkflowAccount = Annotated[Account, Depends(require_roles({"admin", "staff"}))]
# What an establishment signed is read by the LGU accounts that review reports and by the
# establishment itself; IT does not read it.
ReportVerificationReader = Annotated[
    Account, Depends(require_roles({"admin", "staff", "enterprise"}))
]


@router.post(
    "/desktop/report-submissions",
    response_model=IntakeReportSummary,
    status_code=status.HTTP_202_ACCEPTED,
)
async def ingest_desktop_report_submission(
    payload: DesktopReportSubmissionIngest,
    account: EnterpriseAccount,
    db: Annotated[AsyncSession, Depends(get_db, scope="function")],
) -> IntakeReportSummary:
    try:
        claim = await claim_report_submission(db, account, payload)
        if claim.replay is not None:
            return claim.replay
        report = await ingest_report_submission(db, account, payload)
    except (DuplicateReportPeriodError, InvalidReportWorkflowError) as exc:
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail=str(exc)) from exc
    await notify_staff_report_submission(db, account, report)
    await record_operational_log(
        db,
        group="Reports",
        severity="Success",
        actor=enterprise_name(account),
        actor_role="Enterprise Account",
        action="Submit Enterprise Report",
        target=report.enterprise,
        summary=report_submission_log_summary(report),
        source_id=report.id,
        metadata=report_submission_log_metadata(report),
    )
    if report.declaration is not None:
        await record_operational_log(
            db,
            group="Reports",
            severity="Success",
            actor=enterprise_name(account),
            actor_role="Enterprise Account",
            action="Sign Report Declaration",
            target=report.enterprise,
            summary=report_declaration_log_summary(report),
            source_id=report.id,
            metadata={
                "enterpriseId": report.enterpriseId,
                "period": report.period,
                "declarationVersion": report.declaration.version,
                "acknowledgedAt": report.declaration.acknowledgedAt.isoformat(),
                "signedBy": report.submittedBy.name if report.submittedBy else None,
                # Drawn in the send dialog, or an uploaded image of the signature.
                "signatureMethod": payload.signature.kind,
                "submittedByAccountEmail": (
                    report.submittedByAccount.email if report.submittedByAccount else None
                ),
            },
        )
    await complete_report_submission(db, claim, report)
    return report


@router.get("/desktop/report-submissions", response_model=list[IntakeReportSummary])
async def list_desktop_report_submissions(
    account: EnterpriseAccount,
    db: Annotated[AsyncSession, Depends(get_db, scope="function")],
    period: Annotated[
        str | None,
        Query(
            min_length=1,
            max_length=120,
            description="Only this reporting period, for example October 2026.",
        ),
    ] = None,
) -> list[IntakeReportSummary]:
    """The calling enterprise's own reports, newest first: whether each waits for staff review,
    was accepted, or is in a consolidated report. Each carries its full payload, day-by-day
    counting included, so the desktop can rebuild a report sent from another computer."""
    return await list_intake_reports(db, account, period=period, full_payload=True)


@router.get("/reports/intake", response_model=list[IntakeReportSummary])
async def list_intake_report_submissions(
    account: OperationalReadAccount,
    db: Annotated[AsyncSession, Depends(get_db, scope="function")],
    period: Annotated[
        str | None,
        Query(
            pattern=REPORTING_PERIOD_PATTERN,
            description=(
                "Only this reporting month, for example October 2026: every report sent for it. "
                "Without it, the newest reports of every month."
            ),
        ),
    ] = None,
) -> list[IntakeReportSummary]:
    """Reports for review, newest first. Each payload leaves out the day-by-day detail (the
    counting snapshot and daily origins); the desktop's own list carries it."""
    if period is not None:
        return await list_intake_reports(db, account, PERIOD_REPORT_LIMIT, period=period)
    return await list_intake_reports(db, account)


@router.get("/reports/intake/months", response_model=list[IntakeReportMonth])
async def list_intake_report_months_with_reports(
    account: OperationalReadAccount,
    db: Annotated[AsyncSession, Depends(get_db, scope="function")],
) -> list[IntakeReportMonth]:
    """The reporting months that have reports, newest first, for choosing a month."""
    return await list_intake_report_months(db, account)


@router.get("/reports/intake/{report_id}/verification", response_model=ReportSubmissionVerification)
async def get_intake_report_verification(
    report_id: str,
    account: ReportVerificationReader,
    db: Annotated[AsyncSession, Depends(get_db, scope="function")],
) -> ReportSubmissionVerification:
    """What the establishment provided to vouch for a report (who submitted it, the declaration
    they acknowledged and their signature, with TANAW's receipt time) and who accepted and
    consolidated it. Read only. An establishment reads only its own reports."""
    verification = await get_report_verification(db, account, report_id)
    if verification is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Report not found.")
    return verification


@router.patch("/reports/intake/{report_id}/status", response_model=IntakeReportSummary)
async def update_intake_report_status(
    report_id: str,
    payload: ReportStatusUpdate,
    actor: StaffWorkflowAccount,
    db: Annotated[AsyncSession, Depends(get_db, scope="function")],
) -> IntakeReportSummary:
    try:
        report = await update_report_status(db, report_id, payload, actor)
    except InvalidReportWorkflowError as exc:
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail=str(exc)) from exc
    if report is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Report not found.")

    await record_operational_log(
        db,
        group="Reports",
        severity="Success",
        actor=actor.display_name,
        actor_role=lgu_role_label(actor),
        action=f"Report {payload.status}",
        target=report.enterprise,
        summary=f"{actor.display_name} marked {report.code} from {report.enterprise} as {payload.status}.",
        source_id=report.id,
        metadata={
            "enterpriseId": report.enterpriseId,
            "period": report.period,
            "remarks": payload.remarks,
            "reviewedByAccountId": actor.id,
            "reviewedAt": report.reviewedBy.at.isoformat() if report.reviewedBy else None,
        },
    )
    return report


@router.get("/reports/final", response_model=list[FinalReportSummary])
async def list_final_report_submissions(
    account: OperationalReadAccount,
    db: Annotated[AsyncSession, Depends(get_db, scope="function")],
    limit: Annotated[int, Query(ge=1, le=FINAL_REPORT_LIST_LIMIT)] = FINAL_REPORT_LIST_LIMIT,
    offset: Annotated[int, Query(ge=0)] = 0,
) -> list[FinalReportSummary]:
    return await list_final_report_records(db, account, limit=limit, offset=offset)


@router.post(
    "/reports/final", response_model=FinalReportSummary, status_code=status.HTTP_201_CREATED
)
async def generate_final_report(
    payload: FinalReportCreate,
    actor: StaffWorkflowAccount,
    db: Annotated[AsyncSession, Depends(get_db, scope="function")],
) -> FinalReportSummary:
    try:
        final_report = await create_final_report(db, payload, actor)
    except InvalidReportWorkflowError as exc:
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail=str(exc)) from exc
    if final_report is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="No report submissions were found for consolidation.",
        )

    added = len(payload.reportIds)
    outcome = "a draft of" if final_report.status == "Draft" else "the final"
    await record_operational_log(
        db,
        group="Reports",
        severity="Success",
        actor=actor.display_name,
        actor_role=lgu_role_label(actor),
        action="Generate Final Report",
        target=final_report.id,
        summary=(
            f"{actor.display_name} generated {outcome} {final_report.id} with "
            f"{added} newly accepted {'submission' if added == 1 else 'submissions'} "
            f"({final_report.enterpriseCount} of {final_report.enterpriseTotal} enterprises)."
        ),
        source_id=final_report.id,
        metadata={
            "reportCount": len(final_report.sources),
            "addedReportCount": added,
            "period": final_report.period,
            "status": final_report.status,
            "enterpriseCount": final_report.enterpriseCount,
            "enterpriseTotal": final_report.enterpriseTotal,
        },
    )
    # Each report consolidated now gets its own entry, so a report's trail runs from submission
    # through acceptance to consolidation under its own ID.
    added_ids = set(payload.reportIds)
    for source in final_report.sources:
        if source.id not in added_ids:
            continue
        await record_operational_log(
            db,
            group="Reports",
            severity="Success",
            actor=actor.display_name,
            actor_role=lgu_role_label(actor),
            action="Report Consolidated",
            target=source.enterprise,
            summary=(
                f"{actor.display_name} consolidated {source.code} from {source.enterprise} into "
                f"{final_report.id}."
            ),
            source_id=source.id,
            metadata={
                "period": final_report.period,
                "finalReportId": final_report.id,
                "consolidatedByAccountId": actor.id,
            },
        )
    return final_report


@router.patch("/reports/final/{report_id}/status", response_model=FinalReportSummary)
async def update_final_report_workflow_status(
    report_id: str,
    payload: FinalReportStatusUpdate,
    actor: StaffWorkflowAccount,
    db: Annotated[AsyncSession, Depends(get_db, scope="function")],
) -> FinalReportSummary:
    try:
        final_report = await update_final_report_status(db, report_id, payload)
    except InvalidReportWorkflowError as exc:
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail=str(exc)) from exc
    if final_report is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Final report not found.")

    await record_operational_log(
        db,
        group="Reports",
        severity="Success",
        actor=actor.display_name,
        actor_role="LGU Staff" if actor.role == AccountRole.STAFF else "Admin",
        action=f"Final Report {final_report.status}",
        target=final_report.id,
        summary=f"{actor.display_name} changed final report {final_report.id} to {final_report.status}.",
        source_id=final_report.id,
        metadata={
            "period": final_report.period,
            "status": final_report.status,
            "requestedStatus": payload.status,
            "archivedFromStatus": final_report.archivedFromStatus,
        },
    )
    return final_report


@router.get("/reports/enterprises")
async def list_report_enterprises(
    account: Annotated[Account, Depends(get_current_operational_account)],
    db: Annotated[AsyncSession, Depends(get_db, scope="function")],
) -> list[dict]:
    statement = (
        select(Account)
        .join(Account.enterprise_profile)
        .where(
            Account.role == AccountRole.ENTERPRISE,
            Account.status == AccountStatus.ACTIVE,
            Account.activated_at.is_not(None),
        )
        .order_by(EnterpriseProfile.enterprise_name.asc(), Account.display_name.asc())
    )
    if account.role == AccountRole.ENTERPRISE:
        statement = statement.where(Account.id == account.id)

    result = await db.scalars(statement)
    enterprises = []
    for account in result:
        profile = require_enterprise_profile(account)
        enterprises.append(
            {
                "id": profile.enterprise_id,
                "name": profile.enterprise_name,
                "category": attraction_category(
                    profile.attraction_code, profile.attraction_description
                ),
                "barangay": profile.barangay or "Unassigned",
                "complianceOwner": profile.manager_name or account.email,
            }
        )
    return enterprises


async def notify_staff_report_submission(
    db: AsyncSession, actor: Account, report: IntakeReportSummary
) -> None:
    await create_role_notifications(
        db,
        recipient_roles=[AccountRole.STAFF],
        title=STAFF_REPORT_SUBMITTED_NOTIFICATION,
        message=f"{report.enterprise} submitted {report.code} for {report.period}.",
        notification_type=STAFF_REPORT_SUBMITTED_NOTIFICATION,
        severity="Info",
        actor=actor,
        source_type="enterprise.report",
        source_id=report.id,
        target_id=report.id,
        target_period=report.period,
    )
