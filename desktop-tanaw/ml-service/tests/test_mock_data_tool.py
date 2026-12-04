"""The development ledger importer (app/tools/mock_data.py)."""

import json
import random
import re
import socket
import sqlite3
from collections.abc import Iterator
from contextlib import closing
from datetime import UTC, date, datetime, time, timedelta
from pathlib import Path
from time import perf_counter
from typing import Any
from zoneinfo import ZoneInfo

import pytest

from app.storage.local_data_store import LocalDataStore
from app.storage.local_database import LocalDatabase
from app.storage.repositories.camera_repository import CameraRepository
from app.storage.repositories.establishment_report_repository import (
    EstablishmentReportRepository,
)
from app.storage.repositories.establishment_repository import EstablishmentRepository
from app.storage.repositories.report_draft_repository import ReportDraftRepository
from app.tools.local_data_cli import safe_scope
from app.tools.mock_data import (
    BUNDLE_FORMAT,
    MockDataError,
    main,
    seed_desktop_bundle,
)

MANILA = ZoneInfo("Asia/Manila")
ENTERPRISE_ID = "balon_ni_lolo_uweng_001@tanaw.sanpedro"
NOW = datetime(2026, 11, 30, 18, 0, tzinfo=MANILA)
OPENS, CLOSES = time(7, 0), time(20, 0)
CAMERAS = [
    {
        "id": 1,
        "name": "Main Gate",
        "zone": "Main Gate",
        "mode": "entrance_exit",
        "brand": "tapo",
        "host": "192.168.1.64",
        "stream": "stream1",
    },
    {
        "id": 2,
        "name": "Side Gate",
        "zone": "Side Gate",
        "mode": "entrance_exit",
        "brand": "tapo",
        "host": "192.168.1.65",
        "stream": "stream1",
    },
]
RANDOM_DAYS = {
    date(2026, 7, 15): 60,
    date(2026, 10, 3): 45,
    date(2026, 11, 20): 50,
    date(2026, 11, 27): 40,
    date(2026, 11, 29): 55,
    date(2026, 11, 30): 70,
}
# Words that must never reach stored values a person can see.
RESERVED_WORDS = re.compile(r"\b(sample|mock|demo|test)\b", re.IGNORECASE)


def _iso(value: datetime) -> str:
    return value.astimezone(UTC).isoformat()


def _visit(
    visitor: str, female: bool, in_camera: int, entered: datetime, out_camera: int, left: Any
) -> dict[str, Any]:
    return {
        "visitor": visitor,
        "female": female,
        "inCamera": in_camera,
        "in": _iso(entered),
        "outCamera": out_camera if left is not None else None,
        "out": _iso(left) if left is not None else None,
        "repeat": False,
    }


def _random_visits(day: date, count: int, now: datetime) -> list[dict[str, Any]]:
    rng = random.Random(f"visits:{day.isoformat()}")
    opens = datetime.combine(day, OPENS, MANILA)
    closes = datetime.combine(day, CLOSES, MANILA)
    visits: list[dict[str, Any]] = []
    for index in range(count):
        visitor = f"v-{rng.getrandbits(48):012x}"
        female = rng.random() < 0.5
        entered = opens + timedelta(seconds=rng.randint(60, 11 * 3600))
        left: datetime | None = min(
            entered + timedelta(minutes=rng.randint(20, 90)), closes - timedelta(minutes=1)
        )
        visits.append(
            _visit(visitor, female, rng.choice((1, 2)), entered, rng.choice((1, 2)), left)
        )
        assert left is not None
        # About one visitor in eight comes back after leaving.
        back = left + timedelta(minutes=rng.randint(10, 20))
        if index % 8 == 3 and back + timedelta(minutes=20) < closes:
            again = {
                **_visit(visitor, female, 1, back, 2, back + timedelta(minutes=15)),
                "repeat": True,
            }
            visits.append(again)
        # A few exits are never observed.
        if index % 25 == 7:
            visits[-1] = {**visits[-1], "out": None, "outCamera": None}
    kept = []
    for visit in visits:
        if datetime.fromisoformat(visit["in"]) > now:
            continue
        if visit["out"] is not None and datetime.fromisoformat(visit["out"]) > now:
            visit = {**visit, "out": None, "outCamera": None}
        kept.append(visit)
    return kept


