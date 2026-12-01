"""The generated development dataset round trip against PostgreSQL: on, status, feed, off."""

import itertools
import json
import re
from collections import Counter, defaultdict
from collections.abc import AsyncIterator
from datetime import UTC, datetime, timedelta
from pathlib import Path
from typing import Any
from uuid import uuid4

import pytest
import pytest_asyncio
from sqlalchemy import delete, func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.features.accounts.models import Account, AccountRole, AccountStatus
from app.features.activity_logs.models import ActivityLog
from app.features.mail.models import EmailOutbox
from app.features.mock_data.calendar import MANILA, opening_time, to_manila
from app.features.mock_data.catalog import DESKTOP_KEY, ENTERPRISES_BY_KEY
from app.features.mock_data.cli import dataset_status, turn_off, turn_on
from app.features.mock_data.feeder import FeedState, feed_once
from app.features.mock_data.it_people import LGU_DOMAIN
from app.features.mock_data.marker import load_marker, load_marker_row
from app.features.mock_data.removal import remove_mock_data
from app.features.mock_data.telemetry import check_in
from app.features.monitoring.check_ins import record_desktop_check_in
from app.features.monitoring.models import EnterpriseTelemetrySnapshot, OperationalAlert
from app.features.notifications.models import UserNotification
from app.features.realtime.models import RealtimeOutbox
from app.features.reporting.final_reports import active_enterprise_ids
from app.features.reporting.models import (
    EnterpriseReportSubmission,
    FinalReport,
    FinalReportSource,
)
from app.features.requests.models import Request, RequestMessage
from tests.support.postgres import PostgresRuntime, open_postgres_runtime

NOW = datetime(2026, 11, 30, 18, 0, tzinfo=MANILA)
PASSWORD = "tanawsanpedro0)"
STAFF_EMAIL_PATTERN = "tanaw-devaccount-pg-%@example.com"
FORBIDDEN = re.compile(r"sample|mock|demo", re.IGNORECASE)
MAX_GAP = timedelta(seconds=600)


@pytest_asyncio.fixture
async def postgres_runtime() -> AsyncIterator[PostgresRuntime]:
    async with open_postgres_runtime(_clean_rows) as runtime:
        yield runtime


async def _clean_rows(runtime: PostgresRuntime) -> None:
    async with runtime.sessions() as db:
        await remove_mock_data(db)
        staff_ids = list(
            await db.scalars(select(Account.id).where(Account.email.like(STAFF_EMAIL_PATTERN)))
        )
        if staff_ids:
            await db.execute(
                delete(UserNotification).where(UserNotification.recipient_account_id.in_(staff_ids))
            )
            await db.execute(delete(Account).where(Account.id.in_(staff_ids)))
            await db.execute(
                delete(RealtimeOutbox).where(
                    RealtimeOutbox.payload["account_id"].as_string().in_(staff_ids)
                )
            )
        await db.commit()


async def _create_staff(runtime: PostgresRuntime) -> None:
    """The development Staff, IT and Admin accounts the dataset builds on."""
    created = datetime(2020, 1, 1, tzinfo=UTC)
    async with runtime.sessions() as db:
        for role, name, title in (
            (AccountRole.STAFF, "Maria Santos", "LGU Staff"),
            (AccountRole.IT, "Jose Dela Paz", "IT Personnel"),
            (AccountRole.ADMIN, "Liza Manalo", "Admin"),
        ):
            db.add(
                Account(
                    id=str(uuid4()),
                    email=f"tanaw-devaccount-pg-{uuid4().hex[:8]}@example.com",
                    password_hash="unused",
                    role=role,
                    display_name=name,
                    title=title,
                    status=AccountStatus.ACTIVE,
                    activated_at=created,
                    created_at=created,
                )
            )
        await db.commit()


def _strings(value: Any) -> list[str]:
    """String values (not keys: "demo" is a real payload key) inside a JSON value."""
    if isinstance(value, str):
        try:
            parsed = json.loads(value)
        except ValueError:
            return [value]
        return _strings(parsed) if isinstance(parsed, dict | list) else [value]
    if isinstance(value, dict):
        return [text for item in value.values() for text in _strings(item)]
    if isinstance(value, list | tuple):
        return [text for item in value for text in _strings(item)]
    return []


