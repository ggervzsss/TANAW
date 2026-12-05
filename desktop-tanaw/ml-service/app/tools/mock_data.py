"""Load a prepared desktop ledger into one enterprise's local database (development only).

``python -m app.tools.mock_data seed --bundle <path> [--app-data-dir <dir>]``

The bundle is written by the backend's ``mock-data on`` command (format
``tanaw-desktop-ledger/1``). It describes the enterprise's cameras, every counted visit of the
retained days, the expected daily figures, the report drafts, and the months already delivered
to the LGU. This tool builds a fresh database in a staging folder, stores the visits as the
camera pipeline stores them (doorway observations, open-space area visits and occupancy
intervals), rebuilds every day
with the desktop's own rules, and checks each rebuilt day against the bundle's expected figures.
Only then does it swap the staging folder in for the enterprise's local folder. It replaces
only a folder it created itself (marked by ``GENERATED_MARKER``), so an enterprise folder with
data of its own is never deleted.

The desktop application must be closed: the ML service keeps per-process caches of this
database. Runtime code never imports this module, so it is not packaged with the desktop app.
"""

from __future__ import annotations

import argparse
import hashlib
import json
import os
import random
import shutil
import socket
import sys
import uuid
from collections.abc import Iterable, Mapping
from dataclasses import dataclass
from datetime import UTC, date, datetime, timedelta
from pathlib import Path
from time import perf_counter
from typing import Any
from zoneinfo import ZoneInfo

from app.config.report_config import reporting_period_key
from app.storage.local_database import LocalDatabase
from app.storage.repositories.camera_repository import CameraRepository
from app.storage.repositories.establishment_repository import (
    EstablishmentRepository,
    business_date_for,
    timestamp,
)
from app.storage.repositories.report_draft_repository import ReportDraftRepository
from app.tools.local_data_cli import default_app_data_dir, safe_scope

BUNDLE_FORMAT = "tanaw-desktop-ledger/1"
# Written into every folder this tool creates; a folder without it is never replaced.
GENERATED_MARKER = "generated-ledger.json"
STAGING_DIRECTORY = ".generated-ledger-staging"
TIMEZONE_NAME = "Asia/Manila"
TIMEZONE = ZoneInfo(TIMEZONE_NAME)
DEFAULT_ML_SERVICE_PORT = 8765

# The values the desktop's own pipeline writes (app/reid/model_registry.py, models/sex_head_*).
REID_MODEL_NAME = "torchreid_osnet_x0_25_msmt17_onnx"
SEX_MODEL = "sex-head@274dd8bd1b1c56ef"
# A positive mean logit means female (app/analytics/visitor_sex.py). sigmoid(20) differs from
# 1 by about 2e-9, so the day's rounded female count is exactly the number of female visitors.
SEX_LOGIT = 20.0
SEX_WEIGHT = 1.0

# Renderer defaults for a camera profile (src/features/camera/model/camera-management.ts).
COUNTING_CONFIDENCE = 0.35
TRACKING_CONFIDENCE = 0.15
DEFAULT_TRIPWIRE = 50
CAMERA_BRANDS = {"tapo", "tenda", "dahua", "custom"}
OPEN_SPACE_POLYGON = (
    {"x": 0.08, "y": 0.18},
    {"x": 0.92, "y": 0.18},
    {"x": 0.92, "y": 0.94},
    {"x": 0.08, "y": 0.94},
)

EXPECTED_KEYS = {
    "entries": "entries",
    "exits": "exits",
    "unique": "unique_count",
    "male": "male_count",
    "female": "female_count",
    "peak": "peak_occupancy",
}
ORIGIN_GROUPS = ("otherCity", "otherProvince", "foreign")

_OBSERVATION_COLUMNS = (
    "observation_id",
    "business_date",
    "camera_id",
    "analysis_mode",
    "kind",
    "track_key",
    "revision_id",
    "model_name",
    "visitor_id",
    "identity_confidence",
    "reid_decision",
    "reid_score",
    "qualified",
    "first_at",
    "last_at",
    "ended_at",
    "arrival_observed",
    "departure_observed",
    "payload_json",
    "sex_logit_sum",
    "sex_weight",
    "sex_model",
)
_INSERT_OBSERVATION = (
    f"insert into establishment_observations ({','.join(_OBSERVATION_COLUMNS)}) "
    f"values ({','.join('?' for _ in _OBSERVATION_COLUMNS)})"
)
_INSERT_INTERVAL = (
    "insert into establishment_occupancy_intervals "
    "(start_at,end_at,occupancy,completeness,sources_json,end_sources_json) "
    "values (?,?,?,?,?,?)"
)


class MockDataError(Exception):
    """The bundle cannot be loaded, or the desktop service is still running."""


@dataclass(frozen=True)
class BundleCamera:
    id: int
    name: str
    zone: str
    mode: str
    brand: str
    host: str
    stream: str


@dataclass(frozen=True)
class BundleVisit:
    visitor: str
    female: bool
    in_camera: int
    entered_at: datetime
    out_camera: int | None
    left_at: datetime | None


