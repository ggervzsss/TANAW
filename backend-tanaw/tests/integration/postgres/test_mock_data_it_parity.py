"""The generated IT records say exactly what TANAW's own endpoints write.

One request goes through the real endpoints (send, start, replies, an Admin note, resolve,
reopen, move), plus a sign-in help request and a contact number change approved by IT. The
same story goes through the dataset's ``ItRecorder``. Activity, notifications, timeline and
emails must match, apart from ids, times and request numbers.
"""

import json
import re
from collections.abc import AsyncIterator
from datetime import UTC, datetime, timedelta
from typing import Any
from uuid import uuid4

import pytest
import pytest_asyncio
from sqlalchemy import delete, select

from app.features.accounts.models import Account, AccountRole, AccountStatus, EnterpriseProfile
from app.features.accounts.schemas import ContactNumberChangeRequest
from app.features.activity_logs.models import ActivityLog
from app.features.auth.profile_router import request_contact_number_change
from app.features.auth.schemas import SupportRequest
from app.features.auth.support_router import create_support_request
from app.features.mail.models import EmailOutbox
from app.features.mock_data.it_records import ItRecorder
from app.features.notifications.models import UserNotification
from app.features.requests.models import Request, RequestMessage
from app.features.requests.router import (
    add_note_for_it,
    change_request_status,
    move_request,
    reopen,
    reply_to_request,
    send_request,
    start_on_request,
)
from app.features.requests.schemas import (
    RequestCreate,
    RequestGroupUpdate,
    RequestMessageCreate,
    RequestStatusUpdate,
)
from tests.support.postgres import PostgresRuntime, open_postgres_runtime

PREFIX = "tanaw-parity-"
CODE = re.compile(r"REQ-\d{6}")
OLD_PHONE = "+639171119901"
NEW_PHONE = "+639171119902"


@pytest_asyncio.fixture
async def postgres_runtime() -> AsyncIterator[PostgresRuntime]:
    async with open_postgres_runtime(_clean) as runtime:
        yield runtime


async def _clean(runtime: PostgresRuntime) -> None:
    async with runtime.sessions() as db:
        ids = list(await db.scalars(select(Account.id).where(Account.email.like(f"{PREFIX}%"))))
        await db.execute(delete(Request).where(Request.requester_email.like(f"{PREFIX}%")))
        if ids:
            requests = list(
                await db.scalars(select(Request.id).where(Request.enterprise_profile_id.in_(ids)))
            )
            await db.execute(delete(RequestMessage).where(RequestMessage.request_id.in_(requests)))
            await db.execute(delete(Request).where(Request.id.in_(requests)))
            await db.execute(
                delete(ActivityLog).where(ActivityLog.source_id.in_([*ids, *requests]))
            )
            await db.execute(
                delete(UserNotification).where(UserNotification.recipient_account_id.in_(ids))
            )
            await db.execute(delete(Account).where(Account.id.in_(ids)))
        await db.execute(delete(ActivityLog).where(ActivityLog.target.like("REQ-%")))
        await db.commit()


def _account(role: AccountRole, name: str) -> Account:
    created = datetime(2024, 1, 2, tzinfo=UTC)
    account = Account(
        id=str(uuid4()),
        email=f"{PREFIX}{uuid4().hex[:8]}@example.com",
        phone=OLD_PHONE if role == AccountRole.ENTERPRISE else None,
        password_hash="unused",
        role=role,
        display_name=name,
        title={"enterprise": "Enterprise Account", "it": "IT Personnel", "admin": "Admin"}[
            role.value
        ],
        status=AccountStatus.ACTIVE,
        activated_at=created,
        created_at=created,
    )
    if role == AccountRole.ENTERPRISE:
        account.enterprise_profile = EnterpriseProfile(
            enterprise_id=f"parity_{uuid4().hex[:6]}@tanaw.sanpedro",
            enterprise_name=name,
            attraction_code="901",
            attraction_description="Heritage well",
            manager_name="Ana Cruz",
            barangay="Landayan",
            address="Barangay Landayan, San Pedro, Laguna 4023",
            latitude=14.352361,
            longitude=121.067985,
            building_capacity=100,
        )
    return account


