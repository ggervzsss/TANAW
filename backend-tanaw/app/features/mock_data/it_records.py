"""Write the IT side of the dataset with the exact wording TANAW itself writes.

``ItRecorder`` mirrors what the request, account and profile endpoints write for each action:
the request row and its timeline, read marks, activity records, bell notifications and the
emails the action queues (already delivered or given up, so the mail worker never sends them).
Only the times differ: every action takes the moment it happened.

The sentences follow requests/router.py, auth/support_router.py, auth/profile_router.py,
accounts/api_helpers.py, accounts/requests_router.py, accounts/enterprise_router.py,
accounts/lgu_router.py, accounts/hours_router.py, auth/session_router.py and
auth/password_router.py. The parity test in tests/integration/postgres compares them.
"""

import secrets
from datetime import date, datetime, timedelta
from uuid import uuid4

from app.core.date_time import format_philippine_datetime
from app.features.accounts.api_helpers import profile_request_label
from app.features.accounts.models import (
    Account,
    AccountEmailChangeRequest,
    AccountRole,
    EnterpriseClosure,
)
from app.features.activity_logs.service import get_actor_role_label
from app.features.auth.models import AccountActivationToken
from app.features.mail.models import EmailTemplateName
from app.features.mock_data.it_base import (
    ACTIVATION_HOURS,
    EMAIL_CHANGE_HOURS,
    IT_ROLE_LABEL,
    PROFILE_SOURCE_TYPES,
    RESET_CODE_MINUTES,
    Delivery,
    profile_of,
)
from app.features.mock_data.it_requests import ItRequests
from app.features.requests.models import Request
from app.features.requests.service import ACCOUNT_CHANGE_LABELS


