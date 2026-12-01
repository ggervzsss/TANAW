"""The event model: a per-visitor timeline for the desktop enterprise.

Each day is a list of visits (visitor, sex, entry camera and time, exit camera and time or none).
Repeat visits reuse the visitor and re-enter 10-20 minutes after their previous exit; missed
exits leave the visitor's last visit without an exit. Open-space cameras see a share of the
visitors once during their first visit; the doors already counted them, so a sighting adds to
its camera's figures and to none of the day's. The day figures are then derived exactly
as the desktop's ml-service derives them from its observations, so the backend reports, the
telemetry and the desktop ledger all agree.
"""

import random
from collections import Counter
from collections.abc import Callable, Sequence
from dataclasses import dataclass, replace
from datetime import UTC, date, datetime
from itertools import accumulate
from typing import NamedTuple

from app.features.mock_data.calendar import day_start, open_windows
from app.features.mock_data.catalog import CameraSpec, EnterpriseSpec
from app.features.mock_data.daily import (
    BIN_MINUTES,
    CameraDay,
    DailyPlan,
    DayFigures,
    arrival_slots,
    daily_plan,
)
from app.features.mock_data.seeds import seeded_random, split_total

REPEAT_GAP_SECONDS = (10 * 60, 20 * 60)
MIN_REPEAT_STAY_SECONDS = 15 * 60
# Visitors still inside leave at most this long before closing time.
CLOSING_LEAVE_SECONDS = (30, 240)
DECISION_NEW = "new"
DECISION_MATCHED = "matched_existing"


class Visit(NamedTuple):
    visitor: str
    female: bool
    in_camera: int
    in_ts: int
    out_camera: int | None
    out_ts: int | None
    repeat: bool

    @property
    def in_at(self) -> datetime:
        return datetime.fromtimestamp(self.in_ts, UTC)

    @property
    def out_at(self) -> datetime | None:
        return None if self.out_ts is None else datetime.fromtimestamp(self.out_ts, UTC)


class Sighting(NamedTuple):
    """An open-space camera seeing a visitor the doors already counted."""

    visitor: str
    camera: int
    at_ts: int

    @property
    def at(self) -> datetime:
        return datetime.fromtimestamp(self.at_ts, UTC)


@dataclass(frozen=True)
class EventDay:
    key: str
    day: date
    plan: DailyPlan
    visits: tuple[Visit, ...]
    cover_from_ts: int
    cover_to_ts: int
    sightings: tuple[Sighting, ...] = ()

    @property
    def cover_from(self) -> datetime:
        return datetime.fromtimestamp(self.cover_from_ts, UTC)

    @property
    def cover_to(self) -> datetime:
        return datetime.fromtimestamp(self.cover_to_ts, UTC)


def reid_decision(visit: Visit) -> str:
    """Rows of a visitor's first visit are new identities; repeat visits match an earlier one."""
    return DECISION_MATCHED if visit.repeat else DECISION_NEW


def event_day(spec: EnterpriseSpec, day: date) -> EventDay | None:
    """The whole day's visitor timeline, or None when the place is closed."""
    plan = daily_plan(spec, day)
    windows = open_windows(spec, day)
    if plan is None or not windows:
        return None
    rng = seeded_random(spec.key, day.isoformat(), "visits")
    midnight = int(day_start(day).timestamp())
    slots = arrival_slots(spec, day)
    counts = split_total(plan.unique, [slot.weight for slot in slots])
    females = [True] * plan.female + [False] * plan.male
    rng.shuffle(females)
    doorways = spec.doorway_cameras
    pick_camera = _camera_picker(rng, doorways)
    random = rng.random
    low, high = spec.dwell_minutes
    dwell_low, dwell_span = low * 60, (high - low) * 60 + 1
    leave_low = CLOSING_LEAVE_SECONDS[0]
    leave_span = CLOSING_LEAVE_SECONDS[1] - CLOSING_LEAVE_SECONDS[0] + 1
    bin_seconds = BIN_MINUTES * 60

    first_visits: list[tuple[Visit, int]] = []
    index = 0
    for slot, count in zip(slots, counts, strict=True):
        bin_start = midnight + slot.bin * bin_seconds
        period_end = midnight + slot.period_end * 60
        for _ in range(count):
            arrive = bin_start + int(random() * bin_seconds)
            limit = period_end - leave_low - int(random() * leave_span)
            leave = arrive + dwell_low + int(random() * dwell_span)
            if leave > limit:
                leave = limit
            visit = Visit(
                f"v-{rng.getrandbits(96):024x}",
                females[index],
                pick_camera(),
                arrive,
                pick_camera(),
                leave if leave > arrive + 60 else arrive + 60,
                False,
            )
            first_visits.append((visit, period_end))
            index += 1

    repeats = _repeat_visits(rng, spec, first_visits, plan.repeats, pick_camera)
    visits = [visit for visit, _ in first_visits] + repeats
    visits = _miss_exits(visits, plan.missed_exits)
    visits.sort(key=lambda visit: (visit.in_ts, visit.visitor, visit.repeat))
    cover_from = midnight + windows[0][0] * 60
    cover_to = midnight + max(end for _, end in windows) * 60
    sightings = _area_sightings(spec, day, visits, cover_to)
    return EventDay(spec.key, day, plan, tuple(visits), cover_from, cover_to, sightings)