@dataclass(frozen=True)
class BundleSighting:
    """An open-space camera seeing a visitor the doors already counted."""

    visitor: str
    camera: int
    seen_at: datetime


@dataclass(frozen=True)
class BundleDay:
    business_date: str
    finalized: bool
    cover_from: datetime
    cover_to: datetime
    visits: tuple[BundleVisit, ...]
    expected: dict[str, int]
    sightings: tuple[BundleSighting, ...] = ()


@dataclass(frozen=True)
class DesktopBundle:
    enterprise_id: str
    enterprise_name: str
    now: datetime
    cameras: tuple[BundleCamera, ...]
    days: tuple[BundleDay, ...]
    drafts: tuple[dict[str, Any], ...]
    submissions: tuple[dict[str, Any], ...]


def main(argv: list[str] | None = None) -> None:
    parser = _parser()
    args = parser.parse_args(argv)
    app_data_dir = (
        args.app_data_dir.expanduser().resolve() if args.app_data_dir else default_app_data_dir()
    )
    try:
        result = seed_desktop_bundle(
            args.bundle, app_data_dir, skip_running_check=args.skip_running_check
        )
    except MockDataError as error:
        parser.exit(1, f"mock-data: {error}\n")
    print(json.dumps(result, indent=2, sort_keys=True))


def ml_service_port() -> int:
    raw = os.environ.get("TANAW_ML_SERVICE_PORT", "").strip()
    try:
        port = int(raw) if raw else DEFAULT_ML_SERVICE_PORT
    except ValueError:
        return DEFAULT_ML_SERVICE_PORT
    return port if 0 < port < 65536 else DEFAULT_ML_SERVICE_PORT


def desktop_service_running(port: int | None = None, host: str = "127.0.0.1") -> bool:
    """True when something accepts connections on the desktop ML service port."""
    try:
        with socket.create_connection((host, port or ml_service_port()), timeout=0.5):
            return True
    except OSError:
        return False


def seed_desktop_bundle(
    bundle: Path | str | Mapping[str, Any],
    app_data_dir: Path,
    *,
    skip_running_check: bool = False,
    port: int | None = None,
) -> dict[str, Any]:
    """Replace the bundle enterprise's local database with the bundle's ledger.

    Returns a JSON-ready summary. Raises ``MockDataError`` when the desktop service is
    running (unless ``skip_running_check``), when the enterprise folder holds data this tool
    did not write, when the bundle is malformed, or when a rebuilt day does not match the
    bundle's expected figures. The existing folder is left as it was on any failure.
    """
    started = perf_counter()
    resolved_port = port or ml_service_port()
    if not skip_running_check and desktop_service_running(resolved_port):
        raise MockDataError(
            f"the TANAW desktop service is running on 127.0.0.1:{resolved_port}. "
            "Close the TANAW desktop application, then run this again."
        )
    parsed = parse_bundle(_load_bundle(bundle))
    enterprise_root = app_data_dir / "ml-service" / "enterprises" / safe_scope(parsed.enterprise_id)
    replaced = enterprise_root.exists()
    if replaced and not (enterprise_root / GENERATED_MARKER).is_file():
        raise MockDataError(
            f"{enterprise_root} holds local data that this tool did not create, so it was "
            "left alone. If it can go, delete it with: npm run local-data -- clear "
            f"--enterprise {parsed.enterprise_id} --yes (from desktop-tanaw), then run this again."
        )
    database = LocalDatabase(str(app_data_dir), parsed.enterprise_id)
    if database.root.resolve() != enterprise_root.resolve():
        raise MockDataError(f"unexpected enterprise folder {database.root}")
    # Build next to the real folder (same disk), then swap it in.
    staging_dir = app_data_dir / STAGING_DIRECTORY
    shutil.rmtree(staging_dir, ignore_errors=True)
    staging = LocalDatabase(str(staging_dir), parsed.enterprise_id)
    try:
        summary = _write_ledger(staging, parsed)
        (staging.root / GENERATED_MARKER).write_text(
            json.dumps(
                {
                    "format": BUNDLE_FORMAT,
                    "enterpriseId": parsed.enterprise_id,
                    "now": parsed.now.isoformat(),
                },
                indent=2,
            ),
            encoding="utf-8",
        )
        if replaced:
            shutil.rmtree(enterprise_root)
        enterprise_root.parent.mkdir(parents=True, exist_ok=True)
        os.replace(staging.root, enterprise_root)
    finally:
        shutil.rmtree(staging_dir, ignore_errors=True)
    return {
        "enterpriseId": parsed.enterprise_id,
        "enterpriseName": parsed.enterprise_name,
        "appDataDirectory": str(app_data_dir),
        "databasePath": str(database.path),
        "replacedExistingFolder": replaced,
        "now": parsed.now.isoformat(),
        **summary,
        "elapsedSeconds": round(perf_counter() - started, 2),
    }


