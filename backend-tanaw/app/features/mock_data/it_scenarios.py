"""The dataset's IT requests as scripts: who did what, in what order, and roughly when.

Every request type TANAW has appears here (the five request groups, each Admin type label, the
three account change fields, linked and unlinked sign-in help) in every state a request can be
in (not picked up, being handled, resolved, reopened, moved, approved, declined, waiting for
email verification). The texts follow the desktop app's own prefills and the quick replies of
the portal, and each story fits the rest of the dataset (the market's camera fault, the desktop
enterprise's missing months, the bar's older desktop app).

Times are relative to the run: a script starts some time before it and each step follows the
previous one after a delay. ``it_writer.plan_times`` turns that into real moments: LGU people
act in office hours, nothing happens after the run, and a step that has not happened yet ends
the script there.
"""

from dataclasses import dataclass, field
from datetime import datetime, timedelta
from typing import Literal

from app.features.mock_data.calendar import Month, desktop_missing_months, to_manila
from app.features.mock_data.catalog import DESKTOP_ENTERPRISE
from app.features.mock_data.it_people import ANGELICA, CUYAB
from app.features.reporting.policies import duplicate_report_period_message

Mark = Literal["read", "unread", "updated"]
# Who acts: the request's sender, the development IT and Admin accounts, or a generated person.
Who = Literal["sender", "it", "admin", "mark", "joanna", "cristina"]
LGU_ACTORS: frozenset[str] = frozenset({"it", "admin", "mark", "joanna", "cristina"})


@dataclass(frozen=True)
class Step:
    who: Who
    action: str
    after: timedelta = timedelta(0)
    text: str | None = None
    value: str | None = None


@dataclass(frozen=True)
class Scenario:
    key: str
    # Catalog key of the enterprise the request is about (None for unlinked sign-in help).
    enterprise: str | None
    # When the first step happens: this long before the run, or at ``starts_at``.
    ago: timedelta
    steps: tuple[Step, ...]
    group: str = "Other"
    title: str = ""
    description: str = ""
    area: str | None = None
    camera: str | None = None
    photos: tuple[tuple[str, str], ...] = ()
    # Sign-in help: who wrote, and the account their email matched (catalog or person key).
    requester_name: str | None = None
    requester_email: str | None = None
    matched: str | None = None
    # Account change: the field, the asked-for value and the value before it.
    change_field: str | None = None
    change_value: str | None = None
    previous_value: str | None = None
    it_mark: Mark = "read"
    admin_mark: Mark = "read"
    starts_at: datetime | None = None
    tags: frozenset[str] = field(default_factory=frozenset)


def _m(minutes: float) -> timedelta:
    return timedelta(minutes=minutes)


def _h(hours: float) -> timedelta:
    return timedelta(hours=hours)


def _d(days: float) -> timedelta:
    return timedelta(days=days)


