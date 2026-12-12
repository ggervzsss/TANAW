"""Signed-in devices: one row per sign-in, checked on every authenticated request.

A session token carries its session id (``sid``). A request is accepted only while that session
row exists for the token's account, is not revoked and has not expired, so signing a device out
takes effect on that device's very next request. The token itself is never stored.
"""

import uuid
from dataclasses import dataclass
from datetime import UTC, datetime, timedelta
from typing import Final, Literal

from sqlalchemy import delete, select, update
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm.attributes import set_committed_value

from app.core.config import get_settings
from app.features.accounts.models import Account
from app.features.auth.models import AuthSession
from app.features.auth.user_agent import clean_user_agent, describe_user_agent, device_label

# Last-active times are written at most this often per session.
LAST_ACTIVE_WRITE_INTERVAL = timedelta(minutes=1)

SESSION_SIGNED_OUT: Final = "session_signed_out"
SESSION_EXPIRED: Final = "session_expired"

RevokedReason = Literal["signed_out", "signed_out_remotely", "other_devices_signed_out"]
SessionProblem = Literal["session_signed_out", "session_expired"]


@dataclass(frozen=True)
class SessionRejection:
    code: SessionProblem
    message: str


SIGNED_OUT_REJECTION = SessionRejection(
    SESSION_SIGNED_OUT,
    "This device was signed out of your TANAW account from another device. Sign in again.",
)
EXPIRED_REJECTION = SessionRejection(SESSION_EXPIRED, "Your session has expired. Sign in again.")


def _aware(value: datetime) -> datetime:
    return value if value.tzinfo is not None else value.replace(tzinfo=UTC)


def session_lifetime() -> timedelta:
    """A session lasts as long as the newest token issued for it."""
    return timedelta(minutes=get_settings().access_token_expire_minutes)


async def start_auth_session(
    db: AsyncSession,
    account: Account,
    *,
    remember: bool,
    user_agent: str | None,
    now: datetime,
) -> AuthSession:
    """Record a new sign-in. Signing in twice on one device makes two sessions."""
    await purge_finished_sessions(db, account.id, now=now)
    device = describe_user_agent(user_agent)
    session = AuthSession(
        id=str(uuid.uuid4()),
        account_id=account.id,
        remember=remember,
        client_kind=device.client_kind,
        device_type=device.device_type,
        os_name=device.os_name,
        browser_name=device.browser_name,
        user_agent=clean_user_agent(user_agent),
        signed_in_at=now,
        token_issued_at=now,
        last_active_at=now,
        expires_at=now + session_lifetime(),
    )
    db.add(session)
    await db.flush()
    return session


async def load_auth_session(db: AsyncSession, session_id: str) -> AuthSession | None:
    return await db.get(AuthSession, session_id)


def session_rejection(
    session: AuthSession | None, account: Account, now: datetime
) -> SessionRejection | None:
    """Why a token's session no longer grants access, or None while it does."""
    if session is None or session.account_id != account.id:
        return SIGNED_OUT_REJECTION
    if session.revoked_at is not None:
        return SIGNED_OUT_REJECTION
    if _aware(session.expires_at) <= now:
        return EXPIRED_REJECTION
    return None


def session_activity_due(session: AuthSession, now: datetime) -> bool:
    """Whether last-active is old enough to move forward (it moves at most once a minute)."""
    return now - _aware(session.last_active_at) >= LAST_ACTIVE_WRITE_INTERVAL


# Sessions this process moved forward recently, so a page's parallel requests send one write.
_recent_activity_writes: dict[str, datetime] = {}
_RECENT_ACTIVITY_WRITES_PRUNE_AT = 1024


