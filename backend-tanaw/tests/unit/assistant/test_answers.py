"""TANAW Insights answers, from the question through the data services (stubbed) to the reply."""

from collections.abc import AsyncIterator
from datetime import UTC, date, datetime
from typing import Any
from unittest.mock import AsyncMock, MagicMock

import pytest
from fastapi import FastAPI
from httpx import ASGITransport, AsyncClient, Response

from app.db.session import get_db
from app.features.accounts.dependencies import get_current_account
from app.features.accounts.models import Account, AccountRole, AccountStatus
from app.features.accounts.options import SAN_PEDRO_BARANGAYS
from app.features.assistant import router as assistant_router
from app.features.assistant import service
from app.features.assistant.schemas import (
    AssistantContext,
    AssistantLanguagePreference,
    AssistantQuestion,
    AssistantReply,
)
from app.features.assistant.understand import Directory, Place
from app.features.monitoring.schemas import (
    CameraHealth,
    CameraHealthStatus,
    DesktopAppStatus,
    EnterpriseAppHealth,
    EnterpriseCameraHealth,
    EnterpriseHealthSummary,
    MapEnterpriseAlert,
    MapEnterpriseSummary,
    MapPinState,
    OperationalAlertSummary,
    VisitorInsightPoint,
    VisitorInsightsSummary,
    VisitorRankingEnterprise,
    VisitorRankingSummary,
)
from app.features.reporting.schemas import IntakeReportSummary

# Wednesday, Dec 2, 2026, 3:42 PM in Manila.
NOW = datetime(2026, 12, 2, 7, 42, tzinfo=UTC)
CHURCH = "Church, Mosque, temples or other religious sites"
DIRECTORY = Directory(
    places=(
        Place("ENT-001", "Pilgrim Church", "Poblacion", CHURCH),
        Place("ENT-002", "Sampaguita Gardens", "Sampaguita", "Theme Parks"),
        Place("ENT-003", "Laram Heritage House", "Laram", "Museum"),
    ),
    barangays=SAN_PEDRO_BARANGAYS,
)


def admin() -> Account:
    return Account(id="admin-1", role=AccountRole.ADMIN, display_name="Admin")


def map_place(
    enterprise_id: str,
    name: str,
    barangay: str,
    occupancy: int | None,
    *,
    pin: MapPinState = "normal",
    open_now: bool = True,
    alerts: list[MapEnterpriseAlert] | None = None,
) -> MapEnterpriseSummary:
    return MapEnterpriseSummary(
        id=enterprise_id,
        name=name,
        barangay=barangay,
        category="Museum",
        fullAddress="San Pedro",
        totalLiveOccupancy=occupancy,
        monitoringStatus="Fully Monitoring",
        occupancyStatus="Normal",
        contact="0917",
        gatewayStatus="Connected",
        pinState=pin,
        openNow=open_now,
        alerts=alerts or [],
    )


def ranking(*rows: tuple[str, str, str, str, int], **extra: Any) -> VisitorRankingSummary:
    return VisitorRankingSummary(
        start=date(2026, 11, 1),
        end=date(2026, 11, 30),
        reportMonths=extra.get("reportMonths", []),
        cameraDays=extra.get("cameraDays", 0),
        includesToday=extra.get("includesToday", False),
        uncoveredDays=extra.get("uncoveredDays", 0),
        enterprises=[
            VisitorRankingEnterprise(
                enterpriseId=row[0],
                enterpriseName=row[1],
                barangay=row[2],
                category=row[3],
                visitors=row[4],
            )
            for row in rows
        ],
    )


NOVEMBER = ranking(
    ("ENT-001", "Pilgrim Church", "Poblacion", CHURCH, 900),
    ("ENT-002", "Sampaguita Gardens", "Sampaguita", "Theme Parks", 400),
    reportMonths=["2026-11"],
)
OCTOBER = ranking(
    ("ENT-001", "Pilgrim Church", "Poblacion", CHURCH, 600),
    ("ENT-002", "Sampaguita Gardens", "Sampaguita", "Theme Parks", 400),
    ("ENT-003", "Laram Heritage House", "Laram", "Museum", 100),
)


