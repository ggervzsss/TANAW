"""Last-active writes on PostgreSQL: a page's parallel requests never queue on the session row."""

import asyncio
from collections.abc import AsyncIterator
from datetime import UTC, datetime, timedelta
from uuid import uuid4

import pytest
import pytest_asyncio
from sqlalchemy import delete, event, select, text

from app.core.security import hash_password
from app.features.accounts.dependencies import load_account_with_session
from app.features.accounts.models import Account, AccountRole, AccountStatus
from app.features.auth import device_sessions
from app.features.auth.device_sessions import record_session_activity
from app.features.auth.models import AuthSession
from tests.support.postgres import PostgresRuntime, open_postgres_runtime

TEST_EMAIL_PATTERN = "tanaw-session-activity-pg-%@example.com"


@pytest_asyncio.fixture
async def postgres_runtime() -> AsyncIterator[PostgresRuntime]:
    async with open_postgres_runtime(_clean_rows) as runtime:
        yield runtime


async def _clean_rows(runtime: PostgresRuntime) -> None:
    async with runtime.sessions() as db:
        account_ids = list(
            await db.scalars(select(Account.id).where(Account.email.like(TEST_EMAIL_PATTERN)))
        )
        if account_ids:
            await db.execute(delete(AuthSession).where(AuthSession.account_id.in_(account_ids)))
            await db.execute(delete(Account).where(Account.id.in_(account_ids)))
        await db.commit()


async def _signed_in_session(runtime: PostgresRuntime, last_active_at: datetime) -> AuthSession:
    suffix = uuid4().hex[:12]
    account = Account(
        id=f"session-activity-pg-{suffix}",
        email=f"tanaw-session-activity-pg-{suffix}@example.com",
        password_hash=hash_password("Session activity test password"),
        role=AccountRole.STAFF,
        display_name="Session Activity Test",
        title="LGU Staff",
        status=AccountStatus.ACTIVE,
        activated_at=last_active_at,
        password_changed_at=last_active_at,
    )
    session = AuthSession(
        id=str(uuid4()),
        account_id=account.id,
        remember=False,
        client_kind="browser",
        device_type="desktop",
        signed_in_at=last_active_at,
        token_issued_at=last_active_at,
        last_active_at=last_active_at,
        expires_at=last_active_at + timedelta(days=1),
    )
    async with runtime.sessions() as db:
        db.add(account)
        await db.flush()
        db.add(session)
        await db.commit()
    return session


@pytest.mark.asyncio
async def test_a_request_skips_the_write_while_another_holds_the_session_row(
    postgres_runtime: PostgresRuntime, monkeypatch: pytest.MonkeyPatch
) -> None:
    now = datetime.now(UTC)
    stale = await _signed_in_session(postgres_runtime, now - timedelta(hours=1))

    async with postgres_runtime.sessions() as first, postgres_runtime.sessions() as second:
        first_copy = await first.get(AuthSession, stale.id)
        second_copy = await second.get(AuthSession, stale.id)
        assert first_copy is not None and second_copy is not None
        assert await record_session_activity(first, first_copy, now)

        # As if a second API process served the other request: this process's claim is unknown.
        monkeypatch.setattr(device_sessions, "_recent_activity_writes", {})
        await second.execute(text("SET LOCAL lock_timeout = '2s'"))
        # Before, this request waited for the first to commit; now it moves straight on.
        await asyncio.wait_for(record_session_activity(second, second_copy, now), timeout=1)
        await second.commit()
        await first.commit()

    async with postgres_runtime.sessions() as db:
        saved = await db.get(AuthSession, stale.id)
        assert saved is not None
        assert saved.last_active_at == now


@pytest.mark.asyncio
async def test_a_token_loads_its_account_profile_and_session_in_one_query(
    postgres_runtime: PostgresRuntime,
) -> None:
    now = datetime.now(UTC)
    session = await _signed_in_session(postgres_runtime, now)
    statements: list[str] = []

    def count(*args: object, **_: object) -> None:
        statements.append(str(args[2]))

    sync_engine = postgres_runtime.engine.sync_engine
    event.listen(sync_engine, "before_cursor_execute", count)
    try:
        async with postgres_runtime.sessions() as db:
            account, loaded = await load_account_with_session(db, session.account_id, session.id)
            assert account is not None and account.enterprise_profile is None
            assert loaded is not None and loaded.id == session.id
            _, elsewhere = await load_account_with_session(db, session.account_id, str(uuid4()))
            assert elsewhere is None
    finally:
        event.remove(sync_engine, "before_cursor_execute", count)

    assert len(statements) == 2
