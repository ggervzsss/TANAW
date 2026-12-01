"""The nine enterprises of the generated dataset and their visitor patterns.

Each entry carries what an enterprise registers in TANAW (profile, opening hours, cameras) and
the pattern its visitors follow (base daily unique visitors, dwell time, arrivals by hour, where
visitors come from). Coordinates sit inside each place's barangay in San Pedro, Laguna.
"""

from dataclasses import dataclass, field
from datetime import date, datetime
from typing import Literal

from app.core.date_time import PHILIPPINE_TIME_ZONE
from app.features.accounts.attractions import AttractionSelection
from app.features.accounts.opening_hours import (
    WEEKDAYS,
    DayHours,
    OpeningHours,
    OpeningPeriod,
    Weekday,
)

DESKTOP_KEY = "pilgrim"
DESKTOP_LOGIN_ALIAS = "desktop@email.com"
FAULT_KEY = "market"
FAULT_CAMERA_ID = 2
FAULT_ERROR = "Camera stream stopped returning frames."
RANGE_START = date(2024, 1, 1)
DEFAULT_ACCOUNT_PASSWORD = "tanawsanpedro0)"
CITY_ADDRESS = "San Pedro, Laguna 4023"

CameraMode = Literal["entrance_exit", "open_space"]
CameraBrand = Literal["tapo", "tenda", "dahua", "custom"]
Origin = Literal["otherCity", "otherProvince", "foreign"]
ORIGINS: tuple[Origin, ...] = ("otherCity", "otherProvince", "foreign")


@dataclass(frozen=True)
class CameraSpec:
    id: int
    name: str
    mode: CameraMode
    brand: CameraBrand
    host: str
    # Entrance / exit cameras: share of the doorway movements through this camera.
    # Open-space cameras: share of the day's unique visitors seen in the area.
    share: float
    stream: str = "stream1"

    @property
    def zone(self) -> str:
        return self.name


@dataclass(frozen=True)
class OriginShares:
    """Share ranges of a day's unique visitors from each origin the cameras cannot tell."""

    other_city: tuple[float, float]
    other_province: tuple[float, float]
    foreign: tuple[float, float]

    def ranges(self) -> tuple[tuple[Origin, tuple[float, float]], ...]:
        return (
            ("otherCity", self.other_city),
            ("otherProvince", self.other_province),
            ("foreign", self.foreign),
        )


@dataclass(frozen=True)
class EnterpriseSpec:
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
    hours: OpeningHours = field(compare=False, hash=False)
    cameras: tuple[CameraSpec, ...]
    # Base unique visitors per weekday, Monday first (0 on days the place is closed).
    base_unique: tuple[int, int, int, int, int, int, int]
    dwell_minutes: tuple[int, int]
    # Relative arrival weight per local hour, 0..23 (used only inside open periods).
    hourly_profile: tuple[float, ...]
    origin_shares: OriginShares
    computer_name: str
    registered_at: datetime
    # Parks, gardens and the heritage well draw more visitors in April and May.
    summer_peak: bool = False
    # The desktop app build the place still runs, when it is behind the latest one.
    app_version: str | None = None
    # Past temporary closures (first day, last day, reason), recorded in TANAW.
    closures: tuple[tuple[date, date, str], ...] = ()

    def closed_on(self, day: date) -> bool:
        return any(first <= day <= last for first, last, _reason in self.closures)

    @property
    def address(self) -> str:
        return f"Barangay {self.barangay}, {CITY_ADDRESS}"

    @property
    def is_desktop(self) -> bool:
        return self.key == DESKTOP_KEY

    @property
    def doorway_cameras(self) -> tuple[CameraSpec, ...]:
        return tuple(camera for camera in self.cameras if camera.mode == "entrance_exit")

    @property
    def area_cameras(self) -> tuple[CameraSpec, ...]:
        return tuple(camera for camera in self.cameras if camera.mode == "open_space")

    def camera(self, camera_id: int) -> CameraSpec:
        return next(camera for camera in self.cameras if camera.id == camera_id)


