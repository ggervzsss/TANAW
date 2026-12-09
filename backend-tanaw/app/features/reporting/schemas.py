from datetime import datetime
from typing import Annotated, Literal
from uuid import UUID

from pydantic import (
    BaseModel,
    Discriminator,
    Field,
    Tag,
    TypeAdapter,
    field_validator,
    model_validator,
)

from app.features.accounts.attractions import AttractionClassification
from app.features.reporting.counting import counting_metrics
from app.features.reporting.declaration import (
    REPORT_DECLARATIONS,
    SIGNATURE_IMAGE_MAX_BASE64,
    SIGNATURE_IMAGE_MAX_HEIGHT,
    SIGNATURE_IMAGE_MAX_WIDTH,
    SIGNATURE_IMAGE_MIN_HEIGHT,
    SIGNATURE_IMAGE_MIN_WIDTH,
    SIGNATURE_MAX_HEIGHT,
    SIGNATURE_MAX_STROKES,
    SIGNATURE_MAX_WIDTH,
    SIGNATURE_MIN_HEIGHT,
    SIGNATURE_MIN_WIDTH,
    signature_image_problem,
    signature_problem,
)
from app.features.reporting.periods import reporting_period_submission_error

REPORT_SUBMITTER_NAME_MAX_LENGTH = 120
# Each part of the name: the two with a space between them fit the 120-character full name.
REPORT_SUBMITTER_NAME_PART_MAX_LENGTH = 59
REPORT_SUBMITTER_POSITION_MAX_LENGTH = 80


def _collapse_spaces(value: object) -> object:
    """Trim the value and fold runs of spaces inside it, so a name reads the same everywhere."""
    return " ".join(value.split()) if isinstance(value, str) else value


class ReportSubmitterIngest(BaseModel):
    """The person the establishment names as responsible for the report.

    The desktop sends the first and last name separately, and TANAW writes the full name from
    them, first name first, so what Staff read is exactly what was typed. An upload from a
    desktop that still sends one full name is accepted as it is.
    """

    firstName: str | None = Field(
        default=None,
        min_length=1,
        max_length=REPORT_SUBMITTER_NAME_PART_MAX_LENGTH,
        description="First name (given name) of the person responsible for the report.",
    )
    lastName: str | None = Field(
        default=None,
        min_length=1,
        max_length=REPORT_SUBMITTER_NAME_PART_MAX_LENGTH,
        description="Last name (surname) of the person responsible for the report.",
    )
    name: str = Field(
        min_length=2,
        max_length=REPORT_SUBMITTER_NAME_MAX_LENGTH,
        description=(
            "Full name of the person responsible for the report; trimmed, not blank. Written by "
            "TANAW from firstName and lastName when they are sent."
        ),
    )

    @model_validator(mode="before")
    @classmethod
    def compose_name(cls, data: object) -> object:
        if not isinstance(data, dict):
            return data
        first = _collapse_spaces(data.get("firstName"))
        last = _collapse_spaces(data.get("lastName"))
        if not first and not last:
            return {**data, "firstName": None, "lastName": None}
        if not first or not last:
            raise ValueError("Give both the first name and the last name.")
        return {**data, "firstName": first, "lastName": last, "name": f"{first} {last}"}

    position: str | None = Field(
        default=None,
        max_length=REPORT_SUBMITTER_POSITION_MAX_LENGTH,
        description="Their position at the establishment, for example Front desk officer.",
    )

    @field_validator("name", mode="before")
    @classmethod
    def normalize_name(cls, value: object) -> object:
        return _collapse_spaces(value)

    @field_validator("position", mode="before")
    @classmethod
    def normalize_position(cls, value: object) -> object:
        value = _collapse_spaces(value)
        return value or None


