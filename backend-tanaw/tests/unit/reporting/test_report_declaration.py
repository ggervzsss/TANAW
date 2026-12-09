"""A report carries the declaration its submitter acknowledged and their handwritten signature.

TANAW stores its own wording of the declaration, dates it by its own clock, and keeps fingerprints
that show whether the signed record changed. Nothing here is a cryptographic digital signature.
"""

import base64
import json
import struct
import zlib
from copy import deepcopy
from datetime import UTC, datetime
from typing import Any, cast

import pytest
from pydantic import ValidationError

from app.features.reporting.declaration import (
    REPORT_DECLARATION_VERSION,
    REPORT_DECLARATIONS,
    png_visible_pixels,
    signature_ink_length,
)
from app.features.reporting.idempotency import report_submission_fingerprint
from app.features.reporting.intake import (
    report_record_intact,
    report_verification,
    signed_declaration_columns,
    stored_report_payload,
    to_intake_report_summary,
)
from app.features.reporting.models import EnterpriseReportSubmission
from app.features.reporting.schemas import DesktopReportSubmissionIngest
from tests.support.counting import REPORT_FIXTURES
from tests.support.declaration import DECLARATION, SIGNATURE, image_signature, png_bytes

FIXTURE = REPORT_FIXTURES / "entrance-exit-establishment-report.json"
RECEIVED = datetime(2026, 7, 2, 1, 30, tzinfo=UTC)
DECLARATION_TEXT = (
    "I hereby certify that I am the person responsible for submitting this report on behalf of "
    "the enterprise. I confirm that I have thoroughly reviewed and verified the information "
    "contained in this report and that, to the best of my knowledge, the submitted information "
    "is accurate and complete."
)


def _body(**changes: Any) -> dict[str, Any]:
    saved = json.loads(FIXTURE.read_text())
    body: dict[str, Any] = {
        "submissionId": saved["submission_id"],
        "reportId": saved["report_id"],
        "period": saved["period"],
        "submittedAt": saved["submitted_at"],
        "entries": saved["entries"],
        "exits": saved["exits"],
        "peakOccupancy": saved["peak_occupancy"],
        "uniqueCount": saved["unique_count"],
        "submittedBy": {"name": "Ana Reyes", "position": "Front desk officer"},
        "declaration": deepcopy(DECLARATION),
        "signature": deepcopy(SIGNATURE),
        "payload": saved["payload"],
    }
    body.update(changes)
    return body


def _signed_row(**overrides: Any) -> EnterpriseReportSubmission:
    request = DesktopReportSubmissionIngest.model_validate(_body())
    payload_json, summary_json = stored_report_payload(request.payload, "411", None)
    row = EnterpriseReportSubmission(
        id="intake-1",
        report_id=request.reportId,
        enterprise_profile_id="account-1",
        enterprise_name="Park",
        attraction_code="411",
        barangay="Nueva",
        period=request.period,
        month="June",
        submitted_at=request.submittedAt,
        entries=request.entries,
        exits=request.exits,
        peak_occupancy=request.peakOccupancy,
        unique_count=request.uniqueCount,
        review_status="Pending Review",
        submitted_by_name=request.submittedBy.name,
        submitted_by_position=request.submittedBy.position,
        submitted_by_account_id="account-1",
        submitted_by_account_email="park@example.com",
        payload_json=payload_json,
        payload_summary_json=summary_json,
        **signed_declaration_columns(
            request,
            payload_json=payload_json,
            account_id="account-1",
            account_email="park@example.com",
            received_at=RECEIVED,
        ),
    )
    for key, value in overrides.items():
        setattr(row, key, value)
    cast(Any, row).enterprise_profile = type("Profile", (), {"enterprise_id": "ENT-1"})()
    return row


def test_the_declaration_wording_is_the_one_staff_asked_for() -> None:
    assert REPORT_DECLARATIONS[REPORT_DECLARATION_VERSION] == DECLARATION_TEXT


@pytest.mark.parametrize(
    ("change", "field"),
    [
        ({"declaration": None}, "declaration"),
        ({"declaration": {"version": REPORT_DECLARATION_VERSION, "accepted": False}}, "accepted"),
        ({"declaration": {"version": "2020-01", "accepted": True}}, "version"),
        ({"signature": None}, "signature"),
    ],
)
def test_a_report_needs_the_acknowledged_declaration_and_a_signature(
    change: dict[str, Any], field: str
) -> None:
    with pytest.raises(ValidationError, match=field):
        DesktopReportSubmissionIngest.model_validate(_body(**change))


@pytest.mark.parametrize(
    ("strokes", "message"),
    [
        ([], "at least 1 item"),
        ([[[10, 10]]], "too short"),
        ([[[10, 10], [30, 12]]], "too short"),
        ([[[10, 10], [700, 12]]], "inside its box"),
        ([[[10, -1], [300, 12]]], "inside its box"),
        ([[]], "cannot be empty"),
        ([[[10, 10], [300, 10]]] * 81, "at most 80"),
    ],
)
def test_a_signature_is_more_than_a_dot_and_stays_in_its_box(
    strokes: list[Any], message: str
) -> None:
    signature = {"width": 600, "height": 180, "strokes": strokes}
    with pytest.raises(ValidationError, match=message):
        DesktopReportSubmissionIngest.model_validate(_body(signature=signature))