def parse_bundle(raw: Mapping[str, Any]) -> DesktopBundle:
    if raw.get("format") != BUNDLE_FORMAT:
        raise MockDataError(f"bundle format must be {BUNDLE_FORMAT!r}, got {raw.get('format')!r}")
    if raw.get("timezone", TIMEZONE_NAME) != TIMEZONE_NAME:
        raise MockDataError(f"bundle timezone must be {TIMEZONE_NAME}")
    enterprise_id = _text(raw, "enterpriseId", "bundle")
    now = _instant(raw.get("now"), "bundle now")
    cameras = tuple(_camera(item) for item in _list(raw, "cameras", "bundle"))
    camera_ids = [camera.id for camera in cameras]
    if not cameras or len(camera_ids) != len(set(camera_ids)):
        raise MockDataError("bundle cameras must be present with unique ids")
    doorways = {camera.id for camera in cameras if camera.mode == "entrance_exit"}
    areas = {camera.id for camera in cameras if camera.mode == "open_space"}
    days = tuple(_day(item, doorways, areas, now) for item in _list(raw, "days", "bundle"))
    dates = [day.business_date for day in days]
    if len(dates) != len(set(dates)):
        raise MockDataError("bundle days must not repeat a date")
    today = business_date_for(now)
    if any(day.business_date > today for day in days):
        raise MockDataError("bundle days must not be later than the bundle's now")
    drafts = tuple(_draft(item) for item in _list(raw, "drafts", "bundle", required=False))
    submissions = tuple(
        _submission(item) for item in _list(raw, "submissions", "bundle", required=False)
    )
    periods = [item["period"] for item in submissions]
    if len(periods) != len(set(periods)):
        raise MockDataError("bundle submissions must hold one report per month")
    return DesktopBundle(
        enterprise_id=enterprise_id,
        enterprise_name=str(raw.get("enterpriseName") or ""),
        now=now,
        cameras=cameras,
        days=tuple(sorted(days, key=lambda day: day.business_date)),
        drafts=drafts,
        submissions=submissions,
    )


def camera_profile(camera: BundleCamera) -> dict[str, Any]:
    """The renderer's Camera object for a stopped, credential-free camera."""
    open_space = camera.mode == "open_space"
    profile: dict[str, Any] = {
        "id": camera.id,
        "name": camera.name,
        "status": "stopped",
        "zone": camera.zone,
        "rtsp": _stream_url(camera),
        "cameraHost": camera.host,
        "cameraBrand": camera.brand,
        "processingProfile": "auto",
        "confidence": COUNTING_CONFIDENCE,
        "trackingConfidence": TRACKING_CONFIDENCE,
        "reidMode": "auto",
        "uniqueCountingMode": "estimated_reid",
        "config": {
            "tripwire": DEFAULT_TRIPWIRE,
            "tripwires": _default_tripwires(DEFAULT_TRIPWIRE),
            "roi": {"top": 0, "left": 0, "width": 100, "height": 100},
            "reverse": False,
        },
        "analysisMode": camera.mode,
        "openSpace": (
            {
                "zone_id": "main",
                "zone_name": camera.zone or camera.name,
                "polygon": [dict(point) for point in OPEN_SPACE_POLYGON],
            }
            if open_space
            else None
        ),
    }
    return profile


def _write_ledger(database: LocalDatabase, bundle: DesktopBundle) -> dict[str, Any]:
    database.initialize()
    CameraRepository(database).replace_profiles(
        [camera_profile(camera) for camera in bundle.cameras]
    )
    repository = EstablishmentRepository(database)
    doorway_cameras = [camera for camera in bundle.cameras if camera.mode == "entrance_exit"]
    today = business_date_for(bundle.now)
    observations = intervals = 0
    for day in bundle.days:
        rows, visitors = _observation_rows(bundle.enterprise_id, day)
        interval_rows = _interval_rows(bundle.enterprise_id, day, doorway_cameras)
        rebuilt_at = bundle.now if day.business_date == today else min(day.cover_to, bundle.now)
        with database.transaction() as db:
            db.executemany(_INSERT_OBSERVATION, rows)
            db.executemany(_INSERT_INTERVAL, interval_rows)
            metrics = repository.rebuild_day(day.business_date, rebuilt_at)
            _verify_day(day, metrics, visitors)
            if day.finalized:
                db.execute(
                    "update establishment_daily_summaries set finalized=1 where business_date=?",
                    (day.business_date,),
                )
        observations += len(rows)
        intervals += len(interval_rows)

    repository.cleanup(bundle.now)

    expected_by_date = {day.business_date: day.expected for day in bundle.days}
    drafts = ReportDraftRepository(database)
    for draft in bundle.drafts:
        _verify_origins(draft, expected_by_date)
        drafts.save(
            draft["key"],
            draft["period"],
            {"origins": draft["origins"], "version": 2},
        )

    with database.transaction() as db:
        for submission in bundle.submissions:
            _insert_submission(db, submission)

    with database.connection() as db:
        retained = {
            "days": db.execute("select count(*) from establishment_daily_summaries").fetchone()[0],
            "finalizedDays": db.execute(
                "select count(*) from establishment_daily_summaries where finalized=1"
            ).fetchone()[0],
            "observations": db.execute(
                "select count(*) from establishment_observations"
            ).fetchone()[0],
            "intervals": db.execute(
                "select count(*) from establishment_occupancy_intervals"
            ).fetchone()[0],
        }
        db.execute("pragma wal_checkpoint(truncate)")
    return {
        "cameras": len(bundle.cameras),
        "daysWritten": len(bundle.days),
        "firstDay": bundle.days[0].business_date if bundle.days else None,
        "lastDay": bundle.days[-1].business_date if bundle.days else None,
        "visits": sum(len(day.visits) for day in bundle.days),
        "observations": observations,
        "intervals": intervals,
        "drafts": len(bundle.drafts),
        "submissions": len(bundle.submissions),
        "retained": retained,
    }


