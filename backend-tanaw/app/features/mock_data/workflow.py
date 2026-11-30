"""The monthly report workflow of the dataset, planned without a database.

For every closed month it decides which enterprises reported, when each report was sent,
received and accepted, and which reports Staff consolidated into the month's consolidated
report. M is the latest month already past its due date (C-1 after the due day, else C-2):

- months before M-2: every enterprise reported and every report is in the month's report;
- M-2 and M-1: the desktop enterprise sent nothing; the others are consolidated (a Draft);
- M: five others are consolidated (a Draft), two are accepted but not yet included, and one
  arrived late and waits for review; the desktop enterprise sent nothing;
- C-1 before its due date: the others send their reports during office hours as the days
  pass; Staff accept them but generate nothing until the month is due.

Staff and enterprise users act during office hours only, so a step with no office hours left
before the run time has not happened yet.
"""

from collections.abc import Mapping, Sequence
from dataclasses import dataclass, replace
from datetime import date, datetime, timedelta

from app.features.mock_data.calendar import (
    DEFAULT_DUE_DAY,
    Month,
    acceptance_time,
    day_start,
    desktop_submitted_months,
    due_date,
    generation_time,
    is_late_submitter,
    latest_overdue_month,
    submission_time,
    submittable_months,
    to_manila,
)
from app.features.mock_data.catalog import ENTERPRISES, EnterpriseSpec
from app.features.mock_data.seeds import seeded_random
from app.features.mock_data.snapshots import ReportPlan, build_report_plan
from app.features.reporting.policies import CONSOLIDATED_REVIEW_STATUS

PENDING_REVIEW = "Pending Review"
READY_TO_CONSOLIDATE = "Ready to Consolidate"
CONSOLIDATED = CONSOLIDATED_REVIEW_STATUS
ACCEPTED_REMARKS = "Accepted for consolidation."
FINAL_REPORT_TITLE = "Citywide Tourism Aggregation"
PREPARED_ROLE = "Staff Processing Division"
# How the latest overdue month (M) stands for the eight places other than the desktop one.
LAST_MONTH_PENDING = 1
LAST_MONTH_READY = 2


@dataclass(frozen=True)
class IntakePlan:
    """One received monthly report and how far Staff took it."""

    spec: EnterpriseSpec
    report: ReportPlan
    late: bool
    review_status: str
    accepted_at: datetime | None
    consolidated_at: datetime | None

    @property
    def month(self) -> Month:
        return self.report.month

    @property
    def remarks(self) -> str | None:
        if self.review_status == CONSOLIDATED:
            return "Included in final report consolidation."
        if self.review_status == READY_TO_CONSOLIDATE:
            return ACCEPTED_REMARKS
        return None

    @property
    def updated_at(self) -> datetime:
        """The report's last change: received, accepted, or included in the month's report."""
        return self.consolidated_at or self.accepted_at or self.report.received_at


@dataclass(frozen=True)
class FinalPlan:
    """A month's consolidated report, generated once from the reports Staff had accepted."""

    month: Month
    generated_at: datetime
    sources: tuple[IntakePlan, ...]

    @property
    def period(self) -> str:
        return self.month.period


@dataclass(frozen=True)
class WorkflowPlan:
    intakes: tuple[IntakePlan, ...]
    finals: tuple[FinalPlan, ...]

    def for_enterprise(self, key: str) -> list[IntakePlan]:
        return [plan for plan in self.intakes if plan.spec.key == key]


def last_month_roles(month: Month, keys: Sequence[str]) -> dict[str, str]:
    """Review status of each non-desktop report of the latest overdue month (M)."""
    order = sorted(keys)
    seeded_random("review-mix", month.key).shuffle(order)
    roles = {key: CONSOLIDATED for key in order}
    for key in order[:LAST_MONTH_PENDING]:
        roles[key] = PENDING_REVIEW
    for key in order[LAST_MONTH_PENDING : LAST_MONTH_PENDING + LAST_MONTH_READY]:
        roles[key] = READY_TO_CONSOLIDATE
    return roles


def reported_months(
    spec: EnterpriseSpec, now: datetime, due_day: int = DEFAULT_DUE_DAY
) -> list[Month]:
    """The months the enterprise may have sent a report for by ``now``."""
    return desktop_submitted_months(now, due_day) if spec.is_desktop else submittable_months(now)


