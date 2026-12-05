import json
from collections.abc import Mapping, Sequence
from datetime import datetime

from sqlalchemy import func, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import defer

from app.core.date_time import ensure_aware
from app.core.json_values import parse_json_object
from app.features.accounts.attractions import ATTRACTION_CLASSIFICATIONS, attraction_category
from app.features.accounts.enterprise import require_enterprise_profile
from app.features.accounts.models import Account, AccountRole
from app.features.reporting.errors import (
    DuplicateReportPeriodError,
    InvalidReportWorkflowError,
)
from app.features.reporting.models import EnterpriseReportSubmission
from app.features.reporting.periods import reporting_period_key
from app.features.reporting.policies import (
    duplicate_report_period_message,
    validate_new_report_submission,
    validate_report_review_transition,
)
from app.features.reporting.schemas import (
    DesktopReportSubmissionIngest,
    IntakeReportMonth,
    IntakeReportSummary,
    ReportDemographicsSummary,
    ReportStatusUpdate,
    ReportSubmitter,
    ReportSubmitterAccount,
)

REPORT_DEMOGRAPHIC_FIELDS = (
    "thisProvMale",
    "thisProvFemale",
    "otherProvMale",
    "otherProvFemale",
    "foreignMale",
    "foreignFemale",
)
OPTIONAL_REPORT_DEMOGRAPHIC_FIELDS = ("thisProvUnspecified",)
# This City/Municipality is a subset of This Province, so it is not part of the total.
CITY_DEMOGRAPHIC_FIELDS = (
    ("thisCityMale", "thisProvMale"),
    ("thisCityFemale", "thisProvFemale"),
    ("thisCityUnspecified", "thisProvUnspecified"),
)
# The day-by-day parts of a report payload: the counting snapshot holds every day of the month
# (about nine tenths of a stored report) and the origins hold the operator's daily entries.
# Report lists leave them out; the desktop's own report list keeps them.
REPORT_PAYLOAD_DETAIL_KEYS = frozenset({"counting", "origins"})


def stored_report_payload(
    payload: Mapping[str, object], attraction_code: str, attraction_description: str | None
) -> tuple[str, str]:
    """The report payload as TANAW stores it, and its summary without the day-by-day detail."""
    stored = {
        **payload,
        "attractionCode": attraction_code,
        "attractionDescription": attraction_description,
    }
    return json.dumps(stored, sort_keys=True), json.dumps(
        report_payload_summary(stored), sort_keys=True
    )


def report_payload_summary(payload: Mapping[str, object]) -> dict[str, object]:
    """The payload without the counting snapshot and daily origins, for report lists."""
    return {key: value for key, value in payload.items() if key not in REPORT_PAYLOAD_DETAIL_KEYS}


