"""The activity list takes an optional limit, so short lists (the Admin Dashboard) stay small."""

from collections.abc import AsyncIterator
from datetime import UTC, datetime
from typing import cast
from unittest.mock import AsyncMock, MagicMock

import httpx
import pytest
from fastapi import FastAPI
from httpx import ASGITransport, AsyncClient
from sqlalchemy.ext.asyncio import AsyncSession

from app.db.session import get_db
from app.features.accounts.dependencies import get_current_account
from app.features.accounts.models import Account, AccountRole, AccountStatus
from app.features.activity_logs import router as activity_router
from app.features.activity_logs.service import list_activity_logs_for_account


def account(role: AccountRole = AccountRole.ADMIN) -> Account:
    return Account(
        id=f"limit-{role.value}",
        email=f"limit-{role.value}@example.com",
        password_hash="unused-password-hash",
        role=role,
        display_name="Limit Tester",
        title=role.value,
        status=AccountStatus.ACTIVE,
        activated_at=datetime.now(UTC),
    )


async def get(path: str) -> httpx.Response:
    application = FastAPI()
    application.include_router(activity_router.router)

    async def current_account() -> Account:
        return account()

    async def test_db() -> AsyncIterator[MagicMock]:
        yield MagicMock()

    application.dependency_overrides[get_current_account] = current_account
    application.dependency_overrides[get_db] = test_db
    async with AsyncClient(
        transport=ASGITransport(app=application), base_url="http://testserver"
    ) as client:
        return await client.get(path)


@pytest.mark.asyncio
@pytest.mark.parametrize(
    ("path", "expected"), [("/activity-logs", 250), ("/activity-logs?limit=3", 3)]
)
async def test_the_list_keeps_250_records_unless_asked_for_fewer(
    path: str, expected: int, monkeypatch: pytest.MonkeyPatch
) -> None:
    listing = AsyncMock(return_value=[])
    monkeypatch.setattr(activity_router, "list_activity_logs_for_account", listing)

    response = await get(path)

    assert response.status_code == 200
    assert listing.await_args is not None
    assert listing.await_args.args[2] == expected


@pytest.mark.asyncio
@pytest.mark.parametrize("limit", ["0", "251", "many"])
async def test_a_limit_outside_1_to_250_is_rejected(
    limit: str, monkeypatch: pytest.MonkeyPatch
) -> None:
    listing = AsyncMock(return_value=[])
    monkeypatch.setattr(activity_router, "list_activity_logs_for_account", listing)

    response = await get(f"/activity-logs?limit={limit}")

    assert response.status_code == 422
    listing.assert_not_awaited()


@pytest.mark.asyncio
async def test_a_limited_list_is_still_the_newest_records_first() -> None:
    db = MagicMock()
    db.scalar = AsyncMock(return_value=None)
    db.scalars = AsyncMock(return_value=[])

    await list_activity_logs_for_account(cast(AsyncSession, db), account(), 3)

    statement = db.scalars.await_args.args[0]
    sql = str(statement.compile(compile_kwargs={"literal_binds": True}))
    assert "ORDER BY activity_logs.timestamp DESC, activity_logs.id DESC" in sql
    assert sql.rstrip().endswith("LIMIT 3")
