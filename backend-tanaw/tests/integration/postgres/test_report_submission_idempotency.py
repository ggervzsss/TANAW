import asyncio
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
from sqlalchemy import delete, func, or_, select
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
    ReportSubmissionOperation,
)
from app.features.reporting.schemas import IntakeReportSummary
from tests.support.auth_sessions import bearer_headers, ensure_bearer_session
from tests.support.counting import counting_snapshot
from tests.support.declaration import DECLARATION, SIGNATURE
from tests.support.postgres import PostgresRuntime, open_postgres_runtime

TEST_EMAIL_PATTERN = "tanaw-idempotency-pg-%@example.com"


@dataclass(frozen=True)
class CreatedAccount:
    id: str
    email: str
    enterprise_key: str | None = None


@dataclass(frozen=True)
class SideEffectCounts:
    operations: int
    activities: int
    notifications: int
    report_events: int
    activity_events: int
    notification_events: int


@pytest_asyncio.fixture
async def postgres_runtime(monkeypatch: pytest.MonkeyPatch) -> AsyncIterator[PostgresRuntime]:
    async with open_postgres_runtime(
        _clean_rows,
        jwt_secret_key="tanaw-report-idempotency-jwt-secret-123456789",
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
        if intake_ids:
            await db.execute(
                delete(RealtimeOutbox).where(
                    or_(
                        RealtimeOutbox.payload["report_id"].as_string().in_(intake_ids),
                        RealtimeOutbox.payload["source_id"].as_string().in_(intake_ids),
                    )
                )
            )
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
                delete(RealtimeOutbox).where(
                    or_(
                        RealtimeOutbox.scope["recipient_account_id"].as_string().in_(account_ids),
                        RealtimeOutbox.scope["enterprise_account_id"].as_string().in_(account_ids),
                    )
                )
            )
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


async def _create_accounts(runtime: PostgresRuntime, *, label: str) -> tuple[CreatedAccount, int]:
    suffix = uuid4().hex[:10]
    enterprise = Account(
        id=str(uuid4()),
        email=f"tanaw-idempotency-pg-enterprise-{label}-{suffix}@example.com",
        password_hash="unused-test-password-hash",
        role=AccountRole.ENTERPRISE,
        display_name=f"Idempotency Enterprise {label}",
        title="Enterprise Account",
        status=AccountStatus.ACTIVE,
        activated_at=datetime.now(UTC),
        password_changed_at=datetime.now(UTC),
        enterprise_profile=EnterpriseProfile(
            enterprise_id=f"idempotency-enterprise-{label}-{suffix}",
            enterprise_name=f"Idempotency Enterprise {label}",
            attraction_code="411",
            manager_name=f"Manager {label}",
            barangay="Poblacion",
        ),
    )
    staff = Account(
        id=str(uuid4()),
        email=f"tanaw-idempotency-pg-staff-{label}-{suffix}@example.com",
        password_hash="unused-test-password-hash",
        role=AccountRole.STAFF,
        display_name=f"Idempotency Staff {label}",
        title="LGU Staff",
        status=AccountStatus.ACTIVE,
        activated_at=datetime.now(UTC),
        password_changed_at=datetime.now(UTC),
    )
    async with runtime.sessions() as db:
        db.add_all([enterprise, staff])
        await db.commit()
        staff_count = int(
            await db.scalar(
                select(func.count())
                .select_from(Account)
                .where(
                    Account.role == AccountRole.STAFF,
                    Account.status == AccountStatus.ACTIVE,
                    Account.activated_at.is_not(None),
                )
            )
            or 0
        )
    assert enterprise.enterprise_profile is not None
    return CreatedAccount(
        id=enterprise.id,
        email=enterprise.email,
        enterprise_key=enterprise.enterprise_profile.enterprise_id,
    ), staff_count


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
    submission_id: str,
    *,
    entries: int = 12,
    notes: str | None = None,
) -> dict[str, Any]:
    unique_count = 6
    return {
        "submissionId": submission_id,
        "reportId": "REP-IDEMPOTENT-001",
        "period": "June 2026",
        "submittedAt": "2026-07-02T08:00:00Z",
        "entries": entries,
        "exits": 7,
        "peakOccupancy": 5,
        "uniqueCount": unique_count,
        "notes": notes,
        "syncStatus": "pending_cloud_sync",
        "submittedBy": {"name": "Ana Reyes", "position": "Front desk officer"},
        "declaration": dict(DECLARATION),
        "signature": dict(SIGNATURE),
        "payload": {
            "counting": counting_snapshot("June 2026", entries=entries, exits=7, peak=5, unique=6),
            "status": "Submitted",
            "demo": {
                "thisProvMale": str(unique_count),
                "thisProvFemale": "0",
                "otherProvMale": "0",
                "otherProvFemale": "0",
                "foreignMale": "0",
                "foreignFemale": "0",
            },
            "metrics": {
                "entries": entries,
                "exits": 7,
                "peak": 5,
                "unique": unique_count,
            },
        },
    }


