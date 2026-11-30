"""The planned monthly report workflow follows the calendar rules of the dataset."""

from collections import Counter
from datetime import datetime, timedelta

import pytest

from app.features.mock_data.calendar import MANILA, Month, to_manila
from app.features.mock_data.catalog import DESKTOP_KEY, ENTERPRISES
from app.features.mock_data.workflow import (
    CONSOLIDATED,
    PENDING_REVIEW,
    READY_TO_CONSOLIDATE,
    WorkflowPlan,
    last_month_roles,
    plan_workflow,
)

ENTERPRISE_IDS = {spec.key: f"{spec.key}_001@tanaw.sanpedro" for spec in ENTERPRISES}
# A short range keeps the plan quick: January to May 2024 are closed by mid-June.
NOW = datetime(2024, 6, 20, 15, 0, tzinfo=MANILA)


@pytest.fixture(scope="module")
def workflow() -> WorkflowPlan:
    return plan_workflow(ENTERPRISE_IDS, NOW)


def _months(plan: WorkflowPlan, key: str) -> list[Month]:
    return [intake.month for intake in plan.for_enterprise(key)]


def test_desktop_enterprise_misses_the_three_months_before_the_current_one(
    workflow: WorkflowPlan,
) -> None:
    assert _months(workflow, DESKTOP_KEY) == [Month(2024, 1), Month(2024, 2)]
    for spec in ENTERPRISES:
        if spec.key != DESKTOP_KEY:
            assert _months(workflow, spec.key) == [Month(2024, month) for month in range(1, 6)]


def test_the_month_just_closed_has_the_review_mix(workflow: WorkflowPlan) -> None:
    last = [intake for intake in workflow.intakes if intake.month == Month(2024, 5)]
    assert Counter(intake.review_status for intake in last) == {
        CONSOLIDATED: 5,
        READY_TO_CONSOLIDATE: 2,
        PENDING_REVIEW: 1,
    }
    (pending,) = [intake for intake in last if intake.review_status == PENDING_REVIEW]
    assert pending.late
    assert pending.accepted_at is None and pending.consolidated_at is None
    assert pending.remarks is None
    ready = [intake for intake in last if intake.review_status == READY_TO_CONSOLIDATE]
    assert all(intake.remarks == "Accepted for consolidation." for intake in ready)
    assert all(intake.consolidated_at is None for intake in ready)
    # Generate takes in every accepted report, so these were accepted after the Draft.
    (may,) = [final for final in workflow.finals if final.month == Month(2024, 5)]
    assert all(
        intake.accepted_at is not None and intake.accepted_at > may.generated_at for intake in ready
    )
    earlier = [intake for intake in workflow.intakes if intake.month < Month(2024, 5)]
    assert {intake.review_status for intake in earlier} == {CONSOLIDATED}


def test_one_consolidated_report_per_month_with_the_consolidated_sources(
    workflow: WorkflowPlan,
) -> None:
    assert [final.month for final in workflow.finals] == [
        Month(2024, month) for month in range(1, 6)
    ]
    assert [len(final.sources) for final in workflow.finals] == [9, 9, 8, 8, 5]
    for final in workflow.finals:
        assert all(source.review_status == CONSOLIDATED for source in final.sources)
        assert all(source.consolidated_at == final.generated_at for source in final.sources)
        assert all(
            source.accepted_at is not None and source.accepted_at <= final.generated_at
            for source in final.sources
        )
        assert final.generated_at.date() > final.month.last_day


def test_every_time_follows_the_report_life_and_stays_before_the_run(
    workflow: WorkflowPlan,
) -> None:
    for intake in workflow.intakes:
        report = intake.report
        assert to_manila(report.submitted_at) >= intake.month.ends_at()
        assert report.submitted_at < report.received_at <= NOW
        assert timedelta(seconds=2) <= report.received_at - report.submitted_at
        if intake.accepted_at is not None:
            assert report.received_at < intake.accepted_at <= NOW
        assert intake.updated_at <= NOW
        assert report.enterprise_id == ENTERPRISE_IDS[intake.spec.key]


def test_the_plan_is_the_same_on_every_run(workflow: WorkflowPlan) -> None:
    again = plan_workflow(ENTERPRISE_IDS, NOW)
    assert [intake.report.report_id for intake in again.intakes] == [
        intake.report.report_id for intake in workflow.intakes
    ]
    assert [final.generated_at for final in again.finals] == [
        final.generated_at for final in workflow.finals
    ]


def test_a_run_before_the_due_day_keeps_every_time_before_it() -> None:
    now = datetime(2024, 4, 2, 9, 15, tzinfo=MANILA)
    plan = plan_workflow(ENTERPRISE_IDS, now)
    # March is due on April 10: only some reports are in, and nothing is consolidated yet.
    march = [intake for intake in plan.intakes if intake.month == Month(2024, 3)]
    assert 0 < len(march) < 8
    assert {intake.review_status for intake in march} <= {PENDING_REVIEW, READY_TO_CONSOLIDATE}
    assert all(final.month != Month(2024, 3) for final in plan.finals)
    # February is the latest overdue month, so it holds the review mix.
    february = [intake for intake in plan.intakes if intake.month == Month(2024, 2)]
    assert Counter(intake.review_status for intake in february)[PENDING_REVIEW] == 1
    for intake in plan.intakes:
        assert intake.report.received_at <= now
        assert intake.accepted_at is None or intake.accepted_at <= now
    assert all(final.generated_at <= now for final in plan.finals)


def test_last_month_roles_pick_one_pending_and_two_accepted() -> None:
    keys = [spec.key for spec in ENTERPRISES if spec.key != DESKTOP_KEY]
    roles = last_month_roles(Month(2026, 10), keys)
    assert set(roles) == set(keys)
    assert Counter(roles.values()) == {CONSOLIDATED: 5, READY_TO_CONSOLIDATE: 2, PENDING_REVIEW: 1}
    assert roles == last_month_roles(Month(2026, 10), list(reversed(keys)))


def test_a_run_on_the_first_before_office_hours_sends_nothing_for_last_month() -> None:
    now = datetime(2024, 6, 1, 0, 30, tzinfo=MANILA)
    plan = plan_workflow(ENTERPRISE_IDS, now)
    assert all(intake.month < Month(2024, 5) for intake in plan.intakes)
    # April is the latest overdue month: the desktop misses February to April.
    assert _months(plan, DESKTOP_KEY) == [Month(2024, 1)]
    april = [intake for intake in plan.intakes if intake.month == Month(2024, 4)]
    assert Counter(intake.review_status for intake in april)[PENDING_REVIEW] == 1
    for intake in plan.intakes:
        assert intake.report.submitted_at <= now
        for moment in (intake.report.submitted_at, intake.accepted_at, intake.consolidated_at):
            if moment is not None:
                local = to_manila(moment).time()
                assert (8, 30) <= (local.hour, local.minute) and local.hour < 17


def test_staff_act_within_days_and_codes_follow_the_months() -> None:
    plan = plan_workflow(ENTERPRISE_IDS, datetime(2026, 11, 30, 18, 0, tzinfo=MANILA))
    generated = [final.generated_at for final in plan.finals]
    # Final report codes are drawn month by month, so generation must follow month order.
    assert generated == sorted(generated)
    for final in plan.finals:
        last = max(source.accepted_at for source in final.sources if source.accepted_at)
        assert final.generated_at - last <= timedelta(days=14)
    for intake in plan.intakes:
        if intake.accepted_at is not None:
            assert intake.accepted_at - intake.report.received_at <= timedelta(days=21)
