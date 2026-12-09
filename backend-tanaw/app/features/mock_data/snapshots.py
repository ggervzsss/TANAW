"""Monthly report payloads shaped exactly like a real desktop submission.

The counting snapshot mirrors the desktop ml-service's monthly establishment summary (one
record per day row, source breakdown per camera, ``snapshot_version`` digest). The demographic
totals follow the desktop's ``monthlyDemoFromDays``; the ml-service keeps only the province,
other-province and foreign fields in ``demo`` and the This City split goes in ``var1``.
"""

import json
import random
from collections import Counter
from collections.abc import Mapping, Sequence
from dataclasses import dataclass
from datetime import datetime
from typing import Any

from app.features.mock_data.calendar import MANILA, Month, received_time, to_manila
from app.features.mock_data.catalog import ORIGINS, EnterpriseSpec
from app.features.mock_data.daily import DayFigures, DayOrigins, utc_iso
from app.features.mock_data.model import month_day_figures, origins_for
from app.features.mock_data.seeds import seeded_random, seeded_uuid
from app.features.reporting.counting import COUNTING_BASIS, snapshot_digest

POLICY_VERSION = 3
DAY_MS = 86_400_000
EMBEDDING_SPACE = "torchreid_osnet_x0_25_msmt17_onnx"
SEX_MODEL = "sex-head@274dd8bd1b1c56ef"
LOCAL_SYNC_STATUS = "pending_cloud_sync"
SUBMITTED_ACTION = "Report Submitted"
SUBMITTING_ACTOR = "Enterprise User"
# Made-up establishment staff who sign the seeded reports; none is a real person.
# First name, last name and position, as the desktop asks for them.
MOCK_SUBMITTERS: tuple[tuple[str, str, str | None], ...] = (
    ("Ana Liza", "Reyes", "Front desk officer"),
    ("Mark Anthony", "Bautista", "Operations supervisor"),
    ("Joy", "Mendoza", "Tourism desk officer"),
    ("Paolo", "Garcia", None),
    ("Grace", "Fernandez", "Administrative assistant"),
    ("Carlo", "Ramos", "Front desk officer"),
    ("Bea", "Castillo", "Guest relations officer"),
    ("Noel", "Aquino", "Site manager"),
    ("Liza", "Torres", None),
    ("Rafael", "Domingo", "Records officer"),
)
DEMO_FIELDS = (
    "thisProvMale",
    "thisProvFemale",
    "otherProvMale",
    "otherProvFemale",
    "foreignMale",
    "foreignFemale",
    "thisProvUnspecified",
)


def _camera_breakdown(figures: DayFigures) -> list[dict[str, Any]]:
    breakdown: list[dict[str, Any]] = []
    for camera in figures.cameras:
        decisions = Counter({"new": camera.new, "matched_existing": camera.matched})
        breakdown.append(
            {
                "camera_id": camera.camera_id,
                "camera_name": camera.camera_name,
                "observation_state": "observed",
                "entries": camera.entries,
                "exits": camera.exits,
                "unique_count": camera.unique,
                "qualified_observations": camera.observations,
                "embedding_spaces": [EMBEDDING_SPACE],
                "identity_confidence": {"high": camera.observations},
                # Like Counter-built dicts, a decision that never happened has no key.
                "matching_decisions": {key: value for key, value in decisions.items() if value},
                "additive": False,
            }
        )
    return breakdown


def day_record(figures: DayFigures, *, finalized: bool = True) -> dict[str, Any]:
    """One day of the snapshot, with the keys of the ml-service's daily summary."""
    return {
        "male_count": figures.male,
        "female_count": figures.female,
        "sex_estimation_state": "estimated",
        "sex_evidence_share": 1.0,
        "sex_models": [SEX_MODEL],
        "business_date": figures.day.isoformat(),
        "unique_count": figures.unique,
        "confirmed_unique_count": figures.unique,
        "degraded_unique_count": 0,
        "entries": figures.entries,
        "exits": figures.exits,
        "repeat_entry_count": figures.repeats,
        "movement_state": "available",
        "occupancy_corrections": [],
        "unresolved_observations": 0,
        "qualified_observations": figures.qualified_observations,
        "identification_coverage": 1.0,
        "identification_state": "available",
        "reconciliation_state": "estimated",
        "incompatible_identity_models": False,
        "peak_occupancy": figures.peak,
        "covered_ms": figures.covered_ms,
        "coverage_ratio": figures.covered_ms / DAY_MS,
        "counting_basis": COUNTING_BASIS,
        "policy_version": POLICY_VERSION,
        "first_event_at": utc_iso(figures.first_event_at) if figures.first_event_at else None,
        "last_event_at": utc_iso(figures.last_event_at) if figures.last_event_at else None,
        "sources": [camera.camera_id for camera in figures.cameras],
        "source_breakdown": _camera_breakdown(figures),
        "finalized": finalized,
    }