def awaited(mock: AsyncMock) -> Any:
    assert mock.await_args is not None
    return mock.await_args


@pytest.fixture
def stubs(monkeypatch: pytest.MonkeyPatch) -> dict[str, AsyncMock]:
    mocks = {
        "load_directory": AsyncMock(return_value=DIRECTORY),
        "list_map_enterprises": AsyncMock(return_value=[]),
        "get_visitor_ranking": AsyncMock(return_value=NOVEMBER),
        "get_visitor_insights": AsyncMock(),
        "list_live_alerts": AsyncMock(return_value=[]),
        "list_enterprise_health": AsyncMock(return_value=[]),
        "list_intake_reports": AsyncMock(return_value=[]),
        "list_final_reports": AsyncMock(return_value=[]),
        "list_requests": AsyncMock(return_value=[]),
    }
    for name, mock in mocks.items():
        monkeypatch.setattr(service, name, mock)
    return mocks


async def ask(
    question: str,
    context: AssistantContext | None = None,
    language: AssistantLanguagePreference = "auto",
) -> AssistantReply:
    payload = AssistantQuestion(
        question=question, language=language, context=context or AssistantContext()
    )
    return await service.answer_question(MagicMock(), admin(), payload, now=NOW)


@pytest.mark.asyncio
async def test_live_occupancy_sums_counting_places_and_names_the_rest(
    stubs: dict[str, AsyncMock],
) -> None:
    stubs["list_map_enterprises"].return_value = [
        map_place("ENT-001", "Pilgrim Church", "Poblacion", 30, pin="busy"),
        map_place("ENT-002", "Sampaguita Gardens", "Sampaguita", 12),
        map_place("ENT-003", "Laram Heritage House", "Laram", None, pin="closed", open_now=False),
    ]
    reply = await ask("How many people are inside right now?")
    assert reply.intent == "live"
    assert reply.text == "About 42 people are inside 2 of 3 establishments in San Pedro right now."
    assert reply.table is not None and reply.table.rows[0] == ["Pilgrim Church", "Poblacion", "30"]
    assert reply.details == ["Busier than usual: Pilgrim Church."]
    assert reply.notes == ["1 closed right now."]
    assert reply.basis == "Live · as of 3:42 PM"


@pytest.mark.asyncio
async def test_one_establishment_live_says_why_there_is_no_count(
    stubs: dict[str, AsyncMock],
) -> None:
    stubs["list_map_enterprises"].return_value = [
        map_place("ENT-003", "Laram Heritage House", "Laram", None, pin="closed", open_now=False)
    ]
    reply = await ask("Is Laram Heritage House open now?")
    assert reply.text.startswith("Laram Heritage House has no live count right now: it is closed")
    assert reply.actions[0].target == "enterprise" and reply.actions[0].enterpriseId == "ENT-003"


@pytest.mark.asyncio
async def test_visitors_for_a_month_use_the_reporting_sources(stubs: dict[str, AsyncMock]) -> None:
    reply = await ask("How many visitors in November?")
    stubs["get_visitor_ranking"].assert_awaited_once()
    assert awaited(stubs["get_visitor_ranking"]).args[1:] == (
        date(2026, 11, 1),
        date(2026, 11, 30),
    )
    assert (
        reply.text
        == "San Pedro had about 1,300 visitors in November 2026, across 2 establishments."
    )
    assert reply.details == ["Most visited: Pilgrim Church (900) and Sampaguita Gardens (400)."]
    assert reply.notes == [
        "November 2026 counted from the monthly reports establishments submitted."
    ]
    assert [action.target for action in reply.actions] == ["dashboard", "reports"]
    assert reply.actions[1].month == "2026-11"


@pytest.mark.asyncio
async def test_visitors_in_tagalog_for_one_establishment(stubs: dict[str, AsyncMock]) -> None:
    reply = await ask("Ilang bisita ang Pilgrim Church noong Nobyembre?")
    assert reply.language == "tl"
    assert reply.text == "Mga 900 bisita ang Pilgrim Church sa Nobyembre 2026."


