"""Answers about operations: alerts, cameras, monthly reports, requests and one establishment."""

from __future__ import annotations

from collections import Counter
from collections.abc import Sequence
from datetime import date, datetime, timedelta

from app.features.assistant.periods import month_label, short_day
from app.features.assistant.phrases import (
    Scope,
    as_of,
    count,
    joined,
    moment_label,
    people,
    plural,
    say,
    visitors,
)
from app.features.assistant.schemas import (
    AssistantAction,
    AssistantLanguage,
    AssistantReply,
    AssistantTable,
)
from app.features.assistant.suggestions import SUGGESTIONS
from app.features.assistant.understand import Directory, Place, Plan
from app.features.monitoring.schemas import (
    EnterpriseHealthSummary,
    MapEnterpriseSummary,
    OperationalAlertSummary,
)
from app.features.reporting.schemas import FinalReportSummary, IntakeReportSummary
from app.features.requests.schemas import RequestSummary

ESTABLISHMENT = ("Establishment", "Establisimyento")


def _column(language: AssistantLanguage, pair: tuple[str, str]) -> str:
    return say(language, *pair)


def none_registered(scope: Scope, language: AssistantLanguage) -> str:
    return say(
        language,
        f"No active establishments are registered in {scope.name(language)} yet.",
        f"Wala pang aktibong establisimyentong nakarehistro sa {scope.name(language)}.",
    )


def _live_basis(now: datetime, language: AssistantLanguage) -> str:
    return say(language, f"Now · {as_of(now, language)}", f"Ngayon · {as_of(now, language)}")


def _enterprise_action(enterprise_id: str, language: AssistantLanguage) -> AssistantAction:
    return AssistantAction(
        label=say(language, "Open the establishment", "Buksan ang establisimyento"),
        target="enterprise",
        enterpriseId=enterprise_id,
    )


def reports_action(month_key: str, language: AssistantLanguage) -> AssistantAction:
    return AssistantAction(
        label=say(language, "Open Enterprise Reports", "Buksan ang Enterprise Reports"),
        target="reports",
        month=month_key,
    )


# ---------- Alerts ----------


def answer_alerts(
    plan: Plan,
    scope: Scope,
    alerts: Sequence[OperationalAlertSummary],
    now: datetime,
    today: date,
) -> AssistantReply:
    lang = plan.language
    active = [
        alert for alert in alerts if alert.status == "Active" and scope.includes(alert.enterpriseId)
    ]
    where = (
        ""
        if scope.kind == "city"
        else say(lang, f" for {scope.name(lang)}", f" para sa {scope.name(lang)}")
    )
    if not active:
        return AssistantReply(
            intent="alerts",
            language=lang,
            text=say(
                lang,
                f"There are no active alerts{where} right now.",
                f"Walang aktibong babala{where} ngayon.",
            ),
            basis=_live_basis(now, lang),
        )
    kinds = Counter(alert.type for alert in active)
    parts = [f"{count(number)} {kind}" for kind, number in kinds.most_common()]
    text = say(
        lang,
        f"There {'is' if len(active) == 1 else 'are'} {plural(len(active), 'active alert', 'active alerts')}{where}: {joined(parts, lang)}.",
        f"May {count(len(active))} aktibong babala{where}: {joined(parts, lang)}.",
    )
    table = AssistantTable(
        columns=[
            _column(lang, ESTABLISHMENT),
            say(lang, "Alert", "Babala"),
            say(lang, "Since", "Mula"),
        ],
        rows=[
            [alert.enterpriseName or "—", alert.summary, moment_label(alert.startedAt, today, lang)]
            for alert in active[: max(plan.limit, 10)]
        ],
    )
    return AssistantReply(
        intent="alerts",
        language=lang,
        text=text,
        table=table,
        basis=_live_basis(now, lang),
        actions=[
            AssistantAction(
                label=say(lang, "Open the Dashboard", "Buksan ang Dashboard"), target="dashboard"
            )
        ],
    )


# ---------- Cameras and desktop apps ----------