def _merge_sources(days: Sequence[dict[str, Any]]) -> list[dict[str, Any]]:
    """The month's per-camera totals, merged the way the ml-service summary merges them."""
    sources: dict[int, dict[str, Any]] = {}
    for day in days:
        for source in day["source_breakdown"]:
            camera_id = source["camera_id"]
            if camera_id not in sources:
                sources[camera_id] = json.loads(json.dumps(source))
                continue
            target = sources[camera_id]
            for key in ("entries", "exits"):
                target[key] += source[key]
            target["unique_count"] += source["unique_count"]
            target["qualified_observations"] += source["qualified_observations"]
            target["embedding_spaces"] = sorted(
                set(target["embedding_spaces"]) | set(source["embedding_spaces"])
            )
            for key in ("identity_confidence", "matching_decisions"):
                target[key] = dict(Counter(target[key]) + Counter(source[key]))
    return [sources[key] for key in sorted(sources)]


def counting_snapshot(
    enterprise_id: str, month: Month, days: Sequence[DayFigures]
) -> dict[str, Any]:
    """The month's frozen counting snapshot over the given day rows (days with visitors).

    States follow the ml-service summary: a month with fewer day rows than calendar days (a
    place closed on some days) is "partial", which TANAW's intake accepts.
    """
    records = [day_record(figures) for figures in sorted(days, key=lambda item: item.day)]
    for record in records:
        if not record["business_date"].startswith(month.key):
            raise ValueError(f"{record['business_date']} is outside {month.period}.")
    requested = month.day_count
    complete = len(records) == requested
    totals = {
        key: sum(record[key] for record in records)
        for key in (
            "unique_count",
            "confirmed_unique_count",
            "degraded_unique_count",
            "entries",
            "exits",
            "repeat_entry_count",
            "unresolved_observations",
            "qualified_observations",
            "covered_ms",
        )
    }
    peaks = [record["peak_occupancy"] for record in records]
    snapshot: dict[str, Any] = {
        **totals,
        "male_count": sum(record["male_count"] for record in records),
        "female_count": sum(record["female_count"] for record in records),
        "sex_estimation_state": "estimated",
        "enterprise_id": enterprise_id,
        "from_at": utc_iso(month.starts_at()),
        "to_at": utc_iso(month.ends_at()),
        "timezone": "Asia/Manila",
        "days": records,
        "peak_occupancy": max(peaks) if peaks else None,
        "counting_basis": COUNTING_BASIS,
        "policy_version": POLICY_VERSION,
        "days_available": len(records),
        "days_requested": requested,
        "coverage_ratio": totals["covered_ms"] / (requested * DAY_MS),
        "reconciliation_state": "estimated" if complete else "partial",
        "movement_state": "available" if complete else "partial",
        "identification_state": "available" if complete else "partial",
        "source_breakdown": _merge_sources(records),
        "occupancy_corrections": [],
    }
    snapshot["snapshot_version"] = snapshot_digest(snapshot)
    return snapshot


def monthly_demo(
    days: Sequence[DayFigures], origins: Mapping[str, DayOrigins]
) -> tuple[dict[str, str], dict[str, str]]:
    """``(demo, var1)`` as the desktop derives them (``monthlyDemoFromDays``).

    This City is each day's unique visitors less the other origins; its male share is the day's
    male estimate less the other-origin males, within [0, This City]. A day without origins
    counts every visitor as This City.
    """
    city_male = city_female = 0
    others = {origin: {"male": 0, "female": 0} for origin in ORIGINS}
    for figures in days:
        if not figures.unique:
            continue
        day_origin = origins.get(figures.day.isoformat())
        other_total = (
            sum(day_origin[origin][sex] for origin in ORIGINS for sex in ("male", "female"))
            if day_origin
            else 0
        )
        other_male = sum(day_origin[origin]["male"] for origin in ORIGINS) if day_origin else 0
        this_city = max(0, figures.unique - other_total)
        male = min(this_city, max(0, figures.male - other_male))
        city_male += male
        city_female += this_city - male
        if day_origin:
            for origin in ORIGINS:
                for sex in ("male", "female"):
                    others[origin][sex] += day_origin[origin][sex]
    demo = {
        "thisProvMale": str(city_male + others["otherCity"]["male"]),
        "thisProvFemale": str(city_female + others["otherCity"]["female"]),
        "otherProvMale": str(others["otherProvince"]["male"]),
        "otherProvFemale": str(others["otherProvince"]["female"]),
        "foreignMale": str(others["foreign"]["male"]),
        "foreignFemale": str(others["foreign"]["female"]),
        "thisProvUnspecified": "0",
    }
    var1 = {
        "thisCityMale": str(city_male),
        "thisCityFemale": str(city_female),
        "thisCityUnspecified": "0",
    }
    return demo, var1


def audit_time(moment: datetime) -> str:
    """The desktop's audit trail time, e.g. "Nov 3, 2026, 10:05 AM" (en-PH, Philippine time)."""
    local = to_manila(moment)
    hour = local.hour % 12 or 12
    meridiem = "AM" if local.hour < 12 else "PM"
    return f"{local.strftime('%b')} {local.day}, {local.year}, {hour}:{local.minute:02d} {meridiem}"