def _observation_rows(
    enterprise_id: str, day: BundleDay
) -> tuple[list[tuple[Any, ...]], dict[str, bool]]:
    """Observations as the pipeline stores them: one physical track per doorway crossing, and
    one area visit per open-space sighting. Area visits carry no arrival or departure, so they
    add to their camera's figures and leave the day's movements and visitors unchanged."""
    rng = _rng(enterprise_id, day.business_date, "observations")
    visitor_ids: dict[str, str] = {}
    sexes: dict[str, bool] = {}
    sessions: dict[int, str] = {}
    tracks: dict[int, int] = {}
    rows: list[tuple[Any, ...]] = []

    def track_key(camera_id: int) -> str:
        if camera_id not in sessions:
            sessions[camera_id] = _hex(rng)
        scope = sessions[camera_id]
        tracks[camera_id] = tracks.get(camera_id, 0) + rng.randint(1, 4)
        return f"{camera_id}:{scope}:physical:{tracks[camera_id]}"

    def row(
        kind: str,
        camera_id: int,
        at: datetime,
        visitor_id: str,
        decision: str,
        female: bool,
        mode: str = "entrance_exit",
    ) -> tuple[Any, ...]:
        moment = timestamp(at)
        score = (
            round(rng.uniform(0.18, 0.52), 4)
            if decision == "new"
            else round(rng.uniform(0.74, 0.93), 4)
        )
        return (
            _hex(rng),
            day.business_date,
            camera_id,
            mode,
            kind,
            track_key(camera_id),
            None,
            REID_MODEL_NAME,
            visitor_id,
            "high",
            decision,
            score,
            1,
            moment,
            moment,
            None if kind == "entry" else moment,
            0,
            0,
            "{}",
            SEX_LOGIT if female else -SEX_LOGIT,
            SEX_WEIGHT,
            SEX_MODEL,
        )

    for visit in sorted(day.visits, key=lambda item: (item.entered_at, item.visitor)):
        known = visit.visitor in visitor_ids
        if known and sexes[visit.visitor] != visit.female:
            raise MockDataError(
                f"{day.business_date}: visitor {visit.visitor} changes sex between visits"
            )
        visitor_id = visitor_ids.setdefault(visit.visitor, _uuid(rng))
        sexes[visit.visitor] = visit.female
        rows.append(
            row(
                "entry",
                visit.in_camera,
                visit.entered_at,
                visitor_id,
                "matched_existing" if known else "new",
                visit.female,
            )
        )
        if visit.left_at is not None and visit.out_camera is not None:
            rows.append(
                row(
                    "exit",
                    visit.out_camera,
                    visit.left_at,
                    visitor_id,
                    # The exit belongs to the same visit, so it shares the entry's decision.
                    "matched_existing" if known else "new",
                    visit.female,
                )
            )
    for sighting in day.sightings:
        rows.append(
            row(
                "area_visit",
                sighting.camera,
                sighting.seen_at,
                visitor_ids[sighting.visitor],
                "matched_existing",
                sexes[sighting.visitor],
                "open_space",
            )
        )
    return rows, sexes