def _hours(**days: str) -> OpeningHours:
    """Opening hours from per-day specs: "closed", "open24h" or "HH:MM-HH:MM[,HH:MM-HH:MM]".

    ``default`` applies to every day not named.
    """
    default = days.get("default", "closed")
    entries: list[DayHours] = []
    for day in WEEKDAYS:
        spec = days.get(day, default)
        if spec == "closed":
            entries.append(DayHours(day=day, mode="closed"))
            continue
        if spec == "open24h":
            entries.append(DayHours(day=day, mode="open24h"))
            continue
        periods = [
            OpeningPeriod(open=part.split("-")[0], close=part.split("-")[1])
            for part in spec.split(",")
        ]
        entries.append(DayHours(day=day, mode="hours", periods=periods))
    return OpeningHours(days=entries)


def _profile(weights: dict[int, float]) -> tuple[float, ...]:
    return tuple(float(weights.get(hour, 0.0)) for hour in range(24))


def _week(
    weekday: int,
    *,
    saturday: int | None = None,
    sunday: int | None = None,
    friday: int | None = None,
    closed: tuple[Weekday, ...] = (),
) -> tuple[int, int, int, int, int, int, int]:
    values = [weekday] * 7
    if friday is not None:
        values[4] = friday
    if saturday is not None:
        values[5] = saturday
    if sunday is not None:
        values[6] = sunday
    for day in closed:
        values[WEEKDAYS.index(day)] = 0
    return (values[0], values[1], values[2], values[3], values[4], values[5], values[6])


def _registered(day: int, hour: int, minute: int) -> datetime:
    return datetime(2024, 1, day, hour, minute, tzinfo=PHILIPPINE_TIME_ZONE)


WELL_PROFILE = _profile(
    {7: 3, 8: 6, 9: 10, 10: 12, 11: 9, 12: 5, 13: 5, 14: 7, 15: 10, 16: 11, 17: 8, 18: 4, 19: 2}
)
CHURCH_PROFILE = _profile(
    {
        5: 9,
        6: 12,
        7: 8,
        8: 5,
        9: 4,
        10: 4,
        11: 4,
        12: 6,
        13: 3,
        14: 3,
        15: 4,
        16: 6,
        17: 10,
        18: 11,
        19: 6,
        20: 3,
    }
)
BAR_PROFILE = _profile({16: 2, 17: 3, 18: 5, 19: 9, 20: 12, 21: 13, 22: 11, 23: 7})
GOLF_PROFILE = _profile(
    {6: 10, 7: 12, 8: 11, 9: 9, 10: 7, 11: 5, 12: 4, 13: 5, 14: 6, 15: 6, 16: 4, 17: 1}
)
MALL_PROFILE = _profile(
    {10: 4, 11: 6, 12: 8, 13: 8, 14: 9, 15: 9, 16: 10, 17: 11, 18: 11, 19: 9, 20: 5}
)
MARKET_PROFILE = _profile(
    {
        0: 1,
        1: 1,
        2: 2,
        3: 4,
        4: 9,
        5: 12,
        6: 12,
        7: 10,
        8: 8,
        9: 7,
        10: 6,
        11: 5,
        12: 4,
        13: 4,
        14: 4,
        15: 5,
        16: 6,
        17: 6,
        18: 4,
        19: 3,
        20: 2,
        21: 2,
        22: 1,
        23: 1,
    }
)
GARDENS_PROFILE = _profile(
    {6: 6, 7: 5, 8: 5, 9: 5, 10: 5, 11: 4, 12: 3, 13: 3, 14: 5, 15: 8, 16: 11, 17: 12, 18: 6}
)
SPORTS_PROFILE = _profile(
    {
        6: 6,
        7: 5,
        8: 3,
        9: 3,
        10: 3,
        11: 3,
        12: 3,
        13: 3,
        14: 4,
        15: 5,
        16: 7,
        17: 10,
        18: 12,
        19: 12,
        20: 9,
        21: 5,
    }
)