def featured_scenarios(
    now: datetime, *, due_day: int, fault_since: datetime | None
) -> list[Scenario]:
    """The hand-written requests (R1-R22 of the plan)."""
    local = to_manila(now)
    missing = desktop_missing_months(local, due_day)
    oldest_missing = missing[0] if missing else Month.of(local.date()).previous()
    refused_at = local - _d(44)
    refused_month = Month.of(refused_at.date()).previous()
    scenarios = [
        # Desktop app or camera problem ---------------------------------------------------
        Scenario(
            key="R1",
            enterprise="market",
            ago=_m(38),
            starts_at=fault_since + _m(12) if fault_since is not None else None,
            group="Desktop app or camera problem",
            title="Wet Section Entrance is not counting",
            description=(
                "Wet Section Entrance stopped counting visitors"
                + (
                    f" at {to_manila(fault_since):%I:%M %p}".replace(" 0", " ")
                    if fault_since
                    else ""
                )
                + ". The dashboard shows it as not counting."
            ),
            area="Wet section",
            camera="Wet Section Entrance",
            steps=(
                Step("sender", "send"),
                Step("mark", "start", _m(9)),
                Step("mark", "reply", _m(4), "Looking into it"),
                Step("admin", "note", _m(6), "Send someone on site"),
            ),
            it_mark="unread",
            admin_mark="read",
            tags=frozenset({"camera", "open"}),
        ),
        Scenario(
            key="R2",
            enterprise="pacita",
            ago=_d(24) + _h(3),
            group="Desktop app or camera problem",
            title="North Wing Entrance keeps disconnecting",
            description=(
                "Since the power interruption on Saturday the North Wing Entrance camera connects "
                "for a few minutes and then shows Reconnecting. The other two entrances are fine. "
                "Photos of the dashboard and the camera view are attached."
            ),
            area="North wing",
            camera="North Wing Entrance",
            photos=(
                ("no_signal", "north-wing-dashboard.png"),
                ("camera_view", "north-wing-view.png"),
            ),
            steps=(
                Step("sender", "send"),
                Step("it", "reply", _h(1), "Check the cable"),
                Step(
                    "sender",
                    "reply",
                    _h(2),
                    "The cable is fine and the camera light is on. It still keeps reconnecting.",
                ),
                Step(
                    "it",
                    "reply",
                    _h(18),
                    "After the brownout the router gave the camera a new IP address (10.10.1.37 "
                    "instead of 10.10.1.22). Please open Cameras > North Wing Entrance > Edit and "
                    "enter the new address. We will reserve 10.10.1.22 on the router this week.",
                ),
                Step(
                    "sender",
                    "reply",
                    _h(1),
                    "Updated the address. It is counting again, thank you.",
                ),
                Step("it", "resolve", _m(30)),
            ),
            tags=frozenset({"camera", "attachments"}),
        ),
        Scenario(
            key="R3",
            enterprise="riverside",
            ago=_d(41) + _h(5),
            group="Desktop app or camera problem",
            title="Court Area counts look too high",
            description=(
                "Court Area showed more than 400 people on Saturday during the inter-barangay "
                "games, but the bleachers only hold about 250. Is the camera counting the "
                "spectators twice?"
            ),
            area="Basketball court",
            camera="Court Area",
            steps=(
                Step("sender", "send"),
                Step("joanna", "start", _h(2)),
                Step(
                    "joanna",
                    "reply",
                    _h(1),
                    "The counting area also covered the walkway behind the bleachers, so people "
                    "walking past were counted. We redrew the area to the court and bleachers only. "
                    "Please check the counts this weekend.",
                ),
                Step("sender", "reply", _d(4), "Saturday looks right now. Thank you."),
                Step("joanna", "resolve", _h(2)),
            ),
            tags=frozenset({"camera"}),
        ),
        Scenario(
            key="R4",
            enterprise="hallow",
            ago=_d(61) + _h(4),
            group="Desktop app or camera problem",
            title="Desktop app says local data needs a reset",
            description=(
                "After Windows restarted for updates, TANAW opened with the message that local "
                "data needs a reset. We have not sent the report for this month yet. Will a reset "
                "delete our counts?"
            ),
            area="Clubhouse office computer",
            steps=(
                Step("sender", "send"),
                Step("mark", "reply", _h(1), "Restart the app"),
                Step("sender", "reply", _h(1), "Restarted twice, the same message shows."),
                Step(
                    "mark",
                    "reply",
                    _h(3),
                    "Please do not reset yet. We connected remotely: the update interrupted a "
                    "save, and the local data has been repaired from this computer's backup. Your "
                    "counts are all there. TANAW opens normally now.",
                ),
                Step("mark", "resolve", _m(20)),
            ),
            tags=frozenset({"desktop"}),
        ),
        Scenario(
            key="R5",
            enterprise="tricias",
            ago=_d(3) + _h(2),
            group="Desktop app or camera problem",
            title="Desktop app asks to install an update",
            description=(
                "The front counter computer shows that a new TANAW version is available. The "
                "computer has no administrator password with us, so we cannot install it. Can "
                "someone help?"
            ),
            area="Front counter computer",
            steps=(
                Step("sender", "send"),
                Step("mark", "start", _h(16)),
                Step(
                    "mark",
                    "reply",
                    _m(10),
                    "Looking into it. We will install it on site on our next visit to Nueva, "
                    "before your opening time. TANAW keeps counting until then.",
                ),
            ),
            tags=frozenset({"desktop", "open"}),
        ),
        Scenario(
            key="R6",
            enterprise="riverside",
            ago=_d(11) + _h(6),
            group="Other",
            title="Lobby Entrance shows twice on the dashboard",
            description=(
                "The dashboard lists Lobby Entrance two times since yesterday. One of them has no "
                "counts. Did we add it twice by mistake?"
            ),
            area="Front desk",
            steps=(
                Step("sender", "send"),
                Step("joanna", "move", _h(2), value="Desktop app or camera problem"),
                Step(
                    "joanna",
                    "reply",
                    _m(15),
                    "Yes, the camera was added a second time with the same address. We removed the "
                    "empty copy; your counts are on the original one.",
                ),
                Step("joanna", "resolve", _m(30)),
            ),
            tags=frozenset({"moved"}),
        ),
        # Report problem --------------------------------------------------------------------
        Scenario(
            key="R7",
            enterprise=DESKTOP_ENTERPRISE.key,
            ago=_d(6) + _h(5),
            group="Report problem",
            title=f"Cannot send the {oldest_missing.period} report",
            description=(
                f"We are trying to send the {oldest_missing.period} report from the desktop app. "
                "The Reports page keeps saying it is still connecting to your establishment's "
                "account, and the Send button stays disabled."
            ),
            area="Shrine office",
            steps=(
                Step("sender", "send"),
                Step("it", "reply", _h(20), "Restart the app"),
                Step("sender", "reply", _d(2), "Still the same after restarting."),
            ),
            it_mark="updated",
            admin_mark="updated",
            tags=frozenset({"report", "open", "desktop-enterprise"}),
        ),
        Scenario(
            key="R8",
            enterprise="apostol",
            ago=_d(44),
            starts_at=refused_at,
            group="Report problem",
            title=f"TANAW did not accept the {refused_month.period} report",
            description=(
                f"TANAW did not accept the {refused_month.period} report sent from this "
                "establishment's desktop app. "
                f"Reporting period: {refused_month.period} "
                f"Message from TANAW: {duplicate_report_period_message(refused_month.period)} "
                "Please help us send this report."
            ),
            steps=(
                Step("sender", "send"),
                Step(
                    "it",
                    "reply",
                    _h(3),
                    f"Your {refused_month.period} report was already received earlier this month, "
                    "so the second copy was not needed. You can see it under Reports > History. "
                    "Nothing else to do.",
                ),
                Step("sender", "reply", _h(2), "We see it now. Thank you."),
                Step("it", "resolve", _m(20)),
            ),
            tags=frozenset({"report"}),
        ),
        Scenario(
            key="R9",
            enterprise="sampaguita",
            ago=_d(19),
            group="Report problem",
            title="Count for one Saturday looks low",
            description=(
                "The visitor count for last Saturday is much lower than our ticket sales for the "
                "picnic grove. Can you check if the Park Gate camera missed people?"
            ),
            area="Picnic grove",
            steps=(
                Step("sender", "send"),
                Step(
                    "joanna",
                    "reply",
                    _h(4),
                    "Heavy rain that afternoon kept the Park Gate view blurry for about two hours, "
                    "which lowers the count. The camera is clear again.",
                ),
                Step("joanna", "resolve", _m(15)),
                Step(
                    "sender",
                    "reopen",
                    _d(5),
                ),
                Step(
                    "sender",
                    "reply",
                    _m(3),
                    "The monthly total still looks low compared with our tickets. Could the "
                    "Picnic Grove camera be missing people too?",
                ),
            ),
            it_mark="updated",
            tags=frozenset({"report", "reopened", "open"}),
        ),
        # Other -----------------------------------------------------------------------------
        Scenario(
            key="R10",
            enterprise="hallow",
            ago=_d(33),
            group="Other",
            title="Update our DOT attraction category",
            description=(
                "Our registration lists us under sports and recreation, but the DOT accreditation "
                "we received lists us as a golf course. The Profile page says to contact IT to "
                "update registration details."
            ),
            steps=(
                Step("sender", "send"),
                Step("cristina", "note", _h(2), "Check remotely first"),
                Step(
                    "mark",
                    "reply",
                    _h(3),
                    "Golf courses are part of the sports and recreation category in the DOT "
                    "classification TANAW uses, so your registration is already correct. We added "
                    "the accreditation note to your account.",
                ),
                Step("mark", "update_enterprise", _m(5)),
                Step("mark", "resolve", _m(5)),
            ),
            tags=frozenset({"other"}),
        ),
        Scenario(
            key="R11",
            enterprise="pacita",
            ago=_h(15),
            group="Other",
            title="Can we add a second computer for the North Wing office?",
            description=(
                "Our North Wing admin office would like to watch the counts too. Can TANAW run on "
                "a second computer with the same account, or do we need another account?"
            ),
            area="North wing admin office",
            steps=(Step("sender", "send"),),
            it_mark="unread",
            admin_mark="unread",
            tags=frozenset({"other", "open", "not-picked-up"}),
        ),
        Scenario(
            key="R12",
            enterprise="pilgrim",
            ago=_d(26),
            group="Other",
            title="Holy Week opening hours",
            description=(
                "During Holy Week the church stays open until 10 PM for the Visita Iglesia. How do "
                "we tell TANAW so the late visitors are counted?"
            ),
            steps=(
                Step("sender", "send"),
                Step(
                    "it",
                    "reply",
                    _h(2),
                    "You can change this yourselves: open Profile > Opening hours on the desktop "
                    "app and set the new closing time for those days. TANAW counts whenever the "
                    "cameras are running.",
                ),
                Step("sender", "reply", _h(4), "Done, thank you."),
                Step("it", "resolve", _m(30)),
            ),
            tags=frozenset({"other"}),
        ),
        # Sign-in help ----------------------------------------------------------------------
        Scenario(
            key="R13",
            enterprise="tricias",
            ago=_d(2) + _h(9),
            group="Sign-in help",
            requester_name="Kenneth Delicano",
            requester_email="reservations@triciasbar.example",
            matched="tricias",
            description=(
                "Our night manager typed the wrong password a few times and now TANAW says the "
                "account is locked. We need to open the app before the dinner crowd. Please help."
            ),
            steps=(
                Step("sender", "locked"),
                Step("sender", "sign_in", _m(6)),
                Step("mark", "reset_sent", _h(9)),
                Step(
                    "mark",
                    "reply",
                    _m(2),
                    "We sent a password reset email to reservations@triciasbar.example. The code "
                    "works for 10 minutes.",
                ),
                Step("sender", "reset_done", _m(7)),
                Step("mark", "resolve", _m(20)),
            ),
            tags=frozenset({"sign-in", "linked"}),
        ),
        Scenario(
            key="R14",
            enterprise=CUYAB,
            ago=_h(30),
            group="Sign-in help",
            requester_name="Leonora Dizon",
            requester_email="info@cuyabriverecopark.example",
            matched=None,
            description=(
                "We were told our TANAW account for Cuyab River Eco Park was created this week, "
                "but the activation email never came. We checked the spam folder too."
            ),
            steps=(
                Step("sender", "sign_in"),
                Step("mark", "fix_email", _h(2)),
                Step(
                    "mark",
                    "reply",
                    _m(3),
                    "The address on your account had a typo (cuyabriverecopak). We corrected it and "
                    "sent a new activation email to info@cuyabriverecopark.example. The link works "
                    "for 24 hours.",
                ),
                Step("mark", "resolve", _m(10)),
            ),
            tags=frozenset({"sign-in", "unlinked"}),
        ),
        Scenario(
            key="R15",
            enterprise=None,
            ago=_h(5),
            group="Sign-in help",
            requester_name="Rowena Pascual",
            requester_email="rowena.pascual@lagunabayresort.example",
            matched=None,
            description=(
                "Good day. I manage Laguna Bay Resort in Barangay San Vicente. We would like our "
                "resort to be part of TANAW. How do we register, and who do we coordinate with?"
            ),
            steps=(Step("sender", "sign_in"),),
            it_mark="unread",
            admin_mark="unread",
            tags=frozenset({"sign-in", "unlinked", "open", "not-picked-up"}),
        ),
        Scenario(
            key="R16",
            enterprise=None,
            ago=_d(5) + _h(2),
            group="Sign-in help",
            requester_name="Angelica Ramos",
            requester_email="angelica.ramos@lgu-sanpedro.example",
            matched=ANGELICA,
            description=(
                "I asked for a password reset last night but the code never arrived, and now the "
                "reset page says the code expired. I am with the Staff Processing Division."
            ),
            steps=(
                Step("sender", "reset_expired"),
                Step("sender", "sign_in", _h(2)),
                Step("joanna", "reset_sent", _h(1)),
                Step(
                    "joanna",
                    "reply",
                    _m(2),
                    "We sent you a new password reset email. The earlier one could not be "
                    "delivered in time because the email service was busy.",
                ),
                Step("sender", "reset_done", _m(6)),
                Step("joanna", "resolve", _m(15)),
            ),
            tags=frozenset({"sign-in", "lgu"}),
        ),
        # Account change --------------------------------------------------------------------
        Scenario(
            key="R17",
            enterprise="sampaguita",
            ago=_h(3),
            group="Account change",
            change_field="businessEmail",
            change_value="hello@sampaguitagardens.example",
            previous_value="gardens@sampaguitagardens.example",
            steps=(Step("sender", "ask_change"),),
            it_mark="unread",
            tags=frozenset({"account-change", "email-pending", "open", "not-picked-up"}),
        ),
        Scenario(
            key="R18",
            enterprise="riverside",
            ago=_h(6),
            group="Account change",
            change_field="businessEmail",
            change_value="admin@riversidesports.example",
            previous_value="frontdesk@riversidesports.example",
            steps=(Step("sender", "ask_change"), Step("sender", "verify", _h(1))),
            it_mark="updated",
            tags=frozenset({"account-change", "email-verified", "open", "not-picked-up"}),
        ),
        Scenario(
            key="R19",
            enterprise=DESKTOP_ENTERPRISE.key,
            ago=_d(2) + _h(1),
            group="Account change",
            change_field="contactNumber",
            change_value="+639178452210",
            previous_value=DESKTOP_ENTERPRISE.phone,
            steps=(Step("sender", "ask_change"),),
            tags=frozenset({"account-change", "contact", "open", "desktop-enterprise"}),
        ),
        Scenario(
            key="R20",
            enterprise="hallow",
            ago=_d(152),
            group="Account change",
            change_field="enterpriseName",
            change_value="Hallow Ridge Filipinas Golf Inc.",
            previous_value="Hallow Ridge Golf Club",
            steps=(Step("sender", "ask_change"), Step("mark", "approve", _h(20))),
            tags=frozenset({"account-change", "name", "approved"}),
        ),
        Scenario(
            key="R21",
            enterprise="pacita",
            ago=_d(31),
            group="Account change",
            change_field="contactNumber",
            change_value="+639285530112",
            previous_value="+639171110006",
            steps=(
                Step("sender", "ask_change"),
                Step("joanna", "decline", _h(22), "Number not reachable"),
            ),
            tags=frozenset({"account-change", "contact", "declined"}),
        ),
        Scenario(
            key="R22",
            enterprise="market",
            ago=_d(81),
            group="Account change",
            change_field="businessEmail",
            change_value="market.office@sanpedromarket.example",
            previous_value="palengke.sanpedro@sanpedromarket.example",
            steps=(
                Step("sender", "ask_change"),
                Step("sender", "verify", _m(25)),
                Step("mark", "approve", _h(4)),
            ),
            tags=frozenset({"account-change", "email", "approved"}),
        ),
    ]
    return scenarios


