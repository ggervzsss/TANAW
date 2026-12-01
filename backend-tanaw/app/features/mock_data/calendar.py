"""Manila calendar rules of the dataset: months, due dates, opening times and workflow timing.

Every function takes ``now`` (an aware instant) instead of reading the clock. Times returned
are aware datetimes in Asia/Manila.
"""

import calendar as month_calendar
import random
from collections.abc import Iterator
from dataclasses import dataclass
from datetime import date, datetime, time, timedelta

from app.core.date_time import PHILIPPINE_TIME_ZONE
from app.features.accounts.opening_hours import WEEKDAYS
from app.features.accounts.opening_hours import is_open_at as hours_open_at
from app.features.mock_data.catalog import RANGE_START, EnterpriseSpec
from app.features.mock_data.seeds import seeded_random

MANILA = PHILIPPINE_TIME_ZONE
DEFAULT_DUE_DAY = 10
DAY_MINUTES = 24 * 60
OFFICE_OPENS = time(8, 30)
OFFICE_CLOSES = time(17, 0)
# Share of non-desktop reports sent after the due day.
LATE_SHARE = 0.1
LATE_DAYS = 4
DESKTOP_MISSING_MONTHS = 3
# When the preferred days have no office hours left, Staff act on one of the next few working
# days instead (never weeks later).
FALLBACK_WORKING_DAYS = 3


def to_manila(moment: datetime) -> datetime:
    if moment.tzinfo is None:
        raise ValueError("Generated data needs a timezone-aware time.")
    return moment.astimezone(MANILA)


def manila_today(now: datetime) -> date:
    return to_manila(now).date()


def at_minute(day: date, minute: int) -> datetime:
    """The Manila instant ``minute`` minutes after the day's local midnight (1440 = next day)."""
    return datetime.combine(day, time.min, MANILA) + timedelta(minutes=minute)


def day_start(day: date) -> datetime:
    return at_minute(day, 0)


def days_between(first: date, last: date) -> Iterator[date]:
    """Every date from ``first`` to ``last`` inclusive."""
    day = first
    while day <= last:
        yield day
        day += timedelta(days=1)


