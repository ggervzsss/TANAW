from collections.abc import Awaitable, Callable
from datetime import UTC, datetime
from typing import Annotated

import jwt
from fastapi import Depends, HTTPException, status
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from sqlalchemy import and_, select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import joinedload

from app.core.security import decode_access_token
from app.db.session import get_db
from app.features.accounts.models import Account, AccountStatus
from app.features.auth.device_sessions import (
    SessionRejection,
    load_auth_session,
    record_session_activity,
    session_rejection,
)
from app.features.auth.models import AuthSession

bearer_scheme = HTTPBearer(auto_error=False)


async def get_current_account(
    credentials: Annotated[HTTPAuthorizationCredentials | None, Depends(bearer_scheme)],
    db: Annotated[AsyncSession, Depends(get_db, scope="function")],
) -> Account:
    if credentials is None:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED, detail="Authentication required."
        )

    return await get_account_from_access_token(credentials.credentials, db)


async def get_account_from_access_token(token: str, db: AsyncSession) -> Account:
    try:
        payload = decode_access_token(token)
    except jwt.PyJWTError as exc:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED, detail="Invalid or expired token."
        ) from exc

    account_id = payload.get("sub")
    if not isinstance(account_id, str):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED, detail="Invalid token subject."
        )

    account, session = await load_account_with_session(db, account_id, payload_session_id(payload))
    if account is None or account.status != AccountStatus.ACTIVE or account.activated_at is None:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED, detail="Account is not active."
        )
    if is_token_invalidated(payload, account):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED, detail="Invalid or expired token."
        )

    now = datetime.now(UTC)
    rejection = session_rejection(session, account, now)
    if rejection is not None or session is None:
        raise session_rejected(rejection)
    # Committed with the request; written at most once a minute per session.
    await record_session_activity(db, session, now)
    return account


async def load_account_with_session(
    db: AsyncSession, account_id: str, session_id: str | None
) -> tuple[Account | None, AuthSession | None]:
    """A token's account, with its enterprise profile, and its signed-in device, in one query.

    Every authenticated request starts here, and each query is a round trip to the database.
    The session is matched on its account too, so a session of another account reads as none.
    """
    statement = (
        select(Account, AuthSession)
        .outerjoin(
            AuthSession,
            and_(AuthSession.id == session_id, AuthSession.account_id == Account.id),
        )
        .where(Account.id == account_id)
        .options(joinedload(Account.enterprise_profile))
    )
    row = (await db.execute(statement)).unique().first()
    if row is None:
        return None, None
    return row[0], row[1]


def payload_session_id(payload: dict) -> str | None:
    """The signed-in device a token names; tokens without one are not accepted."""
    session_id = payload.get("sid")
    return session_id if isinstance(session_id, str) and session_id else None


async def load_token_session(db: AsyncSession, payload: dict) -> AuthSession | None:
    """The signed-in device a token belongs to; tokens without one are not accepted."""
    session_id = payload_session_id(payload)
    return await load_auth_session(db, session_id) if session_id else None


def session_rejected(rejection: SessionRejection | None) -> HTTPException:
    """A 401 that tells the client why its session ended, so it can say so on sign-in."""
    if rejection is None:
        return HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED, detail="Invalid or expired token."
        )
    return HTTPException(
        status_code=status.HTTP_401_UNAUTHORIZED,
        detail={"code": rejection.code, "message": rejection.message},
    )


def is_token_invalidated(payload: dict, account: Account) -> bool:
    if account.token_invalid_before is None:
        return False

    issued_at = payload.get("iat")
    if not isinstance(issued_at, int | float):
        return True

    invalid_before = account.token_invalid_before
    if invalid_before.tzinfo is None:
        invalid_before = invalid_before.replace(tzinfo=UTC)

    return datetime.fromtimestamp(issued_at, UTC) <= invalid_before


def require_roles(allowed_roles: set[str]) -> Callable[[Account], Awaitable[Account]]:
    async def dependency(account: Annotated[Account, Depends(get_current_account)]) -> Account:
        if account.role.value not in allowed_roles:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN, detail="Insufficient account permissions."
            )
        return account

    return dependency


async def get_current_operational_account(
    account: Annotated[Account, Depends(get_current_account)],
) -> Account:
    return account
