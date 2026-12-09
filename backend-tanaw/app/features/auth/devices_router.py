"""Signed-in devices in Password & Security: list them and sign them out."""

from dataclasses import dataclass
from datetime import UTC, datetime
from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, Path, status
from fastapi.security import HTTPAuthorizationCredentials
from sqlalchemy.ext.asyncio import AsyncSession

from app.db.session import get_db
from app.features.accounts.dependencies import bearer_scheme, get_current_account
from app.features.accounts.models import Account
from app.features.activity_logs.service import get_actor_role_label
from app.features.activity_logs.service import record_activity_log as record_auth_log
from app.features.auth.device_sessions import (
    is_session_listed,
    list_active_sessions,
    load_auth_session,
    revoke_other_sessions,
    revoke_session,
    session_device_label,
)
from app.features.auth.http_session import token_session_id
from app.features.auth.models import AuthSession
from app.features.auth.schemas import (
    ActiveSession,
    ActiveSessionsResponse,
    SessionsSignedOutResponse,
)

router = APIRouter(prefix="/auth/sessions", tags=["authentication"])


@dataclass(frozen=True)
class CurrentDevice:
    account: Account
    session_id: str


async def get_current_device(
    credentials: Annotated[HTTPAuthorizationCredentials | None, Depends(bearer_scheme)],
    account: Annotated[Account, Depends(get_current_account)],
) -> CurrentDevice:
    # get_current_account accepted the token, so it names an active session of this account.
    session_id = token_session_id(credentials.credentials) if credentials is not None else None
    return CurrentDevice(account=account, session_id=session_id or "")


def _to_active_session(session: AuthSession, *, current: bool) -> ActiveSession:
    return ActiveSession.model_validate(
        {
            "id": session.id,
            "current": current,
            "clientKind": session.client_kind,
            "deviceType": session.device_type,
            "osName": session.os_name,
            "browserName": session.browser_name,
            "signedInAt": session.signed_in_at,
            "lastActiveAt": session.last_active_at,
        }
    )


@router.get("", response_model=ActiveSessionsResponse)
async def list_sessions(
    device: Annotated[CurrentDevice, Depends(get_current_device)],
    db: Annotated[AsyncSession, Depends(get_db, scope="function")],
) -> ActiveSessionsResponse:
    """Every device signed in to this account: this one first, then the most recently used."""
    sessions = await list_active_sessions(db, device.account, now=datetime.now(UTC))
    sessions.sort(key=lambda session: session.last_active_at, reverse=True)
    sessions.sort(key=lambda session: session.id != device.session_id)
    return ActiveSessionsResponse(
        sessions=[
            _to_active_session(session, current=session.id == device.session_id)
            for session in sessions
        ]
    )


@router.delete("/{session_id}", response_model=SessionsSignedOutResponse)
async def sign_out_session(
    session_id: Annotated[str, Path(min_length=1, max_length=64)],
    device: Annotated[CurrentDevice, Depends(get_current_device)],
    db: Annotated[AsyncSession, Depends(get_db, scope="function")],
) -> SessionsSignedOutResponse:
    """Sign out one other device. Its next request is refused."""
    account = device.account
    if session_id == device.session_id:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="This is the device you are using. Use Sign out to sign out here.",
        )
    now = datetime.now(UTC)
    session = await load_auth_session(db, session_id)
    if (
        session is None
        or session.account_id != account.id
        or not is_session_listed(session, account, now)
    ):
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="That device is already signed out.",
        )
    revoke_session(session, "signed_out_remotely", now)
    label = session_device_label(session)
    await record_auth_log(
        db,
        group="Login & Security",
        severity="Success",
        actor=account.display_name,
        actor_role=get_actor_role_label(account),
        action="Device Signed Out",
        target=account.email,
        summary=f"{account.display_name} signed out {label} from another device.",
        source_id=account.id,
        it_detail=f"Signed out remotely: {label}.",
        metadata={"device": label},
    )
    return SessionsSignedOutResponse(signedOut=1)


@router.post("/revoke-others", response_model=SessionsSignedOutResponse)
async def sign_out_other_sessions(
    device: Annotated[CurrentDevice, Depends(get_current_device)],
    db: Annotated[AsyncSession, Depends(get_db, scope="function")],
) -> SessionsSignedOutResponse:
    """Sign out every other device. This device keeps its session and token."""
    account = device.account
    ended = await revoke_other_sessions(
        db, account, keep_session_id=device.session_id, now=datetime.now(UTC)
    )
    devices = sorted({session_device_label(session) for session in ended})
    await record_auth_log(
        db,
        group="Login & Security",
        severity="Success",
        actor=account.display_name,
        actor_role=get_actor_role_label(account),
        action="Other Devices Signed Out",
        target=account.email,
        summary=f"{account.display_name} signed out of TANAW on every other device.",
        source_id=account.id,
        it_detail=(
            f"{len(ended)} other device{'s' if len(ended) != 1 else ''} signed out"
            + (f": {', '.join(devices)}." if devices else ".")
        ),
        metadata={"signedOut": len(ended)},
    )
    return SessionsSignedOutResponse(signedOut=len(ended))