def _interval_rows(
    enterprise_id: str, day: BundleDay, doorway_cameras: list[BundleCamera]
) -> list[tuple[Any, ...]]:
    """Occupancy intervals over the covered hours, following the shared doorway balance.

    The balance starts at zero, entries apply before exits at the same instant, and it never
    goes below zero. When an instant's entries raise the balance above where its exits leave
    it, that instant's highest balance is held for one millisecond so the day's peak keeps it.
    """
    events: dict[datetime, list[int]] = {}
    for visit in day.visits:
        events.setdefault(visit.entered_at, [0, 0])[0] += 1
        if visit.left_at is not None:
            events.setdefault(visit.left_at, [0, 0])[1] += 1
    points: list[tuple[datetime, int]] = [(day.cover_from, 0)]

    def add(at: datetime, occupancy: int) -> None:
        if points and points[-1][0] == at:
            points[-1] = (at, occupancy)
        elif not points or points[-1][1] != occupancy:
            points.append((at, occupancy))

    balance = 0
    instants = sorted(events)
    for index, at in enumerate(instants):
        entries, exits = events[at]
        highest = balance + entries
        balance = max(0, highest - exits)
        add(at, highest)
        if balance != highest:
            following = instants[index + 1] if index + 1 < len(instants) else None
            hold = timedelta(milliseconds=1)
            if following is not None:
                hold = min(hold, (following - at) / 2)
            if hold > timedelta(0):
                add(at + hold, balance)
    last_at = points[-1][0]
    cover_to = day.cover_to if day.cover_to > last_at else last_at + timedelta(seconds=1)
    door_ids = [camera.id for camera in doorway_cameras]
    snapshots: dict[int, str] = {}

    def snapshot(occupancy: int) -> str:
        """The live occupancy snapshot the summary worker stores (pipeline_manager)."""
        cached = snapshots.get(occupancy)
        if cached is not None:
            return cached
        snapshots[occupancy] = json.dumps(
            {
                "enterprise_id": enterprise_id,
                "occupancy": occupancy,
                "partial_occupancy": occupancy,
                "state": "estimated",
                "contributions": [
                    {
                        "camera_ids": door_ids,
                        "occupancy": occupancy,
                        "state": "estimated",
                        "basis": "entry_exit_balance",
                    }
                ],
                "missing_camera_ids": [],
                "movement_available": True,
                "identification_available": True,
                "measurement_sources": [
                    {
                        "camera_id": camera.id,
                        "camera_name": camera.name,
                        "analysis_mode": "entrance_exit",
                        "available": True,
                        "occupancy": None,
                        "observed_at": None,
                    }
                    for camera in doorway_cameras
                ],
            },
            sort_keys=True,
        )
        return snapshots[occupancy]

    rows: list[tuple[Any, ...]] = []
    for index, (start, occupancy) in enumerate(points):
        end = points[index + 1][0] if index + 1 < len(points) else cover_to
        if end <= start:
            continue
        sources = snapshot(occupancy)
        rows.append((timestamp(start), timestamp(end), occupancy, "estimated", sources, sources))
    return rows


def _verify_day(day: BundleDay, metrics: Mapping[str, Any], visitors: Mapping[str, bool]) -> None:
    mismatches = [
        f"{key} expected {day.expected[key]} got {metrics.get(field)}"
        for key, field in EXPECTED_KEYS.items()
        if metrics.get(field) != day.expected[key]
    ]
    if mismatches:
        raise MockDataError(
            f"{day.business_date}: the rebuilt day does not match the bundle "
            f"({'; '.join(mismatches)}; {len(visitors)} visitors in the bundle)"
        )


def _verify_origins(draft: Mapping[str, Any], expected: Mapping[str, Mapping[str, int]]) -> None:
    for business_date, origin in draft["origins"].items():
        others = {
            sex: sum(int(origin[group][sex]) for group in ORIGIN_GROUPS)
            for sex in ("male", "female")
        }
        day = expected.get(business_date)
        if day is None:
            if any(others.values()):
                raise MockDataError(
                    f"draft {draft['key']}: origins for {business_date}, a day without visitors"
                )
            continue
        for sex in ("male", "female"):
            if others[sex] > day[sex]:
                raise MockDataError(
                    f"draft {draft['key']}: {business_date} has {others[sex]} {sex} visitors "
                    f"from elsewhere but only {day[sex]} {sex} visitors were counted"
                )


def _insert_submission(db: Any, submission: Mapping[str, Any]) -> None:
    """A delivered report, stored as the desktop stores its own submission once synced."""
    payload = submission["payload"]
    counting = payload.get("counting") if isinstance(payload.get("counting"), dict) else {}
    metrics = {
        "entries": submission["entries"],
        "exits": submission["exits"],
        "peak_occupancy": submission["peakOccupancy"],
        "unique_count": submission["uniqueCount"],
    }
    request_payload = {
        key: value for key, value in payload.items() if key not in {"counting", "metrics"}
    }
    digest = hashlib.sha256(
        json.dumps(
            {
                "report_id": submission["reportId"],
                "period": submission["period"],
                "notes": submission["notes"],
                "payload": request_payload,
                "metrics": metrics,
                "expected_snapshot_version": counting.get("snapshot_version"),
                "submitted_by_name": submission["submittedByName"],
                "submitted_by_position": submission["submittedByPosition"],
            },
            sort_keys=True,
            separators=(",", ":"),
        ).encode()
    ).hexdigest()
    db.execute(
        """insert into report_submissions (
            report_id,submission_id,period,submitted_at,entries,exits,
            peak_occupancy,unique_count,notes,submitted_by_name,submitted_by_position,
            payload_json,sync_status,synced_at)
            values (?,?,?,?,?,?,?,?,?,?,?,?,'synced',?)""",
        (
            submission["reportId"],
            submission["submissionId"],
            submission["period"],
            submission["submittedAt"],
            submission["entries"],
            submission["exits"],
            submission["peakOccupancy"],
            submission["uniqueCount"],
            submission["notes"],
            submission["submittedByName"],
            submission["submittedByPosition"],
            json.dumps(payload, sort_keys=True),
            submission["syncedAt"],
        ),
    )
    response = {
        **metrics,
        "report_id": submission["reportId"],
        "submission_id": submission["submissionId"],
        "period": submission["period"],
        "submitted_at": submission["submittedAt"],
        "submitted_by_name": submission["submittedByName"],
        "submitted_by_position": submission["submittedByPosition"],
        "sync_status": "pending_cloud_sync",
        "payload": payload,
        "counting": counting,
        "camera_breakdown": [],
    }
    db.execute(
        "insert into report_submission_snapshots values (?,?,?,?,?)",
        (
            submission["submissionId"],
            submission["reportId"],
            digest,
            json.dumps(response, sort_keys=True),
            submission["submittedAt"],
        ),
    )


