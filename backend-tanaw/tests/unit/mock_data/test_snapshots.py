"""Generated monthly reports pass the same validation as a real desktop submission."""

import re
from datetime import datetime
from typing import Any
from uuid import UUID

import pytest

from app.features.mock_data.calendar import MANILA, Month, submission_time
from app.features.mock_data.catalog import ENTERPRISES_BY_KEY
from app.features.mock_data.daily import DayFigures
from app.features.mock_data.model import month_day_figures, origins_for
from app.features.mock_data.seeds import seeded_random
from app.features.mock_data.snapshots import (
    ReportPlan,
    audit_time,
    build_report_plan,
    counting_snapshot,
    desktop_report_id,
    monthly_demo,
    report_identifiers,
)
from app.features.reporting.counting import counting_metrics, snapshot_digest
from app.features.reporting.schemas import DesktopReportSubmissionIngest, ReportSubmitterIngest
from tests.support.declaration import declaration_ingest, signature_ingest
from tests.unit.mock_data.support import present

NOW = datetime(2026, 11, 30, 18, 0, tzinfo=MANILA)
ENTERPRISE_ID = "san_pedro_public_market_001@tanaw.sanpedro"
CASES = [
    ("balon", Month(2024, 1)),
    ("balon", Month(2026, 7)),
    ("tricias", Month(2025, 2)),
    ("hallow", Month(2024, 12)),
    ("market", Month(2026, 10)),
    ("pacita", Month(2025, 12)),
    ("riverside", Month(2026, 9)),
]
FORBIDDEN = re.compile(r"sample|mock|demo|dummy|fake|test", re.IGNORECASE)


def _plan(key: str, month: Month) -> ReportPlan:
    spec = ENTERPRISES_BY_KEY[key]
    sent = present(submission_time(key, month, NOW))
    return build_report_plan(spec, ENTERPRISE_ID, month, sent, NOW)


@pytest.mark.parametrize(("key", "month"), CASES)
def test_snapshot_passes_backend_counting_validation(key: str, month: Month) -> None:
    spec = ENTERPRISES_BY_KEY[key]
    days = month_day_figures(spec, month)
    snapshot = counting_snapshot(ENTERPRISE_ID, month, days)
    entries, exits, peak, unique = counting_metrics(snapshot, month.period)
    assert snapshot["snapshot_version"] == snapshot_digest(snapshot)
    assert unique == sum(day.unique for day in days)
    assert entries == sum(day.entries for day in days)
    assert exits == sum(day.exits for day in days)
    assert peak == max(day.peak for day in days)
    assert snapshot["male_count"] + snapshot["female_count"] == unique
    assert snapshot["from_at"].endswith("+00:00")
    assert snapshot["days_available"] == len(snapshot["days"]) == len(days)
    open_every_day = len(days) == month.day_count
    expected_state = "estimated" if open_every_day else "partial"
    assert snapshot["reconciliation_state"] == expected_state
    for record in snapshot["days"]:
        assert record["male_count"] + record["female_count"] == record["unique_count"]
        assert record["finalized"] is True
        assert record["sources"] == [item["camera_id"] for item in record["source_breakdown"]]
    merged = {item["camera_id"]: item for item in snapshot["source_breakdown"]}
    for camera in spec.cameras:
        assert merged[camera.id]["entries"] == sum(
            next((c.entries for c in day.cameras if c.camera_id == camera.id), 0) for day in days
        )


