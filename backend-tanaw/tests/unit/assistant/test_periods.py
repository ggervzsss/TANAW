from datetime import date

import pytest

from app.features.assistant.periods import days_period, detect_periods, previous_period, span_label
from app.features.assistant.text import tokenize

TODAY = date(2026, 12, 2)


def periods(question: str) -> list[tuple[date, date, str]]:
    return [
        (item.start, item.end, item.label_en) for item in detect_periods(tokenize(question), TODAY)
    ]


@pytest.mark.parametrize(
    ("question", "expected"),
    [
        ("today", [(TODAY, TODAY, "today")]),
        ("kahapon", [(date(2026, 12, 1), date(2026, 12, 1), "yesterday")]),
        ("this week", [(date(2026, 11, 26), TODAY, "the past 7 days")]),
        ("last week", [(date(2026, 11, 19), date(2026, 11, 25), "last week (Nov 19–25, 2026)")]),
        ("this month", [(date(2026, 12, 1), date(2026, 12, 31), "December 2026 so far")]),
        ("nakaraang buwan", [(date(2026, 11, 1), date(2026, 11, 30), "November 2026")]),
        ("past 30 days", [(date(2026, 11, 3), TODAY, "the past 30 days")]),
        ("this year", [(date(2026, 1, 1), date(2026, 12, 31), "2026 so far")]),
        ("last year", [(date(2025, 1, 1), date(2025, 12, 31), "2025")]),
        ("Oktubre", [(date(2026, 10, 1), date(2026, 10, 31), "October 2026")]),
        ("nov 2025", [(date(2025, 11, 1), date(2025, 11, 30), "November 2025")]),
        ("2025", [(date(2025, 1, 1), date(2025, 12, 31), "2025")]),
    ],
)
def test_named_periods(question: str, expected: list[tuple[date, date, str]]) -> None:
    assert periods(question) == expected


def test_a_month_later_in_the_year_than_now_means_last_year() -> None:
    assert periods("visitors in December")[0][2] == "December 2026 so far"
    assert periods("visitors in March")[0][:2] == (date(2026, 3, 1), date(2026, 3, 31))
    assert periods("visitors in Disyembre 2025")[0][:2] == (date(2025, 12, 1), date(2025, 12, 31))


def test_two_periods_keep_their_order() -> None:
    assert [label for *_, label in periods("compare October and November")] == [
        "October 2026",
        "November 2026",
    ]


def test_previous_periods_for_comparisons() -> None:
    november = detect_periods(["november"], TODAY)[0]
    assert previous_period(november, TODAY).label_en == "October 2026"
    this_month = detect_periods(["this", "month"], TODAY)[0]
    before = previous_period(this_month, TODAY)
    assert (before.start, before.end) == (date(2026, 11, 1), date(2026, 11, 2))
    week = days_period(date(2026, 11, 26), TODAY, TODAY)
    assert (previous_period(week, TODAY).start, previous_period(week, TODAY).end) == (
        date(2026, 11, 19),
        date(2026, 11, 25),
    )
    assert previous_period(days_period(TODAY, TODAY, TODAY), TODAY).label_en == "yesterday"


def test_page_ranges_are_named_like_the_date_picker() -> None:
    assert days_period(date(2026, 12, 1), TODAY, TODAY).label_en == "December 2026 so far"
    assert days_period(date(2026, 1, 1), TODAY, TODAY).label_en == "2026 so far"
    assert days_period(date(2026, 11, 3), date(2026, 11, 9), TODAY).label_en == "Nov 3–9, 2026"
    assert span_label(date(2026, 11, 28), date(2026, 12, 4), "tl") == "Nob 28–Dis 4, 2026"
