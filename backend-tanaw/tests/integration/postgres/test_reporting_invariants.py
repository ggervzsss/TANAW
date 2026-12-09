import asyncio
import json
from collections.abc import AsyncIterator
from dataclasses import dataclass
from datetime import UTC, datetime
from unittest.mock import AsyncMock
from uuid import uuid4

import pytest
import pytest_asyncio
from fastapi import FastAPI
from httpx import ASGITransport, AsyncClient
from sqlalchemy import delete, event, func, or_, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession
from starlette.requests import Request as StarletteRequest

from app.core import security
from app.db.session import get_db
from app.features.accounts.models import (
    Account,
    AccountRole,
    AccountStatus,
    EnterpriseProfile,
)
from app.features.realtime.models import RealtimeOutbox
from app.features.reporting import final_reports as final_reports_module
from app.features.reporting import router as reporting_router
from app.features.reporting.counting import snapshot_digest
from app.features.reporting.errors import (
    DuplicateReportPeriodError,
    InvalidReportWorkflowError,
    ReportAlreadyConsolidatedError,
)
from app.features.reporting.final_reports import (
    create_final_report,
    list_final_reports,
    to_final_report_summary,
    update_final_report_status,
)
from app.features.reporting.intake import (
    REPORT_PAYLOAD_DETAIL_KEYS,
    count_intake_reports,
    ingest_report_submission,
    list_intake_reports,
    to_intake_report_summary,
    update_report_status,
)
from app.features.reporting.models import (
    EnterpriseReportSubmission,
    FinalReport,
    FinalReportSource,
)
from app.features.reporting.schemas import (
    DesktopReportSubmissionIngest,
    FinalReportCreate,
    FinalReportStatusUpdate,
    FinalReportSummary,
    IntakeReportSummary,
    ReportStatusUpdate,
    ReportSubmitterIngest,
)
from tests.support.auth_sessions import bearer_headers, ensure_bearer_session
from tests.support.counting import REPORT_FIXTURES, counting_snapshot
from tests.support.declaration import declaration_ingest, signature_ingest
from tests.support.postgres import PostgresRuntime, open_postgres_runtime

TEST_EMAIL_PATTERN = "tanaw-reporting-pg-%@example.com"
TEST_PREPARED_BY_PREFIX = "Reporting PG"


@dataclass(frozen=True)
class CreatedEnterprise:
    id: str
    email: str
    enterprise_key: str


@dataclass(frozen=True)
class FinalListingRecord:
    final_id: str
    report_code: str
    intake_report_id: str
    snapshot_enterprise: str
    snapshot_unique: int


@pytest_asyncio.fixture
async def postgres_runtime(monkeypatch: pytest.MonkeyPatch) -> AsyncIterator[PostgresRuntime]:
    async with open_postgres_runtime(
        _clean_rows,
        jwt_secret_key="tanaw-reporting-postgres-jwt-secret-123456789",
    ) as runtime:
        settings = runtime.settings
        monkeypatch.setattr(security, "get_settings", lambda: settings)
        monkeypatch.setattr(
            reporting_router,
            "create_role_notifications",
            AsyncMock(return_value=[]),
        )
        monkeypatch.setattr(
            reporting_router,
            "record_operational_log",
            AsyncMock(return_value=None),
        )
        yield runtime


@pytest.fixture
def enterprise_roster(monkeypatch: pytest.MonkeyPatch) -> set[str]:
    """The active enterprises a month's consolidated report waits for. The shared test database
    may hold other active enterprises, so tests that check Draft and Finalized name their own."""
    roster: set[str] = set()

    async def active_enterprise_ids(_db: AsyncSession) -> set[str]:
        return set(roster)

    monkeypatch.setattr(final_reports_module, "active_enterprise_ids", active_enterprise_ids)
    return roster


async def _clean_rows(runtime: PostgresRuntime) -> None:
    async with runtime.sessions() as db:
        account_ids = list(
            await db.scalars(select(Account.id).where(Account.email.like(TEST_EMAIL_PATTERN)))
        )
        intake_ids = (
            list(
                await db.scalars(
                    select(EnterpriseReportSubmission.id).where(
                        EnterpriseReportSubmission.enterprise_profile_id.in_(account_ids)
                    )
                )
            )
            if account_ids
            else []
        )
        linked_final_ids = (
            list(
                await db.scalars(
                    select(FinalReportSource.final_report_id).where(
                        FinalReportSource.intake_report_id.in_(intake_ids)
                    )
                )
            )
            if intake_ids
            else []
        )
        prepared_final_ids = list(
            await db.scalars(
                select(FinalReport.id).where(
                    FinalReport.prepared_by.like(f"{TEST_PREPARED_BY_PREFIX}%")
                )
            )
        )
        final_ids = list(set([*linked_final_ids, *prepared_final_ids]))

        outbox_conditions = []
        if account_ids:
            outbox_conditions.extend(
                [
                    RealtimeOutbox.scope["enterprise_account_id"].as_string().in_(account_ids),
                    RealtimeOutbox.payload["account_id"].as_string().in_(account_ids),
                ]
            )
        report_event_ids = [*intake_ids, *final_ids]
        if report_event_ids:
            outbox_conditions.append(
                RealtimeOutbox.payload["report_id"].as_string().in_(report_event_ids)
            )
        if outbox_conditions:
            await db.execute(delete(RealtimeOutbox).where(or_(*outbox_conditions)))
        if final_ids:
            await db.execute(delete(FinalReport).where(FinalReport.id.in_(final_ids)))
        if intake_ids:
            await db.execute(
                delete(EnterpriseReportSubmission).where(
                    EnterpriseReportSubmission.id.in_(intake_ids)
                )
            )
        if account_ids:
            await db.execute(delete(Account).where(Account.id.in_(account_ids)))
        await db.commit()