@pytest.mark.parametrize(("key", "month"), CASES)
def test_full_payload_is_accepted_as_a_desktop_submission(key: str, month: Month) -> None:
    plan = _plan(key, month)
    payload = plan.payload
    ingest = DesktopReportSubmissionIngest(
        submissionId=UUID(plan.submission_id),
        reportId=plan.report_id,
        period=plan.period,
        submittedAt=plan.submitted_at,
        entries=plan.entries,
        exits=plan.exits,
        peakOccupancy=plan.peak_occupancy,
        uniqueCount=plan.unique_count,
        notes=plan.notes,
        syncStatus="pending_cloud_sync",
        submittedBy=ReportSubmitterIngest(name="Ana Reyes", position="Front desk officer"),
        declaration=declaration_ingest(),
        signature=signature_ingest(),
        payload=payload,
    )
    assert ingest.uniqueCount == plan.unique_count
    assert sum(int(value) for value in payload["demo"].values()) == plan.unique_count
    assert set(payload["demo"]) == {
        "thisProvMale",
        "thisProvFemale",
        "otherProvMale",
        "otherProvFemale",
        "foreignMale",
        "foreignFemale",
        "thisProvUnspecified",
    }
    assert set(payload) == {
        "attractionCode",
        "attractionDescription",
        "auditTrail",
        "counting",
        "demo",
        "origins",
        "var1",
        "metrics",
        "notes",
        "period",
        "status",
        "localLedger",
    }
    assert payload["localLedger"] == {
        "cameraBreakdown": [],
        "syncStatus": "pending_cloud_sync",
        "syncedAt": None,
    }
    assert payload["auditTrail"][0]["action"] == "Report Submitted"
    assert len(payload["origins"]) == len(payload["counting"]["days"])
    assert plan.submitted_at < plan.received_at <= NOW
    assert re.fullmatch(r"REP-[0-9a-f]{8}-[0-9a-f]{3}", plan.report_id)
    assert _plan(key, month) == plan
    assert not any(FORBIDDEN.search(text) for text in _strings(payload))


def _strings(value: Any) -> list[str]:
    if isinstance(value, str):
        return [value]
    if isinstance(value, dict):
        return [text for item in value.values() for text in _strings(item)]
    if isinstance(value, list):
        return [text for item in value for text in _strings(item)]
    return []


def test_demo_matches_the_desktop_monthly_demo() -> None:
    spec = ENTERPRISES_BY_KEY["balon"]
    days = month_day_figures(spec, Month(2026, 6))
    origins = origins_for(spec, days)
    demo, var1 = monthly_demo(days, origins)
    unique = sum(day.unique for day in days)
    assert sum(int(value) for value in demo.values()) == unique
    city = int(var1["thisCityMale"]) + int(var1["thisCityFemale"])
    others = sum(
        origin[sex]
        for day in origins.values()
        for origin in day.values()
        for sex in ("male", "female")
    )
    assert city + others == unique
    assert int(demo["thisProvMale"]) >= int(var1["thisCityMale"])


def test_monthly_demo_worked_example() -> None:
    day = DayFigures(
        key="balon",
        day=Month(2026, 6).first_day,
        unique=10,
        male=4,
        female=6,
        entries=10,
        exits=10,
        repeats=0,
        peak=3,
        occupancy=0,
        cover_from=None,
        cover_to=None,
        first_event_at=None,
        last_event_at=None,
        cameras=(),
    )
    origins = {
        "2026-06-01": {
            "otherCity": {"male": 1, "female": 1},
            "otherProvince": {"male": 2, "female": 0},
            "foreign": {"male": 0, "female": 1},
        }
    }
    demo, var1 = monthly_demo([day], origins)
    # This City = 10 - 5 = 5; its male share = min(5, max(0, 4 - 3)) = 1.
    assert var1 == {"thisCityMale": "1", "thisCityFemale": "4", "thisCityUnspecified": "0"}
    assert demo == {
        "thisProvMale": "2",
        "thisProvFemale": "5",
        "otherProvMale": "2",
        "otherProvFemale": "0",
        "foreignMale": "0",
        "foreignFemale": "1",
        "thisProvUnspecified": "0",
    }


def test_report_ids_follow_the_desktop_format() -> None:
    first = desktop_report_id(seeded_random("x"))
    assert first == desktop_report_id(seeded_random("x"))
    assert re.fullmatch(r"REP-[0-9a-f]{8}-[0-9a-f]{3}", first)
    ids = {report_identifiers(ENTERPRISES_BY_KEY["balon"], Month(2025, m))[0] for m in range(1, 13)}
    assert len(ids) == 12


def test_audit_time_matches_the_desktop_renderer() -> None:
    assert audit_time(datetime(2026, 11, 3, 10, 5, tzinfo=MANILA)) == "Nov 3, 2026, 10:05 AM"
    assert audit_time(datetime(2026, 11, 3, 22, 5, tzinfo=MANILA)) == "Nov 3, 2026, 10:05 PM"
    assert audit_time(datetime(2026, 12, 9, 0, 7, tzinfo=MANILA)) == "Dec 9, 2026, 12:07 AM"


def test_reports_cannot_be_built_before_the_month_closes() -> None:
    with pytest.raises(ValueError):
        build_report_plan(ENTERPRISES_BY_KEY["balon"], ENTERPRISE_ID, Month(2026, 11), NOW, NOW)
