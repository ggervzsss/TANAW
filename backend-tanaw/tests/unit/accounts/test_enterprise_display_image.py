import asyncio
import base64
import json
from datetime import UTC, datetime
from unittest.mock import AsyncMock, MagicMock

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient

from app.db.session import get_db
from app.features.accounts import enterprise_router
from app.features.accounts import service as account_service
from app.features.accounts.dependencies import get_current_account
from app.features.accounts.models import Account, AccountRole, AccountStatus, EnterpriseProfile
from app.features.accounts.service import (
    auth_user,
    get_account_preferences,
    get_display_image,
    set_display_image_data_url,
    to_account_summary,
    to_auth_user,
)

NOW = datetime(2026, 11, 20, 4, 0, tzinfo=UTC)
LOGO = b"\x89PNG\r\n\x1a\nlaguna-heritage-park-logo"
LOGO_DATA_URL = f"data:image/png;base64,{base64.b64encode(LOGO).decode()}"
OTHER_LOGO = b"\xff\xd8\xffnew-jpeg-logo"
OTHER_LOGO_DATA_URL = f"data:image/jpg;base64,{base64.b64encode(OTHER_LOGO).decode()}"


def _account(
    account_id: str,
    *,
    role: AccountRole = AccountRole.ENTERPRISE,
    preferences: dict[str, object] | None = None,
    logo: str | None = None,
) -> Account:
    account = Account(
        id=account_id,
        email=f"{account_id}@example.com",
        password_hash="hash",
        role=role,
        display_name=f"Name {account_id}",
        title="Title",
        status=AccountStatus.ACTIVE,
        is_protected_system_account=False,
        activated_at=NOW,
        created_at=NOW,
        last_login_at=None,
        preferences_json=json.dumps(preferences) if preferences else None,
    )
    # Without a logo the deferred image column stays unloaded, as on an account read for a list.
    if logo is not None:
        set_display_image_data_url(account, logo)
    if role == AccountRole.ENTERPRISE:
        account.enterprise_profile = EnterpriseProfile(
            account_id=account_id,
            enterprise_id=f"{account_id}_001@tanaw.sanpedro",
            enterprise_name="Laguna Heritage Park",
            attraction_code="411",
            manager_name="Ana Cruz",
            barangay="Poblacion",
            building_capacity=100,
        )
    return account


def test_summary_says_there_is_no_logo_without_carrying_image_data() -> None:
    summary = to_account_summary(_account("enterprise-1"))

    assert summary.hasDisplayImage is False
    assert summary.displayImageVersion is None
    assert "data:image" not in summary.model_dump_json()


def test_summary_names_the_logo_version_and_never_carries_the_image() -> None:
    account = _account("enterprise-1", logo=LOGO_DATA_URL)

    summary = to_account_summary(account)

    assert summary.hasDisplayImage is True
    assert summary.displayImageVersion is not None
    assert len(summary.displayImageVersion) == 16
    assert int(summary.displayImageVersion, 16) >= 0
    assert "data:image" not in summary.model_dump_json()


def test_logo_version_changes_only_when_a_different_logo_is_uploaded() -> None:
    account = _account("enterprise-1", logo=LOGO_DATA_URL)
    first = to_account_summary(account).displayImageVersion

    set_display_image_data_url(account, LOGO_DATA_URL)
    same = to_account_summary(account).displayImageVersion
    set_display_image_data_url(account, OTHER_LOGO_DATA_URL)
    changed = to_account_summary(account).displayImageVersion

    assert same == first
    assert changed is not None and changed != first


@pytest.mark.parametrize(
    "stored",
    ["", "not a data url", "data:image/gif;base64,R0lGODlh", "data:text/html;base64,PGI+"],
)
def test_summary_ignores_a_stored_value_that_is_not_an_accepted_logo(stored: str) -> None:
    account = _account("enterprise-1", logo=stored)

    summary = to_account_summary(account)

    assert summary.hasDisplayImage is False
    assert summary.displayImageVersion is None


def test_setting_and_removing_the_logo_keeps_other_preferences() -> None:
    pending = {"phone": "09171234567", "requestedAt": "2026-11-20T04:00:00+00:00"}
    preferences: dict[str, object] = {"theme": "dark", "pendingContactNumberChange": pending}
    account = _account("enterprise-1", preferences=preferences)

    set_display_image_data_url(account, LOGO_DATA_URL)

    assert get_account_preferences(account) == preferences
    assert to_account_summary(account).hasDisplayImage is True

    set_display_image_data_url(account, None)

    assert get_account_preferences(account) == preferences
    assert account.display_image_data_url is None
    assert to_account_summary(account).hasDisplayImage is False


def test_lists_name_the_logo_without_loading_the_image() -> None:
    stored = _account("enterprise-1", logo=LOGO_DATA_URL)
    version = stored.display_image_version
    listed = _account("enterprise-1")
    listed.display_image_version = version

    summary = to_account_summary(listed)

    assert summary.hasDisplayImage is True
    assert summary.displayImageVersion == version
    assert get_display_image(listed) is None