async def _create_enterprise(runtime: PostgresRuntime, *, label: str) -> CreatedEnterprise:
    suffix = uuid4().hex[:10]
    account = Account(
        id=str(uuid4()),
        email=f"tanaw-reporting-pg-{label}-{suffix}@example.com",
        password_hash="unused-test-password-hash",
        role=AccountRole.ENTERPRISE,
        display_name=f"Reporting Test {label}",
        title="Enterprise Account",
        status=AccountStatus.ACTIVE,
        activated_at=datetime.now(UTC),
        password_changed_at=datetime.now(UTC),
        enterprise_profile=EnterpriseProfile(
            enterprise_id=f"reporting-test-{label}-{suffix}",
            enterprise_name=f"Reporting Test {label}",
            attraction_code="411",
            manager_name=f"Reporting Test Manager {label}",
            barangay="Poblacion",
        ),
    )
    async with runtime.sessions() as db:
        db.add(account)
        await db.commit()
    assert account.enterprise_profile is not None
    return CreatedEnterprise(
        id=account.id, email=account.email, enterprise_key=account.enterprise_profile.enterprise_id
    )


def _submission(
    report_id: str,
    period: str,
    *,
    enterprise_key: str = "workflow-fixture",
    entries: int = 12,
    exits: int = 7,
    unique_count: int = 6,
) -> DesktopReportSubmissionIngest:
    month_name, year_text = period.split()
    month = datetime.strptime(month_name, "%B").month
    year = int(year_text)
    next_month = 1 if month == 12 else month + 1
    next_year = year + 1 if month == 12 else year
    submitted_at = datetime(next_year, next_month, 2, 8, tzinfo=UTC)
    demographics = {
        "thisProvMale": str(unique_count),
        "thisProvFemale": "0",
        "otherProvMale": "0",
        "otherProvFemale": "0",
        "foreignMale": "0",
        "foreignFemale": "0",
    }
    return DesktopReportSubmissionIngest(
        submissionId=uuid4(),
        reportId=report_id,
        period=period,
        submittedAt=submitted_at,
        entries=entries,
        exits=exits,
        peakOccupancy=max(entries - exits, 1),
        uniqueCount=unique_count,
        submittedBy=ReportSubmitterIngest(name="Ana Reyes", position="Front desk officer"),
        declaration=declaration_ingest(),
        signature=signature_ingest(),
        payload={
            "counting": counting_snapshot(
                period,
                enterprise_id=enterprise_key,
                entries=entries,
                exits=exits,
                peak=max(entries - exits, 1),
                unique=unique_count,
            ),
            "status": "Submitted",
            "demo": demographics,
            "metrics": {
                "entries": entries,
                "exits": exits,
                "peak": max(entries - exits, 1),
                "unique": unique_count,
            },
        },
    )


async def _ingest(
    runtime: PostgresRuntime,
    enterprise: CreatedEnterprise,
    payload: DesktopReportSubmissionIngest,
) -> IntakeReportSummary:
    async with runtime.sessions() as db:
        account = await db.get(Account, enterprise.id)
        assert account is not None
        snapshot = payload.payload["counting"]
        snapshot["enterprise_id"] = enterprise.enterprise_key
        snapshot["snapshot_version"] = snapshot_digest(snapshot)
        try:
            report = await ingest_report_submission(db, account, payload)
            await db.commit()
            return report
        except BaseException:
            await db.rollback()
            raise


TEST_STAFF_EMAIL = "tanaw-reporting-pg-staff@example.com"


async def _staff_actor(db: AsyncSession) -> Account:
    """The signed-in LGU Staff account that accepts and consolidates the test reports."""
    staff = await db.scalar(select(Account).where(Account.email == TEST_STAFF_EMAIL))
    if staff is None:
        staff = Account(
            id=str(uuid4()),
            email=TEST_STAFF_EMAIL,
            password_hash="unused-test-password-hash",
            role=AccountRole.STAFF,
            display_name="Maria Santos",
            title="Tourism Officer",
            status=AccountStatus.ACTIVE,
            activated_at=datetime.now(UTC),
            password_changed_at=datetime.now(UTC),
        )
        db.add(staff)
        await db.flush()
    return staff


async def _ready_report(
    runtime: PostgresRuntime,
    enterprise: CreatedEnterprise,
    payload: DesktopReportSubmissionIngest,
) -> IntakeReportSummary:
    report = await _ingest(runtime, enterprise, payload)
    async with runtime.sessions() as db:
        ready = await update_report_status(
            db,
            report.id,
            ReportStatusUpdate(status="Ready to Consolidate"),
            await _staff_actor(db),
        )
        assert ready is not None
        await db.commit()
        return ready


async def _consolidate(
    runtime: PostgresRuntime,
    report_ids: list[str],
    *,
    prepared_by: str,
    period: str | None = None,
) -> FinalReportSummary:
    async with runtime.sessions() as db:
        try:
            report = await create_final_report(
                db,
                FinalReportCreate(reportIds=report_ids, preparedBy=prepared_by, period=period),
                await _staff_actor(db),
            )
            assert report is not None
            await db.commit()
            return report
        except BaseException:
            await db.rollback()
            raise


def _create_test_app(runtime: PostgresRuntime) -> FastAPI:
    application = FastAPI()
    application.include_router(reporting_router.router)

    async def test_db(request: StarletteRequest) -> AsyncIterator[AsyncSession]:
        await ensure_bearer_session(runtime.sessions, request)
        async with runtime.sessions() as db:
            try:
                yield db
                await db.commit()
            except BaseException:
                await db.rollback()
                raise

    application.dependency_overrides[get_db] = test_db
    return application


def _authorization(account: CreatedEnterprise) -> dict[str, str]:
    return bearer_headers(account.id)


def _reader(account_id: str, role: AccountRole) -> Account:
    return Account(
        id=account_id,
        email=f"reader-{account_id}@example.com",
        password_hash="unused-test-password-hash",
        role=role,
        display_name="Reporting Reader",
        title="Reporting Reader",
        status=AccountStatus.ACTIVE,
    )