@pytest.mark.asyncio
async def test_without_a_period_the_page_range_is_used(stubs: dict[str, AsyncMock]) -> None:
    context = AssistantContext(page="dashboard", start=date(2026, 11, 26), end=date(2026, 12, 2))
    reply = await ask("How many visitors?", context)
    assert awaited(stubs["get_visitor_ranking"]).args[1:] == (
        date(2026, 11, 26),
        date(2026, 12, 2),
    )
    assert reply.basis == "The past 7 days · as of 3:42 PM"


@pytest.mark.asyncio
async def test_ranking_least_includes_places_with_no_count(stubs: dict[str, AsyncMock]) -> None:
    reply = await ask("least visited establishments last month")
    assert (
        reply.text
        == "Laram Heritage House had the fewest visitors in November 2026, with about 0 visitors."
    )
    assert reply.table is not None
    assert [row[1] for row in reply.table.rows] == [
        "Laram Heritage House",
        "Sampaguita Gardens",
        "Pilgrim Church",
    ]


@pytest.mark.asyncio
async def test_ranking_by_barangay(stubs: dict[str, AsyncMock]) -> None:
    reply = await ask("Which barangay had the most visitors last month?")
    assert reply.text.startswith("Barangay Poblacion had the most visitors in November 2026")
    assert reply.table is not None and reply.table.columns == ["#", "Barangay", "Visitors"]


@pytest.mark.asyncio
async def test_compare_months_reports_the_change_and_movers(stubs: dict[str, AsyncMock]) -> None:
    stubs["get_visitor_ranking"].side_effect = [NOVEMBER, OCTOBER]
    reply = await ask("Compare November with October")
    assert (
        reply.text
        == "San Pedro had about 1,300 visitors in November 2026, 18% more than October 2026 (1,100)."
    )
    assert reply.details == [
        "Biggest rise: Pilgrim Church (+300).",
        "Biggest drop: Laram Heritage House (−100).",
    ]


@pytest.mark.asyncio
async def test_compare_two_establishments(stubs: dict[str, AsyncMock]) -> None:
    reply = await ask("Compare Pilgrim Church and Sampaguita Gardens last month")
    assert (
        reply.text
        == "Pilgrim Church had about 900 visitors in November 2026, 125% more than Sampaguita Gardens (400)."
    )


@pytest.mark.asyncio
async def test_peak_time_for_today(stubs: dict[str, AsyncMock]) -> None:
    stubs["get_visitor_insights"].return_value = VisitorInsightsSummary(
        range=None,
        scopeType="city",
        scopeName="San Pedro",
        currentVisitors=40,
        comparisonMessage="",
        series=[
            VisitorInsightPoint(startAt=NOW, label="1 PM", averageVisitors=20, peakVisitors=25),
            VisitorInsightPoint(startAt=NOW, label="2 PM", averageVisitors=45, peakVisitors=60),
        ],
    )
    reply = await ask("What was the busiest time today?")
    assert (
        reply.text
        == "San Pedro was busiest around 2 PM today, with about 45 people inside on average."
    )
    assert reply.notes == ["At its fullest, 60 people were inside at once."]


@pytest.mark.asyncio
async def test_alerts(stubs: dict[str, AsyncMock]) -> None:
    stubs["list_live_alerts"].return_value = [
        OperationalAlertSummary(
            id="ALR-1",
            type="Camera Not Counting",
            severity="Critical",
            status="Active",
            enterpriseId="ENT-001",
            enterpriseName="Pilgrim Church",
            summary="Pilgrim Church: Gate camera is not counting.",
            startedAt=datetime(2026, 12, 2, 6, 5, tzinfo=UTC),
        )
    ]
    reply = await ask("Are there any active alerts?")
    assert reply.text == "There is 1 active alert: 1 Camera Not Counting."
    assert reply.table is not None and reply.table.rows[0][2] == "2:05 PM"
    assert (await ask("Any alerts for Sampaguita Gardens?")).text == (
        "There are no active alerts for Sampaguita Gardens right now."
    )