async def _seeded_text(db: AsyncSession, accounts: list[str]) -> list[str]:
    texts: list[str] = []
    for account in await db.scalars(select(Account).where(Account.id.in_(accounts))):
        profile = account.enterprise_profile
        assert profile is not None
        texts += [account.email, account.display_name, account.title]
        texts += [profile.enterprise_id, profile.enterprise_name, profile.manager_name]
        texts += [profile.address or "", profile.attraction_description or ""]
    for report in await db.scalars(
        select(EnterpriseReportSubmission).where(
            EnterpriseReportSubmission.enterprise_profile_id.in_(accounts)
        )
    ):
        texts += [report.report_id, report.notes or "", report.remarks or ""]
        texts += _strings(report.payload_json)
    for final in await db.scalars(select(FinalReport)):
        texts += [final.report_code, final.title, final.prepared_by, final.prepared_role]
    for log in await db.scalars(select(ActivityLog)):
        texts += [log.actor, log.target, log.summary, log.it_detail or ""]
        texts += _strings(log.metadata_json or "{}")
    for notice in await db.scalars(select(UserNotification)):
        texts += [notice.title, notice.message, notice.created_by_name or ""]
    for request in await db.scalars(select(Request)):
        texts += [request.title, request.description, request.requester_name]
        texts += [request.affected_area or "", request.camera or ""]
    for message in await db.scalars(select(RequestMessage)):
        texts += [message.message, message.author_name]
    for alert in await db.scalars(select(OperationalAlert)):
        texts += [alert.alert_code, alert.summary, alert.detail or "", alert.camera or ""]
    payloads = await db.scalars(
        select(EnterpriseTelemetrySnapshot.payload_json)
        .where(EnterpriseTelemetrySnapshot.enterprise_profile_id.in_(accounts))
        .order_by(EnterpriseTelemetrySnapshot.captured_at.desc())
        .limit(200)
    )
    for payload in payloads:
        texts += _strings(payload or "{}")
    return texts


async def _check_it_side(db: AsyncSession, marker: Any) -> None:
    """Every request type and state, personnel in every state, finished emails only."""
    requests = list(await db.scalars(select(Request).where(Request.id.in_(marker.request_ids))))
    assert {request.request_group for request in requests} == {
        "Desktop app or camera problem",
        "Report problem",
        "Other",
        "Sign-in help",
        "Account change",
    }
    assert {request.status for request in requests} == {"In Progress", "Resolved", "Approved"}
    codes = [request.request_code for request in sorted(requests, key=lambda r: r.created_at)]
    assert all(re.fullmatch(r"REQ-\d{6}", code) for code in codes)
    assert codes == sorted(codes)
    open_requests = [request for request in requests if request.status == "In Progress"]
    assert any(request.handled_by_account_id is None for request in open_requests)
    assert any(request.handled_by_account_id is not None for request in open_requests)
    assert any(request.enterprise_profile_id is None for request in requests)
    assert {request.change_field for request in requests if request.change_field} == {
        "businessEmail",
        "contactNumber",
        "enterpriseName",
    }
    assert any(request.attachments_json for request in requests)
    kinds = set(
        await db.scalars(
            select(RequestMessage.kind).where(RequestMessage.request_id.in_(marker.request_ids))
        )
    )
    assert kinds == {"message", "note", "status"}
    statuses = set(
        await db.scalars(
            select(RequestMessage.message).where(
                RequestMessage.request_id.in_(marker.request_ids), RequestMessage.kind == "status"
            )
        )
    )
    assert {"Resolved", "Approved", "Reopened"} <= statuses
    assert any(text.endswith(" started on it.") for text in statuses)
    people = list(await db.scalars(select(Account).where(Account.id.in_(marker.lgu_account_ids))))
    assert len(people) == 7
    assert {person.status for person in people} == {AccountStatus.ACTIVE, AccountStatus.INACTIVE}
    assert any(person.activated_at is None for person in people)
    outbox = list(await db.scalars(select(EmailOutbox.status)))
    assert outbox and set(outbox) <= {"accepted", "recorded", "expired"}
    actions = set(
        await db.scalars(
            select(ActivityLog.action).where(ActivityLog.id.in_(marker.activity_log_ids))
        )
    )
    assert {
        "Send Request",
        "Reply to Request",
        "Start Request",
        "Reopen Request",
        "Move Request",
        "Add Note for IT",
        "Request Resolved",
        "Request Account Change",
        "Approve Account Change",
        "Decline Account Change",
        "Account Locked",
        "Send Password Reset",
        "Create LGU Account",
        "Update Account Status",
        "Mark Temporarily Closed",
        "Login",
    } <= actions


