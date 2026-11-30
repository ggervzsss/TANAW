"""Deterministic daily visitor figures for every enterprise.

Non-desktop enterprises use the *bin model*: the day's entries are spread over five-minute bins
by the enterprise's hourly arrival profile, and each bin's visitors leave after a dwell drawn
from the enterprise's range. Cumulative entries, exits, unique visitors and occupancy are
therefore known at the end of every bin. Figures "at" a moment count the bins that have fully
elapsed by then, so a day in progress advances in five-minute steps and the figures at closing
time equal the whole day's.

The desktop enterprise uses the *event model* (:mod:`app.features.mock_data.events`), whose
figures are derived from a per-visitor timeline with the desktop's own rules.

Days are Asia/Manila business dates. Closed days have no figures (None).
"""

from collections.abc import Sequence
from dataclasses import dataclass
from datetime import date, datetime, timedelta
from functools import cache, lru_cache

from app.features.mock_data.calendar import (
    Month,
    at_minute,
    day_start,
    manila_today,
    open_windows,
    to_manila,
)
from app.features.mock_data.catalog import RANGE_START, EnterpriseSpec, enterprise
from app.features.mock_data.daily import (
    BIN_MINUTES,
    BINS_PER_DAY,
    CameraDay,
    DailyPlan,
    DayFigures,
    DayOrigins,
    arrival_slots,
    daily_plan,
    day_origins,
)
from app.features.mock_data.events import event_day, event_figures, truncate
from app.features.mock_data.seeds import seeded_random, split_total

__all__ = [
    "BinDay",
    "CameraDay",
    "DailyPlan",
    "DayFigures",
    "DayOrigins",
    "bin_day",
    "bin_figures",
    "day_figures",
    "day_origins",
    "figures_at",
    "month_day_figures",
    "origins_for",
]

DWELL_GROUPS = 2
CAMERA_SHARE_JITTER = 0.08
AREA_SHARE_JITTER = 0.1


@dataclass(frozen=True)
class BinDay:
    """A bin-model day: per five-minute bin arrivals, departures and end-of-bin occupancy."""

    key: str
    day: date
    plan: DailyPlan
    arrivals: tuple[int, ...]
    departures: tuple[int, ...]
    # Occupancy at the end of each bin, kept within [0, capacity].
    occupancy: tuple[int, ...]
    windows: tuple[tuple[int, int], ...]

    @property
    def peak(self) -> int:
        return max(self.occupancy, default=0)


@lru_cache(maxsize=1024)
def _bin_day(key: str, day: date) -> BinDay | None:
    spec = enterprise(key)
    plan = daily_plan(spec, day)
    if plan is None:
        return None
    rng = seeded_random(spec.key, day.isoformat(), "bins")
    slots = arrival_slots(spec, day)
    counts = split_total(plan.entries, [slot.weight for slot in slots])
    low, high = spec.dwell_minutes
    spread = high - low
    random = rng.random
    # (arrival bin, departure bin, visitors), in arrival order.
    groups: list[tuple[int, int, int]] = []
    for slot, count in zip(slots, counts, strict=True):
        if count == 0:
            continue
        last_bin = (slot.period_end - 1) // BIN_MINUTES
        parts = min(count, DWELL_GROUPS)
        size, extra = divmod(count, parts)
        for index in range(parts):
            dwell_bins = round((low + spread * random()) / BIN_MINUTES)
            leave = slot.bin + dwell_bins if dwell_bins > 1 else slot.bin + 1
            if leave > last_bin:
                leave = last_bin if last_bin > slot.bin else slot.bin
            groups.append((slot.bin, leave, size + 1 if index < extra else size))
    arrivals = [0] * BINS_PER_DAY
    departures = [0] * BINS_PER_DAY
    # The cameras miss the exits of the latest arrivals.
    missed = plan.missed_exits
    for arrive, leave, visitors in reversed(groups):
        dropped = missed if missed < visitors else visitors
        missed -= dropped
        arrivals[arrive] += visitors
        departures[leave] += visitors - dropped
    occupancy: list[int] = []
    inside = 0
    capacity = spec.capacity
    for arrived, left in zip(arrivals, departures, strict=True):
        inside += arrived - left
        occupancy.append(capacity if inside > capacity else inside if inside > 0 else 0)
    return BinDay(
        key=spec.key,
        day=day,
        plan=plan,
        arrivals=tuple(arrivals),
        departures=tuple(departures),
        occupancy=tuple(occupancy),
        windows=tuple(open_windows(spec, day)),
    )


def bin_day(spec: EnterpriseSpec, day: date) -> BinDay | None:
    return _bin_day(spec.key, day)