def _expected(visits: list[dict[str, Any]]) -> dict[str, int]:
    events = []
    for visit in visits:
        events.append((visit["in"], 0))
        if visit["out"] is not None:
            events.append((visit["out"], 1))
    balance = peak = 0
    for _, kind in sorted(events):
        balance = balance + 1 if kind == 0 else max(0, balance - 1)
        peak = max(peak, balance)
    sexes = {visit["visitor"]: visit["female"] for visit in visits}
    female = sum(sexes.values())
    return {
        "entries": len(visits),
        "exits": sum(visit["out"] is not None for visit in visits),
        "unique": len(sexes),
        "male": len(sexes) - female,
        "female": female,
        "peak": peak,
    }


def _day(day: date, visits: list[dict[str, Any]], now: datetime) -> dict[str, Any]:
    today = now.astimezone(MANILA).date()
    cover_to = min(datetime.combine(day, CLOSES, MANILA), now)
    return {
        "date": day.isoformat(),
        "finalized": day < today,
        "coverFrom": _iso(datetime.combine(day, OPENS, MANILA)),
        "coverTo": _iso(cover_to),
        "visits": visits,
        "expected": _expected(visits),
    }


def _tie_day() -> dict[str, Any]:
    """One visitor enters at the very instant another leaves: entries apply first."""
    day = date(2026, 11, 28)
    at = datetime.combine(day, time(10, 0), MANILA)
    visits = [
        _visit("v-a1", True, 1, at - timedelta(hours=1), 2, at),
        _visit("v-b2", False, 2, at, 1, at + timedelta(minutes=30)),
        _visit("v-c3", True, 1, at + timedelta(hours=2), 1, at + timedelta(hours=3)),
        {
            **_visit("v-c3", True, 2, at + timedelta(hours=3, minutes=15), 1, None),
            "repeat": True,
        },
    ]
    result = _day(day, visits, NOW)
    assert result["expected"]["peak"] == 2
    return result


def build_bundle(
    days: dict[date, int] | None = None, now: datetime = NOW, *, extras: bool = True
) -> dict[str, Any]:
    day_rows = [
        _day(day, _random_visits(day, count, now), now)
        for day, count in sorted((days or RANDOM_DAYS).items())
    ]
    base = {
        "format": BUNDLE_FORMAT,
        "generatedAt": _iso(now),
        "now": now.isoformat(),
        "enterpriseId": ENTERPRISE_ID,
        "enterpriseName": "Balon ni Lolo Uweng",
        "timezone": "Asia/Manila",
        "cameras": CAMERAS,
        "days": day_rows,
        "drafts": [],
        "submissions": [],
    }
    if not extras:
        return base
    day_rows.append(_tie_day())
    day_rows.sort(key=lambda item: item["date"])
    july = next(item for item in day_rows if item["date"] == "2026-07-15")["expected"]
    november_20 = next(item for item in day_rows if item["date"] == "2026-11-20")["expected"]
    demo = {
        "thisProvMale": str(july["male"] - 3),
        "thisProvFemale": str(july["female"] - 2),
        "otherProvMale": "2",
        "otherProvFemale": "2",
        "foreignMale": "1",
        "foreignFemale": "0",
        "thisProvUnspecified": "0",
    }
    return {
        **base,
        "drafts": [
            {
                "key": "period:November 2026",
                "period": "November 2026",
                "origins": {
                    "2026-11-20": {
                        "otherCity": {"male": 2, "female": 3},
                        "otherProvince": {"male": 1, "female": min(1, november_20["female"])},
                        "foreign": {"male": 0, "female": 0},
                    }
                },
            }
        ],
        "submissions": [
            {
                "reportId": "REP-3f9a2c1b-7d4",
                "submissionId": "6f1c2b9e-1d4a-4c7e-9a51-0c2f8e7d3b61",
                "period": "July 2026",
                "submittedAt": "2026-08-05T02:14:09+00:00",
                "syncedAt": "2026-08-05T02:14:31+00:00",
                "entries": july["entries"],
                "exits": july["exits"],
                "peakOccupancy": july["peak"],
                "uniqueCount": july["unique"],
                "notes": "",
                "submittedBy": {"name": "Ana Liza Reyes", "position": "Front desk officer"},
                "payload": {
                    "attractionCode": "901",
                    "attractionDescription": "Heritage well",
                    "auditTrail": [
                        {
                            "time": "Aug 5, 2026, 10:14 AM",
                            "action": "Report Submitted",
                            "actor": "Enterprise User",
                        }
                    ],
                    "counting": {"snapshot_version": "a" * 64, "unique_count": july["unique"]},
                    "demo": demo,
                    "metrics": {
                        "entries": july["entries"],
                        "exits": july["exits"],
                        "peak": july["peak"],
                        "unique": july["unique"],
                    },
                    "notes": "",
                    "origins": {},
                    "period": "July 2026",
                    "status": "Submitted",
                    "var1": {
                        "thisCityMale": "0",
                        "thisCityFemale": "0",
                        "thisCityUnspecified": "0",
                    },
                },
            }
        ],
    }


