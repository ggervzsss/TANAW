"""Answers about visitor activity: live occupancy, visitors, rankings, comparisons and peaks."""

from __future__ import annotations

from collections import defaultdict
from collections.abc import Sequence
from dataclasses import dataclass
from datetime import date, datetime

from app.features.assistant.periods import Period, month_label
from app.features.assistant.phrases import (
    CITY,
    Scope,
    as_of,
    basis,
    count,
    in_period,
    joined,
    people,
    say,
    visitors,
)
from app.features.assistant.schemas import (
    AssistantAction,
    AssistantLanguage,
    AssistantReply,
    AssistantTable,
)
from app.features.assistant.understand import Directory, Plan
from app.features.monitoring.schemas import (
    MapEnterpriseSummary,
    VisitorInsightsSummary,
    VisitorRankingSummary,
)
from app.features.monitoring.visitor_insights import CAMERA_HISTORY_DAYS


def _dashboard_action(language: AssistantLanguage) -> AssistantAction:
    return AssistantAction(
        label=say(language, "Open the Dashboard", "Buksan ang Dashboard"), target="dashboard"
    )


def _enterprise_action(enterprise_id: str, language: AssistantLanguage) -> AssistantAction:
    return AssistantAction(
        label=say(language, "Open the establishment", "Buksan ang establisimyento"),
        target="enterprise",
        enterpriseId=enterprise_id,
    )


def _actions(scope: Scope, language: AssistantLanguage) -> list[AssistantAction]:
    if scope.kind == "enterprise" and scope.enterprise_ids:
        return [_enterprise_action(next(iter(scope.enterprise_ids)), language)]
    return [_dashboard_action(language)]


# ---------- Live ----------


def _no_live_reason(place: MapEnterpriseSummary, language: AssistantLanguage) -> str:
    if not place.openNow:
        reason = place.closedReason or say(
            language, "outside its opening hours", "sarado sa oras na ito"
        )
        return say(language, f"it is closed ({reason})", f"sarado ito ({reason})")
    return say(
        language,
        "its desktop app is not sending counts",
        "hindi nagpapadala ng bilang ang desktop app nito",
    )


