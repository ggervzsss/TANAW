from typing import Literal

from pydantic import BaseModel, Field

NotificationSeverity = Literal["Info", "Warning", "Critical", "Success"]


class UserNotificationSummary(BaseModel):
    id: str
    recipientAccountId: str
    title: str
    message: str
    type: str
    severity: NotificationSeverity
    sourceType: str | None = None
    sourceId: str | None = None
    targetId: str | None = None
    """The item a click opens on its page: a report, request or enterprise ID."""
    targetPeriod: str | None = None
    """The reporting month a report notice is about, such as "September 2026"."""
    createdBy: str | None = None
    recipientRole: str
    recipientEnterpriseId: str | None = None
    createdAt: str
    readAt: str | None = None


class EnterpriseNotificationCreate(BaseModel):
    enterpriseId: str = Field(min_length=1, max_length=120)
    title: str = Field(min_length=1, max_length=160)
    message: str = Field(min_length=1, max_length=2000)
    type: str | None = Field(default=None, min_length=1, max_length=60)
    """Defaults to "IT Notice" when IT sends it, and "Staff Follow-up" otherwise."""
    severity: NotificationSeverity | None = None
    """Defaults to Info when IT sends it, and Warning otherwise."""
    sourceType: str | None = Field(default=None, max_length=80)
    sourceId: str | None = Field(default=None, max_length=120)
    targetId: str | None = Field(default=None, max_length=120)
    targetPeriod: str | None = Field(default=None, max_length=40)


class NotificationReadUpdate(BaseModel):
    read: bool = True