def _enterprise_root(app_data_dir: Path) -> Path:
    return app_data_dir / "ml-service" / "enterprises" / safe_scope(ENTERPRISE_ID)


def _month(year: int, month: int) -> tuple[datetime, datetime]:
    begin = datetime(year, month, 1, tzinfo=MANILA)
    end = datetime(year + (month == 12), 1 if month == 12 else month + 1, 1, tzinfo=MANILA)
    return begin, end


def test_seeded_days_match_the_bundle_and_read_like_desktop_data(tmp_path: Path) -> None:
    bundle = build_bundle()
    result = seed_desktop_bundle(bundle, tmp_path, skip_running_check=True)

    assert result["daysWritten"] == len(bundle["days"])
    assert result["submissions"] == 1 and result["drafts"] == 1
    assert Path(result["databasePath"]).parent == _enterprise_root(tmp_path)
    database = LocalDatabase(str(tmp_path), ENTERPRISE_ID)
    repository = EstablishmentRepository(database)
    days: dict[str, dict[str, Any]] = {}
    for year, month in ((2026, 7), (2026, 10), (2026, 11)):
        for day in repository.summary(*_month(year, month))["days"]:
            days[day["business_date"]] = day
    for item in bundle["days"]:
        day = days[item["date"]]
        expected = item["expected"]
        assert (
            day["entries"],
            day["exits"],
            day["unique_count"],
            day["male_count"],
            day["female_count"],
            day["peak_occupancy"],
        ) == (
            expected["entries"],
            expected["exits"],
            expected["unique"],
            expected["male"],
            expected["female"],
            expected["peak"],
        ), item["date"]
        assert day["finalized"] is item["finalized"]
        assert day["identification_state"] == "available"
        assert day["reconciliation_state"] == "estimated"
        assert day["sex_estimation_state"] == "estimated"
        assert {source["camera_name"] for source in day["source_breakdown"]} <= {
            "Main Gate",
            "Side Gate",
        }
    assert days["2026-11-28"]["repeat_entry_count"] == 1

    # Today's hourly activity and live balance come from the retained observations.
    today = bundle["days"][-1]
    begin = datetime(2026, 11, 30, tzinfo=MANILA)
    hourly = repository.hourly(begin, begin + timedelta(days=1), NOW)
    assert hourly["state"] == "available"
    assert sum(hour["entries"] for hour in hourly["hours"]) == today["expected"]["entries"]
    assert any(hour["peak_occupancy"] for hour in hourly["hours"])
    open_visits = today["expected"]["entries"] - today["expected"]["exits"]
    assert repository.today_balance(NOW) == open_visits > 0

    # Only the last 30 days keep raw observations; older days stay as finalized summaries.
    with closing(sqlite3.connect(database.path)) as db:
        oldest = db.execute("select min(business_date) from establishment_observations").fetchone()
        backup = db.execute("select reconciled from server_backup_state").fetchone()
    assert oldest[0] >= "2026-10-31"
    assert backup == (0,)

    reports = EstablishmentReportRepository(database)
    assert [item["period"] for item in reports.periods()] == [
        "November 2026",
        "October 2026",
        "July 2026",
    ]

    draft = ReportDraftRepository(database).get("period:November 2026")
    assert draft is not None
    assert draft["report_id"] is None
    assert draft["payload"] == {"origins": bundle["drafts"][0]["origins"], "version": 2}

    store = LocalDataStore(str(tmp_path), ENTERPRISE_ID)
    [submission] = store.list_report_submissions()
    assert submission["report_id"] == "REP-3f9a2c1b-7d4"
    assert submission["sync_status"] == "synced"
    assert submission["synced_at"] == "2026-08-05T02:14:31+00:00"
    assert submission["unique_count"] == bundle["submissions"][0]["uniqueCount"]
    assert "localLedger" not in submission["payload"]
    assert submission["payload"]["demo"] == bundle["submissions"][0]["payload"]["demo"]
    assert submission["submitted_by_name"] == "Ana Liza Reyes"
    assert submission["submitted_by_position"] == "Front desk officer"

    cameras = CameraRepository(database).list_profiles()
    assert [camera["name"] for camera in cameras] == ["Main Gate", "Side Gate"]
    assert all(camera["status"] == "stopped" for camera in cameras)
    assert cameras[0]["rtsp"] == "rtsp://192.168.1.64/stream1"
    assert set(cameras[0]["config"]["tripwires"]) == {"entry", "exit"}
    assert "username" not in cameras[0] and "password" not in cameras[0]