async def ingest_report_submission(
    db: AsyncSession, account: Account, payload: DesktopReportSubmissionIngest
) -> IntakeReportSummary:
    profile = require_enterprise_profile(account)
    snapshot = (payload.payload or {}).get("counting")
    if snapshot is not None and snapshot.get("enterprise_id") != profile.enterprise_id:
        raise InvalidReportWorkflowError("The counting snapshot belongs to another establishment.")
    existing_report_id = await db.scalar(
        select(EnterpriseReportSubmission.id).where(
            EnterpriseReportSubmission.enterprise_profile_id == profile.account_id,
            EnterpriseReportSubmission.period == payload.period,
        )
    )
    validate_new_report_submission(payload.period, period_has_report=existing_report_id is not None)
    report_with_reused_id = await db.scalar(
        select(EnterpriseReportSubmission.id).where(
            EnterpriseReportSubmission.enterprise_profile_id == profile.account_id,
            EnterpriseReportSubmission.report_id == payload.reportId,
        )
    )
    if report_with_reused_id is not None:
        raise InvalidReportWorkflowError(
            "An existing report ID cannot be moved to a different reporting period."
        )

    payload_json, payload_summary_json = stored_report_payload(
        payload.payload, profile.attraction_code, profile.attraction_description
    )
    report = EnterpriseReportSubmission(
        report_id=payload.reportId,
        enterprise_profile_id=profile.account_id,
        enterprise_name=profile.enterprise_name,
        attraction_code=profile.attraction_code,
        attraction_description=profile.attraction_description,
        barangay=profile.barangay or "Unassigned",
        period=payload.period,
        month=month_from_submission(payload.period),
        submitted_at=ensure_aware(payload.submittedAt),
        entries=payload.entries,
        exits=payload.exits,
        peak_occupancy=payload.peakOccupancy,
        unique_count=payload.uniqueCount,
        status="Submitted",
        review_status="Pending Review",
        notes=payload.notes,
        sync_status=payload.syncStatus,
        submitted_by_name=payload.submittedBy.name,
        submitted_by_position=payload.submittedBy.position,
        # The sending account comes from the session, never from the upload.
        submitted_by_account_id=account.id,
        submitted_by_account_email=account.email,
        payload_json=payload_json,
        payload_summary_json=payload_summary_json,
    )
    db.add(report)
    try:
        await db.flush()
    except IntegrityError as exc:
        await db.rollback()
        raise DuplicateReportPeriodError(duplicate_report_period_message(payload.period)) from exc

    profile.gateway_status = "Connected"
    await db.flush()
    await db.refresh(report)
    return to_intake_report_summary(report)


async def list_intake_reports(
    db: AsyncSession,
    account: Account | None,
    limit: int = 500,
    *,
    period: str | None = None,
    full_payload: bool = False,
) -> list[IntakeReportSummary]:
    """Every report, newest first. Enterprise accounts see only their own reports.

    The payload of each report is its summary, without the day-by-day detail, unless
    ``full_payload`` asks for the whole stored payload (the desktop rebuilds its own past reports
    from it). The summary is read from its own column, so a list never loads the full snapshots.
    """
    statement = (
        select(EnterpriseReportSubmission)
        .order_by(
            EnterpriseReportSubmission.submitted_at.desc(),
            EnterpriseReportSubmission.id.asc(),
        )
        .limit(limit)
    )
    if not full_payload:
        statement = statement.options(defer(EnterpriseReportSubmission.payload_json))
    if account is not None and account.role == AccountRole.ENTERPRISE:
        statement = statement.where(EnterpriseReportSubmission.enterprise_profile_id == account.id)
    if period is not None:
        statement = statement.where(EnterpriseReportSubmission.period == period)

    reports = (await db.scalars(statement)).all()
    if full_payload:
        return [to_intake_report_summary(report) for report in reports]
    summaries = await load_report_payload_summaries(db, reports)
    return [intake_report_summary(report, summaries.get(report.id)) for report in reports]


async def load_report_payload_summaries(
    db: AsyncSession, reports: Sequence[EnterpriseReportSubmission]
) -> dict[str, dict | None]:
    """Each report's payload summary: its stored summary, or for a row stored without one, the
    summary of its full payload, read in one query for all such rows."""
    summaries: dict[str, dict | None] = {}
    missing: list[str] = []
    for report in reports:
        if report.payload_summary_json is None:
            missing.append(report.id)
        else:
            summaries[report.id] = parse_report_payload(report.payload_summary_json)
    if missing:
        rows = await db.execute(
            select(EnterpriseReportSubmission.id, EnterpriseReportSubmission.payload_json).where(
                EnterpriseReportSubmission.id.in_(missing)
            )
        )
        for report_id, payload_json in rows.tuples():
            payload = parse_report_payload(payload_json)
            summaries[report_id] = None if payload is None else report_payload_summary(payload)
    return summaries


