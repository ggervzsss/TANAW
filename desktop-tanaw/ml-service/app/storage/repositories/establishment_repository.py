"""Anonymous camera observations and retained establishment daily summaries.

Counting is deliberately simple. Every Entry / Exit camera feeds one shared
establishment balance, Open Space cameras add the people inside their zones, and
a recognized visitor counts once per business day across all cameras.
"""

import hashlib
import json
import threading
from collections import Counter
from datetime import UTC, datetime, timedelta
from sqlite3 import Connection
from time import monotonic
from typing import Any
from uuid import uuid4
from zoneinfo import ZoneInfo

from app.analytics.clock import CONTINUITY_LIMIT_SECONDS, clock_discontinuous
from app.analytics.establishment_hourly import hourly_activity
from app.analytics.establishment_movements import daily_movements
from app.analytics.restored_day import (
    DEDUP_RESTARTED_KEY,
    DOORWAY_CHECKPOINT_KEY,
    DOORWAY_CORRECTION_ROWID_KEY,
    RESTORED_BASELINE_KEY,
    merge_restored_day,
    open_space_unique_count,
)
from app.analytics.visitor_sex import daily_sex_counts
from app.attributes.sex_estimator import SEX_VIEWS_KEY
from app.config.report_config import DoorwayCheckpoint
from app.storage.local_database import LocalDatabase

TIMEZONE = ZoneInfo("Asia/Manila")
POLICY_VERSION = 3
COUNTING_BASIS = "sum_of_daily_establishment_unique_visitors"
# Observations and occupancy intervals are kept this many days; see ``cleanup``.
RETENTION_DAYS = 30
HOURLY_MAX_DAYS = 31

# When each day's summary was last rebuilt (monotonic), per database file; updated on commit.
_LAST_REBUILT: dict[str, dict[str, float]] = {}
_LAST_REBUILT_LOCK = threading.Lock()
# A day whose only change is the 1 Hz occupancy checkpoint (peak occupancy and coverage) is
# rebuilt at most this often by live reads; reports and exports always rebuild it.
INTERVAL_REBUILD_SECONDS = 15.0


def snapshot_digest(value: dict[str, Any]) -> str:
    """Whole-valued floats survive a JSON round trip through browser number types."""

    def normalize(item: Any) -> Any:
        if isinstance(item, dict):
            return {key: normalize(part) for key, part in item.items() if key != "snapshot_version"}
        if isinstance(item, list):
            return [normalize(part) for part in item]
        if isinstance(item, float) and item.is_integer():
            return int(item)
        return item

    return hashlib.sha256(
        json.dumps(
            normalize(value), sort_keys=True, separators=(",", ":"), allow_nan=False
        ).encode()
    ).hexdigest()


# Live camera figures are rescanned at most this often while the database keeps changing.
CAMERA_FIGURES_MAX_AGE_SECONDS = 2.0
_EMPTY_CAMERA_FIGURES = {
    "entries": 0,
    "exits": 0,
    "estimated_unique_count": 0,
    "confirmed_unique_count": 0,
    "degraded_unique_count": 0,
    "repeat_entry_count": 0,
}


def timestamp(value: datetime) -> str:
    if value.tzinfo is None:
        raise ValueError("Establishment observations require timezone-aware timestamps.")
    return value.astimezone(UTC).isoformat()


def business_date_for(value: datetime) -> str:
    return value.astimezone(TIMEZONE).date().isoformat()


