from __future__ import annotations

from datetime import datetime
from typing import TYPE_CHECKING
from uuid import uuid4

from sqlalchemy import (
    DateTime,
    ForeignKey,
    Index,
    Integer,
    Sequence,
    String,
    Text,
    UniqueConstraint,
    func,
    text,
)
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.db.session import Base

if TYPE_CHECKING:
    from app.features.accounts.models import EnterpriseProfile


class EnterpriseReportSubmission(Base):
    """An enterprise's monthly report. An enterprise sends one report per period, and a submitted
    report cannot be replaced."""

    __tablename__ = "enterprise_report_submissions"
    __table_args__ = (
        UniqueConstraint(
            "enterprise_profile_id",
            "report_id",
            name="uq_enterprise_report_submission",
        ),
        UniqueConstraint(
            "enterprise_profile_id",
            "period",
            name="uq_enterprise_report_period",
        ),
    )

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=lambda: str(uuid4()))
    report_id: Mapped[str] = mapped_column(String(80), index=True, nullable=False)
    enterprise_profile_id: Mapped[str] = mapped_column(
        String(36),
        ForeignKey(
            "enterprise_profiles.account_id",
            name="fk_enterprise_report_submissions_enterprise_profile_id",
            ondelete="RESTRICT",
        ),
        index=True,
        nullable=False,
    )
    enterprise_name: Mapped[str] = mapped_column(String(120), nullable=False)
    attraction_code: Mapped[str] = mapped_column(String(3), nullable=False)
    attraction_description: Mapped[str | None] = mapped_column(String(120), nullable=True)
    barangay: Mapped[str | None] = mapped_column(String(120), nullable=True)
    period: Mapped[str] = mapped_column(String(120), index=True, nullable=False)
    month: Mapped[str] = mapped_column(String(40), index=True, nullable=False)
    submitted_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), index=True, nullable=False
    )
    received_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), index=True, nullable=False
    )
    entries: Mapped[int | None] = mapped_column(Integer, nullable=True)
    exits: Mapped[int | None] = mapped_column(Integer, nullable=True)
    peak_occupancy: Mapped[int | None] = mapped_column(Integer, nullable=True)
    unique_count: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    status: Mapped[str] = mapped_column(String(40), nullable=False, default="Submitted")
    review_status: Mapped[str] = mapped_column(String(40), nullable=False, default="Pending Review")
    notes: Mapped[str | None] = mapped_column(Text, nullable=True)
    remarks: Mapped[str | None] = mapped_column(Text, nullable=True)
    sync_status: Mapped[str | None] = mapped_column(String(60), nullable=True)
    payload_json: Mapped[str | None] = mapped_column(Text, nullable=True)
    # The payload without its day-by-day detail (the counting snapshot and the daily origins),
    # written with payload_json so report lists never read or parse the full snapshot.
    payload_summary_json: Mapped[str | None] = mapped_column(Text, nullable=True)
    # The person the establishment named as responsible for the report, as typed on the desktop.
    # Null only for reports sent before TANAW asked for one; set once and never changed. The full
    # name is written from the first and last name, which are null for a report sent with one name.
    submitted_by_name: Mapped[str | None] = mapped_column(String(120), nullable=True)
    submitted_by_first_name: Mapped[str | None] = mapped_column(String(59), nullable=True)
    submitted_by_last_name: Mapped[str | None] = mapped_column(String(59), nullable=True)
    submitted_by_position: Mapped[str | None] = mapped_column(String(80), nullable=True)
    # The signed-in account that sent the report, taken from the session rather than the upload.
    # RESTRICT keeps the link: an account that sent a report cannot be deleted out from under it.
    submitted_by_account_id: Mapped[str | None] = mapped_column(
        String(36),
        ForeignKey(
            "accounts.id",
            name="fk_enterprise_report_submissions_submitted_by_account_id",
            ondelete="RESTRICT",
        ),
        index=True,
        nullable=True,
    )
    # The account's email when it sent the report, kept even if the account's email changes.
    submitted_by_account_email: Mapped[str | None] = mapped_column(String(255), nullable=True)
    # The declaration of verification the submitter acknowledged: TANAW's own wording of the
    # version, and when TANAW received the signed report (the server's clock). Null only for
    # reports sent before TANAW asked for it. The database refuses any change once set.
    declaration_version: Mapped[str | None] = mapped_column(String(20), nullable=True)
    declaration_text: Mapped[str | None] = mapped_column(Text, nullable=True)
    declaration_acknowledged_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True
    )
    # The submitter's handwritten signature, as the strokes they drew, acknowledging the
    # declaration. It is not a cryptographic signature; the SHA-256 values only let a later change
    # to the signed record be detected.
    signature_json: Mapped[dict[str, object] | None] = mapped_column(JSONB, nullable=True)
    signature_sha256: Mapped[str | None] = mapped_column(String(64), nullable=True)
    submission_sha256: Mapped[str | None] = mapped_column(String(64), nullable=True)
    # The LGU account that accepted the report, and when; taken from the session. Its name is kept
    # as it was, even if the account is renamed later. Set once.
    reviewed_by_account_id: Mapped[str | None] = mapped_column(
        String(36),
        ForeignKey(
            "accounts.id",
            name="fk_enterprise_report_submissions_reviewed_by_account_id",
            ondelete="RESTRICT",
        ),
        index=True,
        nullable=True,
    )
    reviewed_by_name: Mapped[str | None] = mapped_column(String(120), nullable=True)
    reviewed_by_role: Mapped[str | None] = mapped_column(String(40), nullable=True)
    reviewed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    # The LGU account that consolidated the report into the month's consolidated report, and when.
    # Null for reports consolidated before TANAW recorded it. Set once.
    consolidated_by_account_id: Mapped[str | None] = mapped_column(
        String(36),
        ForeignKey(
            "accounts.id",
            name="fk_enterprise_report_submissions_consolidated_by_account_id",
            ondelete="RESTRICT",
        ),
        index=True,
        nullable=True,
    )
    consolidated_by_name: Mapped[str | None] = mapped_column(String(120), nullable=True)
    consolidated_by_role: Mapped[str | None] = mapped_column(String(40), nullable=True)
    consolidated_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), onupdate=func.now(), nullable=False
    )
    enterprise_profile: Mapped[EnterpriseProfile] = relationship(lazy="joined")