def _claim_activity_write(session_id: str, now: datetime) -> bool:
    claimed_at = _recent_activity_writes.get(session_id)
    if claimed_at is not None and now - claimed_at < LAST_ACTIVE_WRITE_INTERVAL:
        return False
    if len(_recent_activity_writes) >= _RECENT_ACTIVITY_WRITES_PRUNE_AT:
        for stale_id, stale_at in list(_recent_activity_writes.items()):
            if now - stale_at >= LAST_ACTIVE_WRITE_INTERVAL:
                del _recent_activity_writes[stale_id]
    _recent_activity_writes[session_id] = now
    return True


async def record_session_activity(db: AsyncSession, session: AuthSession, now: datetime) -> bool:
    """Move last-active forward at most once a minute, without ever waiting on another request.

    A page sends several requests at once, and each would otherwise update this one row inside
    its own transaction: every request after the first then waited for the row lock until the
    first committed. Here only one request in this process sends the write, and the write skips
    a row another transaction has locked, since that transaction is moving it forward already.
    The row is updated in SQL, so the loaded session is not flushed again; it is given the new
    time as already saved. True when this request sent the write.
    """
    if not session_activity_due(session, now) or not _claim_activity_write(session.id, now):
        return False
    unlocked_due_row = (
        select(AuthSession.id)
        .where(
            AuthSession.id == session.id,
            AuthSession.last_active_at <= now - LAST_ACTIVE_WRITE_INTERVAL,
        )
        .with_for_update(skip_locked=True)
        .scalar_subquery()
    )
    await db.execute(
        update(AuthSession)
        .where(AuthSession.id == unlocked_due_row)
        .values(last_active_at=now)
        .execution_options(synchronize_session=False)
    )
    set_committed_value(session, "last_active_at", now)
    return True


def note_token_issued(session: AuthSession, now: datetime) -> None:
    """A fresh token for this session (restore, password change) extends its life."""
    session.token_issued_at = now
    session.last_active_at = now
    session.expires_at = now + session_lifetime()


def is_session_listed(session: AuthSession, account: Account, now: datetime) -> bool:
    """Active: not revoked, not expired, and not ended by an account-wide sign-out such as a
    password change (whose cut-off is later than the session's newest token)."""
    if session.revoked_at is not None or _aware(session.expires_at) <= now:
        return False
    cut_off = account.token_invalid_before
    return cut_off is None or _aware(session.token_issued_at) > _aware(cut_off)


async def list_account_sessions(db: AsyncSession, account_id: str) -> list[AuthSession]:
    result = await db.scalars(
        select(AuthSession).where(
            AuthSession.account_id == account_id, AuthSession.revoked_at.is_(None)
        )
    )
    return list(result)


async def list_active_sessions(
    db: AsyncSession, account: Account, *, now: datetime
) -> list[AuthSession]:
    sessions = await list_account_sessions(db, account.id)
    return [session for session in sessions if is_session_listed(session, account, now)]


def revoke_session(session: AuthSession, reason: RevokedReason, now: datetime) -> None:
    session.revoked_at = now
    session.revoked_reason = reason


async def revoke_other_sessions(
    db: AsyncSession, account: Account, *, keep_session_id: str, now: datetime
) -> list[AuthSession]:
    """Sign out every other active device; returns the sessions that were ended."""
    ended = [
        session
        for session in await list_active_sessions(db, account, now=now)
        if session.id != keep_session_id
    ]
    for session in ended:
        revoke_session(session, "other_devices_signed_out", now)
    await db.flush()
    return ended


async def purge_finished_sessions(
    db: AsyncSession, account_id: str | None = None, *, now: datetime
) -> int:
    """Delete sessions past their expiry. Revoked sessions stay until then, so a signed-out
    device is told why on its next request instead of seeing a generic error."""
    statement = delete(AuthSession).where(AuthSession.expires_at <= now)
    if account_id is not None:
        statement = statement.where(AuthSession.account_id == account_id)
    result = await db.execute(statement)
    return int(getattr(result, "rowcount", 0) or 0)


def session_device_label(session: AuthSession) -> str:
    return device_label(session.client_kind, session.os_name, session.browser_name)