def _camera_problem(camera_status: str, open_now: bool | None) -> bool:
    return camera_status == "not_counting" or (camera_status == "stopped" and open_now is not False)


_CAMERA_STATUS = {
    "counting": ("Counting", "Nagbibilang"),
    "not_counting": ("Not counting", "Hindi nagbibilang"),
    "starting": ("Starting", "Nagsisimula"),
    "stopped": ("Stopped", "Nakahinto"),
}
_APP_STATUS = {
    "online": ("Online", "Online"),
    "delayed": ("Updates delayed", "Naantala ang update"),
    "offline": ("Offline", "Offline"),
    "not_set_up": ("Not set up", "Hindi pa naka-set up"),
}


def answer_cameras(
    plan: Plan,
    scope: Scope,
    health: Sequence[EnterpriseHealthSummary],
    now: datetime,
) -> AssistantReply:
    lang = plan.language
    places = [
        item
        for item in health
        if item.accountState == "active" and scope.includes(item.enterpriseId)
    ]
    if scope.kind == "enterprise":
        place = places[0] if places else None
        if place is None:
            text = say(
                lang,
                f"There is no camera information for {scope.name(lang)}.",
                f"Walang impormasyon ng camera para sa {scope.name(lang)}.",
            )
            return AssistantReply(
                intent="cameras", language=lang, text=text, basis=_live_basis(now, lang)
            )
        app = say(lang, *_APP_STATUS[place.app.status])
        text = say(
            lang,
            f"{place.name}: {count(place.cameras.counting)} of {plural(place.cameras.total, 'camera', 'cameras')} counting. Desktop app: {app}.",
            f"{place.name}: {count(place.cameras.counting)} sa {count(place.cameras.total)} na camera ang nagbibilang. Desktop app: {app}.",
        )
        table = (
            AssistantTable(
                columns=[say(lang, "Camera", "Camera"), say(lang, "Status", "Kalagayan")],
                rows=[
                    [camera.name, say(lang, *_CAMERA_STATUS[camera.status])]
                    for camera in place.cameras.list
                ],
            )
            if place.cameras.list
            else None
        )
        notes = (
            []
            if place.openNow is not False
            else [
                say(
                    lang,
                    "It is closed right now, so stopped cameras are expected.",
                    "Sarado ito ngayon, kaya inaasahang nakahinto ang mga camera.",
                )
            ]
        )
        return AssistantReply(
            intent="cameras",
            language=lang,
            text=text,
            table=table,
            notes=notes,
            basis=_live_basis(now, lang),
            actions=[_enterprise_action(place.enterpriseId, lang)],
        )
    rows: list[list[str]] = []
    cameras_total = sum(item.cameras.total for item in places)
    cameras_down = 0
    apps_down = 0
    for item in places:
        down = [
            camera.name
            for camera in item.cameras.list
            if _camera_problem(camera.status, item.openNow)
        ]
        cameras_down += len(down)
        if down:
            rows.append(
                [
                    item.name,
                    say(
                        lang,
                        f"Not counting: {', '.join(down)}",
                        f"Hindi nagbibilang: {', '.join(down)}",
                    ),
                ]
            )
        if item.app.status in {"offline", "delayed"}:
            apps_down += 1
            rows.append(
                [
                    item.name,
                    say(
                        lang,
                        f"Desktop app {_APP_STATUS[item.app.status][0].lower()}",
                        f"Desktop app: {_APP_STATUS[item.app.status][1]}",
                    ),
                ]
            )
    where = scope.name(lang)
    if not places:
        text = none_registered(scope, lang)
    elif not rows:
        text = say(
            lang,
            f"All {plural(cameras_total, 'camera', 'cameras')} in {where} are counting, and every desktop app is online.",
            f"Nagbibilang ang lahat ng {count(cameras_total)} na camera sa {where}, at online ang bawat desktop app.",
        )
    else:
        text = say(
            lang,
            f"{count(cameras_down)} of {plural(cameras_total, 'camera', 'cameras')} in {where} are not counting, and {plural(apps_down, 'desktop app is', 'desktop apps are')} offline or delayed.",
            f"{count(cameras_down)} sa {count(cameras_total)} na camera sa {where} ang hindi nagbibilang, at {count(apps_down)} na desktop app ang offline o naantala.",
        )
    not_set_up = sum(1 for item in places if item.app.status == "not_set_up")
    notes = (
        [
            say(
                lang,
                f"{plural(not_set_up, 'establishment has', 'establishments have')} not set up the desktop app yet.",
                f"{count(not_set_up)} na establisimyento ang hindi pa naka-set up ang desktop app.",
            )
        ]
        if not_set_up
        else []
    )
    return AssistantReply(
        intent="cameras",
        language=lang,
        text=text,
        table=AssistantTable(
            columns=[_column(lang, ESTABLISHMENT), say(lang, "Problem", "Problema")], rows=rows
        )
        if rows
        else None,
        notes=notes,
        basis=_live_basis(now, lang),
    )


