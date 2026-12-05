"""An enterprise reads back its own reports, with where each stands in the staff review."""

import copy
from collections.abc import AsyncIterator
from dataclasses import dataclass
from datetime import UTC, datetime
from typing import Any
from uuid import uuid4

import pytest
import pytest_asyncio
from fastapi import FastAPI
from httpx import ASGITransport, AsyncClient, Response
from sqlalchemy import delete, or_, select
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
from app.features.activity_logs.models import ActivityLog
from app.features.notifications.models import UserNotification
from app.features.realtime.models import RealtimeOutbox
from app.features.reporting import router as reporting_router
from app.features.reporting.counting import snapshot_digest
from app.features.reporting.models import (
    EnterpriseReportSubmission,
    FinalReport,
    ReportSubmissionOperation,
)
from tests.support.auth_sessions import bearer_headers, ensure_bearer_session
from tests.support.counting import counting_snapshot
from tests.support.postgres import PostgresRuntime, open_postgres_runtime

TEST_EMAIL_PATTERN = "tanaw-desktop-reports-pg-%@example.com"
TEST_PREPARED_BY = "Desktop Reports PG"


@dataclass(frozen=True)
class CreatedAccount:
    id: str
    display_name: str
    enterprise_key: str | None = None
    enterprise_name: str | None = None
    email: str = ""


@pytest_asyncio.fixture
async def postgres_runtime(monkeypatch: pytest.MonkeyPatch) -> AsyncIterator[PostgresRuntime]:
    async with open_postgres_runtime(
        _clean_rows,
        jwt_secret_key="tanaw-desktop-reports-jwt-secret-1234567890",
    ) as runtime:
        settings = runtime.settings
        monkeypatch.setattr(security, "get_settings", lambda: settings)
        yield runtime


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
        final_ids = list(
            await db.scalars(
                select(FinalReport.id).where(FinalReport.prepared_by == TEST_PREPARED_BY)
            )
        )
        outbox_conditions = []
        if intake_ids or final_ids:
            outbox_conditions.extend(
                [
                    RealtimeOutbox.payload["report_id"].as_string().in_([*intake_ids, *final_ids]),
                    RealtimeOutbox.payload["source_id"].as_string().in_(intake_ids),
                ]
            )
        if account_ids:
            outbox_conditions.extend(
                [
                    RealtimeOutbox.scope["recipient_account_id"].as_string().in_(account_ids),
                    RealtimeOutbox.scope["enterprise_account_id"].as_string().in_(account_ids),
                    RealtimeOutbox.payload["account_id"].as_string().in_(account_ids),
                ]
            )
        if outbox_conditions:
            await db.execute(delete(RealtimeOutbox).where(or_(*outbox_conditions)))
        if final_ids:
            await db.execute(delete(FinalReport).where(FinalReport.id.in_(final_ids)))
        if intake_ids:
            await db.execute(delete(ActivityLog).where(ActivityLog.source_id.in_(intake_ids)))
            await db.execute(
                delete(UserNotification).where(UserNotification.source_id.in_(intake_ids))
            )
            await db.execute(
                delete(ReportSubmissionOperation).where(
                    ReportSubmissionOperation.intake_report_id.in_(intake_ids)
                )
            )
            await db.execute(
                delete(EnterpriseReportSubmission).where(
                    EnterpriseReportSubmission.id.in_(intake_ids)
                )
            )
        if account_ids:
            await db.execute(
                delete(UserNotification).where(
                    or_(
                        UserNotification.recipient_account_id.in_(account_ids),
                        UserNotification.created_by_account_id.in_(account_ids),
                    )
                )
            )
            await db.execute(delete(Account).where(Account.id.in_(account_ids)))
        await db.commit()


