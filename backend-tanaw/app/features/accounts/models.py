from __future__ import annotations

from datetime import date, datetime
from enum import StrEnum
from uuid import uuid4

from sqlalchemy import (
    BigInteger,
    Boolean,
    CheckConstraint,
    Date,
    DateTime,
    Enum,
    Float,
    ForeignKey,
    Index,
    Integer,
    String,
    Text,
    func,
    text,
)
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.db.session import Base


class AccountRole(StrEnum):
    IT = "it"
    ADMIN = "admin"
    STAFF = "staff"
    ENTERPRISE = "enterprise"


class AccountStatus(StrEnum):
    ACTIVE = "active"
    INACTIVE = "inactive"


class AccountEmailChangeStatus(StrEnum):
    PENDING_VERIFICATION = "pending_verification"
    VERIFIED = "verified"
    APPROVED = "approved"
    REJECTED = "rejected"
    CANCELLED = "cancelled"
    REPLACED = "replaced"
    EXPIRED = "expired"


class Account(Base):
    __tablename__ = "accounts"

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=lambda: str(uuid4()))
    email: Mapped[str] = mapped_column(String(255), unique=True, index=True, nullable=False)
    phone: Mapped[str | None] = mapped_column(String(40), nullable=True)
    first_name: Mapped[str | None] = mapped_column(String(60), nullable=True)
    last_name: Mapped[str | None] = mapped_column(String(60), nullable=True)
    password_hash: Mapped[str] = mapped_column(String(255), nullable=False)
    role: Mapped[AccountRole] = mapped_column(
        Enum(AccountRole, name="account_role"), nullable=False
    )
    display_name: Mapped[str] = mapped_column(String(120), nullable=False)
    title: Mapped[str] = mapped_column(String(120), nullable=False)
    status: Mapped[AccountStatus] = mapped_column(
        Enum(AccountStatus, name="account_status"), nullable=False, default=AccountStatus.ACTIVE
    )
    is_protected_system_account: Mapped[bool] = mapped_column(
        Boolean, nullable=False, default=False
    )
    activated_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    password_changed_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True
    )
    token_invalid_before: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True
    )
    failed_login_attempts: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    locked_until: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    preferences_json: Mapped[str | None] = mapped_column(Text, nullable=True)
    # The profile logo or photo as an image data URL, up to about 2.8 MB. Deferred: the account
    # lookup behind every authenticated request never reads it; only responses that carry the
    # image load it (see accounts.service.auth_user).
    display_image_data_url: Mapped[str | None] = mapped_column(Text, nullable=True, deferred=True)
    # A short hash of the image, set with it, so lists can say which image without loading it.
    display_image_version: Mapped[str | None] = mapped_column(String(16), nullable=True)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), nullable=False
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), onupdate=func.now(), nullable=False
    )
    last_login_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    # The sign-in before the latest one, shown to the owner so an unexpected sign-in stands out.
    previous_login_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True
    )
    # Two-step verification (authenticator app). The seeds are random values the authenticator
    # key is derived from with the server secret (auth/secret_values.py); the key is never stored.
    totp_secret_seed: Mapped[str | None] = mapped_column(String(64), nullable=True)
    totp_pending_secret_seed: Mapped[str | None] = mapped_column(String(64), nullable=True)
    totp_enabled_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    # The last accepted code's time step: a code is accepted once (RFC 6238, section 5.2).
    totp_last_used_step: Mapped[int | None] = mapped_column(BigInteger, nullable=True)
    # A JSON list of keyed hashes of the unused one-time recovery codes.
    totp_recovery_code_hashes: Mapped[str | None] = mapped_column(Text, nullable=True)
    deactivated_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    deactivated_by_name: Mapped[str | None] = mapped_column(String(120), nullable=True)
    enterprise_profile: Mapped[EnterpriseProfile | None] = relationship(
        back_populates="account",
        cascade="all, delete-orphan",
        passive_deletes=True,
        single_parent=True,
        uselist=False,
        lazy="selectin",
    )