class ReportSubmissionOperation(Base):
    __tablename__ = "report_submission_operations"
    __table_args__ = (
        UniqueConstraint(
            "enterprise_profile_id",
            "submission_id",
            name="uq_report_submission_operation_identity",
        ),
    )

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=lambda: str(uuid4()))
    enterprise_profile_id: Mapped[str] = mapped_column(
        String(36),
        ForeignKey(
            "enterprise_profiles.account_id",
            name="fk_report_submission_operations_enterprise_profile_id",
            ondelete="CASCADE",
        ),
        index=True,
        nullable=False,
    )
    submission_id: Mapped[str] = mapped_column(String(36), nullable=False)
    request_fingerprint: Mapped[str] = mapped_column(String(64), nullable=False)
    report_id: Mapped[str] = mapped_column(String(80), nullable=False)
    intake_report_id: Mapped[str | None] = mapped_column(
        String(36),
        ForeignKey(
            "enterprise_report_submissions.id",
            name="fk_report_submission_operations_intake_report_id",
            ondelete="CASCADE",
        ),
        index=True,
        nullable=True,
    )
    response_json: Mapped[dict[str, object] | None] = mapped_column(JSONB, nullable=True)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), nullable=False
    )
    completed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)


FINAL_REPORT_CODE_SEQUENCE = Sequence("final_report_code_sequence", start=1)