async def _seed_final_listing_records(
    runtime: PostgresRuntime,
    enterprise: CreatedEnterprise,
    *,
    count: int,
    label: str,
    generated_on: datetime,
) -> list[FinalListingRecord]:
    records: list[FinalListingRecord] = []
    async with runtime.sessions() as db:
        for index in range(count):
            intake_report_id = str(uuid4())
            final_id = str(uuid4())
            report_code = f"CON-F09-{label.upper()}-{index:03d}-{uuid4().hex[:8]}"
            snapshot_enterprise = f"F09 Snapshot {label} {index}"
            snapshot_unique = index + 10
            period = f"F09 {label} Period {index}"
            intake = EnterpriseReportSubmission(
                id=intake_report_id,
                report_id=f"REP-F09-{label.upper()}-{index:03d}",
                enterprise_profile_id=enterprise.id,
                enterprise_name=snapshot_enterprise,
                attraction_code="411",
                barangay="Poblacion",
                period=period,
                month=f"F09-{index:03d}",
                submitted_at=generated_on,
                entries=index + 20,
                exits=index + 5,
                peak_occupancy=index + 15,
                unique_count=snapshot_unique,
                status="Submitted",
                review_status="Consolidated",
                payload_json=json.dumps(
                    {
                        "demo": {
                            "thisProvMale": str(snapshot_unique),
                            "thisProvFemale": "0",
                            "otherProvMale": "0",
                            "otherProvFemale": "0",
                            "foreignMale": "0",
                            "foreignFemale": "0",
                        }
                    }
                ),
            )
            final_report = FinalReport(
                id=final_id,
                report_code=report_code,
                title="F09 bounded listing",
                period=period,
                generated_on=generated_on,
                prepared_by=f"{TEST_PREPARED_BY_PREFIX} F09 {label}",
                prepared_role="Staff Processing Division",
                status="Finalized",
                total_entry=intake.entries,
                total_exit=intake.exits,
                total_unique=snapshot_unique,
                enterprise_count=1,
            )
            db.add_all([intake, final_report])
            await db.flush()
            db.add(
                FinalReportSource(
                    final_report_id=final_id,
                    intake_report_id=intake_report_id,
                    enterprise_profile_id=enterprise.id,
                    attraction_code="411",
                    enterprise=snapshot_enterprise,
                    code=intake.report_id,
                    unique_count=snapshot_unique,
                    entries=intake.entries,
                    exits=intake.exits,
                    this_prov_male=snapshot_unique,
                    this_prov_female=0,
                    other_prov_male=0,
                    other_prov_female=0,
                    foreign_male=0,
                    foreign_female=0,
                )
            )
            records.append(
                FinalListingRecord(
                    final_id=final_id,
                    report_code=report_code,
                    intake_report_id=intake_report_id,
                    snapshot_enterprise=snapshot_enterprise,
                    snapshot_unique=snapshot_unique,
                )
            )
        await db.commit()
    return records


@pytest.mark.asyncio
async def test_concurrent_same_enterprise_period_accepts_exactly_one_request(
    postgres_runtime: PostgresRuntime,
) -> None:
    enterprise = await _create_enterprise(postgres_runtime, label="period-race")
    application = _create_test_app(postgres_runtime)
    transport = ASGITransport(app=application)
    first = _submission(
        "REP-RACE-001", "June 2026", enterprise_key=enterprise.enterprise_key
    ).model_dump(mode="json")
    second = _submission(
        "REP-RACE-002", "June 2026", enterprise_key=enterprise.enterprise_key
    ).model_dump(mode="json")

    async with AsyncClient(transport=transport, base_url="http://test") as client:
        responses = await asyncio.gather(
            client.post(
                "/operational/desktop/report-submissions",
                headers=_authorization(enterprise),
                json=first,
            ),
            client.post(
                "/operational/desktop/report-submissions",
                headers=_authorization(enterprise),
                json=second,
            ),
        )
        assert sorted(response.status_code for response in responses) == [202, 409]
        conflict = next(response for response in responses if response.status_code == 409)
        assert "June 2026" in conflict.json()["detail"]

        repeated = await client.post(
            "/operational/desktop/report-submissions",
            headers=_authorization(enterprise),
            json=_submission(
                "REP-RACE-003", "June 2026", enterprise_key=enterprise.enterprise_key
            ).model_dump(mode="json"),
        )
        assert repeated.status_code == 409

    async with postgres_runtime.sessions() as db:
        count = await db.scalar(
            select(func.count())
            .select_from(EnterpriseReportSubmission)
            .where(
                EnterpriseReportSubmission.enterprise_profile_id == enterprise.id,
                EnterpriseReportSubmission.period == "June 2026",
            )
        )
        assert count == 1


@pytest.mark.asyncio
async def test_period_uniqueness_is_scoped_by_enterprise_and_period(
    postgres_runtime: PostgresRuntime,
) -> None:
    first_enterprise = await _create_enterprise(postgres_runtime, label="scope-one")
    second_enterprise = await _create_enterprise(postgres_runtime, label="scope-two")

    await _ingest(
        postgres_runtime,
        first_enterprise,
        _submission("REP-SCOPE-001", "June 2026"),
    )
    await _ingest(
        postgres_runtime,
        first_enterprise,
        _submission("REP-SCOPE-002", "July 2026"),
    )
    await _ingest(
        postgres_runtime,
        second_enterprise,
        _submission("REP-SCOPE-003", "June 2026"),
    )

    async with postgres_runtime.sessions() as db:
        count = await db.scalar(
            select(func.count())
            .select_from(EnterpriseReportSubmission)
            .where(
                EnterpriseReportSubmission.enterprise_profile_id.in_(
                    [first_enterprise.id, second_enterprise.id]
                )
            )
        )
        assert count == 3


