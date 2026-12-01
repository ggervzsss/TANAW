"""When the IT side's steps happen: office hours for LGU people, never after the run, and
the resolved background requests from 2024 on."""

from collections.abc import Callable
from datetime import date, datetime, time, timedelta

from app.features.mock_data.calendar import (
    MANILA,
    OFFICE_CLOSES,
    OFFICE_OPENS,
    months_until,
    open_intervals,
    to_manila,
)
from app.features.mock_data.catalog import ENTERPRISES, ENTERPRISES_BY_KEY
from app.features.mock_data.it_scenarios import (
    BACKGROUND_PER_MONTH,
    BACKGROUND_POOL,
    BACKGROUND_QUIET,
    LGU_ACTORS,
    Scenario,
    Step,
)
from app.features.mock_data.seeds import seeded_random


def office_moment(at: datetime, now: datetime, jitter: int = 0) -> datetime | None:
    """The first office-hours moment at or after ``at`` (plus ``jitter`` minutes when it had to
    wait for the office to open), or None when that is after ``now``."""
    local = to_manila(at)
    for _ in range(14):
        opens = datetime.combine(local.date(), OFFICE_OPENS, MANILA)
        closes = datetime.combine(local.date(), OFFICE_CLOSES, MANILA)
        if local < opens:
            local = opens + timedelta(minutes=jitter)
        if opens <= local <= closes:
            return local.replace(microsecond=0) if local <= now else None
        local = datetime.combine(local.date() + timedelta(days=1), time.min, MANILA)
    return None


def last_office_moment(now: datetime, back: timedelta = timedelta(0)) -> datetime:
    """An office-hours moment at or before ``now - back`` (about the middle of that window)."""
    local = to_manila(now) - back
    for _ in range(14):
        opens = datetime.combine(local.date(), OFFICE_OPENS, MANILA)
        closes = datetime.combine(local.date(), OFFICE_CLOSES, MANILA)
        if local >= opens:
            return min(local, closes).replace(second=0, microsecond=0)
        local = datetime.combine(local.date() - timedelta(days=1), time(23, 59), MANILA)
    raise RuntimeError("No office hours in the last two weeks.")


# Enterprise users write from the desktop app while the place is open; anyone else (the sign-in
# page, an email link) writes in waking hours.
DESK_ACTIONS = frozenset({"send", "reply", "reopen", "ask_change"})
WAKING_FROM = time(6, 0)


def sender_windows(scenario: Scenario, step: Step, day: date) -> list[tuple[datetime, datetime]]:
    spec = ENTERPRISES_BY_KEY.get(scenario.enterprise or "")
    if spec is not None and step.action in DESK_ACTIONS:
        return open_intervals(spec, day)
    return [
        (
            datetime.combine(day, WAKING_FROM, MANILA),
            datetime.combine(day + timedelta(days=1), time.min, MANILA),
        )
    ]


def snap_back(
    target: datetime, windows: Callable[[date], list[tuple[datetime, datetime]]], jitter: int
) -> datetime:
    """``target`` when it falls in a window, else a little before the end of the last one."""
    local = to_manila(target)
    for offset in range(0, 15):
        day = local.date() - timedelta(days=offset)
        for begin, end in sorted(windows(day), reverse=True):
            if begin <= local < end:
                return local
            if end <= local:
                return max(begin, end - timedelta(minutes=10 + jitter))
    return local


def snap_forward(
    target: datetime,
    now: datetime,
    windows: Callable[[date], list[tuple[datetime, datetime]]],
    jitter: int,
) -> datetime | None:
    """``target`` when it falls in a window, else a little after the next one opens; None when
    that is after ``now``."""
    local = to_manila(target)
    for offset in range(0, 15):
        day = local.date() + timedelta(days=offset)
        for begin, end in sorted(windows(day)):
            if begin <= local < end:
                return local if local <= now else None
            if local < begin:
                moment = min(begin + timedelta(minutes=jitter), end)
                return moment if moment <= now else None
    return None


