from __future__ import annotations

import base64
import binascii
import re
import struct
from calendar import month_abbr, month_name, monthrange
from datetime import date, datetime, timedelta
from typing import Annotated, Any, Literal
from uuid import UUID
from zoneinfo import ZoneInfo

from pydantic import (
    AwareDatetime,
    BaseModel,
    ConfigDict,
    Discriminator,
    Field,
    Tag,
    field_validator,
    model_validator,
)

REPORTING_TIME_ZONE = ZoneInfo("Asia/Manila")
REPORTING_PERIOD_MONTH_RE = re.compile(
    r"^(January|February|March|April|May|June|July|August|September|October|November|December)\s+(\d{4})$"
)
MONTH_INDEX_BY_LABEL = {str(month_name[index]).lower(): index for index in range(1, 13)}


class MetricsSummaryResponse(BaseModel):
    entries: int
    exits: int
    peak_occupancy: int
    current_occupancy: int
    unique_count: int
    estimated_unique_count: int = 0
    confirmed_unique_count: int = 0
    degraded_unique_count: int = 0
    pending_unique_entries: int = 0
    repeat_entry_count: int = 0
    occupancy_correction_delta: int = 0
    total_events: int
    unsubmitted_events: int
    unsynced_events: int
    first_event_at: str | None = None
    last_event_at: str | None = None
    period: str | None = None


class OccupancyCorrectionRequest(BaseModel):
    new_occupancy: int = Field(ge=0, le=100_000)
    reason: str = Field(min_length=3, max_length=500)
    actor_id: str | None = Field(default=None, max_length=160)
    actor_name: str | None = Field(default=None, max_length=160)


class OccupancyCorrectionResponse(BaseModel):
    correction_id: str
    enterprise_id: str | None = None
    camera_id: int | None = None
    old_occupancy: int
    new_occupancy: int
    delta: int
    reason: str
    actor_id: str | None = None
    actor_name: str | None = None
    recorded_at: str


class HourlyMetricsPoint(BaseModel):
    time: str
    occupancy: int
    entry: int
    exit: int
    unique: int


class HistoricalMetricsPoint(BaseModel):
    label: str
    visitors: int
    entries: int
    exits: int
    peak_occupancy: int
    current_occupancy: int


class MetricsHistoryResponse(BaseModel):
    hourly_density: list[HourlyMetricsPoint]
    historical: dict[str, list[HistoricalMetricsPoint]]


def reporting_period_submission_error(period: str, now: datetime | None = None) -> str | None:
    period_end = _reporting_period_end_date(period)
    if period_end is None:
        return "Reporting period must use the Month YYYY format, for example June 2026."

    reference_time = now or datetime.now(REPORTING_TIME_ZONE)
    if reference_time.tzinfo is None:
        reference_time = reference_time.replace(tzinfo=REPORTING_TIME_ZONE)
    submitted_date = reference_time.astimezone(REPORTING_TIME_ZONE).date()
    opens_on = period_end + timedelta(days=1)
    if submitted_date >= opens_on:
        return None

    return (
        f"Submission opens on {_format_period_date(opens_on)} after the "
        f"{month_name[period_end.month]} {period_end.year} reporting period closes."
    )


def one_report_per_month_error(period: str) -> str:
    """Why a second report for a reporting month is refused; matches the backend's wording."""
    return (
        f"A report for {period} has already been submitted. An enterprise sends one report "
        "per reporting month, and a submitted report cannot be replaced."
    )


def reporting_period_key(period: str) -> tuple[int, int] | None:
    period_end = _reporting_period_end_date(period)
    if period_end is None:
        return None
    return period_end.year, period_end.month


def _reporting_period_end_date(period: str) -> date | None:
    match = REPORTING_PERIOD_MONTH_RE.match(period.strip())
    if not match:
        return None
    month_label, year_label = match.groups()
    month = MONTH_INDEX_BY_LABEL.get(month_label.lower())
    if month is None:
        return None
    year = int(year_label)
    return date(year, month, monthrange(year, month)[1])


def _format_period_date(value: date) -> str:
    return f"{month_abbr[value.month]} {value.day}, {value.year}"