def test_auth_user_loads_the_deferred_image_of_a_stored_account(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    account = _account("enterprise-1")
    state = MagicMock(persistent=True, unloaded={"display_image_data_url"})
    monkeypatch.setattr(account_service, "sa_inspect", lambda _target: state)
    db = MagicMock()

    async def refresh(target: Account, attribute_names: list[str]) -> None:
        assert attribute_names == ["display_image_data_url"]
        target.display_image_data_url = LOGO_DATA_URL
        state.unloaded = set()

    db.refresh = AsyncMock(side_effect=refresh)

    user = asyncio.run(auth_user(db, account))

    db.refresh.assert_awaited_once()
    assert user.displayImageDataUrl == LOGO_DATA_URL


def test_auth_user_does_not_query_for_an_account_that_was_never_stored() -> None:
    account = _account("enterprise-1")
    db = MagicMock()
    db.refresh = AsyncMock()

    user = asyncio.run(auth_user(db, account))

    db.refresh.assert_not_awaited()
    assert user.displayImageDataUrl is None
    assert user.model_dump() == to_auth_user(account).model_dump()


def test_decoding_maps_the_jpg_subtype_to_the_jpeg_media_type() -> None:
    account = _account("enterprise-1", logo=OTHER_LOGO_DATA_URL)

    image = get_display_image(account)

    assert image is not None
    assert image.media_type == "image/jpeg"
    assert image.content == OTHER_LOGO
    assert image.version == to_account_summary(account).displayImageVersion


def _client(actor: Account, target: Account | None) -> TestClient:
    application = FastAPI()
    application.include_router(enterprise_router.router)
    db = MagicMock()
    db.scalar = AsyncMock(return_value=target)
    db.refresh = AsyncMock()
    application.dependency_overrides[get_current_account] = lambda: actor
    application.dependency_overrides[get_db] = lambda: db
    return TestClient(application)


@pytest.mark.parametrize("role", [AccountRole.IT, AccountRole.ADMIN])
def test_it_and_admin_receive_the_logo_bytes_with_safe_cache_headers(role: AccountRole) -> None:
    target = _account("enterprise-1", logo=LOGO_DATA_URL)
    version = to_account_summary(target).displayImageVersion
    client = _client(_account("reader-1", role=role), target)

    response = client.get("/accounts/enterprises/enterprise-1/display-image", params={"v": version})

    assert response.status_code == 200
    assert response.content == LOGO
    assert response.headers["content-type"] == "image/png"
    assert response.headers["x-content-type-options"] == "nosniff"
    assert response.headers["etag"] == f'"{version}"'
    assert response.headers["cache-control"] == "private, max-age=31536000, immutable"


def test_an_address_without_the_current_version_is_not_cached_for_good() -> None:
    target = _account("enterprise-1", logo=LOGO_DATA_URL)
    client = _client(_account("it-1", role=AccountRole.IT), target)

    unversioned = client.get("/accounts/enterprises/enterprise-1/display-image")
    outdated = client.get(
        "/accounts/enterprises/enterprise-1/display-image", params={"v": "0123456789abcdef"}
    )

    for response in (unversioned, outdated):
        assert response.status_code == 200
        assert response.content == LOGO
        assert response.headers["cache-control"] == "private, no-cache"


@pytest.mark.parametrize("role", [AccountRole.STAFF, AccountRole.ENTERPRISE])
def test_other_roles_cannot_read_an_enterprise_logo(role: AccountRole) -> None:
    target = _account("enterprise-1", logo=LOGO_DATA_URL)
    client = _client(_account("reader-1", role=role), target)

    response = client.get("/accounts/enterprises/enterprise-1/display-image")

    assert response.status_code == 403


@pytest.mark.parametrize(
    "logo",
    [
        None,
        # Accepted characters, but not valid base64 padding.
        "data:image/png;base64,abc",
        "data:image/svg+xml;base64,PHN2Zz4=",
    ],
)
def test_an_enterprise_without_a_usable_logo_is_not_found(logo: str | None) -> None:
    target = _account("enterprise-1", preferences={"theme": "dark"}, logo=logo)
    client = _client(_account("it-1", role=AccountRole.IT), target)

    response = client.get("/accounts/enterprises/enterprise-1/display-image")

    assert response.status_code == 404
    assert response.json() == {"detail": "This enterprise has no logo."}


def test_an_unknown_enterprise_is_not_found() -> None:
    client = _client(_account("admin-1", role=AccountRole.ADMIN), None)

    response = client.get("/accounts/enterprises/missing_001@tanaw.sanpedro/display-image")

    assert response.status_code == 404
    assert response.json() == {"detail": "Enterprise account not found."}
