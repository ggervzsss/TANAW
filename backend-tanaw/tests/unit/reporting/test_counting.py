"""The same frozen desktop fixture is accepted and retained by Staff reporting."""

import json

import pytest
from pydantic import ValidationError

from app.features.reporting.counting import complete_sum, snapshot_digest
from app.features.reporting.final_reports import final_report_source_snapshot
from app.features.reporting.models import EnterpriseReportSubmission
from app.features.reporting.schemas import DesktopReportSubmissionIngest
from tests.support.counting import REPORT_FIXTURES
from tests.support.declaration import DECLARATION, SIGNATURE

FIXTURE = REPORT_FIXTURES / "entrance-exit-establishment-report.json"


def submission():
    saved = json.loads(FIXTURE.read_text())
    return dict(
        submissionId=saved["submission_id"],
        reportId=saved["report_id"],
        period=saved["period"],
        submittedAt=saved["submitted_at"],
        entries=saved["entries"],
        exits=saved["exits"],
        peakOccupancy=saved["peak_occupancy"],
        uniqueCount=saved["unique_count"],
        submittedBy={"name": "Ana Reyes", "position": None},
        declaration=DECLARATION,
        signature=SIGNATURE,
        payload=saved["payload"],
    )


def unmeasured_movement_submission():
    """A month in which no doorway movement was measured keeps entries and exits empty."""
    body = submission()
    snapshot = body["payload"]["counting"]
    snapshot["movement_state"] = "unavailable"
    snapshot["snapshot_version"] = snapshot_digest(snapshot)
    body.update(entries=None, exits=None)
    body["payload"]["metrics"].update(entries=None, exits=None)
    return body


def test_unmeasured_movement_snapshot_preserves_null_movement_and_one_total():
    report = DesktopReportSubmissionIngest.model_validate(unmeasured_movement_submission())
    assert report.entries is report.exits is None
    assert report.uniqueCount == 2
    assert report.peakOccupancy == 2
    source = EnterpriseReportSubmission(
        id="source-id",
        enterprise_profile_id="park-profile",
        attraction_code="411",
        enterprise_name="Park",
        report_id=report.reportId,
        entries=report.entries,
        exits=report.exits,
        unique_count=report.uniqueCount,
        payload_json=json.dumps(report.payload),
    )
    snapshot = final_report_source_snapshot("final-id", source)
    assert snapshot.unique_count == 2
    assert snapshot.attraction_code == "411"
    assert snapshot.enterprise_profile_id == "park-profile"
    assert snapshot.entries is snapshot.exits is None
    assert snapshot.counting_json == report.payload["counting"]
    assert snapshot.this_prov_male == snapshot.this_prov_female == 1


@pytest.mark.parametrize("change", ["hash", "metrics", "period", "payload_metrics"])
def test_mismatched_frozen_snapshot_is_rejected(change):
    body = submission()
    if change == "hash":
        body["payload"]["counting"]["unique_count"] = 20
    elif change == "metrics":
        body["entries"] = 0
    elif change == "period":
        body["period"] = "September 2026"
    else:
        body["payload"]["metrics"]["unique"] = 20
    with pytest.raises(ValidationError):
        DesktopReportSubmissionIngest.model_validate(body)


def test_month_visitor_total_and_legitimate_departures_are_not_clamped():
    body = submission()
    snapshot = body["payload"]["counting"]
    snapshot.update(entries=1, exits=4, movement_state="partial")
    snapshot["snapshot_version"] = snapshot_digest(snapshot)
    body.update(entries=1, exits=4)
    body["payload"]["metrics"].update(entries=1, exits=4)
    report = DesktopReportSubmissionIngest.model_validate(body)
    assert report.exits == 4
    assert complete_sum([1, 3]) == 4
    assert complete_sum([0, 0]) == 0
    assert complete_sum([5, None]) is None


def test_report_ingest_requires_a_versioned_establishment_snapshot():
    body = submission()
    del body["payload"]["counting"]
    with pytest.raises(ValidationError, match="counting snapshot is required"):
        DesktopReportSubmissionIngest.model_validate(body)


def test_actual_doorway_snapshot_keeps_one_baseline_and_more_departures():
    saved = json.loads(FIXTURE.read_text())
    report = DesktopReportSubmissionIngest.model_validate(
        dict(
            submissionId=saved["submission_id"],
            reportId=saved["report_id"],
            period=saved["period"],
            submittedAt=saved["submitted_at"],
            entries=saved["entries"],
            exits=saved["exits"],
            peakOccupancy=saved["peak_occupancy"],
            uniqueCount=saved["unique_count"],
            submittedBy={"name": "Ana Reyes", "position": None},
            declaration=DECLARATION,
            signature=SIGNATURE,
            payload=saved["payload"],
        )
    )
    assert report.uniqueCount == 2
    assert report.entries == 3
    assert report.exits == 4


def test_snapshot_male_and_female_split_the_unique_visitors():
    snapshot = submission()["payload"]["counting"]
    assert snapshot["policy_version"] == 3
    assert snapshot["male_count"] + snapshot["female_count"] == snapshot["unique_count"]
    DesktopReportSubmissionIngest.model_validate(submission())


@pytest.mark.parametrize(
    "where,change",
    [
        ("period", {"female_count": 2}),
        ("period", {"male_count": -1, "female_count": 3}),
        ("period", {"male_count": True}),
        ("day", {"female_count": 9}),
        ("snapshot", {"policy_version": 2}),
    ],
)
def test_inconsistent_male_and_female_counts_are_rejected(where, change):
    body = submission()
    snapshot = body["payload"]["counting"]
    target = (
        next(day for day in snapshot["days"] if day["unique_count"]) if where == "day" else snapshot
    )
    target.update(change)
    snapshot["snapshot_version"] = snapshot_digest(snapshot)
    with pytest.raises(ValidationError):
        DesktopReportSubmissionIngest.model_validate(body)


def test_unavailable_estimation_has_no_male_or_female_counts():
    body = submission()
    snapshot = body["payload"]["counting"]
    for values in (snapshot, *snapshot["days"]):
        values.update(male_count=None, female_count=None, sex_estimation_state="unavailable")
    snapshot["snapshot_version"] = snapshot_digest(snapshot)
    DesktopReportSubmissionIngest.model_validate(body)
