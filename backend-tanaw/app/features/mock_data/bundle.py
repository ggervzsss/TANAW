"""The desktop ledger bundle the backend hands to the desktop's ml-service importer.

It carries the desktop enterprise's cameras, the per-visitor timeline of every day the desktop
still keeps (181 days) with the open-space cameras' sightings, the open report drafts with their recorded visitor origins, and the
monthly submissions TANAW already holds for it.
"""

from collections.abc import Sequence
from datetime import datetime, timedelta
from typing import Any

from app.features.mock_data.calendar import (
    DEFAULT_DUE_DAY,
    Month,
    desktop_missing_months,
    desktop_pending_months,
    manila_today,
    to_manila,
    unfilled_origin_days,
)
from app.features.mock_data.catalog import DESKTOP_ENTERPRISE, RANGE_START, EnterpriseSpec
from app.features.mock_data.daily import DayOrigins, day_origins, utc_iso
from app.features.mock_data.events import Sighting, Visit, event_day, event_figures, truncate
from app.features.mock_data.model import day_figures
from app.features.mock_data.snapshots import ReportPlan

BUNDLE_FORMAT = "tanaw-desktop-ledger/1"
# The desktop's cleanup keeps daily summaries from 180 days before today, so 181 days.
DESKTOP_SUMMARY_DAYS = 181


def _visit(visit: Visit) -> dict[str, Any]:
    return {
        "visitor": visit.visitor,
        "female": visit.female,
        "inCamera": visit.in_camera,
        "in": utc_iso(visit.in_at),
        "outCamera": visit.out_camera,
        "out": utc_iso(visit.out_at) if visit.out_at is not None else None,
        "repeat": visit.repeat,
    }


def _sighting(sighting: Sighting) -> dict[str, Any]:
    return {"visitor": sighting.visitor, "camera": sighting.camera, "at": utc_iso(sighting.at)}


def bundle_days(spec: EnterpriseSpec, now: datetime) -> list[dict[str, Any]]:
    """Every kept day with visitors, today only up to ``now``."""
    today = manila_today(now)
    first = max(RANGE_START, today - timedelta(days=DESKTOP_SUMMARY_DAYS - 1))
    days: list[dict[str, Any]] = []
    day = first
    while day <= today:
        timeline = event_day(spec, day)
        if timeline is not None and day == today:
            timeline = truncate(timeline, now)
        if timeline is not None and timeline.visits:
            figures = event_figures(spec, timeline)
            days.append(
                {
                    "date": day.isoformat(),
                    "finalized": day < today,
                    "coverFrom": utc_iso(timeline.cover_from),
                    "coverTo": utc_iso(timeline.cover_to),
                    "visits": [_visit(visit) for visit in timeline.visits],
                    "sightings": [_sighting(sighting) for sighting in timeline.sightings],
                    "expected": {
                        "entries": figures.entries,
                        "exits": figures.exits,
                        "unique": figures.unique,
                        "male": figures.male,
                        "female": figures.female,
                        "peak": figures.peak,
                    },
                }
            )
        day += timedelta(days=1)
    return days


def draft_months(now: datetime, due_day: int = DEFAULT_DUE_DAY) -> list[Month]:
    """Months with an open report draft: the missing and pending months, and any month
    holding an unfilled day."""
    months = set(desktop_missing_months(now, due_day)) | set(desktop_pending_months(now, due_day))
    months |= {Month.of(day) for day in unfilled_origin_days(now)}
    return sorted(month for month in months if month.last_day >= RANGE_START)


def bundle_drafts(
    spec: EnterpriseSpec, now: datetime, due_day: int = DEFAULT_DUE_DAY
) -> list[dict[str, Any]]:
    """Report drafts with origins for every day with visitors, except today and the three days
    before it, which the desktop user has not filled yet."""
    today = manila_today(now)
    unfilled = set(unfilled_origin_days(now))
    drafts: list[dict[str, Any]] = []
    for month in draft_months(now, due_day):
        origins: dict[str, DayOrigins] = {}
        for day in month.days():
            if day < RANGE_START or day > today or day in unfilled:
                continue
            figures = day_figures(spec, day)
            if figures is not None and figures.has_visitors:
                origins[day.isoformat()] = day_origins(spec, figures)
        if origins:
            drafts.append(
                {"key": f"period:{month.period}", "period": month.period, "origins": origins}
            )
    return drafts


def bundle_submission(plan: ReportPlan) -> dict[str, Any]:
    payload = {key: value for key, value in plan.payload.items() if key != "localLedger"}
    return {
        "reportId": plan.report_id,
        "submissionId": plan.submission_id,
        "period": plan.period,
        "submittedAt": utc_iso(plan.submitted_at),
        "syncedAt": utc_iso(plan.received_at),
        "entries": plan.entries,
        "exits": plan.exits,
        "peakOccupancy": plan.peak_occupancy,
        "uniqueCount": plan.unique_count,
        "notes": plan.notes,
        "submittedBy": {"name": plan.submitted_by_name, "position": plan.submitted_by_position},
        "payload": payload,
    }


def build_desktop_bundle(
    *,
    now: datetime,
    enterprise_id: str,
    reports: Sequence[ReportPlan],
    generated_at: datetime | None = None,
    due_day: int = DEFAULT_DUE_DAY,
    spec: EnterpriseSpec = DESKTOP_ENTERPRISE,
) -> dict[str, Any]:
    """The bundle for the desktop enterprise as of ``now`` (an aware instant).

    ``reports`` are the desktop enterprise's submitted months, the same plans stored in TANAW.
    """
    local_now = to_manila(now)
    for plan in reports:
        if plan.enterprise_key != spec.key or plan.enterprise_id != enterprise_id:
            raise ValueError(f"Report {plan.report_id} belongs to another enterprise.")
    return {
        "format": BUNDLE_FORMAT,
        "generatedAt": utc_iso(generated_at or now),
        "now": local_now.isoformat(),
        "enterpriseId": enterprise_id,
        "enterpriseName": spec.name,
        "timezone": "Asia/Manila",
        "cameras": [
            {
                "id": camera.id,
                "name": camera.name,
                "zone": camera.zone,
                "mode": camera.mode,
                "brand": camera.brand,
                "host": camera.host,
                "stream": camera.stream,
            }
            for camera in spec.cameras
        ],
        "days": bundle_days(spec, now),
        "drafts": bundle_drafts(spec, now, due_day),
        "submissions": [
            bundle_submission(plan) for plan in sorted(reports, key=lambda item: item.month)
        ],
    }