async def count_intake_reports(
    db: AsyncSession, account: Account | None, limit: int = 500
) -> tuple[int, int]:
    """How many reports ``list_intake_reports`` would list, and how many of them await review,
    counted in the database instead of loading the reports."""
    newest = select(EnterpriseReportSubmission.review_status).order_by(
        EnterpriseReportSubmission.submitted_at.desc(), EnterpriseReportSubmission.id.asc()
    )
    if account is not None and account.role == AccountRole.ENTERPRISE:
        newest = newest.where(EnterpriseReportSubmission.enterprise_profile_id == account.id)
    listed = newest.limit(limit).subquery()
    total, pending = (
        await db.execute(
            select(
                func.count(),
                func.count().filter(listed.c.review_status == "Pending Review"),
            ).select_from(listed)
        )
    ).one()
    return int(total), int(pending)


# A month's reports: one per enterprise plus any resubmissions, far below this in practice.
PERIOD_REPORT_LIMIT = 5000


async def list_intake_report_months(
    db: AsyncSession, account: Account | None
) -> list[IntakeReportMonth]:
    """Every month with at least one report, newest first. Enterprises see only their own."""
    statement = select(EnterpriseReportSubmission.period, func.count()).group_by(
        EnterpriseReportSubmission.period
    )
    if account is not None and account.role == AccountRole.ENTERPRISE:
        statement = statement.where(EnterpriseReportSubmission.enterprise_profile_id == account.id)
    months: list[IntakeReportMonth] = []
    for period, count in (await db.execute(statement)).tuples():
        key = reporting_period_key(period)
        if key is not None:
            months.append(IntakeReportMonth(period=period, month=key, reportCount=count))
    return sorted(months, key=lambda item: item.month, reverse=True)


async def update_report_status(
    db: AsyncSession, report_id: str, payload: ReportStatusUpdate
) -> IntakeReportSummary | None:
    report = await find_report_for_update(db, report_id)
    if report is None:
        return None

    validate_report_review_transition(report.review_status, payload.status)
    report.review_status = payload.status
    report.remarks = payload.remarks
    await db.flush()
    await db.refresh(report)
    return to_intake_report_summary(report)


async def find_report_for_update(
    db: AsyncSession, report_id: str
) -> EnterpriseReportSubmission | None:
    """A report by its id, or else by its report code, locked for a review decision."""
    for column in (EnterpriseReportSubmission.id, EnterpriseReportSubmission.report_id):
        report = (
            await db.scalars(
                select(EnterpriseReportSubmission)
                .where(column == report_id)
                .with_for_update(of=EnterpriseReportSubmission)
                .execution_options(populate_existing=True)
            )
        ).first()
        if report is not None:
            return report
    return None


def to_intake_report_summary(report: EnterpriseReportSubmission) -> IntakeReportSummary:
    """The API view of a report with its stored payload in full."""
    return intake_report_summary(report, parse_report_payload(report.payload_json))


def intake_report_summary(
    report: EnterpriseReportSubmission, payload: dict | None
) -> IntakeReportSummary:
    """The API view of a report carrying ``payload``: the full payload or its summary. The
    demographics need only the summary's demo and var1."""
    return IntakeReportSummary(
        id=report.id,
        enterpriseId=report.enterprise_profile.enterprise_id,
        enterprise=report.enterprise_name,
        category=attraction_category(report.attraction_code, report.attraction_description),
        attraction=ATTRACTION_CLASSIFICATIONS[report.attraction_code],
        attractionDescription=report.attraction_description,
        barangay=report.barangay or "Unassigned",
        month=report.month,
        period=report.period,
        submitted=format_timestamp(report.submitted_at),
        submittedAt=report.submitted_at,
        status=report.review_status,  # type: ignore[arg-type]
        code=report.report_id,
        remarks=report.remarks,
        notes=report.notes,
        metrics={
            "entry": report.entries,
            "exit": report.exits,
            "unique": report.unique_count,
            "peak": str(report.peak_occupancy) if report.peak_occupancy is not None else None,
        },
        payload=payload,
        demographics=report_demographics_from_payload(payload, report.unique_count),
        submittedBy=report_submitter(report.submitted_by_name, report.submitted_by_position),
        submittedByAccount=report_submitter_account(
            report.submitted_by_account_id, report.submitted_by_account_email
        ),
    )


