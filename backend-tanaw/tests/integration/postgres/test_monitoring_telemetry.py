from collections.abc import AsyncIterator
from datetime import UTC, date, datetime, timedelta
from uuid import uuid4

import pytest
import pytest_asyncio
from sqlalchemy import delete, event, func, select, text
from sqlalchemy.orm import selectinload

from app.features.accounts.models import (
    Account,
    AccountRole,
    AccountStatus,
    EnterpriseProfile,
)
from app.features.maintenance.retention import _delete_telemetry_snapshots
from app.features.monitoring import alerts as alerts_module
from app.features.monitoring.alerts import load_matching_visitor_baseline
from app.features.monitoring.models import EnterpriseTelemetrySnapshot
from app.features.monitoring.router import ingest_desktop_telemetry, list_map_enterprises
from app.features.monitoring.schemas import DesktopTelemetryIngest
from app.features.monitoring.telemetry import ingest_telemetry, list_latest_telemetry
from app.features.monitoring.visitor_insights import get_visitor_insights
from app.features.monitoring.visitor_ranking import get_visitor_ranking
from app.features.realtime.models import RealtimeOutbox
from app.features.reporting.models import EnterpriseReportSubmission
from tests.support.postgres import PostgresRuntime, open_postgres_runtime

TEST_PREFIX = "tanaw-f08-pg-"
TEST_EMAIL_PATTERN = f"{TEST_PREFIX}%@example.com"


@pytest_asyncio.fixture
async def postgres_runtime() -> AsyncIterator[PostgresRuntime]:
    async with open_postgres_runtime(
        _clean_rows,
    ) as runtime:
        yield runtime


async def _clean_rows(runtime: PostgresRuntime) -> None:
    async with runtime.sessions() as db:
        account_ids = list(
            await db.scalars(select(Account.id).where(Account.email.like(TEST_EMAIL_PATTERN)))
        )
        if account_ids:
            await db.execute(
                delete(EnterpriseReportSubmission).where(
                    EnterpriseReportSubmission.enterprise_profile_id.in_(account_ids)
                )
            )
            await db.execute(
                delete(EnterpriseTelemetrySnapshot).where(
                    EnterpriseTelemetrySnapshot.enterprise_profile_id.in_(account_ids)
                )
            )
            await db.execute(delete(Account).where(Account.id.in_(account_ids)))
        await db.execute(
            delete(RealtimeOutbox).where(
                RealtimeOutbox.coalesce_key.like(f"telemetry:{TEST_PREFIX}%")
            )
        )
        await db.execute(
            delete(RealtimeOutbox).where(
                RealtimeOutbox.event_type.like("enterprise.%"),
                RealtimeOutbox.payload["account_id"].astext.like(f"{TEST_PREFIX}%"),
            )
        )
        await db.commit()


@pytest.mark.asyncio
async def test_ingestion_latest_lookup_and_enterprise_scope(
    postgres_runtime: PostgresRuntime,
) -> None:
    now = datetime.now(UTC)
    first = _enterprise("first")
    second = _enterprise("second")

    async with postgres_runtime.sessions() as db:
        db.add_all([first, second])
        await db.flush()

        ingested = await ingest_telemetry(
            db,
            first,
            _ingest_payload(captured_at=now - timedelta(minutes=2), occupancy=3),
        )
        persisted = await db.get(EnterpriseTelemetrySnapshot, ingested.id)
        assert persisted is not None
        assert persisted.current_occupancy == 3
        assert persisted.payload_json is not None

        shared_received_at = now + timedelta(minutes=1)
        first_latest_id = "ffffffff-ffff-ffff-ffff-fffffffffff1"
        db.add_all(
            [
                _snapshot(
                    first,
                    snapshot_id="00000000-0000-0000-0000-000000000001",
                    captured_at=now,
                    received_at=shared_received_at,
                    occupancy=8,
                ),
                _snapshot(
                    first,
                    snapshot_id=first_latest_id,
                    captured_at=now,
                    received_at=shared_received_at,
                    occupancy=9,
                ),
                _snapshot(
                    second,
                    snapshot_id="ffffffff-ffff-ffff-ffff-fffffffffff2",
                    captured_at=now,
                    received_at=now,
                    occupancy=4,
                ),
            ]
        )
        await db.commit()

    async with postgres_runtime.sessions() as db:
        enterprise_latest = await list_latest_telemetry(db, first)
        all_latest = await list_latest_telemetry(db, None)

        first_profile = first.enterprise_profile
        second_profile = second.enterprise_profile
        assert first_profile is not None
        assert second_profile is not None
        assert [(item.id, item.currentOccupancy) for item in enterprise_latest] == [
            (first_latest_id, 9)
        ]
        assert {item.enterpriseId: item.currentOccupancy for item in all_latest} == {
            first_profile.enterprise_id: 9,
            second_profile.enterprise_id: 4,
        }