@dataclass(frozen=True, order=True)
class Month:
    year: int
    month: int

    def __post_init__(self) -> None:
        if not 1 <= self.month <= 12:
            raise ValueError("A month number runs from 1 to 12.")

    @classmethod
    def of(cls, day: date) -> Month:
        return cls(day.year, day.month)

    @classmethod
    def parse(cls, key: str) -> Month:
        year, month = key.split("-")
        return cls(int(year), int(month))

    @property
    def key(self) -> str:
        return f"{self.year:04d}-{self.month:02d}"

    @property
    def period(self) -> str:
        """The reporting period label TANAW uses, e.g. "November 2026"."""
        return f"{month_calendar.month_name[self.month]} {self.year}"

    @property
    def first_day(self) -> date:
        return date(self.year, self.month, 1)

    @property
    def day_count(self) -> int:
        return month_calendar.monthrange(self.year, self.month)[1]

    @property
    def last_day(self) -> date:
        return date(self.year, self.month, self.day_count)

    def days(self) -> list[date]:
        return list(days_between(self.first_day, self.last_day))

    def shifted(self, months: int) -> Month:
        index = self.year * 12 + self.month - 1 + months
        return Month(index // 12, index % 12 + 1)

    def next(self) -> Month:
        return self.shifted(1)

    def previous(self) -> Month:
        return self.shifted(-1)

    def starts_at(self) -> datetime:
        return day_start(self.first_day)

    def ends_at(self) -> datetime:
        return self.next().starts_at()


RANGE_START_MONTH = Month.of(RANGE_START)


def current_month(now: datetime) -> Month:
    return Month.of(manila_today(now))


def months_until(now: datetime) -> list[Month]:
    """Every month from January 2024 to the current Manila month inclusive."""
    last = current_month(now)
    months: list[Month] = []
    month = RANGE_START_MONTH
    while month <= last:
        months.append(month)
        month = month.next()
    return months


def submittable_months(now: datetime) -> list[Month]:
    """Months that have closed, so a report can exist for them."""
    current = current_month(now)
    return [month for month in months_until(now) if month < current]


def latest_overdue_month(now: datetime, due_day: int = DEFAULT_DUE_DAY) -> Month | None:
    """The latest month whose report is past its due date on the run date (None before the
    first one in range). The month just closed only counts once its due date has passed."""
    today = manila_today(now)
    month = current_month(now).previous()
    while not is_overdue(month, today, due_day):
        month = month.previous()
    return month if month >= RANGE_START_MONTH else None


def desktop_missing_months(now: datetime, due_day: int = DEFAULT_DUE_DAY) -> list[Month]:
    """The three latest overdue months, which the desktop enterprise has not sent. The desktop
    and the portal show a month as Missing only after its due date, so the month just closed
    is not one of them until then."""
    anchor = latest_overdue_month(now, due_day)
    if anchor is None:
        return []
    return [
        month
        for month in (
            anchor.shifted(-offset) for offset in range(DESKTOP_MISSING_MONTHS - 1, -1, -1)
        )
        if month >= RANGE_START_MONTH
    ]


def desktop_pending_months(now: datetime, due_day: int = DEFAULT_DUE_DAY) -> list[Month]:
    """Months after the missing ones: the current month, and the month just closed while its
    report is not yet due. The desktop shows them as Pending."""
    anchor = latest_overdue_month(now, due_day)
    return [month for month in months_until(now) if anchor is None or month > anchor]


def desktop_submitted_months(now: datetime, due_day: int = DEFAULT_DUE_DAY) -> list[Month]:
    """Months the desktop enterprise reported: everything before the missing ones."""
    missing = desktop_missing_months(now, due_day)
    if not missing:
        return []
    return [month for month in months_until(now) if month < missing[0]]


def unfilled_origin_days(now: datetime, previous_days: int = 3) -> list[date]:
    """Today and the days before it whose visitor origins the desktop user has not entered."""
    today = manila_today(now)
    return [today - timedelta(days=offset) for offset in range(previous_days, -1, -1)]


def due_date(month: Month, due_day: int = DEFAULT_DUE_DAY) -> date:
    """The day a month's report is due: ``due_day`` of the following month."""
    following = month.next()
    return date(following.year, following.month, min(due_day, following.day_count))


def is_overdue(month: Month, today: date, due_day: int = DEFAULT_DUE_DAY) -> bool:
    """Missing from the day after the due date, as the desktop and portal count it."""
    return today > due_date(month, due_day)


def is_working_day(day: date) -> bool:
    return day.weekday() < 5


def next_working_day(day: date) -> date:
    following = day + timedelta(days=1)
    while not is_working_day(following):
        following += timedelta(days=1)
    return following


def is_late_submitter(enterprise_key: str, month: Month, *, desktop: bool = False) -> bool:
    """About one in ten non-desktop reports arrives after the due day."""
    if desktop:
        return False
    return seeded_random(enterprise_key, month.key, "late").random() < LATE_SHARE


def submission_time(
    enterprise_key: str,
    month: Month,
    now: datetime,
    *,
    due_day: int = DEFAULT_DUE_DAY,
    late: bool = False,
) -> datetime | None:
    """When a month's report was sent: office hours from the 1st to the due day (or the four
    days after it when ``late``), weekdays preferred, never before the month closed and never
    after ``now``. None when no office hours have passed yet since the month closed.
    """
    rng = seeded_random(enterprise_key, month.key, "submitted")
    following = month.next()
    opens = following.starts_at()
    if to_manila(now) < opens:
        raise ValueError(f"{month.period} cannot be reported before it closes.")
    due = due_date(month, due_day)
    on_time = list(days_between(following.first_day, due))
    late_days = [due + timedelta(days=offset) for offset in range(1, LATE_DAYS + 1)]
    return _office_moment(rng, late_days if late else on_time, now, after=opens, fallback=on_time)


def received_time(submitted_at: datetime, now: datetime, rng: random.Random) -> datetime:
    """The backend receives a submission 2-30 seconds after the desktop sends it."""
    received = submitted_at + timedelta(seconds=rng.randint(2, 30))
    return min(received, max(to_manila(now), submitted_at)).astimezone(MANILA)


def acceptance_time(
    enterprise_key: str,
    month: Month,
    submitted_at: datetime,
    now: datetime,
    *,
    not_before: datetime | None = None,
) -> datetime | None:
    """Staff accept a report 0-3 working days after it arrives (or on a later day), in office
    hours, by ``now`` and not before ``not_before``. None when no office hours have passed
    since then."""
    rng = seeded_random(enterprise_key, month.key, "accepted")
    sent = to_manila(submitted_at)
    if not_before is not None:
        sent = max(sent, to_manila(not_before))
    days = [sent.date()]
    while len(days) < 4:
        days.append(next_working_day(days[-1]))
    after = sent + timedelta(minutes=rng.randint(20, 90))
    # Never before the backend received it (at most 30 seconds after sending).
    floor = sent + timedelta(seconds=31)
    later = _following_working_days(days[-1], FALLBACK_WORKING_DAYS)
    return _office_moment(rng, days, now, after=max(after, floor), fallback=later)


def generation_time(
    month: Month,
    after: datetime,
    now: datetime,
    *,
    due_day: int = DEFAULT_DUE_DAY,
    purpose: str = "generated",
) -> datetime | None:
    """When Staff generate a month's consolidated report: office hours on the 2nd-6th day after
    the due day (or any later day), after the last report they include (``after``), by
    ``now``. None when no office hours have passed since then.
    """
    rng = seeded_random("final-report", month.key, purpose)
    floor = to_manila(after)
    due = due_date(month, due_day)
    days = [due + timedelta(days=offset) for offset in range(2, 7)]
    days = [day for day in days if day >= floor.date()]
    later = floor + timedelta(minutes=rng.randint(30, 120))
    soon = [floor.date(), *_following_working_days(floor.date(), FALLBACK_WORKING_DAYS)]
    return _office_moment(rng, days, now, after=later, fallback=soon)


def _office_moment(
    rng: random.Random,
    days: list[date],
    now: datetime,
    *,
    after: datetime,
    fallback: list[date],
) -> datetime | None:
    """A random office-hours moment on one of ``days`` (weekdays preferred) within
    [``after``, ``now``], else on one of ``fallback``. None when neither has office hours in
    that span: Staff and enterprise users act during office hours only.
    """
    current = to_manila(now)
    after = to_manila(after)
    for candidates in (days, fallback):
        windows = [window for day in candidates if (window := _office_window(day, after, current))]
        if not windows:
            continue
        weekdays = [window for window in windows if is_working_day(window[0].date())]
        pool = (
            weekdays
            if weekdays and (len(weekdays) == len(windows) or rng.random() < 0.85)
            else windows
        )
        begin, end = pool[rng.randrange(len(pool))]
        span = int((end - begin).total_seconds())
        return (begin + timedelta(seconds=rng.randint(0, span))).replace(microsecond=0)
    return None


def _following_working_days(day: date, count: int) -> list[date]:
    """The ``count`` working days after ``day``."""
    days: list[date] = []
    while len(days) < count:
        day = next_working_day(day)
        days.append(day)
    return days


def _office_window(day: date, after: datetime, now: datetime) -> tuple[datetime, datetime] | None:
    begin = max(datetime.combine(day, OFFICE_OPENS, MANILA), after)
    end = min(datetime.combine(day, OFFICE_CLOSES, MANILA), now)
    if begin.microsecond:
        begin = begin.replace(microsecond=0) + timedelta(seconds=1)
    return (begin, end) if begin <= end else None


def open_windows(spec: EnterpriseSpec, day: date) -> list[tuple[int, int]]:
    """Open periods of the day as minutes after local midnight; "24:00" is 1440."""
    hours = spec.hours.for_day(WEEKDAYS[day.weekday()])
    if hours.mode == "closed" or spec.closed_on(day):
        return []
    if hours.mode == "open24h":
        return [(0, DAY_MINUTES)]
    return [(_minutes(period.open), _minutes(period.close)) for period in hours.periods]


def open_intervals(spec: EnterpriseSpec, day: date) -> list[tuple[datetime, datetime]]:
    """Open periods of the day as aware Manila datetimes (a "24:00" close is next midnight)."""
    return [(at_minute(day, begin), at_minute(day, end)) for begin, end in open_windows(spec, day)]


def is_open_on(spec: EnterpriseSpec, day: date) -> bool:
    return bool(open_windows(spec, day))


def is_open_at(spec: EnterpriseSpec, moment: datetime) -> bool:
    """Whether the place is open at that instant under its registered opening hours."""
    return hours_open_at(spec.hours, moment)


def opening_time(spec: EnterpriseSpec, day: date) -> datetime | None:
    windows = open_windows(spec, day)
    return at_minute(day, windows[0][0]) if windows else None


def closing_time(spec: EnterpriseSpec, day: date) -> datetime | None:
    windows = open_windows(spec, day)
    return at_minute(day, max(end for _, end in windows)) if windows else None


def _minutes(clock: str) -> int:
    hours, minutes = clock.split(":")
    return int(hours) * 60 + int(minutes)
