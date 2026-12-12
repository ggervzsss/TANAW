from collections.abc import AsyncIterator
from dataclasses import dataclass
from datetime import UTC, datetime, timedelta
from typing import Any
from unittest.mock import AsyncMock, MagicMock
from uuid import uuid4

import pytest
import pytest_asyncio
from fastapi import FastAPI
from httpx import ASGITransport, AsyncClient
from sqlalchemy import inspect
from sqlalchemy.dialects import postgresql

from app.core.security import create_access_token, decode_access_token, hash_password
from app.db.session import get_db
from app.features.accounts.models import Account, AccountRole, AccountStatus
from app.features.auth import devices_router, password_router, session_router
from app.features.auth.device_sessions import (
    LAST_ACTIVE_WRITE_INTERVAL,
    is_session_listed,
    record_session_activity,
    session_activity_due,
    session_rejection,
)
from app.features.auth.http_session import SESSION_ID_CLAIM, SIGNED_IN_AT_CLAIM
from app.features.auth.models import AuthSession
from app.features.auth.service import LoginLockoutPolicy
from app.features.auth.user_agent import (
    USER_AGENT_MAX_LENGTH,
    clean_user_agent,
    describe_user_agent,
    device_label,
)
from tests.support.auth_sessions import SessionStore, install_session_store

PASSWORD = "Correct horse device passphrase"

CHROME_WINDOWS = (
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) "
    "Chrome/131.0.0.0 Safari/537.36"
)
EDGE_WINDOWS = CHROME_WINDOWS + " Edg/131.0.2903.70"
OPERA_WINDOWS = CHROME_WINDOWS + " OPR/115.0.0.0"
FIREFOX_LINUX = "Mozilla/5.0 (X11; Linux x86_64; rv:133.0) Gecko/20100101 Firefox/133.0"
FIREFOX_WINDOWS = "Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:133.0) Gecko/20100101 Firefox/133.0"
SAFARI_MAC = (
    "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) "
    "Version/18.1 Safari/605.1.15"
)
SAFARI_IPHONE = (
    "Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 "
    "(KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1"
)
CHROME_IPAD = (
    "Mozilla/5.0 (iPad; CPU OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) "
    "CriOS/131.0.6778.73 Mobile/15E148 Safari/604.1"
)
CHROME_ANDROID_PHONE = (
    "Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) "
    "Chrome/131.0.6778.81 Mobile Safari/537.36"
)
SAMSUNG_ANDROID_TABLET = (
    "Mozilla/5.0 (Linux; Android 14; SM-X710) AppleWebKit/537.36 (KHTML, like Gecko) "
    "SamsungBrowser/26.0 Chrome/122.0.0.0 Safari/537.36"
)
TANAW_DESKTOP_WINDOWS = (
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) "
    "desktop-tanaw/1.0.0 Chrome/134.0.6998.205 Electron/35.7.5 Safari/537.36"
)


# ---------------------------------------------------------------- Reading the user agent


@pytest.mark.parametrize(
    ("user_agent", "client_kind", "device_type", "os_name", "browser_name", "label"),
    [
        (CHROME_WINDOWS, "browser", "desktop", "Windows", "Chrome", "Chrome on Windows"),
        (EDGE_WINDOWS, "browser", "desktop", "Windows", "Edge", "Edge on Windows"),
        (OPERA_WINDOWS, "browser", "desktop", "Windows", "Opera", "Opera on Windows"),
        (FIREFOX_LINUX, "browser", "desktop", "Linux", "Firefox", "Firefox on Linux"),
        (SAFARI_MAC, "browser", "desktop", "macOS", "Safari", "Safari on macOS"),
        (SAFARI_IPHONE, "browser", "mobile", "iOS", "Safari", "Safari on iPhone"),
        (CHROME_IPAD, "browser", "tablet", "iPadOS", "Chrome", "Chrome on iPad"),
        (CHROME_ANDROID_PHONE, "browser", "mobile", "Android", "Chrome", "Chrome on Android"),
        (
            SAMSUNG_ANDROID_TABLET,
            "browser",
            "tablet",
            "Android",
            "Samsung Internet",
            "Samsung Internet on Android",
        ),
        (
            TANAW_DESKTOP_WINDOWS,
            "desktop_app",
            "desktop",
            "Windows",
            None,
            "TANAW desktop app on Windows",
        ),
        ("", "unknown", "unknown", None, None, "Unknown device"),
        ("curl/8.9.1", "unknown", "unknown", None, None, "Unknown device"),
    ],
)
def test_user_agents_name_the_browser_system_and_kind_of_device(
    user_agent: str,
    client_kind: str,
    device_type: str,
    os_name: str | None,
    browser_name: str | None,
    label: str,
) -> None:
    device = describe_user_agent(user_agent)

    assert device.client_kind == client_kind
    assert device.device_type == device_type
    assert device.os_name == os_name
    assert device.browser_name == browser_name
    assert device_label(device.client_kind, device.os_name, device.browser_name) == label


