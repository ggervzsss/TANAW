"""The month filter on GET /operational/reports/intake and the months that have reports."""

from collections.abc import AsyncIterator
from datetime import UTC, datetime
from unittest.mock import AsyncMock, MagicMock

import pytest
from fastapi import FastAPI
from httpx import ASGITransport, AsyncClient, Response

from app.db.session import get_db
from app.features.accounts.dependencies import get_current_account
from app.features.accounts.models import Account, AccountRole, AccountStatus
from app.features.reporting import router as reporting_router
from app.features.reporting.intake import PERIOD_REPORT_LIMIT, list_intake_report_months


def account(role: AccountRole) -> Account:
    return Account(
        id=f"{role.value}-account",
        email=f"{role.value}@example.com",
        password_hash="hash",
        role=role,
        display_name="Reports Tester",
        title=role.value.title(),
        status=AccountStatus.ACTIVE,
        activated_at=datetime.now(UTC),
    )


async def _get(path: str, role: AccountRole = AccountRole.STAFF) -> Response:
    application = FastAPI()
    application.include_router(reporting_router.router)

    async def current_account() -> Account:
        return account(role)

    async def test_db() -> AsyncIterator[MagicMock]:
        yield MagicMock()

    application.dependency_overrides[get_current_account] = current_account
    application.dependency_overrides[get_db] = test_db
    async with AsyncClient(
        transport=ASGITransport(app=application), base_url="http://testserver"
    ) as client:
        return await client.get(path)


@pytest.mark.asyncio
async def test_a_month_filter_returns_every_report_of_that_month(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    listed = AsyncMock(return_value=[])
    monkeypatch.setattr(reporting_router, "list_intake_reports", listed)

    response = await _get("/operational/reports/intake?period=October%202026")

    assert response.status_code == 200
    args, kwargs = listed.await_args  # type: ignore[misc]
    assert args[2] == PERIOD_REPORT_LIMIT
    assert kwargs == {"period": "October 2026"}


@pytest.mark.asyncio
async def test_without_a_month_the_list_keeps_its_default(monkeypatch: pytest.MonkeyPatch) -> None:
    listed = AsyncMock(return_value=[])
    monkeypatch.setattr(reporting_router, "list_intake_reports", listed)

    await _get("/operational/reports/intake")

    args, kwargs = listed.await_args  # type: ignore[misc]
    assert len(args) == 2
    assert kwargs == {}


@pytest.mark.asyncio
@pytest.mark.parametrize("period", ["2026-10", "Octob 2026", "October%2026", "october 2026"])
async def test_a_month_must_be_written_as_reports_name_it(period: str) -> None:
    response = await _get(f"/operational/reports/intake?period={period}")
    assert response.status_code == 422


@pytest.mark.asyncio
async def test_months_with_reports_are_newest_first_and_skip_unreadable_periods() -> None:
    result = MagicMock()
    result.tuples.return_value = [
        ("September 2026", 4),
        ("October 2026", 7),
        ("Q3", 1),
        ("December 2025", 2),
    ]
    db = MagicMock()
    db.execute = AsyncMock(return_value=result)

    months = await list_intake_report_months(db, account(AccountRole.STAFF))

    assert [(month.period, month.month, month.reportCount) for month in months] == [
        ("October 2026", "2026-10", 7),
        ("September 2026", "2026-09", 4),
        ("December 2025", "2025-12", 2),
    ]


@pytest.mark.asyncio
async def test_months_route_answers_for_every_reader(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(reporting_router, "list_intake_report_months", AsyncMock(return_value=[]))
    for role in (AccountRole.STAFF, AccountRole.ADMIN, AccountRole.ENTERPRISE):
        assert (await _get("/operational/reports/intake/months", role)).status_code == 200