# --- bundle parsing -----------------------------------------------------------------------


def _load_bundle(bundle: Path | str | Mapping[str, Any]) -> Mapping[str, Any]:
    if isinstance(bundle, Mapping):
        return bundle
    path = Path(bundle).expanduser()
    try:
        raw = json.loads(path.read_text(encoding="utf8"))
    except FileNotFoundError as error:
        raise MockDataError(f"bundle not found: {path}") from error
    except json.JSONDecodeError as error:
        raise MockDataError(f"bundle is not valid JSON: {path} ({error})") from error
    if not isinstance(raw, dict):
        raise MockDataError("bundle must be a JSON object")
    return raw


def _camera(raw: Any) -> BundleCamera:
    if not isinstance(raw, dict):
        raise MockDataError("each bundle camera must be an object")
    camera_id = raw.get("id")
    if isinstance(camera_id, bool) or not isinstance(camera_id, int) or camera_id <= 0:
        raise MockDataError(f"camera id must be a positive integer, got {camera_id!r}")
    mode = raw.get("mode", "entrance_exit")
    if mode not in {"entrance_exit", "open_space"}:
        raise MockDataError(f"camera {camera_id}: unknown mode {mode!r}")
    brand = raw.get("brand", "tapo")
    if brand not in CAMERA_BRANDS:
        raise MockDataError(f"camera {camera_id}: unknown brand {brand!r}")
    stream = raw.get("stream", "stream2")
    if stream not in {"stream1", "stream2"}:
        raise MockDataError(f"camera {camera_id}: stream must be stream1 or stream2")
    name = _text(raw, "name", f"camera {camera_id}")
    return BundleCamera(
        id=camera_id,
        name=name,
        zone=str(raw.get("zone") or name).strip(),
        mode=mode,
        brand=brand,
        host=_text(raw, "host", f"camera {camera_id}"),
        stream=stream,
    )


def _day(raw: Any, doorways: set[int], areas: set[int], now: datetime) -> BundleDay:
    if not isinstance(raw, dict):
        raise MockDataError("each bundle day must be an object")
    business_date = _text(raw, "date", "bundle day")
    try:
        date.fromisoformat(business_date)
    except ValueError as error:
        raise MockDataError(f"day date must be YYYY-MM-DD, got {business_date!r}") from error
    label = f"day {business_date}"
    cover_from = _instant(raw.get("coverFrom"), f"{label} coverFrom")
    cover_to = _instant(raw.get("coverTo"), f"{label} coverTo")
    if not cover_from < cover_to:
        raise MockDataError(f"{label}: coverFrom must be before coverTo")
    for at in (cover_from, cover_to - timedelta(microseconds=1)):
        if business_date_for(at) != business_date:
            raise MockDataError(f"{label}: the covered hours must lie inside that local date")
    expected_raw = raw.get("expected")
    if not isinstance(expected_raw, dict):
        raise MockDataError(f"{label}: expected figures are required")
    expected: dict[str, int] = {}
    for key in EXPECTED_KEYS:
        value = expected_raw.get(key)
        if isinstance(value, bool) or not isinstance(value, int) or value < 0:
            raise MockDataError(f"{label}: expected {key} must be a non-negative integer")
        expected[key] = value
    visits = tuple(
        _visit(item, label, business_date, doorways, cover_from, cover_to, now)
        for item in _list(raw, "visits", label)
    )
    first_entries: dict[str, datetime] = {}
    for visit in visits:
        known = first_entries.get(visit.visitor)
        if known is None or visit.entered_at < known:
            first_entries[visit.visitor] = visit.entered_at
    sightings = tuple(
        _sighting(item, label, business_date, areas, first_entries, cover_from, cover_to, now)
        for item in _list(raw, "sightings", label, required=False)
    )
    finalized = raw.get("finalized")
    if not isinstance(finalized, bool):
        raise MockDataError(f"{label}: finalized must be true or false")
    return BundleDay(
        business_date=business_date,
        finalized=finalized,
        cover_from=cover_from,
        cover_to=cover_to,
        visits=visits,
        expected=expected,
        sightings=sightings,
    )


def _sighting(
    raw: Any,
    label: str,
    business_date: str,
    areas: set[int],
    first_entries: Mapping[str, datetime],
    cover_from: datetime,
    cover_to: datetime,
    now: datetime,
) -> BundleSighting:
    """An open-space sighting of a visitor who already entered through a door that day."""
    if not isinstance(raw, dict):
        raise MockDataError(f"{label}: each sighting must be an object")
    visitor = _text(raw, "visitor", f"{label} sighting")
    where = f"{label} sighting of {visitor}"
    camera = raw.get("camera")
    if isinstance(camera, bool) or not isinstance(camera, int) or camera not in areas:
        raise MockDataError(
            f"{where}: camera must be one of the open-space cameras {sorted(areas)}"
        )
    seen_at = _instant(raw.get("at"), f"{where} at")
    entered = first_entries.get(visitor)
    if entered is None:
        raise MockDataError(f"{where}: the visitor has no visit that day")
    if business_date_for(seen_at) != business_date or not cover_from <= seen_at <= cover_to:
        raise MockDataError(f"{where}: {seen_at.isoformat()} is outside the covered hours")
    if seen_at < entered or seen_at > now:
        raise MockDataError(f"{where}: {seen_at.isoformat()} is before entering or after now")
    return BundleSighting(visitor=visitor, camera=camera, seen_at=seen_at)