@pytest.mark.asyncio
async def test_telemetry_without_measured_movements_reaches_the_map_and_visitor_history(
    postgres_runtime: PostgresRuntime,
) -> None:
    now = datetime.now(UTC)
    captured_at = now.replace(minute=0, second=0, microsecond=0) - timedelta(minutes=10)
    enterprise = _enterprise("no-movement")
    async with postgres_runtime.sessions() as db:
        db.add(enterprise)
        await db.flush()

        await ingest_desktop_telemetry(
            DesktopTelemetryIngest.model_validate(
                {"capturedAt": captured_at - timedelta(days=7), "metrics": {"uniqueCount": 7}}
            ),
            enterprise,
            db,
        )
        await db.commit()

        for minute, occupancy, unique in [(0, 4, 11), (1, None, None), (2, 0, 9)]:
            payload = DesktopTelemetryIngest.model_validate(
                {
                    "capturedAt": captured_at + timedelta(minutes=minute),
                    "metrics": {"currentOccupancy": occupancy, "uniqueCount": unique},
                    "session": {"running": True, "status": "running"},
                    "monitoring": {
                        "status": "running",
                        "configuredCameraCount": 1,
                        "activeCameraCount": 1,
                        "healthyCameraCount": 1,
                        "cameras": [
                            {
                                "cameraId": 1,
                                "cameraName": "Plaza",
                                "status": "running",
                                "running": True,
                            }
                        ],
                    },
                }
            )
            snapshot = await ingest_desktop_telemetry(payload, enterprise, db)
            assert snapshot.entries is None and snapshot.exits is None
            await db.commit()

        (map_entry,) = await list_map_enterprises(enterprise, db)
        assert map_entry.totalLiveOccupancy == 0
        assert map_entry.estimatedUniqueCount == 9
        assert map_entry.monitoringStatus == "Fully Monitoring"
        assert map_entry.cameraMonitoring is not None
        assert map_entry.cameraMonitoring["healthyCameraCount"] == 1
        assert map_entry.pinState in {"normal", "closed"}
        assert (
            await db.scalar(
                select(RealtimeOutbox.sequence).where(
                    RealtimeOutbox.event_type == "telemetry.updated",
                    RealtimeOutbox.coalesce_key == f"telemetry:{enterprise.id}",
                )
            )
            is not None
        )

        insights = await get_visitor_insights(db, "7d", enterprise_id=map_entry.id, now=now)
        (point,) = insights.series
        assert point.averageVisitors == 2
        assert point.peakVisitors == 4
        assert point.estimatedUniqueCount == 9


