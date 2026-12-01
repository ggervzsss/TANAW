"""Shared pieces of the IT side's recorder: devices, activity, sign-ins, bell entries,
emails and read marks, each written as TANAW writes them but at the planned moment."""

import hashlib
import json
from dataclasses import dataclass, field
from datetime import date, datetime, timedelta
from typing import Literal
from uuid import uuid4

from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import get_settings
from app.core.request_context import SESSION_ID_LENGTH
from app.features.accounts.models import (
    Account,
    AccountEmailChangeRequest,
    AccountRole,
    EnterpriseClosure,
    EnterpriseProfile,
)
from app.features.activity_logs.models import ActivityLog
from app.features.activity_logs.service import get_actor_role_label
from app.features.auth.models import AccountActivationToken
from app.features.mail.models import EmailOutbox, EmailOutboxStatus, EmailTemplateName
from app.features.mock_data.calendar import to_manila
from app.features.mock_data.records import activity_log
from app.features.mock_data.seeds import seeded_random
from app.features.mock_data.telemetry import DEFAULT_APP_VERSION
from app.features.notifications.models import UserNotification
from app.features.requests.models import Request, RequestMessage

REQUEST_SOURCE_TYPE = "request"
PROFILE_SOURCE_TYPES = {
    "businessEmail": "enterprise.profile.email",
    "contactNumber": "enterprise.profile.contact",
    "enterpriseName": "enterprise.profile.name",
}
IT_ROLE_LABEL = "IT Personnel"
ACTIVATION_HOURS = 24
EMAIL_CHANGE_HOURS = 24
RESET_CODE_MINUTES = 10
EMAIL_RETENTION_DAYS = 180
LGU_BROWSER = (
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) "
    "Chrome/131.0.0.0 Safari/537.36"
)
PHONE_BROWSER = (
    "Mozilla/5.0 (Linux; Android 14; SM-A155F) AppleWebKit/537.36 (KHTML, like Gecko) "
    "Chrome/131.0.0.0 Mobile Safari/537.36"
)

Delivery = Literal["delivered", "expired"]


def desktop_agent(version: str) -> str:
    return (
        "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) "
        f"TANAW/{version} Chrome/130.0.6723.191 Electron/33.2.0 Safari/537.36"
    )


def profile_of(account: Account) -> EnterpriseProfile | None:
    """An enterprise's profile (already loaded); LGU accounts have none."""
    return account.enterprise_profile if account.role == AccountRole.ENTERPRISE else None


def place(request: Request) -> str:
    return request.enterprise_name or request.requester_name


@dataclass
class Written:
    """Everything the IT side wrote, for the marker and the removal."""

    requests: list[Request] = field(default_factory=list)
    messages: list[RequestMessage] = field(default_factory=list)
    logs: list[ActivityLog] = field(default_factory=list)
    outbox: list[EmailOutbox] = field(default_factory=list)
    tokens: list[AccountActivationToken] = field(default_factory=list)
    email_changes: list[AccountEmailChangeRequest] = field(default_factory=list)
    closures: list[EnterpriseClosure] = field(default_factory=list)
    # (recipient, source type, source id) -> the one bell entry, as replace-for-source keeps it.
    role_notifications: dict[tuple[str, str, str], UserNotification] = field(default_factory=dict)
    user_notifications: list[UserNotification] = field(default_factory=list)
    # (account id, request id) -> when that account last opened the request.
    reads: dict[tuple[str, str], datetime] = field(default_factory=dict)

    @property
    def notifications(self) -> list[UserNotification]:
        return [*self.role_notifications.values(), *self.user_notifications]


