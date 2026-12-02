"""Periods named in a question, such as "today", "last month", "November" or "the past 30 days".

Days are Philippine calendar days. A period may end after today (this month, a named current
month); answers count only up to today.
"""

from __future__ import annotations

import re
from collections.abc import Sequence
from dataclasses import dataclass
from datetime import date, timedelta
from typing import Literal

from app.features.assistant.lexicon import MAY_MONTH_LEADS, MONTH_WORDS
from app.features.assistant.text import find_phrase

PeriodKind = Literal["day", "range", "month", "month_to_date", "year", "year_to_date"]
MAX_PERIOD_DAYS = 3650

MONTHS_EN = (
    "January",
    "February",
    "March",
    "April",
    "May",
    "June",
    "July",
    "August",
    "September",
    "October",
    "November",
    "December",
)
MONTHS_TL = (
    "Enero",
    "Pebrero",
    "Marso",
    "Abril",
    "Mayo",
    "Hunyo",
    "Hulyo",
    "Agosto",
    "Setyembre",
    "Oktubre",
    "Nobyembre",
    "Disyembre",
)
_YEAR = re.compile(r"^20\d{2}$")
_NUMBER = re.compile(r"^\d{1,3}$")


@dataclass(frozen=True)
class Period:
    start: date
    end: date
    kind: PeriodKind
    label_en: str
    label_tl: str

    def label(self, language: str) -> str:
        return self.label_tl if language == "tl" else self.label_en

    def last_counted_day(self, today: date) -> date:
        return min(self.end, today)

    @property
    def month_key(self) -> str | None:
        """YYYY-MM when the period is one calendar month."""
        if self.kind in {"month", "month_to_date"}:
            return f"{self.start.year:04d}-{self.start.month:02d}"
        return None


def month_label(year: int, month: int, language: str) -> str:
    names = MONTHS_TL if language == "tl" else MONTHS_EN
    return f"{names[month - 1]} {year}"


def short_day(day: date, language: str) -> str:
    names = MONTHS_TL if language == "tl" else MONTHS_EN
    return f"{names[day.month - 1][:3]} {day.day}"


def span_label(start: date, end: date, language: str) -> str:
    """ "Nov 3, 2026", "Nov 3–9, 2026", "Nov 28–Dec 4, 2026" or across years in full."""
    if start == end:
        return f"{short_day(start, language)}, {start.year}"
    if start.year != end.year:
        return f"{short_day(start, language)}, {start.year}–{short_day(end, language)}, {end.year}"
    if start.month == end.month:
        return f"{short_day(start, language)}–{end.day}, {end.year}"
    return f"{short_day(start, language)}–{short_day(end, language)}, {end.year}"


def _last_day(year: int, month: int) -> date:
    following = date(year + (month == 12), month % 12 + 1, 1)
    return following - timedelta(days=1)


def month_period(year: int, month: int, today: date) -> Period:
    start = date(year, month, 1)
    end = _last_day(year, month)
    if start <= today <= end:
        return Period(
            start,
            end,
            "month_to_date",
            f"{month_label(year, month, 'en')} so far",
            f"{month_label(year, month, 'tl')} hanggang ngayon",
        )
    return Period(
        start, end, "month", month_label(year, month, "en"), month_label(year, month, "tl")
    )


def year_period(year: int, today: date) -> Period:
    start, end = date(year, 1, 1), date(year, 12, 31)
    if start <= today <= end:
        return Period(start, end, "year_to_date", f"{year} so far", f"{year} hanggang ngayon")
    return Period(start, end, "year", str(year), str(year))


def today_period(today: date) -> Period:
    return Period(today, today, "day", "today", "ngayong araw")


def days_period(start: date, end: date, today: date) -> Period:
    """Any span of days, named the way the portal's date picker would show it."""
    if start == end:
        if start == today:
            return today_period(today)
        if start == today - timedelta(days=1):
            return Period(start, end, "day", "yesterday", "kahapon")
        return Period(start, end, "day", span_label(start, end, "en"), span_label(start, end, "tl"))
    if start.day == 1 and start.year == end.year and start.month == end.month:
        if end == _last_day(start.year, start.month) or end == today:
            return month_period(start.year, start.month, today)
    if start == date(today.year, 1, 1) and end == today:
        return year_period(today.year, today)
    days = (end - start).days + 1
    if end == today:
        return Period(start, end, "range", f"the past {days} days", f"nitong nakaraang {days} araw")
    return Period(start, end, "range", span_label(start, end, "en"), span_label(start, end, "tl"))


def previous_period(period: Period, today: date) -> Period:
    """What a comparison sets the period against: the month or year before, or the days before."""
    if period.kind == "month":
        before = period.start - timedelta(days=1)
        return month_period(before.year, before.month, today)
    if period.kind == "month_to_date":
        before = period.start - timedelta(days=1)
        start = before.replace(day=1)
        end = start.replace(day=min(today.day, before.day))
        return Period(
            start, end, "range", span_label(start, end, "en"), span_label(start, end, "tl")
        )
    if period.kind == "year":
        return year_period(period.start.year - 1, today)
    if period.kind == "year_to_date":
        start = date(period.start.year - 1, 1, 1)
        end = _same_day_last_year(today)
        return Period(
            start, end, "range", span_label(start, end, "en"), span_label(start, end, "tl")
        )
    length = (period.end - period.start).days + 1
    end = period.start - timedelta(days=1)
    return days_period(end - timedelta(days=length - 1), end, today)