@pytest.mark.asyncio
async def test_a_submitted_report_cannot_be_replaced(
    postgres_runtime: PostgresRuntime,
) -> None:
    enterprise = await _create_enterprise(postgres_runtime, label="replace")
    original = await _ingest(
        postgres_runtime,
        enterprise,
        _submission("REP-REPLACE-001", "June 2026"),
    )
    changed = _submission("REP-REPLACE-001", "June 2026", entries=20, exits=10, unique_count=8)

    with pytest.raises(DuplicateReportPeriodError, match="one report per reporting month"):
        await _ingest(postgres_runtime, enterprise, changed)

    async with postgres_runtime.sessions() as db:
        accepted = await update_report_status(
            db,
            original.id,
            ReportStatusUpdate(status="Ready to Consolidate"),
            await _staff_actor(db),
        )
        assert accepted is not None
        await db.commit()

    with pytest.raises(DuplicateReportPeriodError, match="June 2026"):
        await _ingest(
            postgres_runtime,
            enterprise,
            _submission("REP-REPLACE-002", "June 2026", entries=20, exits=10, unique_count=8),
        )

    async with postgres_runtime.sessions() as db:
        stored = list(
            await db.scalars(
                select(EnterpriseReportSubmission).where(
                    EnterpriseReportSubmission.enterprise_profile_id == enterprise.id,
                    EnterpriseReportSubmission.period == "June 2026",
                )
            )
        )
        assert len(stored) == 1
        assert stored[0].id == original.id
        assert stored[0].entries == 12
        assert stored[0].unique_count == 6
        assert stored[0].review_status == "Ready to Consolidate"


@pytest.mark.asyncio
async def test_consolidation_transitions_sources_and_freezes_snapshot(
    postgres_runtime: PostgresRuntime,
) -> None:
    first_enterprise = await _create_enterprise(postgres_runtime, label="snapshot-one")
    second_enterprise = await _create_enterprise(postgres_runtime, label="snapshot-two")
    first = await _ready_report(
        postgres_runtime,
        first_enterprise,
        _submission("REP-SNAPSHOT-001", "June 2026", unique_count=6),
    )
    second = await _ready_report(
        postgres_runtime,
        second_enterprise,
        _submission("REP-SNAPSHOT-002", "June 2026", unique_count=9),
    )

    final = await _consolidate(
        postgres_runtime,
        [first.id, second.id],
        prepared_by=f"{TEST_PREPARED_BY_PREFIX} Snapshot",
    )
    assert final.totalUnique == 15
    assert {source.unique for source in final.sources} == {6, 9}
    assert all(source.demographics is not None for source in final.sources)

    async with postgres_runtime.sessions() as db:
        stored_reports = list(
            await db.scalars(
                select(EnterpriseReportSubmission).where(
                    EnterpriseReportSubmission.id.in_([first.id, second.id])
                )
            )
        )
        assert {report.review_status for report in stored_reports} == {"Consolidated"}
        first_stored = next(report for report in stored_reports if report.id == first.id)
        first_stored.enterprise_name = "Mutated Enterprise"
        first_stored.report_id = "REP-MUTATED"
        first_stored.entries = 999
        first_stored.exits = 888
        first_stored.unique_count = 12
        first_stored.payload_json = json.dumps(
            {
                "demo": {
                    "thisProvMale": "0",
                    "thisProvFemale": "12",
                    "otherProvMale": "0",
                    "otherProvFemale": "0",
                    "foreignMale": "0",
                    "foreignFemale": "0",
                }
            }
        )
        await db.commit()

    async with postgres_runtime.sessions() as db:
        stored_final = await db.scalar(
            select(FinalReport).where(FinalReport.report_code == final.id)
        )
        assert stored_final is not None
        unchanged = await to_final_report_summary(db, stored_final)
        first_snapshot = next(source for source in unchanged.sources if source.id == first.id)
        assert first_snapshot.enterprise != "Mutated Enterprise"
        assert first_snapshot.code == "REP-SNAPSHOT-001"
        assert first_snapshot.entry == 12
        assert first_snapshot.exit == 7
        assert first_snapshot.unique == 6
        assert first_snapshot.demographics is not None
        assert first_snapshot.demographics.thisProvMale == 6


@pytest.mark.asyncio
async def test_source_cannot_be_added_to_a_second_final_report(
    postgres_runtime: PostgresRuntime,
) -> None:
    enterprise = await _create_enterprise(postgres_runtime, label="source-reuse")
    source = await _ready_report(
        postgres_runtime,
        enterprise,
        _submission("REP-REUSE-001", "June 2026"),
    )
    await _consolidate(
        postgres_runtime,
        [source.id],
        prepared_by=f"{TEST_PREPARED_BY_PREFIX} Reuse First",
    )

    async with postgres_runtime.sessions() as db:
        stored = await db.get(EnterpriseReportSubmission, source.id)
        assert stored is not None
        stored.review_status = "Ready to Consolidate"
        await db.commit()

    with pytest.raises(ReportAlreadyConsolidatedError):
        await _consolidate(
            postgres_runtime,
            [source.id],
            prepared_by=f"{TEST_PREPARED_BY_PREFIX} Reuse Second",
        )

    async with postgres_runtime.sessions() as db:
        duplicate_final = FinalReport(
            report_code=f"CON-TEST-{uuid4().hex[:12]}",
            title="Database uniqueness verification",
            period="June 2026 source constraint",
            generated_on=datetime.now(UTC),
            prepared_by=f"{TEST_PREPARED_BY_PREFIX} Direct Constraint",
            prepared_role="Staff Processing Division",
            status="Draft",
            total_entry=12,
            total_exit=7,
            total_unique=6,
            enterprise_count=1,
        )
        db.add(duplicate_final)
        await db.flush()
        db.add(
            FinalReportSource(
                final_report_id=duplicate_final.id,
                intake_report_id=source.id,
                enterprise_profile_id=enterprise.id,
                attraction_code=source.attraction.code,
                enterprise="Duplicate Constraint Test",
                code="REP-REUSE-001",
                unique_count=6,
                entries=12,
                exits=7,
            )
        )
        with pytest.raises(IntegrityError):
            await db.flush()
        await db.rollback()

    async with postgres_runtime.sessions() as db:
        source_count = await db.scalar(
            select(func.count())
            .select_from(FinalReportSource)
            .where(FinalReportSource.intake_report_id == source.id)
        )
        assert source_count == 1