def _area_sightings(
    spec: EnterpriseSpec, day: date, visits: Sequence[Visit], cover_to: int
) -> tuple[Sighting, ...]:
    """Each open-space camera sees its share of the visitors once, during their first visit,
    as the bin model counts its visits. A separate seed keeps the visits themselves unchanged."""
    if not spec.area_cameras:
        return ()
    rng = seeded_random(spec.key, day.isoformat(), "areas")
    sightings: list[Sighting] = []
    for visit in visits:
        if visit.repeat:
            continue
        end = visit.out_ts if visit.out_ts is not None else visit.in_ts + spec.dwell_minutes[0] * 60
        end = min(end, cover_to)
        for camera in spec.area_cameras:
            if rng.random() < camera.share:
                inside = max(1, end - visit.in_ts - 60)
                sightings.append(
                    Sighting(
                        visit.visitor, camera.id, visit.in_ts + 30 + int(rng.random() * inside)
                    )
                )
    sightings.sort(key=lambda sighting: (sighting.at_ts, sighting.visitor, sighting.camera))
    return tuple(sightings)


def _between(rng: random.Random, low: int, high: int) -> int:
    """A whole number in [low, high] (cheaper than randint for the many draws of a day)."""
    return low + int(rng.random() * (high - low + 1))


def _camera_picker(rng: random.Random, cameras: tuple[CameraSpec, ...]) -> Callable[[], int]:
    """Draws a doorway camera by its share of the movements."""
    if len(cameras) == 1:
        only = cameras[0].id
        return lambda: only
    total = sum(camera.share for camera in cameras)
    bounds: list[tuple[float, int]] = []
    running = 0.0
    for camera in cameras:
        running += camera.share / total
        bounds.append((running, camera.id))
    last = cameras[-1].id
    random = rng.random

    def pick() -> int:
        value = random()
        for bound, camera_id in bounds:
            if value < bound:
                return camera_id
        return last

    return pick