async def _create_account(
    runtime: PostgresRuntime, role: AccountRole, *, label: str
) -> CreatedAccount:
    suffix = uuid4().hex[:10]
    name = f"Desktop {role.value.title()} {label}"
    account = Account(
        id=str(uuid4()),
        email=f"tanaw-desktop-reports-pg-{role.value}-{label}-{suffix}@example.com",
        password_hash="unused-test-password-hash",
        role=role,
        display_name=name,
        title=role.value,
        status=AccountStatus.ACTIVE,
        activated_at=datetime.now(UTC),
        password_changed_at=datetime.now(UTC),
        enterprise_profile=(
            EnterpriseProfile(
                enterprise_id=f"desktop-reports-{label}-{suffix}",
                enterprise_name=name,
                attraction_code="411",
                manager_name=f"Manager {label}",
                barangay="Poblacion",
            )
            if role == AccountRole.ENTERPRISE
            else None
        ),
    )
    async with runtime.sessions() as db:
        db.add(account)
        await db.commit()
    profile = account.enterprise_profile
    return CreatedAccount(
        id=account.id,
        display_name=name,
        enterprise_key=profile.enterprise_id if profile else None,
        enterprise_name=profile.enterprise_name if profile else None,
        email=account.email,
    )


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


def _authorization(account: CreatedAccount) -> dict[str, str]:
    return bearer_headers(account.id)


def _submission(
    *,
    report_id: str = "REP-DESKTOP-001",
    period: str = "June 2026",
    submitted_at: str = "2026-07-02T08:00:00Z",
    entries: int = 12,
    submission_id: str | None = None,
) -> dict[str, Any]:
    unique_count = 6
    return {
        "submissionId": submission_id or str(uuid4()),
        "reportId": report_id,
        "period": period,
        "submittedAt": submitted_at,
        "entries": entries,
        "exits": 7,
        "peakOccupancy": 5,
        "uniqueCount": unique_count,
        "notes": None,
        "syncStatus": "pending_cloud_sync",
        "submittedBy": {"name": "Ana Reyes", "position": "Front desk officer"},
        "payload": {
            "counting": counting_snapshot(period, entries=entries, exits=7, peak=5, unique=6),
            "status": "Submitted",
            "demo": {
                "thisProvMale": str(unique_count),
                "thisProvFemale": "0",
                "otherProvMale": "0",
                "otherProvFemale": "0",
                "foreignMale": "0",
                "foreignFemale": "0",
            },
            "metrics": {"entries": entries, "exits": 7, "peak": 5, "unique": unique_count},
        },
    }


async def _submit(
    client: AsyncClient, enterprise: CreatedAccount, payload: dict[str, Any]
) -> Response:
    payload = copy.deepcopy(payload)
    snapshot = payload["payload"]["counting"]
    snapshot["enterprise_id"] = enterprise.enterprise_key
    snapshot["snapshot_version"] = snapshot_digest(snapshot)
    return await client.post(
        "/operational/desktop/report-submissions",
        headers=_authorization(enterprise),
        json=payload,
    )


async def _accept(client: AsyncClient, actor: CreatedAccount, report_id: str) -> Response:
    return await client.patch(
        f"/operational/reports/intake/{report_id}/status",
        headers=_authorization(actor),
        json={"status": "Ready to Consolidate"},
    )


def _client(runtime: PostgresRuntime) -> AsyncClient:
    return AsyncClient(
        transport=ASGITransport(app=_create_test_app(runtime)), base_url="http://test"
    )


@pytest.mark.asyncio
async def test_enterprises_list_only_their_own_reports_newest_first(
    postgres_runtime: PostgresRuntime,
) -> None:
    enterprise = await _create_account(postgres_runtime, AccountRole.ENTERPRISE, label="own")
    other = await _create_account(postgres_runtime, AccountRole.ENTERPRISE, label="own-other")
    staff = await _create_account(postgres_runtime, AccountRole.STAFF, label="own")

    async with _client(postgres_runtime) as client:
        june = (await _submit(client, enterprise, _submission())).json()
        july = (
            await _submit(
                client,
                enterprise,
                _submission(
                    report_id="REP-DESKTOP-002",
                    period="July 2026",
                    submitted_at="2026-08-03T08:00:00Z",
                ),
            )
        ).json()
        others = (await _submit(client, other, _submission(report_id="REP-OTHER"))).json()
        assert (await _accept(client, staff, june["id"])).status_code == 200

        listed = await client.get(
            "/operational/desktop/report-submissions", headers=_authorization(enterprise)
        )
        june_only = await client.get(
            "/operational/desktop/report-submissions",
            headers=_authorization(enterprise),
            params={"period": "June 2026"},
        )
        other_listed = await client.get(
            "/operational/desktop/report-submissions", headers=_authorization(other)
        )
        staff_listed = await client.get(
            "/operational/desktop/report-submissions", headers=_authorization(staff)
        )

    assert listed.status_code == 200
    assert [report["id"] for report in listed.json()] == [july["id"], june["id"]]
    assert [report["status"] for report in listed.json()] == [
        "Pending Review",
        "Ready to Consolidate",
    ]
    assert [report["id"] for report in june_only.json()] == [june["id"]]
    assert [report["id"] for report in other_listed.json()] == [others["id"]]
    assert staff_listed.status_code == 403