def report_submission_log_summary(report: IntakeReportSummary) -> str:
    """The activity log line for a report TANAW received, naming who the report says sent it."""
    summary = f"{report.enterprise} submitted {report.code} for {report.period}."
    if report.submittedBy is None:
        return summary
    position = f" ({report.submittedBy.position})" if report.submittedBy.position else ""
    return f"{summary} Submitted by {report.submittedBy.name}{position}."


def report_submission_log_metadata(
    report: IntakeReportSummary,
) -> dict[str, str | int | float | bool | None]:
    """The activity log details for a report TANAW received."""
    metadata: dict[str, str | int | float | bool | None] = {
        "enterpriseId": report.enterpriseId,
        "period": report.period,
        "uniqueCount": report.metrics["unique"],
    }
    if report.submittedBy is not None:
        metadata["submittedBy"] = report.submittedBy.name
        metadata["submittedByPosition"] = report.submittedBy.position
    if report.submittedByAccount is not None:
        metadata["submittedByAccountEmail"] = report.submittedByAccount.email
    return metadata


def report_submitter(name: str | None, position: str | None) -> ReportSubmitter | None:
    """Who a report names as responsible, or None for a report sent before TANAW asked."""
    if not name or not name.strip():
        return None
    return ReportSubmitter(name=name, position=position or None)


def report_submitter_account(
    account_id: str | None, email: str | None
) -> ReportSubmitterAccount | None:
    """The account that sent a report, or None when the report did not record one."""
    if not account_id or not email:
        return None
    return ReportSubmitterAccount(accountId=account_id, email=email)


def parse_report_payload(payload_json: str | None) -> dict | None:
    return parse_json_object(payload_json)


def report_demographics_from_payload(
    payload: Mapping[str, object] | None, unique_count: int
) -> ReportDemographicsSummary | None:
    demo = payload.get("demo") if payload else None
    if not isinstance(demo, Mapping):
        return None

    values: dict[str, int] = {}
    for field in REPORT_DEMOGRAPHIC_FIELDS:
        value = report_non_negative_int(demo.get(field))
        if value is None:
            return None
        values[field] = value
    for field in OPTIONAL_REPORT_DEMOGRAPHIC_FIELDS:
        raw = demo.get(field)
        value = 0 if raw in (None, "") else report_non_negative_int(raw)
        if value is None:
            return None
        values[field] = value

    if sum(values.values()) != unique_count:
        return None

    # The desktop sends the This City/Municipality split under "var1", beside the province figures.
    var1 = payload.get("var1") if payload else None
    city_source = var1 if isinstance(var1, Mapping) else demo
    return ReportDemographicsSummary(**values, **city_demographics(city_source, values))


def city_demographics(demo: Mapping[str, object], province: Mapping[str, int]) -> dict[str, int]:
    """The This City/Municipality split, or nothing when it is missing or exceeds This Province."""
    city: dict[str, int] = {}
    for field, province_field in CITY_DEMOGRAPHIC_FIELDS:
        raw = demo.get(field)
        if raw in (None, "") and field == "thisCityUnspecified":
            value: int | None = 0
        else:
            value = report_non_negative_int(raw)
        if value is None or value > province[province_field]:
            return {}
        city[field] = value
    return city


def report_non_negative_int(value: object) -> int | None:
    if isinstance(value, bool):
        return None
    if isinstance(value, int) and value >= 0:
        return value
    if isinstance(value, str) and value.strip().isdigit():
        return int(value)
    return None


def month_from_submission(period: str) -> str:
    return period.split(" ", 1)[0]


def format_timestamp(value: datetime) -> str:
    return ensure_aware(value).strftime("%b %d, %Y %I:%M %p")