@pytest.mark.asyncio
async def test_concurrent_consolidation_of_same_sources_creates_one_final_report(
    postgres_runtime: PostgresRuntime,
) -> None:
    first_enterprise = await _create_enterprise(postgres_runtime, label="final-race-one")
    second_enterprise = await _create_enterprise(postgres_runtime, label="final-race-two")
    first = await _ready_report(
        postgres_runtime,
        first_enterprise,
        _submission("REP-FINAL-RACE-001", "June 2026"),
    )
    second = await _ready_report(
        postgres_runtime,
        second_enterprise,
        _submission("REP-FINAL-RACE-002", "June 2026"),
    )

    async def attempt(label: str) -> FinalReportSummary | InvalidReportWorkflowError:
        try:
            return await _consolidate(
                postgres_runtime,
                [first.id, second.id],
                prepared_by=f"{TEST_PREPARED_BY_PREFIX} {label}",
            )
        except InvalidReportWorkflowError as exc:
            return exc

    outcomes = await asyncio.gather(attempt("Race One"), attempt("Race Two"))
    assert sum(not isinstance(outcome, Exception) for outcome in outcomes) == 1
    assert sum(isinstance(outcome, InvalidReportWorkflowError) for outcome in outcomes) == 1

    async with postgres_runtime.sessions() as db:
        final_ids = list(
            await db.scalars(
                select(FinalReportSource.final_report_id)
                .where(FinalReportSource.intake_report_id.in_([first.id, second.id]))
                .distinct()
            )
        )
        assert len(final_ids) == 1


@pytest.mark.asyncio
async def test_failed_consolidation_leaves_no_partial_final_report(
    postgres_runtime: PostgresRuntime,
) -> None:
    ready_enterprise = await _create_enterprise(postgres_runtime, label="rollback-ready")
    pending_enterprise = await _create_enterprise(postgres_runtime, label="rollback-pending")
    ready = await _ready_report(
        postgres_runtime,
        ready_enterprise,
        _submission("REP-ROLLBACK-001", "June 2026"),
    )
    pending = await _ingest(
        postgres_runtime,
        pending_enterprise,
        _submission("REP-ROLLBACK-002", "June 2026"),
    )

    with pytest.raises(InvalidReportWorkflowError):
        await _consolidate(
            postgres_runtime,
            [ready.id, pending.id],
            prepared_by=f"{TEST_PREPARED_BY_PREFIX} Rollback",
        )

    async with postgres_runtime.sessions() as db:
        final_count = await db.scalar(
            select(func.count())
            .select_from(FinalReport)
            .where(FinalReport.prepared_by == f"{TEST_PREPARED_BY_PREFIX} Rollback")
        )
        source_count = await db.scalar(
            select(func.count())
            .select_from(FinalReportSource)
            .where(FinalReportSource.intake_report_id.in_([ready.id, pending.id]))
        )
        stored_ready = await db.get(EnterpriseReportSubmission, ready.id)
        stored_pending = await db.get(EnterpriseReportSubmission, pending.id)
        assert final_count == 0
        assert source_count == 0
        assert stored_ready is not None and stored_ready.review_status == "Ready to Consolidate"
        assert stored_pending is not None and stored_pending.review_status == "Pending Review"


@pytest.mark.asyncio
async def test_concurrent_disjoint_final_reports_receive_unique_codes(
    postgres_runtime: PostgresRuntime,
) -> None:
    enterprises = [
        await _create_enterprise(postgres_runtime, label=f"code-{index}") for index in range(2)
    ]
    # Different months: a month's consolidations all go into its one report.
    reports = [
        await _ready_report(
            postgres_runtime,
            enterprise,
            _submission(f"REP-CODE-{index}", period),
        )
        for index, (enterprise, period) in enumerate(
            zip(enterprises, ["June 2026", "May 2026"], strict=True)
        )
    ]

    finals = await asyncio.gather(
        *[
            _consolidate(
                postgres_runtime,
                [report.id],
                prepared_by=f"{TEST_PREPARED_BY_PREFIX} Code {index}",
            )
            for index, report in enumerate(reports)
        ]
    )
    assert len({report.id for report in finals}) == 2
    assert sorted(report.id[:12] for report in finals) == ["CON-JUN-2026", "CON-MAY-2026"]


@pytest.mark.asyncio
async def test_concurrent_consolidations_of_one_month_add_to_one_report(
    postgres_runtime: PostgresRuntime,
    enterprise_roster: set[str],
) -> None:
    enterprises = [
        await _create_enterprise(postgres_runtime, label=f"month-race-{index}")
        for index in range(3)
    ]
    enterprise_roster.update(enterprise.id for enterprise in enterprises)
    reports = [
        await _ready_report(
            postgres_runtime,
            enterprise,
            _submission(f"REP-MONTH-RACE-{index}", "June 2026"),
        )
        for index, enterprise in enumerate(enterprises[:2])
    ]

    finals = await asyncio.gather(
        *[
            _consolidate(
                postgres_runtime,
                [report.id],
                prepared_by=f"{TEST_PREPARED_BY_PREFIX} Month Race {index}",
            )
            for index, report in enumerate(reports)
        ]
    )

    assert len({report.id for report in finals}) == 1
    latest = max(finals, key=lambda report: len(report.sources))
    assert {source.id for source in latest.sources} == {report.id for report in reports}
    assert latest.status == "Draft"
    assert (latest.enterpriseCount, latest.enterpriseTotal) == (2, 3)


