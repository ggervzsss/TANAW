import pytest
from pydantic import ValidationError

from app.features.accounts.schemas import (
    EnterpriseAccountCreate,
    EnterpriseAccountUpdate,
    LguAccountUpdate,
)


@pytest.mark.parametrize("contact_number", [None, "", "   "])
def test_enterprise_account_create_accepts_optional_contact_number(
    contact_number: str | None,
) -> None:
    payload = EnterpriseAccountCreate.model_validate(
        enterprise_create_payload(contactNumber=contact_number)
    )

    assert payload.contactNumber is None


def enterprise_create_payload(**overrides: object) -> dict[str, object]:
    payload: dict[str, object] = {
        "enterpriseName": "Acme Mall",
        "attractionCode": "411",
        "managerName": "Alex Santos",
        "email": "enterprise@example.com",
        "contactNumber": "+639171234567",
        "barangay": "Poblacion",
        "address": "123 Main Street",
        "latitude": 14.3511152,
        "longitude": 121.0315758,
    }
    payload.update(overrides)
    return payload


def enterprise_update_payload(**overrides: object) -> dict[str, object]:
    payload = enterprise_create_payload()
    payload.update(overrides)
    return payload


def test_general_account_updates_reject_lifecycle_fields() -> None:
    with pytest.raises(ValidationError):
        EnterpriseAccountUpdate.model_validate(enterprise_update_payload(status="inactive"))

    with pytest.raises(ValidationError):
        LguAccountUpdate.model_validate(
            {
                "firstName": "Alex",
                "lastName": "Santos",
                "email": "alex@example.com",
                "role": "staff",
                "status": "inactive",
            }
        )


def test_enterprise_update_requires_paired_coordinates() -> None:
    with pytest.raises(ValidationError):
        EnterpriseAccountUpdate.model_validate(enterprise_update_payload(longitude=None))