def test_stored_user_agents_are_printable_and_capped() -> None:
    assert clean_user_agent(None) is None
    assert clean_user_agent("  \n ") is None
    assert clean_user_agent("Firefox\x00/1") == "Firefox/1"
    assert len(clean_user_agent("A" * 2_000) or "") == USER_AGENT_MAX_LENGTH


# ---------------------------------------------------------------- Session rules


def _account(account_id: str = "device-owner") -> Account:
    return Account(
        id=account_id,
        email=f"{account_id}@example.com",
        password_hash=hash_password(PASSWORD),
        role=AccountRole.STAFF,
        display_name="Device Owner",
        title="LGU Staff",
        status=AccountStatus.ACTIVE,
        activated_at=datetime.now(UTC) - timedelta(days=30),
        failed_login_attempts=0,
    )


def _session(account: Account, now: datetime, **values: Any) -> AuthSession:
    fields: dict[str, Any] = {
        "id": "session-1",
        "account_id": account.id,
        "remember": False,
        "client_kind": "browser",
        "device_type": "desktop",
        "signed_in_at": now - timedelta(hours=1),
        "token_issued_at": now - timedelta(hours=1),
        "last_active_at": now - timedelta(hours=1),
        "expires_at": now + timedelta(days=1),
    }
    fields.update(values)
    return AuthSession(**fields)


def test_a_session_grants_access_only_while_it_is_active_and_owned() -> None:
    account = _account()
    now = datetime.now(UTC)

    assert session_rejection(_session(account, now), account, now) is None
    missing = session_rejection(None, account, now)
    assert missing is not None and missing.code == "session_signed_out"
    elsewhere = session_rejection(_session(_account("someone-else"), now), account, now)
    assert elsewhere is not None and elsewhere.code == "session_signed_out"
    revoked = session_rejection(_session(account, now, revoked_at=now), account, now)
    assert revoked is not None and revoked.code == "session_signed_out"
    assert "another device" in revoked.message
    expired = session_rejection(_session(account, now, expires_at=now), account, now)
    assert expired is not None and expired.code == "session_expired"


def test_last_active_is_due_at_most_once_a_minute() -> None:
    account = _account()
    now = datetime.now(UTC)
    session = _session(account, now, last_active_at=now - timedelta(seconds=20))

    assert not session_activity_due(session, now)
    assert session_activity_due(session, now - timedelta(seconds=20) + LAST_ACTIVE_WRITE_INTERVAL)


@pytest.mark.asyncio
async def test_a_page_of_parallel_requests_sends_one_last_active_write() -> None:
    account = _account()
    now = datetime.now(UTC)
    session = _session(account, now, id=str(uuid4()))
    # Each request loads its own copy of the session row.
    other_copy = _session(account, now, id=session.id)
    db = MagicMock()
    db.execute = AsyncMock()

    assert await record_session_activity(db, session, now)
    assert not await record_session_activity(db, other_copy, now)

    db.execute.assert_awaited_once()
    assert session.last_active_at == now
    # The write is sent in SQL, so the loaded row is not flushed a second time.
    assert "last_active_at" not in inspect(session).committed_state
    sql = str(db.execute.await_args.args[0].compile(dialect=postgresql.dialect()))
    assert "FOR UPDATE SKIP LOCKED" in sql


@pytest.mark.asyncio
async def test_a_recently_active_session_sends_no_write() -> None:
    account = _account()
    now = datetime.now(UTC)
    session = _session(account, now, id=str(uuid4()), last_active_at=now - timedelta(seconds=5))
    db = MagicMock()
    db.execute = AsyncMock()

    assert not await record_session_activity(db, session, now)
    db.execute.assert_not_awaited()


