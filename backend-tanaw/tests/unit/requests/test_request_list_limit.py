"""The request list takes an optional limit, so short lists (the Admin Dashboard) stay small."""

from collections.abc import AsyncIterator
from datetime import UTC, datetime
from unittest.mock import AsyncMock, MagicMock

import httpx
import pytest
from fastapi import FastAPI
from httpx import ASGITransport, AsyncClient

from app.db.session import get_db
from app.features.accounts.dependencies import get_current_account
from app.features.accounts.models import Account, AccountRole, AccountStatus
from app.features.requests import router as requests_router
from app.features.requests.service import list_requests


def admin() -> Account:
    return Account(
        id="admin-account",
        email="admin@example.com",
        password_hash="hash",
        role=AccountRole.ADMIN,
        display_name="Admin User",
        title="Admin",
        status=AccountStatus.ACTIVE,
        activated_at=datetime.now(UTC),
    )


async def get(path: str) -> httpx.Response:
    application = FastAPI()
    application.include_router(requests_router.router)

    async def current_account() -> Account:
        return admin()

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
    ("path", "expected", "enterprise_id"),
    [
        ("/operational/requests", 200, None),
        ("/operational/requests?limit=20", 20, None),
        ("/operational/requests?enterpriseId=ENT-001&limit=5", 5, "ENT-001"),
    ],
)
async def test_the_list_keeps_200_requests_unless_asked_for_fewer(
    path: str, expected: int, enterprise_id: str | None, monkeypatch: pytest.MonkeyPatch
) -> None:
    listing = AsyncMock(return_value=[])
    monkeypatch.setattr(requests_router, "list_requests", listing)

    response = await get(path)

    assert response.status_code == 200
    assert listing.await_args is not None
    assert listing.await_args.args[2] == expected
    assert listing.await_args.kwargs["enterprise_id"] == enterprise_id


@pytest.mark.asyncio
@pytest.mark.parametrize("limit", ["0", "201", "many"])
async def test_a_limit_outside_1_to_200_is_rejected(
    limit: str, monkeypatch: pytest.MonkeyPatch
) -> None:
    listing = AsyncMock(return_value=[])
    monkeypatch.setattr(requests_router, "list_requests", listing)

    response = await get(f"/operational/requests?limit={limit}")

    assert response.status_code == 422
    listing.assert_not_awaited()


@pytest.mark.asyncio
async def test_a_limited_list_is_still_the_newest_requests_first() -> None:
    db = MagicMock()
    result = MagicMock()
    result.unique.return_value.all.return_value = []
    db.scalars = AsyncMock(return_value=result)

    await list_requests(db, admin(), 20)

    sql = str(db.scalars.await_args.args[0].compile(compile_kwargs={"literal_binds": True}))
    assert "ORDER BY requests.created_at DESC, requests.id DESC" in sql
    assert sql.rstrip().endswith("LIMIT 20")