def _same_day_last_year(day: date) -> date:
    try:
        return day.replace(year=day.year - 1)
    except ValueError:  # Feb 29
        return day.replace(year=day.year - 1, day=28)


@dataclass(frozen=True)
class _Found:
    index: int
    length: int
    period: Period


_FIXED_PHRASES: tuple[tuple[str, str], ...] = (
    ("this week", "week"),
    ("this past week", "week"),
    ("past week", "week"),
    ("ngayong linggo", "week"),
    ("nitong linggo", "week"),
    ("last week", "last_week"),
    ("previous week", "last_week"),
    ("nakaraang linggo", "last_week"),
    ("isang linggo", "last_week"),
    ("this month", "month"),
    ("ngayong buwan", "month"),
    ("nitong buwan", "month"),
    ("last month", "last_month"),
    ("previous month", "last_month"),
    ("nakaraang buwan", "last_month"),
    ("isang buwan", "last_month"),
    ("this year", "year"),
    ("ngayong taon", "year"),
    ("nitong taon", "year"),
    ("last year", "last_year"),
    ("previous year", "last_year"),
    ("nakaraang taon", "last_year"),
    ("isang taon", "last_year"),
    ("ngayong araw", "today"),
    ("ngayon araw", "today"),
    ("today", "today"),
    ("tonight", "today"),
    ("yesterday", "yesterday"),
    ("kahapon", "yesterday"),
)


def _fixed_period(name: str, today: date) -> Period:
    if name == "today":
        return today_period(today)
    if name == "yesterday":
        return days_period(today - timedelta(days=1), today - timedelta(days=1), today)
    if name == "week":
        return days_period(today - timedelta(days=6), today, today)
    if name == "last_week":
        start, end = today - timedelta(days=13), today - timedelta(days=7)
        return Period(
            start,
            end,
            "range",
            f"last week ({span_label(start, end, 'en')})",
            f"noong nakaraang linggo ({span_label(start, end, 'tl')})",
        )
    if name == "month":
        return month_period(today.year, today.month, today)
    if name == "last_month":
        before = today.replace(day=1) - timedelta(days=1)
        return month_period(before.year, before.month, today)
    if name == "year":
        return year_period(today.year, today)
    return year_period(today.year - 1, today)


def _find_fixed(words: Sequence[str], today: date) -> list[_Found]:
    found: list[_Found] = []
    for phrase, name in _FIXED_PHRASES:
        parts = phrase.split()
        index = find_phrase(words, parts)
        while index is not None:
            found.append(_Found(index, len(parts), _fixed_period(name, today)))
            index = find_phrase(words, parts, index + len(parts))
    return found


def _find_recent_days(words: Sequence[str], today: date) -> list[_Found]:
    """ "past 30 days", "last 14 days", "nakaraang 7 araw"."""
    found: list[_Found] = []
    for index in range(len(words) - 2):
        lead, number, unit = words[index : index + 3]
        if lead not in {"past", "last", "previous", "nakaraang", "huling"}:
            continue
        if not _NUMBER.match(number) or unit not in {"days", "day", "araw"}:
            continue
        days = max(1, min(int(number), MAX_PERIOD_DAYS))
        found.append(_Found(index, 3, days_period(today - timedelta(days=days - 1), today, today)))
    return found


def _find_months_and_years(words: Sequence[str], today: date) -> list[_Found]:
    found: list[_Found] = []
    used: set[int] = set()
    for index, word in enumerate(words):
        month = MONTH_WORDS.get(word)
        if month is None:
            continue
        year_index = next(
            (i for i in (index + 1, index - 1) if 0 <= i < len(words) and _YEAR.match(words[i])),
            None,
        )
        if word == "may" and year_index is None:
            if index == 0 or words[index - 1] not in MAY_MONTH_LEADS:
                continue
        if year_index is not None:
            year = int(words[year_index])
            used.add(year_index)
        else:
            year = today.year if month <= today.month else today.year - 1
        start = min(index, year_index if year_index is not None else index)
        found.append(
            _Found(start, 2 if year_index is not None else 1, month_period(year, month, today))
        )
        used.add(index)
    for index, word in enumerate(words):
        if index not in used and _YEAR.match(word):
            found.append(_Found(index, 1, year_period(int(word), today)))
    return found


def detect_periods(words: Sequence[str], today: date) -> list[Period]:
    """Every period the question names, in the order it names them, without overlaps."""
    candidates = sorted(
        [
            *_find_recent_days(words, today),
            *_find_fixed(words, today),
            *_find_months_and_years(words, today),
        ],
        key=lambda item: (item.index, -item.length),
    )
    periods: list[Period] = []
    taken: set[int] = set()
    for item in candidates:
        span = set(range(item.index, item.index + item.length))
        if span & taken:
            continue
        taken |= span
        if item.period not in periods:
            periods.append(item.period)
    return periods
