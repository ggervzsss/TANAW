"""Rows the writer builds match what TANAW's own endpoints store, without a database."""

import argparse
import asyncio
import json
import re
from dataclasses import replace
from datetime import datetime, timedelta

import pytest

from app.core.config import Settings
from app.features.accounts.models import Account, AccountRole, AccountStatus
from app.features.mock_data import cli
from app.features.mock_data.accounts import MockDataError, enterprise_account
from app.features.mock_data.calendar import MANILA, Month, submission_time
from app.features.mock_data.catalog import DESKTOP_ENTERPRISE, ENTERPRISES_BY_KEY, EnterpriseSpec
from app.features.mock_data.feeder import TickResult, marker_fault
from app.features.mock_data.marker import DatasetMarker, marker_row, parse_marker
from app.features.mock_data.records import (
    acceptance_log,
    generation_log,
    submission_log,
    submission_notification,
)
from app.features.mock_data.snapshots import build_report_plan
from app.features.mock_data.telemetry import CameraFault
from app.features.mock_data.workflow import (
    CONSOLIDATED,
    PENDING_REVIEW,
    READY_TO_CONSOLIDATE,
    IntakePlan,
)
from app.features.mock_data.writer import apply_review, intake_row, submission_request
from app.features.reporting.final_reports import final_report_source_snapshot
from app.features.reporting.intake import to_intake_report_summary
from app.features.reporting.models import FinalReport
from app.features.reporting.periods import reporting_period_submission_error
from tests.unit.mock_data.support import present

NOW = datetime(2026, 11, 30, 18, 0, tzinfo=MANILA)
SPEC = ENTERPRISES_BY_KEY["sampaguita"]
ENTERPRISE_ID = "sampaguita_gardens_001@tanaw.sanpedro"
MONTH = Month(2026, 9)
FORBIDDEN = re.compile(r"sample|mock|demo", re.IGNORECASE)


def _account(spec: EnterpriseSpec = SPEC, enterprise_id: str = ENTERPRISE_ID) -> Account:
    return enterprise_account(
        spec,
        account_id="account-1",
        enterprise_id=enterprise_id,
        password_hash="hash",
        device="device-1",
        last_check_in_at=NOW,
    )


def _staff() -> Account:
    return Account(
        id="staff-1",
        email="staff@example.com",
        password_hash="hash",
        role=AccountRole.STAFF,
        display_name="Maria Santos",
        title="Tourism Officer",
        status=AccountStatus.ACTIVE,
    )


def _intake(status: str = CONSOLIDATED) -> IntakePlan:
    submitted = present(submission_time(SPEC.key, MONTH, NOW))
    report = build_report_plan(SPEC, ENTERPRISE_ID, MONTH, submitted, NOW)
    accepted = None if status == PENDING_REVIEW else report.received_at + timedelta(hours=3)
    return IntakePlan(
        spec=SPEC,
        report=report,
        late=False,
        review_status=status,
        accepted_at=accepted,
        consolidated_at=accepted + timedelta(days=2)
        if status == CONSOLIDATED and accepted
        else None,
    )


def _string_values(value: object) -> list[str]:
    if isinstance(value, str):
        return [value]
    if isinstance(value, dict):
        return [text for item in value.values() for text in _string_values(item)]
    if isinstance(value, list):
        return [text for item in value for text in _string_values(item)]
    return []


def test_enterprise_account_is_registered_and_activated_in_january_2024() -> None:
    account = _account()
    profile = account.enterprise_profile
    assert profile is not None
    assert account.role == AccountRole.ENTERPRISE and account.status == AccountStatus.ACTIVE
    assert account.title == "Enterprise Account" and account.display_name == SPEC.name
    assert account.activated_at == account.created_at + timedelta(days=1)
    assert account.created_at.year == 2024 and account.created_at.month == 1
    assert profile.enterprise_id == ENTERPRISE_ID
    assert profile.address == "Barangay Sampaguita, San Pedro, Laguna 4023"
    assert profile.gateway_id == "device-1" and profile.gateway_status == "Connected"
    assert json.loads(profile.opening_hours_json or "")["days"][0]["day"] == "monday"
    assert profile.building_capacity == SPEC.capacity


