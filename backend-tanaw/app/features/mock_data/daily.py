"""Per-day visitor plan and the day figures both visitor models produce.

The plan fixes a day's unique visitors (U), repeat entries (R), missed exits (X) and female
visitors (F) from the enterprise's base pattern, the season, yearly growth and day noise. The
bin model (non-desktop enterprises) and the event model (the desktop enterprise) both start
from it and report a :class:`DayFigures`.
"""

from dataclasses import dataclass
from datetime import UTC, date, datetime, timedelta
from functools import cache

from app.features.mock_data.calendar import DAY_MINUTES, open_windows
from app.features.mock_data.catalog import ORIGINS, RANGE_START, EnterpriseSpec, enterprise
from app.features.mock_data.seeds import seeded_random

BIN_MINUTES = 5
BINS_PER_DAY = DAY_MINUTES // BIN_MINUTES
# Visitors stop arriving this long before a place closes (not for places open 24 hours).
LAST_ARRIVAL_MINUTES = 15
YEARLY_GROWTH = 0.05
DECEMBER_FACTOR = 1.25
SUMMER_FACTOR = 1.10
DAY_NOISE = (0.85, 1.15)
REPEAT_SHARE = (0.03, 0.08)
MISSED_EXIT_SHARE = (0.005, 0.015)
FEMALE_SHARE = (0.44, 0.56)
ORIGIN_FEMALE_SHARE = (0.4, 0.6)

DayOrigins = dict[str, dict[str, int]]


@dataclass(frozen=True)
class DailyPlan:
    key: str
    day: date
    unique: int
    repeats: int
    missed_exits: int
    female: int

    @property
    def male(self) -> int:
        return self.unique - self.female

    @property
    def entries(self) -> int:
        return self.unique + self.repeats

    @property
    def exits(self) -> int:
        return self.entries - self.missed_exits


@dataclass(frozen=True)
class CameraDay:
    camera_id: int
    camera_name: str
    mode: str
    # None for open-space cameras, which do not count doorway movements.
    entries: int | None
    exits: int | None
    unique: int
    observations: int
    new: int
    matched: int


@dataclass(frozen=True)
class DayFigures:
    """One business day's figures, for the whole day or up to a moment of it."""

    key: str
    day: date
    unique: int
    male: int
    female: int
    entries: int
    exits: int
    repeats: int
    peak: int
    # Occupancy at the end of the covered time (the live count for a day in progress).
    occupancy: int
    cover_from: datetime | None
    cover_to: datetime | None
    first_event_at: datetime | None
    last_event_at: datetime | None
    cameras: tuple[CameraDay, ...]

    @property
    def covered_ms(self) -> int:
        if self.cover_from is None or self.cover_to is None:
            return 0
        return max(0, round((self.cover_to - self.cover_from).total_seconds() * 1000))

    @property
    def qualified_observations(self) -> int:
        return sum(camera.observations for camera in self.cameras)

    @property
    def has_visitors(self) -> bool:
        return self.unique > 0


def seasonal_factor(spec: EnterpriseSpec, day: date) -> float:
    """December crowds, the April-May peak of outdoor places and 5% yearly growth from 2024."""
    factor: float = (1 + YEARLY_GROWTH) ** ((day - RANGE_START).days / 365.25)
    if day.month == 12:
        factor *= DECEMBER_FACTOR
    elif spec.summer_peak and day.month in (4, 5):
        factor *= SUMMER_FACTOR
    return factor


def daily_plan(spec: EnterpriseSpec, day: date) -> DailyPlan | None:
    """The day's visitor plan, or None when the place is closed that day."""
    base = spec.base_unique[day.weekday()]
    if base <= 0 or not open_windows(spec, day):
        return None
    rng = seeded_random(spec.key, day.isoformat(), "plan")
    unique = max(1, round(base * seasonal_factor(spec, day) * rng.uniform(*DAY_NOISE)))
    repeats = round(unique * rng.uniform(*REPEAT_SHARE))
    missed = min(unique, round(unique * rng.uniform(*MISSED_EXIT_SHARE)))
    female = round(unique * rng.uniform(*FEMALE_SHARE))
    return DailyPlan(spec.key, day, unique, repeats, missed, female)


@dataclass(frozen=True)
class ArrivalSlot:
    """A five-minute bin in which visitors may arrive."""

    bin: int
    weight: float
    # Minute (after local midnight) at which the open period holding this bin closes.
    period_end: int


def arrival_slots(spec: EnterpriseSpec, day: date) -> tuple[ArrivalSlot, ...]:
    """The bins in which visitors may arrive, from the day's opening hours and hourly profile."""
    return _weekday_slots(spec.key, day.weekday())


@cache
def _weekday_slots(key: str, weekday: int) -> tuple[ArrivalSlot, ...]:
    spec = enterprise(key)
    # Opening hours repeat weekly, so any date with this weekday gives the same windows.
    sample_day = RANGE_START + timedelta(days=(weekday - RANGE_START.weekday()) % 7)
    slots: list[ArrivalSlot] = []
    for begin, end in open_windows(spec, sample_day):
        margin = 0 if end - begin >= DAY_MINUTES else min(LAST_ARRIVAL_MINUTES, (end - begin) // 2)
        first = -(-begin // BIN_MINUTES)
        bin_index = first
        while bin_index * BIN_MINUTES < end - margin:
            hour = (bin_index * BIN_MINUTES) // 60
            weight = max(spec.hourly_profile[hour], 0.25)
            slots.append(ArrivalSlot(bin_index, weight, end))
            bin_index += 1
    return tuple(slots)


def day_origins(spec: EnterpriseSpec, figures: DayFigures) -> DayOrigins:
    """Visitors from the origins the cameras cannot tell, as the desktop user records them.

    Other-origin males never exceed the day's male visitors, nor females its female visitors.
    """
    rng = seeded_random(spec.key, figures.day.isoformat(), "origins")
    male_left, female_left = figures.male, figures.female
    result: DayOrigins = {}
    for origin, (low, high) in spec.origin_shares.ranges():
        total = round(figures.unique * rng.uniform(low, high))
        female = min(female_left, round(total * rng.uniform(*ORIGIN_FEMALE_SHARE)))
        male = min(male_left, total - female)
        result[origin] = {"male": male, "female": female}
        male_left -= male
        female_left -= female
    return {origin: result[origin] for origin in ORIGINS}


def utc_iso(moment: datetime) -> str:
    """The UTC ISO form the desktop's ml-service writes, e.g. 2026-11-30T00:12:03+00:00."""
    return moment.astimezone(UTC).isoformat()