def answer_live(
    plan: Plan, scope: Scope, places: Sequence[MapEnterpriseSummary], now: datetime
) -> AssistantReply:
    lang = plan.language
    in_scope = [place for place in places if scope.includes(place.id)]
    counted = [place for place in in_scope if place.totalLiveOccupancy is not None]
    details: list[str] = []
    notes: list[str] = []
    table: AssistantTable | None = None
    if scope.kind == "enterprise":
        place = in_scope[0] if in_scope else None
        if place is None:
            text = say(
                lang,
                f"There is no live data for {scope.name(lang)}.",
                f"Walang live na datos para sa {scope.name(lang)}.",
            )
        elif place.totalLiveOccupancy is None:
            text = say(
                lang,
                f"{place.name} has no live count right now: {_no_live_reason(place, lang)}.",
                f"Walang live na bilang ang {place.name} ngayon: {_no_live_reason(place, lang)}.",
            )
        else:
            inside = people(place.totalLiveOccupancy, lang)
            text = say(
                lang,
                f"{place.name} has {inside} inside right now.",
                f"May {inside} sa loob ng {place.name} ngayon.",
            )
            if place.occupancyStatus == "High Occupancy":
                details.append(
                    say(
                        lang,
                        "It is at or above its building capacity.",
                        "Abot o lampas na ito sa kapasidad ng gusali.",
                    )
                )
            elif place.occupancyStatus == "Warning":
                details.append(
                    say(
                        lang,
                        "It is near its building capacity.",
                        "Malapit na ito sa kapasidad ng gusali.",
                    )
                )
        if place is not None:
            details.extend(alert.summary for alert in place.alerts)
    elif not in_scope:
        text = say(
            lang,
            f"No active establishments are registered in {scope.name(lang)} yet.",
            f"Wala pang aktibong establisimyentong nakarehistro sa {scope.name(lang)}.",
        )
    elif not counted:
        text = say(
            lang,
            f"No establishment in {scope.name(lang)} is sending a live count right now.",
            f"Walang establisimyento sa {scope.name(lang)} na nagpapadala ng live na bilang ngayon.",
        )
    else:
        total = sum(place.totalLiveOccupancy or 0 for place in counted)
        text = say(
            lang,
            f"About {people(total, lang)} are inside {count(len(counted))} of {count(len(in_scope))} establishments in {scope.name(lang)} right now.",
            f"Mga {people(total, lang)} ang nasa loob ng {count(len(counted))} sa {count(len(in_scope))} na establisimyento sa {scope.name(lang)} ngayon.",
        )
        ordered = sorted(
            counted,
            key=lambda place: (place.totalLiveOccupancy or 0, place.name),
            reverse=not plan.least,
        )
        table = AssistantTable(
            columns=[
                say(lang, "Establishment", "Establisimyento"),
                "Barangay",
                say(lang, "Inside now", "Nasa loob ngayon"),
            ],
            rows=[
                [place.name, place.barangay, count(place.totalLiveOccupancy or 0)]
                for place in ordered[: plan.limit]
            ],
        )
        busy = [place.name for place in in_scope if place.pinState == "busy"]
        if busy:
            details.append(
                say(
                    lang,
                    f"Busier than usual: {joined(busy, lang)}.",
                    f"Mas matao kaysa karaniwan: {joined(busy, lang)}.",
                )
            )
        closed = sum(1 for place in in_scope if place.pinState == "closed")
        offline = sum(
            1
            for place in in_scope
            if place.totalLiveOccupancy is None and place.pinState != "closed"
        )
        if closed:
            notes.append(
                say(
                    lang,
                    f"{count(closed)} closed right now.",
                    f"{count(closed)} ang sarado ngayon.",
                )
            )
        if offline:
            notes.append(
                say(
                    lang,
                    f"{count(offline)} not sending live counts, so they are left out.",
                    f"{count(offline)} ang hindi nagpapadala ng live na bilang, kaya hindi kasama.",
                )
            )
    return AssistantReply(
        intent="live",
        language=lang,
        text=text,
        details=details,
        table=table,
        notes=notes,
        basis=say(lang, f"Live · {as_of(now, lang)}", f"Live · {as_of(now, lang)}"),
        actions=_actions(scope, lang),
    )


# ---------- Visitors over a period ----------


def source_notes(ranking: VisitorRankingSummary, language: AssistantLanguage) -> list[str]:
    notes: list[str] = []
    if ranking.reportMonths:
        months = joined([_month_name(key, language) for key in ranking.reportMonths], language)
        notes.append(
            say(
                language,
                f"{months} counted from the monthly reports establishments submitted.",
                f"Ang {months} ay mula sa buwanang ulat na ipinasa ng mga establisimyento.",
            )
        )
    if ranking.uncoveredDays:
        notes.append(
            say(
                language,
                f"{count(ranking.uncoveredDays)} days are left out: they are older than the {CAMERA_HISTORY_DAYS}-day camera history and their month has no report.",
                f"{count(ranking.uncoveredDays)} araw ang hindi kasama: lampas na sila sa {CAMERA_HISTORY_DAYS} araw ng camera history at wala pang ulat ang buwan nila.",
            )
        )
    if ranking.includesToday:
        notes.append(
            say(language, "Today's count is still growing.", "Lumalaki pa ang bilang ngayong araw.")
        )
    return notes


def _month_name(key: str, language: AssistantLanguage) -> str:
    year, month = key.split("-")
    return month_label(int(year), int(month), language)


def _in_scope(ranking: VisitorRankingSummary, scope: Scope) -> list[tuple[str, str, str, str, int]]:
    return [
        (item.enterpriseId, item.enterpriseName, item.barangay, item.category, item.visitors)
        for item in ranking.enterprises
        if scope.includes(item.enterpriseId)
    ]