@pytest.mark.asyncio
async def test_visitor_ranking_adds_reported_months_and_camera_days(
    postgres_runtime: PostgresRuntime,
) -> None:
    now = datetime(2026, 11, 24, 6, tzinfo=UTC)  # 2:00 PM in Manila
    enterprise = _enterprise("ranking")
    async with postgres_runtime.sessions() as db:
        db.add(enterprise)
        await db.flush()
        db.add(
            EnterpriseReportSubmission(
                report_id=f"REP-RANK-{enterprise.id[-8:]}",
                enterprise_profile_id=enterprise.id,
                enterprise_name="F08 ranking",
                attraction_code="413",
                barangay="Nueva",
                period="October 2026",
                month="October",
                submitted_at=datetime(2026, 11, 3, tzinfo=UTC),
                unique_count=900,
                status="Submitted",
                review_status="Pending Review",
            )
        )
        # Nov 23: the latest estimate of the day (40) counts, not the earlier one (25).
        for captured_at, unique in [
            (datetime(2026, 11, 23, 1, tzinfo=UTC), 25),
            (datetime(2026, 11, 23, 9, tzinfo=UTC), 40),
            (datetime(2026, 11, 24, 5, tzinfo=UTC), 12),
        ]:
            await ingest_telemetry(
                db,
                enterprise,
                DesktopTelemetryIngest.model_validate(
                    {"capturedAt": captured_at, "metrics": {"uniqueCount": unique}}
                ),
            )
        await db.commit()
        profile = enterprise.enterprise_profile
        assert profile is not None
        enterprise_id = profile.enterprise_id

        statements: list[str] = []

        def record_statement(*args: object) -> None:
            statements.append(str(args[2]))

        sync_engine = postgres_runtime.engine.sync_engine
        event.listen(sync_engine, "before_cursor_execute", record_statement)
        try:
            ranking = await get_visitor_ranking(db, date(2026, 10, 1), date(2026, 11, 24), now=now)
        finally:
            event.remove(sync_engine, "before_cursor_execute", record_statement)
        # The ranking needs each report's visitor total, never its stored payload.
        report_queries = [sql for sql in statements if "enterprise_report_submissions" in sql]
        assert report_queries
        assert not [sql for sql in report_queries if "payload_json" in sql]
        assert ranking.reportMonths == ["2026-10"]
        assert ranking.includesToday is True
        assert ranking.cameraDays == 24
        (entry,) = [item for item in ranking.enterprises if item.enterpriseId == enterprise_id]
        assert entry.visitors == 900 + 40 + 12
        assert entry.barangay == "Nueva"

        camera_only = await get_visitor_ranking(db, date(2026, 11, 23), date(2026, 11, 23), now=now)
        (entry,) = [item for item in camera_only.enterprises if item.enterpriseId == enterprise_id]
        assert entry.visitors == 40
        assert camera_only.reportMonths == []


@pytest.mark.asyncio
async def test_retention_is_bounded_repeatable_and_preserves_recent_enterprise_data(
    postgres_runtime: PostgresRuntime,
) -> None:
    now = datetime(2026, 9, 1, 12, tzinfo=UTC)
    cutoff = now - timedelta(days=45)
    first = _enterprise("retention-first")
    second = _enterprise("retention-second")
    old_ids = [str(uuid4()) for _ in range(3)]
    recent_ids = [str(uuid4()) for _ in range(2)]

    async with postgres_runtime.sessions() as db:
        db.add_all([first, second])
        await db.flush()
        db.add_all(
            [
                _snapshot(
                    first,
                    snapshot_id=old_ids[0],
                    captured_at=now - timedelta(days=60),
                    received_at=now - timedelta(days=60),
                    occupancy=1,
                ),
                _snapshot(
                    second,
                    snapshot_id=old_ids[1],
                    captured_at=now - timedelta(days=55),
                    received_at=now - timedelta(days=55),
                    occupancy=2,
                ),
                _snapshot(
                    first,
                    snapshot_id=old_ids[2],
                    captured_at=now - timedelta(days=50),
                    received_at=now - timedelta(days=50),
                    occupancy=3,
                ),
                _snapshot(
                    first,
                    snapshot_id=recent_ids[0],
                    captured_at=cutoff,
                    received_at=cutoff,
                    occupancy=8,
                ),
                _snapshot(
                    second,
                    snapshot_id=recent_ids[1],
                    captured_at=now,
                    received_at=now,
                    occupancy=9,
                ),
            ]
        )
        await db.commit()

    first_count = await _delete_telemetry_snapshots(
        postgres_runtime.sessions, cutoff=cutoff, batch_size=2
    )
    second_count = await _delete_telemetry_snapshots(
        postgres_runtime.sessions, cutoff=cutoff, batch_size=2
    )
    third_count = await _delete_telemetry_snapshots(
        postgres_runtime.sessions, cutoff=cutoff, batch_size=2
    )

    assert (first_count, second_count, third_count) == (2, 1, 0)
    async with postgres_runtime.sessions() as db:
        assert not list(
            await db.scalars(
                select(EnterpriseTelemetrySnapshot.id).where(
                    EnterpriseTelemetrySnapshot.id.in_(old_ids)
                )
            )
        )
        assert set(
            await db.scalars(
                select(EnterpriseTelemetrySnapshot.id).where(
                    EnterpriseTelemetrySnapshot.id.in_(recent_ids)
                )
            )
        ) == set(recent_ids)