class ReportDeclarationIngest(BaseModel):
    """The declaration of verification the person sending the report acknowledged. TANAW stores
    its own wording of the version; the upload carries only the version and the acknowledgment."""

    # Every version TANAW still has the wording of is accepted, so a desktop that has not yet
    # updated keeps sending reports after the wording changes.
    version: str = Field(
        description="The declaration version shown when the report was sent.",
        json_schema_extra={"enum": list(REPORT_DECLARATIONS)},
    )
    accepted: Literal[True] = Field(
        description="The person ticked the declaration. A report is refused without it."
    )

    @field_validator("version")
    @classmethod
    def known_version(cls, value: str) -> str:
        if value not in REPORT_DECLARATIONS:
            raise ValueError("TANAW does not know this declaration version.")
        return value


class ReportDrawnSignatureRecord(BaseModel):
    """A signature drawn in TANAW, as the strokes in a box of width x height units. It
    acknowledges the declaration; it is not a cryptographic digital signature."""

    kind: Literal["drawn"] = Field(default="drawn", description="Drawn in the send dialog.")
    width: int = Field(description="Width of the signature box, in the strokes' units.")
    height: int = Field(description="Height of the signature box, in the strokes' units.")
    strokes: list[list[tuple[int, int]]] = Field(
        description="Each stroke is the pen's path from touch to lift, as [x, y] points."
    )


class ReportImageSignatureRecord(BaseModel):
    """A signature the person uploaded as an image. The desktop app keeps only its ink, as a
    transparent PNG. Like a drawn one, it acknowledges the declaration; it is not a
    cryptographic digital signature."""

    kind: Literal["image"] = Field(description="Uploaded as an image of the signature.")
    width: int = Field(description="The image's width in pixels.")
    height: int = Field(description="The image's height in pixels.")
    mediaType: Literal["image/png"] = Field(description="Always a PNG of the ink alone.")
    data: str = Field(description="The PNG, base64 encoded.")


class ReportDrawnSignatureIngest(ReportDrawnSignatureRecord):
    width: int = Field(ge=SIGNATURE_MIN_WIDTH, le=SIGNATURE_MAX_WIDTH)
    height: int = Field(ge=SIGNATURE_MIN_HEIGHT, le=SIGNATURE_MAX_HEIGHT)
    strokes: list[list[tuple[int, int]]] = Field(min_length=1, max_length=SIGNATURE_MAX_STROKES)

    @model_validator(mode="after")
    def validate_signature(self) -> ReportDrawnSignatureIngest:
        problem = signature_problem(self.width, self.height, self.strokes)
        if problem:
            raise ValueError(problem)
        return self


class ReportImageSignatureIngest(ReportImageSignatureRecord):
    width: int = Field(ge=SIGNATURE_IMAGE_MIN_WIDTH, le=SIGNATURE_IMAGE_MAX_WIDTH)
    height: int = Field(ge=SIGNATURE_IMAGE_MIN_HEIGHT, le=SIGNATURE_IMAGE_MAX_HEIGHT)
    data: str = Field(min_length=8, max_length=SIGNATURE_IMAGE_MAX_BASE64)

    @model_validator(mode="after")
    def validate_image(self) -> ReportImageSignatureIngest:
        problem = signature_image_problem(self.data, self.width, self.height)
        if problem:
            raise ValueError(problem)
        return self


def _signature_kind(value: object) -> str:
    """Which kind of signature a value is; signatures stored before uploads existed were drawn."""
    kind = value.get("kind") if isinstance(value, dict) else getattr(value, "kind", None)
    return kind if kind in ("drawn", "image") else "drawn"


ReportSignatureRecord = Annotated[
    Annotated[ReportDrawnSignatureRecord, Tag("drawn")]
    | Annotated[ReportImageSignatureRecord, Tag("image")],
    Discriminator(_signature_kind),
]
ReportSignatureIngest = Annotated[
    Annotated[ReportDrawnSignatureIngest, Tag("drawn")]
    | Annotated[ReportImageSignatureIngest, Tag("image")],
    Discriminator(_signature_kind),
]
report_signature_record = TypeAdapter[ReportDrawnSignatureRecord | ReportImageSignatureRecord](
    ReportSignatureRecord
)


