"""Manila calendar rules of the generated dataset."""

from datetime import UTC, date, datetime, time, timedelta

import pytest

from app.features.mock_data.calendar import (
    MANILA,
    Month,
    acceptance_time,
    closing_time,
    current_month,
    desktop_missing_months,
    desktop_pending_months,
    desktop_submitted_months,
    due_date,
    generation_time,
    is_open_at,
    is_overdue,
    latest_overdue_month,
    months_until,
    open_intervals,
    opening_time,
    submission_time,
    submittable_months,
    unfilled_origin_days,
)
from app.features.mock_data.catalog import ENTERPRISES_BY_KEY
from app.features.reporting.periods import reporting_period_submission_error
from tests.unit.mock_data.support import present

NOW = datetime(2026, 11, 30, 18, 0, tzinfo=MANILA)


def test_range_runs_from_january_2024_to_the_current_manila_month() -> None:
    months = months_until(NOW)
    assert months[0] == Month(2024, 1)
    assert months[-1] == Month(2026, 11)
    assert len(months) == 35
    assert submittable_months(NOW)[-1] == Month(2026, 10)


def test_current_month_uses_manila_time() -> None:
    late_utc = datetime(2026, 11, 30, 16, 30, tzinfo=UTC)  # December 1, 00:30 in Manila
    assert current_month(late_utc) == Month(2026, 12)
    with pytest.raises(ValueError):
        current_month(datetime(2026, 11, 30, 16, 30))


def test_desktop_misses_the_three_latest_overdue_months() -> None:
    assert desktop_missing_months(NOW) == [Month(2026, 8), Month(2026, 9), Month(2026, 10)]
    assert desktop_pending_months(NOW) == [Month(2026, 11)]
    submitted = desktop_submitted_months(NOW)
    assert submitted[0] == Month(2024, 1)
    assert submitted[-1] == Month(2026, 7)


@pytest.mark.parametrize(
    ("now", "due_day", "missing", "pending"),
    [
        # Before the due day the month just closed is Pending, not Missing.
        (datetime(2026, 12, 1, 0, 30, tzinfo=MANILA), 10, (8, 10), [(2026, 11), (2026, 12)]),
        (datetime(2026, 12, 10, 23, 0, tzinfo=MANILA), 10, (8, 10), [(2026, 11), (2026, 12)]),
        (datetime(2026, 12, 11, 0, 5, tzinfo=MANILA), 10, (9, 11), [(2026, 12)]),
        (datetime(2026, 11, 15, 9, 0, tzinfo=MANILA), 20, (7, 9), [(2026, 10), (2026, 11)]),
        (datetime(2026, 11, 15, 9, 0, tzinfo=MANILA), 5, (8, 10), [(2026, 11)]),
    ],
)
def test_missing_months_follow_the_due_date(
    now: datetime, due_day: int, missing: tuple[int, int], pending: list[tuple[int, int]]
) -> None:
    first, last = missing
    expected = [Month(2026, month) for month in range(first, last + 1)]
    assert desktop_missing_months(now, due_day) == expected
    assert all(is_overdue(month, now.date(), due_day) for month in expected)
    assert desktop_pending_months(now, due_day) == [Month(*item) for item in pending]
    assert desktop_submitted_months(now, due_day)[-1] == expected[0].previous()


def test_missing_months_cross_the_year_boundary() -> None:
    new_year = datetime(2027, 1, 1, 8, 0, tzinfo=MANILA)
    assert latest_overdue_month(new_year) == Month(2026, 11)
    assert desktop_missing_months(new_year) == [Month(2026, 9), Month(2026, 10), Month(2026, 11)]
    assert desktop_pending_months(new_year) == [Month(2026, 12), Month(2027, 1)]
    assert desktop_missing_months(datetime(2024, 2, 1, tzinfo=MANILA)) == []
    assert desktop_missing_months(datetime(2024, 3, 11, tzinfo=MANILA)) == [
        Month(2024, 1),
        Month(2024, 2),
    ]


def test_month_labels_and_bounds() -> None:
    month = Month(2026, 2)
    assert month.period == "February 2026"
    assert month.key == "2026-02"
    assert month.day_count == 28
    assert month.previous() == Month(2026, 1)
    assert Month(2026, 12).next() == Month(2027, 1)
    assert month.starts_at().isoformat() == "2026-02-01T00:00:00+08:00"


def test_due_dates() -> None:
    october = Month(2026, 10)
    assert due_date(october) == date(2026, 11, 10)
    assert due_date(october, 20) == date(2026, 11, 20)
    assert not is_overdue(october, date(2026, 11, 10))
    assert is_overdue(october, date(2026, 11, 11))


def _office_hours(moment: datetime) -> bool:
    local = moment.astimezone(MANILA).time()
    return time(8, 30) <= local <= time(17, 0)