@pytest.mark.asyncio
async def test_reports_record_who_submitted_them_and_from_which_account(
    postgres_runtime: PostgresRuntime,
) -> None:
    enterprise = await _create_account(postgres_runtime, AccountRole.ENTERPRISE, label="signer")
    staff = await _create_account(postgres_runtime, AccountRole.STAFF, label="signer")
    body = _submission()
    body["submittedBy"] = {"name": "  Ana   Reyes ", "position": " Front desk officer "}
    # The sending account comes from the session; a value in the upload is ignored.
    body["submittedByAccount"] = {"accountId": staff.id, "email": "someone@example.com"}

    async with _client(postgres_runtime) as client:
        missing = _submission(report_id="REP-NO-SIGNER")
        del missing["submittedBy"]
        refused_missing = await _submit(client, enterprise, missing)
        blank = _submission(report_id="REP-BLANK-SIGNER")
        blank["submittedBy"] = {"name": "   ", "position": None}
        refused_blank = await _submit(client, enterprise, blank)

        sent = await _submit(client, enterprise, body)
        report_id = sent.json()["id"]
        accepted = await _accept(client, staff, report_id)
        staff_listed = await client.get(
            "/operational/reports/intake", headers=_authorization(staff)
        )
        own_listed = await client.get(
            "/operational/desktop/report-submissions", headers=_authorization(enterprise)
        )

    assert refused_missing.status_code == 422
    assert refused_blank.status_code == 422
    assert sent.status_code == 202
    expected_submitter = {"name": "Ana Reyes", "position": "Front desk officer"}
    expected_account = {"accountId": enterprise.id, "email": enterprise.email}
    assert sent.json()["submittedBy"] == expected_submitter
    assert sent.json()["submittedByAccount"] == expected_account
    # A review decision never changes who submitted the report.
    assert accepted.json()["submittedBy"] == expected_submitter
    staff_report = next(item for item in staff_listed.json() if item["id"] == report_id)
    assert staff_report["submittedBy"] == expected_submitter
    assert staff_report["submittedByAccount"] == expected_account
    assert own_listed.json()[0]["submittedBy"] == expected_submitter

    async with postgres_runtime.sessions() as db:
        row = await db.get(EnterpriseReportSubmission, report_id)
        assert row is not None
        assert row.submitted_by_name == "Ana Reyes"
        assert row.submitted_by_position == "Front desk officer"
        assert row.submitted_by_account_id == enterprise.id
        assert row.submitted_by_account_email == enterprise.email
        log = await db.scalar(select(ActivityLog).where(ActivityLog.source_id == report_id))
        assert log is not None
        assert log.summary.endswith("Submitted by Ana Reyes (Front desk officer).")


@pytest.mark.asyncio
async def test_reports_without_a_recorded_submitter_read_as_null(
    postgres_runtime: PostgresRuntime,
) -> None:
    enterprise = await _create_account(postgres_runtime, AccountRole.ENTERPRISE, label="legacy")
    staff = await _create_account(postgres_runtime, AccountRole.STAFF, label="legacy")
    async with postgres_runtime.sessions() as db:
        legacy = EnterpriseReportSubmission(
            report_id="REP-LEGACY-001",
            enterprise_profile_id=enterprise.id,
            enterprise_name=enterprise.enterprise_name or "Legacy",
            attraction_code="411",
            barangay="Poblacion",
            period="May 2026",
            month="May",
            submitted_at=datetime(2026, 6, 2, tzinfo=UTC),
            unique_count=0,
            status="Submitted",
            review_status="Pending Review",
        )
        db.add(legacy)
        await db.commit()
        legacy_id = legacy.id

    async with _client(postgres_runtime) as client:
        listed = await client.get(
            "/operational/reports/intake",
            headers=_authorization(staff),
            params={"period": "May 2026"},
        )

    report = next(item for item in listed.json() if item["id"] == legacy_id)
    assert report["submittedBy"] is None
    assert report["submittedByAccount"] is None