class DesktopReportSubmissionIngest(BaseModel):
    submissionId: UUID
    reportId: str = Field(min_length=3, max_length=80)
    period: str = Field(min_length=1, max_length=120)
    submittedAt: datetime
    entries: int | None = Field(ge=0)
    exits: int | None = Field(ge=0)
    peakOccupancy: int | None = Field(ge=0)
    uniqueCount: int = Field(ge=0)
    notes: str | None = Field(default=None, max_length=5000)
    syncStatus: str | None = Field(default=None, max_length=60)
    submittedBy: ReportSubmitterIngest = Field(
        description="The person responsible for the report. The sending account is taken from "
        "the session, not from this field."
    )
    declaration: ReportDeclarationIngest = Field(
        description="The declaration of verification the submitter acknowledged."
    )
    signature: ReportSignatureIngest = Field(
        description="The submitter's signature acknowledging the declaration: drawn in the "
        "send dialog, or an uploaded image of it."
    )
    payload: dict = Field(
        description="Frozen establishment counting snapshot, matching metrics, and demographic allocation."
    )

    @model_validator(mode="after")
    def validate_report_metrics(self) -> DesktopReportSubmissionIngest:
        period_submission_error = reporting_period_submission_error(self.period, self.submittedAt)
        if period_submission_error:
            raise ValueError(period_submission_error)
        expected = counting_metrics((self.payload or {}).get("counting"), self.period)
        if (self.entries, self.exits, self.peakOccupancy, self.uniqueCount) != expected:
            raise ValueError("Report metrics must match the frozen establishment snapshot.")
        metrics = (self.payload or {}).get("metrics")
        if metrics != dict(zip(("entries", "exits", "peak", "unique"), expected, strict=True)):
            raise ValueError("Payload metrics must match the frozen establishment snapshot.")
        demo = (self.payload or {}).get("demo")
        required_demo_fields = {
            "thisProvMale",
            "thisProvFemale",
            "otherProvMale",
            "otherProvFemale",
            "foreignMale",
            "foreignFemale",
            # This Province visitors whose sex was not recorded. Optional.
            "thisProvUnspecified",
        }
        if not isinstance(demo, dict):
            raise ValueError("Demographics are required.")
        demographic_total = 0
        for field in required_demo_fields:
            raw_value = str(demo.get(field, "")).strip()
            if raw_value == "":
                continue
            if not raw_value.isdigit():
                raise ValueError("Demographics values must be non-negative whole numbers.")
            demographic_total += int(raw_value)
        if demographic_total > self.uniqueCount:
            raise ValueError("Demographic totals cannot exceed the unique visitor count.")
        if demographic_total < self.uniqueCount:
            raise ValueError(
                "Demographic totals must match the unique visitor count before submission."
            )
        return self


ReportReviewStatus = Literal["Pending Review", "Ready to Consolidate", "Consolidated"]


class ReportStatusUpdate(BaseModel):
    status: ReportReviewStatus
    remarks: str | None = Field(default=None, max_length=2000)


class ReportDemographicsSummary(BaseModel):
    thisProvMale: int = Field(ge=0)
    thisProvFemale: int = Field(ge=0)
    thisProvUnspecified: int = Field(
        default=0,
        ge=0,
        description="This Province visitors whose sex was not recorded.",
    )
    otherProvMale: int = Field(ge=0)
    otherProvFemale: int = Field(ge=0)
    foreignMale: int = Field(ge=0)
    foreignFemale: int = Field(ge=0)
    thisCityMale: int | None = Field(
        default=None,
        ge=0,
        description="This City/Municipality share of thisProvMale; null when not recorded.",
    )
    thisCityFemale: int | None = Field(
        default=None,
        ge=0,
        description="This City/Municipality share of thisProvFemale; null when not recorded.",
    )
    thisCityUnspecified: int | None = Field(
        default=None,
        ge=0,
        description="This City/Municipality share of thisProvUnspecified; null when not recorded.",
    )


