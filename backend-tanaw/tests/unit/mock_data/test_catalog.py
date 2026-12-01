"""The generated enterprises satisfy TANAW's own registration rules."""

import re

from pydantic import EmailStr, TypeAdapter

from app.core.password_policy import validate_password_policy
from app.features.accounts.attractions import ATTRACTION_CLASSIFICATIONS, OTHER_ATTRACTION_CODE
from app.features.accounts.opening_hours import OpeningHours
from app.features.mock_data.catalog import (
    DEFAULT_ACCOUNT_PASSWORD,
    DESKTOP_ENTERPRISE,
    DESKTOP_KEY,
    ENTERPRISES,
    FAULT_CAMERA_ID,
    FAULT_ENTERPRISE,
    FAULT_KEY,
    validate_catalog,
)

FORBIDDEN = re.compile(r"sample|mock|demo|dummy|fake|\btest\b", re.IGNORECASE)


def test_catalog_passes_its_own_validation() -> None:
    validate_catalog()
    assert len(ENTERPRISES) == 9
    assert len({spec.name for spec in ENTERPRISES}) == 9
    assert len({spec.email for spec in ENTERPRISES}) == 9


def test_attraction_codes_follow_the_dot_catalog() -> None:
    for spec in ENTERPRISES:
        assert spec.attraction_code in ATTRACTION_CLASSIFICATIONS
        if spec.attraction_code == OTHER_ATTRACTION_CODE:
            assert spec.attraction_description
        else:
            assert spec.attraction_description is None


def test_opening_hours_round_trip_through_the_real_model() -> None:
    for spec in ENTERPRISES:
        restored = OpeningHours.model_validate_json(spec.hours.model_dump_json())
        assert restored == spec.hours
        assert len(restored.days) == 7


def test_desktop_and_fault_enterprises() -> None:
    assert DESKTOP_ENTERPRISE.key == DESKTOP_KEY == "pilgrim"
    assert DESKTOP_ENTERPRISE.name == "Lolo Uweng Pilgrim Church"
    # Garden Shrine gives the desktop an open-space camera next to the door.
    assert [camera.mode for camera in DESKTOP_ENTERPRISE.cameras] == ["entrance_exit", "open_space"]
    assert FAULT_ENTERPRISE.key == FAULT_KEY
    assert all(day.mode == "open24h" for day in FAULT_ENTERPRISE.hours.days)
    assert FAULT_ENTERPRISE.camera(FAULT_CAMERA_ID).name == "Wet Section Entrance"


def test_default_password_meets_the_policy() -> None:
    assert DEFAULT_ACCOUNT_PASSWORD == "tanawsanpedro0)"
    assert validate_password_policy(DEFAULT_ACCOUNT_PASSWORD) == DEFAULT_ACCOUNT_PASSWORD


def test_registrations_are_staggered_in_early_january_2024() -> None:
    dates = sorted(spec.registered_at for spec in ENTERPRISES)
    assert len(set(dates)) == 9
    assert all(moment.year == 2024 and moment.month == 1 and moment.day <= 15 for moment in dates)


def test_visible_labels_carry_no_placeholder_wording() -> None:
    for spec in ENTERPRISES:
        labels = [
            spec.name,
            spec.manager,
            spec.address,
            spec.computer_name,
            spec.attraction_description or "",
            spec.email.rsplit(".", 1)[0],
            *(camera.name for camera in spec.cameras),
        ]
        for label in labels:
            assert not FORBIDDEN.search(label), label
        assert spec.email.endswith(".example")
        # The real email check accepts it, so the account can be edited in the portal.
        TypeAdapter(EmailStr).validate_python(spec.email)