class EstablishmentRepository:
    def __init__(self, database: LocalDatabase) -> None:
        self.database = database
        self._changed_key = str(database.path.resolve())
        self._balance_cache: (
            tuple[tuple[str, int], datetime | None, datetime | None, int] | None
        ) = None
        self._checkpoint_clock: tuple[datetime, float] | None = None
        self._camera_figures: (
            tuple[str, int, int, float, dict[tuple[int, str], dict[str, int]]] | None
        ) = None

    def mark_day_changed(
        self, business_date: str, now: datetime, *, observations: bool = True
    ) -> None:
        """Note that a day's inputs changed; its summary is rebuilt before it is read.

        Recorded in the caller's transaction, so it commits or rolls back with the inputs.
        ``observations=False`` marks a change to occupancy intervals only (the checkpoint).
        """
        if observations:
            # Live camera figures are recomputed once this change is visible to other readers.
            self.database.after_commit(self.invalidate_camera_figures)
        with self.database.connection() as db:
            db.execute(
                "insert into establishment_dirty_days (business_date,marked_at,observations) "
                "values (?,?,?) on conflict(business_date) do update set "
                "marked_at=max(marked_at,excluded.marked_at),"
                "observations=max(observations,excluded.observations)",
                (business_date, timestamp(now), int(observations)),
            )

    def rebuild_changed_days(self, *, fresh: bool = True) -> int:
        """Rebuild the days marked as changed; returns how many days were rebuilt.

        With ``fresh=False`` (live views), a day whose only change is new occupancy intervals
        waits until ``INTERVAL_REBUILD_SECONDS`` after its last rebuild. Reports, exports, and
        finalization use the default and always see every change.

        The marks are cleared in the same transaction as the rebuilt summaries: a failure or
        an outer rollback keeps every mark for the next attempt, and a reader that still sees
        a mark waits on the SQLite writer until the rebuild has committed.
        """
        with self.database.connection() as db:
            if not self._due_days(db, fresh):
                return 0
        with self.database.transaction() as db:
            due = self._due_days(db, fresh)
            for business_date, marked_at in due:
                self.rebuild_day(business_date, datetime.fromisoformat(marked_at))
                db.execute(
                    "delete from establishment_dirty_days where business_date=?",
                    (business_date,),
                )
            rebuilt_days = [day for day, _ in due]
            self.database.after_commit(lambda: self._record_rebuilt(rebuilt_days))
        return len(due)

    def _due_days(self, db: Any, fresh: bool) -> list[tuple[str, str]]:
        rows = db.execute(
            "select business_date,marked_at,observations from establishment_dirty_days "
            "order by business_date"
        ).fetchall()
        if fresh:
            return [(str(row[0]), str(row[1])) for row in rows]
        with _LAST_REBUILT_LOCK:
            rebuilt = dict(_LAST_REBUILT.get(self._changed_key, {}))
        now = monotonic()
        return [
            (str(row[0]), str(row[1]))
            for row in rows
            if row[2] or now - rebuilt.get(str(row[0]), float("-inf")) >= INTERVAL_REBUILD_SECONDS
        ]

    def _record_rebuilt(self, days: list[str]) -> None:
        with _LAST_REBUILT_LOCK:
            rebuilt = _LAST_REBUILT.setdefault(self._changed_key, {})
            for day in days:
                rebuilt[day] = monotonic()

    def rebuild_recent_days(self, now: datetime) -> None:
        """Rebuild today and yesterday from their observations.

        Pending work, including interval-only days, is kept in ``establishment_dirty_days``
        across restarts; this also refreshes days whose summaries predate a policy change.
        """
        yesterday = (now.astimezone(TIMEZONE).date() - timedelta(days=1)).isoformat()
        with self.database.connection() as db:
            days = [
                row[0]
                for row in db.execute(
                    "select distinct business_date from establishment_observations "
                    "where business_date>=?",
                    (yesterday,),
                )
            ]
        for business_date in days:
            self.rebuild_day(business_date, now)

    def camera_visitor_estimate(self, camera_id: int, business_date: str) -> dict[str, int]:
        """A doorway camera's visitors that day, counted as the establishment report counts them."""
        figures = self.camera_day_figures(camera_id, business_date, "entrance_exit")
        return {
            key: int(figures[key])
            for key in (
                "estimated_unique_count",
                "confirmed_unique_count",
                "degraded_unique_count",
                "repeat_entry_count",
            )
        }

    def camera_day_figures(
        self, camera_id: int, business_date: str, analysis_mode: str = "entrance_exit"
    ) -> dict[str, int]:
        """One camera's figures for a business day, on the same rules as the daily report.

        Only the camera's observations in ``analysis_mode`` count, so a camera switched from
        doorway to zone today keeps the two measurements apart. Entries and exits are its
        doorway movements on that Asia/Manila day, plus the camera's share of a day restored
        from a backup. Visitors use the report's visitor units: a confirmed visitor (confirmed
        anywhere that day) or, for an observation never identified, its physical track counted
        once. Uncertain identities waiting for a decision are left out, and exits never add
        visitors. Camera figures are not additive: one visitor seen by two cameras is on both.
        """
        figures = self._camera_day_figures(business_date).get((camera_id, analysis_mode))
        return dict(figures) if figures is not None else dict(_EMPTY_CAMERA_FIGURES)

    def camera_day_movements(self, camera_id: int, business_date: str) -> tuple[int, int] | None:
        """A doorway camera's entries and exits that day, or None without any evidence yet."""
        figures = self._camera_day_figures(business_date).get((camera_id, "entrance_exit"))
        return None if figures is None else (figures["entries"], figures["exits"])

    def _camera_day_figures(self, business_date: str) -> dict[tuple[int, str], dict[str, int]]:
        """Every camera's figures for a day, from one scan, reused while nothing changed.

        Live views poll several times a second, and the 1 Hz occupancy checkpoint changes the
        database every second; a day-long scan per camera per change would grow with the day.
        So one scan serves all cameras. A change to observations (``mark_day_changed``) or a
        doorway entry's identity being settled in the ledger forces a fresh scan; any other
        write is picked up within ``CAMERA_FIGURES_MAX_AGE_SECONDS``.
        """
        version = self.database.change_version
        observations = self.database.observation_version
        cached = self._camera_figures
        if cached is not None and cached[0] == business_date and cached[1] == observations:
            _, _, cached_version, computed_at, cached_figures = cached
            if cached_version == version or (
                monotonic() - computed_at < CAMERA_FIGURES_MAX_AGE_SECONDS
            ):
                return cached_figures
        begin, end = day_bounds(business_date)
        # One read snapshot for movements, identities, and a restored baseline; only the
        # columns the figures need.
        with self.database.connection() as db:
            if not self.database.in_transaction:
                db.execute("begin")
            # A doorway entry is saved the moment it is crossed, before its visitor is known;
            # the ledger marks it pending until identification settles it (within seconds).
            rows = db.execute(
                "select o.camera_id,o.analysis_mode,o.kind,o.arrival_observed,"
                "o.departure_observed,o.first_at,coalesce(o.ended_at,o.last_at),o.visitor_id,"
                "o.track_key,o.identity_confidence,"
                "coalesce(e.reid_decision='pending' and e.submitted_report_id is null,0) "
                "from establishment_observations o "
                "left join count_events e on e.event_id=o.observation_id "
                "where o.business_date=? and o.qualified=1",
                (business_date,),
            ).fetchall()
            restored = db.execute(
                "select metrics_json from establishment_daily_summaries "
                "where business_date=? and finalized=0",
                (business_date,),
            ).fetchone()
        day_confirmed = {row[7] for row in rows if row[7] is not None and row[9] == "high"}
        tallies: dict[tuple[int, str], dict[str, Any]] = {}
        for (
            camera,
            mode,
            kind,
            arrived,
            departed,
            first_at,
            left_at,
            visitor,
            track,
            _,
            waiting,
        ) in rows:
            tally = tallies.setdefault(
                (int(camera), str(mode)),
                {
                    "entries": 0,
                    "exits": 0,
                    "confirmed": set(),
                    "degraded": set(),
                    "pending": 0,
                    "identifiable": 0,
                },
            )
            if mode == "entrance_exit":
                # Timestamps are stored as UTC ISO strings, so day bounds compare as text.
                if (kind == "entry" or arrived) and begin <= first_at < end:
                    tally["entries"] += 1
                if (kind == "exit" or departed) and begin <= left_at < end:
                    tally["exits"] += 1
            if kind == "exit":
                continue
            tally["identifiable"] += 1
            if visitor is None and waiting:
                # Not yet identified, rather than never: counting its track now would show one
                # visitor too many until the entry is matched to someone already counted.
                tally["pending"] += 1
            elif visitor is None:
                tally["degraded"].add(track)
            elif visitor in day_confirmed:
                tally["confirmed"].add(visitor)
            else:
                tally["pending"] += 1
        figures: dict[tuple[int, str], dict[str, int]] = {}
        for key, tally in tallies.items():
            confirmed, degraded = len(tally["confirmed"]), len(tally["degraded"])
            figures[key] = {
                "entries": tally["entries"],
                "exits": tally["exits"],
                "estimated_unique_count": confirmed + degraded,
                "confirmed_unique_count": confirmed,
                "degraded_unique_count": degraded,
                "repeat_entry_count": max(
                    0, tally["identifiable"] - confirmed - degraded - tally["pending"]
                ),
            }
        for source in _restored_sources(restored):
            camera = source.get("camera_id")
            if not isinstance(camera, int):
                continue
            modes = source.get("analysis_modes", ["entrance_exit"])
            if "entrance_exit" in modes:
                target = figures.setdefault((camera, "entrance_exit"), dict(_EMPTY_CAMERA_FIGURES))
                target["entries"] += int(source.get("entries") or 0)
                target["exits"] += int(source.get("exits") or 0)
            if "open_space" in modes:
                target = figures.setdefault((camera, "open_space"), dict(_EMPTY_CAMERA_FIGURES))
                target["estimated_unique_count"] += open_space_unique_count(source)
        # Published with the observation version read before the scan: a change committed
        # meanwhile makes this result stale at once.
        self._camera_figures = (business_date, observations, version, monotonic(), figures)
        return figures

    def invalidate_camera_figures(self) -> None:
        self.database.mark_observations_changed()

    def area_day_writable(self, business_date: str, now: datetime) -> bool:
        if (
            business_date
            < (now.astimezone(TIMEZONE).date() - timedelta(days=RETENTION_DAYS)).isoformat()
        ):
            return False
        with self.database.connection() as db:
            return (
                db.execute(
                    "select 1 from establishment_daily_summaries where business_date=? and finalized=1",
                    (business_date,),
                ).fetchone()
                is None
            )

    def save_observation(self, record: dict[str, Any]) -> bool:
        with self.database.connection() as db:
            existing = db.execute(
                "select * from establishment_observations "
                "where observation_id=? and business_date=?",
                (record["observation_id"], record["business_date"]),
            ).fetchone()
            if existing is not None and any(
                existing[key] != record[key] for key in ("camera_id", "track_key", "kind")
            ):
                raise ValueError("An observation ID cannot be reassigned to another source.")
            # A loaded head without usable views is an evidence-free refresh.
            if (
                existing is not None
                and record.get("sex_model") is not None
                and record.get("sex_weight", 0.0) <= 0
            ):
                payload = json.loads(record["payload_json"])
                payload.pop(SEX_VIEWS_KEY, None)
                record = {
                    **record,
                    "payload_json": json.dumps(payload, sort_keys=True),
                    "sex_logit_sum": None,
                    "sex_weight": 0.0,
                    "sex_model": None,
                }
            db.execute(
                """insert into establishment_observations values (
                    :observation_id,:business_date,:camera_id,:analysis_mode,:kind,:track_key,
                    :revision_id,:model_name,:visitor_id,:identity_confidence,:reid_decision,
                    :reid_score,:qualified,:first_at,:last_at,:ended_at,:arrival_observed,
                    :departure_observed,:payload_json,:sex_logit_sum,:sex_weight,:sex_model)
                on conflict(observation_id,business_date) do update set
                    visitor_id=coalesce(excluded.visitor_id,establishment_observations.visitor_id),
                    identity_confidence=case when excluded.visitor_id is null
                        and establishment_observations.visitor_id is not null
                        then establishment_observations.identity_confidence
                        else excluded.identity_confidence end,
                    reid_decision=excluded.reid_decision,reid_score=excluded.reid_score,
                    model_name=coalesce(establishment_observations.model_name,excluded.model_name),
                    qualified=max(establishment_observations.qualified,excluded.qualified),
                    last_at=max(establishment_observations.last_at,excluded.last_at),
                    ended_at=coalesce(excluded.ended_at,establishment_observations.ended_at),
                    departure_observed=max(establishment_observations.departure_observed,
                        excluded.departure_observed),
                    payload_json=case when excluded.sex_model is null
                        and json_type(establishment_observations.payload_json,:sex_views_path)='array'
                        then json_set(excluded.payload_json,:sex_views_path,
                            json_extract(establishment_observations.payload_json,:sex_views_path))
                        else excluded.payload_json end,
                    sex_logit_sum=case when excluded.sex_model is null
                        then establishment_observations.sex_logit_sum
                        else excluded.sex_logit_sum end,
                    sex_weight=case when excluded.sex_model is null
                        then establishment_observations.sex_weight
                        else excluded.sex_weight end,
                    sex_model=coalesce(excluded.sex_model,establishment_observations.sex_model)""",
                {
                    "sex_logit_sum": None,
                    "sex_weight": 0.0,
                    "sex_model": None,
                    "sex_views_path": f"$.{SEX_VIEWS_KEY}",
                    **record,
                },
            )
            return (
                existing is None
                or any(
                    existing[key] != record[key]
                    for key in (
                        "visitor_id",
                        "identity_confidence",
                        "qualified",
                        "ended_at",
                        "arrival_observed",
                        "departure_observed",
                    )
                    if record[key] is not None
                )
                or (
                    record.get("sex_model") is not None
                    and (
                        any(
                            existing[key] != record[key]
                            for key in ("sex_logit_sum", "sex_weight", "sex_model")
                        )
                        or (
                            existing["payload_json"] != record["payload_json"]
                            and json.loads(existing["payload_json"]).get(SEX_VIEWS_KEY)
                            != json.loads(record["payload_json"]).get(SEX_VIEWS_KEY)
                        )
                    )
                )
            )

    def reconcile_identities(self, business_date: str) -> bool:
        """Resolve aliases before aggregation; no FK ties retained counts to embeddings."""
        with self.database.connection() as db:
            before = db.total_changes
            identities = {
                row["visitor_id"]: dict(row)
                for row in db.execute(
                    "select visitor_id,identity_status,canonical_visitor_id "
                    "from visitor_identities where business_date=?",
                    (business_date,),
                )
            }
            db.execute(
                "update establishment_observations set identity_confidence='high' "
                "where business_date=? and identity_confidence!='high' and visitor_id in "
                "(select visitor_id from visitor_identities where business_date=? "
                "and identity_status='confirmed')",
                (business_date, business_date),
            )
            for visitor_id, identity in identities.items():
                if identity["identity_status"] != "merged":
                    continue
                canonical = visitor_id
                seen: set[str] = set()
                while identities[canonical]["identity_status"] == "merged":
                    if canonical in seen:
                        raise ValueError("Circular visitor identity reconciliation.")
                    seen.add(canonical)
                    target = identities[canonical]["canonical_visitor_id"]
                    if target not in identities:
                        raise ValueError("Missing canonical visitor identity.")
                    canonical = target
                confidence = (
                    "high" if identities[canonical]["identity_status"] == "confirmed" else "low"
                )
                if canonical != visitor_id or identity["identity_status"] == "confirmed":
                    db.execute(
                        "update establishment_observations set visitor_id=?,identity_confidence=? "
                        "where business_date=? and visitor_id=? "
                        "and (visitor_id!=? or identity_confidence!=?)",
                        (canonical, confidence, business_date, visitor_id, canonical, confidence),
                    )

            return db.total_changes != before

    def _day_inputs(
        self, db: Any, business_date: str
    ) -> tuple[list[dict[str, Any]], list[dict[str, Any]]]:
        begin, end = day_bounds(business_date)
        rows = [
            dict(row)
            for row in db.execute(
                "select * from establishment_observations where business_date=? and qualified=1 "
                "order by first_at,observation_id",
                (business_date,),
            )
        ]
        corrections = [
            dict(row)
            for row in db.execute(
                "select correction_id,camera_id,old_occupancy,new_occupancy,delta,reason,"
                "recorded_at,rowid from occupancy_corrections where recorded_at>=? and recorded_at<? "
                "order by recorded_at,rowid",
                (begin, end),
            )
        ]
        return rows, corrections

    def camera_unique_count(self, camera_id: int, business_date: str) -> int:
        """Estimated visitors on one camera that day, as Reports counts them."""
        return self.camera_day_figures(camera_id, business_date, "open_space")[
            "estimated_unique_count"
        ]

    def today_balance(self, now: datetime | None = None) -> int:
        """The shared Entry / Exit balance since the start of today's business day."""
        now = now or datetime.now(UTC)
        business_date = business_date_for(now)
        # Reuse a result only while the dated events visible at the requested clock are the same.
        key = (business_date, self.database.change_version)
        cached = self._balance_cache
        cacheable = not self.database.in_transaction
        if cached is not None and cacheable:
            cached_key, latest_movement, next_movement, balance = cached
            if (
                cached_key == key
                and (latest_movement is None or latest_movement <= now)
                and (next_movement is None or now < next_movement)
            ):
                return balance
        with self.database.connection() as db:
            if not self.database.in_transaction:
                db.execute("begin")
            movement, _ = self._live_doorway_movements(db, business_date, now)
        balance = int(movement["balance"])
        if cacheable:
            self._balance_cache = (
                key,
                movement["latest_movement_at"],
                movement["next_movement_at"],
                balance,
            )
        return balance

    def doorway_checkpoint(self, db: Connection, now: datetime) -> DoorwayCheckpoint | None:
        """Capture the shared balance in the caller's backup read snapshot."""
        business_date = business_date_for(now)
        movement, restored = self._live_doorway_movements(db, business_date, now)
        through = movement["latest_movement_at"]
        if restored is not None and (through is None or through < restored.through_at):
            # A wall-clock reversal must not erase a checkpoint already carried forward.
            return restored
        if through is None:
            return None
        return DoorwayCheckpoint(
            version=1,
            business_date=now.astimezone(TIMEZONE).date(),
            balance=movement["balance"],
            through_at=through,
        )

    def _live_doorway_movements(
        self, db: Connection, business_date: str, now: datetime
    ) -> tuple[dict[str, Any], DoorwayCheckpoint | None]:
        rows, corrections = self._day_inputs(db, business_date)
        saved = db.execute(
            "select json_extract(metrics_json, ?), json_extract(metrics_json, ?) "
            "from establishment_daily_summaries "
            "where business_date=?",
            (f"$.{DOORWAY_CHECKPOINT_KEY}", f"$.{DOORWAY_CORRECTION_ROWID_KEY}", business_date),
        ).fetchone()
        checkpoint = DoorwayCheckpoint.model_validate_json(saved[0]) if saved and saved[0] else None
        correction_rowid = saved[1] if saved else None
        return (
            daily_movements(rows, business_date, corrections, now, checkpoint, correction_rowid),
            checkpoint,
        )

    def rebuild_day(self, business_date: str, now: datetime) -> dict[str, Any]:
        with self.database.connection() as db:
            rows, corrections = self._day_inputs(db, business_date)
            for correction in corrections:
                correction.pop("rowid")
            identities = {
                row["visitor_id"]
                for row in rows
                if row["visitor_id"] is not None and row["identity_confidence"] == "high"
            }
            # Exits only match visitors already counted, so they never need an identity.
            identifiable = [row for row in rows if row["kind"] != "exit"]
            unresolved = sum(
                row["visitor_id"] is None or row["identity_confidence"] != "high"
                for row in identifiable
            )
            # People seen without any identity still visited: each unidentified physical track
            # counts once as a degraded estimate rather than as nobody. Identification later
            # replaces it with a matched visitor.
            # A doorway entry is saved the moment it is crossed, before its visitor is known,
            # and the ledger marks it pending until identification settles it (within seconds,
            # or by recovery when the enterprise is bound or a camera starts). Settling marks
            # the day changed, so the entry counts as soon as it is decided.
            identifying = {
                str(row[0])
                for row in db.execute(
                    "select o.observation_id from establishment_observations o "
                    "join count_events e on e.event_id=o.observation_id "
                    "where o.business_date=? and o.visitor_id is null "
                    "and e.reid_decision='pending' and e.submitted_report_id is null",
                    (business_date,),
                )
            }
            units = {
                row["observation_id"]: _visitor_unit(row, identities, identifying)
                for row in identifiable
            }
            degraded = {
                unit for unit in units.values() if unit is not None and unit not in identities
            }
            movement = daily_movements(rows, business_date, corrections)
            begin, end = day_bounds(business_date)
            intervals = db.execute(
                "select * from establishment_occupancy_intervals where start_at<? and end_at>?",
                (end, begin),
            ).fetchall()
            covered_ms = sum(
                max(
                    0,
                    round(
                        (
                            min(datetime.fromisoformat(end), datetime.fromisoformat(row["end_at"]))
                            - max(
                                datetime.fromisoformat(begin),
                                datetime.fromisoformat(row["start_at"]),
                            )
                        ).total_seconds()
                        * 1000
                    ),
                )
                for row in intervals
                if row["occupancy"] is not None
            )
            peaks = [row["occupancy"] for row in intervals if row["occupancy"] is not None]
            live_evidence = [
                json.loads(row["sources_json"]) for row in intervals if row["occupancy"] is not None
            ]
            if movement["movement_state"] == "unavailable" and any(
                item.get("movement_available") for item in live_evidence
            ):
                movement["movement_state"] = "available"
            model_spaces = {row["model_name"] for row in rows if row["visitor_id"] is not None}
            identification_possible = (
                bool(identities)
                or bool(degraded)
                or any(row["model_name"] is not None for row in rows)
                or any(item.get("identification_available") for item in live_evidence)
            )
            names = {
                int(row["camera_id"]): row["name"]
                for row in db.execute("select camera_id,name from camera_profiles")
            }
            source_modes: dict[int, set[str]] = {}
            for row in rows:
                source_modes.setdefault(row["camera_id"], set()).add(row["analysis_mode"])
            for item in live_evidence:
                for source in item.get("measurement_sources", []):
                    source_modes.setdefault(source["camera_id"], set()).add(source["analysis_mode"])
                    names.setdefault(source["camera_id"], source.get("camera_name"))
            source_breakdown = []
            for camera_id in sorted(source_modes):
                source_rows = [row for row in rows if row["camera_id"] == camera_id]
                doorway = "entrance_exit" in source_modes[camera_id]
                source_movement = daily_movements(source_rows, business_date)
                source_breakdown.append(
                    {
                        "camera_id": camera_id,
                        "camera_name": names.get(camera_id) or f"Camera {camera_id}",
                        "analysis_modes": sorted(source_modes[camera_id]),
                        "observation_state": "observed",
                        "entries": source_movement["entries"] if doorway else None,
                        "exits": source_movement["exits"] if doorway else None,
                        "unique_count": len(
                            {
                                row["visitor_id"]
                                for row in source_rows
                                if row["visitor_id"] is not None
                                and row["identity_confidence"] == "high"
                            }
                        ),
                        "qualified_observations": len(source_rows),
                        **(
                            {
                                "open_space_unique_count": len(
                                    {
                                        units[row["observation_id"]]
                                        for row in source_rows
                                        if row["analysis_mode"] == "open_space"
                                        and row["kind"] != "exit"
                                        and units[row["observation_id"]] is not None
                                    }
                                )
                            }
                            if "open_space" in source_modes[camera_id]
                            else {}
                        ),
                        "configuration_revisions": sorted(
                            {
                                row["revision_id"]
                                for row in source_rows
                                if row["revision_id"] is not None
                            }
                        ),
                        "embedding_spaces": sorted(
                            {
                                row["model_name"]
                                for row in source_rows
                                if row["model_name"] is not None
                            }
                        ),
                        "identity_confidence": dict(
                            Counter(row["identity_confidence"] for row in source_rows)
                        ),
                        "matching_decisions": dict(
                            Counter(row["reid_decision"] for row in source_rows)
                        ),
                        "additive": False,
                    }
                )
            sex = daily_sex_counts(
                [
                    {**row, "visitor_id": units.get(row["observation_id"]) or row["visitor_id"]}
                    for row in rows
                ],
                identities | degraded,
            )
            metrics = {
                **sex.as_metrics(),
                "business_date": business_date,
                "unique_count": len(identities) + len(degraded),
                "confirmed_unique_count": len(identities),
                "degraded_unique_count": len(degraded),
                "entries": movement["entries"],
                "exits": movement["exits"],
                "repeat_entry_count": movement["repeat_entry_count"],
                "movement_state": movement["movement_state"],
                "occupancy_corrections": corrections,
                "unresolved_observations": unresolved,
                "qualified_observations": len(rows),
                "identification_coverage": (len(identifiable) - unresolved) / len(identifiable)
                if identifiable
                else None,
                "identification_state": (
                    "unavailable"
                    if not identification_possible
                    else "partial"
                    if unresolved
                    else "available"
                ),
                "reconciliation_state": (
                    "partial" if unresolved or len(model_spaces) > 1 else "estimated"
                ),
                "incompatible_identity_models": len(model_spaces) > 1,
                "peak_occupancy": max(peaks) if peaks else None,
                "covered_ms": covered_ms,
                "coverage_ratio": covered_ms / 86_400_000,
                "counting_basis": COUNTING_BASIS,
                "policy_version": POLICY_VERSION,
                "first_event_at": min((row["first_at"] for row in rows), default=None),
                "last_event_at": max((row["last_at"] for row in rows), default=None),
                "sources": sorted(source_modes),
                "source_breakdown": source_breakdown,
            }
            restored = db.execute(
                "select metrics_json from establishment_daily_summaries "
                "where business_date=? and finalized=0",
                (business_date,),
            ).fetchone()
            restored_metrics = json.loads(restored["metrics_json"]) if restored is not None else {}
            baseline = restored_metrics.get(RESTORED_BASELINE_KEY)
            if isinstance(baseline, dict):
                metrics = merge_restored_day(metrics, baseline)
            if restored_metrics.get(DEDUP_RESTARTED_KEY) is True:
                metrics[DEDUP_RESTARTED_KEY] = True
            for key in (DOORWAY_CHECKPOINT_KEY, DOORWAY_CORRECTION_ROWID_KEY):
                if key in restored_metrics:
                    metrics[key] = restored_metrics[key]
            db.execute(
                "insert into establishment_daily_summaries values (?,?,?,0,?) "
                "on conflict(business_date) do update set metrics_json=excluded.metrics_json,"
                "updated_at=excluded.updated_at where finalized=0",
                (
                    business_date,
                    json.dumps(metrics, sort_keys=True),
                    POLICY_VERSION,
                    timestamp(now),
                ),
            )
        return metrics

    def summary(
        self, start: datetime, end: datetime, *, fresh: bool = True, rebuild: bool = True
    ) -> dict[str, Any]:
        """The period's figures from its daily summaries, rebuilding changed days first.

        ``rebuild=False`` is for a caller that has just rebuilt them itself, for several periods.
        """
        begin, stop = timestamp(start), timestamp(end)
        if begin >= stop or end - start > timedelta(days=180):
            raise ValueError("Select an increasing report range of at most 180 days.")
        start_day = start.astimezone(TIMEZONE).date().isoformat()
        # Date-based summaries require local midnight boundaries, avoiding partial-day overcounts.
        if (
            begin != day_bounds(start_day)[0]
            or stop != day_bounds(end.astimezone(TIMEZONE).date().isoformat())[0]
        ):
            raise ValueError("Daily summaries require Asia/Manila midnight boundaries.")
        if rebuild:
            self.rebuild_changed_days(fresh=fresh)
        with self.database.connection() as db:
            days = []
            for row in db.execute(
                "select * from establishment_daily_summaries where business_date>=? "
                "and business_date<? order by business_date",
                (start_day, end.astimezone(TIMEZONE).date().isoformat()),
            ):
                day = json.loads(row["metrics_json"])
                day.pop(DOORWAY_CHECKPOINT_KEY, None)
                day.pop(DOORWAY_CORRECTION_ROWID_KEY, None)
                day.pop(RESTORED_BASELINE_KEY, None)
                for source in day.get("source_breakdown", []):
                    source.pop("open_space_unique_count", None)
                days.append({**day, "finalized": bool(row["finalized"])})
        result: dict[str, Any] = {
            key: sum(day[key] for day in days)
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
        peaks = [day["peak_occupancy"] for day in days if day["peak_occupancy"] is not None]
        # Male and female split the unique visitors; a period total exists only when every
        # day with visitors has one.
        visited = [day for day in days if day["unique_count"] > 0]
        sexed = [day for day in visited if day.get("sex_estimation_state") == "estimated"]
        complete_sex = len(sexed) == len(visited)
        result.update(
            male_count=sum(day["male_count"] for day in sexed) if complete_sex else None,
            female_count=sum(day["female_count"] for day in sexed) if complete_sex else None,
            sex_estimation_state=(
                "estimated" if complete_sex else "partial" if sexed else "unavailable"
            ),
        )
        expected_days = (end.astimezone(TIMEZONE).date() - start.astimezone(TIMEZONE).date()).days
        result.update(
            enterprise_id=self.database.enterprise_id,
            from_at=begin,
            to_at=stop,
            timezone="Asia/Manila",
            days=days,
            peak_occupancy=max(peaks) if peaks else None,
            counting_basis=COUNTING_BASIS,
            policy_version=POLICY_VERSION,
            days_available=len(days),
            days_requested=expected_days,
            coverage_ratio=result["covered_ms"] / (expected_days * 86_400_000),
            reconciliation_state=(
                "not_collected"
                if not any(
                    day["covered_ms"] > 0 or day["qualified_observations"] > 0 for day in days
                )
                else "partial"
                if len(days) < expected_days
                or result["unresolved_observations"]
                or any(day["reconciliation_state"] == "partial" for day in days)
                else "estimated"
            ),
            movement_state=(
                "available"
                if len(days) == expected_days
                and all(day["movement_state"] == "available" for day in days)
                else "partial"
                if any(day["movement_state"] != "unavailable" for day in days)
                else "unavailable"
            ),
            identification_state=(
                "available"
                if len(days) == expected_days
                and all(day["identification_state"] == "available" for day in days)
                else "partial"
                if any(day["identification_state"] != "unavailable" for day in days)
                else "unavailable"
            ),
        )
        sources: dict[int, dict[str, Any]] = {}
        for day in days:
            for source in day.get("source_breakdown", []):
                camera_id = source["camera_id"]
                if camera_id not in sources:
                    sources[camera_id] = json.loads(json.dumps(source))
                    continue
                target = sources[camera_id]
                target["analysis_modes"] = sorted(
                    set(target["analysis_modes"]) | set(source["analysis_modes"])
                )
                for key in ("entries", "exits"):
                    target[key] = (
                        None
                        if target[key] is None and source[key] is None
                        else (target[key] or 0) + (source[key] or 0)
                    )
                target["unique_count"] += source["unique_count"]
                target["qualified_observations"] += source["qualified_observations"]
                for key in ("configuration_revisions", "embedding_spaces"):
                    target[key] = sorted(set(target.get(key, [])) | set(source.get(key, [])))
                for key in ("identity_confidence", "matching_decisions"):
                    target[key] = dict(Counter(target.get(key, {})) + Counter(source.get(key, {})))
        result["source_breakdown"] = [sources[key] for key in sorted(sources)]
        result["occupancy_corrections"] = [
            item for day in days for item in day.get("occupancy_corrections", [])
        ]
        result["snapshot_version"] = snapshot_digest(result)
        return result

    def hourly(self, start: datetime, end: datetime, now: datetime | None = None) -> dict[str, Any]:
        """Activity by local hour of day across ``[start, end)``, from retained observations."""
        now = now or datetime.now(UTC)
        begin, stop = timestamp(start), timestamp(end)
        if begin >= stop or end - start > timedelta(days=HOURLY_MAX_DAYS):
            raise ValueError(
                f"Select an increasing hourly range of at most {HOURLY_MAX_DAYS} days."
            )
        start_day = start.astimezone(TIMEZONE).date()
        end_day = end.astimezone(TIMEZONE).date()
        if (
            begin != day_bounds(start_day.isoformat())[0]
            or stop != day_bounds(end_day.isoformat())[0]
        ):
            raise ValueError("Hourly activity requires Asia/Manila midnight boundaries.")
        with self.database.connection() as db:
            rows = [
                dict(row)
                for row in db.execute(
                    "select analysis_mode,kind,arrival_observed,first_at "
                    "from establishment_observations "
                    "where business_date>=? and business_date<? and qualified=1",
                    (start_day.isoformat(), end_day.isoformat()),
                )
            ]
            intervals = [
                dict(row)
                for row in db.execute(
                    "select start_at,end_at,occupancy from establishment_occupancy_intervals "
                    "where start_at<? and end_at>=?",
                    (stop, begin),
                )
            ]
        hours = hourly_activity(rows, intervals, start, end)
        days_requested = (end_day - start_day).days
        retained_from = now.astimezone(TIMEZONE).date() - timedelta(days=RETENTION_DAYS)
        days_retained = sum(
            start_day + timedelta(days=offset) >= retained_from for offset in range(days_requested)
        )
        observed = any(
            hour["entries"] or hour["area_visits"] or hour["peak_occupancy"] is not None
            for hour in hours
        )
        return {
            "enterprise_id": self.database.enterprise_id,
            "from_at": begin,
            "to_at": stop,
            "timezone": "Asia/Manila",
            "days_requested": days_requested,
            "days_retained": days_retained,
            "state": (
                "unavailable"
                if not observed
                else "partial"
                if days_retained < days_requested
                else "available"
            ),
            "hours": hours,
        }

    def cleanup(self, now: datetime) -> None:
        today = now.astimezone(TIMEZONE).date()
        # A day is finalized only from its latest observations.
        self.rebuild_changed_days()
        with self.database.connection() as db:
            cutoff = (today - timedelta(days=180)).isoformat()
            # Give the previous day's pending work the existing two-hour grace window.
            final_before = (now.astimezone(TIMEZONE) - timedelta(hours=2)).date().isoformat()
            db.execute(
                "update establishment_daily_summaries set finalized=1 where business_date<? and finalized=0",
                (final_before,),
            )
            db.execute(
                "delete from establishment_observations where business_date<?",
                ((today - timedelta(days=RETENTION_DAYS)).isoformat(),),
            )
            db.execute(
                "delete from establishment_daily_summaries where business_date<?",
                (cutoff,),
            )
            db.execute(
                "delete from establishment_occupancy_intervals where end_at<?",
                (timestamp(now - timedelta(days=RETENTION_DAYS)),),
            )

    def record_occupancy_correction(
        self,
        *,
        new_occupancy: int,
        reason: str,
        camera_id: int | None = None,
        actor_id: str | None = None,
        actor_name: str | None = None,
        now: datetime | None = None,
    ) -> dict[str, Any]:
        """Set the shared Entry / Exit balance; later crossings continue from it."""
        now = now or datetime.now(UTC)
        with self.database.transaction() as db:
            old = self.today_balance(now)
            record = dict(
                correction_id=str(uuid4()),
                enterprise_id=self.database.enterprise_id,
                camera_id=camera_id,
                old_occupancy=old,
                new_occupancy=new_occupancy,
                delta=new_occupancy - old,
                reason=reason,
                actor_id=actor_id,
                actor_name=actor_name,
                recorded_at=timestamp(now),
            )
            db.execute(
                "insert into occupancy_corrections (correction_id,enterprise_id,camera_id,old_occupancy,new_occupancy,delta,reason,actor_id,actor_name,recorded_at,payload_json) values (:correction_id,:enterprise_id,:camera_id,:old_occupancy,:new_occupancy,:delta,:reason,:actor_id,:actor_name,:recorded_at,:payload_json)",
                {**record, "payload_json": json.dumps(record, sort_keys=True)},
            )
            self.rebuild_day(business_date_for(now), now)
            return record

    def checkpoint_occupancy(self, snapshot: dict[str, Any], now: datetime) -> None:
        if self.database.in_transaction:
            self._checkpoint_occupancy(snapshot, now)
        else:
            with self.database.transaction():
                self._checkpoint_occupancy(snapshot, now)

    def _checkpoint_occupancy(self, snapshot: dict[str, Any], now: datetime) -> None:
        at = timestamp(now)
        clock = (now, monotonic())
        with self.database.connection() as db:
            previous = db.execute(
                "select * from establishment_occupancy_intervals order by interval_id desc limit 1"
            ).fetchone()
            if previous is not None and at <= previous["end_at"]:
                if at < previous["end_at"]:
                    # An earlier wall instant cannot replace or overlap stored coverage.
                    # Crossing the watermark again starts a new interval.
                    self.database.after_commit(lambda: setattr(self, "_checkpoint_clock", None))
                return
            sources = json.dumps(snapshot, sort_keys=True)

            def signature(value: str) -> dict[str, Any]:
                parsed: dict[str, Any] = json.loads(value)
                for item in parsed.get("measurement_sources", []):
                    item.pop("observed_at", None)
                return parsed

            same = previous is not None and signature(previous["sources_json"]) == signature(
                sources
            )
            continuous = (
                previous is not None
                and self._checkpoint_clock is not None
                and not clock_discontinuous(*clock, *self._checkpoint_clock)
                and (
                    datetime.fromisoformat(at) - datetime.fromisoformat(previous["end_at"])
                ).total_seconds()
                <= CONTINUITY_LIMIT_SECONDS
            )
            if continuous and previous is not None:
                db.execute(
                    "update establishment_occupancy_intervals set end_at=?,end_sources_json=? where interval_id=?",
                    (
                        at,
                        sources if same else previous["end_sources_json"],
                        previous["interval_id"],
                    ),
                )
            if not (continuous and previous is not None and same):
                db.execute(
                    "insert into establishment_occupancy_intervals "
                    "(start_at,end_at,occupancy,completeness,sources_json,end_sources_json) values (?,?,?,?,?,?)",
                    (at, at, snapshot["occupancy"], snapshot["state"], sources, sources),
                )
            # The day's peak and coverage are rebuilt by the summary worker or the next read,
            # not here: rebuilding the whole day every second grew with the day's data.
            day = now.astimezone(TIMEZONE).date()
            self.mark_day_changed(day.isoformat(), now, observations=False)
            if previous is not None and continuous:
                previous_day = (
                    datetime.fromisoformat(previous["end_at"]).astimezone(TIMEZONE).date()
                )
                if previous_day != day:
                    # The interval crossed midnight: yesterday's coverage changed as well.
                    self.mark_day_changed(previous_day.isoformat(), now, observations=False)
            self.database.after_commit(lambda: setattr(self, "_checkpoint_clock", clock))


def _restored_sources(restored: Any) -> list[dict[str, Any]]:
    """The per-camera parts of a day restored from a backup, if today has one."""
    if restored is None:
        return []
    baseline = json.loads(restored["metrics_json"]).get(RESTORED_BASELINE_KEY)
    if not isinstance(baseline, dict):
        return []
    return [item for item in baseline.get("source_breakdown") or [] if isinstance(item, dict)]


def _visitor_unit(
    row: dict[str, Any], identities: set[str], identifying: set[str] | frozenset[str] = frozenset()
) -> str | None:
    """Who an identifiable observation counts as: a confirmed visitor or a degraded unit.

    ``identifying`` holds the doorway entries still being identified: they count once decided.
    """
    visitor = row["visitor_id"]
    if visitor is None:
        if row["observation_id"] in identifying:
            return None
        return f"track:{row['track_key']}"
    if visitor in identities or row["identity_confidence"] == "high":
        return str(visitor)
    # An uncertain identity is settled within seconds; it counts once that decision is made.
    return None


def day_bounds(business_date: str) -> tuple[str, str]:
    local = datetime.fromisoformat(business_date).replace(tzinfo=TIMEZONE)
    return timestamp(local), timestamp(local + timedelta(days=1))