def test_listed_sessions_exclude_revoked_expired_and_account_wide_sign_outs() -> None:
    account = _account()
    now = datetime.now(UTC)

    assert is_session_listed(_session(account, now), account, now)
    assert not is_session_listed(_session(account, now, revoked_at=now), account, now)
    assert not is_session_listed(_session(account, now, expires_at=now), account, now)
    # A password change elsewhere ends every token issued before it.
    account.token_invalid_before = now - timedelta(minutes=5)
    assert not is_session_listed(_session(account, now), account, now)
    assert is_session_listed(_session(account, now, token_issued_at=now), account, now)


# ---------------------------------------------------------------- HTTP flows


@dataclass
class DeviceHarness:
    client: AsyncClient
    account: Account
    sessions: SessionStore
    logs: list[dict[str, Any]]

    async def sign_in(self, user_agent: str, *, remember: bool = False) -> str:
        response = await self.client.post(
            "/auth/login",
            headers={"User-Agent": user_agent},
            json={
                "username": self.account.email,
                "password": PASSWORD,
                "loginScope": "web",
                "rememberMe": remember,
            },
        )
        assert response.status_code == 200
        return str(response.json()["token"])

    async def get(self, path: str, token: str) -> Any:
        return await self.client.get(path, headers=_bearer(token))

    def session_of(self, token: str) -> AuthSession:
        return self.sessions.sessions[decode_access_token(token)[SESSION_ID_CLAIM]]


def _bearer(token: str) -> dict[str, str]:
    return {"Authorization": f"Bearer {token}"}


@pytest_asyncio.fixture
async def devices(monkeypatch: pytest.MonkeyPatch) -> AsyncIterator[DeviceHarness]:
    account = _account()
    logs: list[dict[str, Any]] = []

    async def record_log(_db: object, **values: Any) -> None:
        logs.append(values)

    async def find_by_identifier(_db: object, identifier: str, **_: object) -> Account | None:
        return account if identifier.strip().lower() == account.email else None

    async def find_by_id(_db: object, account_id: str, **_: object) -> Account | None:
        return account if account_id == account.id else None

    async def lockout_policy(_db: object) -> LoginLockoutPolicy:
        return LoginLockoutPolicy()

    for module in (session_router, devices_router, password_router):
        monkeypatch.setattr(module, "record_auth_log", record_log)
    monkeypatch.setattr(session_router, "get_account_by_login_identifier", find_by_identifier)
    monkeypatch.setattr(session_router, "get_account_by_id", find_by_id)
    monkeypatch.setattr(session_router, "get_login_lockout_policy", lockout_policy)

    db = MagicMock()
    db.commit = AsyncMock()
    db.rollback = AsyncMock()
    sessions = install_session_store(monkeypatch, db, find_account=find_by_id)

    async def test_db() -> AsyncIterator[MagicMock]:
        yield db

    application = FastAPI()
    application.include_router(session_router.router)
    application.include_router(devices_router.router)
    application.include_router(password_router.router)
    application.dependency_overrides[get_db] = test_db
    async with AsyncClient(
        transport=ASGITransport(app=application), base_url="http://test"
    ) as client:
        yield DeviceHarness(client=client, account=account, sessions=sessions, logs=logs)


@pytest.mark.asyncio
async def test_every_sign_in_is_listed_with_its_device_and_this_device_first(
    devices: DeviceHarness,
) -> None:
    laptop = await devices.sign_in(CHROME_WINDOWS, remember=True)
    phone = await devices.sign_in(SAFARI_IPHONE)
    desktop_app = await devices.sign_in(TANAW_DESKTOP_WINDOWS)
    # The same browser signing in twice is two sessions.
    laptop_again = await devices.sign_in(CHROME_WINDOWS)

    response = await devices.get("/auth/sessions", phone)

    assert response.status_code == 200
    listed = response.json()["sessions"]
    assert len(listed) == 4
    assert listed[0]["id"] == devices.session_of(phone).id
    assert [row["current"] for row in listed] == [True, False, False, False]
    by_id = {row["id"]: row for row in listed}
    assert by_id[devices.session_of(phone).id] | {"signedInAt": None, "lastActiveAt": None} == {
        "id": devices.session_of(phone).id,
        "current": True,
        "clientKind": "browser",
        "deviceType": "mobile",
        "osName": "iOS",
        "browserName": "Safari",
        "signedInAt": None,
        "lastActiveAt": None,
    }
    app_row = by_id[devices.session_of(desktop_app).id]
    assert (app_row["clientKind"], app_row["osName"], app_row["browserName"]) == (
        "desktop_app",
        "Windows",
        None,
    )
    assert devices.session_of(laptop).id != devices.session_of(laptop_again).id
    # Session ids are opaque handles, not the tokens that grant access.
    serialized = response.text
    for token in (laptop, phone, desktop_app, laptop_again):
        assert token not in serialized
    assert "userAgent" not in serialized and "Mozilla" not in serialized


