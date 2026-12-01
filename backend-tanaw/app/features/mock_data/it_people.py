"""The LGU personnel and the two extra enterprise accounts of the dataset's IT side.

The nine reporting enterprises come from the catalog. IT also looks after accounts in other
states: LGU colleagues who are active, invited, whose invitation lapsed or who left, and two
enterprise accounts outside reporting (one still invited, one deactivated). None of them takes
part in the monthly reports, so report totals do not change.
"""

from dataclasses import dataclass
from datetime import datetime
from typing import Literal

from app.core.date_time import PHILIPPINE_TIME_ZONE
from app.features.accounts.models import AccountRole

LguState = Literal["active", "invited", "invitation_expired", "deactivated"]
LGU_DOMAIN = "lgu-sanpedro.example"
LGU_TITLES = {
    AccountRole.ADMIN: "Admin",
    AccountRole.IT: "IT Personnel",
    AccountRole.STAFF: "LGU Staff",
}


def _at(year: int, month: int, day: int, hour: int, minute: int) -> datetime:
    return datetime(year, month, day, hour, minute, tzinfo=PHILIPPINE_TIME_ZONE)


@dataclass(frozen=True)
class LguPerson:
    key: str
    first_name: str
    last_name: str
    role: AccountRole
    phone: str
    state: LguState
    # Fixed registration time; None for the accounts whose invitation is recent (set from the
    # run time: today for Paolo, nine days ago for Jerome).
    created_at: datetime | None
    created_by: str | None = None

    @property
    def display_name(self) -> str:
        return f"{self.first_name} {self.last_name}"

    @property
    def email(self) -> str:
        names = self.first_name.replace(".", "").lower().split()
        first = names[1] if names[0] == "ma" and len(names) > 1 else names[0]
        return f"{first}.{self.last_name.lower()}@{LGU_DOMAIN}"

    @property
    def title(self) -> str:
        return LGU_TITLES[self.role]


MARK = "mark"
JOANNA = "joanna"
CRISTINA = "cristina"
ANGELICA = "angelica"
PAOLO = "paolo"
RHEA = "rhea"
JEROME = "jerome"

LGU_PEOPLE: tuple[LguPerson, ...] = (
    LguPerson(
        MARK,
        "Mark Anthony",
        "Reyes",
        AccountRole.IT,
        "+639181230101",
        "active",
        _at(2024, 1, 3, 9, 10),
    ),
    LguPerson(
        CRISTINA,
        "Ma. Cristina",
        "Bautista",
        AccountRole.ADMIN,
        "+639181230102",
        "active",
        _at(2024, 1, 3, 9, 25),
        MARK,
    ),
    LguPerson(
        RHEA,
        "Rhea",
        "Santiago",
        AccountRole.STAFF,
        "+639181230103",
        "deactivated",
        _at(2024, 2, 12, 10, 5),
        MARK,
    ),
    LguPerson(
        JOANNA,
        "Joanna",
        "Villareal",
        AccountRole.IT,
        "+639181230104",
        "active",
        _at(2025, 3, 10, 13, 40),
        MARK,
    ),
    LguPerson(
        ANGELICA,
        "Angelica",
        "Ramos",
        AccountRole.STAFF,
        "+639181230105",
        "active",
        _at(2025, 6, 2, 8, 50),
        MARK,
    ),
    LguPerson(
        JEROME,
        "Jerome",
        "Castillo",
        AccountRole.STAFF,
        "+639181230106",
        "invitation_expired",
        None,
        JOANNA,
    ),
    LguPerson(
        PAOLO,
        "Paolo",
        "Mendoza",
        AccountRole.STAFF,
        "+639181230107",
        "invited",
        None,
        MARK,
    ),
)
LGU_PEOPLE_BY_KEY = {person.key: person for person in LGU_PEOPLE}
# Joanna asked IT to move her to a new address; another IT account must approve it.
JOANNA_NEW_EMAIL = f"joanna.villareal.it@{LGU_DOMAIN}"


@dataclass(frozen=True)
class ExtraEnterprise:
    key: str
    name: str
    attraction_code: str
    attraction_description: str | None
    manager: str
    barangay: str
    latitude: float
    longitude: float
    email: str
    phone: str
    capacity: int
    state: Literal["invited", "deactivated"]

    @property
    def address(self) -> str:
        return f"Barangay {self.barangay}, San Pedro, Laguna 4023"


CUYAB = "cuyab"
ESTRELLA = "estrella"
# The address IT first typed for Cuyab River Eco Park; the activation email bounced.
CUYAB_MISTYPED_EMAIL = "info@cuyabriverecopak.example"

EXTRA_ENTERPRISES: tuple[ExtraEnterprise, ...] = (
    ExtraEnterprise(
        key=CUYAB,
        name="Cuyab River Eco Park",
        attraction_code="411",
        attraction_description=None,
        manager="Leonora Dizon",
        barangay="Cuyab",
        latitude=14.3708,
        longitude=121.0624,
        email="info@cuyabriverecopark.example",
        phone="+639171110010",
        capacity=400,
        state="invited",
    ),
    ExtraEnterprise(
        key=ESTRELLA,
        name="Estrella Events Pavilion",
        attraction_code="901",
        attraction_description="Events pavilion",
        manager="Carlo Manalastas",
        barangay="Estrella",
        latitude=14.3342,
        longitude=121.0168,
        email="bookings@estrellapavilion.example",
        phone="+639171110011",
        capacity=350,
        state="deactivated",
    ),
)
EXTRA_ENTERPRISES_BY_KEY = {spec.key: spec for spec in EXTRA_ENTERPRISES}