# ---------- Monthly reports ----------


def _latest_by_enterprise(reports: Sequence[IntakeReportSummary]) -> dict[str, IntakeReportSummary]:
    latest: dict[str, IntakeReportSummary] = {}
    for report in reports:
        current = latest.get(report.enterpriseId)
        if current is None or report.submittedAt > current.submittedAt:
            latest[report.enterpriseId] = report
    return latest


_REVIEW_STATUS = {
    "Pending Review": ("Pending Review", "Naghihintay ng review"),
    "Ready to Consolidate": ("Ready to Consolidate", "Handa nang pagsamahin"),
    "Consolidated": ("Consolidated", "Napagsama na"),
}


def answer_reports(
    plan: Plan,
    scope: Scope,
    month: date,
    directory: Directory,
    reports: Sequence[IntakeReportSummary],
    finals: Sequence[FinalReportSummary],
    today: date,
) -> AssistantReply:
    lang = plan.language
    month_key = f"{month.year:04d}-{month.month:02d}"
    name = month_label(month.year, month.month, lang)
    expected = [place for place in directory.places if scope.includes(place.enterprise_id)]
    latest = _latest_by_enterprise(
        [report for report in reports if scope.includes(report.enterpriseId)]
    )
    missing = [place for place in expected if place.enterprise_id not in latest]
    opens = (month.replace(day=28) + timedelta(days=4)).replace(day=1)
    notes: list[str] = []
    if opens > today:
        notes.append(
            say(
                lang,
                f"Reports for {name} open on {short_day(opens, lang)}, {opens.year}.",
                f"Bubukas ang pagpasa ng ulat para sa {name} sa {short_day(opens, lang)}, {opens.year}.",
            )
        )
    details: list[str] = []
    table: AssistantTable | None = None
    if scope.kind == "enterprise" and plan.place is not None:
        text = _one_report(plan.place, latest.get(plan.place.enterprise_id), name, today, lang)
    elif not expected and not latest:
        text = none_registered(scope, lang)
    else:
        text = say(
            lang,
            f"{count(len(latest))} of {plural(len(expected), 'establishment', 'establishments')} sent their {name} report.",
            f"{count(len(latest))} sa {count(len(expected))} na establisimyento ang nagpasa ng ulat para sa {name}.",
        )
        statuses = Counter(report.status for report in latest.values())
        if statuses:
            parts = [
                f"{say(lang, *_REVIEW_STATUS[status])}: {count(number)}"
                for status, number in statuses.items()
            ]
            details.append("; ".join(parts) + ".")
        if missing:
            table = AssistantTable(
                columns=[say(lang, "Not sent yet", "Hindi pa nagpapasa"), "Barangay"],
                rows=[[place.name, place.barangay] for place in missing],
            )
        elif expected:
            details.append(
                say(
                    lang,
                    "Every establishment has sent its report.",
                    "Nagpasa na ang lahat ng establisimyento.",
                )
            )
        final = next(
            (
                report
                for report in finals
                if report.period == month_label(month.year, month.month, "en")
                and report.status != "Archived"
            ),
            None,
        )
        if final is None:
            details.append(
                say(
                    lang,
                    f"No VAR2M has been generated for {name} yet.",
                    f"Wala pang VAR2M para sa {name}.",
                )
            )
        else:
            status = say(lang, final.status, "Draft" if final.status == "Draft" else "Finalized")
            details.append(
                say(
                    lang,
                    f"The {name} VAR2M is {status}, with {count(final.enterpriseCount)} of {count(final.enterpriseTotal)} establishments included.",
                    f"{status} ang VAR2M ng {name}, kasama ang {count(final.enterpriseCount)} sa {count(final.enterpriseTotal)} na establisimyento.",
                )
            )
    return AssistantReply(
        intent="reports",
        language=lang,
        text=text,
        details=details,
        table=table,
        notes=notes,
        basis=name,
        actions=[reports_action(month_key, lang)],
    )