class ReportSubmissionMetrics(BaseModel):
    entries: int | None = Field(ge=0, le=100_000)
    exits: int | None = Field(ge=0, le=100_000)
    peak_occupancy: int | None = Field(ge=0, le=100_000)
    unique_count: int = Field(ge=0, le=100_000)


REPORT_SUBMITTER_NAME_MAX_LENGTH = 120
# Each part of the name: the two with a space between them fit the 120-character full name.
REPORT_SUBMITTER_NAME_PART_MAX_LENGTH = 59
REPORT_SUBMITTER_POSITION_MAX_LENGTH = 80


def _collapse_spaces(value: object) -> object:
    """Trim the value and fold runs of spaces inside it."""
    return " ".join(value.split()) if isinstance(value, str) else value


# The declaration of verification TANAW asks the person sending a report to acknowledge. TANAW
# keeps the wording on its server; a report carries the version shown and the signature.
REPORT_DECLARATION_VERSION = "2026-12"
SIGNATURE_MAX_POINTS = 6000
SIGNATURE_MIN_INK_SHARE = 0.15


class ReportDrawnSignature(BaseModel):
    """A signature drawn in the send dialog: the strokes in a box of width x height units.
    It acknowledges the declaration; it is not a cryptographic digital signature."""

    kind: Literal["drawn"] = "drawn"
    width: int = Field(ge=200, le=2000)
    height: int = Field(ge=60, le=1000)
    strokes: list[list[tuple[int, int]]] = Field(min_length=1, max_length=80)

    @model_validator(mode="after")
    def validate_strokes(self) -> ReportDrawnSignature:
        points = 0
        ink = 0.0
        for stroke in self.strokes:
            if not stroke:
                raise ValueError("A signature stroke cannot be empty.")
            for x, y in stroke:
                if not (0 <= x <= self.width and 0 <= y <= self.height):
                    raise ValueError("The signature must stay inside its box.")
            for (x1, y1), (x2, y2) in zip(stroke, stroke[1:], strict=False):
                ink += ((x2 - x1) ** 2 + (y2 - y1) ** 2) ** 0.5
            points += len(stroke)
        if points > SIGNATURE_MAX_POINTS:
            raise ValueError(f"A signature can have at most {SIGNATURE_MAX_POINTS} points.")
        if ink < self.width * SIGNATURE_MIN_INK_SHARE:
            raise ValueError("The signature is too short. Sign your name in the signature box.")
        return self


# An uploaded signature: the desktop app keeps only the ink of the chosen image, as a transparent
# PNG. TANAW checks the image in full when the report reaches it; the device checks it is a PNG of
# the stated size before saving it with the report.
SIGNATURE_IMAGE_MAX_BYTES = 400 * 1024
_PNG_MAGIC = bytes.fromhex("89504e470d0a1a0a")