def test_the_signature_box_has_sensible_bounds() -> None:
    for width, height in ((50, 180), (600, 10), (5000, 180)):
        signature = {**SIGNATURE, "width": width, "height": height}
        with pytest.raises(ValidationError):
            DesktopReportSubmissionIngest.model_validate(_body(signature=signature))


def test_ink_length_adds_every_stroke() -> None:
    assert signature_ink_length([[[0, 0], [3, 4]], [[10, 10], [10, 20]]]) == 15


def test_the_signature_and_declaration_are_part_of_the_idempotency_fingerprint() -> None:
    first = DesktopReportSubmissionIngest.model_validate(_body())
    moved = deepcopy(SIGNATURE)
    moved["strokes"][0][0] = [41, 120]
    other = DesktopReportSubmissionIngest.model_validate(_body(signature=moved))
    assert report_submission_fingerprint(first) != report_submission_fingerprint(other)


def test_tanaw_stores_its_own_wording_and_dates_the_declaration_by_its_clock() -> None:
    row = _signed_row()
    assert row.declaration_text == DECLARATION_TEXT
    assert row.declaration_version == REPORT_DECLARATION_VERSION
    assert row.received_at == row.declaration_acknowledged_at == RECEIVED
    # A drawn signature is stored as drawn, so it reads back the same way an upload does.
    assert row.signature_json == {"kind": "drawn", **SIGNATURE}
    assert row.signature_sha256 is not None and len(row.signature_sha256) == 64
    assert row.submission_sha256 is not None and len(row.submission_sha256) == 64


def test_lists_say_a_report_is_signed_without_carrying_the_signature() -> None:
    summary = to_intake_report_summary(_signed_row()).model_dump(mode="json")
    assert summary["hasSignature"] is True
    assert summary["declaration"] == {
        "version": REPORT_DECLARATION_VERSION,
        "acknowledgedAt": "2026-07-02T01:30:00Z",
    }
    assert summary["receivedAt"] == "2026-07-02T01:30:00Z"
    assert "signature" not in summary
    assert summary["reviewedBy"] is None and summary["consolidatedBy"] is None


def test_the_verification_record_carries_everything_the_submitter_signed() -> None:
    verification = report_verification(_signed_row())
    assert verification.submittedBy is not None
    assert verification.submittedBy.name == "Ana Reyes"
    assert verification.declaration is not None
    assert verification.declaration.text == DECLARATION_TEXT
    assert verification.signature is not None
    assert verification.signature.model_dump(mode="json") == {"kind": "drawn", **SIGNATURE}
    assert verification.receivedAt == RECEIVED
    assert verification.recordIntact is True


@pytest.mark.parametrize(
    "change",
    [
        {"payload_json": "{}"},
        {"submitted_by_name": "Someone Else"},
        {"declaration_text": "I confirm nothing."},
        {"signature_json": {"kind": "drawn", **SIGNATURE, "strokes": SIGNATURE["strokes"][:2]}},
        {"report_id": "REP-OTHER"},
        # Consolidation reads the figures from these columns, not from the payload.
        {"entries": 1},
        {"exits": 1},
        {"peak_occupancy": 1},
        {"unique_count": 1},
        {"notes": "Added later."},
        {"submitted_by_account_email": "someone@example.com"},
        {"submitted_at": datetime(2026, 1, 1, tzinfo=UTC)},
        {"declaration_acknowledged_at": datetime(2026, 1, 1, tzinfo=UTC)},
    ],
)
def test_a_changed_signed_record_no_longer_matches_its_fingerprint(change: dict[str, Any]) -> None:
    assert report_record_intact(_signed_row(**change)) is False


def test_reports_sent_before_the_declaration_read_as_not_recorded() -> None:
    row = _signed_row(
        declaration_version=None,
        declaration_text=None,
        declaration_acknowledged_at=None,
        signature_json=None,
        signature_sha256=None,
        submission_sha256=None,
    )
    summary = to_intake_report_summary(row)
    assert summary.declaration is None and summary.hasSignature is False
    verification = report_verification(row)
    assert verification.declaration is None and verification.signature is None
    assert verification.recordIntact is None