@pytest.mark.asyncio
async def test_incomplete_month_consolidates_into_a_draft(
    postgres_runtime: PostgresRuntime,
    enterprise_roster: set[str],
) -> None:
    accepted_enterprise = await _create_enterprise(postgres_runtime, label="draft-accepted")
    pending_enterprise = await _create_enterprise(postgres_runtime, label="draft-pending")
    silent_enterprise = await _create_enterprise(postgres_runtime, label="draft-silent")
    enterprise_roster.update({accepted_enterprise.id, pending_enterprise.id, silent_enterprise.id})
    accepted = await _ready_report(
        postgres_runtime,
        accepted_enterprise,
        _submission("REP-DRAFT-001", "June 2026", unique_count=6),
    )
    pending = await _ingest(
        postgres_runtime,
        pending_enterprise,
        _submission("REP-DRAFT-002", "June 2026", unique_count=9),
    )

    draft = await _consolidate(
        postgres_runtime, [accepted.id], prepared_by=f"{TEST_PREPARED_BY_PREFIX} Draft"
    )

    assert draft.status == "Draft"
    assert (draft.enterpriseCount, draft.enterpriseTotal) == (1, 3)
    assert draft.totalUnique == 6
    assert draft.generatedAt <= draft.updatedAt
    async with postgres_runtime.sessions() as db:
        stored_accepted = await db.get(EnterpriseReportSubmission, accepted.id)
        stored_pending = await db.get(EnterpriseReportSubmission, pending.id)
        assert stored_accepted is not None and stored_accepted.review_status == "Consolidated"
        assert stored_pending is not None and stored_pending.review_status == "Pending Review"


@pytest.mark.asyncio
async def test_draft_takes_newly_accepted_reports_and_finalizes_when_complete(
    postgres_runtime: PostgresRuntime,
    enterprise_roster: set[str],
) -> None:
    enterprises = [
        await _create_enterprise(postgres_runtime, label=f"draft-update-{index}")
        for index in range(3)
    ]
    enterprise_roster.update(enterprise.id for enterprise in enterprises)
    first = await _ready_report(
        postgres_runtime,
        enterprises[0],
        _submission("REP-UPDATE-001", "June 2026", unique_count=6),
    )
    draft = await _consolidate(
        postgres_runtime, [first.id], prepared_by=f"{TEST_PREPARED_BY_PREFIX} Update"
    )
    assert draft.status == "Draft"

    second = await _ready_report(
        postgres_runtime,
        enterprises[1],
        _submission("REP-UPDATE-002", "June 2026", unique_count=9),
    )
    updated = await _consolidate(
        postgres_runtime, [second.id], prepared_by=f"{TEST_PREPARED_BY_PREFIX} Update Again"
    )
    assert updated.id == draft.id
    assert updated.status == "Draft"
    assert (updated.enterpriseCount, updated.enterpriseTotal) == (2, 3)
    assert updated.totalUnique == 15
    assert {source.id for source in updated.sources} == {first.id, second.id}
    assert updated.generatedAt == draft.generatedAt
    assert updated.updatedAt >= draft.updatedAt
    # The draft keeps the staff member who first generated it.
    assert updated.preparedBy == draft.preparedBy

    third = await _ready_report(
        postgres_runtime,
        enterprises[2],
        _submission("REP-UPDATE-003", "June 2026", unique_count=4),
    )
    final = await _consolidate(
        postgres_runtime, [third.id], prepared_by=f"{TEST_PREPARED_BY_PREFIX} Finalize"
    )
    assert final.id == draft.id
    assert final.status == "Finalized"
    assert (final.enterpriseCount, final.enterpriseTotal) == (3, 3)
    assert final.totalUnique == 19

    with pytest.raises(ReportAlreadyConsolidatedError, match="already final"):
        await _consolidate(
            postgres_runtime,
            [],
            prepared_by=f"{TEST_PREPARED_BY_PREFIX} Too Late",
            period="June 2026",
        )


@pytest.mark.asyncio
async def test_complete_month_is_finalized_at_once(
    postgres_runtime: PostgresRuntime,
    enterprise_roster: set[str],
) -> None:
    enterprises = [
        await _create_enterprise(postgres_runtime, label=f"complete-{index}") for index in range(2)
    ]
    enterprise_roster.update(enterprise.id for enterprise in enterprises)
    reports = [
        await _ready_report(
            postgres_runtime, enterprise, _submission(f"REP-COMPLETE-{index}", "June 2026")
        )
        for index, enterprise in enumerate(enterprises)
    ]

    final = await _consolidate(
        postgres_runtime,
        [report.id for report in reports],
        prepared_by=f"{TEST_PREPARED_BY_PREFIX} Complete",
    )

    assert final.status == "Finalized"
    assert (final.enterpriseCount, final.enterpriseTotal) == (2, 2)


@pytest.mark.asyncio
async def test_draft_is_finalized_by_month_when_nothing_is_left_to_add(
    postgres_runtime: PostgresRuntime,
    enterprise_roster: set[str],
) -> None:
    reporting = await _create_enterprise(postgres_runtime, label="by-month-reporting")
    closed = await _create_enterprise(postgres_runtime, label="by-month-closed")
    enterprise_roster.update({reporting.id, closed.id})
    report = await _ready_report(
        postgres_runtime, reporting, _submission("REP-BY-MONTH-001", "June 2026")
    )
    draft = await _consolidate(
        postgres_runtime, [report.id], prepared_by=f"{TEST_PREPARED_BY_PREFIX} By Month"
    )
    assert draft.status == "Draft"

    # The enterprise that never reported is deactivated, so the month is now complete.
    enterprise_roster.discard(closed.id)
    final = await _consolidate(
        postgres_runtime,
        [],
        prepared_by=f"{TEST_PREPARED_BY_PREFIX} By Month Final",
        period="June 2026",
    )
    assert final.id == draft.id
    assert final.status == "Finalized"
    assert (final.enterpriseCount, final.enterpriseTotal) == (1, 1)