class ItRecorder(ItRequests):
    # Account changes ---------------------------------------------------------------------

    async def ask_account_change(
        self,
        enterprise: Account,
        at: datetime,
        *,
        field_name: str,
        value: str,
        email_request: AccountEmailChangeRequest | None = None,
    ) -> Request:
        label = ACCOUNT_CHANGE_LABELS[field_name]
        name = enterprise.display_name
        profile = profile_of(enterprise)
        request = await self._new_request(
            at,
            request_group="Account change",
            title=f"Change of {label.lower()}",
            description=f"{name} asked to change its {label.lower()} to {value}.",
            enterprise_profile_id=enterprise.id,
            enterprise_name=name,
            requester_name=(profile.manager_name if profile else None) or name,
            change_field=field_name,
            change_value=value,
            email_change_request_id=email_request.id if email_request is not None else None,
        )
        self.read(enterprise, request, at)
        if field_name == "businessEmail" and email_request is not None:
            self.log(
                at,
                actor_account=enterprise,
                actor=name,
                actor_role=get_actor_role_label(enterprise),
                group="Requests",
                action="Request Account Change",
                target=request.request_code,
                summary=f"{name} asked to change its business email.",
                it_detail=f"New address: {value}. It must be verified first.",
                source_id=enterprise.id,
                metadata={
                    "requestId": email_request.id,
                    "requestedEmail": value,
                    "status": "pending_verification",
                },
            )
            self.notify_it(
                at,
                title=f"{name} requested a business email change.",
                message=(
                    f"{name} requested a business email change to {value}. The proposed "
                    "address must be verified before IT can approve it."
                ),
                notification_type="Enterprise Profile Change Request",
                source_type=PROFILE_SOURCE_TYPES[field_name],
                source_id=enterprise.id,
                actor=enterprise,
                target_id=request.id,
            )
            return request
        noun = "contact number" if field_name == "contactNumber" else "enterprise name"
        self.log(
            at,
            actor_account=enterprise,
            actor=name,
            actor_role=get_actor_role_label(enterprise),
            group="Requests",
            action="Request Account Change",
            target=request.request_code,
            summary=f"{name} asked to change its {noun}.",
            source_id=request.id,
            it_detail=f"New {noun}: {value}.",
        )
        if field_name == "contactNumber":
            title = f"{name} requested a contact number change."
            message = f"{name} requested a contact number change to {value}. IT review is required."
        else:
            title = f"{name} asked to change its enterprise name."
            message = f"{name} asked to change its name to {value}. IT approval is required."
        self.notify_it(
            at,
            title=title,
            message=message,
            notification_type="Enterprise Profile Change Request",
            source_type=PROFILE_SOURCE_TYPES[field_name],
            source_id=enterprise.id,
            actor=enterprise,
            target_id=request.id,
        )
        return request

    def email_change(
        self,
        account: Account,
        at: datetime,
        *,
        old_email: str,
        new_email: str,
        requested_by: Account,
    ) -> AccountEmailChangeRequest:
        """An email change waiting for the new address to be verified, with its two emails."""
        change = AccountEmailChangeRequest(
            id=secrets.token_urlsafe(32),
            account_id=account.id,
            old_email=old_email,
            requested_email=new_email,
            token_hash=secrets.token_hex(32),
            status="pending_verification",
            expires_at=at + timedelta(hours=EMAIL_CHANGE_HOURS),
            requested_by_account_id=requested_by.id,
            requested_by_name=requested_by.display_name,
            requested_by_role=requested_by.role.value,
            created_at=at,
            updated_at=at,
        )
        self.written.email_changes.append(change)
        profile = profile_of(account)
        common = {
            "requestId": change.id,
            "displayName": account.display_name,
            "role": account.role.value,
            "enterpriseId": profile.enterprise_id if profile is not None else "",
            "oldEmail": old_email,
            "newEmail": new_email,
            "expiresLabel": format_philippine_datetime(change.expires_at),
        }
        self.email(
            at,
            account_id=account.id,
            recipient=new_email,
            template=EmailTemplateName.ACCOUNT_EMAIL_CHANGE_VERIFICATION,
            purpose="account_email_change_verification",
            source_id=change.id,
            payload={**common, "email": new_email},
            key_purpose="email-change-verify",
            valid_until=change.expires_at,
        )
        self.email(
            at,
            account_id=account.id,
            recipient=old_email,
            template=EmailTemplateName.ACCOUNT_EMAIL_CHANGE_REQUEST_NOTICE,
            purpose="account_email_change_request_notice",
            source_id=change.id,
            payload={**common, "email": old_email},
            key_purpose="email-change-notice",
            valid_until=change.expires_at,
        )
        return change

    def verify_email(
        self,
        change: AccountEmailChangeRequest,
        account: Account,
        at: datetime,
        request: Request | None,
    ) -> None:
        change.status = "verified"
        change.verified_at = at
        change.token_hash = None
        change.updated_at = at
        if request is not None:
            request.updated_at = at
        self.log(
            at,
            actor_account=None,
            actor=account.display_name,
            actor_role=get_actor_role_label(account),
            group="Accounts",
            severity="Success",
            action="Verify Proposed Account Email",
            target=change.requested_email,
            summary=f"{account.display_name} verified ownership of a proposed email address.",
            source_id=account.id,
        )

    def decide_account_change(
        self,
        request: Request,
        enterprise: Account,
        it: Account,
        at: datetime,
        *,
        approve: bool,
        previous_value: str | None,
        change: AccountEmailChangeRequest | None = None,
    ) -> None:
        field_name = request.change_field or ""
        value = request.change_value or ""
        label = profile_request_label(field_name)  # type: ignore[arg-type]
        verb = "approved" if approve else "declined"
        action = "Approve" if approve else "Decline"
        if field_name == "businessEmail" and change is not None:
            change.status = "approved" if approve else "rejected"
            change.resolved_at = at
            change.resolved_by_account_id = it.id
            change.resolved_by_name = it.display_name
            change.updated_at = at
            self._set_status(request, it, "Approved" if approve else "Resolved", at)
            self.log(
                at,
                actor_account=it,
                actor=it.display_name,
                actor_role=IT_ROLE_LABEL,
                group="Accounts",
                severity="Success" if approve else "Info",
                action=f"{action} Account Change",
                target=enterprise.display_name,
                summary=(
                    f"{it.display_name} {verb} {enterprise.display_name}'s verified "
                    "email change request."
                ),
                source_id=enterprise.id,
                metadata={
                    "requestId": change.id,
                    "previousEmail": change.old_email,
                    "requestedEmail": change.requested_email,
                    "resolution": "approve" if approve else "decline",
                    "ownershipVerified": change.verified_at is not None,
                },
            )
            self.notify_user(
                at,
                recipient=enterprise,
                title=f"Email change request {verb}.",
                message=(
                    f"IT {verb} your verified email change request"
                    f"{f' to {change.requested_email}' if approve else ''}."
                ),
                notification_type="Account Email Change Request",
                severity="Success" if approve else "Info",
                source_type="account.profile.email",
                source_id=change.id,
                actor=it,
            )
            if approve:
                profile = profile_of(enterprise)
                common = {
                    "requestId": change.id,
                    "displayName": enterprise.display_name,
                    "role": enterprise.role.value,
                    "enterpriseId": profile.enterprise_id if profile is not None else "",
                    "oldEmail": change.old_email,
                    "newEmail": change.requested_email,
                }
                for template, address, key in (
                    (
                        EmailTemplateName.ACCOUNT_EMAIL_CHANGE_APPROVED_OLD,
                        change.old_email,
                        "email-change-approved-old",
                    ),
                    (
                        EmailTemplateName.ACCOUNT_EMAIL_CHANGE_APPROVED_NEW,
                        change.requested_email,
                        "email-change-approved-new",
                    ),
                ):
                    self.email(
                        at,
                        account_id=enterprise.id,
                        recipient=address,
                        template=template,
                        purpose=template.value,
                        source_id=change.id,
                        payload={**common, "email": address},
                        key_purpose=key,
                        valid_until=at + timedelta(hours=24),
                    )
            self.mark_it_read(PROFILE_SOURCE_TYPES[field_name], enterprise.id, at)
            return
        self._set_status(request, it, "Approved" if approve else "Resolved", at)
        self.log(
            at,
            actor_account=it,
            actor=it.display_name,
            actor_role=IT_ROLE_LABEL,
            group="Accounts",
            severity="Success" if approve else "Info",
            action=f"{action} Account Change",
            target=enterprise.display_name,
            summary=(
                f"{it.display_name} {verb} {enterprise.display_name}'s {label.lower()} change."
            ),
            source_id=enterprise.id,
            it_detail=f"{label}: {previous_value or 'none'} → {value}.",
            metadata={
                "requestType": field_name,
                "previousValue": previous_value,
                "requestedValue": value,
                "resolution": "approve" if approve else "decline",
            },
        )
        self.notify_user(
            at,
            recipient=enterprise,
            title=f"{label} change request {verb}.",
            message=(
                f"IT {verb} your {label.lower()} change request{f' to {value}' if approve else ''}."
            ),
            notification_type="Enterprise Profile Change Request",
            severity="Success" if approve else "Info",
            source_type=PROFILE_SOURCE_TYPES[field_name],
            source_id=enterprise.id,
            actor=it,
        )
        self.mark_it_read(PROFILE_SOURCE_TYPES[field_name], enterprise.id, at)

    # Accounts ----------------------------------------------------------------------------

    def activation(self, account: Account, at: datetime, *, recipient: str | None = None) -> None:
        """A fresh activation link (earlier links stop working) and its email."""
        for token in self.written.tokens:
            if token.account_id == account.id and token.invalidated_at is None:
                token.invalidated_at = at
        token = AccountActivationToken(
            id=secrets.token_urlsafe(32),
            account_id=account.id,
            token_hash=secrets.token_hex(32),
            expires_at=at + timedelta(hours=ACTIVATION_HOURS),
            created_at=at,
        )
        self.written.tokens.append(token)
        profile = profile_of(account)
        self.email(
            at,
            account_id=account.id,
            recipient=recipient or account.email,
            template=EmailTemplateName.ACCOUNT_ACTIVATION,
            purpose="account_activation",
            source_id=token.id,
            payload={
                "tokenId": token.id,
                "displayName": account.display_name,
                "email": recipient or account.email,
                "role": account.role.value,
                "enterpriseId": profile.enterprise_id if profile is not None else "",
            },
            key_purpose="account-activation",
            valid_until=token.expires_at,
        )

    def password_reset_email(
        self, account: Account, at: datetime, *, outcome: Delivery = "delivered"
    ) -> None:
        challenge_id = secrets.token_urlsafe(32)
        profile = profile_of(account)
        self.email(
            at,
            account_id=account.id,
            recipient=account.email,
            template=EmailTemplateName.PASSWORD_RESET,
            purpose="password_reset",
            source_id=challenge_id,
            payload={
                "challengeId": challenge_id,
                "displayName": account.display_name,
                "email": account.email,
                "role": account.role.value,
                "enterpriseId": profile.enterprise_id if profile is not None else "",
            },
            key_purpose="password-reset",
            valid_until=at + timedelta(minutes=RESET_CODE_MINUTES),
            outcome=outcome,
        )

    def send_password_reset(self, account: Account, it: Account, at: datetime) -> None:
        self.password_reset_email(account, at)
        self.log(
            at,
            actor_account=it,
            actor=it.display_name,
            actor_role=IT_ROLE_LABEL,
            group="Enterprises" if account.role == AccountRole.ENTERPRISE else "Accounts",
            action="Send Password Reset",
            target=account.display_name,
            summary=f"{it.display_name} sent a password reset email to {account.display_name}.",
            source_id=account.id,
            it_detail=(
                f"Sent to {account.email}. The code expires in {RESET_CODE_MINUTES} minutes."
            ),
            metadata={"sentTo": account.email, "expiresInMinutes": RESET_CODE_MINUTES},
        )

    def password_was_reset(self, account: Account, at: datetime) -> None:
        account.password_changed_at = at
        account.locked_until = None
        account.failed_login_attempts = 0
        self.log(
            at,
            actor_account=None,
            actor="Account Recovery",
            actor_role="System",
            group="Login & Security",
            severity="Success",
            action="Password Reset",
            target=account.email,
            summary=f"{account.display_name} reset their password through account recovery.",
            source_id=account.id,
        )

    def locked(self, account: Account, at: datetime, *, attempts: int, minutes: int) -> None:
        self.log(
            at,
            actor_account=account,
            actor=account.display_name,
            actor_role=get_actor_role_label(account),
            group="Login & Security",
            severity="Warning",
            login=False,
            action="Account Locked",
            target=account.email,
            summary=(
                f"{account.display_name}'s account was locked for {minutes} minutes "
                "after too many wrong passwords."
            ),
            source_id=account.id,
            it_detail=f"{attempts} failed sign-ins in a row. Locked for {minutes} minutes.",
            metadata={"attemptLimit": attempts, "lockMinutes": minutes},
        )

    def create_lgu_account(self, account: Account, it: Account, at: datetime) -> None:
        self.activation(account, at)
        self.log(
            at,
            actor_account=it,
            actor=it.display_name,
            actor_role=IT_ROLE_LABEL,
            group="Accounts",
            severity="Success",
            action="Create LGU Account",
            target=account.email,
            summary=(
                f"{it.display_name} created {account.title} account {account.display_name} "
                "and sent the activation email."
            ),
            source_id=account.id,
        )

    def create_enterprise_account(
        self, account: Account, it: Account, at: datetime, *, recipient: str
    ) -> None:
        profile = profile_of(account)
        assert profile is not None
        self.activation(account, at, recipient=recipient)
        self.log(
            at,
            actor_account=it,
            actor=it.display_name,
            actor_role=IT_ROLE_LABEL,
            group="Enterprises",
            severity="Success",
            action="Create Enterprise Account",
            target=profile.enterprise_name,
            summary=(
                f"{it.display_name} registered enterprise account {profile.enterprise_name} "
                "and sent the activation email."
            ),
            source_id=account.id,
            metadata={
                "enterpriseId": profile.enterprise_id,
                "barangay": profile.barangay,
                "buildingCapacity": profile.building_capacity,
            },
        )

    def update_enterprise_account(self, account: Account, it: Account, at: datetime) -> None:
        profile = profile_of(account)
        assert profile is not None
        self.log(
            at,
            actor_account=it,
            actor=it.display_name,
            actor_role=IT_ROLE_LABEL,
            group="Enterprises",
            severity="Success",
            action="Update Enterprise Account",
            target=profile.enterprise_name,
            summary=f"{it.display_name} updated enterprise account {profile.enterprise_name}.",
            source_id=account.id,
            metadata={
                "enterpriseId": profile.enterprise_id,
                "barangay": profile.barangay,
                "buildingCapacity": profile.building_capacity,
                "locationChanged": False,
                "previousLatitude": profile.latitude,
                "previousLongitude": profile.longitude,
                "latitude": profile.latitude,
                "longitude": profile.longitude,
                "emailChangeRequested": False,
                "requestedEmail": None,
            },
        )

    def account_status(self, account: Account, it: Account, at: datetime, *, active: bool) -> None:
        status = "active" if active else "inactive"
        self.log(
            at,
            actor_account=it,
            actor=it.display_name,
            actor_role=IT_ROLE_LABEL,
            group="Enterprises" if account.role == AccountRole.ENTERPRISE else "Accounts",
            severity="Success" if active else "Warning",
            action="Update Account Status",
            target=account.display_name,
            summary=f"{it.display_name} changed {account.display_name} account status to {status}.",
            source_id=account.id,
            metadata={"status": status},
        )

    def closure(
        self,
        enterprise: Account,
        at: datetime,
        *,
        first: date,
        last: date,
        reason: str,
        created_by: Account,
    ) -> None:
        record = EnterpriseClosure(
            id=str(uuid4()),
            enterprise_profile_id=enterprise.id,
            start_date=first,
            end_date=last,
            reason=reason,
            created_by_name=created_by.display_name,
            created_at=at,
        )
        self.written.closures.append(record)
        when = (
            first.strftime("%b %d").replace(" 0", " ")
            if first == last
            else f"{first.strftime('%b %d').replace(' 0', ' ')} to "
            f"{last.strftime('%b %d').replace(' 0', ' ')}"
        )
        self.log(
            at,
            actor_account=created_by,
            actor=created_by.display_name,
            actor_role=get_actor_role_label(created_by),
            group="Enterprises",
            action="Mark Temporarily Closed",
            target=enterprise.display_name,
            summary=f"{enterprise.display_name} is marked temporarily closed, {when}: {reason}.",
            source_id=record.id,
        )
