"""Daily visitor figures: deterministic, internally consistent, and truncated at the run time."""

from datetime import UTC, date, datetime, timedelta

from app.features.mock_data import model
from app.features.mock_data.calendar import MANILA, Month, days_between
from app.features.mock_data.catalog import DESKTOP_ENTERPRISE, ENTERPRISES, ENTERPRISES_BY_KEY
from app.features.mock_data.daily import day_origins
from app.features.mock_data.events import Visit, event_day, event_figures, truncate
from app.features.mock_data.model import (
    bin_day,
    bin_figures,
    day_figures,
    figures_at,
    month_day_figures,
)

NOW = datetime(2026, 11, 30, 18, 0, tzinfo=MANILA)
SAMPLE_DAYS = [date(2024, 1, 1), date(2024, 12, 24), date(2025, 4, 13), date(2026, 11, 29)]


def _clear_caches() -> None:
    model._whole_day.cache_clear()
    model._bin_day.cache_clear()


def test_figures_are_identical_on_every_run() -> None:
    first = [day_figures(spec, day) for spec in ENTERPRISES for day in SAMPLE_DAYS]
    _clear_caches()
    second = [day_figures(spec, day) for spec in ENTERPRISES for day in SAMPLE_DAYS]
    assert first == second
    assert event_day(DESKTOP_ENTERPRISE, SAMPLE_DAYS[1]) == event_day(
        DESKTOP_ENTERPRISE, SAMPLE_DAYS[1]
    )


def test_closed_days_have_no_figures() -> None:
    monday = date(2026, 11, 30)
    assert day_figures(ENTERPRISES_BY_KEY["tricias"], monday) is None
    assert day_figures(ENTERPRISES_BY_KEY["hallow"], monday) is None
    assert figures_at(ENTERPRISES_BY_KEY["tricias"], NOW) is None
    assert all(
        figures.day.weekday() != 0
        for figures in month_day_figures(ENTERPRISES_BY_KEY["hallow"], Month(2025, 3))
    )


def test_male_and_female_split_the_unique_visitors_every_day() -> None:
    for spec in ENTERPRISES:
        for figures in month_day_figures(spec, Month(2025, 12)):
            assert figures.male + figures.female == figures.unique > 0
            assert figures.entries == figures.unique + figures.repeats
            assert figures.exits <= figures.entries
            assert 0 <= figures.peak <= spec.max_simulated_occupancy
            assert figures.qualified_observations >= figures.entries + figures.exits
            doorway = [camera for camera in figures.cameras if camera.entries is not None]
            assert sum(camera.entries or 0 for camera in doorway) == figures.entries
            assert sum(camera.exits or 0 for camera in doorway) == figures.exits
            for camera in figures.cameras:
                assert camera.new + camera.matched == camera.observations


def test_origins_never_exceed_the_day_male_or_female() -> None:
    for spec in ENTERPRISES:
        for figures in month_day_figures(spec, Month(2026, 4)):
            origins = day_origins(spec, figures)
            assert set(origins) == {"otherCity", "otherProvince", "foreign"}
            males = sum(origin["male"] for origin in origins.values())
            females = sum(origin["female"] for origin in origins.values())
            assert 0 <= males <= figures.male
            assert 0 <= females <= figures.female
            assert males + females < figures.unique


def test_bin_model_figures_grow_through_the_day_and_end_at_the_whole_day() -> None:
    for key in ("pacita", "market", "apostol"):
        spec = ENTERPRISES_BY_KEY[key]
        day = date(2026, 11, 28)
        whole = day_figures(spec, day)
        assert whole is not None
        previous = None
        for minute in range(0, 24 * 60 + 1, 30):
            moment = datetime(2026, 11, 28, tzinfo=MANILA) + timedelta(minutes=minute)
            figures = bin_figures(spec, day, moment)
            assert figures is not None
            assert figures.unique <= figures.entries
            assert figures.exits <= figures.entries
            assert figures.occupancy <= figures.peak
            assert figures.male + figures.female == figures.unique
            if previous is not None:
                assert figures.entries >= previous.entries
                assert figures.exits >= previous.exits
                assert figures.unique >= previous.unique
                assert figures.peak >= previous.peak
            previous = figures
        assert previous == whole
        binned = bin_day(spec, day)
        assert binned is not None
        assert sum(binned.arrivals) == whole.entries
        assert sum(binned.departures) == whole.exits
        assert binned.peak == whole.peak