class ItBase:
    def __init__(
        self,
        db: AsyncSession,
        *,
        now: datetime,
        log_cutoff: datetime,
        it_recipients: list[Account],
        app_versions: dict[str, str],
    ) -> None:
        self.db = db
        self.now = to_manila(now)
        self.log_cutoff = log_cutoff
        self.email_cutoff = self.now - timedelta(days=EMAIL_RETENTION_DAYS)
        self.it_recipients = it_recipients
        self.app_versions = app_versions
        self.written = Written()
        self._logins: set[tuple[str, date]] = set()
        settings = get_settings()
        self.provider = "brevo" if settings.email_delivery_mode == "brevo" else "local"
        self.sender = f"{settings.email_from_name} <{settings.email_from_address}>"
        self.max_attempts = settings.email_outbox_max_attempts

    # Shared pieces -----------------------------------------------------------------------

    def device(self, account: Account | None) -> tuple[str, str]:
        """Where an account works from: the LGU office network, or the enterprise's desktop."""
        if account is None:
            return "203.0.113.200", PHONE_BROWSER
        rng = seeded_random(account.email, "device")
        if account.role == AccountRole.ENTERPRISE:
            version = self.app_versions.get(account.id) or (
                get_settings().desktop_latest_app_version or DEFAULT_APP_VERSION
            )
            return f"203.0.113.{rng.randint(10, 199)}", desktop_agent(version)
        return f"10.20.{rng.randint(1, 4)}.{rng.randint(20, 220)}", LGU_BROWSER

    def log(
        self,
        at: datetime,
        *,
        actor_account: Account | None,
        actor: str,
        actor_role: str,
        group: str,
        action: str,
        target: str,
        summary: str,
        source_id: str | None,
        severity: str = "Info",
        it_detail: str | None = None,
        metadata: dict[str, str | int | float | bool | None] | None = None,
        login: bool = True,
    ) -> None:
        if at < self.log_cutoff:
            return
        if login and actor_account is not None:
            self.login(actor_account, at)
        row = activity_log(
            timestamp=at,
            group=group,
            severity=severity,
            actor=actor,
            actor_role=actor_role,
            action=action,
            target=target,
            summary=summary,
            source_id=source_id,
            metadata=metadata,
            it_detail=it_detail,
        )
        row.ip_address, row.user_agent = self.device(actor_account)
        row.session_id = self._session(actor_account, at)
        self.written.logs.append(row)

    def _session(self, account: Account | None, at: datetime) -> str | None:
        if account is None:
            return None
        seed = f"tanaw-session:{account.id}:{to_manila(at).date().isoformat()}"
        return hashlib.sha256(seed.encode()).hexdigest()[:SESSION_ID_LENGTH]

    def login(self, account: Account, at: datetime) -> None:
        """The account's first sign-in of the day comes a little before its first action."""
        day = to_manila(at).date()
        if (account.id, day) in self._logins:
            return
        self._logins.add((account.id, day))
        rng = seeded_random(account.id, day.isoformat(), "login")
        signed_in = at - timedelta(minutes=rng.randint(2, 25), seconds=rng.randint(0, 59))
        if account.last_login_at is None or signed_in > account.last_login_at:
            account.previous_login_at = account.last_login_at
            account.last_login_at = signed_in
        self.log(
            signed_in,
            actor_account=account,
            actor=account.display_name,
            actor_role=get_actor_role_label(account),
            group="Login & Security",
            action="Login",
            target=account.email,
            summary=f"{account.display_name} signed in to TANAW.",
            source_id=account.id,
            login=False,
        )

    def notify_it(
        self,
        at: datetime,
        *,
        title: str,
        message: str,
        notification_type: str,
        source_type: str,
        source_id: str,
        actor: Account | None,
        severity: str = "Info",
        target_id: str | None = None,
    ) -> None:
        """``create_role_notifications`` with replace-for-source: one entry per IT account."""
        for recipient in self.it_recipients:
            key = (recipient.id, source_type, source_id)
            entry = self.written.role_notifications.get(key)
            if entry is None:
                entry = UserNotification(
                    id=str(uuid4()),
                    recipient_account_id=recipient.id,
                    recipient_role=recipient.role.value,
                    source_type=source_type,
                    source_id=source_id,
                )
                self.written.role_notifications[key] = entry
            entry.title = title
            entry.message = message
            entry.notification_type = notification_type
            entry.severity = severity
            entry.target_id = target_id
            entry.created_by_account_id = actor.id if actor is not None else None
            entry.created_by_name = actor.display_name if actor is not None else None
            entry.read_at = None
            entry.created_at = at

    def mark_it_read(self, source_type: str, source_id: str, at: datetime) -> None:
        for (_, kind, source), entry in self.written.role_notifications.items():
            if kind == source_type and source == source_id and entry.read_at is None:
                entry.read_at = at

    def notify_user(
        self,
        at: datetime,
        *,
        recipient: Account,
        title: str,
        message: str,
        notification_type: str,
        source_type: str,
        source_id: str,
        actor: Account | None,
        severity: str = "Info",
    ) -> None:
        self.written.user_notifications.append(
            UserNotification(
                id=str(uuid4()),
                recipient_account_id=recipient.id,
                recipient_role=recipient.role.value,
                title=title,
                message=message,
                notification_type=notification_type,
                severity=severity,
                source_type=source_type,
                source_id=source_id,
                created_by_account_id=actor.id if actor is not None else None,
                created_by_name=actor.display_name if actor is not None else None,
                read_at=None,
                created_at=at,
            )
        )

    def email(
        self,
        at: datetime,
        *,
        account_id: str,
        recipient: str,
        template: EmailTemplateName,
        purpose: str,
        source_id: str,
        payload: dict[str, str],
        key_purpose: str,
        valid_until: datetime | None = None,
        outcome: Delivery = "delivered",
    ) -> EmailOutbox | None:
        """A queued email that the worker has already finished with."""
        if at < self.email_cutoff:
            return None
        rng = seeded_random(source_id, purpose, "email")
        sent = at + timedelta(seconds=rng.randint(2, 9))
        delivered = outcome == "delivered"
        status = (
            EmailOutboxStatus.EXPIRED
            if not delivered
            else EmailOutboxStatus.ACCEPTED
            if self.provider == "brevo"
            else EmailOutboxStatus.RECORDED
        )
        finished = sent if delivered else (valid_until or sent)
        row = EmailOutbox(
            id=str(uuid4()),
            account_id=account_id,
            purpose=purpose,
            source_id=source_id,
            recipient=recipient.strip().lower(),
            sender=self.sender,
            template_name=template.value,
            template_version="v1",
            secret_version="v1",
            template_payload_json=json.dumps(payload, sort_keys=True, separators=(",", ":")),
            tags_json=json.dumps({"category": purpose}, sort_keys=True, separators=(",", ":")),
            idempotency_key=f"tanaw-{key_purpose}-{source_id}"[:256],
            provider=self.provider,
            status=status.value,
            attempt_count=1 if delivered else 2,
            max_attempts=self.max_attempts,
            next_attempt_at=finished,
            valid_until=valid_until,
            provider_message_id=(
                f"<{to_manila(sent):%Y%m%d%H%M%S}.{rng.getrandbits(48):012x}@smtp-relay.mailin.fr>"
                if delivered and self.provider == "brevo"
                else None
            ),
            first_provider_attempt_at=sent,
            last_provider_attempt_at=finished,
            outcome_uncertain=False,
            manual_retry_count=0,
            last_error_code=None if delivered else "request_expired",
            last_error_message=None if delivered else "The email request expired before delivery.",
            accepted_at=sent if delivered else None,
            created_at=at,
            updated_at=finished,
        )
        self.written.outbox.append(row)
        return row

    def read(self, account: Account, request: Request, at: datetime) -> None:
        if account.role in {AccountRole.ADMIN, AccountRole.IT, AccountRole.ENTERPRISE}:
            self.written.reads[(account.id, request.id)] = at