class FinalReport(Base):
    """A month's consolidated report (VAR 2M). It is a Draft while some enterprises have not sent
    their report or some sent reports still await review, and becomes Finalized once the month is
    complete. A month has at most one consolidated report that is not archived."""

    __tablename__ = "final_reports"
    __table_args__ = (
        Index(
            "uq_final_reports_open_period",
            "period",
            unique=True,
            postgresql_where=text("status <> 'Archived'"),
            sqlite_where=text("status <> 'Archived'"),
        ),
    )

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=lambda: str(uuid4()))
    report_code: Mapped[str] = mapped_column(String(80), unique=True, index=True, nullable=False)
    title: Mapped[str] = mapped_column(String(160), nullable=False)
    period: Mapped[str] = mapped_column(String(120), index=True, nullable=False)
    generated_on: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), index=True, nullable=False
    )
    prepared_by: Mapped[str] = mapped_column(String(120), nullable=False)
    prepared_role: Mapped[str] = mapped_column(
        String(120), nullable=False, default="Staff Processing Division"
    )
    status: Mapped[str] = mapped_column(String(40), nullable=False, default="Draft")
    archived_from_status: Mapped[str | None] = mapped_column(String(40), nullable=True)
    total_entry: Mapped[int | None] = mapped_column(Integer, nullable=True)
    total_exit: Mapped[int | None] = mapped_column(Integer, nullable=True)
    total_unique: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    enterprise_count: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    # Enterprises expected to report for the month when the report was last generated: the active
    # enterprises plus any other enterprise that sent a report for the month.
    enterprise_total: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), onupdate=func.now(), nullable=False
    )


class FinalReportSource(Base):
    __tablename__ = "final_report_sources"
    __table_args__ = (UniqueConstraint("intake_report_id", name="uq_final_report_source_intake"),)

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=lambda: str(uuid4()))
    final_report_id: Mapped[str] = mapped_column(
        String(36),
        ForeignKey(
            "final_reports.id",
            name="fk_final_report_sources_final_report_id",
            ondelete="CASCADE",
        ),
        index=True,
        nullable=False,
    )
    intake_report_id: Mapped[str] = mapped_column(
        String(36),
        ForeignKey(
            "enterprise_report_submissions.id",
            name="fk_final_report_sources_intake_report_id",
            ondelete="RESTRICT",
        ),
        index=True,
        nullable=False,
    )
    enterprise_profile_id: Mapped[str] = mapped_column(String(36), nullable=False)
    enterprise: Mapped[str] = mapped_column(String(120), nullable=False)
    attraction_code: Mapped[str] = mapped_column(String(3), nullable=False)
    code: Mapped[str] = mapped_column(String(80), nullable=False)
    unique_count: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    entries: Mapped[int | None] = mapped_column(Integer, nullable=True)
    exits: Mapped[int | None] = mapped_column(Integer, nullable=True)
    counting_json: Mapped[dict[str, object] | None] = mapped_column(JSONB, nullable=True)
    this_prov_male: Mapped[int | None] = mapped_column(Integer, nullable=True)
    this_prov_female: Mapped[int | None] = mapped_column(Integer, nullable=True)
    this_prov_unspecified: Mapped[int | None] = mapped_column(Integer, nullable=True)
    this_city_male: Mapped[int | None] = mapped_column(Integer, nullable=True)
    this_city_female: Mapped[int | None] = mapped_column(Integer, nullable=True)
    this_city_unspecified: Mapped[int | None] = mapped_column(Integer, nullable=True)
    other_prov_male: Mapped[int | None] = mapped_column(Integer, nullable=True)
    other_prov_female: Mapped[int | None] = mapped_column(Integer, nullable=True)
    foreign_male: Mapped[int | None] = mapped_column(Integer, nullable=True)
    foreign_female: Mapped[int | None] = mapped_column(Integer, nullable=True)
    # Who the source report names as submitted by, copied from it when it was consolidated.
    submitted_by_name: Mapped[str | None] = mapped_column(String(120), nullable=True)
    submitted_by_first_name: Mapped[str | None] = mapped_column(String(59), nullable=True)
    submitted_by_last_name: Mapped[str | None] = mapped_column(String(59), nullable=True)
    submitted_by_position: Mapped[str | None] = mapped_column(String(80), nullable=True)
    submitted_by_account_id: Mapped[str | None] = mapped_column(String(36), nullable=True)
    submitted_by_account_email: Mapped[str | None] = mapped_column(String(255), nullable=True)
    intake_report: Mapped[EnterpriseReportSubmission] = relationship(lazy="joined")