class ReportSubmitter(BaseModel):
    """The person a report names as responsible for it."""

    name: str = Field(description="The full name as the report gives it, first name first.")
    firstName: str | None = Field(
        default=None, description="First name; null for a report sent with one full name."
    )
    lastName: str | None = Field(
        default=None, description="Last name; null for a report sent with one full name."
    )
    position: str | None = None


class ReportSubmitterAccount(BaseModel):
    """The TANAW account that sent a report, as it was when the report arrived."""

    accountId: str
    email: str


class ReportDeclarationSummary(BaseModel):
    """That the submitter acknowledged the declaration, and when TANAW recorded it."""

    version: str
    acknowledgedAt: datetime = Field(
        description="When TANAW received the signed report: the server's clock, not the desktop's."
    )


class ReportDeclarationRecord(ReportDeclarationSummary):
    text: str = Field(description="The declaration's wording, as TANAW asked for it.")


class ReportStaffAction(BaseModel):
    """An LGU decision on a report: who made it, from the signed-in account, and when."""

    name: str = Field(description="The account's name when it acted.")
    role: str = Field(description="LGU Staff or Admin.")
    at: datetime


class IntakeReportSummary(BaseModel):
    id: str
    enterpriseId: str
    enterprise: str
    category: str
    attraction: AttractionClassification
    attractionDescription: str | None = None
    barangay: str
    month: str
    period: str
    submitted: str
    submittedAt: datetime
    status: ReportReviewStatus
    code: str
    remarks: str | None = None
    notes: str | None = None
    metrics: dict[str, int | str | None]
    payload: dict | None = None
    demographics: ReportDemographicsSummary | None = None
    submittedBy: ReportSubmitter | None = Field(
        default=None,
        description="The person responsible for the report; null when none was recorded.",
    )
    submittedByAccount: ReportSubmitterAccount | None = Field(
        default=None,
        description="The account that sent the report; null when none was recorded.",
    )
    receivedAt: datetime | None = Field(
        default=None, description="When TANAW received the report, by the server's clock."
    )
    declaration: ReportDeclarationSummary | None = Field(
        default=None,
        description="The acknowledged declaration; null for reports sent before TANAW asked.",
    )
    hasSignature: bool = Field(
        default=False, description="Whether the report carries the submitter's signature."
    )
    reviewedBy: ReportStaffAction | None = Field(
        default=None, description="Who accepted the report and when; null until accepted."
    )
    consolidatedBy: ReportStaffAction | None = Field(
        default=None,
        description=(
            "Who consolidated the report and when; null until consolidated, and for reports "
            "consolidated before TANAW recorded it."
        ),
    )


class ReportSubmissionVerification(BaseModel):
    """Everything an establishment provided to vouch for a report, with the LGU's decisions on it.
    Read only: nothing here can be changed once the report is sent."""

    id: str
    code: str
    enterprise: str
    period: str
    status: ReportReviewStatus
    submittedAt: datetime = Field(description="When the desktop app recorded the report.")
    receivedAt: datetime = Field(description="When TANAW received it, by the server's clock.")
    submittedBy: ReportSubmitter | None = None
    submittedByAccount: ReportSubmitterAccount | None = None
    notes: str | None = None
    declaration: ReportDeclarationRecord | None = None
    signature: ReportSignatureRecord | None = None
    signatureSha256: str | None = Field(
        default=None, description="SHA-256 of the stored signature, to detect later changes."
    )
    submissionSha256: str | None = Field(
        default=None,
        description=(
            "SHA-256 tying the declaration and signature to this exact report. An integrity "
            "fingerprint, not a digital signature."
        ),
    )
    recordIntact: bool | None = Field(
        default=None,
        description=(
            "Whether the report, declaration and signature still match submissionSha256; null "
            "for reports sent before TANAW recorded one."
        ),
    )
    reviewedBy: ReportStaffAction | None = None
    consolidatedBy: ReportStaffAction | None = None