# Background history: short, resolved requests from 2024 on, drawn deterministically.
BACKGROUND_POOL: tuple[tuple[str, str, str, str | None, str, str], ...] = (
    # group, title, description, camera ("*" = one of the place's cameras), IT reply, sender reply
    (
        "Desktop app or camera problem",
        "{camera} is not counting",
        "{camera} stopped counting visitors this morning. The dashboard shows it as not counting.",
        "*",
        "The camera lost power after a brownout. Please check that its adapter is plugged in; it "
        "should start counting within a minute.",
        "It is counting again. Thank you.",
    ),
    (
        "Desktop app or camera problem",
        "{camera} keeps reconnecting",
        "{camera} keeps showing Reconnecting every few minutes since yesterday.",
        "*",
        "Check the cable",
        "We replaced the network cable and it is stable now.",
    ),
    (
        "Desktop app or camera problem",
        "Entry and exit counts look reversed",
        "Our entries are lower than exits every day this week on {camera}.",
        "*",
        "The entry and exit lines were swapped when the camera was moved. We switched them back; "
        "new counts are correct from now on.",
        "Counts look right today.",
    ),
    (
        "Desktop app or camera problem",
        "TANAW does not open after a power interruption",
        "After the power came back TANAW shows that the counting service is not responding.",
        None,
        "Restart the app",
        "It opened after restarting the computer.",
    ),
    (
        "Report problem",
        "Question about the visitors from other provinces",
        "Do we fill in visitors from other provinces only for days with tour groups, or every day?",
        None,
        "Every day with visitors, as best you can. Days left blank are counted as visitors from "
        "the city.",
        "Thank you, that helps.",
    ),
    (
        "Report problem",
        "Report sent with the wrong origins on one day",
        "We sent this month's report but noticed one day has the foreign visitors in the wrong "
        "column. Can it be corrected?",
        None,
        "We noted the correction for the LGU's consolidated report. Nothing else to do on your "
        "side.",
        "Thank you.",
    ),
    (
        "Other",
        "New staff member will use TANAW",
        "We have a new front desk staff member. Does she need her own account?",
        None,
        "The desktop app uses one account per establishment, so she can use the same computer. "
        "Please keep the password private.",
        "Understood.",
    ),
    (
        "Other",
        "Moving the desktop computer to another room",
        "We are moving the TANAW computer to the second floor office next week. Anything we "
        "should prepare?",
        None,
        "Keep it on the same network as the cameras. If the cameras stop connecting after the "
        "move, message us and we will check the addresses.",
        "Moved and everything works.",
    ),
)
BACKGROUND_PER_MONTH = (2, 4)
# The background stops this long before the run, so it never adds a current problem.
BACKGROUND_QUIET = timedelta(days=45)