def plan_workflow(
    enterprise_ids: Mapping[str, str],
    now: datetime,
    *,
    due_day: int = DEFAULT_DUE_DAY,
    enterprises: Sequence[EnterpriseSpec] = ENTERPRISES,
) -> WorkflowPlan:
    """Plan every report and consolidated report up to ``now``.

    ``enterprise_ids`` maps each catalog key to its TANAW enterprise id (the counting snapshot
    names it).
    """
    anchor = latest_overdue_month(now, due_day)
    others = [spec.key for spec in enterprises if not spec.is_desktop]
    roles = last_month_roles(anchor, others) if anchor is not None else {}
    by_month: dict[Month, list[IntakePlan]] = {}
    for spec in enterprises:
        for month in reported_months(spec, now, due_day):
            not_due = anchor is None or month > anchor
            role = roles.get(spec.key, CONSOLIDATED) if month == anchor else CONSOLIDATED
            late = role == PENDING_REVIEW or (
                not not_due and is_late_submitter(spec.key, month, desktop=spec.is_desktop)
            )
            if not_due:
                # Each place sends on its own day before the due date; only some have by now.
                planned = submission_time(
                    spec.key, month, _end_of(due_date(month, due_day)), due_day=due_day
                )
                if planned is None or planned > to_manila(now):
                    continue
                submitted_at: datetime | None = planned
            else:
                submitted_at = submission_time(spec.key, month, now, due_day=due_day, late=late)
            if submitted_at is None:
                raise ValueError(f"{month.period} is overdue but has no office hours to send it.")
            report = build_report_plan(spec, enterprise_ids[spec.key], month, submitted_at, now)
            accepted_at = (
                None
                if role == PENDING_REVIEW
                else acceptance_time(spec.key, month, report.received_at, now)
            )
            if accepted_at is None:
                role = PENDING_REVIEW
            elif not_due:
                role = READY_TO_CONSOLIDATE
            by_month.setdefault(month, []).append(
                IntakePlan(
                    spec=spec,
                    report=report,
                    late=late,
                    review_status=role,
                    accepted_at=accepted_at,
                    consolidated_at=None,
                )
            )
    intakes: list[IntakePlan] = []
    finals: list[FinalPlan] = []
    for month in sorted(by_month):
        plans = by_month[month]
        included = [plan for plan in plans if plan.review_status == CONSOLIDATED]
        accepted = max(
            (plan.accepted_at for plan in included if plan.accepted_at is not None), default=None
        )
        generated_at = (
            generation_time(month, accepted, now, due_day=due_day) if accepted is not None else None
        )
        if generated_at is None:
            # Not consolidated yet: what Staff accepted waits for the month's report.
            plans = [
                replace(plan, review_status=READY_TO_CONSOLIDATE)
                if plan.review_status == CONSOLIDATED
                else plan
                for plan in plans
            ]
        else:
            consolidated = {
                plan.spec.key: replace(plan, consolidated_at=generated_at) for plan in included
            }
            plans = [
                consolidated.get(plan.spec.key) or _accepted_after(plan, generated_at, now)
                for plan in plans
            ]
            finals.append(
                FinalPlan(
                    month=month,
                    generated_at=generated_at,
                    sources=tuple(
                        sorted(consolidated.values(), key=lambda plan: plan.report.report_id)
                    ),
                )
            )
        intakes.extend(sorted(plans, key=lambda plan: plan.spec.key))
    return WorkflowPlan(intakes=tuple(intakes), finals=tuple(finals))


def _end_of(day: date) -> datetime:
    return day_start(day + timedelta(days=1))


def _accepted_after(plan: IntakePlan, generated_at: datetime, now: datetime) -> IntakePlan:
    """A report waiting outside the month's report was accepted after Staff generated it
    (Generate takes in every accepted report of the month). It still waits for review when
    no office hours have passed since then."""
    if plan.review_status != READY_TO_CONSOLIDATE:
        return plan
    accepted_at = acceptance_time(
        plan.spec.key, plan.month, plan.report.received_at, now, not_before=generated_at
    )
    if accepted_at is None:
        return replace(plan, review_status=PENDING_REVIEW, accepted_at=None)
    return replace(plan, accepted_at=accepted_at)
