"""Write the IT side of the dataset: personnel, extra enterprises, requests and what they leave.

Runs inside the dataset's transaction, after the reports and check-ins. The scripts in
``it_scenarios`` are planned into real moments (LGU people act in office hours, nothing happens
after the run) and replayed in time order through ``ItRecorder``, so request codes follow the
order requests arrived and every notification and read mark ends where TANAW would leave it.
"""

import json
from dataclasses import dataclass, field
from datetime import datetime, time, timedelta
from typing import Any
from uuid import uuid4

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.features.accounts.models import (
    Account,
    AccountRole,
    AccountStatus,
    EnterpriseProfile,
    SystemConfiguration,
)
from app.features.accounts.opening_hours import OpeningHours
from app.features.accounts.service import (
    PENDING_CONTACT_NUMBER_CHANGE_KEY,
    PENDING_ENTERPRISE_NAME_CHANGE_KEY,
    generate_enterprise_id,
)
from app.features.auth.system_settings import (
    REPORT_DUE_DAY_SETTING_KEY,
    SYSTEM_SETTING_RULES,
    SystemSettingChange,
    describe_setting_value,
    describe_system_settings_change,
)
from app.features.mock_data.accounts import SYSTEM_SETTINGS_ID, MockDataError
from app.features.mock_data.calendar import (
    MANILA,
    open_intervals,
    to_manila,
)
from app.features.mock_data.catalog import ENTERPRISES, ENTERPRISES_BY_KEY, _hours
from app.features.mock_data.images import picture
from app.features.mock_data.it_people import (
    CUYAB,
    CUYAB_MISTYPED_EMAIL,
    ESTRELLA,
    EXTRA_ENTERPRISES,
    JOANNA,
    JOANNA_NEW_EMAIL,
    LGU_PEOPLE,
    LGU_PEOPLE_BY_KEY,
    MARK,
    ExtraEnterprise,
    LguPerson,
)
from app.features.mock_data.it_records import IT_ROLE_LABEL, ItRecorder
from app.features.mock_data.it_scenarios import (
    Scenario,
    Step,
    featured_scenarios,
)
from app.features.mock_data.it_timeline import (
    background_scenarios,
    last_office_moment,
    plan_times,
)
from app.features.mock_data.seeds import seeded_random
from app.features.requests.models import Request, RequestRead

EXTRA_HOURS = {
    CUYAB: _hours(default="07:00-17:00"),
    ESTRELLA: _hours(
        default="closed", friday="10:00-22:00", saturday="10:00-22:00", sunday="10:00-22:00"
    ),
}
SETTINGS_CHANGED_DAYS_AGO = 20


@dataclass
class ItResult:
    lgu_account_ids: list[str]
    extra_enterprise_ids: list[str]
    request_ids: list[str]
    outbox_ids: list[str]
    token_ids: list[str]
    email_change_ids: list[str]
    closure_ids: list[str]
    notification_ids: list[str]
    activity_log_ids: list[str]
    settings_restore: dict[str, Any] | None
    summary: dict[str, Any] = field(default_factory=dict)


# People ------------------------------------------------------------------------------------


async def development_account(db: AsyncSession, role: AccountRole) -> Account:
    account = await db.scalar(
        select(Account)
        .where(
            Account.role == role,
            Account.status == AccountStatus.ACTIVE,
            Account.activated_at.is_not(None),
            Account.is_protected_system_account.is_(False),
        )
        .order_by(Account.created_at.asc(), Account.id.asc())
        .limit(1)
    )
    if account is None:
        raise MockDataError(
            f"No active {role.value} account exists. Set TANAW_SEED_DEVELOPMENT_ACCOUNTS=true in "
            ".env, restart the backend so the development accounts are created, then run again."
        )
    return account


def lgu_account(person: LguPerson, created: datetime, password_hash: str) -> Account:
    activated = created + timedelta(hours=3) if person.state in {"active", "deactivated"} else None
    return Account(
        id=str(uuid4()),
        email=person.email,
        phone=person.phone,
        first_name=person.first_name,
        last_name=person.last_name,
        password_hash=password_hash,
        role=person.role,
        display_name=person.display_name,
        title=person.title,
        status=AccountStatus.ACTIVE,
        is_protected_system_account=False,
        activated_at=activated,
        password_changed_at=activated,
        failed_login_attempts=0,
        created_at=created,
        updated_at=activated or created,
    )


