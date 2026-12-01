"""Requests as the request endpoints write them: the row, its timeline, read marks,
activity, bell entries and the reply emails (requests/router.py, auth/support_router.py)."""

import json
from collections.abc import Iterable
from datetime import datetime
from typing import Any
from uuid import uuid4

from sqlalchemy import select

from app.features.accounts.models import (
    Account,
    AccountRole,
)
from app.features.activity_logs.service import get_actor_role_label
from app.features.mail.models import EmailTemplateName
from app.features.mock_data.images import Picture
from app.features.mock_data.it_base import (
    REQUEST_SOURCE_TYPE,
    ItBase,
    place,
    profile_of,
)
from app.features.requests.models import REQUEST_CODE_SEQUENCE, Request, RequestMessage


class ItRequests(ItBase):
    # Requests ----------------------------------------------------------------------------

    async def _code(self) -> str:
        number = await self.db.scalar(select(REQUEST_CODE_SEQUENCE.next_value()))
        if number is None:
            raise RuntimeError("The request code sequence did not return a value.")
        return f"REQ-{number:06d}"

    def _message(
        self, request: Request, author: Account, kind: str, text: str, at: datetime
    ) -> RequestMessage:
        record = RequestMessage(
            id=str(uuid4()),
            request_id=request.id,
            author_account_id=author.id,
            author_name=author.display_name,
            author_role=author.role.value,
            kind=kind,
            message=text,
            created_at=at,
        )
        self.written.messages.append(record)
        request.updated_at = at
        return record

    def _claim(self, request: Request, actor: Account, at: datetime) -> None:
        if (
            actor.role == AccountRole.IT
            and request.status == "In Progress"
            and request.handled_by_account_id is None
        ):
            self._take(request, actor, at)

    @staticmethod
    def _take(request: Request, actor: Account, at: datetime) -> None:
        request.handled_by_account_id = actor.id
        request.handled_by_name = actor.display_name
        request.handled_at = at

    def _log_request(
        self,
        request: Request,
        actor: Account,
        at: datetime,
        *,
        action: str,
        summary: str,
        severity: str = "Info",
        it_detail: str | None = None,
    ) -> None:
        self.log(
            at,
            actor_account=actor,
            actor=actor.display_name,
            actor_role=get_actor_role_label(actor),
            group="Requests",
            action=action,
            target=request.request_code,
            summary=summary,
            source_id=request.id,
            severity=severity,
            it_detail=it_detail,
            metadata={"requestCode": request.request_code, "requestGroup": request.request_group},
        )

    async def _new_request(self, at: datetime, **values: Any) -> Request:
        request = Request(
            id=str(uuid4()),
            request_code=await self._code(),
            status="In Progress",
            created_at=at,
            updated_at=at,
            **values,
        )
        self.written.requests.append(request)
        return request

    async def send(
        self,
        enterprise: Account,
        at: datetime,
        *,
        group: str,
        title: str,
        description: str,
        area: str | None = None,
        camera: str | None = None,
        photos: Iterable[Picture] = (),
    ) -> Request:
        profile = profile_of(enterprise)
        pictures = list(photos)
        request = await self._new_request(
            at,
            request_group=group,
            title=title,
            description=" ".join(description.split()),
            enterprise_profile_id=enterprise.id,
            enterprise_name=profile.enterprise_name if profile else enterprise.display_name,
            requester_name=(profile.manager_name if profile else None) or enterprise.display_name,
            affected_area=area,
            camera=camera if group == "Desktop app or camera problem" else None,
            attachments_json=(
                json.dumps([item.attachment() for item in pictures], sort_keys=True)
                if pictures
                else None
            ),
        )
        self.read(enterprise, request, at)
        self.notify_it(
            at,
            title=f"{place(request)} sent request {request.request_code}.",
            message=f"{request.request_group}: {request.title}.",
            notification_type="Request",
            source_type=REQUEST_SOURCE_TYPE,
            source_id=request.id,
            actor=enterprise,
        )
        photo_text = (
            f" · {len(pictures)} photo{'s' if len(pictures) != 1 else ''}" if pictures else ""
        )
        self._log_request(
            request,
            enterprise,
            at,
            action="Send Request",
            summary=f"{place(request)} sent a request: {request.title}.",
            it_detail=(
                f"{request.request_code} · {request.request_group}"
                + (f" · Camera: {request.camera}" if request.camera else "")
                + photo_text
            ),
        )
        return request

    async def sign_in_help(
        self, at: datetime, *, name: str, email: str, message: str, matched: Account | None
    ) -> Request:
        profile = (
            profile_of(matched)
            if matched is not None and matched.role == AccountRole.ENTERPRISE
            else None
        )
        request = await self._new_request(
            at,
            request_group="Sign-in help",
            title="Sign-in help",
            description=" ".join(message.split()),
            enterprise_profile_id=profile.account_id if profile is not None else None,
            enterprise_name=profile.enterprise_name if profile is not None else None,
            requester_name=" ".join(name.split()),
            requester_email=email.strip().lower(),
        )
        self.notify_it(
            at,
            title=f"{request.requester_name} needs help signing in.",
            message=f"{request.requester_email}: {request.description}",
            notification_type="Request",
            source_type=REQUEST_SOURCE_TYPE,
            source_id=request.id,
            actor=None,
        )
        self.log(
            at,
            actor_account=None,
            actor=request.requester_name,
            actor_role=get_actor_role_label(matched) if matched is not None else "System",
            group="Requests",
            action="Send Request",
            target=request.request_code,
            summary=f"{place(request)} asked for help signing in.",
            source_id=request.id,
            it_detail=f"{request.request_code} · Sign-in help · Reply to {request.requester_email}",
            metadata={"requestCode": request.request_code, "requestGroup": request.request_group},
        )
        return request

    def _sender(self, request: Request, accounts: dict[str, Account]) -> Account | None:
        if request.enterprise_profile_id is None:
            return None
        sender = accounts.get(request.enterprise_profile_id)
        if sender is None or sender.activated_at is None:
            return None
        return sender

    def reply(
        self,
        request: Request,
        author: Account,
        text: str,
        at: datetime,
        accounts: dict[str, Account],
    ) -> None:
        self._claim(request, author, at)
        record = self._message(request, author, "message", text, at)
        self.read(author, request, at)
        if author.role == AccountRole.IT:
            sender = self._sender(request, accounts)
            if sender is not None:
                self.email(
                    at,
                    account_id=sender.id,
                    recipient=sender.email,
                    template=EmailTemplateName.SUPPORT_REPLY,
                    purpose="request_reply",
                    source_id=record.id,
                    payload={
                        "requestId": request.id,
                        "messageId": record.id,
                        "recipientName": sender.display_name,
                    },
                    key_purpose="request-reply",
                )
                self.notify_user(
                    at,
                    recipient=sender,
                    title=f"IT replied to your request {request.request_code}.",
                    message=f"IT replied about {request.title}.",
                    notification_type="Request Update",
                    source_type=REQUEST_SOURCE_TYPE,
                    source_id=request.id,
                    actor=author,
                )
        else:
            self.notify_it(
                at,
                title=f"{place(request)} replied on {request.request_code}.",
                message=f"New reply about {request.title}.",
                notification_type="Request",
                source_type=REQUEST_SOURCE_TYPE,
                source_id=request.id,
                actor=author,
            )
        self._log_request(
            request,
            author,
            at,
            action="Reply to Request",
            summary=f"{author.display_name} replied to {place(request)}'s request: {request.title}.",
        )

    def start(self, request: Request, it: Account, at: datetime) -> None:
        self._take(request, it, at)
        self._message(request, it, "status", f"{it.display_name} started on it.", at)
        self.read(it, request, at)
        self._log_request(
            request,
            it,
            at,
            action="Start Request",
            summary=f"{it.display_name} started on {place(request)}'s request: {request.title}.",
            it_detail=f"{request.request_code} · {request.request_group}",
        )

    def note(self, request: Request, admin: Account, text: str, at: datetime) -> None:
        self._message(request, admin, "note", text, at)
        self.read(admin, request, at)
        self.notify_it(
            at,
            title=f"{admin.display_name} added a note on {request.request_code}.",
            message=text,
            notification_type="Request",
            source_type=REQUEST_SOURCE_TYPE,
            source_id=request.id,
            actor=admin,
        )
        self._log_request(
            request,
            admin,
            at,
            action="Add Note for IT",
            summary=f"{admin.display_name} added a note for IT on {place(request)}'s request.",
            it_detail=text,
        )

    def _set_status(self, request: Request, actor: Account, status: str, at: datetime) -> str:
        previous = request.status
        self._claim(request, actor, at)
        request.status = status
        request.closed_at = at if status in {"Resolved", "Approved"} else None
        label = "Reopened" if previous == "Resolved" else status
        self._message(request, actor, "status", label, at)
        self.read(actor, request, at)
        return previous

    def resolve(
        self,
        request: Request,
        it: Account,
        at: datetime,
        accounts: dict[str, Account],
        status: str = "Resolved",
    ) -> None:
        """IT marks a request Resolved (or back In Progress) through the status menu."""
        previous = self._set_status(request, it, status, at)
        label = "in progress" if request.status == "In Progress" else request.status.lower()
        sender = self._sender(request, accounts)
        if sender is not None:
            self.notify_user(
                at,
                recipient=sender,
                title=f"Your request {request.request_code} is {label}.",
                message=f"IT marked {request.title} as {label}.",
                notification_type="Request Update",
                source_type=REQUEST_SOURCE_TYPE,
                source_id=request.id,
                actor=it,
            )
        if request.status == "Resolved":
            self.mark_it_read(REQUEST_SOURCE_TYPE, request.id, at)
        self._log_request(
            request,
            it,
            at,
            action=f"Request {request.status}",
            severity="Success" if request.status == "Resolved" else "Info",
            summary=f"{it.display_name} marked {place(request)}'s request {label}.",
            it_detail=f"{request.request_code}: {previous} → {request.status}.",
        )

    def reopen(self, request: Request, actor: Account, at: datetime) -> None:
        self._set_status(request, actor, "In Progress", at)
        if actor.role == AccountRole.IT:
            self._take(request, actor, at)
        else:
            self.notify_it(
                at,
                title=f"{place(request)} reopened {request.request_code}.",
                message=f"{request.title} needs another look.",
                notification_type="Request",
                source_type=REQUEST_SOURCE_TYPE,
                source_id=request.id,
                actor=actor,
            )
        self._log_request(
            request,
            actor,
            at,
            action="Reopen Request",
            summary=f"{actor.display_name} reopened {place(request)}'s request: {request.title}.",
        )

    def move(self, request: Request, it: Account, group: str, at: datetime) -> None:
        previous = request.request_group
        request.request_group = group
        self._claim(request, it, at)
        request.updated_at = at
        self.read(it, request, at)
        self._log_request(
            request,
            it,
            at,
            action="Move Request",
            summary=f"{it.display_name} moved {place(request)}'s request to {group}.",
            it_detail=f"{request.request_code}: {previous} → {group}.",
        )