@pytest.mark.asyncio
async def test_a_month_keeps_one_open_consolidated_report(
    postgres_runtime: PostgresRuntime,
    enterprise_roster: set[str],
) -> None:
    enterprises = [
        await _create_enterprise(postgres_runtime, label=f"one-open-{index}") for index in range(3)
    ]
    enterprise_roster.update(enterprise.id for enterprise in enterprises)
    first = await _ready_report(
        postgres_runtime, enterprises[0], _submission("REP-ONE-OPEN-001", "June 2026")
    )
    draft = await _consolidate(
        postgres_runtime, [first.id], prepared_by=f"{TEST_PREPARED_BY_PREFIX} One Open"
    )

    async with postgres_runtime.sessions() as db:
        archived = await update_final_report_status(
            db, draft.id, FinalReportStatusUpdate(status="Archived")
        )
        assert archived is not None and archived.status == "Archived"
        await db.commit()

    second = await _ready_report(
        postgres_runtime, enterprises[1], _submission("REP-ONE-OPEN-002", "June 2026")
    )
    replacement = await _consolidate(
        postgres_runtime, [second.id], prepared_by=f"{TEST_PREPARED_BY_PREFIX} One Open Again"
    )
    assert replacement.id != draft.id
    assert replacement.status == "Draft"

    async with postgres_runtime.sessions() as db:
        with pytest.raises(InvalidReportWorkflowError, match="already has a consolidated report"):
            await update_final_report_status(db, draft.id, FinalReportStatusUpdate(status="Draft"))
        await db.rollback()

    async with postgres_runtime.sessions() as db:
        with pytest.raises(InvalidReportWorkflowError, match="generating it again from Reports"):
            await update_final_report_status(
                db, replacement.id, FinalReportStatusUpdate(status="Finalized")
            )
        await db.rollback()

    async with postgres_runtime.sessions() as db:
        db.add(
            FinalReport(
                report_code=f"CON-TEST-{uuid4().hex[:12]}",
                title="Open period uniqueness verification",
                period="June 2026",
                generated_on=datetime.now(UTC),
                prepared_by=f"{TEST_PREPARED_BY_PREFIX} Open Period Constraint",
                prepared_role="Staff Processing Division",
                status="Draft",
                total_unique=0,
                enterprise_count=0,
                enterprise_total=0,
            )
        )
        with pytest.raises(IntegrityError):
            await db.flush()
        await db.rollback()


@pytest.mark.asyncio
async def test_final_report_listing_uses_snapshots_scope_order_and_pagination(
    postgres_runtime: PostgresRuntime,
) -> None:
    first_enterprise = await _create_enterprise(postgres_runtime, label="f09-list-one")
    second_enterprise = await _create_enterprise(postgres_runtime, label="f09-list-two")
    generated_on = datetime(2200, 1, 1, 8, tzinfo=UTC)
    first_records = await _seed_final_listing_records(
        postgres_runtime,
        first_enterprise,
        count=2,
        label="list-one",
        generated_on=generated_on,
    )
    second_records = await _seed_final_listing_records(
        postgres_runtime,
        second_enterprise,
        count=1,
        label="list-two",
        generated_on=generated_on,
    )
    all_records = [*first_records, *second_records]

    mutated_record = first_records[0]
    async with postgres_runtime.sessions() as db:
        intake = await db.get(EnterpriseReportSubmission, mutated_record.intake_report_id)
        assert intake is not None
        intake.enterprise_name = "Mutable intake changed after finalization"
        intake.report_id = "REP-F09-MUTATED"
        intake.unique_count = 999
        intake.entries = 999
        intake.payload_json = json.dumps(
            {
                "demo": {
                    "thisProvMale": "0",
                    "thisProvFemale": "999",
                    "otherProvMale": "0",
                    "otherProvFemale": "0",
                    "foreignMale": "0",
                    "foreignFemale": "0",
                }
            }
        )
        await db.commit()

    staff = _reader(str(uuid4()), AccountRole.STAFF)
    expected_order = [
        record.report_code
        for record in sorted(all_records, key=lambda record: record.final_id, reverse=True)
    ]
    async with postgres_runtime.sessions() as db:
        first_page = await list_final_reports(db, staff, limit=2, offset=0)
        second_page = await list_final_reports(db, staff, limit=2, offset=2)
        first_enterprise_reports = await list_final_reports(
            db,
            _reader(first_enterprise.id, AccountRole.ENTERPRISE),
        )
        empty_reports = await list_final_reports(
            db,
            _reader(str(uuid4()), AccountRole.ENTERPRISE),
        )

    combined = [*first_page, *second_page]
    assert [report.id for report in combined[:3]] == expected_order
    mutated_summary = next(
        source
        for report in combined
        for source in report.sources
        if source.id == mutated_record.intake_report_id
    )
    assert mutated_summary.enterprise == mutated_record.snapshot_enterprise
    assert mutated_summary.unique == mutated_record.snapshot_unique
    assert mutated_summary.entry != 999
    assert mutated_summary.demographics is not None
    assert mutated_summary.demographics.thisProvMale == mutated_record.snapshot_unique
    assert {report.id for report in first_enterprise_reports} == {
        record.report_code for record in first_records
    }
    assert empty_reports == []

    application = _create_test_app(postgres_runtime)
    transport = ASGITransport(app=application)
    expected_enterprise_order = [
        record.report_code
        for record in sorted(first_records, key=lambda record: record.final_id, reverse=True)
    ]
    async with AsyncClient(transport=transport, base_url="http://test") as client:
        response = await client.get(
            "/operational/reports/final?limit=1&offset=1",
            headers=_authorization(first_enterprise),
        )
        invalid_limit = await client.get(
            "/operational/reports/final?limit=501",
            headers=_authorization(first_enterprise),
        )

    assert response.status_code == 200
    assert [report["id"] for report in response.json()] == [expected_enterprise_order[1]]
    assert invalid_limit.status_code == 422