def _visit(
    raw: Any,
    label: str,
    business_date: str,
    doorways: set[int],
    cover_from: datetime,
    cover_to: datetime,
    now: datetime,
) -> BundleVisit:
    if not isinstance(raw, dict):
        raise MockDataError(f"{label}: each visit must be an object")
    visitor = _text(raw, "visitor", f"{label} visit")
    where = f"{label} visitor {visitor}"
    female = raw.get("female")
    if not isinstance(female, bool):
        raise MockDataError(f"{where}: female must be true or false")
    in_camera = _doorway(raw.get("inCamera"), doorways, f"{where} inCamera")
    entered_at = _instant(raw.get("in"), f"{where} in")
    left_raw = raw.get("out")
    left_at = None if left_raw is None else _instant(left_raw, f"{where} out")
    out_camera = (
        None if left_at is None else _doorway(raw.get("outCamera"), doorways, f"{where} outCamera")
    )
    for at in (entered_at, left_at):
        if at is None:
            continue
        if business_date_for(at) != business_date:
            raise MockDataError(f"{where}: {at.isoformat()} is not on {business_date}")
        if at > now:
            raise MockDataError(f"{where}: {at.isoformat()} is after the bundle's now")
        if not cover_from <= at <= cover_to:
            raise MockDataError(f"{where}: {at.isoformat()} is outside the covered hours")
    if left_at is not None and left_at < entered_at:
        raise MockDataError(f"{where}: leaves before entering")
    return BundleVisit(
        visitor=visitor,
        female=female,
        in_camera=in_camera,
        entered_at=entered_at,
        out_camera=out_camera,
        left_at=left_at,
    )


def _draft(raw: Any) -> dict[str, Any]:
    if not isinstance(raw, dict):
        raise MockDataError("each draft must be an object")
    period = _text(raw, "period", "draft")
    if reporting_period_key(period) is None:
        raise MockDataError(f"draft period must use Month YYYY, got {period!r}")
    key = str(raw.get("key") or f"period:{period}")
    if key != f"period:{period}":
        raise MockDataError(f"draft key {key!r} must be 'period:{period}'")
    origins = raw.get("origins")
    if not isinstance(origins, dict):
        raise MockDataError(f"draft {key}: origins must be an object")
    for business_date, origin in origins.items():
        if not isinstance(origin, dict) or any(
            not isinstance(origin.get(group), dict)
            or any(
                isinstance(origin[group].get(sex), bool)
                or not isinstance(origin[group].get(sex), int)
                or origin[group][sex] < 0
                for sex in ("male", "female")
            )
            for group in ORIGIN_GROUPS
        ):
            raise MockDataError(f"draft {key}: origins for {business_date} are malformed")
    return {"key": key, "period": period, "origins": origins}


def _submission(raw: Any) -> dict[str, Any]:
    if not isinstance(raw, dict):
        raise MockDataError("each submission must be an object")
    report_id = _text(raw, "reportId", "submission")
    where = f"submission {report_id}"
    period = _text(raw, "period", where)
    if reporting_period_key(period) is None:
        raise MockDataError(f"{where}: period must use Month YYYY")
    figures: dict[str, int | None] = {}
    for key in ("entries", "exits", "peakOccupancy", "uniqueCount"):
        value = raw.get(key)
        if value is None and key != "uniqueCount":
            figures[key] = None
            continue
        if isinstance(value, bool) or not isinstance(value, int) or value < 0:
            raise MockDataError(f"{where}: {key} must be a non-negative integer")
        figures[key] = value
    payload = raw.get("payload")
    if not isinstance(payload, dict):
        raise MockDataError(f"{where}: payload must be an object")
    payload = {key: value for key, value in payload.items() if key != "localLedger"}
    reported = payload.get("metrics")
    if isinstance(reported, dict) and reported != {
        "entries": figures["entries"],
        "exits": figures["exits"],
        "peak": figures["peakOccupancy"],
        "unique": figures["uniqueCount"],
    }:
        raise MockDataError(f"{where}: payload metrics differ from the submission figures")
    if payload.get("period", period) != period:
        raise MockDataError(f"{where}: payload period differs from the submission period")
    notes = raw.get("notes", payload.get("notes", ""))
    submitted_by_name, submitted_by_position = _submitted_by(raw.get("submittedBy"), where)
    return {
        "reportId": report_id,
        "submissionId": _text(raw, "submissionId", where),
        "period": period,
        "submittedAt": timestamp(_instant(raw.get("submittedAt"), f"{where} submittedAt")),
        "syncedAt": timestamp(_instant(raw.get("syncedAt"), f"{where} syncedAt")),
        **figures,
        "notes": notes if isinstance(notes, str) else "",
        "submittedByName": submitted_by_name,
        "submittedByPosition": submitted_by_position,
        "payload": payload,
    }