@pytest.mark.asyncio
async def test_postgresql_has_latest_telemetry_composite_index(
    postgres_runtime: PostgresRuntime,
) -> None:
    async with postgres_runtime.sessions() as db:
        index_definition = await db.scalar(
            text(
                "SELECT indexdef FROM pg_indexes "
                "WHERE schemaname = current_schema() "
                "AND tablename = 'enterprise_telemetry_snapshots' "
                "AND indexname = 'ix_enterprise_telemetry_snapshots_enterprise_received'"
            )
        )

    assert index_definition is not None
    normalized = " ".join(index_definition.lower().split())
    assert "(enterprise_profile_id, received_at desc, id desc)" in normalized


def _enterprise(label: str) -> Account:
    suffix = uuid4().hex[:20]
    account_id = f"{TEST_PREFIX}{suffix}"[:36]
    return Account(
        id=account_id,
        email=f"{TEST_PREFIX}{label}-{suffix}@example.com",
        password_hash="integration-test-password-hash",
        role=AccountRole.ENTERPRISE,
        display_name=f"F08 {label}",
        title="Enterprise Representative",
        status=AccountStatus.ACTIVE,
        activated_at=datetime.now(UTC),
        enterprise_profile=EnterpriseProfile(
            account_id=account_id,
            enterprise_id=f"F08-{label}-{suffix}",
            enterprise_name=f"F08 {label}",
            attraction_code="413",
            manager_name="F08 Manager",
            barangay="Nueva",
        ),
    )


def _snapshot(
    account: Account,
    *,
    snapshot_id: str,
    captured_at: datetime,
    received_at: datetime,
    occupancy: int,
) -> EnterpriseTelemetrySnapshot:
    profile = account.enterprise_profile
    assert profile is not None
    return EnterpriseTelemetrySnapshot(
        id=snapshot_id,
        enterprise_profile_id=profile.account_id,
        enterprise_name=profile.enterprise_name,
        captured_at=captured_at,
        received_at=received_at,
        entries=occupancy,
        exits=0,
        current_occupancy=occupancy,
        peak_occupancy=occupancy,
        unique_count=occupancy,
        confirmed_unique_count=occupancy,
        degraded_unique_count=0,
        total_events=occupancy,
        unsubmitted_events=0,
        unsynced_events=0,
        running=True,
        status="running",
    )


def _ingest_payload(*, captured_at: datetime, occupancy: int) -> DesktopTelemetryIngest:
    return DesktopTelemetryIngest.model_validate(
        {
            "deviceId": "f08-device",
            "capturedAt": captured_at,
            "metrics": {
                "entries": occupancy,
                "exits": 0,
                "peakOccupancy": occupancy,
                "currentOccupancy": occupancy,
                "uniqueCount": occupancy,
                "confirmedUniqueCount": occupancy,
                "degradedUniqueCount": 0,
                "totalEvents": occupancy,
                "unsubmittedEvents": 0,
                "unsyncedEvents": 0,
            },
            "session": {"running": True, "status": "running"},
            "health": {"modelReady": True},
            "monitoring": {"status": "running"},
        }
    )