def _norm(value: Any) -> Any:
    if isinstance(value, str):
        return CODE.sub("REQ-X", value)
    if isinstance(value, dict):
        return {key: _norm(item) for key, item in value.items()}
    return value


def _log_view(row: ActivityLog) -> tuple[Any, ...]:
    metadata = json.loads(row.metadata_json) if row.metadata_json else None
    return (
        row.activity_group,
        row.severity,
        row.actor,
        row.actor_role,
        row.action,
        _norm(row.target),
        _norm(row.summary),
        _norm(row.it_detail),
        _norm(metadata),
    )


def _notice_view(row: UserNotification) -> tuple[Any, ...]:
    return (
        row.recipient_account_id,
        row.notification_type,
        row.severity,
        _norm(row.title),
        _norm(row.message),
        row.source_type,
        row.created_by_name,
    )


@pytest.mark.asyncio
async def test_generated_records_match_the_real_endpoints(
    postgres_runtime: PostgresRuntime,
) -> None:
    sessions = postgres_runtime.sessions
    place = _account(AccountRole.ENTERPRISE, "Balon Parity Garden")
    it = _account(AccountRole.IT, "Jose Dela Paz")
    admin = _account(AccountRole.ADMIN, "Liza Manalo")
    async with sessions() as db:
        db.add_all([place, it, admin])
        await db.commit()
    ids = [place.id, it.id, admin.id]
    asker = f"{PREFIX}visitor@example.com"

    async def as_(account_id: str, db: Any) -> Account:
        account: Account | None = await db.scalar(select(Account).where(Account.id == account_id))
        assert account is not None
        return account

    # The real endpoints, one transaction per call as in the app.
    async def call(action: Any) -> Any:
        async with sessions() as db:
            result = await action(db)
            await db.commit()
            return result

    sent = await call(lambda db: _send(db, as_, place.id))
    request_id = sent.id
    steps = [
        ("it", "start", None),
        ("it", "reply", "Check the cable"),
        ("place", "reply", "The cable is fine."),
        ("admin", "note", "Check remotely first"),
        ("it", "status", "Resolved"),
        ("place", "reopen", None),
        ("it", "move", "Other"),
    ]
    for who, action, text in steps:
        await call(
            lambda db, who=who, action=action, text=text: _real(
                db, as_, ids, request_id, who, action, text
            )
        )
    async with sessions() as db:
        await create_support_request(
            SupportRequest(
                name="Rowena Pascual", email=asker, message="How do we register our resort?"
            ),
            db,
        )
        await db.commit()
    async with sessions() as db:
        await request_contact_number_change(
            ContactNumberChangeRequest(phone=NEW_PHONE), await as_(place.id, db), db
        )
        await db.commit()
    async with sessions() as db:
        change = await db.scalar(
            select(Request).where(
                Request.enterprise_profile_id == place.id, Request.change_field == "contactNumber"
            )
        )
        assert change is not None
        await change_request_status(
            change.id, RequestStatusUpdate(status="Approved"), await as_(it.id, db), db
        )
        await db.commit()

    async with sessions() as db:
        real_requests = list(
            await db.scalars(
                select(Request)
                .where(
                    (Request.enterprise_profile_id == place.id) | (Request.requester_email == asker)
                )
                .order_by(Request.created_at)
            )
        )
        real_ids = [request.id for request in real_requests]
        real_logs = [
            _log_view(row)
            for row in await db.scalars(
                select(ActivityLog)
                .where(ActivityLog.source_id.in_([*real_ids, *ids]))
                .order_by(ActivityLog.timestamp, ActivityLog.id)
            )
        ]
        real_notices = sorted(
            _notice_view(row)
            for row in await db.scalars(
                select(UserNotification).where(UserNotification.recipient_account_id.in_(ids))
            )
        )
        real_messages = [
            (row.kind, row.message, row.author_role)
            for row in await db.scalars(
                select(RequestMessage)
                .where(RequestMessage.request_id.in_(real_ids))
                .order_by(RequestMessage.created_at)
            )
        ]
        real_emails = [
            (row.template_name, row.purpose, row.recipient, row.idempotency_key.split("-")[1])
            for row in await db.scalars(
                select(EmailOutbox).where(EmailOutbox.account_id == place.id)
            )
        ]
        real_main = next(request for request in real_requests if request.id == request_id)
        fields = ("request_group", "status", "title", "description", "affected_area", "camera")
        real_fields = [getattr(real_main, name) for name in fields] + [real_main.handled_by_name]

        # The same story through the dataset's recorder.
        place_row, it_row, admin_row = [await as_(key, db) for key in ids]
        place_row.phone = OLD_PHONE
        recorder = ItRecorder(
            db,
            now=datetime.now(UTC),
            log_cutoff=datetime.now(UTC) - timedelta(days=1),
            it_recipients=[it_row],
            app_versions={},
        )
        by_id = {account.id: account for account in (place_row, it_row, admin_row)}
        at = datetime.now(UTC) - timedelta(hours=5)

        def tick() -> datetime:
            nonlocal at
            at = at + timedelta(minutes=3)
            return at

        request = await recorder.send(
            place_row,
            tick(),
            group="Desktop app or camera problem",
            title="Gate camera is not counting",
            description="Gate camera stopped counting visitors. The dashboard shows it as not counting.",
            area="Gate",
            camera="Gate",
        )
        recorder.start(request, it_row, tick())
        recorder.reply(request, it_row, "Check the cable", tick(), by_id)
        recorder.reply(request, place_row, "The cable is fine.", tick(), by_id)
        recorder.note(request, admin_row, "Check remotely first", tick())
        recorder.resolve(request, it_row, tick(), by_id)
        recorder.reopen(request, place_row, tick())
        recorder.move(request, it_row, "Other", tick())
        await recorder.sign_in_help(
            tick(),
            name="Rowena Pascual",
            email=asker,
            message="How do we register our resort?",
            matched=None,
        )
        change_request = await recorder.ask_account_change(
            place_row, tick(), field_name="contactNumber", value=NEW_PHONE
        )
        recorder.decide_account_change(
            change_request, place_row, it_row, tick(), approve=True, previous_value=OLD_PHONE
        )
        written = recorder.written
        made_logs = [_log_view(row) for row in written.logs if row.action != "Login"]
        made_notices = sorted(_notice_view(row) for row in written.notifications)
        made_messages = [(row.kind, row.message, row.author_role) for row in written.messages]
        made_emails = [
            (row.template_name, row.purpose, row.recipient, row.idempotency_key.split("-")[1])
            for row in written.outbox
        ]
        made_fields = [getattr(request, name) for name in fields] + [request.handled_by_name]
        await db.rollback()

    assert made_logs == real_logs
    assert made_notices == real_notices
    assert made_messages == real_messages
    assert made_emails == real_emails
    assert made_fields == real_fields


async def _send(db: Any, as_: Any, place_id: str) -> Any:
    return await send_request(
        RequestCreate(
            group="Desktop app or camera problem",
            title="Gate camera is not counting",
            description="Gate camera stopped counting visitors. The dashboard shows it as not counting.",
            affectedArea="Gate",
            camera="Gate",
        ),
        await as_(place_id, db),
        db,
    )


async def _real(
    db: Any, as_: Any, ids: list[str], request_id: str, who: str, action: str, text: str | None
) -> None:
    place_id, it_id, admin_id = ids
    actor = await as_({"place": place_id, "it": it_id, "admin": admin_id}[who], db)
    if action == "start":
        await start_on_request(request_id, actor, db)
    elif action == "reply":
        await reply_to_request(request_id, RequestMessageCreate(message=text or ""), actor, db)
    elif action == "note":
        await add_note_for_it(request_id, RequestMessageCreate(message=text or ""), actor, db)
    elif action == "status":
        await change_request_status(request_id, RequestStatusUpdate(status=text), actor, db)  # type: ignore[arg-type]
    elif action == "reopen":
        await reopen(request_id, actor, db)
    elif action == "move":
        await move_request(request_id, RequestGroupUpdate(group=text), actor, db)  # type: ignore[arg-type]
