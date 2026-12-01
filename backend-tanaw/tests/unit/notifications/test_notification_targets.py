from datetime import UTC, datetime
from typing import cast
from unittest.mock import AsyncMock, MagicMock

import pytest
from sqlalchemy.ext.asyncio import AsyncSession

from app.features.accounts.models import Account
from app.features.notifications.models import UserNotification
from app.features.notifications.service import to_user_notification_summary
from app.features.reporting import router as reporting_router


@pytest.mark.asyncio
async def test_a_submitted_report_notice_opens_that_report_in_its_month(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    notify = AsyncMock()
    monkeypatch.setattr(reporting_router, "create_role_notifications", notify)
    report = MagicMock(id="intake-1", enterprise="Pilgrim Church", code="REP-1")
    report.period = "September 2026"

    await reporting_router.notify_staff_report_submission(
        cast(AsyncSession, MagicMock()), cast(Account, MagicMock()), report
    )

    assert notify.await_args is not None
    kwargs = notify.await_args.kwargs
    assert (kwargs["target_id"], kwargs["target_period"]) == ("intake-1", "September 2026")


def test_the_summary_exposes_the_target() -> None:
    notification = UserNotification(
        id="n-1",
        recipient_account_id="a-1",
        recipient_role="staff",
        title="Enterprise Report Submitted",
        message="…",
        notification_type="Enterprise Report Submitted",
        severity="Info",
        target_id="intake-1",
        target_period="September 2026",
        created_at=datetime(2026, 12, 1, tzinfo=UTC),
    )

    summary = to_user_notification_summary(notification)

    assert (summary.targetId, summary.targetPeriod) == ("intake-1", "September 2026")