def _submitted_by(raw: Any, where: str) -> tuple[str | None, str | None]:
    """The person a bundled report names as responsible; a bundle without one names nobody."""
    if raw is None:
        return None, None
    if not isinstance(raw, dict):
        raise MockDataError(f"{where}: submittedBy must be an object")
    name = raw.get("name")
    position = raw.get("position")
    if not isinstance(name, str) or len(name.strip()) < 2:
        raise MockDataError(f"{where}: submittedBy.name must be a name")
    if position is not None and not isinstance(position, str):
        raise MockDataError(f"{where}: submittedBy.position must be text")
    return name.strip(), (position.strip() or None) if position else None


def _doorway(value: Any, doorways: set[int], where: str) -> int:
    if isinstance(value, bool) or not isinstance(value, int) or value not in doorways:
        raise MockDataError(f"{where} {value!r} is not an Entry / Exit camera")
    return value


def _text(raw: Mapping[str, Any], key: str, where: str) -> str:
    value = raw.get(key)
    if not isinstance(value, str) or not value.strip():
        raise MockDataError(f"{where}: {key} is required")
    return value.strip()


def _list(raw: Mapping[str, Any], key: str, where: str, *, required: bool = True) -> list[Any]:
    value = raw.get(key)
    if value is None and not required:
        return []
    if not isinstance(value, list):
        raise MockDataError(f"{where}: {key} must be a list")
    return value


def _instant(value: Any, where: str) -> datetime:
    if not isinstance(value, str):
        raise MockDataError(f"{where} must be an ISO date-time")
    try:
        parsed = datetime.fromisoformat(value)
    except ValueError as error:
        raise MockDataError(f"{where} must be an ISO date-time, got {value!r}") from error
    if parsed.tzinfo is None:
        raise MockDataError(f"{where} must include a UTC offset")
    return parsed.astimezone(UTC)


# --- small helpers ------------------------------------------------------------------------


def _rng(*parts: str) -> random.Random:
    seed = hashlib.sha256(":".join(parts).encode()).digest()
    return random.Random(int.from_bytes(seed[:16], "big"))


def _uuid(rng: random.Random) -> str:
    return str(uuid.UUID(int=rng.getrandbits(128), version=4))


def _hex(rng: random.Random) -> str:
    return uuid.UUID(int=rng.getrandbits(128), version=4).hex


def _stream_url(camera: BundleCamera) -> str:
    main_stream = camera.stream == "stream1"
    if camera.brand == "tapo":
        return f"rtsp://{camera.host}/{camera.stream}"
    if camera.brand == "dahua":
        return (
            f"rtsp://{camera.host}:554/cam/realmonitor?channel=1&subtype={0 if main_stream else 1}"
        )
    if camera.brand == "tenda":
        return f"rtsp://{camera.host}:554/ch=1?subtype={0 if main_stream else 1}"
    return f"rtsp://{camera.host}:554/{camera.stream}"


def _tripwire_line(points: Iterable[tuple[float, float]]) -> dict[str, Any]:
    anchors = [{"x": x, "y": y} for x, y in points]
    return {
        "start": anchors[0],
        "end": anchors[-1],
        "points": anchors,
        "curve": "smooth",
        "sampledPoints": [dict(point) for point in anchors],
    }


def _default_tripwires(center: float) -> dict[str, Any]:
    """The renderer's default Entry and Exit lines (getDefaultTripwires)."""
    entry_x = max(5, center - 8)
    exit_x = min(95, center + 8)
    return {
        "entry": _tripwire_line(((entry_x, 12), (entry_x, 88))),
        "exit": _tripwire_line(((exit_x, 12), (exit_x, 88))),
    }


def _parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(
        prog="mock-data",
        description=(
            "Development only: load a prepared desktop ledger into one enterprise's local "
            "TANAW database. Close the TANAW desktop application first."
        ),
    )
    parser.add_argument(
        "--app-data-dir",
        type=Path,
        help="Override Electron's user-data directory. Defaults to the current operating "
        "system's desktop-tanaw directory (or TANAW_APP_DATA_DIR).",
    )
    subparsers = parser.add_subparsers(dest="command", required=True)
    seed = subparsers.add_parser(
        "seed", help="Replace the bundle enterprise's local database with the bundle's ledger."
    )
    seed.add_argument("--bundle", type=Path, required=True, help="Desktop bundle JSON file.")
    seed.add_argument(
        "--app-data-dir",
        type=Path,
        dest="app_data_dir",
        default=argparse.SUPPRESS,
        help="Same as the top-level option.",
    )
    seed.add_argument(
        "--skip-running-check",
        action="store_true",
        help="Skip the check that the desktop ML service is not running.",
    )
    return parser


if __name__ == "__main__":
    main(sys.argv[1:])