def answer_visitors(
    plan: Plan,
    scope: Scope,
    period: Period,
    ranking: VisitorRankingSummary,
    now: datetime,
    today: date,
) -> AssistantReply:
    lang = plan.language
    rows = _in_scope(ranking, scope)
    total = sum(row[4] for row in rows)
    when = in_period(period, lang)
    details: list[str] = []
    if total == 0:
        text = say(
            lang,
            f"No visitors were counted for {scope.name(lang)} {when}.",
            f"Walang naitalang bisita ang {scope.name(lang)} {when}.",
        )
    elif scope.kind == "enterprise":
        text = say(
            lang,
            f"{scope.name(lang)} had about {visitors(total, lang)} {when}.",
            f"Mga {visitors(total, lang)} ang {scope.name(lang)} {when}.",
        )
    else:
        counted = sum(1 for row in rows if row[4] > 0)
        text = say(
            lang,
            f"{scope.name(lang)} had about {visitors(total, lang)} {when}, across {count(counted)} establishments.",
            f"Mga {visitors(total, lang)} ang {scope.name(lang)} {when}, mula sa {count(counted)} na establisimyento.",
        )
        top = sorted(rows, key=lambda row: row[4], reverse=True)[:3]
        listed = [f"{row[1]} ({count(row[4])})" for row in top if row[4] > 0]
        if listed:
            details.append(
                say(
                    lang,
                    f"Most visited: {joined(listed, lang)}.",
                    f"Pinakamaraming bisita: {joined(listed, lang)}.",
                )
            )
    actions = _actions(scope, lang)
    if period.month_key and period.kind == "month":
        actions.append(_reports_action(period.month_key, lang))
    return AssistantReply(
        intent="visitors",
        language=lang,
        text=text,
        details=details,
        notes=source_notes(ranking, lang),
        basis=basis(period, now, today, lang),
        actions=actions,
    )


def _reports_action(month_key: str, language: AssistantLanguage) -> AssistantAction:
    return AssistantAction(
        label=say(language, "Open Enterprise Reports", "Buksan ang Enterprise Reports"),
        target="reports",
        month=month_key,
    )


# ---------- Rankings ----------


@dataclass(frozen=True)
class _Ranked:
    name: str
    barangay: str
    visitors: int


def _ranked(
    plan: Plan, scope: Scope, ranking: VisitorRankingSummary, directory: Directory
) -> list[_Ranked]:
    rows = _in_scope(ranking, scope)
    if plan.group == "enterprise":
        seen = {row[0] for row in rows}
        # Establishments with no count still rank, last, when asked for the fewest visitors.
        missing = [
            (place.enterprise_id, place.name, place.barangay, place.category, 0)
            for place in directory.places
            if place.enterprise_id not in seen and scope.includes(place.enterprise_id)
        ]
        return [_Ranked(row[1], row[2], row[4]) for row in [*rows, *missing]]
    totals: dict[str, int] = defaultdict(int)
    for row in rows:
        totals[row[2] if plan.group == "barangay" else row[3]] += row[4]
    return [_Ranked(name, "", value) for name, value in totals.items()]


def answer_ranking(
    plan: Plan,
    scope: Scope,
    period: Period,
    ranking: VisitorRankingSummary,
    directory: Directory,
    now: datetime,
    today: date,
) -> AssistantReply:
    lang = plan.language
    entries = sorted(
        _ranked(plan, scope, ranking, directory), key=lambda item: (item.visitors, item.name)
    )
    if not plan.least:
        entries.sort(key=lambda item: item.visitors, reverse=True)
    when = in_period(period, lang)
    kind = {
        "enterprise": say(lang, "Establishment", "Establisimyento"),
        "barangay": "Barangay",
        "category": say(lang, "Category", "Kategorya"),
    }[plan.group]
    if not entries or (not plan.least and entries[0].visitors == 0):
        text = say(
            lang,
            f"No visitors were counted {when}, so there is nothing to rank.",
            f"Walang naitalang bisita {when}, kaya walang maihahanay.",
        )
        table = None
    else:
        first = entries[0]
        name = f"Barangay {first.name}" if plan.group == "barangay" else first.name
        most = say(
            lang,
            "the fewest" if plan.least else "the most",
            "pinakakaunti" if plan.least else "pinakamaraming",
        )
        text = say(
            lang,
            f"{name} had {most} visitors {when}, with about {visitors(first.visitors, lang)}.",
            f"Ang {name} ang may {most} bisita {when}, mga {visitors(first.visitors, lang)}.",
        )
        columns = (
            ["#", kind]
            + (["Barangay"] if plan.group == "enterprise" else [])
            + [say(lang, "Visitors", "Bisita")]
        )
        rows = [
            [str(rank), item.name]
            + ([item.barangay] if plan.group == "enterprise" else [])
            + [count(item.visitors)]
            for rank, item in enumerate(entries[: plan.limit], start=1)
        ]
        table = AssistantTable(columns=columns, rows=rows)
    return AssistantReply(
        intent="ranking",
        language=lang,
        text=text,
        table=table,
        notes=source_notes(ranking, lang),
        basis=basis(period, now, today, lang),
        actions=[_dashboard_action(lang)],
    )


