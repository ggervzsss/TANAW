"""The IT side of the generated dataset: every request type and state, realistic timing."""

import re
from datetime import datetime, time, timedelta

import pytest

from app.features.accounts.attractions import AttractionSelection
from app.features.accounts.location_validation import (
    barangay_matches_location,
    is_inside_san_pedro,
)
from app.features.mock_data.calendar import MANILA, OFFICE_CLOSES, OFFICE_OPENS
from app.features.mock_data.catalog import ENTERPRISES_BY_KEY
from app.features.mock_data.images import picture
from app.features.mock_data.it_people import EXTRA_ENTERPRISES, LGU_DOMAIN, LGU_PEOPLE
from app.features.mock_data.it_scenarios import LGU_ACTORS, featured_scenarios
from app.features.mock_data.it_timeline import (
    background_scenarios,
    last_office_moment,
    office_moment,
    plan_times,
)
from app.features.requests.schemas import RequestAttachmentCreate

NOW = datetime(2026, 11, 30, 18, 0, tzinfo=MANILA)
FAULT = NOW - timedelta(minutes=50)
FORBIDDEN = re.compile(r"sample|mock|demo|dummy|fake|lorem|\btest\b", re.IGNORECASE)
GROUPS = {
    "Desktop app or camera problem",
    "Report problem",
    "Other",
    "Sign-in help",
    "Account change",
}


def _featured(now: datetime = NOW) -> list:
    return featured_scenarios(now, due_day=10, fault_since=now - timedelta(minutes=50))


def admin_type(group: str, camera: str | None) -> str:
    """The Admin request list's type label (frontend adminRequests.ts)."""
    if group == "Desktop app or camera problem":
        return "Camera Issue" if camera else "Desktop app and Maintenance"
    if group == "Report problem":
        return "Report Concern"
    if group in {"Sign-in help", "Account change"}:
        return "Account and Access"
    return "Others"


def test_every_request_type_and_state_is_featured() -> None:
    scenarios = _featured()
    assert {scenario.group for scenario in scenarios} == GROUPS
    assert {admin_type(scenario.group, scenario.camera) for scenario in scenarios} == {
        "Camera Issue",
        "Desktop app and Maintenance",
        "Report Concern",
        "Account and Access",
        "Others",
    }
    fields = {scenario.change_field for scenario in scenarios if scenario.change_field}
    assert fields == {"businessEmail", "contactNumber", "enterpriseName"}
    tags = set().union(*(scenario.tags for scenario in scenarios))
    assert {
        "not-picked-up",
        "reopened",
        "moved",
        "approved",
        "declined",
        "email-pending",
        "email-verified",
        "attachments",
        "linked",
        "unlinked",
        "lgu",
        "open",
    } <= tags
    actions = {step.action for scenario in scenarios for step in scenario.steps}
    assert {"start", "note", "reply", "resolve", "reopen", "move", "approve", "decline"} <= actions
    marks = {scenario.it_mark for scenario in scenarios} | {s.admin_mark for s in scenarios}
    assert marks == {"read", "unread", "updated"}
    assert len({scenario.key for scenario in scenarios}) == len(scenarios)


def test_texts_read_like_real_requests() -> None:
    for scenario in _featured():
        texts = [
            scenario.title,
            scenario.description,
            scenario.area or "",
            *(step.text or "" for step in scenario.steps),
        ]
        for text in texts:
            assert not FORBIDDEN.search(text), (scenario.key, text)
        if scenario.group not in {"Sign-in help", "Account change"}:
            assert 3 <= len(scenario.title) <= 160
            assert 10 <= len(scenario.description) <= 4000
        if scenario.requester_email:
            assert scenario.requester_email.endswith(".example")