def test_intake_row_is_what_the_intake_endpoint_stores() -> None:
    plan = _intake(PENDING_REVIEW)
    request = submission_request(plan.report)
    assert reporting_period_submission_error(request.period, request.submittedAt) is None
    row = intake_row(plan, _account())
    assert row.status == "Submitted" and row.review_status == "Pending Review"
    assert row.sync_status == "pending_cloud_sync"
    assert row.month == "September" and row.period == "September 2026"
    assert row.report_id.startswith("REP-") and len(row.report_id) == 16
    payload = json.loads(row.payload_json or "")
    assert payload["attractionCode"] == SPEC.attraction_code
    assert payload["counting"]["enterprise_id"] == ENTERPRISE_ID
    assert set(payload["demo"]) == {
        "thisProvMale",
        "thisProvFemale",
        "otherProvMale",
        "otherProvFemale",
        "foreignMale",
        "foreignFemale",
        "thisProvUnspecified",
    }
    summary = to_intake_report_summary(row)
    assert summary.metrics["unique"] == row.unique_count
    assert summary.demographics is not None
    # Seeded reports name a made-up staff member, and the account that sent them.
    assert request.submittedBy.name == plan.report.submitted_by_name
    assert summary.submittedBy is not None
    assert summary.submittedBy.name == plan.report.submitted_by_name
    assert summary.submittedBy.position == plan.report.submitted_by_position
    assert summary.submittedByAccount is not None
    assert summary.submittedByAccount.accountId == "account-1"
    assert summary.submittedByAccount.email == row.submitted_by_account_email
    # Seeded reports carry a signed declaration, received at the planned time.
    assert summary.declaration is not None and summary.hasSignature
    assert summary.receivedAt == plan.report.received_at
    assert row.signature_json == request.signature.model_dump(mode="json")
    assert not [text for text in _string_values(payload) if FORBIDDEN.search(text)]


@pytest.mark.parametrize(
    ("status", "remarks"),
    [
        (CONSOLIDATED, "Included in final report consolidation."),
        (READY_TO_CONSOLIDATE, "Accepted for consolidation."),
        (PENDING_REVIEW, None),
    ],
)
def test_review_status_and_remarks_follow_staff(status: str, remarks: str | None) -> None:
    plan = _intake(status)
    row = intake_row(plan, _account())
    apply_review(row, plan, _staff())
    assert row.review_status == status
    assert row.remarks == remarks
    assert row.updated_at == plan.updated_at
    # The staff account that accepted and consolidated the report is recorded on it.
    if plan.accepted_at is None:
        assert row.reviewed_by_account_id is None and row.consolidated_by_account_id is None
    else:
        assert (row.reviewed_by_account_id, row.reviewed_by_name) == ("staff-1", "Maria Santos")
        assert row.reviewed_by_role == "LGU Staff" and row.reviewed_at == plan.accepted_at
    if status == CONSOLIDATED:
        assert row.consolidated_by_name == "Maria Santos"
        assert row.consolidated_at == plan.consolidated_at
    else:
        assert row.consolidated_at is None


def test_activity_records_use_the_endpoint_wording() -> None:
    plan = _intake(CONSOLIDATED)
    row = intake_row(plan, _account())
    row.id = "intake-1"
    report = to_intake_report_summary(row)
    submitted = submission_log(report, timestamp=plan.report.received_at)
    assert submitted.action == "Submit Enterprise Report"
    assert submitted.actor == SPEC.name and submitted.actor_role == "Enterprise Account"
    position = f" ({row.submitted_by_position})" if row.submitted_by_position else ""
    assert submitted.summary == (
        f"{SPEC.name} submitted {row.report_id} for September 2026."
        f" Submitted by {row.submitted_by_name}{position}."
    )
    assert json.loads(submitted.metadata_json or "") == {
        "enterpriseId": ENTERPRISE_ID,
        "period": "September 2026",
        "uniqueCount": row.unique_count,
        "submittedBy": row.submitted_by_name,
        "submittedByPosition": row.submitted_by_position,
        "submittedByAccountEmail": row.submitted_by_account_email,
        "declarationVersion": "2026-12",
        "declarationAcknowledged": True,
        "signed": True,
    }
    assert submitted.source_id == "intake-1" and submitted.ip_address is None
    accepted = acceptance_log(report, staff_name="Maria Santos", timestamp=NOW)
    assert accepted.action == "Report Ready to Consolidate"
    assert accepted.summary == (
        f"Maria Santos marked {row.report_id} from {SPEC.name} as Ready to Consolidate."
    )
    assert json.loads(accepted.metadata_json or "")["remarks"] == "Accepted for consolidation."

    final = FinalReport(
        report_code="CON-SEP-2026-0033",
        period="September 2026",
        status="Draft",
        enterprise_count=8,
        enterprise_total=9,
    )
    generated = generation_log(final, added=8, staff_name="Maria Santos", timestamp=NOW)
    assert generated.summary == (
        "Maria Santos generated a draft of CON-SEP-2026-0033 with 8 newly accepted "
        "submissions (8 of 9 enterprises)."
    )
    assert generated.source_id == generated.target == "CON-SEP-2026-0033"
    assert json.loads(generated.metadata_json or "") == {
        "reportCount": 8,
        "addedReportCount": 8,
        "period": "September 2026",
        "status": "Draft",
        "enterpriseCount": 8,
        "enterpriseTotal": 9,
    }
    final.status = "Finalized"
    assert (
        "generated the final CON-SEP"
        in generation_log(final, added=1, staff_name="Maria Santos", timestamp=NOW).summary
    )
    source = final_report_source_snapshot("final-1", row)
    assert source.code == row.report_id and source.this_prov_male is not None
    # Desktop submissions carry the This City split under var1, beside the province figures in demo.
    assert source.this_city_male is not None
    assert source.this_city_male <= source.this_prov_male