async def extra_enterprise_account(
    db: AsyncSession, spec: ExtraEnterprise, created: datetime, password_hash: str
) -> Account:
    hours: OpeningHours = EXTRA_HOURS[spec.key]
    activated = created + timedelta(days=1) if spec.state == "deactivated" else None
    return Account(
        id=str(uuid4()),
        email=CUYAB_MISTYPED_EMAIL if spec.key == CUYAB else spec.email,
        phone=spec.phone,
        password_hash=password_hash,
        role=AccountRole.ENTERPRISE,
        display_name=spec.name,
        title="Enterprise Account",
        status=AccountStatus.ACTIVE,
        is_protected_system_account=False,
        activated_at=activated,
        password_changed_at=activated,
        failed_login_attempts=0,
        created_at=created,
        updated_at=activated or created,
        enterprise_profile=EnterpriseProfile(
            enterprise_id=await generate_enterprise_id(db, spec.name),
            enterprise_name=spec.name,
            attraction_code=spec.attraction_code,
            attraction_description=spec.attraction_description,
            manager_name=spec.manager,
            barangay=spec.barangay,
            address=spec.address,
            latitude=spec.latitude,
            longitude=spec.longitude,
            location_updated_at=created,
            building_capacity=spec.capacity,
            gateway_status="Not Linked",
            opening_hours_json=hours.model_dump_json(),
            created_at=created,
            updated_at=activated or created,
        ),
    )


# The whole IT side ------------------------------------------------------------------------