def _one_report(
    place: Place,
    report: IntakeReportSummary | None,
    month: str,
    today: date,
    lang: AssistantLanguage,
) -> str:
    if report is None:
        return say(
            lang,
            f"{place.name} has not sent its {month} report yet.",
            f"Hindi pa nagpapasa ng ulat para sa {month} ang {place.name}.",
        )
    sent = moment_label(report.submittedAt, today, lang)
    status = say(lang, *_REVIEW_STATUS[report.status])
    return say(
        lang,
        f"{place.name} sent its {month} report ({report.code}) on {sent}. Status: {status}.",
        f"Nagpasa ang {place.name} ng ulat para sa {month} ({report.code}) noong {sent}. Kalagayan: {status}.",
    )


# ---------- Requests ----------


def answer_requests(
    plan: Plan, scope: Scope, requests: Sequence[RequestSummary], now: datetime, today: date
) -> AssistantReply:
    lang = plan.language
    open_requests = [
        item
        for item in requests
        if item.status == "In Progress" and scope.includes(item.enterpriseId)
    ]
    waiting = sum(1 for item in open_requests if item.handledBy is None)
    where = (
        ""
        if scope.kind == "city"
        else say(lang, f" from {scope.name(lang)}", f" mula sa {scope.name(lang)}")
    )
    if not open_requests:
        text = say(
            lang, f"There are no open requests{where}.", f"Walang bukas na kahilingan{where}."
        )
        table = None
    else:
        text = say(
            lang,
            f"There {'is' if len(open_requests) == 1 else 'are'} {plural(len(open_requests), 'open request', 'open requests')}{where}; {count(waiting)} not picked up by IT yet.",
            f"May {count(len(open_requests))} bukas na kahilingan{where}; {count(waiting)} ang hindi pa hawak ng IT.",
        )
        table = AssistantTable(
            columns=[
                say(lang, "Request", "Kahilingan"),
                _column(lang, ESTABLISHMENT),
                say(lang, "Topic", "Paksa"),
                say(lang, "Opened", "Binuksan"),
            ],
            rows=[
                [
                    item.code,
                    item.enterpriseName or item.requesterName,
                    item.group,
                    moment_label(item.createdAt, today, lang),
                ]
                for item in open_requests[: plan.limit]
            ],
        )
    return AssistantReply(
        intent="requests",
        language=lang,
        text=text,
        table=table,
        basis=_live_basis(now, lang),
        actions=[
            AssistantAction(
                label=say(lang, "Open Requests", "Buksan ang Requests"), target="requests"
            )
        ],
    )


# ---------- One establishment ----------