# ---------- Comparisons ----------


def _change(current: int, previous: int, language: AssistantLanguage) -> str:
    if previous == 0:
        return say(language, "with none counted before", "kumpara sa wala noon")
    percent = round((current - previous) * 100 / previous)
    if percent == 0:
        return say(language, "about the same as", "halos kapareho ng")
    if percent > 0:
        return say(language, f"{percent}% more than", f"{percent}% mas marami kaysa")
    return say(language, f"{-percent}% fewer than", f"{-percent}% mas kaunti kaysa")


def answer_compare_periods(
    plan: Plan,
    scope: Scope,
    periods: tuple[Period, Period],
    rankings: tuple[VisitorRankingSummary, VisitorRankingSummary],
    now: datetime,
    today: date,
) -> AssistantReply:
    lang = plan.language
    current = sum(row[4] for row in _in_scope(rankings[0], scope))
    previous = sum(row[4] for row in _in_scope(rankings[1], scope))
    first, second = periods
    change = _change(current, previous, lang)
    if previous == 0:
        tail = say(
            lang,
            f"and none counted {in_period(second, lang)}",
            f"at walang naitala {in_period(second, lang)}",
        )
    else:
        tail = f"{change} {second.label(lang)} ({count(previous)})"
    text = say(
        lang,
        f"{scope.name(lang)} had about {visitors(current, lang)} {in_period(first, lang)}, {tail}.",
        f"Mga {visitors(current, lang)} ang {scope.name(lang)} {in_period(first, lang)}, {tail}.",
    )
    details: list[str] = []
    if scope.kind != "enterprise":
        before = {row[0]: row[4] for row in _in_scope(rankings[1], scope)}
        names = {
            row[0]: row[1]
            for row in [*_in_scope(rankings[0], scope), *_in_scope(rankings[1], scope)]
        }
        after = {row[0]: row[4] for row in _in_scope(rankings[0], scope)}
        moves = sorted(
            ((after.get(key, 0) - before.get(key, 0), names[key]) for key in names), reverse=True
        )
        if moves and moves[0][0] > 0:
            details.append(
                say(
                    lang,
                    f"Biggest rise: {moves[0][1]} (+{count(moves[0][0])}).",
                    f"Pinakamalaking pagtaas: {moves[0][1]} (+{count(moves[0][0])}).",
                )
            )
        if moves and moves[-1][0] < 0:
            details.append(
                say(
                    lang,
                    f"Biggest drop: {moves[-1][1]} (−{count(-moves[-1][0])}).",
                    f"Pinakamalaking pagbaba: {moves[-1][1]} (−{count(-moves[-1][0])}).",
                )
            )
    notes = list(
        dict.fromkeys([*source_notes(rankings[0], lang), *source_notes(rankings[1], lang)])
    )
    return AssistantReply(
        intent="compare",
        language=lang,
        text=text,
        details=details,
        notes=notes,
        basis=f"{basis(first, now, today, lang)} vs {second.label(lang)}",
        actions=_actions(scope, lang),
    )