class IntakeReportMonth(BaseModel):
    """A reporting month that has at least one enterprise report, for month pickers."""

    period: str = Field(
        description="The reporting month as reports name it, for example October 2026."
    )
    month: str = Field(description="The same month as YYYY-MM.")
    reportCount: int = Field(
        ge=1, description="Reports sent for the month, resubmissions included."
    )


FinalReportArchivedFromStatus = Literal["Draft", "Finalized"]
FinalReportStatus = Literal["Draft", "Finalized", "Archived"]
OperationalAlertUrgency = Literal["Normal", "Important", "Urgent"]


class FinalReportSourceSummary(BaseModel):
    id: str
    enterpriseProfileId: str
    enterprise: str
    attractionCode: str
    code: str
    unique: int
    entry: int | None
    exit: int | None
    counting: dict | None = None
    demographics: ReportDemographicsSummary | None = None
    submittedBy: ReportSubmitter | None = Field(
        default=None,
        description="The person the source report names as responsible; null when not recorded.",
    )
    submittedByAccount: ReportSubmitterAccount | None = Field(
        default=None,
        description="The account that sent the source report; null when not recorded.",
    )


class FinalReportSummary(BaseModel):
    id: str
    title: str
    period: str
    generatedOn: str
    generatedAt: datetime = Field(description="When the report was first generated.")
    updatedAt: datetime = Field(
        description="When the report last changed: reports added to a draft, finalized or archived."
    )
    preparedBy: str
    preparedRole: str
    status: FinalReportStatus = Field(
        description=(
            "Draft while some enterprises have not sent their report or some sent reports await "
            "review; Finalized once every expected enterprise's report is included."
        )
    )
    archivedFromStatus: FinalReportArchivedFromStatus | None = None
    totalEntry: int | None
    totalExit: int | None
    totalUnique: int
    enterpriseCount: int = Field(description="Enterprises whose reports are included.")
    enterpriseTotal: int = Field(
        description=(
            "Enterprises expected to report for the month when the report was last generated: the "
            "active enterprises plus any other enterprise that sent a report for the month."
        )
    )
    sources: list[FinalReportSourceSummary]


class FinalReportCreate(BaseModel):
    """Consolidates a month's accepted reports. With no consolidated report for the month yet, this
    creates one; with a Draft, it adds the given reports to it. The result is Finalized when every
    expected enterprise's report is included, and a Draft otherwise."""

    reportIds: list[str] = Field(
        default_factory=list,
        max_length=500,
        description="Accepted (Ready to Consolidate) reports to include; may be empty with period.",
    )
    preparedBy: str = Field(min_length=1, max_length=120)
    period: str | None = Field(
        default=None,
        min_length=1,
        max_length=120,
        description=(
            "The reporting month, for example October 2026. Required when reportIds is empty, to "
            "finalize a month's draft that has nothing new to add."
        ),
    )

    @model_validator(mode="after")
    def validate_reports_or_period(self) -> FinalReportCreate:
        if not self.reportIds and self.period is None:
            raise ValueError("Choose at least one accepted report or the reporting month.")
        return self

    @field_validator("reportIds")
    @classmethod
    def validate_unique_report_ids(cls, value: list[str]) -> list[str]:
        normalized_ids = [item.strip() for item in value if item.strip()]
        if len(normalized_ids) != len(value):
            raise ValueError("Report IDs cannot be blank.")
        if len(normalized_ids) != len(set(normalized_ids)):
            raise ValueError("Report IDs must be unique.")
        return normalized_ids


class FinalReportStatusUpdate(BaseModel):
    status: FinalReportStatus
