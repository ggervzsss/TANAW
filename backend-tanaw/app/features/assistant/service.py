"""TANAW Insights for the Admin: understand a question, load what it needs, and answer it.

Answers come only from TANAW's own records, through the same services the Admin pages use, so
the assistant shows nothing the Admin could not already see.
"""

from __future__ import annotations

from dataclasses import replace
from datetime import date, datetime, timedelta

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.date_time import PHILIPPINE_TIME_ZONE, ensure_aware
from app.features.accounts.attractions import attraction_category
from app.features.accounts.enterprise import require_enterprise_profile
from app.features.accounts.models import Account, AccountRole, AccountStatus, EnterpriseProfile
from app.features.accounts.options import SAN_PEDRO_BARANGAYS
from app.features.assistant import answers_activity as activity
from app.features.assistant import answers_operations as operations
from app.features.assistant.periods import (
    Period,
    days_period,
    month_label,
    month_period,
    previous_period,
    today_period,
)
from app.features.assistant.phrases import Scope, scope_of
from app.features.assistant.schemas import (
    AssistantContext,
    AssistantIntent,
    AssistantQuestion,
    AssistantReply,
)
from app.features.assistant.understand import Directory, Place, Plan, understand
from app.features.monitoring.alerts import list_live_alerts, utc_now
from app.features.monitoring.health import list_enterprise_health
from app.features.monitoring.router import list_map_enterprises
from app.features.monitoring.schemas import VisitorRankingSummary
from app.features.monitoring.visitor_insights import get_visitor_insights
from app.features.monitoring.visitor_ranking import get_visitor_ranking
from app.features.reporting.final_reports import list_final_reports
from app.features.reporting.intake import list_intake_reports
from app.features.requests.service import list_requests


async def load_directory(db: AsyncSession) -> Directory:
    """Active establishments, as the map and Enterprise Reports list them, and every barangay."""
    accounts = await db.scalars(
        select(Account)
        .join(Account.enterprise_profile)
        .where(
            Account.role == AccountRole.ENTERPRISE,
            Account.status == AccountStatus.ACTIVE,
            Account.activated_at.is_not(None),
        )
        .order_by(EnterpriseProfile.enterprise_name.asc())
    )
    places: list[Place] = []
    for account in accounts:
        profile = require_enterprise_profile(account)
        places.append(
            Place(
                enterprise_id=profile.enterprise_id,
                name=profile.enterprise_name,
                barangay=profile.barangay or "Unassigned",
                category=attraction_category(
                    profile.attraction_code, profile.attraction_description
                ),
            )
        )
    return Directory(places=tuple(places), barangays=SAN_PEDRO_BARANGAYS)


def with_context(plan: Plan, context: AssistantContext, directory: Directory) -> Plan:
    """A question about "it" on an establishment's page is about that establishment."""
    if plan.places or plan.barangay or plan.categories or context.page != "enterprise":
        return plan
    place = directory.place(context.enterpriseId)
    if place is None:
        return plan
    intent: AssistantIntent = "enterprise" if plan.intent in {"unknown", "help"} else plan.intent
    return replace(plan, places=(place,), intent=intent)


def context_period(context: AssistantContext, today: date) -> Period | None:
    if context.start is not None and context.end is not None:
        return days_period(context.start, context.end, today)
    if context.month is not None:
        year, month = (int(part) for part in context.month.split("-"))
        return month_period(year, month, today)
    return None


def reporting_month(plan: Plan, context: AssistantContext, today: date) -> date:
    """The month a report question is about: the one named, the one on screen, or the last one."""
    if plan.period is not None:
        return plan.period.last_counted_day(today).replace(day=1)
    if context.month is not None:
        year, month = (int(part) for part in context.month.split("-"))
        return date(year, month, 1)
    return (today.replace(day=1) - timedelta(days=1)).replace(day=1)


async def _ranking(
    db: AsyncSession, period: Period, today: date, now: datetime
) -> VisitorRankingSummary:
    return await get_visitor_ranking(db, period.start, period.last_counted_day(today), now=now)