@pytest.mark.asyncio
async def test_only_check_ins_that_change_the_enterprise_send_an_enterprise_update(
    postgres_runtime: PostgresRuntime,
) -> None:
    enterprise = _enterprise("heartbeat")
    async with postgres_runtime.sessions() as db:
        db.add(enterprise)
        await db.commit()

    async def check_in(**session: object) -> None:
        payload = _ingest_payload(captured_at=datetime.now(UTC), occupancy=1)
        payload = payload.model_copy(update={"session": payload.session.model_copy(update=session)})
        async with postgres_runtime.sessions() as db:
            account = await db.scalar(
                select(Account)
                .where(Account.id == enterprise.id)
                .options(selectinload(Account.enterprise_profile))
            )
            assert account is not None
            await ingest_telemetry(db, account, payload)
            await db.commit()

    async def outbox_count(event_type: str, key: str) -> int:
        async with postgres_runtime.sessions() as db:
            count = await db.scalar(
                select(func.count())
                .select_from(RealtimeOutbox)
                .where(
                    RealtimeOutbox.event_type == event_type,
                    RealtimeOutbox.payload[key].astext == enterprise.id,
                )
            )
            return int(count or 0)

    async def enterprise_updates() -> int:
        return await outbox_count("enterprise.updated", "account_id")

    await check_in()  # The first check-in connects the gateway.
    assert await enterprise_updates() == 1
    await check_in()
    await check_in()  # Heartbeats only move last_check_in_at.
    assert await enterprise_updates() == 1
    await check_in(status="error")  # The gateway goes offline: a visible change.
    assert await enterprise_updates() == 2

    async with postgres_runtime.sessions() as db:
        await db.execute(
            text(
                "UPDATE enterprise_profiles SET enterprise_name = enterprise_name || ' renamed' "
                "WHERE account_id = :id"
            ),
            {"id": enterprise.id},
        )
        await db.commit()
    assert await enterprise_updates() == 3


@pytest.mark.asyncio
async def test_busy_baseline_reads_matching_hours_exactly_as_a_full_scan(
    postgres_runtime: PostgresRuntime, monkeypatch: pytest.MonkeyPatch
) -> None:
    enterprise = _enterprise("baseline")
    reference = datetime(2026, 11, 18, 2, 30, tzinfo=UTC)  # 10:30 in Manila, a Wednesday.
    async with postgres_runtime.sessions() as db:
        db.add(enterprise)
        await db.flush()
        # A check-in every 20 minutes for 37 days, so every hour and both ends are covered.
        start = reference - timedelta(days=37)
        db.add_all(
            [
                _snapshot(
                    enterprise,
                    snapshot_id=str(uuid4()),
                    captured_at=start + timedelta(minutes=20 * step),
                    received_at=start + timedelta(minutes=20 * step),
                    occupancy=(step * 7919) % 97,
                )
                for step in range(37 * 72 + 1)
            ]
        )
        await db.commit()

    def whole_window(
        _local: datetime, earliest: datetime, latest: datetime
    ) -> list[tuple[datetime, datetime]]:
        return [(earliest, latest)]

    references = [
        reference,
        reference.replace(minute=0),
        reference.replace(minute=59, second=59),
        reference + timedelta(hours=13, minutes=40),
        reference - timedelta(days=3, hours=5),
    ]
    async with postgres_runtime.sessions() as db:
        profile_id = enterprise.id
        windowed = [
            await load_matching_visitor_baseline(db, profile_id, moment) for moment in references
        ]
        with monkeypatch.context() as patched:
            patched.setattr(alerts_module, "matching_baseline_hours", whole_window)
            scanned = [
                await load_matching_visitor_baseline(db, profile_id, moment)
                for moment in references
            ]

    assert windowed == scanned
    # Up to five matching days each (one to five weeks back), and never none.
    assert all(1 <= len(days) <= 5 for days in windowed)