def test_stored_values_carry_no_placeholder_wording(tmp_path: Path) -> None:
    result = seed_desktop_bundle(build_bundle(), tmp_path, skip_running_check=True)

    with closing(sqlite3.connect(result["databasePath"])) as db:
        tables = [row[0] for row in db.execute("select name from sqlite_master where type='table'")]
        for table in tables:
            for row in db.execute(f'select * from "{table}"'):
                for value in row:
                    for text in _stored_strings(value):
                        assert not RESERVED_WORDS.search(text), (table, text)


def _stored_strings(value: Any) -> Iterator[str]:
    """String values (not JSON keys, which are a fixed contract) of one stored column."""
    if not isinstance(value, str):
        return
    try:
        parsed = json.loads(value)
    except ValueError:
        yield value
        return
    stack = [parsed]
    while stack:
        item = stack.pop()
        if isinstance(item, dict):
            stack.extend(item.values())
        elif isinstance(item, list):
            stack.extend(item)
        elif isinstance(item, str):
            yield item


def test_refuses_while_the_desktop_service_listens(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    bundle_path = tmp_path / "bundle.json"
    bundle_path.write_text(json.dumps(build_bundle()), encoding="utf8")
    with socket.socket() as server:
        server.bind(("127.0.0.1", 0))
        server.listen()
        port = server.getsockname()[1]

        with pytest.raises(MockDataError, match="desktop service is running"):
            seed_desktop_bundle(bundle_path, tmp_path, port=port)
        monkeypatch.setenv("TANAW_ML_SERVICE_PORT", str(port))
        with pytest.raises(SystemExit) as exited:
            main(["seed", "--bundle", str(bundle_path), "--app-data-dir", str(tmp_path)])
        assert exited.value.code == 1

    assert not _enterprise_root(tmp_path).exists()


def test_cli_seeds_and_prints_a_json_summary(
    tmp_path: Path, capsys: pytest.CaptureFixture[str]
) -> None:
    bundle_path = tmp_path / "bundle.json"
    bundle_path.write_text(json.dumps(build_bundle()), encoding="utf8")

    main(
        [
            "seed",
            "--bundle",
            str(bundle_path),
            "--app-data-dir",
            str(tmp_path),
            "--skip-running-check",
        ]
    )

    summary = json.loads(capsys.readouterr().out)
    assert summary["enterpriseId"] == ENTERPRISE_ID
    assert summary["daysWritten"] == 7
    assert summary["observations"] > summary["visits"]
    assert Path(summary["databasePath"]).exists()


def test_rerun_replaces_the_enterprise_folder(tmp_path: Path) -> None:
    bundle = build_bundle()
    first = seed_desktop_bundle(bundle, tmp_path, skip_running_check=True)
    root = _enterprise_root(tmp_path)
    (root / "leftover.txt").write_text("stale", encoding="utf8")
    with closing(sqlite3.connect(first["databasePath"])) as db:
        db.execute(
            "insert into report_drafts values ('period:October 2026','October 2026',null,'{}','x')"
        )
        db.commit()

    second = seed_desktop_bundle(bundle, tmp_path, skip_running_check=True)

    assert second["replacedExistingFolder"] is True
    assert not (root / "leftover.txt").exists()
    assert second["retained"] == first["retained"]
    database = LocalDatabase(str(tmp_path), ENTERPRISE_ID)
    assert ReportDraftRepository(database).get("period:October 2026") is None
    with closing(sqlite3.connect(second["databasePath"])) as db:
        rows = db.execute(
            "select business_date,metrics_json from establishment_daily_summaries "
            "order by business_date"
        ).fetchall()
    assert [row[0] for row in rows] == [item["date"] for item in bundle["days"]]


def test_a_day_that_does_not_rebuild_as_expected_fails_loudly(tmp_path: Path) -> None:
    bundle = build_bundle()
    bundle["days"][1]["expected"]["entries"] += 1

    with pytest.raises(MockDataError, match=r"2026-10-03: .*entries expected"):
        seed_desktop_bundle(bundle, tmp_path, skip_running_check=True)

    assert not _enterprise_root(tmp_path).exists()


def test_a_failed_rerun_keeps_the_previous_ledger(tmp_path: Path) -> None:
    first = seed_desktop_bundle(build_bundle(), tmp_path, skip_running_check=True)
    broken = build_bundle()
    broken["days"][1]["expected"]["entries"] += 1

    with pytest.raises(MockDataError):
        seed_desktop_bundle(broken, tmp_path, skip_running_check=True)

    assert Path(first["databasePath"]).exists()
    assert not (tmp_path / ".generated-ledger-staging").exists()


def test_never_replaces_a_folder_it_did_not_create(tmp_path: Path) -> None:
    root = _enterprise_root(tmp_path)
    root.mkdir(parents=True)
    (root / "tanaw_desktop.sqlite3").write_bytes(b"real counts")

    with pytest.raises(MockDataError, match="did not create"):
        seed_desktop_bundle(build_bundle(), tmp_path, skip_running_check=True)

    assert (root / "tanaw_desktop.sqlite3").read_bytes() == b"real counts"


def test_exit_rows_share_their_visits_decision(tmp_path: Path) -> None:
    result = seed_desktop_bundle(build_bundle(), tmp_path, skip_running_check=True)

    with closing(sqlite3.connect(result["databasePath"])) as db:
        rows = db.execute(
            "select visitor_id, business_date, kind, reid_decision from "
            "establishment_observations order by first_at"
        ).fetchall()
    first: dict[tuple[str, str, str], str] = {}
    for visitor, day, kind, decision in rows:
        first.setdefault((visitor, day, kind), decision)
    exits = [key for key in first if key[2] == "exit"]
    assert exits
    # A visitor's first exit belongs to their first visit, so it is "new" like that entry.
    assert all(first[key] == first[(key[0], key[1], "entry")] for key in exits)


def test_rejects_visits_after_the_bundle_clock(tmp_path: Path) -> None:
    bundle = build_bundle()
    today = bundle["days"][-1]
    today["visits"].append(
        _visit("v-late", True, 1, NOW + timedelta(minutes=5), 1, None),
    )

    with pytest.raises(MockDataError, match="after the bundle's now"):
        seed_desktop_bundle(bundle, tmp_path, skip_running_check=True)


def test_rejects_origins_beyond_the_counted_visitors(tmp_path: Path) -> None:
    bundle = build_bundle()
    origins = bundle["drafts"][0]["origins"]["2026-11-20"]
    origins["foreign"]["male"] = 10_000

    with pytest.raises(MockDataError, match="from elsewhere"):
        seed_desktop_bundle(bundle, tmp_path, skip_running_check=True)


GARDEN = {
    "id": 3,
    "name": "Garden Shrine",
    "zone": "Garden Shrine",
    "mode": "open_space",
    "brand": "tapo",
    "host": "192.168.1.66",
    "stream": "stream1",
}


def _with_sightings(bundle: dict[str, Any], date_text: str, share: int = 3) -> list[str]:
    """Adds the open-space camera and sights every ``share``-th visitor of that day once."""
    bundle["cameras"] = [*CAMERAS, GARDEN]
    day = next(item for item in bundle["days"] if item["date"] == date_text)
    firsts = [visit for visit in day["visits"] if not visit["repeat"]]
    seen = firsts[::share]
    day["sightings"] = [
        {
            "visitor": visit["visitor"],
            "camera": 3,
            "at": _iso(datetime.fromisoformat(visit["in"]) + timedelta(minutes=5)),
        }
        for visit in seen
    ]
    return [visit["visitor"] for visit in seen]


def test_open_space_sightings_fill_their_camera_and_leave_the_day_unchanged(
    tmp_path: Path,
) -> None:
    bundle = build_bundle()
    sighted = _with_sightings(bundle, "2026-11-20")
    expected = next(item for item in bundle["days"] if item["date"] == "2026-11-20")["expected"]

    result = seed_desktop_bundle(bundle, tmp_path, skip_running_check=True)

    repository = EstablishmentRepository(LocalDatabase(str(tmp_path), ENTERPRISE_ID))
    [day] = [
        item
        for item in repository.summary(*_month(2026, 11))["days"]
        if item["business_date"] == "2026-11-20"
    ]
    assert (day["entries"], day["exits"], day["unique_count"], day["peak_occupancy"]) == (
        expected["entries"],
        expected["exits"],
        expected["unique"],
        expected["peak"],
    )
    [garden] = [source for source in day["source_breakdown"] if source["camera_id"] == 3]
    assert garden["analysis_modes"] == ["open_space"]
    assert garden["entries"] is None and garden["exits"] is None
    assert garden["unique_count"] == len(set(sighted))
    # Reports reads the camera's visitors through the same per-camera figures.
    assert repository.camera_unique_count(3, "2026-11-20") == len(set(sighted))
    with closing(sqlite3.connect(result["databasePath"])) as db:
        rows = db.execute(
            "select analysis_mode, reid_decision, arrival_observed, departure_observed "
            "from establishment_observations where kind='area_visit'"
        ).fetchall()
    assert rows == [("open_space", "matched_existing", 0, 0)] * len(sighted)


def test_rejects_a_sighting_of_someone_who_never_entered(tmp_path: Path) -> None:
    bundle = build_bundle()
    _with_sightings(bundle, "2026-11-20")
    day = next(item for item in bundle["days"] if item["date"] == "2026-11-20")
    day["sightings"].append({**day["sightings"][0], "visitor": "v-nobody"})

    with pytest.raises(MockDataError, match="no visit that day"):
        seed_desktop_bundle(bundle, tmp_path, skip_running_check=True)


def test_half_year_import_time(tmp_path: Path) -> None:
    """About 180 days of 300 visitors each; timed for the log, not asserted."""
    today = NOW.date()
    days = {today - timedelta(days=offset): 300 for offset in range(180)}
    started = perf_counter()
    bundle = build_bundle(days, extras=False)
    built = perf_counter() - started

    result = seed_desktop_bundle(bundle, tmp_path, skip_running_check=True)

    print(
        f"\nmock-data import: {result['daysWritten']} days, {result['visits']} visits, "
        f"{result['observations']} observations in {result['elapsedSeconds']} s "
        f"(bundle built in {built:.2f} s)"
    )
    assert result["daysWritten"] == 180
