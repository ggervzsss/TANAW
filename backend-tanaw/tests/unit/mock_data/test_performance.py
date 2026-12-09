"""The whole generated range stays quick enough to build on every run."""

import time
from datetime import date, datetime

from app.features.mock_data import model
from app.features.mock_data.calendar import MANILA, months_until
from app.features.mock_data.catalog import ENTERPRISES, RANGE_START
from app.features.mock_data.model import month_day_figures

NOW = datetime(2026, 11, 30, 18, 0, tzinfo=MANILA)
# Generous for slow or busy machines; the range takes a few seconds on a typical one.
BUDGET_SECONDS = 60


def test_whole_range_for_every_enterprise_is_quick_and_within_simulated_occupancy_limit() -> None:
    model._whole_day.cache_clear()
    model._bin_day.cache_clear()
    started = time.perf_counter()
    months = months_until(NOW)
    first_days: list[date] = []
    for spec in ENTERPRISES:
        days = [
            figures
            for month in months
            for figures in month_day_figures(spec, month, NOW if month == months[-1] else None)
        ]
        first_days.append(days[0].day)
        assert max(figures.peak for figures in days) <= spec.max_simulated_occupancy
    elapsed = time.perf_counter() - started
    assert min(first_days) == RANGE_START
    assert elapsed < BUDGET_SECONDS, f"took {elapsed:.1f} s"