@pytest.mark.asyncio
async def test_cameras_lists_cameras_and_apps_that_need_attention(
    stubs: dict[str, AsyncMock],
) -> None:
    def health(
        enterprise_id: str,
        name: str,
        app: DesktopAppStatus,
        *cameras: tuple[str, CameraHealthStatus],
    ) -> EnterpriseHealthSummary:
        return EnterpriseHealthSummary(
            accountId=f"acct-{enterprise_id}",
            enterpriseId=enterprise_id,
            name=name,
            category="Museum",
            accountState="active",
            app=EnterpriseAppHealth(status=app),
            openNow=True,
            cameras=EnterpriseCameraHealth(
                total=len(cameras),
                counting=sum(1 for _, state in cameras if state == "counting"),
                list=[
                    CameraHealth(id=camera, name=camera, status=state) for camera, state in cameras
                ],
            ),
        )

    stubs["list_enterprise_health"].return_value = [
        health(
            "ENT-001", "Pilgrim Church", "online", ("Gate", "not_counting"), ("Nave", "counting")
        ),
        health("ENT-002", "Sampaguita Gardens", "offline", ("Entrance", "counting")),
    ]
    reply = await ask("Which cameras are not counting?")
    assert (
        reply.text
        == "1 of 3 cameras in San Pedro are not counting, and 1 desktop app is offline or delayed."
    )
    assert reply.table is not None
    assert reply.table.rows == [
        ["Pilgrim Church", "Not counting: Gate"],
        ["Sampaguita Gardens", "Desktop app offline"],
    ]


def intake(enterprise_id: str, name: str, status: str) -> IntakeReportSummary:
    return IntakeReportSummary.model_validate(
        {
            "id": f"r-{enterprise_id}",
            "enterpriseId": enterprise_id,
            "enterprise": name,
            "category": CHURCH,
            "attraction": {
                "code": "202",
                "typeCode": "2",
                "type": "History and Culture",
                "category": CHURCH,
                "portfolioCategory": "Cultural Tourism",
                "ntdpCode": "TD203",
            },
            "barangay": "Poblacion",
            "month": "November",
            "period": "November 2026",
            "submitted": "Dec 1, 2026",
            "submittedAt": datetime(2026, 12, 1, 2, 0, tzinfo=UTC),
            "status": status,
            "code": f"VAR1-{enterprise_id}",
            "metrics": {},
        }
    )


@pytest.mark.asyncio
async def test_reports_name_who_has_not_sent_last_months_report(
    stubs: dict[str, AsyncMock],
) -> None:
    stubs["list_intake_reports"].return_value = [
        intake("ENT-001", "Pilgrim Church", "Pending Review")
    ]
    reply = await ask("Who has not submitted last month's report?")
    assert awaited(stubs["list_intake_reports"]).kwargs == {"period": "November 2026"}
    assert reply.text == "1 of 3 establishments sent their November 2026 report."
    assert reply.table is not None
    assert reply.table.rows == [
        ["Sampaguita Gardens", "Sampaguita"],
        ["Laram Heritage House", "Laram"],
    ]
    assert reply.details == [
        "Pending Review: 1.",
        "No VAR2M has been generated for November 2026 yet.",
    ]
    assert reply.actions[0].target == "reports" and reply.actions[0].month == "2026-11"


@pytest.mark.asyncio
async def test_reports_follow_the_month_on_screen_and_say_when_it_opens(
    stubs: dict[str, AsyncMock],
) -> None:
    reply = await ask(
        "Who has sent their report?", AssistantContext(page="reports", month="2026-12")
    )
    assert reply.basis == "December 2026"
    assert reply.notes == ["Reports for December 2026 open on Jan 1, 2027."]