@pytest.mark.asyncio
async def test_final_report_listing_query_count_is_bounded(
    postgres_runtime: PostgresRuntime,
) -> None:
    enterprise = await _create_enterprise(postgres_runtime, label="f09-query-count")
    records = await _seed_final_listing_records(
        postgres_runtime,
        enterprise,
        count=20,
        label="query-count",
        generated_on=datetime(2300, 1, 1, 8, tzinfo=UTC),
    )
    staff = _reader(str(uuid4()), AccountRole.STAFF)
    statements: list[str] = []

    def capture_statement(
        _connection: object,
        _cursor: object,
        statement: str,
        _parameters: object,
        _context: object,
        _executemany: bool,
    ) -> None:
        statements.append(statement)

    event.listen(postgres_runtime.engine.sync_engine, "before_cursor_execute", capture_statement)
    try:
        async with postgres_runtime.sessions() as db:
            one_report = await list_final_reports(db, staff, limit=1)
        one_report_query_count = len(statements)

        statements.clear()
        async with postgres_runtime.sessions() as db:
            twenty_reports = await list_final_reports(db, staff, limit=20)
        twenty_report_statements = list(statements)
    finally:
        event.remove(
            postgres_runtime.engine.sync_engine,
            "before_cursor_execute",
            capture_statement,
        )

    assert len(one_report) == 1
    assert len(twenty_reports) == len(records)
    assert len(twenty_report_statements) <= one_report_query_count + 1
    assert len(twenty_report_statements) <= 3
    assert all(
        "enterprise_report_submissions" not in statement.lower()
        for statement in twenty_report_statements
    )


@pytest.mark.asyncio
async def test_unified_desktop_report_round_trip_and_single_staff_consolidation(
    postgres_runtime: PostgresRuntime,
) -> None:
    enterprise = await _create_enterprise(postgres_runtime, label="desktop-report")
    fixture_path = REPORT_FIXTURES / "entrance-exit-establishment-report.json"
    saved = json.loads(fixture_path.read_text())
    async with postgres_runtime.sessions() as db:
        account = await db.get(Account, enterprise.id)
        assert account is not None
        assert account.enterprise_profile is not None
        saved["payload"]["counting"]["enterprise_id"] = account.enterprise_profile.enterprise_id
    saved["payload"]["attractionCode"] = "205"  # Client metadata cannot override the profile.
    counting = saved["payload"]["counting"]
    counting["snapshot_version"] = snapshot_digest(counting)
    payload = DesktopReportSubmissionIngest(
        submissionId=saved["submission_id"],
        reportId=saved["report_id"],
        period=saved["period"],
        submittedAt=saved["submitted_at"],
        entries=3,
        exits=4,
        peakOccupancy=2,
        uniqueCount=2,
        submittedBy=ReportSubmitterIngest(name="Ana Reyes", position="Front desk officer"),
        declaration=declaration_ingest(),
        signature=signature_ingest(),
        payload=saved["payload"],
    )
    report = await _ready_report(postgres_runtime, enterprise, payload)
    assert report.metrics == {"entry": 3, "exit": 4, "peak": "2", "unique": 2}
    assert report.attraction.code == "411"
    assert report.payload is not None
    assert report.payload["attractionCode"] == "411"
    assert report.payload["counting"]["snapshot_version"] == counting["snapshot_version"]
    assert report.demographics is not None
    assert report.demographics.thisProvMale == report.demographics.thisProvFemale == 1
    await _assert_lists_carry_the_payload_summary(postgres_runtime, enterprise, report.id)
    final = await _consolidate(
        postgres_runtime, [report.id], prepared_by=f"{TEST_PREPARED_BY_PREFIX} unified"
    )
    assert final.enterpriseCount == 1
    assert final.totalUnique == 2
    assert (final.totalEntry, final.totalExit) == (3, 4)
    assert len(final.sources) == 1
    assert final.sources[0].counting == counting
    assert final.sources[0].unique == 2
    assert final.sources[0].attractionCode == "411"
    assert final.sources[0].enterpriseProfileId == enterprise.id
    # The finalized source stores its own frozen snapshot rather than reading a mutable intake payload.
    async with postgres_runtime.sessions() as db:
        source = await db.get(EnterpriseReportSubmission, report.id)
        assert source is not None
        source.payload_json = "{}"
        source.enterprise_profile.attraction_code = "205"
        assert to_intake_report_summary(source).attraction.code == "411"
        await db.commit()
    async with postgres_runtime.sessions() as db:
        account = await db.get(Account, enterprise.id)
        assert account is not None
        found = await list_final_reports(db, account)
        retained = next(item for item in found if item.id == final.id)
        # Lists leave each source's counting snapshot out; the report keeps its frozen copy.
        assert retained.sources[0].counting is None
        assert retained.sources[0].attractionCode == "411"
        stored = await db.scalar(select(FinalReport).where(FinalReport.report_code == final.id))
        assert stored is not None
        assert (await to_final_report_summary(db, stored)).sources[0].counting == counting


async def _assert_lists_carry_the_payload_summary(
    runtime: PostgresRuntime, enterprise: CreatedEnterprise, report_id: str
) -> None:
    """Report lists send the stored payload without its day-by-day detail; the desktop list sends
    all of it; a report stored before the summary existed is summarized from its payload."""

    async def listed(account: Account, *, full_payload: bool = False) -> IntakeReportSummary:
        reports = await list_intake_reports(db, account, full_payload=full_payload)
        return next(item for item in reports if item.id == report_id)

    async with runtime.sessions() as db:
        account = await db.get(Account, enterprise.id)
        assert account is not None
        lean = await listed(account)
        full = await listed(account, full_payload=True)
        assert lean.payload is not None and full.payload is not None
        assert "counting" in full.payload
        assert lean.payload == {
            key: value
            for key, value in full.payload.items()
            if key not in REPORT_PAYLOAD_DETAIL_KEYS
        }
        assert lean.model_dump(exclude={"payload"}) == full.model_dump(exclude={"payload"})
        everything = await list_intake_reports(db, account)
        assert await count_intake_reports(db, account) == (
            len(everything),
            sum(item.status == "Pending Review" for item in everything),
        )

        stored = await db.get(EnterpriseReportSubmission, report_id)
        assert stored is not None
        stored.payload_summary_json = None
        await db.commit()

    async with runtime.sessions() as db:
        account = await db.get(Account, enterprise.id)
        assert account is not None
        assert await listed(account) == lean