def test_the_camera_request_follows_the_dataset_fault() -> None:
    (camera,) = [scenario for scenario in _featured() if scenario.key == "R1"]
    assert camera.enterprise == "market" and camera.camera == "Wet Section Entrance"
    planned = plan_times(camera, NOW)
    assert planned[0][0] == (FAULT + timedelta(minutes=12)).replace(microsecond=0)
    # 17:22 is after office hours, so nobody in IT has picked it up yet.
    assert [step.action for _, step in planned] == ["send"]


@pytest.mark.parametrize(
    "now",
    [
        NOW,
        datetime(2026, 12, 1, 0, 30, tzinfo=MANILA),
        datetime(2026, 12, 1, 10, 0, tzinfo=MANILA),
        datetime(2027, 1, 1, 8, 0, tzinfo=MANILA),
    ],
)
def test_steps_keep_office_hours_and_never_pass_the_run(now: datetime) -> None:
    for scenario in _featured(now) + background_scenarios(now):
        planned = plan_times(scenario, now)
        moments = [moment for moment, _ in planned]
        assert moments == sorted(moments), scenario.key
        for moment, step in planned:
            assert moment <= now, scenario.key
            if step.who in LGU_ACTORS:
                local = moment.astimezone(MANILA).time()
                assert OFFICE_OPENS <= local <= OFFICE_CLOSES, (scenario.key, step.action)


def test_background_history_is_resolved_and_quiet_lately() -> None:
    scenarios = background_scenarios(NOW)
    assert len(scenarios) >= 2 * 30
    assert scenarios == background_scenarios(NOW)
    for scenario in scenarios:
        assert scenario.steps[-1].action == "resolve"
        assert scenario.starts_at is not None
        assert scenario.starts_at <= NOW - timedelta(days=45)
        assert "{" not in scenario.title and "{" not in scenario.description
        spec = ENTERPRISES_BY_KEY[scenario.enterprise or ""]
        if scenario.camera:
            assert scenario.camera in {camera.name for camera in spec.cameras}
        planned = plan_times(scenario, NOW)
        assert [step.action for _, step in planned][-1] == "resolve"


def test_photos_pass_the_request_photo_rules() -> None:
    for kind in ("no_signal", "camera_view"):
        image = picture(kind, "R2", f"{kind}.png")
        attachment = RequestAttachmentCreate.model_validate(image.attachment())
        assert attachment.sizeBytes == len(image.data) < 5 * 1024 * 1024
        assert image.data.startswith(b"\x89PNG")
    assert picture("no_signal", "a", "a.png").data == picture("no_signal", "a", "a.png").data


def test_people_and_places_follow_tanaw_rules() -> None:
    emails = [person.email for person in LGU_PEOPLE]
    assert len(set(emails)) == len(emails)
    assert all(email.endswith(f"@{LGU_DOMAIN}") for email in emails)
    assert {person.state for person in LGU_PEOPLE} == {
        "active",
        "invited",
        "invitation_expired",
        "deactivated",
    }
    for spec in EXTRA_ENTERPRISES:
        assert is_inside_san_pedro(spec.latitude, spec.longitude)
        assert barangay_matches_location(spec.barangay, spec.latitude, spec.longitude)
        AttractionSelection(
            attractionCode=spec.attraction_code,
            attractionDescription=spec.attraction_description,
        )
        assert spec.email.endswith(".example")


def test_office_moments() -> None:
    evening = datetime(2026, 11, 30, 18, 0, tzinfo=MANILA)
    assert office_moment(evening, evening) is None
    morning = office_moment(evening, evening + timedelta(days=1), jitter=10)
    assert morning == datetime(2026, 12, 1, 8, 40, tzinfo=MANILA)
    inside = datetime(2026, 11, 30, 10, 0, tzinfo=MANILA)
    assert office_moment(inside, evening) == inside
    early = datetime(2026, 12, 1, 6, 0, tzinfo=MANILA)
    last = last_office_moment(early)
    assert last.date() == datetime(2026, 11, 30).date()
    assert last.time() == time(17, 0)