def plan_times(scenario: Scenario, now: datetime) -> list[tuple[datetime, Step]]:
    """The moment of every step that has happened by ``now``."""
    local = to_manila(now)
    start = scenario.starts_at or (local - scenario.ago)
    rng = seeded_random(scenario.key, "timing")
    planned: list[tuple[datetime, Step]] = []
    previous: datetime | None = None
    if scenario.starts_at is None:
        # People do not write on the hour: shift the first step by up to 40 minutes.
        start = start - timedelta(minutes=rng.randint(0, 40), seconds=rng.randint(0, 59))
    for index, step in enumerate(scenario.steps):
        target = (
            start
            if index == 0
            else (previous or start)
            + step.after
            + timedelta(minutes=rng.randint(0, 18), seconds=rng.randint(0, 59))
        )
        if previous is not None:
            target = max(target, previous + timedelta(minutes=1))
        if step.who in LGU_ACTORS:
            moment = office_moment(target, local, jitter=rng.randint(5, 45))
            if moment is None:
                break
        else:

            def windows(day: date, step: Step = step) -> list[tuple[datetime, datetime]]:
                return sender_windows(scenario, step, day)

            if index == 0:
                moment = snap_back(min(target, local), windows, rng.randint(0, 50))
            else:
                found = snap_forward(target, local, windows, rng.randint(3, 40))
                if found is None:
                    break
                moment = found
            moment = moment.replace(microsecond=0)
            if moment > local:
                break
        planned.append((moment, step))
        previous = moment
    return planned


def background_scenarios(now: datetime) -> list[Scenario]:
    """Two to four short, resolved requests a month from January 2024, ending well before now."""
    local = to_manila(now)
    last = local - BACKGROUND_QUIET
    scenarios: list[Scenario] = []
    for month in months_until(local):
        if month.first_day > last.date():
            break
        rng = seeded_random("it-background", month.key)
        for index in range(rng.randint(*BACKGROUND_PER_MONTH)):
            spec = ENTERPRISES[rng.randrange(len(ENTERPRISES))]
            group, title, description, camera, it_reply, sender_reply = BACKGROUND_POOL[
                rng.randrange(len(BACKGROUND_POOL))
            ]
            camera_name = None
            if camera == "*":
                choices = spec.doorway_cameras if "reversed" in title else spec.cameras
                camera_name = choices[rng.randrange(len(choices))].name
            day = min(month.first_day + timedelta(days=rng.randrange(month.day_count)), last.date())
            intervals = open_intervals(spec, day) or [
                (datetime.combine(day, time(9), MANILA), datetime.combine(day, time(17), MANILA))
            ]
            begin, end = intervals[0]
            sent = begin + (end - begin) * rng.uniform(0.15, 0.6)
            handler = ("it", "mark", "joanna")[rng.randrange(3)]
            if handler == "joanna" and sent.date() < date(2025, 3, 11):
                handler = "mark"
            scenarios.append(
                Scenario(
                    key=f"B-{month.key}-{index}",
                    enterprise=spec.key,
                    ago=timedelta(0),
                    starts_at=sent.replace(microsecond=0),
                    group=group,
                    title=title.format(camera=camera_name or ""),
                    description=description.format(camera=camera_name or "The camera"),
                    camera=camera_name if group == "Desktop app or camera problem" else None,
                    steps=(
                        Step("sender", "send"),
                        Step(handler, "reply", timedelta(hours=rng.uniform(1, 20)), it_reply),  # type: ignore[arg-type]
                        Step("sender", "reply", timedelta(hours=rng.uniform(1, 30)), sender_reply),
                        Step(handler, "resolve", timedelta(minutes=rng.uniform(10, 60))),  # type: ignore[arg-type]
                    ),
                )
            )
    return scenarios