@pytest.mark.asyncio
async def test_signing_out_one_device_ends_it_on_its_next_request(
    devices: DeviceHarness,
) -> None:
    laptop = await devices.sign_in(CHROME_WINDOWS)
    phone = await devices.sign_in(SAFARI_IPHONE)
    tablet = await devices.sign_in(CHROME_IPAD)
    phone_id = devices.session_of(phone).id

    response = await devices.client.delete(f"/auth/sessions/{phone_id}", headers=_bearer(laptop))

    assert response.status_code == 200
    assert response.json() == {"signedOut": 1}
    rejected = await devices.get("/auth/me", phone)
    assert rejected.status_code == 401
    assert rejected.json()["detail"]["code"] == "session_signed_out"
    restore = await devices.client.post("/auth/session", headers=_bearer(phone))
    assert restore.status_code == 401
    assert (await devices.get("/auth/me", laptop)).status_code == 200
    assert (await devices.get("/auth/me", tablet)).status_code == 200
    listed = (await devices.get("/auth/sessions", laptop)).json()["sessions"]
    assert phone_id not in {row["id"] for row in listed}
    assert devices.logs[-1]["action"] == "Device Signed Out"
    assert "Safari on iPhone" in devices.logs[-1]["summary"]

    again = await devices.client.delete(f"/auth/sessions/{phone_id}", headers=_bearer(laptop))
    assert again.status_code == 404
    unknown = await devices.client.delete("/auth/sessions/not-a-session", headers=_bearer(laptop))
    assert unknown.status_code == 404
    this_one = devices.session_of(laptop).id
    current = await devices.client.delete(f"/auth/sessions/{this_one}", headers=_bearer(laptop))
    assert current.status_code == 409
    assert (await devices.get("/auth/me", laptop)).status_code == 200


@pytest.mark.asyncio
async def test_a_device_cannot_sign_out_another_accounts_session(
    devices: DeviceHarness,
) -> None:
    laptop = await devices.sign_in(CHROME_WINDOWS)
    stranger = _account("stranger")
    stranger_token = await devices.sessions.start(stranger)
    stranger_id = devices.session_of(stranger_token).id

    response = await devices.client.delete(f"/auth/sessions/{stranger_id}", headers=_bearer(laptop))

    assert response.status_code == 404
    assert devices.sessions.sessions[stranger_id].revoked_at is None


@pytest.mark.asyncio
async def test_signing_out_other_devices_keeps_only_this_one(devices: DeviceHarness) -> None:
    laptop = await devices.sign_in(CHROME_WINDOWS, remember=True)
    phone = await devices.sign_in(SAFARI_IPHONE)
    desktop_app = await devices.sign_in(TANAW_DESKTOP_WINDOWS)

    response = await devices.client.post("/auth/sessions/revoke-others", headers=_bearer(laptop))

    assert response.status_code == 200
    assert response.json() == {"signedOut": 2}
    # This device keeps its token: nothing to replace, no second tab signed out.
    assert (await devices.get("/auth/me", laptop)).status_code == 200
    for token in (phone, desktop_app):
        rejected = await devices.get("/auth/me", token)
        assert rejected.status_code == 401
        assert rejected.json()["detail"]["code"] == "session_signed_out"
    listed = (await devices.get("/auth/sessions", laptop)).json()["sessions"]
    assert [row["id"] for row in listed] == [devices.session_of(laptop).id]
    log = devices.logs[-1]
    assert log["action"] == "Other Devices Signed Out"
    assert log["metadata"] == {"signedOut": 2}
    assert "Safari on iPhone" in log["it_detail"]
    assert "TANAW desktop app on Windows" in log["it_detail"]