@pytest.mark.asyncio
async def test_an_establishment_page_answers_about_that_establishment(
    stubs: dict[str, AsyncMock],
) -> None:
    stubs["list_map_enterprises"].return_value = [
        map_place("ENT-001", "Pilgrim Church", "Poblacion", 30)
    ]
    stubs["get_visitor_ranking"].return_value = ranking(
        ("ENT-001", "Pilgrim Church", "Poblacion", CHURCH, 120)
    )
    stubs["list_intake_reports"].return_value = [
        intake("ENT-001", "Pilgrim Church", "Consolidated")
    ]
    reply = await ask(
        "How is it doing?", AssistantContext(page="enterprise", enterpriseId="ENT-001")
    )
    assert reply.intent == "enterprise"
    assert reply.text == (
        f"Pilgrim Church (Barangay Poblacion, {CHURCH}) is open with 30 people inside now."
    )
    assert reply.details[0] == "December 2026 so far: about 120 visitors."
    assert reply.details[1].startswith(
        "Pilgrim Church sent its November 2026 report (VAR1-ENT-001)"
    )


@pytest.mark.asyncio
async def test_conversation_replies_offer_suggestions(stubs: dict[str, AsyncMock]) -> None:
    assert (await ask("hello")).suggestions
    unknown = await ask("what's the weather tomorrow")
    assert unknown.intent == "unknown" and unknown.suggestions
    assert (await ask("tulong", language="tl")).language == "tl"


@pytest.mark.asyncio
async def test_a_future_period_has_nothing_to_count(stubs: dict[str, AsyncMock]) -> None:
    reply = await ask("How many visitors in 2027?")
    assert reply.text == "2027 has not started yet, so there is nothing to count."
    stubs["get_visitor_ranking"].assert_not_awaited()


# ---------- Route ----------


async def _request(
    role: AccountRole, method: str, path: str, body: dict[str, object] | None = None
) -> Response:
    application = FastAPI()
    application.include_router(assistant_router.router)

    async def current_account() -> Account:
        return Account(
            id=f"{role.value}-account",
            email=f"{role.value}@example.com",
            password_hash="hash",
            role=role,
            display_name="Assistant Tester",
            title=role.value.title(),
            status=AccountStatus.ACTIVE,
            activated_at=datetime.now(UTC),
        )

    async def test_db() -> AsyncIterator[MagicMock]:
        yield MagicMock()

    application.dependency_overrides[get_current_account] = current_account
    application.dependency_overrides[get_db] = test_db
    async with AsyncClient(
        transport=ASGITransport(app=application), base_url="http://testserver"
    ) as client:
        return await client.request(method, path, json=body)


@pytest.mark.asyncio
@pytest.mark.parametrize("role", [AccountRole.IT, AccountRole.STAFF, AccountRole.ENTERPRISE])
async def test_only_the_admin_can_ask(role: AccountRole) -> None:
    asked = await _request(role, "POST", "/operational/assistant/questions", {"question": "hello"})
    listed = await _request(role, "GET", "/operational/assistant/suggestions")
    assert asked.status_code == 403
    assert listed.status_code == 403


@pytest.mark.asyncio
async def test_admin_gets_suggestions_and_answers(stubs: dict[str, AsyncMock]) -> None:
    suggestions = await _request(AccountRole.ADMIN, "GET", "/operational/assistant/suggestions")
    assert suggestions.status_code == 200
    assert suggestions.json()["en"][0] == "How many people are inside right now?"
    answered = await _request(
        AccountRole.ADMIN, "POST", "/operational/assistant/questions", {"question": "hello"}
    )
    assert answered.status_code == 200
    assert answered.json()["intent"] == "greeting"


@pytest.mark.asyncio
async def test_blank_questions_and_half_ranges_are_rejected() -> None:
    blank = await _request(
        AccountRole.ADMIN, "POST", "/operational/assistant/questions", {"question": "   "}
    )
    half = await _request(
        AccountRole.ADMIN,
        "POST",
        "/operational/assistant/questions",
        {"question": "visitors", "context": {"start": "2026-11-01"}},
    )
    assert blank.status_code == 422
    assert half.status_code == 422


@pytest.mark.asyncio
async def test_with_no_establishments_answers_say_so(stubs: dict[str, AsyncMock]) -> None:
    stubs["load_directory"].return_value = Directory(places=(), barangays=SAN_PEDRO_BARANGAYS)
    expected = "No active establishments are registered in San Pedro yet."
    assert (await ask("Who has not submitted last month's report?")).text == expected
    assert (await ask("Which cameras are not counting?")).text == expected
    assert (await ask("How many people are inside right now?")).text == expected