def desktop_report_id(rng: random.Random) -> str:
    """The desktop's report id: "REP-" and the first 12 characters of a UUID4 string."""
    return f"REP-{str(seeded_uuid(rng))[:12]}"


def snapshot_metrics(snapshot: Mapping[str, Any]) -> dict[str, int | None]:
    return {
        "entries": snapshot["entries"],
        "exits": snapshot["exits"],
        "peak": snapshot["peak_occupancy"],
        "unique": snapshot["unique_count"],
    }


def intake_payload(
    spec: EnterpriseSpec,
    month: Month,
    snapshot: dict[str, Any],
    origins: Mapping[str, DayOrigins],
    days: Sequence[DayFigures],
    submitted_at: datetime,
    *,
    notes: str = "",
) -> dict[str, Any]:
    """The payload TANAW stores for a desktop submission (``payload_json``, sort_keys)."""
    demo, var1 = monthly_demo(days, origins)
    return {
        "attractionCode": spec.attraction_code,
        "attractionDescription": spec.attraction_description,
        "auditTrail": [
            {
                "time": audit_time(submitted_at),
                "action": SUBMITTED_ACTION,
                "actor": SUBMITTING_ACTOR,
            }
        ],
        "counting": snapshot,
        "demo": demo,
        "origins": {date: origins[date] for date in sorted(origins)},
        "var1": var1,
        "metrics": snapshot_metrics(snapshot),
        "notes": notes,
        "period": month.period,
        "status": "Submitted",
        "localLedger": {"cameraBreakdown": [], "syncStatus": LOCAL_SYNC_STATUS, "syncedAt": None},
    }


@dataclass(frozen=True)
class ReportPlan:
    """One monthly desktop submission, ready to store in TANAW and in the desktop ledger."""

    enterprise_key: str
    enterprise_id: str
    month: Month
    report_id: str
    submission_id: str
    submitted_at: datetime
    received_at: datetime
    entries: int | None
    exits: int | None
    peak_occupancy: int | None
    unique_count: int
    notes: str
    payload: dict[str, Any]
    submitted_by_first_name: str
    submitted_by_last_name: str
    submitted_by_position: str | None

    @property
    def period(self) -> str:
        return self.month.period

    @property
    def submitted_by_name(self) -> str:
        """The full name TANAW writes from the two parts, first name first."""
        return f"{self.submitted_by_first_name} {self.submitted_by_last_name}"

    def payload_json(self) -> str:
        return json.dumps(self.payload, sort_keys=True)


def report_identifiers(spec: EnterpriseSpec, month: Month) -> tuple[str, str]:
    """``(report_id, submission_id)``, the same on every run for an enterprise and month."""
    rng = seeded_random(spec.key, month.key, "report-id")
    return desktop_report_id(rng), str(seeded_uuid(rng))


def report_submitter(spec: EnterpriseSpec, month: Month) -> tuple[str, str, str | None]:
    """The made-up staff member who signs the month's report: usually the enterprise's regular
    submitter, sometimes a colleague, and the same on every run."""
    staff = seeded_random(spec.key, "submitters").sample(MOCK_SUBMITTERS, 2)
    regular = seeded_random(spec.key, month.key, "submitter").random() < 0.8
    return staff[0] if regular else staff[1]


def build_report_plan(
    spec: EnterpriseSpec,
    enterprise_id: str,
    month: Month,
    submitted_at: datetime,
    now: datetime,
    *,
    notes: str = "",
) -> ReportPlan:
    """The month's submission from the daily model: snapshot, origins, demo and payload."""
    if to_manila(submitted_at) < month.ends_at():
        raise ValueError(f"{month.period} cannot be submitted before it closes.")
    days = month_day_figures(spec, month)
    origins = origins_for(spec, days)
    snapshot = counting_snapshot(enterprise_id, month, days)
    payload = intake_payload(spec, month, snapshot, origins, days, submitted_at, notes=notes)
    report_id, submission_id = report_identifiers(spec, month)
    first_name, last_name, submitted_by_position = report_submitter(spec, month)
    received = received_time(submitted_at, now, seeded_random(spec.key, month.key, "received"))
    return ReportPlan(
        enterprise_key=spec.key,
        enterprise_id=enterprise_id,
        month=month,
        report_id=report_id,
        submission_id=submission_id,
        submitted_at=to_manila(submitted_at),
        received_at=received.astimezone(MANILA),
        entries=snapshot["entries"],
        exits=snapshot["exits"],
        peak_occupancy=snapshot["peak_occupancy"],
        unique_count=snapshot["unique_count"],
        notes=notes,
        payload=payload,
        submitted_by_first_name=first_name,
        submitted_by_last_name=last_name,
        submitted_by_position=submitted_by_position,
    )
