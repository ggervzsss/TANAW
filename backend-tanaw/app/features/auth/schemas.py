from datetime import datetime
from typing import Literal

from pydantic import BaseModel, EmailStr, Field, field_validator, model_validator

from app.core.password_policy import (
    PASSWORD_MAX_LENGTH,
    PASSWORD_MIN_LENGTH,
    validate_password_policy,
)
from app.features.accounts.schemas import AuthUser


class LoginRequest(BaseModel):
    username: str = Field(min_length=1)
    password: str = Field(min_length=1, max_length=PASSWORD_MAX_LENGTH)
    loginScope: Literal["web", "enterprise"] = "web"
    rememberMe: bool = False


class LoginResponse(BaseModel):
    token: str
    user: AuthUser


class TwoFactorChallengeResponse(BaseModel):
    """The password was right and the account uses two-step verification: send a code next."""

    twoFactorRequired: Literal[True] = True
    challengeToken: str
    expiresInSeconds: int


class TwoFactorLoginRequest(BaseModel):
    challengeToken: str = Field(min_length=1, max_length=2048)
    code: str | None = Field(default=None, min_length=1, max_length=16)
    recoveryCode: str | None = Field(default=None, min_length=1, max_length=32)

    @model_validator(mode="after")
    def require_one_code(self) -> TwoFactorLoginRequest:
        if (self.code is None) == (self.recoveryCode is None):
            raise ValueError("Send either a code from the authenticator app or a recovery code.")
        return self


class TwoFactorSetupResponse(BaseModel):
    secret: str
    otpauthUri: str


class TwoFactorConfirmRequest(BaseModel):
    code: str = Field(min_length=1, max_length=16)


class TwoFactorConfirmResponse(BaseModel):
    recoveryCodes: list[str]
    user: AuthUser


class TwoFactorDisableRequest(BaseModel):
    currentPassword: str = Field(min_length=1, max_length=PASSWORD_MAX_LENGTH)


class ActiveSession(BaseModel):
    """A signed-in device. ``id`` is an opaque handle for signing it out, never a token."""

    id: str
    current: bool
    clientKind: Literal["browser", "desktop_app", "unknown"]
    deviceType: Literal["desktop", "mobile", "tablet", "unknown"]
    osName: str | None = None
    browserName: str | None = None
    signedInAt: datetime
    lastActiveAt: datetime


class ActiveSessionsResponse(BaseModel):
    sessions: list[ActiveSession]


class SessionsSignedOutResponse(BaseModel):
    signedOut: int


class AccountActivationValidateRequest(BaseModel):
    token: str = Field(min_length=20, max_length=512)


class AccountActivationValidateResponse(BaseModel):
    displayName: str
    role: str
    expiresAt: datetime


class AccountActivationCompleteRequest(BaseModel):
    token: str = Field(min_length=20, max_length=512)
    newPassword: str = Field(min_length=PASSWORD_MIN_LENGTH, max_length=PASSWORD_MAX_LENGTH)

    @field_validator("newPassword", mode="before")
    @classmethod
    def validate_new_password(cls, value: object) -> object:
        return validate_password_policy(value) if isinstance(value, str) else value


class AccountActivationCompleteResponse(BaseModel):
    status: Literal["ok"]
    role: str


class AccountEmailChangeVerifyRequest(BaseModel):
    token: str = Field(min_length=20, max_length=512)


class AccountEmailChangeVerifyResponse(BaseModel):
    displayName: str
    requestedEmail: EmailStr
    status: Literal["verified"]


class AccountEmailChangeStatusResponse(BaseModel):
    requestId: str
    requestedEmail: EmailStr
    status: Literal["pending_verification", "verified", "expired"]
    isVerified: bool
    expiresAt: datetime


class ForgotPasswordRequest(BaseModel):
    email: EmailStr


class ForgotPasswordRequestResponse(BaseModel):
    challengeId: str
    expiresInMinutes: int
    resendAvailableInSeconds: int
    message: str


class ForgotPasswordVerifyRequest(BaseModel):
    challengeId: str = Field(min_length=1)
    code: str = Field(min_length=6, max_length=6)


class ForgotPasswordVerifyResponse(BaseModel):
    resetToken: str


class ForgotPasswordResetRequest(BaseModel):
    challengeId: str = Field(min_length=1)
    resetToken: str = Field(min_length=1)
    newPassword: str = Field(min_length=PASSWORD_MIN_LENGTH, max_length=PASSWORD_MAX_LENGTH)

    @field_validator("newPassword", mode="before")
    @classmethod
    def validate_new_password(cls, value: object) -> object:
        return validate_password_policy(value) if isinstance(value, str) else value


class SupportRequest(BaseModel):
    name: str = Field(min_length=1, max_length=120)
    email: EmailStr
    message: str = Field(min_length=10, max_length=1000)


class StatusResponse(BaseModel):
    status: str


class AccountPreferences(BaseModel):
    theme: Literal["light", "dark", "system"] = "system"
    textSize: Literal["small", "default", "large", "extra-large"] = "default"


class SystemSettingsPayload(BaseModel):
    values: dict[str, str | bool | int]
    updatedBy: str | None = None
    updatedAt: datetime | None = None


class MaintenanceNoticePayload(BaseModel):
    """The maintenance notice shown now, readable before sign-in; null fields when there is none."""

    message: str | None = None
    startsAt: datetime | None = None
    endsAt: datetime | None = None