def elapsed_bins(day: date, until: datetime | None) -> int:
    """How many of the day's bins have fully elapsed at ``until`` (all of them when None)."""
    if until is None:
        return BINS_PER_DAY
    seconds = (to_manila(until) - day_start(day)).total_seconds()
    return max(0, min(BINS_PER_DAY, int(seconds // (BIN_MINUTES * 60))))


def bin_figures(
    spec: EnterpriseSpec, day: date, until: datetime | None = None
) -> DayFigures | None:
    """Bin-model figures for the day, counting the bins elapsed at ``until``."""
    model = bin_day(spec, day)
    if model is None:
        return None
    plan = model.plan
    elapsed = elapsed_bins(day, until)
    entries = sum(model.arrivals[:elapsed])
    exits = sum(model.departures[:elapsed])
    unique = entries * plan.unique // plan.entries if plan.entries else 0
    repeats = entries - unique
    female = unique * plan.female // plan.unique if plan.unique else 0
    begin = min(start for start, _ in model.windows)
    end = max(stop for _, stop in model.windows)
    cover_from = at_minute(day, begin)
    cover_to = at_minute(day, min(end, elapsed * BIN_MINUTES))
    if cover_to < cover_from:
        cover_to = cover_from
    active = [index for index in range(elapsed) if model.arrivals[index] or model.departures[index]]
    first_arrival = next((index for index in range(elapsed) if model.arrivals[index]), None)
    return DayFigures(
        key=spec.key,
        day=day,
        unique=unique,
        male=unique - female,
        female=female,
        entries=entries,
        exits=exits,
        repeats=repeats,
        peak=max(model.occupancy[:elapsed], default=0),
        occupancy=model.occupancy[elapsed - 1] if elapsed else 0,
        cover_from=cover_from,
        cover_to=cover_to,
        first_event_at=(
            at_minute(day, first_arrival * BIN_MINUTES) + timedelta(seconds=60)
            if first_arrival is not None
            else None
        ),
        last_event_at=(
            at_minute(day, active[-1] * BIN_MINUTES) + timedelta(seconds=240) if active else None
        ),
        cameras=_bin_cameras(spec, day, unique=unique, entries=entries, exits=exits),
    )


def _bin_cameras(
    spec: EnterpriseSpec, day: date, *, unique: int, entries: int, exits: int
) -> tuple[CameraDay, ...]:
    """Split the day's movements over the doorway cameras and add the open-space visits."""
    rng = seeded_random(spec.key, day.isoformat(), "cameras")
    doorways = spec.doorway_cameras
    weights = [
        camera.share * rng.uniform(1 - CAMERA_SHARE_JITTER, 1 + CAMERA_SHARE_JITTER)
        for camera in doorways
    ]
    area_shares = [
        camera.share * rng.uniform(1 - AREA_SHARE_JITTER, 1 + AREA_SHARE_JITTER)
        for camera in spec.area_cameras
    ]
    repeats = entries - unique
    # Rows of a visitor's first visit are new identities; the rest match an earlier sighting.
    new_total = unique + max(0, exits - repeats)
    camera_entries = split_total(entries, weights)
    camera_exits = split_total(exits, weights)
    camera_unique = split_total(unique, weights)
    observations = [
        entry + exit_ for entry, exit_ in zip(camera_entries, camera_exits, strict=True)
    ]
    camera_new = split_total(new_total, [float(value) for value in observations])
    result = [
        CameraDay(
            camera_id=camera.id,
            camera_name=camera.name,
            mode=camera.mode,
            entries=camera_entries[index],
            exits=camera_exits[index],
            unique=camera_unique[index],
            observations=observations[index],
            new=camera_new[index],
            matched=observations[index] - camera_new[index],
        )
        for index, camera in enumerate(doorways)
    ]
    for camera, share in zip(spec.area_cameras, area_shares, strict=True):
        visits = min(unique, round(unique * share))
        result.append(
            CameraDay(
                camera_id=camera.id,
                camera_name=camera.name,
                mode=camera.mode,
                entries=None,
                exits=None,
                unique=visits,
                observations=visits,
                new=0,
                matched=visits,
            )
        )
    return tuple(
        sorted(
            (camera for camera in result if camera.observations > 0),
            key=lambda camera: camera.camera_id,
        )
    )


@cache
def _whole_day(key: str, day: date) -> DayFigures | None:
    spec = enterprise(key)
    if spec.is_desktop:
        timeline = event_day(spec, day)
        return None if timeline is None else event_figures(spec, timeline)
    return bin_figures(spec, day)


def day_figures(
    spec: EnterpriseSpec, day: date, until: datetime | None = None
) -> DayFigures | None:
    """The day's figures (None when closed), up to ``until`` when it falls inside the day.

    ``until`` at or after the day's end, or None, gives the whole day. A moment before the
    day gives an empty day (no visitors yet).
    """
    if until is None or to_manila(until) >= day_start(day + timedelta(days=1)):
        return _whole_day(spec.key, day)
    if spec.is_desktop:
        timeline = event_day(spec, day)
        return None if timeline is None else event_figures(spec, truncate(timeline, until))
    return bin_figures(spec, day, until)


def figures_at(spec: EnterpriseSpec, moment: datetime) -> DayFigures | None:
    """Cumulative figures since local midnight at ``moment`` (for telemetry and live feeds)."""
    return day_figures(spec, manila_today(moment), moment)


def month_day_figures(
    spec: EnterpriseSpec, month: Month, until: datetime | None = None
) -> list[DayFigures]:
    """Figures of the month's days that had visitors, from 2024-01-01 and up to ``until``."""
    last = month.last_day if until is None else min(month.last_day, manila_today(until))
    result: list[DayFigures] = []
    day = max(month.first_day, RANGE_START)
    while day <= last:
        figures = day_figures(spec, day, until)
        if figures is not None and figures.has_visitors:
            result.append(figures)
        day += timedelta(days=1)
    return result


def origins_for(spec: EnterpriseSpec, days: Sequence[DayFigures]) -> dict[str, DayOrigins]:
    """Recorded visitor origins of each day with visitors, keyed by ISO date."""
    return {
        figures.day.isoformat(): day_origins(spec, figures)
        for figures in days
        if figures.has_visitors
    }