def _repeat_visits(
    rng: random.Random,
    spec: EnterpriseSpec,
    first_visits: list[tuple[Visit, int]],
    target: int,
    pick_camera: Callable[[], int],
) -> list[Visit]:
    """Visitors who leave and come back 10-20 minutes later the same day."""
    room = REPEAT_GAP_SECONDS[1] + MIN_REPEAT_STAY_SECONDS + CLOSING_LEAVE_SECONDS[1]
    candidates = [
        (visit, period_end)
        for visit, period_end in first_visits
        if visit.out_ts is not None and visit.out_ts + room <= period_end
    ]
    chosen = rng.sample(candidates, min(target, len(candidates)))
    longest = max(MIN_REPEAT_STAY_SECONDS, spec.dwell_minutes[1] * 60 // 2)
    repeats: list[Visit] = []
    for visit, period_end in chosen:
        assert visit.out_ts is not None
        arrive = visit.out_ts + _between(rng, *REPEAT_GAP_SECONDS)
        limit = period_end - _between(rng, *CLOSING_LEAVE_SECONDS)
        leave = min(arrive + _between(rng, MIN_REPEAT_STAY_SECONDS, longest), limit)
        repeats.append(
            Visit(
                visitor=visit.visitor,
                female=visit.female,
                in_camera=pick_camera(),
                in_ts=arrive,
                out_camera=pick_camera(),
                out_ts=max(leave, arrive + 60),
                repeat=True,
            )
        )
    return repeats


def _miss_exits(visits: list[Visit], missed: int) -> list[Visit]:
    """The cameras miss the exit of the latest arrivals' last visits."""
    if missed <= 0:
        return visits
    last: dict[str, int] = {}
    for position, visit in enumerate(visits):
        current = last.get(visit.visitor)
        if current is None or visits[current].in_ts < visit.in_ts:
            last[visit.visitor] = position
    latest = sorted(last.values(), key=lambda position: (-visits[position].in_ts, position))
    result = list(visits)
    for position in latest[:missed]:
        result[position] = result[position]._replace(out_camera=None, out_ts=None)
    return result


def truncate(day: EventDay, until: datetime) -> EventDay:
    """The day as known at ``until``: later arrivals dropped, later exits still inside."""
    stop = int(until.timestamp())
    if stop >= day.cover_to_ts:
        return day
    visits = tuple(
        visit
        if visit.out_ts is None or visit.out_ts <= stop
        else visit._replace(out_camera=None, out_ts=None)
        for visit in day.visits
        if visit.in_ts <= stop
    )
    sightings = tuple(sighting for sighting in day.sightings if sighting.at_ts <= stop)
    return replace(
        day, visits=visits, sightings=sightings, cover_to_ts=max(day.cover_from_ts, stop)
    )


def replay_movements(visits: Sequence[Visit]) -> tuple[int, int, int]:
    """``(balance, peak, repeat_entries)`` replayed exactly as the desktop's ml-service does.

    Movements run in time order with entries before exits at a tie; the balance never goes
    below zero; an entry by a visitor who has already left that day is a repeat entry.
    """
    movements: list[tuple[int, int, str]] = []
    for visit in visits:
        movements.append((visit.in_ts, 0, visit.visitor))
        if visit.out_ts is not None:
            movements.append((visit.out_ts, 1, visit.visitor))
    movements.sort()
    balance = peak = returns = 0
    departed: set[str] = set()
    for _, kind, visitor in movements:
        if kind == 0:
            balance += 1
            if visitor in departed:
                returns += 1
            departed.discard(visitor)
        else:
            balance = max(0, balance - 1)
            departed.add(visitor)
        peak = max(peak, balance)
    return balance, peak, returns


def _movement_figures(visits: Sequence[Visit]) -> tuple[int, int, int]:
    """:func:`replay_movements`, computed in bulk when the timeline allows it.

    Generated timelines exit after entering and re-enter only after leaving, so the balance
    never needs its zero floor and every repeat visit is a repeat entry. Anything else falls
    back to the exact replay.
    """
    keys = [visit.in_ts * 2 for visit in visits]
    keys += [visit.out_ts * 2 + 1 for visit in visits if visit.out_ts is not None]
    keys.sort()
    running = list(accumulate(1 - 2 * (key & 1) for key in keys))
    previous_exit: dict[str, int] = {}
    ordered = True
    for visit in visits:
        if visit.repeat and previous_exit.get(visit.visitor, visit.in_ts) >= visit.in_ts:
            ordered = False
            break
        if visit.out_ts is not None:
            previous_exit[visit.visitor] = visit.out_ts
    if not running:
        return 0, 0, 0
    if not ordered or min(running) < 0:
        return replay_movements(visits)
    return running[-1], max(running), sum(1 for visit in visits if visit.repeat)


def event_figures(spec: EnterpriseSpec, day: EventDay) -> DayFigures:
    """Day figures derived with the desktop's rules.

    Entries and exits count the observed movements; unique counts distinct visitors; the shared
    balance replays movements in time order (see :func:`replay_movements`); peak is the
    highest balance; male and female count visitors by sex.
    """
    visits = day.visits
    balance, peak, returns = _movement_figures(visits)
    sexes = {visit.visitor: visit.female for visit in visits}
    female = sum(sexes.values())
    exits = [visit.out_ts for visit in visits if visit.out_ts is not None]
    first = visits[0].in_ts if visits else None
    last = max(max(exits, default=0), max((visit.in_ts for visit in visits), default=0))
    return DayFigures(
        key=day.key,
        day=day.day,
        unique=len(sexes),
        male=len(sexes) - female,
        female=female,
        entries=len(visits),
        exits=len(exits),
        repeats=returns,
        peak=peak,
        occupancy=balance,
        cover_from=day.cover_from,
        cover_to=day.cover_to,
        first_event_at=datetime.fromtimestamp(first, UTC) if first is not None else None,
        last_event_at=datetime.fromtimestamp(last, UTC) if visits else None,
        cameras=_camera_days(spec, visits, day.sightings),
    )


def _camera_days(
    spec: EnterpriseSpec, visits: Sequence[Visit], sightings: Sequence[Sighting] = ()
) -> tuple[CameraDay, ...]:
    entries = Counter(visit.in_camera for visit in visits)
    exits = Counter(visit.out_camera for visit in visits if visit.out_camera is not None)
    new = Counter(visit.in_camera for visit in visits if not visit.repeat)
    new.update(
        visit.out_camera for visit in visits if not visit.repeat and visit.out_camera is not None
    )
    seen = {(visit.in_camera, visit.visitor) for visit in visits}
    seen |= {(visit.out_camera, visit.visitor) for visit in visits if visit.out_camera is not None}
    unique = Counter(camera_id for camera_id, _ in seen)
    result: list[CameraDay] = []
    for camera in spec.doorway_cameras:
        observations = entries[camera.id] + exits[camera.id]
        if observations == 0:
            continue
        result.append(
            CameraDay(
                camera_id=camera.id,
                camera_name=camera.name,
                mode=camera.mode,
                entries=entries[camera.id],
                exits=exits[camera.id],
                unique=unique[camera.id],
                observations=observations,
                new=new[camera.id],
                matched=observations - new[camera.id],
            )
        )
    # Every sighting matches a visitor the doors already counted.
    area_visits = Counter(sighting.camera for sighting in sightings)
    area_unique = Counter(camera_id for camera_id, _ in {(s.camera, s.visitor) for s in sightings})
    for camera in spec.area_cameras:
        if area_visits[camera.id] == 0:
            continue
        result.append(
            CameraDay(
                camera_id=camera.id,
                camera_name=camera.name,
                mode=camera.mode,
                entries=None,
                exits=None,
                unique=area_unique[camera.id],
                observations=area_visits[camera.id],
                new=0,
                matched=area_visits[camera.id],
            )
        )
    return tuple(result)