class ItDataset:
    def __init__(
        self,
        db: AsyncSession,
        *,
        now: datetime,
        log_cutoff: datetime,
        enterprises: dict[str, Account],
        password_hash: str,
        due_day: int,
        fault_since: datetime | None,
    ) -> None:
        self.db = db
        self.now = to_manila(now)
        self.log_cutoff = log_cutoff
        self.enterprises = dict(enterprises)
        self.password_hash = password_hash
        self.due_day = due_day
        self.fault_since = fault_since
        self.people: dict[str, Account] = {}
        self.requests: dict[str, Request] = {}
        self.step_times: dict[str, list[datetime]] = {}
        self.by_id: dict[str, Account] = {}

    def actor(self, who: str, scenario: Scenario) -> Account | None:
        if who == "it":
            return self.dev_it
        if who == "admin":
            return self.dev_admin
        if who in self.people:
            return self.people[who]
        if who == "sender":
            if scenario.matched is not None:
                return self.people.get(scenario.matched) or self.enterprises.get(scenario.matched)
            return self.enterprises.get(scenario.enterprise or "")
        return None

    async def write(self) -> ItResult:
        db = self.db
        self.dev_it = await development_account(db, AccountRole.IT)
        self.dev_admin = await development_account(db, AccountRole.ADMIN)
        await self._create_people()
        recipients = list(
            await db.scalars(
                select(Account).where(
                    Account.role == AccountRole.IT,
                    Account.status == AccountStatus.ACTIVE,
                    Account.activated_at.is_not(None),
                )
            )
        )
        versions = {
            account.id: spec.app_version
            for key, account in self.enterprises.items()
            if (spec := ENTERPRISES_BY_KEY.get(key)) is not None and spec.app_version
        }
        self.recorder = ItRecorder(
            db,
            now=self.now,
            log_cutoff=self.log_cutoff,
            it_recipients=recipients,
            app_versions={key: value for key, value in versions.items() if value},
        )
        self.by_id = {account.id: account for account in self.enterprises.values()}
        self.by_id.update({account.id: account for account in self.people.values()})
        self._account_events()
        scenarios = featured_scenarios(self.now, due_day=self.due_day, fault_since=self.fault_since)
        scenarios += background_scenarios(self.now)
        timeline: list[tuple[datetime, int, int, Scenario, Step]] = []
        for order, scenario in enumerate(scenarios):
            for index, (moment, step) in enumerate(plan_times(scenario, self.now)):
                timeline.append((moment, order, index, scenario, step))
        timeline.sort(key=lambda item: (item[0], item[1], item[2]))
        for moment, _order, _index, scenario, step in timeline:
            await self._run(scenario, step, moment)
            self.step_times.setdefault(scenario.key, []).append(moment)
        self._desktop_sign_ins()
        self._finish_marks(scenarios)
        settings_restore = await self._settings_last_changed()
        written = self.recorder.written
        db.add_all(written.tokens)
        db.add_all(written.email_changes)
        await db.flush()
        db.add_all(written.requests)
        await db.flush()
        db.add_all(written.messages)
        db.add_all(written.closures)
        db.add_all(written.outbox)
        db.add_all(written.notifications)
        db.add_all(written.logs)
        await db.flush()
        await self._write_reads()
        return ItResult(
            lgu_account_ids=[account.id for account in self.people.values()],
            extra_enterprise_ids=[self.enterprises[spec.key].id for spec in EXTRA_ENTERPRISES],
            request_ids=[request.id for request in written.requests],
            outbox_ids=[row.id for row in written.outbox],
            token_ids=[token.id for token in written.tokens],
            email_change_ids=[change.id for change in written.email_changes],
            closure_ids=[closure.id for closure in written.closures],
            notification_ids=[entry.id for entry in written.notifications],
            activity_log_ids=[row.id for row in written.logs],
            settings_restore=settings_restore,
            summary=self._summary(),
        )

    async def _create_people(self) -> None:
        for person in LGU_PEOPLE:
            if person.created_at is not None:
                created = person.created_at
            elif person.state == "invited":
                created = last_office_moment(self.now, timedelta(minutes=40))
            else:
                created = last_office_moment(self.now, timedelta(days=9))
            account = lgu_account(person, created, self.password_hash)
            if person.state == "deactivated":
                left = last_office_moment(self.now, timedelta(days=60))
                account.status = AccountStatus.INACTIVE
                account.deactivated_at = left
                account.deactivated_by_name = LGU_PEOPLE_BY_KEY[MARK].display_name
                account.updated_at = left
            self.people[person.key] = account
        for spec in EXTRA_ENTERPRISES:
            if spec.key == CUYAB:
                created = last_office_moment(self.now, timedelta(days=3))
            else:
                created = datetime(2025, 2, 17, 10, 15, tzinfo=MANILA)
            account = await extra_enterprise_account(self.db, spec, created, self.password_hash)
            if spec.state == "deactivated":
                closed = last_office_moment(self.now, timedelta(days=45))
                account.status = AccountStatus.INACTIVE
                account.deactivated_at = closed
                account.deactivated_by_name = LGU_PEOPLE_BY_KEY[MARK].display_name
                account.updated_at = closed
            self.enterprises[spec.key] = account
            self.db.add(account)
            await self.db.flush()
        self.db.add_all(self.people.values())
        await self.db.flush()

    def _account_events(self) -> None:
        """What IT did to the accounts outside requests: invitations, a departure, closures."""
        recorder = self.recorder
        mark = self.people[MARK]
        for person in LGU_PEOPLE:
            account = self.people[person.key]
            creator = self.people.get(person.created_by or "")
            if person.state in {"invited", "invitation_expired"} and creator is not None:
                recorder.create_lgu_account(account, creator, account.created_at)
            if person.state == "deactivated" and account.deactivated_at is not None:
                recorder.account_status(account, mark, account.deactivated_at, active=False)
        cuyab = self.enterprises[CUYAB]
        recorder.create_enterprise_account(
            cuyab, mark, cuyab.created_at, recipient=CUYAB_MISTYPED_EMAIL
        )
        estrella = self.enterprises[ESTRELLA]
        if estrella.deactivated_at is not None:
            recorder.account_status(estrella, mark, estrella.deactivated_at, active=False)
        # Joanna asked to move to a new address; Mark changed it, so another IT account approves.
        joanna = self.people[JOANNA]
        asked = last_office_moment(self.now, timedelta(hours=5))
        change = recorder.email_change(
            joanna, asked, old_email=joanna.email, new_email=JOANNA_NEW_EMAIL, requested_by=mark
        )
        verified = asked + timedelta(minutes=35)
        if verified <= self.now:
            recorder.verify_email(change, joanna, verified, None)
        # Closures: the golf club's typhoon days, and the gardens' renovation next week.
        hallow = self.enterprises["hallow"]
        for first, last, reason in ENTERPRISES_BY_KEY["hallow"].closures:
            noted = datetime.combine(first - timedelta(days=1), time(19, 20), MANILA)
            recorder.closure(
                hallow, noted, first=first, last=last, reason=reason, created_by=hallow
            )
        gardens = self.enterprises["sampaguita"]
        noted = last_office_moment(self.now, timedelta(days=2))
        first = self.now.date() + timedelta(days=7 + (7 - self.now.weekday()) % 7)
        recorder.closure(
            gardens,
            noted,
            first=first,
            last=first + timedelta(days=2),
            reason="Garden renovation",
            created_by=gardens,
        )

    async def _run(self, scenario: Scenario, step: Step, at: datetime) -> None:
        recorder = self.recorder
        actor = self.actor(step.who, scenario)
        request = self.requests.get(scenario.key)
        enterprise = self.enterprises.get(scenario.enterprise or "")
        if step.action == "send":
            assert enterprise is not None
            photos = [
                picture(kind, f"{scenario.key}:{name}", name)  # type: ignore[arg-type]
                for kind, name in scenario.photos
            ]
            self.requests[scenario.key] = await recorder.send(
                enterprise,
                at,
                group=scenario.group,
                title=scenario.title,
                description=scenario.description,
                area=scenario.area,
                camera=scenario.camera,
                photos=photos,
            )
        elif step.action == "sign_in":
            self.requests[scenario.key] = await recorder.sign_in_help(
                at,
                name=scenario.requester_name or "",
                email=scenario.requester_email or "",
                message=scenario.description,
                matched=actor if scenario.matched is not None else None,
            )
        elif step.action == "ask_change":
            await self._ask_change(scenario, at)
        elif step.action == "verify":
            assert request is not None and enterprise is not None
            change = next(
                item
                for item in recorder.written.email_changes
                if item.id == request.email_change_request_id
            )
            recorder.verify_email(change, enterprise, at, request)
        elif step.action in {"approve", "decline"}:
            await self._decide(scenario, step, at)
        elif step.action == "locked":
            assert actor is not None
            recorder.locked(actor, at, attempts=3, minutes=5)
        elif step.action == "reset_expired":
            assert actor is not None
            recorder.password_reset_email(
                actor, at, outcome="expired" if recorder.provider == "brevo" else "delivered"
            )
        elif step.action == "reset_sent":
            target = self.actor("sender", scenario)
            assert actor is not None and target is not None
            recorder.send_password_reset(target, actor, at)
        elif step.action == "reset_done":
            assert actor is not None
            recorder.password_was_reset(actor, at)
        elif step.action == "fix_email":
            cuyab = self.enterprises[CUYAB]
            assert actor is not None
            cuyab.email = EXTRA_ENTERPRISES[0].email
            cuyab.updated_at = at
            recorder.update_enterprise_account(cuyab, actor, at)
            recorder.activation(cuyab, at)
        elif step.action == "update_enterprise":
            assert actor is not None and enterprise is not None
            recorder.update_enterprise_account(enterprise, actor, at)
        else:
            assert request is not None and actor is not None, (scenario.key, step.action)
            if step.action == "reply":
                recorder.reply(request, actor, step.text or "", at, self.by_id)
            elif step.action == "start":
                recorder.start(request, actor, at)
            elif step.action == "note":
                recorder.note(request, actor, step.text or "", at)
            elif step.action == "resolve":
                recorder.resolve(request, actor, at, self.by_id)
            elif step.action == "reopen":
                recorder.reopen(request, actor, at)
            elif step.action == "move":
                recorder.move(request, actor, step.value or scenario.group, at)
            else:
                raise ValueError(f"Unknown step {step.action} in {scenario.key}.")

    async def _ask_change(self, scenario: Scenario, at: datetime) -> None:
        enterprise = self.enterprises[scenario.enterprise or ""]
        profile = enterprise.enterprise_profile
        assert profile is not None
        field_name = scenario.change_field or ""
        value = scenario.change_value or ""
        change = None
        if field_name == "enterpriseName" and scenario.previous_value:
            enterprise.display_name = scenario.previous_value
            profile.enterprise_name = scenario.previous_value
        if field_name == "businessEmail":
            if scenario.previous_value:
                enterprise.email = scenario.previous_value
            change = self.recorder.email_change(
                enterprise, at, old_email=enterprise.email, new_email=value, requested_by=enterprise
            )
        self.requests[scenario.key] = await self.recorder.ask_account_change(
            enterprise, at, field_name=field_name, value=value, email_request=change
        )

    async def _decide(self, scenario: Scenario, step: Step, at: datetime) -> None:
        request = self.requests[scenario.key]
        enterprise = self.enterprises[scenario.enterprise or ""]
        it = self.actor(step.who, scenario)
        assert it is not None
        approve = step.action == "approve"
        field_name = scenario.change_field or ""
        change = next(
            (
                item
                for item in self.recorder.written.email_changes
                if item.id == request.email_change_request_id
            ),
            None,
        )
        if step.text:
            self.recorder.reply(request, it, step.text, at, self.by_id)
            at = at + timedelta(minutes=2)
        if approve and field_name == "enterpriseName":
            enterprise.display_name = scenario.change_value or enterprise.display_name
            if enterprise.enterprise_profile is not None:
                enterprise.enterprise_profile.enterprise_name = enterprise.display_name
        if approve and field_name == "businessEmail" and change is not None:
            enterprise.email = change.requested_email
            enterprise.token_invalid_before = at
        if approve and field_name == "contactNumber":
            enterprise.phone = scenario.change_value
        self.recorder.decide_account_change(
            request,
            enterprise,
            it,
            at,
            approve=approve,
            previous_value=scenario.previous_value,
            change=change,
        )

    def _desktop_sign_ins(self) -> None:
        """Each reporting place signs in to its desktop app every week or so."""
        for spec in ENTERPRISES:
            account = self.enterprises[spec.key]
            rng = seeded_random(spec.key, "desktop-sign-in")
            day = self.now.date() - timedelta(days=rng.randint(28, 34))
            while day <= self.now.date():
                intervals = open_intervals(spec, day)
                if intervals:
                    begin = intervals[0][0] + timedelta(minutes=rng.randint(3, 40))
                    if begin <= self.now:
                        self.recorder.login(account, begin + timedelta(minutes=25))
                day += timedelta(days=rng.randint(6, 12))
        # Open account changes keep the asked-for value on the account until IT decides.
        for request in self.requests.values():
            if request.status != "In Progress" or request.change_field not in {
                "contactNumber",
                "enterpriseName",
            }:
                continue
            holder = self.by_id.get(request.enterprise_profile_id or "")
            if holder is None:
                continue
            key = (
                PENDING_CONTACT_NUMBER_CHANGE_KEY
                if request.change_field == "contactNumber"
                else PENDING_ENTERPRISE_NAME_CHANGE_KEY
            )
            preferences = json.loads(holder.preferences_json or "{}")
            value_key = "phone" if request.change_field == "contactNumber" else "name"
            preferences[key] = {
                value_key: request.change_value,
                "requestedAt": request.created_at.isoformat(),
            }
            holder.preferences_json = json.dumps(preferences)

    def _finish_marks(self, scenarios: list[Scenario]) -> None:
        """Read marks and bell states: what each account has opened by now."""
        recorder = self.recorder
        reads = recorder.written.reads
        for scenario in scenarios:
            request = self.requests.get(scenario.key)
            if request is None:
                continue
            times = self.step_times.get(scenario.key, [])
            for account, mark in (
                (self.dev_it, scenario.it_mark),
                (self.dev_admin, scenario.admin_mark),
            ):
                key = (account.id, request.id)
                if mark == "unread":
                    reads.pop(key, None)
                elif mark == "updated" and len(times) >= 2:
                    # Opened between the last two steps, so the last one shows as Updated.
                    reads[key] = times[-2] + (times[-1] - times[-2]) / 2
                else:
                    reads[key] = min(request.updated_at + timedelta(minutes=8), self.now)
        recent = self.now - timedelta(days=2)
        for (
            recipient_id,
            source_type,
            source_id,
        ), entry in recorder.written.role_notifications.items():
            if entry.read_at is not None:
                continue
            seen = reads.get((recipient_id, source_id)) if source_type == "request" else None
            if seen is not None and seen >= entry.created_at:
                entry.read_at = seen
            elif recipient_id != self.dev_it.id and entry.created_at < recent:
                entry.read_at = entry.created_at + timedelta(hours=3)
        for notification in recorder.written.user_notifications:
            if notification.read_at is None and notification.created_at < recent:
                notification.read_at = notification.created_at + timedelta(hours=2)

    async def _write_reads(self) -> None:
        rows = [
            RequestRead(account_id=account_id, request_id=request_id, read_at=read_at)
            for (account_id, request_id), read_at in self.recorder.written.reads.items()
        ]
        self.db.add_all(rows)
        await self.db.flush()

    async def _settings_last_changed(self) -> dict[str, Any] | None:
        """Show who last changed the settings, without changing any value."""
        record = await self.db.get(SystemConfiguration, SYSTEM_SETTINGS_ID)
        if record is None or record.updated_by:
            return None
        restore = {
            "updatedBy": record.updated_by,
            "updatedAt": record.updated_at.isoformat() if record.updated_at else None,
        }
        mark = self.people[MARK]
        at = last_office_moment(self.now, timedelta(days=SETTINGS_CHANGED_DAYS_AGO))
        values = json.loads(record.values_json or "{}")
        change = SystemSettingChange(
            key=REPORT_DUE_DAY_SETTING_KEY,
            label=SYSTEM_SETTING_RULES[REPORT_DUE_DAY_SETTING_KEY].label,
            previous=None,
            value=values.get(REPORT_DUE_DAY_SETTING_KEY, self.due_day),
        )
        record.updated_by = mark.display_name
        record.updated_at = at
        self.recorder.log(
            at,
            actor_account=mark,
            actor=mark.display_name,
            actor_role=IT_ROLE_LABEL,
            group="Settings & Maintenance",
            severity="Success",
            action="Update System Settings",
            target="TANAW Configuration",
            summary=describe_system_settings_change(mark.display_name, [change]),
            source_id=record.id,
            it_detail=(
                f"{change.key}: {describe_setting_value(change.previous)}"
                f" → {describe_setting_value(change.value)}"
            ),
            metadata={"changedKeys": change.key},
        )
        return restore

    def _summary(self) -> dict[str, Any]:
        written = self.recorder.written
        groups: dict[str, int] = {}
        for request in written.requests:
            groups[request.request_group] = groups.get(request.request_group, 0) + 1
        open_requests = [request for request in written.requests if request.status == "In Progress"]
        return {
            "requests": len(written.requests),
            "requestGroups": groups,
            "openRequests": len(open_requests),
            "notPickedUp": sum(
                1 for request in open_requests if request.handled_by_account_id is None
            ),
            "lguAccounts": {person.display_name: person.state for person in LGU_PEOPLE},
            "lguPassword": "same as the enterprise accounts",
            "emails": len(written.outbox),
        }


async def write_it_data(
    db: AsyncSession,
    *,
    now: datetime,
    log_cutoff: datetime,
    enterprises: dict[str, Account],
    password_hash: str,
    due_day: int,
    fault_since: datetime | None,
) -> ItResult:
    return await ItDataset(
        db,
        now=now,
        log_cutoff=log_cutoff,
        enterprises=enterprises,
        password_hash=password_hash,
        due_day=due_day,
        fault_since=fault_since,
    ).write()