@pytest.mark.asyncio
async def test_on_status_feed_off_round_trip(
    postgres_runtime: PostgresRuntime, tmp_path: Path
) -> None:
    sessions = postgres_runtime.sessions
    await _create_staff(postgres_runtime)
    bundle_path = tmp_path / "mock" / "desktop-bundle.json"

    summary = await turn_on(sessions, now=NOW, password=PASSWORD, bundle=bundle_path)

    assert summary["status"] == "created" and summary["replaced"] is None
    assert summary["desktopSignIn"] == {
        "username": "desktop@email.com",
        "email": "pilgrim.office@lolouwengchurch.example",
        "enterpriseId": summary["desktopSignIn"]["enterpriseId"],
        "password": PASSWORD,
        "enterpriseName": "Lolo Uweng Pilgrim Church",
    }
    assert summary["desktopMonths"] == {
        "pending": ["November 2026"],
        "missing": ["August 2026", "September 2026", "October 2026"],
    }
    status = await dataset_status(sessions)
    assert status["status"] == "present"
    # The nine reporting places, plus one invited and one deactivated enterprise account.
    assert status["enterpriseAccounts"] == 11
    assert status["intakeReports"] == summary["counts"]["intakeReports"] == 8 * 34 + 31
    assert status["finalReports"] == 34
    assert status["alerts"] == {"Active": 1}

    async with sessions() as db:
        marker = await load_marker(db)
        assert marker is not None and marker.dataset_id == summary["datasetId"]
        accounts = marker.enterprise_account_ids
        desktop_account = marker.desktop["accountId"]
        other_active = (await active_enterprise_ids(db)) - set(accounts)

        await _check_it_side(db, marker)

        # Reports: one open consolidated report per month, Finalized only when all nine are in.
        finals = list(
            await db.scalars(select(FinalReport).where(FinalReport.id.in_(marker.final_report_ids)))
        )
        assert Counter(final.period for final in finals).most_common(1)[0][1] == 1
        open_periods = await db.execute(
            select(FinalReport.period, func.count())
            .where(FinalReport.status != "Archived")
            .group_by(FinalReport.period)
        )
        assert all(count == 1 for _, count in open_periods.tuples())
        source_rows = await db.execute(
            select(FinalReportSource.final_report_id, FinalReportSource.enterprise_profile_id)
        )
        sources: defaultdict[str, set[str]] = defaultdict(set)
        for final_id, enterprise_id in source_rows.tuples():
            sources[final_id].add(enterprise_id)
        statuses = {final.period: final.status for final in finals}
        for final in finals:
            assert re.fullmatch(r"CON-[A-Z]{3}-\d{4}-\d{4}", final.report_code)
            assert final.enterprise_total == 9 + len(other_active)
            assert final.enterprise_count == len(sources[final.id])
            complete = len(sources[final.id]) == 9 and not other_active
            assert (final.status == "Finalized") == complete
            assert final.title == "Citywide Tourism Aggregation"
            assert final.prepared_by == "Maria Santos"
        for period in ("August 2026", "September 2026", "October 2026"):
            assert statuses[period] == "Draft"
        codes = [final.report_code for final in sorted(finals, key=lambda item: item.generated_on)]
        assert codes == sorted(codes, key=lambda code: int(code.rsplit("-", 1)[1]))

        desktop_periods = set(
            await db.scalars(
                select(EnterpriseReportSubmission.period).where(
                    EnterpriseReportSubmission.enterprise_profile_id == desktop_account
                )
            )
        )
        assert not desktop_periods & {
            "August 2026",
            "September 2026",
            "October 2026",
            "November 2026",
        }
        october = Counter(
            await db.scalars(
                select(EnterpriseReportSubmission.review_status).where(
                    EnterpriseReportSubmission.period == "October 2026",
                    EnterpriseReportSubmission.enterprise_profile_id.in_(accounts),
                )
            )
        )
        assert october == {"Consolidated": 5, "Ready to Consolidate": 2, "Pending Review": 1}
        unread = list(
            await db.scalars(select(UserNotification).where(UserNotification.read_at.is_(None)))
        )
        staff_unread = {notice.source_type for notice in unread if notice.recipient_role == "staff"}
        assert staff_unread == {"enterprise.report"}
        it_unread = {notice.source_type for notice in unread if notice.recipient_role == "it"}
        assert {"request", "enterprise.profile.email"} <= it_unread

        # Check-ins today: from opening to the run time, never more than ten minutes apart.
        for account_id in marker.enterprise_keys:
            spec = ENTERPRISES_BY_KEY[marker.enterprise_keys[account_id]]
            captured = [
                to_manila(moment)
                for moment in await db.scalars(
                    select(EnterpriseTelemetrySnapshot.captured_at)
                    .where(
                        EnterpriseTelemetrySnapshot.enterprise_profile_id == account_id,
                        EnterpriseTelemetrySnapshot.captured_at >= NOW.replace(hour=0, minute=0),
                    )
                    .order_by(EnterpriseTelemetrySnapshot.captured_at)
                )
            ]
            opens = opening_time(spec, NOW.date())
            if opens is not None and opens <= NOW:
                assert captured[0] == opens
            assert all(
                later - earlier <= MAX_GAP for earlier, later in itertools.pairwise(captured)
            )
            assert NOW - captured[-1] <= MAX_GAP

        # The one fault: the market's wet section camera, through TANAW's own alert rules.
        (alert,) = list(
            await db.scalars(
                select(OperationalAlert).where(OperationalAlert.enterprise_profile_id.in_(accounts))
            )
        )
        assert marker.fault is not None
        assert alert.status == "Active" and alert.alert_type == "Camera Not Counting"
        assert alert.source_id == f"camera:{marker.fault['accountId']}:2"
        assert alert.camera == "Wet Section Entrance"
        assert re.fullmatch(r"ALT-\d{6}", alert.alert_code)
        assert alert.active_at is not None and alert.active_at <= NOW
        camera_log = await db.scalar(select(ActivityLog).where(ActivityLog.source_id == alert.id))
        assert camera_log is not None and camera_log.action == "Camera Stopped Counting"
        assert camera_log.timestamp == alert.active_at

        assert await load_marker_row(db) is not None
        pending_events = await db.scalar(
            select(func.count(RealtimeOutbox.sequence)).where(
                RealtimeOutbox.published_at.is_(None),
                RealtimeOutbox.scope["enterprise_account_id"].as_string().in_(accounts),
            )
        )
        assert pending_events == 0
        texts = await _seeded_text(db, accounts)
        assert not [text for text in texts if FORBIDDEN.search(text)]

    bundle = json.loads(bundle_path.read_text())
    assert bundle["enterpriseId"] == summary["desktopSignIn"]["enterpriseId"]
    async with sessions() as db:
        desktop_codes = set(
            await db.scalars(
                select(EnterpriseReportSubmission.report_id).where(
                    EnterpriseReportSubmission.enterprise_profile_id == desktop_account
                )
            )
        )
    assert {item["reportId"] for item in bundle["submissions"]} == desktop_codes
    assert not [text for text in _strings(bundle) if FORBIDDEN.search(text)]

    # The feeder keeps every place checking in (closed ones too, with their desktop left on),
    # and leaves the desktop place to its own app.
    state = FeedState(dataset_id=marker.dataset_id)
    tick_at = NOW + timedelta(seconds=30)
    tick = await feed_once(sessions, state, tick_at)
    places = len(marker.enterprise_keys)
    assert (tick.sent, tick.failed, tick.stop) == (places, 0, None)
    async with sessions() as db:
        desktop = await db.get(Account, desktop_account)
        assert desktop is not None
        other_device = check_in(
            ENTERPRISES_BY_KEY[DESKTOP_KEY], tick_at, device="a-real-desktop-install"
        )
        await record_desktop_check_in(db, desktop, other_device, now=tick_at)
        await db.commit()
        statuses_now = list(
            await db.scalars(
                select(OperationalAlert.status).where(
                    OperationalAlert.enterprise_profile_id.in_(accounts)
                )
            )
        )
        assert statuses_now == ["Active"]
    later = await feed_once(sessions, state, tick_at + timedelta(seconds=30))
    assert later.handed_over == 1 and later.sent == places - 1

    # Turning it on again replaces the dataset; turning it off removes everything.
    again = await turn_on(sessions, now=NOW, password=PASSWORD, bundle=bundle_path)
    assert again["replaced"]["datasetId"] == marker.dataset_id
    assert again["datasetId"] != marker.dataset_id
    stopped = await feed_once(sessions, state, tick_at + timedelta(minutes=1))
    assert stopped.stop is not None

    removed = await turn_off(sessions)
    assert removed["status"] == "removed"
    assert removed["removed"]["enterpriseAccounts"] == 11
    assert removed["removed"]["lguAccounts"] == 7
    assert removed["removed"]["requests"] == summary["counts"]["requests"]
    assert removed["removed"]["intakeReports"] == 8 * 34 + 31
    assert await dataset_status(sessions) == {"status": "absent"}
    assert await turn_off(sessions) == {"status": "absent"}
    async with sessions() as db:
        emails = [spec.email for spec in ENTERPRISES_BY_KEY.values()]
        assert await db.scalar(select(func.count(Account.id)).where(Account.email.in_(emails))) == 0
        assert await load_marker(db) is None
        assert await db.scalar(select(func.count(Request.id))) == 0
        assert await db.scalar(select(func.count(EmailOutbox.id))) == 0
        lgu = Account.email.like(f"%@{LGU_DOMAIN}")
        assert await db.scalar(select(func.count(Account.id)).where(lgu)) == 0