def test_staff_notification_matches_the_submission_notice() -> None:
    plan = _intake(PENDING_REVIEW)
    sender = _account()
    row = intake_row(plan, sender)
    row.id = "intake-2"
    staff = Account(id="staff-1", role=AccountRole.STAFF, display_name="Maria Santos")
    notice = submission_notification(
        staff,
        to_intake_report_summary(row),
        sender=sender,
        created_at=plan.report.received_at,
        read_at=None,
    )
    assert notice.title == notice.notification_type == "Enterprise Report Submitted"
    assert notice.message == f"{SPEC.name} submitted {row.report_id} for September 2026."
    assert notice.source_type == "enterprise.report" and notice.source_id == "intake-2"
    assert notice.recipient_role == "staff" and notice.read_at is None
    assert notice.created_by_name == SPEC.name and notice.created_by_account_id == "account-1"


def test_marker_round_trip_and_fault() -> None:
    marker = DatasetMarker(
        dataset_id="dataset-1",
        generated_at=NOW.isoformat(),
        staff_account_id="staff-1",
        enterprise_account_ids=["account-1"],
        enterprise_keys={"account-1": DESKTOP_ENTERPRISE.key},
        desktop={"accountId": "account-1", "enterpriseId": "x", "email": "y"},
        device_ids={"account-1": "device-1"},
        fault={
            "accountId": "account-2",
            "enterpriseKey": "market",
            "cameraId": 2,
            "startedAt": (NOW - timedelta(minutes=50)).isoformat(),
            "error": "Camera stream stopped returning frames.",
        },
        alert_ids=["alert-1"],
    )
    row = marker_row(marker)
    assert row.id == "mock-data"
    assert parse_marker(row.values_json) == marker
    assert marker.generated_at_time == NOW
    assert marker_fault(marker) == CameraFault(
        "market", 2, NOW - timedelta(minutes=50), "Camera stream stopped returning frames."
    )
    assert marker_fault(replace(marker, fault=None)) is None
    assert parse_marker("not json") is None
    assert parse_marker('{"other": 1}') is None


def test_cli_arguments_and_production_refusal(monkeypatch: pytest.MonkeyPatch) -> None:
    args = cli.parse_args(["on", "--now", "2026-11-30T18:00:00+08:00"])
    assert args.command == "on" and args.now == NOW
    assert cli.parse_args(["feed"]).interval == 30
    with pytest.raises(argparse.ArgumentTypeError):
        cli.parse_now("2026-11-30T18:00:00")
    monkeypatch.delenv(cli.PASSWORD_ENV, raising=False)
    assert cli.account_password() == "tanawsanpedro0)"
    monkeypatch.setattr(
        cli,
        "get_settings",
        lambda: Settings.model_construct(environment="production", database_url="x"),
    )
    with pytest.raises(MockDataError, match="production"):
        asyncio.run(cli.run(cli.parse_args(["status"])))


def test_tick_line_reads_in_manila_time() -> None:
    line = TickResult(sent=7, handed_over=1).line(NOW.astimezone(MANILA))
    assert line.startswith("2026-11-30T18:00:00+08:00 check-ins sent 7, desktop in use 1")
