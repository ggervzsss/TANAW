"""In-memory signed-in devices for unit tests that run the auth routers on a mocked database."""

import uuid
from collections.abc import Awaitable, Callable
from datetime import UTC, datetime, timedelta
from typing import Any
from unittest.mock import AsyncMock, MagicMock

import jwt
import pytest
from sqlalchemy.dialects.postgresql import insert as pg_insert
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker
from starlette.requests import Request

from app.core.security import create_access_token, decode_access_token
from app.features.accounts import dependencies as account_dependencies
from app.features.accounts.models import Account
from app.features.auth import (
    device_sessions,
    devices_router,
    password_router,
    session_router,
)
from app.features.auth.http_session import SESSION_ID_CLAIM, create_session_token
from app.features.auth.models import AuthSession

CHROME_ON_WINDOWS = (
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 "
    "(KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36"
)


class SessionStore:
    """Sessions the routers add to the mocked ``db``, found again by id."""

    def __init__(self) -> None:
        self.sessions: dict[str, AuthSession] = {}

    def add(self, value: object) -> None:
        if isinstance(value, AuthSession):
            self.sessions[value.id] = value

    async def load(self, _db: object, session_id: str) -> AuthSession | None:
        return self.sessions.get(session_id)

    async def list_for_account(self, _db: object, account_id: str) -> list[AuthSession]:
        return [
            session
            for session in self.sessions.values()
            if session.account_id == account_id and session.revoked_at is None
        ]

    async def start(self, account: Account, *, remember: bool = False, user_agent: str = "") -> str:
        """A signed-in device for ``account``; returns its session token."""
        session = await device_sessions.start_auth_session(
            _NullDb(self),  # type: ignore[arg-type]
            account,
            remember=remember,
            user_agent=user_agent or CHROME_ON_WINDOWS,
            now=datetime.now(UTC),
        )
        return create_session_token(account, session_id=session.id, remember=remember)


class _NullDb:
    def __init__(self, store: SessionStore) -> None:
        self._store = store

    def add(self, value: object) -> None:
        self._store.add(value)

    async def flush(self) -> None:
        return None

    async def execute(self, _statement: object) -> Any:
        return MagicMock(rowcount=0)


def install_session_store(
    monkeypatch: pytest.MonkeyPatch,
    db: MagicMock,
    *,
    find_account: Callable[..., Awaitable[Account | None]] | None = None,
) -> SessionStore:
    """Route every session read and write of the auth routers through one in-memory store.

    ``find_account`` stands in for the account lookup that authenticated requests make together
    with their session lookup."""
    store = SessionStore()
    if find_account is not None:

        async def load_account_with_session(
            db_: object, account_id: str, session_id: str | None
        ) -> tuple[Account | None, AuthSession | None]:
            account = await find_account(db_, account_id)
            session = await store.load(db_, session_id) if session_id else None
            return account, session

        monkeypatch.setattr(
            account_dependencies, "load_account_with_session", load_account_with_session
        )
    db.add = MagicMock(side_effect=store.add)
    db.flush = AsyncMock()
    db.execute = AsyncMock(return_value=MagicMock(rowcount=0))
    for module in (account_dependencies, session_router, password_router, devices_router):
        monkeypatch.setattr(module, "load_auth_session", store.load)
    monkeypatch.setattr(device_sessions, "list_account_sessions", store.list_for_account)
    return store


def http_request(user_agent: str = CHROME_ON_WINDOWS) -> Request:
    return Request(
        {
            "type": "http",
            "method": "POST",
            "path": "/auth/login",
            "headers": [(b"user-agent", user_agent.encode())],
        }
    )


# ---------------------------------------------------------------- PostgreSQL integration tests

_TEST_SESSION_NAMESPACE = uuid.UUID("6f1c2f43-4f0e-4a39-9b52-7f3f6c0e5a11")


def integration_session_id(account_id: str) -> str:
    """The one signed-in device integration tests use for ``account_id``."""
    return str(uuid.uuid5(_TEST_SESSION_NAMESPACE, account_id))


def bearer_headers(account_id: str) -> dict[str, str]:
    token = create_access_token(account_id, {SESSION_ID_CLAIM: integration_session_id(account_id)})
    return {"Authorization": f"Bearer {token}"}


async def ensure_bearer_session(
    sessions: async_sessionmaker[AsyncSession], request: Request
) -> None:
    """Record the test device a ``bearer_headers`` token names, before the request runs, so the
    request is authenticated exactly as a signed-in device would be."""
    header = request.headers.get("authorization", "")
    if not header.startswith("Bearer "):
        return
    try:
        payload = decode_access_token(header.removeprefix("Bearer "))
    except jwt.PyJWTError:
        return
    account_id = payload.get("sub")
    if not isinstance(account_id, str) or payload.get(SESSION_ID_CLAIM) != integration_session_id(
        account_id
    ):
        return
    now = datetime.now(UTC)
    async with sessions() as db:
        await db.execute(
            pg_insert(AuthSession)
            .values(
                id=integration_session_id(account_id),
                account_id=account_id,
                remember=False,
                client_kind="unknown",
                device_type="unknown",
                signed_in_at=now,
                token_issued_at=now,
                last_active_at=now,
                expires_at=now + timedelta(days=1),
            )
            .on_conflict_do_nothing(index_elements=["id"])
        )
        await db.commit()