MOSTLY_CITY = OriginShares((0.06, 0.12), (0.02, 0.06), (0.0, 0.01))
HERITAGE_ORIGINS = OriginShares((0.12, 0.22), (0.08, 0.15), (0.01, 0.04))
BAR_ORIGINS = OriginShares((0.15, 0.25), (0.05, 0.12), (0.01, 0.03))
GOLF_ORIGINS = OriginShares((0.20, 0.30), (0.15, 0.25), (0.02, 0.05))
MALL_ORIGINS = OriginShares((0.18, 0.28), (0.10, 0.18), (0.005, 0.02))
GARDENS_ORIGINS = OriginShares((0.12, 0.20), (0.06, 0.12), (0.005, 0.02))
SPORTS_ORIGINS = OriginShares((0.15, 0.25), (0.05, 0.10), (0.0, 0.01))


ENTERPRISES: tuple[EnterpriseSpec, ...] = (
    EnterpriseSpec(
        key="balon",
        name="Balon ni Lolo Uweng",
        attraction_code="901",
        attraction_description="Heritage well",
        manager="Ma Regine Javier",
        barangay="Landayan",
        latitude=14.352361,
        longitude=121.067985,
        email="info@balonnilolouweng.example",
        phone="+639171110001",
        capacity=250,
        hours=_hours(default="07:00-20:00"),
        cameras=(
            CameraSpec(1, "Main Gate", "entrance_exit", "tapo", "192.168.1.64", 0.65),
            CameraSpec(2, "Side Gate", "entrance_exit", "tapo", "192.168.1.65", 0.35),
        ),
        base_unique=_week(180, saturday=320, sunday=320),
        dwell_minutes=(20, 60),
        hourly_profile=WELL_PROFILE,
        origin_shares=HERITAGE_ORIGINS,
        computer_name="BALON-FRONTDESK",
        registered_at=_registered(2, 9, 20),
        summer_peak=True,
    ),
    EnterpriseSpec(
        key="apostol",
        name="San Pedro Apostol Parish",
        attraction_code="202",
        attraction_description=None,
        manager="Irish May Arabaca",
        barangay="Nueva",
        latitude=14.363881,
        longitude=121.056564,
        email="parish.office@sanpedroapostol.example",
        phone="+639171110002",
        capacity=900,
        hours=_hours(default="05:30-20:00", sunday="05:00-21:00"),
        cameras=(
            CameraSpec(1, "Church Main Door", "entrance_exit", "dahua", "192.168.10.21", 0.7),
            CameraSpec(2, "Side Door", "entrance_exit", "dahua", "192.168.10.22", 0.3),
        ),
        base_unique=_week(450, saturday=700, sunday=2200),
        dwell_minutes=(45, 90),
        hourly_profile=CHURCH_PROFILE,
        origin_shares=MOSTLY_CITY,
        computer_name="PARISH-OFFICE-PC",
        registered_at=_registered(3, 10, 5),
    ),
    EnterpriseSpec(
        key="pilgrim",
        name="Lolo Uweng Pilgrim Church",
        attraction_code="202",
        attraction_description=None,
        manager="David Kristian Vallejera",
        barangay="Landayan",
        latitude=14.350951,
        longitude=121.066450,
        email="pilgrim.office@lolouwengchurch.example",
        phone="+639171110003",
        capacity=600,
        hours=_hours(default="05:00-20:00"),
        cameras=(
            CameraSpec(1, "Front Entrance", "entrance_exit", "tapo", "192.168.0.31", 1.0),
            CameraSpec(2, "Garden Shrine", "open_space", "tapo", "192.168.0.32", 0.4),
        ),
        base_unique=_week(300, saturday=450, sunday=1500),
        dwell_minutes=(30, 75),
        hourly_profile=CHURCH_PROFILE,
        origin_shares=MOSTLY_CITY,
        computer_name="SHRINE-OFFICE",
        registered_at=_registered(4, 14, 40),
    ),
    EnterpriseSpec(
        key="tricias",
        name="Tricia's Bar & Lounge",
        attraction_code="901",
        attraction_description="Bar and lounge",
        manager="Kenneth Delicano",
        barangay="Nueva",
        latitude=14.348207,
        longitude=121.064359,
        email="reservations@triciasbar.example",
        phone="+639171110004",
        capacity=150,
        hours=_hours(default="16:00-24:00", monday="closed"),
        cameras=(CameraSpec(1, "Entrance", "entrance_exit", "tapo", "192.168.1.80", 1.0),),
        base_unique=_week(80, friday=210, saturday=210, closed=("monday",)),
        dwell_minutes=(60, 180),
        hourly_profile=BAR_PROFILE,
        origin_shares=BAR_ORIGINS,
        computer_name="TRICIAS-COUNTER",
        registered_at=_registered(5, 16, 30),
        # The front counter computer has not installed the latest desktop app yet.
        app_version="0.1.2",
    ),
    EnterpriseSpec(
        key="hallow",
        name="Hallow Ridge Filipinas Golf Inc.",
        attraction_code="401",
        attraction_description=None,
        manager="Sebastien Bercasio",
        barangay="San Antonio",
        latitude=14.357021,
        longitude=121.028243,
        email="proshop@hallowridgegolf.example",
        phone="+639171110005",
        capacity=300,
        hours=_hours(default="06:00-18:00", monday="closed"),
        cameras=(
            CameraSpec(1, "Clubhouse Entrance", "entrance_exit", "dahua", "10.0.5.11", 1.0),
            CameraSpec(2, "Driving Range", "open_space", "dahua", "10.0.5.12", 0.45),
        ),
        base_unique=_week(110, saturday=260, sunday=260, closed=("monday",)),
        dwell_minutes=(150, 300),
        hourly_profile=GOLF_PROFILE,
        origin_shares=GOLF_ORIGINS,
        computer_name="CLUBHOUSE-PC",
        registered_at=_registered(8, 8, 45),
        # Severe Tropical Storm Kristine (Trami) suspended work across Laguna.
        closures=(
            (
                date(2024, 10, 24),
                date(2024, 10, 25),
                "Severe Tropical Storm Kristine",
            ),
        ),
    ),
    EnterpriseSpec(
        key="pacita",
        name="Pacita Complex Mall",
        attraction_code="501",
        attraction_description=None,
        manager="Andrea Villanueva",
        barangay="Pacita I",
        latitude=14.343053,
        longitude=121.060053,
        email="admin@pacitacomplex.example",
        phone="+639171110006",
        capacity=4000,
        hours=_hours(default="10:00-21:00"),
        cameras=(
            CameraSpec(1, "Main Entrance", "entrance_exit", "dahua", "10.10.1.21", 0.5),
            CameraSpec(2, "North Wing Entrance", "entrance_exit", "dahua", "10.10.1.22", 0.3),
            CameraSpec(3, "Parking Entrance", "entrance_exit", "dahua", "10.10.1.23", 0.2),
        ),
        base_unique=_week(3200, saturday=5600, sunday=5600),
        dwell_minutes=(60, 180),
        hourly_profile=MALL_PROFILE,
        origin_shares=MALL_ORIGINS,
        computer_name="PCM-ADMIN-01",
        registered_at=_registered(9, 11, 10),
    ),
    EnterpriseSpec(
        key="market",
        name="San Pedro Public Market",
        attraction_code="502",
        attraction_description=None,
        manager="Ramon Dela Cruz",
        barangay="Poblacion",
        latitude=14.364497,
        longitude=121.059092,
        email="market.office@sanpedromarket.example",
        phone="+639171110007",
        capacity=1500,
        hours=_hours(default="open24h"),
        cameras=(
            CameraSpec(1, "Main Entrance", "entrance_exit", "tenda", "192.168.2.10", 0.55),
            CameraSpec(2, "Wet Section Entrance", "entrance_exit", "tenda", "192.168.2.11", 0.45),
            CameraSpec(3, "Dry Goods Hall", "open_space", "tenda", "192.168.2.12", 0.5),
        ),
        base_unique=_week(2300, saturday=3000, sunday=3000),
        dwell_minutes=(20, 60),
        hourly_profile=MARKET_PROFILE,
        origin_shares=MOSTLY_CITY,
        computer_name="MARKET-ADMIN",
        registered_at=_registered(10, 9, 0),
    ),
    EnterpriseSpec(
        key="sampaguita",
        name="Sampaguita Gardens",
        attraction_code="411",
        attraction_description=None,
        manager="Liza Fernandez",
        barangay="Sampaguita",
        latitude=14.346698,
        longitude=121.031807,
        email="gardens@sampaguitagardens.example",
        phone="+639171110008",
        capacity=800,
        hours=_hours(default="06:00-19:00"),
        cameras=(
            CameraSpec(1, "Park Gate", "entrance_exit", "tapo", "192.168.3.20", 1.0),
            CameraSpec(2, "Picnic Grove", "open_space", "tapo", "192.168.3.21", 0.35),
        ),
        base_unique=_week(220, saturday=650, sunday=650),
        dwell_minutes=(45, 120),
        hourly_profile=GARDENS_PROFILE,
        origin_shares=GARDENS_ORIGINS,
        computer_name="GARDENS-GATE",
        registered_at=_registered(11, 13, 25),
        summer_peak=True,
    ),
    EnterpriseSpec(
        key="riverside",
        name="Riverside Sports Center",
        attraction_code="405",
        attraction_description=None,
        manager="Jerome Santos",
        barangay="Riverside",
        latitude=14.332135,
        longitude=121.027693,
        email="frontdesk@riversidesports.example",
        phone="+639171110009",
        capacity=500,
        hours=_hours(default="06:00-22:00"),
        cameras=(
            CameraSpec(1, "Lobby Entrance", "entrance_exit", "dahua", "10.0.8.31", 1.0),
            CameraSpec(2, "Court Area", "open_space", "dahua", "10.0.8.32", 0.5),
        ),
        base_unique=_week(280, saturday=480, sunday=480),
        dwell_minutes=(60, 150),
        hourly_profile=SPORTS_PROFILE,
        origin_shares=SPORTS_ORIGINS,
        computer_name="RSC-FRONTDESK",
        registered_at=_registered(12, 10, 50),
    ),
)
ENTERPRISES_BY_KEY = {spec.key: spec for spec in ENTERPRISES}
DESKTOP_ENTERPRISE = ENTERPRISES_BY_KEY[DESKTOP_KEY]
FAULT_ENTERPRISE = ENTERPRISES_BY_KEY[FAULT_KEY]


