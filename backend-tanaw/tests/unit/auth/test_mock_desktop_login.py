from datetime import UTC, datetime
from types import SimpleNamespace
from typing import Literal
from unittest.mock import AsyncMock, MagicMock

import pytest
from fastapi import HTTPException, Response

from app.core.security import hash_password
from app.features.accounts.models import Account, AccountRole, AccountStatus
from app.features.auth import session_router
from app.features.auth.schemas import LoginRequest, LoginResponse
from app.features.mock_data.catalog import DEFAULT_ACCOUNT_PASSWORD, DESKTOP_ENTERPRISE
from tests.support.auth_sessions import http_request, install_session_store


@pytest.mark.asyncio
@pytest.mark.parametrize(
    ("scope", "production", "dataset_key", "authorized"),
    [
        ("enterprise", False, "pilgrim", True),
        ("enterprise", False, None, False),
        ("enterprise", False, "market", False),
        ("enterprise", True, "pilgrim", False),
        ("web", False, "pilgrim", False),
    ],
)
async def test_desktop_alias_signs_in_only_to_the_local_dataset_account(
    monkeypatch: pytest.MonkeyPatch,
    scope: Literal["web", "enterprise"],
    production: bool,
    dataset_key: str | None,
    authorized: bool,
) -> None:
    account_id = "generated-enterprise"
    account = Account(
        id=account_id,
        email=DESKTOP_ENTERPRISE.email,
        password_hash=hash_password(DEFAULT_ACCOUNT_PASSWORD),
        role=AccountRole.ENTERPRISE,
        status=AccountStatus.ACTIVE,
        activated_at=datetime.now(UTC),
        display_name=DESKTOP_ENTERPRISE.name,
        title="Enterprise Account",
    )
    marker = (
        SimpleNamespace(
            desktop={"accountId": account_id}, enterprise_keys={account_id: dataset_key}
        )
        if dataset_key is not None
        else None
    )
    db = MagicMock()
    db.get = AsyncMock(return_value=account)
    db.scalar = AsyncMock(return_value=None)
    store = install_session_store(monkeypatch, db)
    monkeypatch.setattr(
        session_router, "get_account_by_login_identifier", AsyncMock(return_value=None)
    )
    monkeypatch.setattr(session_router, "load_marker", AsyncMock(return_value=marker))
    monkeypatch.setattr(
        session_router, "get_settings", lambda: SimpleNamespace(is_production=production)
    )
    monkeypatch.setattr(session_router, "record_auth_log", AsyncMock())
    payload = LoginRequest(
        username=" Desktop@Email.com ", password=DEFAULT_ACCOUNT_PASSWORD, loginScope=scope
    )

    if not authorized:
        with pytest.raises(HTTPException) as error:
            await session_router.login(payload, http_request(), Response(), db)
        assert error.value.status_code == 401
        db.get.assert_not_awaited()
        return

    result = await session_router.login(payload, http_request(), Response(), db)
    assert isinstance(result, LoginResponse)
    assert result.user.email == DESKTOP_ENTERPRISE.email
    assert result.user.role == AccountRole.ENTERPRISE
    db.get.assert_awaited_once_with(Account, account_id, with_for_update=True)
    assert [session.account_id for session in store.sessions.values()] == [account_id]