async def answer_question(
    db: AsyncSession, account: Account, payload: AssistantQuestion, *, now: datetime | None = None
) -> AssistantReply:
    current = ensure_aware(now or utc_now())
    today = current.astimezone(PHILIPPINE_TIME_ZONE).date()
    directory = await load_directory(db)
    plan = understand(payload.question, directory, today=today, language=payload.language)
    plan = with_context(plan, payload.context, directory)
    scope = scope_of(plan, directory)
    period = plan.period or context_period(payload.context, today) or today_period(today)

    if plan.intent == "help":
        return operations.answer_help(plan)
    if plan.intent == "greeting":
        return operations.answer_greeting(plan)
    if plan.intent == "unknown":
        return operations.answer_unknown(plan)
    if plan.intent in {"visitors", "ranking", "compare", "peak"} and period.start > today:
        return operations.answer_not_started(plan, period.label(plan.language))
    return await _answer_data(
        db, account, plan, payload.context, scope, period, directory, current, today
    )


async def _answer_data(
    db: AsyncSession,
    account: Account,
    plan: Plan,
    context: AssistantContext,
    scope: Scope,
    period: Period,
    directory: Directory,
    now: datetime,
    today: date,
) -> AssistantReply:
    intent = plan.intent
    if intent == "live":
        return activity.answer_live(plan, scope, await list_map_enterprises(account, db), now)
    if intent == "visitors":
        ranking = await _ranking(db, period, today, now)
        return activity.answer_visitors(plan, scope, period, ranking, now, today)
    if intent == "ranking":
        ranking = await _ranking(db, period, today, now)
        return activity.answer_ranking(plan, scope, period, ranking, directory, now, today)
    if intent == "compare":
        return await _answer_compare(db, plan, scope, period, now, today)
    if intent == "peak":
        insights = await get_visitor_insights(
            db,
            "today",
            enterprise_id=plan.place.enterprise_id if plan.place else None,
            barangay=plan.barangay if plan.place is None else None,
            start=period.start,
            end=period.last_counted_day(today),
            now=now,
        )
        return activity.answer_peak(plan, scope, period, insights, now, today)
    if intent == "alerts":
        return operations.answer_alerts(
            plan, scope, await list_live_alerts(db, account), now, today
        )
    if intent == "cameras":
        return operations.answer_cameras(plan, scope, await list_enterprise_health(db, now), now)
    if intent == "reports":
        month = reporting_month(plan, context, today)
        label = month_label(month.year, month.month, "en")
        reports = await list_intake_reports(db, account, period=label)
        finals = await list_final_reports(db, account)
        return operations.answer_reports(plan, scope, month, directory, reports, finals, today)
    if intent == "requests":
        return operations.answer_requests(plan, scope, await list_requests(db, account), now, today)
    return await _answer_profile(db, account, plan, now, today)


async def _answer_compare(
    db: AsyncSession, plan: Plan, scope: Scope, period: Period, now: datetime, today: date
) -> AssistantReply:
    if len(plan.places) == 2:
        ranking = await _ranking(db, period, today, now)
        return activity.answer_compare_places(plan, period, ranking, now, today)
    second = plan.periods[1] if len(plan.periods) == 2 else previous_period(period, today)
    first = period
    if second.start > first.start:
        first, second = second, first
    if second.start > today:
        return operations.answer_not_started(plan, second.label(plan.language))
    rankings = (await _ranking(db, first, today, now), await _ranking(db, second, today, now))
    return activity.answer_compare_periods(plan, scope, (first, second), rankings, now, today)


async def _answer_profile(
    db: AsyncSession, account: Account, plan: Plan, now: datetime, today: date
) -> AssistantReply:
    place = plan.place
    if place is None:
        return operations.answer_unknown(plan)
    live = next(
        (
            item
            for item in await list_map_enterprises(account, db)
            if item.id == place.enterprise_id
        ),
        None,
    )
    month = month_period(today.year, today.month, today)
    ranking = await _ranking(db, month, today, now)
    month_visitors = next(
        (item.visitors for item in ranking.enterprises if item.enterpriseId == place.enterprise_id),
        0,
    )
    report_month = (today.replace(day=1) - timedelta(days=1)).replace(day=1)
    reports = await list_intake_reports(
        db, account, period=month_label(report_month.year, report_month.month, "en")
    )
    report = max(
        (item for item in reports if item.enterpriseId == place.enterprise_id),
        key=lambda item: item.submittedAt,
        default=None,
    )
    return operations.answer_profile(
        plan,
        place,
        live,
        month_visitors,
        month.label(plan.language),
        report_month,
        report,
        now,
        today,
    )