def enterprise(key: str) -> EnterpriseSpec:
    try:
        return ENTERPRISES_BY_KEY[key]
    except KeyError as exc:
        raise KeyError(f"Unknown enterprise key {key!r}.") from exc


def validate_catalog() -> None:
    """Check every entry against TANAW's own rules; raises ValueError on the first problem."""
    keys: set[str] = set()
    for spec in ENTERPRISES:
        if spec.key in keys:
            raise ValueError(f"Duplicate enterprise key {spec.key}.")
        keys.add(spec.key)
        AttractionSelection(
            attractionCode=spec.attraction_code,
            attractionDescription=spec.attraction_description,
        )
        OpeningHours.model_validate_json(spec.hours.model_dump_json())
        if len(spec.hourly_profile) != 24:
            raise ValueError(f"{spec.name} needs an arrival weight for every hour.")
        if not spec.doorway_cameras:
            raise ValueError(f"{spec.name} needs an entrance / exit camera.")
        camera_ids = [camera.id for camera in spec.cameras]
        if camera_ids != list(range(1, len(camera_ids) + 1)):
            raise ValueError(f"{spec.name} camera ids must run 1..n.")
        low, high = spec.dwell_minutes
        if not 5 <= low <= high:
            raise ValueError(f"{spec.name} has an invalid dwell range.")
        for weekday, base in zip(WEEKDAYS, spec.base_unique, strict=True):
            closed = spec.hours.for_day(weekday).mode == "closed"
            if closed != (base == 0):
                raise ValueError(f"{spec.name} visitors on {weekday} do not match its hours.")
        if not spec.registered_at.date() < date(2024, 1, 16):
            raise ValueError(f"{spec.name} must be registered in the first half of January 2024.")