class EnterpriseProfile(Base):
    __tablename__ = "enterprise_profiles"

    account_id: Mapped[str] = mapped_column(
        String(36),
        ForeignKey(
            "accounts.id",
            name="fk_enterprise_profiles_account_id",
            ondelete="CASCADE",
        ),
        primary_key=True,
    )
    enterprise_id: Mapped[str] = mapped_column(String(120), unique=True, index=True, nullable=False)
    enterprise_name: Mapped[str] = mapped_column(String(120), nullable=False)
    attraction_code: Mapped[str] = mapped_column(String(3), nullable=False)
    attraction_description: Mapped[str | None] = mapped_column(String(120), nullable=True)
    manager_name: Mapped[str] = mapped_column(String(120), nullable=False)
    barangay: Mapped[str] = mapped_column(String(120), nullable=False)
    address: Mapped[str | None] = mapped_column(String(255), nullable=True)
    latitude: Mapped[float | None] = mapped_column(Float, nullable=True)
    longitude: Mapped[float | None] = mapped_column(Float, nullable=True)
    location_updated_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True
    )
    building_capacity: Mapped[int] = mapped_column(Integer, nullable=False, default=100)
    gateway_id: Mapped[str | None] = mapped_column(String(120), nullable=True)
    gateway_status: Mapped[str | None] = mapped_column(String(40), nullable=True)
    opening_hours_json: Mapped[str | None] = mapped_column(Text, nullable=True)
    last_check_in_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True
    )
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), nullable=False
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), onupdate=func.now(), nullable=False
    )
    account: Mapped[Account] = relationship(back_populates="enterprise_profile")


class EnterpriseClosure(Base):
    """Dates a place is temporarily closed, so it is never shown as offline then."""

    __tablename__ = "enterprise_closures"
    __table_args__ = (
        CheckConstraint("end_date >= start_date", name="ck_enterprise_closures_dates"),
    )

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=lambda: str(uuid4()))
    enterprise_profile_id: Mapped[str] = mapped_column(
        String(36),
        ForeignKey(
            "enterprise_profiles.account_id",
            name="fk_enterprise_closures_enterprise_profile_id",
            ondelete="CASCADE",
        ),
        index=True,
        nullable=False,
    )
    start_date: Mapped[date] = mapped_column(Date, nullable=False)
    end_date: Mapped[date] = mapped_column(Date, nullable=False)
    reason: Mapped[str | None] = mapped_column(String(160), nullable=True)
    created_by_name: Mapped[str] = mapped_column(String(120), nullable=False)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), nullable=False
    )


class AccountEmailChangeRequest(Base):
    __tablename__ = "account_email_change_requests"
    __table_args__ = (
        CheckConstraint(
            "status IN ('pending_verification', 'verified', 'approved', 'rejected', "
            "'cancelled', 'replaced', 'expired')",
            name="ck_account_email_change_status",
        ),
        Index(
            "uq_account_email_change_active_account",
            "account_id",
            unique=True,
            postgresql_where=text("status IN ('pending_verification', 'verified')"),
            sqlite_where=text("status IN ('pending_verification', 'verified')"),
        ),
        Index(
            "uq_account_email_change_active_email",
            "requested_email",
            unique=True,
            postgresql_where=text("status IN ('pending_verification', 'verified')"),
            sqlite_where=text("status IN ('pending_verification', 'verified')"),
        ),
    )

    id: Mapped[str] = mapped_column(String(64), primary_key=True)
    account_id: Mapped[str] = mapped_column(
        String(36),
        ForeignKey(
            "accounts.id", name="fk_account_email_change_requests_account_id", ondelete="CASCADE"
        ),
        index=True,
        nullable=False,
    )
    old_email: Mapped[str] = mapped_column(String(255), nullable=False)
    requested_email: Mapped[str] = mapped_column(String(255), index=True, nullable=False)
    token_hash: Mapped[str | None] = mapped_column(
        String(64), unique=True, index=True, nullable=True
    )
    status: Mapped[str] = mapped_column(
        String(30),
        index=True,
        nullable=False,
        default=AccountEmailChangeStatus.PENDING_VERIFICATION,
    )
    expires_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), index=True, nullable=False
    )
    requested_by_account_id: Mapped[str | None] = mapped_column(
        String(36),
        ForeignKey(
            "accounts.id",
            name="fk_account_email_change_requests_requested_by_account_id",
            ondelete="SET NULL",
        ),
        nullable=True,
    )
    requested_by_name: Mapped[str] = mapped_column(String(120), nullable=False)
    requested_by_role: Mapped[str] = mapped_column(String(40), nullable=False)
    verified_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    resolved_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    resolved_by_account_id: Mapped[str | None] = mapped_column(
        String(36),
        ForeignKey(
            "accounts.id",
            name="fk_account_email_change_requests_resolved_by_account_id",
            ondelete="SET NULL",
        ),
        nullable=True,
    )
    resolved_by_name: Mapped[str | None] = mapped_column(String(120), nullable=True)
    invalidated_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), index=True, nullable=True
    )
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), nullable=False
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), onupdate=func.now(), nullable=False
    )


class SystemConfiguration(Base):
    __tablename__ = "system_configuration"

    id: Mapped[str] = mapped_column(String(40), primary_key=True, default="default")
    values_json: Mapped[str] = mapped_column(Text, nullable=False, default="{}")
    updated_by: Mapped[str | None] = mapped_column(String(120), nullable=True)
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), onupdate=func.now(), nullable=False
    )