@pytest.mark.parametrize("due_day", [5, 10, 15, 20])
def test_submissions_fall_in_office_hours_before_the_due_day(due_day: int) -> None:
    for month in submittable_months(NOW)[:-1]:
        for key in ("apostol", "pacita", "balon"):
            sent = present(submission_time(key, month, NOW, due_day=due_day))
            assert sent == submission_time(key, month, NOW, due_day=due_day)
            assert reporting_period_submission_error(month.period, sent) is None
            assert month.next().first_day <= sent.date() <= due_date(month, due_day)
            assert _office_hours(sent)
            late = present(submission_time(key, month, NOW, due_day=due_day, late=True))
            assert due_date(month, due_day) < late.date()
            assert late.date() <= due_date(month, due_day) + timedelta(days=4)


def test_every_step_happens_in_office_hours_by_the_run_time() -> None:
    october = Month(2026, 10)
    for now in (
        datetime(2026, 11, 2, 9, 0, tzinfo=MANILA),
        datetime(2026, 11, 3, 0, 30, tzinfo=MANILA),
        datetime(2026, 11, 12, 10, 0, tzinfo=MANILA),
    ):
        for key in ("riverside", "market", "hallow"):
            for late in (False, True):
                sent = present(submission_time(key, october, now, late=late))
                assert sent <= now
                assert _office_hours(sent)
                assert reporting_period_submission_error(october.period, sent) is None
                accepted = acceptance_time(key, october, sent, now)
                if accepted is None:
                    continue
                assert sent < accepted <= now
                assert _office_hours(accepted)
                generated = generation_time(october, accepted, now)
                if generated is not None:
                    assert accepted < generated <= now
                    assert _office_hours(generated)
    with pytest.raises(ValueError):
        submission_time("riverside", Month(2026, 11), NOW)


def test_nothing_happens_before_the_first_office_hours() -> None:
    october = Month(2026, 10)
    for now in (
        datetime(2026, 11, 1, 0, 30, tzinfo=MANILA),
        datetime(2026, 11, 1, 8, 29, tzinfo=MANILA),
    ):
        assert submission_time("riverside", october, now) is None
    sent = datetime(2026, 11, 2, 16, 59, tzinfo=MANILA)
    morning = datetime(2026, 11, 3, 7, 0, tzinfo=MANILA)
    assert acceptance_time("riverside", october, sent, morning) is None
    assert generation_time(october, sent, datetime(2026, 11, 2, 23, tzinfo=MANILA)) is None


def test_acceptance_can_wait_for_a_later_moment() -> None:
    month = Month(2026, 6)
    sent = present(submission_time("pacita", month, NOW))
    later = datetime(2026, 7, 20, 10, 0, tzinfo=MANILA)
    accepted = present(acceptance_time("pacita", month, sent, NOW, not_before=later))
    assert accepted > later
    assert _office_hours(accepted)


def test_review_and_generation_follow_submission() -> None:
    month = Month(2026, 6)
    sent = present(submission_time("pacita", month, NOW))
    accepted = present(acceptance_time("pacita", month, sent, NOW))
    assert sent + timedelta(seconds=31) <= accepted
    assert (accepted.date() - sent.date()).days <= 5
    assert _office_hours(accepted)
    generated = present(generation_time(month, accepted, NOW))
    assert generated > accepted
    assert _office_hours(generated)


def test_unfilled_days_are_today_and_the_three_before() -> None:
    assert unfilled_origin_days(NOW) == [
        date(2026, 11, 27),
        date(2026, 11, 28),
        date(2026, 11, 29),
        date(2026, 11, 30),
    ]


def test_opening_hours_drive_open_intervals() -> None:
    market = ENTERPRISES_BY_KEY["market"]
    bar = ENTERPRISES_BY_KEY["tricias"]
    church = ENTERPRISES_BY_KEY["apostol"]
    monday, tuesday, sunday = date(2026, 11, 30), date(2026, 12, 1), date(2026, 11, 29)
    assert open_intervals(market, monday) == [
        (datetime(2026, 11, 30, tzinfo=MANILA), datetime(2026, 12, 1, tzinfo=MANILA))
    ]
    assert open_intervals(bar, monday) == []
    assert open_intervals(bar, tuesday) == [
        (datetime(2026, 12, 1, 16, tzinfo=MANILA), datetime(2026, 12, 2, tzinfo=MANILA))
    ]
    assert opening_time(church, sunday) == datetime(2026, 11, 29, 5, tzinfo=MANILA)
    assert opening_time(church, monday) == datetime(2026, 11, 30, 5, 30, tzinfo=MANILA)
    assert closing_time(church, sunday) == datetime(2026, 11, 29, 21, tzinfo=MANILA)
    assert is_open_at(market, datetime(2026, 11, 30, 3, tzinfo=MANILA))
    assert is_open_at(bar, datetime(2026, 12, 1, 23, 59, tzinfo=MANILA))
    assert not is_open_at(bar, datetime(2026, 11, 30, 20, tzinfo=MANILA))
    assert not is_open_at(church, datetime(2026, 11, 30, 21, tzinfo=MANILA))