def test_accepting_and_consolidating_record_who_and_when() -> None:
    accepted_at = datetime(2026, 7, 3, 2, 0, tzinfo=UTC)
    consolidated_at = datetime(2026, 7, 5, 3, 0, tzinfo=UTC)
    row = _signed_row(
        review_status="Consolidated",
        reviewed_by_account_id="staff-1",
        reviewed_by_name="Maria Santos",
        reviewed_by_role="LGU Staff",
        reviewed_at=accepted_at,
        consolidated_by_account_id="staff-2",
        consolidated_by_name="Jose Cruz",
        consolidated_by_role="Admin",
        consolidated_at=consolidated_at,
    )
    summary = to_intake_report_summary(row)
    assert summary.reviewedBy is not None and summary.consolidatedBy is not None
    assert (summary.reviewedBy.name, summary.reviewedBy.role) == ("Maria Santos", "LGU Staff")
    assert summary.reviewedBy.at == accepted_at
    assert (summary.consolidatedBy.name, summary.consolidatedBy.role) == ("Jose Cruz", "Admin")
    assert summary.consolidatedBy.at == consolidated_at
    # Staff account ids stay on the server; an establishment sees names, roles and times.
    dumped = summary.model_dump(mode="json")
    assert "staff-1" not in json.dumps(dumped) and "staff-2" not in json.dumps(dumped)


def test_an_uploaded_signature_image_is_accepted_and_stored_as_sent() -> None:
    signature = image_signature()
    request = DesktopReportSubmissionIngest.model_validate(_body(signature=signature))
    assert request.signature.kind == "image"
    payload_json, _ = stored_report_payload(request.payload, "411", None)
    columns = signed_declaration_columns(
        request,
        payload_json=payload_json,
        account_id="account-1",
        account_email="park@example.com",
        received_at=RECEIVED,
    )
    assert columns["signature_json"] == signature
    row = _signed_row(**columns)
    verification = report_verification(row)
    assert verification.signature is not None
    assert verification.signature.model_dump(mode="json") == signature
    assert verification.recordIntact is True
    # Swapping the image afterwards breaks the fingerprint, as for a drawn signature.
    swapped = image_signature(240, 80, extra_chunks=((b"pHYs", bytes(9)),))
    assert report_record_intact(_signed_row(**{**columns, "signature_json": swapped})) is False


def test_a_signature_stored_before_uploads_existed_still_reads_as_drawn() -> None:
    row = _signed_row(signature_json=dict(SIGNATURE))
    verification = report_verification(row)
    assert verification.signature is not None
    assert verification.signature.kind == "drawn"


def _png_b64(data: bytes) -> str:
    return base64.b64encode(data).decode("ascii")


@pytest.mark.parametrize(
    ("change", "message"),
    [
        ({"data": "not base64!"}, "could not be read"),
        ({"data": _png_b64(b"GIF89a" + bytes(40))}, "must be a PNG"),
        ({"width": 241}, "does not match its stated size"),
        ({"data": _png_b64(png_bytes(color_type=2))}, "transparent PNG"),
        (
            {"data": _png_b64(png_bytes(extra_chunks=((b"tEXt", b"Comment\x00hidden"),)))},
            "does not accept",
        ),
        (
            {
                "data": _png_b64(
                    png_bytes(extra_chunks=((b"iCCP", b"profile\x00\x00" + bytes(9000)),))
                )
            },
            "does not accept",
        ),
        ({"data": _png_b64(png_bytes(blank=True))}, "blank"),
        ({"data": _png_b64(png_bytes(blank=True, row_filter=4))}, "blank"),
        ({"data": _png_b64(png_bytes(row_filter=5))}, "damaged"),
        ({"data": _png_b64(png_bytes()[:-20])}, "damaged"),
        ({"data": _png_b64(png_bytes()[:40] + b"\xff" + png_bytes()[41:])}, "damaged"),
        ({"mediaType": "image/jpeg"}, "image/png"),
        ({"width": 30}, "greater than or equal to 60"),
        ({"data": "A" * 600_000}, "at most"),
    ],
)
def test_an_uploaded_signature_must_be_a_clean_transparent_png(
    change: dict[str, Any], message: str
) -> None:
    signature = {**image_signature(), **change}
    with pytest.raises(ValidationError, match=message):
        DesktopReportSubmissionIngest.model_validate(_body(signature=signature))


@pytest.mark.parametrize("row_filter", [0, 1, 2, 3, 4])
def test_an_uploaded_signature_is_read_whatever_filter_its_rows_use(row_filter: int) -> None:
    signature = {**image_signature(), "data": _png_b64(png_bytes(row_filter=row_filter))}
    assert DesktopReportSubmissionIngest.model_validate(_body(signature=signature))
    blank = {**image_signature(), "data": _png_b64(png_bytes(blank=True, row_filter=row_filter))}
    with pytest.raises(ValidationError, match="blank"):
        DesktopReportSubmissionIngest.model_validate(_body(signature=blank))


@pytest.mark.parametrize("row_filter", [0, 1, 2, 3, 4])
def test_visible_pixels_are_counted_exactly_whatever_the_row_filter(row_filter: int) -> None:
    width, height = 120, 40
    ink = sum(abs(x * height // width - y) <= 2 for y in range(height) for x in range(width))
    png = png_bytes(width, height, row_filter=row_filter)
    idat_at = png.index(b"IDAT")
    (length,) = struct.unpack(">I", png[idat_at - 4 : idat_at])
    pixels = zlib.decompress(png[idat_at + 4 : idat_at + 4 + length])
    assert png_visible_pixels(pixels, width, height, needed=width * height) == ink
    assert png_visible_pixels(pixels, width, height, needed=10) >= 10