def answer_profile(
    plan: Plan,
    place: Place,
    live: MapEnterpriseSummary | None,
    month_visitors: int,
    month_name: str,
    report_month: date,
    report: IntakeReportSummary | None,
    now: datetime,
    today: date,
) -> AssistantReply:
    lang = plan.language
    if live is None:
        state = say(lang, "has no live data", "walang live na datos")
    elif live.totalLiveOccupancy is not None:
        state = say(
            lang,
            f"is open with {people(live.totalLiveOccupancy, lang)} inside now",
            f"bukas at may {people(live.totalLiveOccupancy, lang)} sa loob ngayon",
        )
    elif not live.openNow:
        state = say(lang, "is closed right now", "sarado ngayon")
    else:
        state = say(lang, "is not sending live counts", "hindi nagpapadala ng live na bilang")
    text = say(
        lang,
        f"{place.name} (Barangay {place.barangay}, {place.category}) {state}.",
        f"Ang {place.name} (Barangay {place.barangay}, {place.category}) ay {state}.",
    )
    details = [
        say(
            lang,
            f"{month_name}: about {visitors(month_visitors, lang)}.",
            f"{month_name}: mga {visitors(month_visitors, lang)}.",
        ),
        _one_report(
            place, report, month_label(report_month.year, report_month.month, lang), today, lang
        ),
    ]
    if live is not None:
        details.extend(alert.summary for alert in live.alerts)
    return AssistantReply(
        intent="enterprise",
        language=lang,
        text=text,
        details=details,
        basis=_live_basis(now, lang),
        actions=[
            _enterprise_action(place.enterprise_id, lang),
            reports_action(f"{report_month.year:04d}-{report_month.month:02d}", lang),
        ],
    )


# ---------- Conversation ----------


def answer_help(plan: Plan) -> AssistantReply:
    lang = plan.language
    return AssistantReply(
        intent="help",
        language=lang,
        text=say(
            lang,
            "I answer questions about the establishments TANAW monitors across San Pedro, using TANAW's own records.",
            "Sinasagot ko ang mga tanong tungkol sa mga establisimyentong binabantayan ng TANAW sa San Pedro, mula sa sariling datos ng TANAW.",
        ),
        details=[
            say(
                lang,
                "Live occupancy: who is busy, closed or offline right now.",
                "Live na bilang: sino ang matao, sarado o offline ngayon.",
            ),
            say(
                lang,
                "Visitors for a day, week, month or year, by establishment, barangay or category.",
                "Bisita sa isang araw, linggo, buwan o taon, ayon sa establisimyento, barangay o kategorya.",
            ),
            say(
                lang,
                "Rankings, comparisons and busiest times.",
                "Ranggo, paghahambing at oras ng dagsa.",
            ),
            say(lang, "Alerts, cameras and desktop apps.", "Mga babala, camera at desktop app."),
            say(
                lang,
                "Monthly reports, the VAR2M, and open requests.",
                "Buwanang ulat, ang VAR2M, at mga bukas na kahilingan.",
            ),
        ],
        notes=[
            say(
                lang,
                "I cannot change settings, review reports or send messages for you.",
                "Hindi ako makapagbabago ng settings, makapag-review ng ulat o makapagpapadala ng mensahe para sa iyo.",
            )
        ],
        suggestions=list(SUGGESTIONS[lang]),
    )


def answer_greeting(plan: Plan) -> AssistantReply:
    lang = plan.language
    thanks = any(word in plan.question.casefold() for word in ("thank", "salamat"))
    text = (
        say(
            lang,
            "You're welcome! Ask me anything else about San Pedro's establishments.",
            "Walang anuman! Magtanong ka pa tungkol sa mga establisimyento ng San Pedro.",
        )
        if thanks
        else say(
            lang,
            "Hello! Ask me about visitors, alerts, cameras or monthly reports.",
            "Kumusta! Magtanong tungkol sa bisita, babala, camera o buwanang ulat.",
        )
    )
    return AssistantReply(
        intent="greeting", language=lang, text=text, suggestions=list(SUGGESTIONS[lang])
    )


def answer_unknown(plan: Plan) -> AssistantReply:
    lang = plan.language
    return AssistantReply(
        intent="unknown",
        language=lang,
        text=say(
            lang,
            "I can't answer that yet. Try one of these questions.",
            "Hindi ko pa ito masasagot. Subukan ang isa sa mga tanong na ito.",
        ),
        suggestions=list(SUGGESTIONS[lang]),
    )


def answer_not_started(plan: Plan, label: str) -> AssistantReply:
    lang = plan.language
    return AssistantReply(
        intent=plan.intent,
        language=lang,
        text=say(
            lang,
            f"{label} has not started yet, so there is nothing to count.",
            f"Hindi pa nagsisimula ang {label}, kaya wala pang mabibilang.",
        ),
    )
