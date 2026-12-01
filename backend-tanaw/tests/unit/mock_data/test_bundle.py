"""The desktop ledger bundle follows the cross-project contract."""

import json
from datetime import date, datetime, timedelta

from app.features.mock_data.bundle import BUNDLE_FORMAT, build_desktop_bundle, draft_months
from app.features.mock_data.calendar import (
    MANILA,
    Month,
    desktop_submitted_months,
    submission_time,
)
from app.features.mock_data.catalog import DESKTOP_ENTERPRISE
from app.features.mock_data.model import day_figures
from app.features.mock_data.snapshots import ReportPlan, build_report_plan
from tests.unit.mock_data.support import present

ENTERPRISE_ID = "lolo_uweng_pilgrim_church_001@tanaw.sanpedro"


def _plans(now: datetime, months: list[Month]) -> list[ReportPlan]:
    return [
        build_report_plan(
            DESKTOP_ENTERPRISE,
            ENTERPRISE_ID,
            month,
            present(submission_time(DESKTOP_ENTERPRISE.key, month, now)),
            now,
        )
        for month in months
    ]


def _drafted_days(bundle: dict) -> dict[str, set[str]]:
    return {draft["period"]: set(draft["origins"]) for draft in bundle["drafts"]}


def test_bundle_for_a_run_on_the_thirtieth() -> None:
    now = datetime(2026, 11, 30, 18, 0, tzinfo=MANILA)
    plans = _plans(now, desktop_submitted_months(now)[-2:])
    bundle = build_desktop_bundle(now=now, enterprise_id=ENTERPRISE_ID, reports=plans)
    assert bundle["format"] == BUNDLE_FORMAT
    assert bundle["now"] == "2026-11-30T18:00:00+08:00"
    assert bundle["generatedAt"] == "2026-11-30T10:00:00+00:00"
    assert bundle["enterpriseId"] == ENTERPRISE_ID
    assert [camera["name"] for camera in bundle["cameras"]] == ["Front Entrance", "Garden Shrine"]
    assert bundle["cameras"][0] == {
        "id": 1,
        "name": "Front Entrance",
        "zone": "Front Entrance",
        "mode": "entrance_exit",
        "brand": "tapo",
        "host": "192.168.0.31",
        "stream": "stream1",
    }
    assert bundle["cameras"][1]["mode"] == "open_space"

    days = bundle["days"]
    # Garden Shrine sees a share of each day's visitors once, inside their first visit.
    for day in days:
        visits = {visit["visitor"]: visit for visit in day["visits"] if not visit["repeat"]}
        seen = [sighting["visitor"] for sighting in day["sightings"]]
        assert len(seen) == len(set(seen)) and set(seen) <= set(visits)
        assert all(sighting["camera"] == 2 for sighting in day["sightings"])
        for sighting in day["sightings"]:
            visit = visits[sighting["visitor"]]
            assert visit["in"] < sighting["at"] and (
                visit["out"] is None or sighting["at"] < visit["out"]
            )
    share = sum(len(day["sightings"]) for day in days) / sum(
        len({visit["visitor"] for visit in day["visits"]}) for day in days
    )
    assert 0.35 < share < 0.45
    assert days[0]["date"] == (date(2026, 11, 30) - timedelta(days=180)).isoformat()
    assert days[-1]["date"] == "2026-11-30"
    assert len(days) == 181
    assert all(day["finalized"] for day in days[:-1])
    assert not days[-1]["finalized"]
    today = days[-1]
    # Opens at 05:00 Manila time.
    assert today["coverFrom"] == "2026-11-29T21:00:00+00:00"
    assert today["coverTo"] == "2026-11-30T10:00:00+00:00"
    assert all(visit["in"] <= today["coverTo"] for visit in today["visits"])
    assert all(
        visit["out"] is None or visit["out"] <= today["coverTo"] for visit in today["visits"]
    )
    assert today["expected"]["unique"] == today["expected"]["male"] + today["expected"]["female"]
    past = days[-2]
    whole = day_figures(DESKTOP_ENTERPRISE, date.fromisoformat(past["date"]))
    assert whole is not None
    assert past["expected"] == {
        "entries": whole.entries,
        "exits": whole.exits,
        "unique": whole.unique,
        "male": whole.male,
        "female": whole.female,
        "peak": whole.peak,
    }
    assert past["expected"]["entries"] == len(past["visits"])

    assert draft_months(now) == [Month(2026, 8), Month(2026, 9), Month(2026, 10), Month(2026, 11)]
    drafted = _drafted_days(bundle)
    assert [draft["key"] for draft in bundle["drafts"]] == [
        "period:August 2026",
        "period:September 2026",
        "period:October 2026",
        "period:November 2026",
    ]
    assert drafted["October 2026"] == {day.isoformat() for day in Month(2026, 10).days()}
    assert drafted["November 2026"] == {f"2026-11-{day:02d}" for day in range(1, 27)}
    for draft in bundle["drafts"]:
        for iso, origins in draft["origins"].items():
            figures = day_figures(DESKTOP_ENTERPRISE, date.fromisoformat(iso))
            assert figures is not None
            assert sum(origin["male"] for origin in origins.values()) <= figures.male
            assert sum(origin["female"] for origin in origins.values()) <= figures.female

    submissions = bundle["submissions"]
    assert [item["period"] for item in submissions] == ["June 2026", "July 2026"]
    for item, plan in zip(submissions, plans, strict=True):
        assert item["reportId"] == plan.report_id
        assert item["uniqueCount"] == plan.unique_count
        assert "localLedger" not in item["payload"]
        assert item["payload"]["counting"] == plan.payload["counting"]
        assert item["syncedAt"] >= item["submittedAt"]
    json.dumps(bundle)


def test_unfilled_days_cross_the_month_boundary_on_the_second() -> None:
    now = datetime(2026, 12, 2, 9, 30, tzinfo=MANILA)
    bundle = build_desktop_bundle(now=now, enterprise_id=ENTERPRISE_ID, reports=[])
    drafted = _drafted_days(bundle)
    # December holds only today and yesterday, both unfilled, so it has no draft yet.
    # November is not due until December 10, so August is still one of the missing months.
    assert "December 2026" not in drafted
    assert set(drafted) == {"August 2026", "September 2026", "October 2026", "November 2026"}
    assert drafted["November 2026"] == {f"2026-11-{day:02d}" for day in range(1, 29)}
    assert bundle["days"][-1]["date"] == "2026-12-02"
    assert bundle["submissions"] == []


def test_today_before_opening_has_no_day() -> None:
    now = datetime(2026, 11, 30, 4, 30, tzinfo=MANILA)
    bundle = build_desktop_bundle(now=now, enterprise_id=ENTERPRISE_ID, reports=[])
    assert bundle["days"][-1]["date"] == "2026-11-29"
    assert bundle["days"][-1]["finalized"] is True


def test_reports_of_another_enterprise_are_refused() -> None:
    now = datetime(2026, 11, 30, 18, 0, tzinfo=MANILA)
    plans = _plans(now, [Month(2026, 7)])
    try:
        build_desktop_bundle(now=now, enterprise_id="other_001@tanaw.sanpedro", reports=plans)
    except ValueError:
        return
    raise AssertionError("A report of another enterprise must be refused.")
