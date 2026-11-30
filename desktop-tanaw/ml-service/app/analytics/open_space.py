"""Deterministic visits. Appearance identities never own these timers."""

from collections.abc import Callable
from dataclasses import dataclass, field
from datetime import UTC, datetime, time, timedelta
from math import isfinite
from typing import Any
from uuid import uuid4

from app.analytics.establishment_movements import TIMEZONE
from app.analytics.polygon import Point, location
from app.config.open_space_config import OpenSpaceConfig
from app.tracking.analysed_interval import (
    ANALYSED_DISCONTINUITY_SECONDS,
    AnalysedIntervalEstimator,
)

_GRACE_INTERVALS = 2.0
_FRESHNESS_INTERVALS = 2.0
_HOLD_SECONDS = 4.0


@dataclass
class Visit:
    visit_id: str
    track_id: int
    first: float
    last_inside: float
    last_seen: float
    arrival_observed: bool
    observations: int = 1
    confirmed: bool = False
    exit_since: float | None = None
    outside_observations: int = 0
    missing_since: float | None = None
    missed_frames: int = 0
    uncertain_gap_ms: int = 0
    uncertain_gap_count: int = 0
    inside_days: dict[str, tuple[datetime, datetime]] = field(default_factory=dict)


class AreaVisitTracker:
    def __init__(
        self,
        config: OpenSpaceConfig,
        *,
        anchor: float = 0.0,
        wall_anchor: datetime | None = None,
        id_factory: Callable[[], str] = lambda: uuid4().hex,
    ) -> None:
        self.config = config
        self.anchor = anchor
        self.wall_anchor = wall_anchor or datetime.now(UTC)
        self.id_factory = id_factory
        self.visits: dict[int, Visit] = {}
        self.outside: dict[int, float] = {}
        self.finished: list[tuple[dict[str, Any], dict[str, tuple[datetime, datetime]]]] = []
        self.cadence = AnalysedIntervalEstimator()
        self.last_frame_at: float | None = None
        self._last_published_at: float | None = None
        self.available = False
        self._fresh: set[int] = set()
        self._last_time = anchor

    def timestamp(self, at: float) -> str:
        return self.wall_time(at).isoformat()

    def wall_time(self, at: float) -> datetime:
        return self.wall_anchor + timedelta(seconds=at - self.anchor)

    def interrupted_at(self, at: float) -> bool:
        return (
            self.last_frame_at is not None
            and at - self.last_frame_at > ANALYSED_DISCONTINUITY_SECONDS
        )

    def accepts_frame(self, at: float) -> bool:
        return (
            isfinite(at)
            and at >= self._last_time
            and (self.last_frame_at is None or at > self.last_frame_at)
        )

    def _record_day(self, visit: Visit, at: datetime, day: str, continuous: bool) -> None:
        span = visit.inside_days.get(day)
        if span is not None:
            visit.inside_days[day] = span[0], at
            return
        first = at
        if continuous and visit.inside_days:
            previous_day = next(reversed(visit.inside_days))
            previous_first, _ = visit.inside_days[previous_day]
            # The interval has observed inside endpoints. An uncertain gap never supplies
            # evidence for an unobserved day or extends either side to midnight.
            first = datetime.combine(at.astimezone(TIMEZONE).date(), time.min, TIMEZONE)
            first = first.astimezone(UTC)
            visit.inside_days[previous_day] = previous_first, first - timedelta(microseconds=1)
        visit.inside_days[day] = first, at

    @staticmethod
    def _duration_ms(visit: Visit) -> int:
        return max(0, round((visit.last_inside - visit.first) * 1000))

    def is_qualified(self, track_id: int) -> bool:
        visit = self.visits[track_id]
        return visit.confirmed and self._duration_ms(visit) >= round(
            self.config.minimum_visit_seconds * 1000
        )

    def record(
        self,
        visit: Visit,
        status: str = "active",
        reason: str | None = None,
        departure: bool = False,
        finalized_at: float | None = None,
    ) -> dict[str, Any]:
        duration = self._duration_ms(visit)
        return {
            "visit_id": visit.visit_id,
            "track_generation": visit.track_id,
            "first_inside_at": self.timestamp(visit.first),
            "last_inside_at": self.timestamp(visit.last_inside),
            "last_observed_at": self.timestamp(visit.last_seen),
            "ended_at": self.timestamp(visit.last_inside) if status != "active" else None,
            "finalized_at": self.timestamp(finalized_at) if finalized_at is not None else None,
            "status": status,
            "arrival_observed": visit.arrival_observed,
            "departure_observed": departure,
            "qualified": duration >= round(self.config.minimum_visit_seconds * 1000),
            "estimated_dwell_ms": duration,
            "termination_reason": reason,
            "uncertain_gap_ms": visit.uncertain_gap_ms,
            "uncertain_gap_count": visit.uncertain_gap_count,
            "observation_count": visit.observations,
            "algorithm_version": 1,
        }

    def _finish(self, track_id: int, at: float, reason: str, departure: bool = False) -> None:
        visit = self.visits.pop(track_id)
        self._fresh.discard(track_id)
        if not visit.confirmed:
            return
        qualified = bool(self.record(visit)["qualified"])
        status = (
            ("completed" if visit.arrival_observed and departure else "incomplete")
            if qualified
            else "excluded"
        )
        self.finished.append((self.record(visit, status, reason, departure, at), visit.inside_days))

    @staticmethod
    def _visit_expired(visit: Visit, at: float, grace_seconds: float) -> bool:
        age = at - visit.last_seen
        # One analysed miss can span two slow intervals even at a steady median.
        return age > ANALYSED_DISCONTINUITY_SECONDS or (
            age > grace_seconds and visit.missed_frames > 1
        )

    def _expire(self, at: float, grace_seconds: float) -> None:
        for track_id, visit in list(self.visits.items()):
            if self._visit_expired(visit, at, grace_seconds):
                self._finish(track_id, at, "track_lost")
        self.outside = {
            key: seen for key, seen in self.outside.items() if at - seen <= grace_seconds
        }

    @property
    def grace_seconds(self) -> float:
        interval = self.cadence.estimate_seconds or self.cadence.latest_seconds or 0.0
        return min(
            ANALYSED_DISCONTINUITY_SECONDS,
            max(self.config.gap_grace_seconds, _GRACE_INTERVALS * interval),
        )

    def mark_frame_published(self, at: float) -> None:
        self._last_published_at = at

    @property
    def freshness_deadline(self) -> float | None:
        if self._last_published_at is None:
            return None
        # Allow one overdue frame at the slow end of the recent analysed cadence.
        return self._last_published_at + min(
            ANALYSED_DISCONTINUITY_SECONDS,
            max(
                self.config.gap_grace_seconds,
                _FRESHNESS_INTERVALS * self.cadence.longest_recent_seconds,
            ),
        )

    def tick(self, at: float) -> None:
        if at < self._last_time:
            return
        self._last_time = at
        self._expire(at, self.grace_seconds)

    def update(self, observations: dict[int, Point], at: float) -> bool:
        if not self.accepts_frame(at):
            return False
        if self.interrupted_at(at):
            self.interrupt(at, "stream_interrupted")
        self.cadence.observe(at)
        grace = self.grace_seconds
        self._last_time = at
        self.last_frame_at = at
        self.available = True
        self._fresh.clear()
        polygon = [(p.x, p.y) for p in self.config.polygon]
        wall = self.wall_time(at)
        day = wall.astimezone(TIMEZONE).date().isoformat()
        for track_id, point in observations.items():
            visit = self.visits.get(track_id)
            # A returning source can continue its visit through the grace boundary.
            if visit is not None and self._visit_expired(visit, at, grace):
                self._finish(track_id, at, "track_lost")
                visit = None
            where = location(point, polygon, self.config.boundary_tolerance)
            inside = where > 0 or (where == 0 and visit is not None and visit.exit_since is None)
            if inside:
                if visit is None:
                    outside_at = self.outside.get(track_id)
                    arrival = outside_at is not None and at - outside_at <= grace
                    visit = Visit(self.id_factory(), track_id, at, at, at, arrival)
                    self.visits[track_id] = visit
                    self._record_day(visit, wall, day, continuous=False)
                else:
                    uncertain = visit.missing_since is not None or visit.exit_since is not None
                    self._record_day(visit, wall, day, continuous=not uncertain)
                    if uncertain:
                        visit.uncertain_gap_ms += max(0, round((at - visit.last_inside) * 1000))
                        visit.uncertain_gap_count += 1
                    visit.last_inside = at
                    visit.last_seen = at
                    visit.observations += 1
                    visit.exit_since = None
                    visit.outside_observations = 0
                    visit.missing_since = None
                    visit.missed_frames = 0
                if (
                    visit.observations >= 2
                    and at - visit.first >= self.config.entry_confirmation_seconds
                ):
                    visit.confirmed = True
                if visit.confirmed:
                    self._fresh.add(track_id)
            elif where < 0:
                self.outside[track_id] = at
                if visit is not None:
                    visit.last_seen = at
                    visit.missing_since = None
                    visit.missed_frames = 0
                    if not visit.confirmed:
                        del self.visits[track_id]
                        continue
                    visit.exit_since = at if visit.exit_since is None else visit.exit_since
                    visit.outside_observations += 1
                    if (
                        visit.outside_observations >= 2
                        and at - visit.exit_since >= self.config.exit_confirmation_seconds
                    ):
                        self._finish(track_id, at, "observed_exit", departure=True)
        for track_id, visit in self.visits.items():
            if track_id not in observations:
                if visit.missing_since is None:
                    visit.missing_since = at
                visit.missed_frames += 1
        self._expire(at, grace)
        return True

    def interrupt(self, at: float, reason: str) -> None:
        for track_id in list(self.visits):
            self._finish(track_id, at, reason)
        self.outside.clear()
        self._fresh.clear()
        self.available = False
        self.cadence.reset()
        self._last_published_at = None
        self._last_time = max(self._last_time, at)

    def drain(self, *, include_days: bool = False) -> list[dict[str, Any]]:
        result, self.finished = self.finished, []
        return [
            dict(record, inside_days=days) if include_days else record for record, days in result
        ]

    def active_records(self) -> list[dict[str, Any]]:
        return [self.record(v) for v in self.visits.values() if v.confirmed]

    @property
    def observed_track_ids(self) -> frozenset[int]:
        return frozenset(self._fresh)

    def hold_deadlines(self) -> tuple[float, ...]:
        return tuple(
            visit.last_inside + _HOLD_SECONDS
            for visit in self.visits.values()
            if visit.confirmed and visit.missed_frames == 1 and visit.exit_since is None
        )

    def snapshot(self) -> dict[str, Any]:
        return {
            "available": self.available,
            "presence": len(self._fresh) + sum(self._last_time < at for at in self.hold_deadlines())
            if self.available
            else None,
            "temporarily_missing": sum(
                v.confirmed and v.missing_since is not None for v in self.visits.values()
            ),
            "active_visits": self.active_records(),
            "observed_track_ids": sorted(self._fresh) if self.available else [],
            "last_observed_at": self.timestamp(self.last_frame_at)
            if self.last_frame_at is not None
            else None,
            "zone_name": self.config.zone_name,
        }