async def _post_submission(
    client: AsyncClient,
    enterprise: CreatedAccount,
    payload: dict[str, Any],
) -> Response:
    payload = copy.deepcopy(payload)
    report_payload = payload["payload"]
    assert isinstance(report_payload, dict)
    snapshot = report_payload["counting"]
    assert isinstance(snapshot, dict)
    snapshot["enterprise_id"] = enterprise.enterprise_key
    snapshot["snapshot_version"] = snapshot_digest(snapshot)
    return await client.post(
        "/operational/desktop/report-submissions",
        headers=_authorization(enterprise),
        json=payload,
    )


async def _report_id(runtime: PostgresRuntime, enterprise_id: str) -> str:
    async with runtime.sessions() as db:
        report_id = await db.scalar(
            select(EnterpriseReportSubmission.id).where(
                EnterpriseReportSubmission.enterprise_profile_id == enterprise_id
            )
        )
    assert report_id is not None
    return report_id


async def _side_effect_counts(
    runtime: PostgresRuntime,
    enterprise_id: str,
    report_id: str,
) -> SideEffectCounts:
    async with runtime.sessions() as db:
        return SideEffectCounts(
            operations=int(
                await db.scalar(
                    select(func.count())
                    .select_from(ReportSubmissionOperation)
                    .where(ReportSubmissionOperation.enterprise_profile_id == enterprise_id)
                )
                or 0
            ),
            activities=int(
                await db.scalar(
                    select(func.count())
                    .select_from(ActivityLog)
                    .where(ActivityLog.source_id == report_id)
                )
                or 0
            ),
            notifications=int(
                await db.scalar(
                    select(func.count())
                    .select_from(UserNotification)
                    .where(UserNotification.source_id == report_id)
                )
                or 0
            ),
            report_events=int(
                await db.scalar(
                    select(func.count())
                    .select_from(RealtimeOutbox)
                    .where(RealtimeOutbox.payload["report_id"].as_string() == report_id)
                )
                or 0
            ),
            activity_events=int(
                await db.scalar(
                    select(func.count())
                    .select_from(RealtimeOutbox)
                    .where(
                        RealtimeOutbox.event_type == "activity.created",
                        RealtimeOutbox.payload["source_id"].as_string() == report_id,
                    )
                )
                or 0
            ),
            notification_events=int(
                await db.scalar(
                    select(func.count())
                    .select_from(RealtimeOutbox)
                    .where(
                        RealtimeOutbox.event_type == "notification.created",
                        RealtimeOutbox.payload["source_id"].as_string() == report_id,
                    )
                )
                or 0
            ),
        )


@pytest.mark.asyncio
async def test_successful_retry_replays_without_duplicate_side_effects(
    postgres_runtime: PostgresRuntime,
) -> None:
    enterprise, staff_count = await _create_accounts(postgres_runtime, label="retry")
    application = _create_test_app(postgres_runtime)
    payload = _submission(str(uuid4()))

    async with AsyncClient(
        transport=ASGITransport(app=application), base_url="http://test"
    ) as client:
        first = await _post_submission(client, enterprise, payload)
        assert first.status_code == 202
        report_id = first.json()["id"]
        first_counts = await _side_effect_counts(postgres_runtime, enterprise.id, report_id)

        replay = await _post_submission(client, enterprise, payload)
        assert replay.status_code == 202
        assert replay.json() == first.json()

    assert first_counts == SideEffectCounts(1, 2, staff_count, 1, 2, staff_count)
    assert await _side_effect_counts(postgres_runtime, enterprise.id, report_id) == first_counts