class ReportImageSignature(BaseModel):
    """A signature uploaded as an image, kept as a transparent PNG of its ink. Like a drawn one,
    it acknowledges the declaration; it is not a cryptographic digital signature."""

    kind: Literal["image"]
    width: int = Field(ge=60, le=1600)
    height: int = Field(ge=20, le=800)
    mediaType: Literal["image/png"]
    data: str = Field(min_length=8, max_length=(SIGNATURE_IMAGE_MAX_BYTES + 2) // 3 * 4)

    @model_validator(mode="after")
    def validate_image(self) -> ReportImageSignature:
        try:
            raw = base64.b64decode(self.data, validate=True)
        except (binascii.Error, ValueError) as error:
            raise ValueError("The signature image could not be read.") from error
        if len(raw) > SIGNATURE_IMAGE_MAX_BYTES:
            raise ValueError("The signature image is too large.")
        if not raw.startswith(_PNG_MAGIC) or raw[12:16] != b"IHDR" or len(raw) < 33:
            raise ValueError("The signature image must be a PNG.")
        width, height = struct.unpack(">II", raw[16:24])
        if (width, height) != (self.width, self.height):
            raise ValueError("The signature image does not match its stated size.")
        return self


def _signature_kind(value: object) -> str:
    """Which kind of signature a value is; signatures saved before uploads existed were drawn."""
    kind = value.get("kind") if isinstance(value, dict) else getattr(value, "kind", None)
    return kind if kind in ("drawn", "image") else "drawn"


ReportSignature = Annotated[
    Annotated[ReportDrawnSignature, Tag("drawn")] | Annotated[ReportImageSignature, Tag("image")],
    Discriminator(_signature_kind),
]


class ReportVerification(BaseModel):
    """What the person sending the report vouched with: the declaration version they ticked and
    their signature. Saved with the report and sent to TANAW with it; never changed."""

    declaration_version: Literal["2026-12"]
    declaration_accepted: Literal[True]
    signature: ReportSignature


class ReportSubmissionRequest(BaseModel):
    request_id: UUID | None = None
    expected_snapshot_version: str | None = Field(default=None, pattern=r"^[a-f0-9]{64}$")
    report_id: str = Field(..., min_length=3, max_length=80)
    period: str = Field(min_length=1, max_length=120)
    notes: str | None = Field(default=None, max_length=5000)
    # The person responsible for the report, as typed when it was sent: the first and last name,
    # and the full name written from them, first name first. A request with only a full name
    # (from an older renderer) is kept as it is.
    submitted_by_first_name: str | None = Field(
        default=None, min_length=1, max_length=REPORT_SUBMITTER_NAME_PART_MAX_LENGTH
    )
    submitted_by_last_name: str | None = Field(
        default=None, min_length=1, max_length=REPORT_SUBMITTER_NAME_PART_MAX_LENGTH
    )
    submitted_by_name: str = Field(min_length=2, max_length=REPORT_SUBMITTER_NAME_MAX_LENGTH)
    submitted_by_position: str | None = Field(
        default=None, max_length=REPORT_SUBMITTER_POSITION_MAX_LENGTH
    )
    # The declaration the person acknowledged and their signature; a report needs both.
    verification: ReportVerification
    metrics: ReportSubmissionMetrics | None = None
    payload: dict | None = None

    @model_validator(mode="before")
    @classmethod
    def compose_submitted_by_name(cls, data: object) -> object:
        if not isinstance(data, dict):
            return data
        first = _collapse_spaces(data.get("submitted_by_first_name"))
        last = _collapse_spaces(data.get("submitted_by_last_name"))
        if not first and not last:
            return {**data, "submitted_by_first_name": None, "submitted_by_last_name": None}
        if not first or not last:
            raise ValueError("Give both the first name and the last name.")
        return {
            **data,
            "submitted_by_first_name": first,
            "submitted_by_last_name": last,
            "submitted_by_name": f"{first} {last}",
        }

    @field_validator("submitted_by_name", mode="before")
    @classmethod
    def normalize_submitted_by_name(cls, value: object) -> object:
        return _collapse_spaces(value)

    @field_validator("submitted_by_position", mode="before")
    @classmethod
    def normalize_submitted_by_position(cls, value: object) -> object:
        return _collapse_spaces(value) or None

    @model_validator(mode="after")
    def validate_demographics(self) -> ReportSubmissionRequest:
        period_submission_error = reporting_period_submission_error(self.period)
        if period_submission_error:
            raise ValueError(period_submission_error)
        demo = (self.payload or {}).get("demo")
        fields = (
            "thisProvMale",
            "thisProvFemale",
            "otherProvMale",
            "otherProvFemale",
            "foreignMale",
            "foreignFemale",
        )
        if not isinstance(demo, dict) or any(field not in demo for field in fields):
            raise ValueError("All demographics fields are required.")
        # This Province visitors whose sex was not recorded; optional.
        all_fields = (*fields, "thisProvUnspecified")
        demo = {
            field: "0" if demo.get(field) in (None, "") else demo[field] for field in all_fields
        }
        if any(not str(demo[field]).strip().isdigit() for field in all_fields):
            raise ValueError("Demographics values must be non-negative whole numbers.")
        assert self.payload is not None
        self.payload["demo"] = demo
        return self


class ReportCameraTotalResponse(BaseModel):
    camera_id: int | None = None
    camera_name: str | None = None
    entries: int
    exits: int
    peak_occupancy: int
    unique_count: int
    total_events: int


class ReportSubmissionResponse(BaseModel):
    report_id: str
    submission_id: str
    submitted_at: str
    sync_status: str
    period: str
    entries: int | None
    exits: int | None
    peak_occupancy: int | None
    unique_count: int
    payload: dict
    counting: dict
    submitted_by_name: str | None = None
    submitted_by_first_name: str | None = None
    submitted_by_last_name: str | None = None
    submitted_by_position: str | None = None
    verification: dict[str, Any] | None = None
    camera_breakdown: list[ReportCameraTotalResponse] = Field(default_factory=list)


class ReportDraftRequest(BaseModel):
    period: str = Field(..., min_length=1, max_length=120)
    report_id: str | None = Field(default=None, max_length=80)
    payload: dict = Field(default_factory=dict)


class ReportDraftResponse(ReportDraftRequest):
    draft_key: str
    updated_at: str


class ReportSubmissionRecordResponse(BaseModel):
    report_id: str
    submission_id: str
    period: str
    submitted_at: str
    entries: int | None
    exits: int | None
    peak_occupancy: int | None
    unique_count: int
    notes: str | None = None
    # Who the report names as responsible; null for a report saved before TANAW asked. The
    # first and last name are null for a report saved with one full name.
    submitted_by_name: str | None = None
    submitted_by_first_name: str | None = None
    submitted_by_last_name: str | None = None
    submitted_by_position: str | None = None
    # The declaration version acknowledged and the signature; null for reports saved before
    # TANAW asked for them.
    verification: dict[str, Any] | None = None
    payload: dict = Field(default_factory=dict)
    sync_status: str
    synced_at: str | None = None
    raw_purged_at: str | None = None
    # TANAW's reason for refusing the upload, when it gave one.
    rejection_reason: str | None = None
    # Set once a refused report is reopened to be fixed; it then stays saved as history.
    reopened_at: str | None = None
    camera_breakdown: list[ReportCameraTotalResponse] = Field(default_factory=list)


class ReportUploadRejectedRequest(BaseModel):
    reason: str | None = Field(default=None, max_length=2000)


class PendingReportPage(BaseModel):
    submissions: list[ReportSubmissionRecordResponse]
    next_after: str | None


class TelemetryWatermark(BaseModel):
    enterprise_id: str = Field(min_length=1)
    ledger_id: str = Field(min_length=1)
    # SQLite can assign ids larger than the renderer can round-trip as JSON numbers.
    event_id_through: str = Field(pattern=r"^(0|[1-9][0-9]{0,18})$")

    @field_validator("event_id_through")
    @classmethod
    def validate_event_id(cls, event_id: str) -> str:
        if int(event_id) > 2**63 - 1:
            raise ValueError("The event sequence exceeds the SQLite integer range.")
        return event_id


class TelemetrySnapshot(BaseModel):
    watermark: TelemetryWatermark
    summary: dict[str, Any]
    current_occupancy: int | None
    unsubmitted_events: int
    unsynced_events: int


class ReportRawDataPurgeResponse(BaseModel):
    report_id: str
    purged_events: int
    raw_purged_at: str | None = None


class SyncMarkResponse(BaseModel):
    updated: int


class LocalBackupDay(BaseModel):
    business_date: date
    finalized: bool
    metrics: dict[str, Any]


class LocalBackupDraft(BaseModel):
    draft_key: str = Field(min_length=1, max_length=120)
    period: str = Field(min_length=1, max_length=120)
    report_id: str | None = Field(default=None, max_length=120)
    payload: dict[str, Any]
    updated_at: str = Field(min_length=1, max_length=40)


class LocalBackupCameraTotal(BaseModel):
    camera_id: int | None = None
    camera_name: str | None = Field(default=None, max_length=120)
    entries: int = Field(ge=0)
    exits: int = Field(ge=0)
    peak_occupancy: int = Field(ge=0)
    unique_count: int = Field(ge=0)


class LocalBackupSubmission(BaseModel):
    """A submitted report still waiting to upload, with its original IDs."""

    report_id: str = Field(min_length=1, max_length=120)
    submission_id: str = Field(min_length=1, max_length=120)
    period: str = Field(min_length=1, max_length=40)
    submitted_at: str = Field(min_length=1, max_length=40)
    entries: int | None = Field(default=None, ge=0)
    exits: int | None = Field(default=None, ge=0)
    peak_occupancy: int | None = Field(default=None, ge=0)
    unique_count: int = Field(default=0, ge=0)
    notes: str | None = Field(default=None, max_length=4000)
    submitted_by_name: str | None = Field(default=None, max_length=REPORT_SUBMITTER_NAME_MAX_LENGTH)
    submitted_by_first_name: str | None = Field(
        default=None, max_length=REPORT_SUBMITTER_NAME_PART_MAX_LENGTH
    )
    submitted_by_last_name: str | None = Field(
        default=None, max_length=REPORT_SUBMITTER_NAME_PART_MAX_LENGTH
    )
    submitted_by_position: str | None = Field(
        default=None, max_length=REPORT_SUBMITTER_POSITION_MAX_LENGTH
    )
    verification: dict[str, Any] | None = None
    payload: dict[str, Any]
    camera_breakdown: list[LocalBackupCameraTotal] = Field(default_factory=list, max_length=32)


class LocalBackupState(BaseModel):
    """Whether this computer merged the server copy, and which server revision it saw last."""

    reconciled: bool
    server_revision: int | None


class LocalBackupPendingUpload(BaseModel):
    device_id: str = Field(min_length=1, max_length=120)
    base_revision: int | None = Field(ge=1)
    captured_at: str = Field(pattern=r"^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$")
    digest: str = Field(pattern=r"^[0-9a-f]{64}$")


class DoorwayCheckpoint(BaseModel):
    """Shared balance through the last doorway event included in the snapshot."""

    model_config = ConfigDict(extra="forbid", frozen=True)

    version: Literal[1]
    business_date: date
    balance: int = Field(ge=0, strict=True)
    through_at: AwareDatetime

    @model_validator(mode="after")
    def validate_business_date(self) -> DoorwayCheckpoint:
        if self.through_at.astimezone(REPORTING_TIME_ZONE).date() != self.business_date:
            raise ValueError("The doorway cutoff must fall on its business date.")
        return self


class LocalBackupResponse(BaseModel):
    """Unsubmitted report data and allowlisted camera settings for the server backup."""

    enterprise_id: str | None
    schema_version: Literal[2]
    state: LocalBackupState
    ledger_id: str
    pending_upload: LocalBackupPendingUpload | None
    doorway_checkpoint: DoorwayCheckpoint | None
    days: list[LocalBackupDay]
    drafts: list[LocalBackupDraft]
    submissions: list[LocalBackupSubmission]
    cameras: list[dict[str, Any]]


class LocalBackupRestoreRequest(BaseModel):
    enterprise_id: str = Field(min_length=1, max_length=160)
    # The ledger of the export the restore was decided from; another database refuses it.
    ledger_id: str = Field(pattern=r"^[0-9a-f]{32}$")
    expected_revision: int | None = Field(ge=1)
    server_revision: int = Field(ge=1)
    schema_version: Literal[1, 2] = 1
    doorway_checkpoint: DoorwayCheckpoint | None = None
    days: list[LocalBackupDay] = Field(default_factory=list, max_length=62)
    drafts: list[LocalBackupDraft] = Field(default_factory=list, max_length=12)
    submissions: list[LocalBackupSubmission] = Field(default_factory=list, max_length=12)
    cameras: list[dict[str, Any]] = Field(default_factory=list, max_length=32)

    @model_validator(mode="after")
    def validate_checkpoint_version(self) -> LocalBackupRestoreRequest:
        if self.schema_version == 1 and self.doorway_checkpoint is not None:
            raise ValueError("Doorway checkpoints require backup format 2.")
        if len({day.business_date for day in self.days}) != len(self.days):
            raise ValueError("Each backed-up day must appear once.")
        return self


class LocalBackupRestoreResponse(BaseModel):
    restored: bool
    days: int
    drafts: int
    submissions: int
    cameras: int
    custom_cameras: int


class LocalBackupLedgerRequest(BaseModel):
    enterprise_id: str = Field(min_length=1, max_length=160)
    ledger_id: str = Field(pattern=r"^[0-9a-f]{32}$")
    expected_revision: int | None = Field(ge=1)
    expected_pending_upload: LocalBackupPendingUpload | None


class LocalBackupPendingUploadRequest(LocalBackupLedgerRequest):
    pending_upload: LocalBackupPendingUpload | None


class LocalBackupRevisionRequest(LocalBackupLedgerRequest):
    server_revision: int | None = Field(ge=1)