@pytest.mark.asyncio
async def test_sign_out_ends_only_this_device(devices: DeviceHarness) -> None:
    laptop = await devices.sign_in(CHROME_WINDOWS)
    phone = await devices.sign_in(SAFARI_IPHONE)

    response = await devices.client.post("/auth/logout", headers=_bearer(laptop))

    assert response.status_code == 200
    assert devices.session_of(laptop).revoked_reason == "signed_out"
    assert (await devices.get("/auth/me", laptop)).status_code == 401
    assert (await devices.get("/auth/me", phone)).status_code == 200


@pytest.mark.asyncio
async def test_expired_sessions_are_refused_and_not_listed(devices: DeviceHarness) -> None:
    laptop = await devices.sign_in(CHROME_WINDOWS)
    phone = await devices.sign_in(SAFARI_IPHONE)
    devices.session_of(phone).expires_at = datetime.now(UTC) - timedelta(seconds=1)

    rejected = await devices.get("/auth/me", phone)

    assert rejected.status_code == 401
    assert rejected.json()["detail"]["code"] == "session_expired"
    listed = (await devices.get("/auth/sessions", laptop)).json()["sessions"]
    assert [row["id"] for row in listed] == [devices.session_of(laptop).id]


@pytest.mark.asyncio
async def test_restoring_a_session_keeps_the_device_and_its_sign_in_time(
    devices: DeviceHarness,
) -> None:
    token = await devices.sign_in(CHROME_WINDOWS, remember=True)
    session = devices.session_of(token)
    signed_in_at = decode_access_token(token)[SIGNED_IN_AT_CLAIM]
    session.expires_at = datetime.now(UTC) + timedelta(hours=1)

    restored = await devices.client.post("/auth/session", headers=_bearer(token))

    assert restored.status_code == 200
    claims = decode_access_token(restored.json()["token"])
    assert claims[SESSION_ID_CLAIM] == session.id
    assert claims[SIGNED_IN_AT_CLAIM] == signed_in_at
    assert claims["remember"] is True
    # A fresh token extends the session to the fresh token's lifetime.
    assert session.expires_at > datetime.now(UTC) + timedelta(days=1)
    assert len(devices.sessions.sessions) == 1


@pytest.mark.asyncio
async def test_last_active_moves_with_requests_but_is_throttled(devices: DeviceHarness) -> None:
    token = await devices.sign_in(CHROME_WINDOWS)
    session = devices.session_of(token)
    an_hour_ago = datetime.now(UTC) - timedelta(hours=1)
    session.last_active_at = an_hour_ago

    assert (await devices.get("/auth/me", token)).status_code == 200
    touched = session.last_active_at
    assert touched > an_hour_ago
    assert (await devices.get("/auth/me", token)).status_code == 200
    assert session.last_active_at == touched


@pytest.mark.asyncio
async def test_a_password_change_keeps_this_device_and_ends_the_others(
    devices: DeviceHarness, monkeypatch: pytest.MonkeyPatch
) -> None:
    laptop = await devices.sign_in(CHROME_WINDOWS)
    phone = await devices.sign_in(SAFARI_IPHONE)

    async def change_password(_db: object, account: Account, *_: object) -> bool:
        account.token_invalid_before = datetime.now(UTC)
        return True

    monkeypatch.setattr(password_router, "change_account_password", change_password)
    changed = await devices.client.post(
        "/auth/change-password",
        headers=_bearer(laptop),
        json={"currentPassword": PASSWORD, "newPassword": "A brand new passphrase 42"},
    )

    assert changed.status_code == 200
    fresh = changed.json()["token"]
    assert decode_access_token(fresh)[SESSION_ID_CLAIM] == devices.session_of(laptop).id
    assert (await devices.get("/auth/me", fresh)).status_code == 200
    assert (await devices.get("/auth/me", phone)).status_code == 401
    listed = (await devices.get("/auth/sessions", fresh)).json()["sessions"]
    assert [row["id"] for row in listed] == [devices.session_of(laptop).id]


@pytest.mark.asyncio
async def test_tokens_without_a_session_are_refused(devices: DeviceHarness) -> None:
    bare = create_access_token(devices.account.id, {"role": "staff"})

    response = await devices.get("/auth/me", bare)

    assert response.status_code == 401
    assert response.json()["detail"]["code"] == "session_signed_out"