@pytest.mark.asyncio
async def test_concurrent_identical_submissions_are_processed_once(
    postgres_runtime: PostgresRuntime,
) -> None:
    enterprise, staff_count = await _create_accounts(postgres_runtime, label="concurrent")
    application = _create_test_app(postgres_runtime)
    payload = _submission(str(uuid4()))

    async with AsyncClient(
        transport=ASGITransport(app=application), base_url="http://test"
    ) as client:
        responses = await asyncio.gather(
            _post_submission(client, enterprise, payload),
            _post_submission(client, enterprise, payload),
        )

    assert [response.status_code for response in responses] == [202, 202]
    assert responses[0].json() == responses[1].json()
    report_id = responses[0].json()["id"]
    assert await _side_effect_counts(
        postgres_runtime, enterprise.id, report_id
    ) == SideEffectCounts(1, 2, staff_count, 1, 2, staff_count)


@pytest.mark.asyncio
async def test_rolled_back_submission_identity_can_be_retried(
    postgres_runtime: PostgresRuntime,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    enterprise, staff_count = await _create_accounts(postgres_runtime, label="rollback")
    application = _create_test_app(postgres_runtime)
    payload = _submission(str(uuid4()))
    original_notify = reporting_router.notify_staff_report_submission
    attempts = 0

    async def fail_once(db: AsyncSession, actor: Account, report: IntakeReportSummary) -> None:
        nonlocal attempts
        attempts += 1
        if attempts == 1:
            raise RuntimeError("simulated side-effect failure")
        await original_notify(db, actor, report)

    monkeypatch.setattr(reporting_router, "notify_staff_report_submission", fail_once)

    async with AsyncClient(
        transport=ASGITransport(app=application), base_url="http://test"
    ) as client:
        with pytest.raises(RuntimeError, match="simulated side-effect failure"):
            await _post_submission(client, enterprise, payload)
        retried = await _post_submission(client, enterprise, payload)
        assert retried.status_code == 202

    report_id = await _report_id(postgres_runtime, enterprise.id)
    assert await _side_effect_counts(
        postgres_runtime, enterprise.id, report_id
    ) == SideEffectCounts(1, 2, staff_count, 1, 2, staff_count)


@pytest.mark.asyncio
async def test_second_submission_for_a_month_conflicts_and_does_not_consume_identity(
    postgres_runtime: PostgresRuntime,
) -> None:
    enterprise, _ = await _create_accounts(postgres_runtime, label="workflow-conflict")
    application = _create_test_app(postgres_runtime)
    first_payload = _submission(str(uuid4()))
    second_payload = _submission(str(uuid4()), entries=14, notes="Corrected totals")

    async with AsyncClient(
        transport=ASGITransport(app=application), base_url="http://test"
    ) as client:
        first = await _post_submission(client, enterprise, first_payload)
        assert first.status_code == 202
        second = await _post_submission(client, enterprise, second_payload)
        assert second.status_code == 409
        assert "already been submitted" in second.json()["detail"]
        assert "one report per reporting month" in second.json()["detail"]

        second_retry = await _post_submission(client, enterprise, second_payload)
        assert second_retry.status_code == 409

        changed_replay = dict(first_payload)
        changed_replay["notes"] = "Different data with a reused identity"
        identity_conflict = await _post_submission(client, enterprise, changed_replay)
        assert identity_conflict.status_code == 409
        assert "different request data" in identity_conflict.json()["detail"]

    report_id = first.json()["id"]
    counts = await _side_effect_counts(postgres_runtime, enterprise.id, report_id)
    assert counts.operations == 1
    # The submission and its signed declaration are each recorded once.
    assert counts.activities == 2
