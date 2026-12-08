"""A report names the person responsible for it, and TANAW never makes one up."""

import json
from datetime import UTC, datetime
from typing import Any, cast

import pytest
from pydantic import ValidationError

from app.features.reporting.final_reports import (
    final_report_source_snapshot,
    final_report_summary,
)
from app.features.reporting.idempotency import report_submission_fingerprint
from app.features.reporting.intake import (
    report_submission_log_metadata,
    report_submission_log_summary,
    to_intake_report_summary,
)
from app.features.reporting.models import (
    EnterpriseReportSubmission,
    FinalReport,
)
from app.features.reporting.schemas import (
    DesktopReportSubmissionIngest,
    IntakeReportSummary,
)
from tests.support.counting import REPORT_FIXTURES

FIXTURE = REPORT_FIXTURES / "entrance-exit-establishment-report.json"


def _body(submitted_by: Any = None, *, omit: bool = False) -> dict[str, Any]:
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
        "payload": saved["payload"],
    }
    if not omit:
        body["submittedBy"] = submitted_by
    return body


def test_ingest_requires_who_submitted_the_report() -> None:
    with pytest.raises(ValidationError, match="submittedBy"):
        DesktopReportSubmissionIngest.model_validate(_body(omit=True))
    with pytest.raises(ValidationError, match="submittedBy"):
        DesktopReportSubmissionIngest.model_validate(_body(None))
    with pytest.raises(ValidationError, match="name"):
        DesktopReportSubmissionIngest.model_validate(_body({"position": "Front desk officer"}))


@pytest.mark.parametrize("name", ["", "   ", "A", " B ", "\t\n"])
def test_blank_or_one_letter_names_are_refused(name: str) -> None:
    with pytest.raises(ValidationError, match="at least 2 characters"):
        DesktopReportSubmissionIngest.model_validate(_body({"name": name}))


def test_name_and_position_are_trimmed_and_capped() -> None:
    report = DesktopReportSubmissionIngest.model_validate(
        _body({"name": "  Ana   Liza  Reyes ", "position": "  Front   desk officer  "})
    )
    assert report.submittedBy.name == "Ana Liza Reyes"
    assert report.submittedBy.position == "Front desk officer"

    blank_position = DesktopReportSubmissionIngest.model_validate(
        _body({"name": "Ana Reyes", "position": "   "})
    )
    assert blank_position.submittedBy.position is None

    assert DesktopReportSubmissionIngest.model_validate(_body({"name": "N" * 120}))
    with pytest.raises(ValidationError, match="at most 120 characters"):
        DesktopReportSubmissionIngest.model_validate(_body({"name": "N" * 121}))
    with pytest.raises(ValidationError, match="at most 80 characters"):
        DesktopReportSubmissionIngest.model_validate(
            _body({"name": "Ana Reyes", "position": "P" * 81})
        )


def test_the_submitter_is_part_of_the_idempotency_fingerprint() -> None:
    first = DesktopReportSubmissionIngest.model_validate(_body({"name": "Ana Reyes"}))
    same = DesktopReportSubmissionIngest.model_validate(_body({"name": " Ana  Reyes "}))
    other = DesktopReportSubmissionIngest.model_validate(_body({"name": "Mark Bautista"}))
    assert report_submission_fingerprint(first) == report_submission_fingerprint(same)
    assert report_submission_fingerprint(first) != report_submission_fingerprint(other)


def _row(**submitter: str | None) -> EnterpriseReportSubmission:
    saved = json.loads(FIXTURE.read_text())
    return EnterpriseReportSubmission(
        id="intake-1",
        report_id=saved["report_id"],
        enterprise_profile_id="account-1",
        enterprise_name="Park",
        attraction_code="411",
        barangay="Nueva",
        period=saved["period"],
        month="June",
        submitted_at=datetime(2026, 7, 2, tzinfo=UTC),
        entries=None,
        exits=None,
        peak_occupancy=2,
        unique_count=2,
        review_status="Pending Review",
        payload_json=json.dumps(saved["payload"]),
        **submitter,
    )


def _summary(row: EnterpriseReportSubmission) -> IntakeReportSummary:
    # The enterprise profile is joined in the database; a stand-in carries its enterprise ID.
    cast(Any, row).enterprise_profile = type("Profile", (), {"enterprise_id": "ENT-1"})()
    return to_intake_report_summary(row)


def test_summary_exposes_the_recorded_submitter_and_account() -> None:
    summary = _summary(
        _row(
            submitted_by_name="Ana Reyes",
            submitted_by_position="Front desk officer",
            submitted_by_account_id="account-1",
            submitted_by_account_email="park@example.com",
        )
    )
    assert summary.submittedBy is not None
    assert summary.submittedBy.model_dump() == {
        "name": "Ana Reyes",
        "position": "Front desk officer",
    }
    assert summary.submittedByAccount is not None
    assert summary.submittedByAccount.model_dump() == {
        "accountId": "account-1",
        "email": "park@example.com",
    }
    assert report_submission_log_summary(summary).endswith(
        "Submitted by Ana Reyes (Front desk officer)."
    )
    assert report_submission_log_metadata(summary)["submittedBy"] == "Ana Reyes"


def test_reports_without_a_recorded_submitter_show_none() -> None:
    summary = _summary(_row())
    assert summary.submittedBy is None
    assert summary.submittedByAccount is None
    assert summary.model_dump(mode="json")["submittedBy"] is None
    assert "Submitted by" not in report_submission_log_summary(summary)
    assert "submittedBy" not in report_submission_log_metadata(summary)


def test_consolidated_sources_keep_the_submitter() -> None:
    row = _row(
        submitted_by_name="Ana Reyes",
        submitted_by_position=None,
        submitted_by_account_id="account-1",
        submitted_by_account_email="park@example.com",
    )
    source = final_report_source_snapshot("final-1", row)
    legacy = final_report_source_snapshot("final-1", _row())
    final = FinalReport(
        id="final-1",
        report_code="TANAW-FINAL-JUN-2026-0001",
        title="June 2026",
        period="June 2026",
        generated_on=datetime(2026, 7, 3, tzinfo=UTC),
        updated_at=datetime(2026, 7, 3, tzinfo=UTC),
        prepared_by="Staff",
        prepared_role="Staff Processing Division",
        status="Draft",
        total_unique=4,
        enterprise_count=2,
        enterprise_total=2,
    )
    first, second = final_report_summary(final, [source, legacy]).sources
    assert first.submittedBy is not None and first.submittedBy.name == "Ana Reyes"
    assert first.submittedBy.position is None
    assert first.submittedByAccount is not None
    assert first.submittedByAccount.email == "park@example.com"
    assert second.submittedBy is None and second.submittedByAccount is None