def _reference(visits: tuple[Visit, ...]) -> dict[str, int]:
    """The ml-service's daily_movements and unit counting, written out independently."""
    events = []
    for visit in visits:
        events.append((visit.in_at.isoformat(), 0, "entry", visit.visitor))
        if visit.out_at is not None:
            events.append((visit.out_at.isoformat(), 0, "exit", visit.visitor))
    entries = exits = returns = balance = peak = 0
    departed: set[str] = set()
    for _at, _rank, kind, visitor in sorted(events, key=lambda item: item[:3]):
        if kind == "entry":
            entries += 1
            balance += 1
            if visitor in departed:
                returns += 1
            departed.discard(visitor)
        else:
            exits += 1
            balance = max(0, balance - 1)
            departed.add(visitor)
        peak = max(peak, balance)
    females = {visit.visitor for visit in visits if visit.female}
    visitors = {visit.visitor for visit in visits}
    return {
        "entries": entries,
        "exits": exits,
        "repeats": returns,
        "occupancy": balance,
        "peak": peak,
        "unique": len(visitors),
        "female": len(females),
        "male": len(visitors - females),
    }


def _derived(figures: model.DayFigures) -> dict[str, int]:
    return {
        "entries": figures.entries,
        "exits": figures.exits,
        "repeats": figures.repeats,
        "occupancy": figures.occupancy,
        "peak": figures.peak,
        "unique": figures.unique,
        "female": figures.female,
        "male": figures.male,
    }


def test_event_model_figures_equal_the_desktop_rules() -> None:
    spec = DESKTOP_ENTERPRISE
    for day in days_between(date(2026, 10, 1), date(2026, 11, 29)):
        timeline = event_day(spec, day)
        assert timeline is not None
        figures = event_figures(spec, timeline)
        assert _derived(figures) == _reference(timeline.visits)
        plan = timeline.plan
        assert (figures.unique, figures.female, figures.repeats) == (
            plan.unique,
            plan.female,
            plan.repeats,
        )
        assert figures.exits == plan.exits
        for hour in (9, 13, 17):
            cut = truncate(
                timeline, datetime.combine(day, datetime.min.time(), MANILA).replace(hour=hour)
            )
            assert _derived(event_figures(spec, cut)) == _reference(cut.visits)


def test_event_model_timeline_rules() -> None:
    spec = DESKTOP_ENTERPRISE
    timeline = event_day(spec, date(2026, 11, 28))
    assert timeline is not None
    by_visitor: dict[str, list[Visit]] = {}
    for visit in timeline.visits:
        by_visitor.setdefault(visit.visitor, []).append(visit)
        assert timeline.cover_from_ts <= visit.in_ts <= timeline.cover_to_ts
        assert visit.out_ts is None or visit.in_ts < visit.out_ts <= timeline.cover_to_ts
        assert visit.in_camera in (1, 2)
        assert visit.visitor.startswith("v-")
    for visits in by_visitor.values():
        assert not visits[0].repeat
        assert all(visit.repeat for visit in visits[1:])
        for earlier, later in zip(visits, visits[1:], strict=False):
            assert earlier.out_ts is not None
            assert 10 * 60 <= later.in_ts - earlier.out_ts <= 20 * 60
        assert all(visit.out_ts is not None for visit in visits[:-1])
    missed = [visit for visit in timeline.visits if visit.out_ts is None]
    assert len(missed) == timeline.plan.missed_exits


def test_today_is_truncated_at_the_run_time() -> None:
    spec = DESKTOP_ENTERPRISE
    timeline = event_day(spec, NOW.date())
    assert timeline is not None
    cut = truncate(timeline, NOW)
    stop = int(NOW.timestamp())
    assert cut.cover_to_ts == stop
    assert all(visit.in_ts <= stop for visit in cut.visits)
    assert all(visit.out_ts is None or visit.out_ts <= stop for visit in cut.visits)
    dropped = [visit for visit in timeline.visits if visit.in_ts > stop]
    assert len(cut.visits) == len(timeline.visits) - len(dropped)
    inside = [
        visit
        for visit in timeline.visits
        if visit.in_ts <= stop and visit.out_ts is not None and visit.out_ts > stop
    ]
    assert sum(1 for visit in cut.visits if visit.out_ts is None) >= len(inside)
    now_figures = figures_at(spec, NOW)
    assert now_figures is not None
    assert _derived(now_figures) == _reference(cut.visits)
    assert now_figures.cover_to == NOW.astimezone(UTC)
    before_opening = figures_at(spec, datetime(2026, 11, 30, 4, 30, tzinfo=MANILA))
    assert before_opening is not None and before_opening.unique == 0
    for key in ("pacita", "riverside"):
        live = figures_at(ENTERPRISES_BY_KEY[key], NOW)
        whole = day_figures(ENTERPRISES_BY_KEY[key], NOW.date())
        assert live is not None and whole is not None
        assert 0 < live.entries < whole.entries
        assert live.cover_to == NOW


def test_month_figures_stop_at_the_run_time() -> None:
    days = month_day_figures(DESKTOP_ENTERPRISE, Month(2026, 11), NOW)
    assert days[-1].day == NOW.date()
    assert len(days) == 30
    assert month_day_figures(DESKTOP_ENTERPRISE, Month(2023, 12)) == []