def answer_compare_places(
    plan: Plan, period: Period, ranking: VisitorRankingSummary, now: datetime, today: date
) -> AssistantReply:
    lang = plan.language
    totals = {item.enterpriseId: item.visitors for item in ranking.enterprises}
    first, second = plan.places[0], plan.places[1]
    a, b = totals.get(first.enterprise_id, 0), totals.get(second.enterprise_id, 0)
    when = in_period(period, lang)
    if b == 0:
        tail = say(
            lang,
            f"while {second.name} had none counted",
            f"habang walang naitala ang {second.name}",
        )
    else:
        tail = f"{_change(a, b, lang)} {second.name} ({count(b)})"
    text = say(
        lang,
        f"{first.name} had about {visitors(a, lang)} {when}, {tail}.",
        f"Mga {visitors(a, lang)} ang {first.name} {when}, {tail}.",
    )
    return AssistantReply(
        intent="compare",
        language=lang,
        text=text,
        table=AssistantTable(
            columns=[
                say(lang, "Establishment", "Establisimyento"),
                "Barangay",
                say(lang, "Visitors", "Bisita"),
            ],
            rows=[
                [place.name, place.barangay, count(totals.get(place.enterprise_id, 0))]
                for place in plan.places
            ],
        ),
        notes=source_notes(ranking, lang),
        basis=basis(period, now, today, lang),
        actions=[_enterprise_action(place.enterprise_id, lang) for place in plan.places],
    )


# ---------- Peak times ----------


def answer_peak(
    plan: Plan,
    scope: Scope,
    period: Period,
    insights: VisitorInsightsSummary,
    now: datetime,
    today: date,
) -> AssistantReply:
    lang = plan.language
    # Busy times can follow one establishment or barangay, not a category.
    shown = CITY if scope.kind == "category" else scope
    when = in_period(period, lang)
    counted = [point for point in insights.series if point.averageVisitors is not None]
    notes: list[str] = []
    single_day = period.start == period.last_counted_day(today)
    if not counted:
        text = say(
            lang,
            f"There are no camera counts for {shown.name(lang)} {when}.",
            f"Walang bilang mula sa camera para sa {shown.name(lang)} {when}.",
        )
    else:
        best = max(counted, key=lambda point: point.averageVisitors or 0)
        average = people(best.averageVisitors or 0, lang)
        if single_day:
            text = say(
                lang,
                f"{shown.name(lang)} was busiest around {best.label} {when}, with about {average} inside on average.",
                f"Pinaka-busy ang {shown.name(lang)} bandang {best.label} {when}, na may mga {average} sa loob sa karaniwan.",
            )
        else:
            text = say(
                lang,
                f"{best.label} was the busiest day for {shown.name(lang)} {when}, with about {average} inside on average.",
                f"Ang {best.label} ang pinaka-busy na araw ng {shown.name(lang)} {when}, na may mga {average} sa loob sa karaniwan.",
            )
        if best.peakVisitors:
            notes.append(
                say(
                    lang,
                    f"At its fullest, {people(best.peakVisitors, lang)} were inside at once.",
                    f"Sa pinakamarami, {people(best.peakVisitors, lang)} ang sabay-sabay na nasa loob.",
                )
            )
    if (today - period.start).days >= CAMERA_HISTORY_DAYS:
        notes.append(
            say(
                lang,
                f"Busy times come from camera counts, which go back {CAMERA_HISTORY_DAYS} days.",
                f"Galing sa bilang ng camera ang oras ng dagsa, na umaabot lang ng {CAMERA_HISTORY_DAYS} araw pabalik.",
            )
        )
    if scope.kind == "category":
        notes.append(
            say(
                lang,
                "Busy times cover every establishment, not one category.",
                "Sakop ng oras ng dagsa ang lahat ng establisimyento, hindi isang kategorya.",
            )
        )
    return AssistantReply(
        intent="peak",
        language=lang,
        text=text,
        notes=notes,
        basis=basis(period, now, today, lang),
        actions=_actions(scope, lang),
    )
