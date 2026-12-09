import json
import sqlite3
import threading
from contextlib import AbstractContextManager
from datetime import UTC, datetime, timedelta
from typing import Any
from uuid import uuid4

from app.config.report_config import one_report_per_month_error, reporting_period_key
from app.storage.local_data_serialization import (
    _camera_breakdown_row,
    _format_day_label,
    _format_hour_label,
    _format_month_day_label,
    _MetricsBucket,
    _normalize_datetime,
    _parse_recorded_at,
    _period_for_payload_rows,
    _report_submission_row,
    _safe_int,
    _submitted_filter_sql,
    _summary_with_report_metrics,
    _trend_point,
    _utc_now,
)
from app.storage.local_database import LocalDatabase
from app.storage.repositories.camera_repository import CameraRepository
from app.storage.repositories.occupancy_event_repository import OccupancyEventRepository
from app.storage.repositories.report_draft_repository import ReportDraftRepository
from app.storage.repositories.visitor_identity_repository import VisitorIdentityRepository


class LocalDataStore:
    def __init__(
        self,
        app_data_dir: str | None = None,
        enterprise_id: str | None = None,
        *,
        database: LocalDatabase | None = None,
    ) -> None:
        if database is not None and database.enterprise_id != enterprise_id:
            raise ValueError("A store must use a database from the same enterprise.")
        self._enterprise_id = enterprise_id
        self._database = database or LocalDatabase(app_data_dir, enterprise_id)
        self._cameras = CameraRepository(self._database)
        self._occupancy_events = OccupancyEventRepository(self._database)
        self._report_drafts = ReportDraftRepository(self._database)
        self._visitor_identities = VisitorIdentityRepository(self._database)
        self._root = self._database.root
        self._database_path = self._database.path
        self._runtime_cache: dict[int | None, tuple[int, dict[str, Any]]] = {}
        self._runtime_cache_lock = threading.Lock()

    def load_monitoring_state(self, camera_id: int | None = None) -> dict[str, Any] | None:
        return self._cameras.load_monitoring_state(camera_id)

    def list_monitoring_states(self) -> list[dict[str, Any]]:
        return self._cameras.list_monitoring_states()

    def save_monitoring_state(
        self, payload: dict[str, Any], updated_at: str | None = None
    ) -> dict[str, Any]:
        return self._cameras.save_monitoring_state(payload, updated_at)

    def list_camera_profiles(self) -> list[dict[str, Any]]:
        return self._cameras.list_profiles()

    def replace_camera_profiles(self, cameras: list[dict[str, Any]]) -> list[dict[str, Any]]:
        return self._cameras.replace_profiles(cameras)

    def append_count_event(self, payload: dict[str, Any], recorded_at: str | None = None) -> str:
        return self._occupancy_events.append(payload, recorded_at)

    def update_count_event_identity(self, event_id: str, fields: dict[str, Any]) -> bool:
        return self._occupancy_events.update_identity(event_id, fields)

    def is_entry_pending(self, event_id: str) -> bool:
        return self._occupancy_events.is_entry_pending(event_id)

    def finalize_pending_entries(self, camera_id: int | None = None) -> int:
        return self._occupancy_events.finalize_pending(camera_id)

    def runtime_metrics(self, camera_id: int | None = None) -> dict[str, Any]:
        """Only identity totals are needed on the live path, never report/peak reconstruction."""
        with self._runtime_cache_lock:
            version = self._database.change_version
            cached = self._runtime_cache.get(camera_id)
            if cached is not None and cached[0] == version:
                return dict(cached[1])
            condition = "submitted_report_id is null"
            parameters: tuple[Any, ...] = ()
            if camera_id is not None:
                condition += " and camera_id=?"
                parameters = (camera_id,)
            with self._connection() as connection:
                row = connection.execute(
                    "select count(*) entries, coalesce(sum(is_unique_entry),0) estimated, "
                    "coalesce(sum(is_unique_entry and identity_confidence='high'),0) confirmed, "
                    "coalesce(sum(is_unique_entry and coalesce(identity_confidence,'degraded')!='high'),0) degraded, "
                    "coalesce(sum(is_unique_entry=0 and (reid_decision='pending' or "
                    "(reid_decision='ambiguous_new' and exists(select 1 from visitor_identities v "
                    "where v.visitor_id=count_events.visitor_id and v.identity_status='provisional')))),0) pending "
                    "from count_events where direction='entry' and " + condition,
                    parameters,
                ).fetchone()
            result = {
                "estimated_unique_count": row["estimated"],
                "confirmed_unique_count": row["confirmed"],
                "degraded_unique_count": row["degraded"],
                "repeat_entry_count": max(0, row["entries"] - row["estimated"] - row["pending"]),
            }
            self._runtime_cache[camera_id] = (version, result)
            return dict(result)

    def upsert_visitor_identity(
        self,
        *,
        visitor_id: str,
        business_date: str,
        camera_id: int | None,
        embedding: bytes,
        embedding_dim: int,
        embedding_count: int,
        model_name: str,
        expires_at: str,
        identity_status: str = "confirmed",
        canonical_visitor_id: str | None = None,
        recorded_at: str | None = None,
    ) -> None:
        self._visitor_identities.upsert_identity(
            visitor_id=visitor_id,
            business_date=business_date,
            camera_id=camera_id,
            embedding=embedding,
            embedding_dim=embedding_dim,
            embedding_count=embedding_count,
            model_name=model_name,
            expires_at=expires_at,
            identity_status=identity_status,
            canonical_visitor_id=canonical_visitor_id,
            recorded_at=recorded_at,
        )

    def upsert_visitor_identity_prototype(
        self,
        *,
        visitor_id: str,
        model_name: str,
        prototype_index: int,
        embedding: bytes,
        embedding_dim: int,
        embedding_count: int,
        recorded_at: str | None = None,
    ) -> None:
        self._visitor_identities.upsert_prototype(
            visitor_id=visitor_id,
            model_name=model_name,
            prototype_index=prototype_index,
            embedding=embedding,
            embedding_dim=embedding_dim,
            embedding_count=embedding_count,
            recorded_at=recorded_at,
        )

    def resolve_visitor_identity(
        self,
        visitor_id: str,
        *,
        identity_status: str,
        canonical_visitor_id: str | None = None,
        recorded_at: str | None = None,
    ) -> None:
        self._visitor_identities.resolve(
            visitor_id,
            identity_status=identity_status,
            canonical_visitor_id=canonical_visitor_id,
            recorded_at=recorded_at,
        )

    def restore_visitor_identity(
        self,
        visitor_id: str,
        *,
        recorded_at: str | None = None,
    ) -> bool:
        return self._visitor_identities.restore(visitor_id, recorded_at=recorded_at)

    def append_visitor_sighting(
        self, payload: dict[str, Any], recorded_at: str | None = None
    ) -> str:
        return self._visitor_identities.append_sighting(payload, recorded_at)

    def upsert_visitor_model_embedding(
        self,
        *,
        visitor_id: str,
        model_name: str,
        embedding: bytes,
        embedding_dim: int,
        embedding_count: int,
        recorded_at: str | None = None,
    ) -> None:
        self._visitor_identities.upsert_model_embedding(
            visitor_id=visitor_id,
            model_name=model_name,
            embedding=embedding,
            embedding_dim=embedding_dim,
            embedding_count=embedding_count,
            recorded_at=recorded_at,
        )

    def load_active_visitor_identities(
        self, business_date: str, now: str | None = None
    ) -> list[dict[str, Any]]:
        return self._visitor_identities.load_active_identities(business_date, now)

    def load_active_visitor_identity_prototypes(
        self,
        business_date: str,
        model_name: str,
        now: str | None = None,
    ) -> list[dict[str, Any]]:
        return self._visitor_identities.load_active_prototypes(business_date, model_name, now)

    def load_active_visitor_model_embeddings(
        self,
        business_date: str,
        model_name: str,
        now: str | None = None,
    ) -> list[dict[str, Any]]:
        return self._visitor_identities.load_active_model_embeddings(business_date, model_name, now)

    def cleanup_expired_visitor_metadata(self, now: str | None = None) -> int:
        return self._visitor_identities.cleanup_expired(now)

    def record_occupancy_correction(
        self,
        *,
        enterprise_id: str | None,
        camera_id: int | None,
        old_occupancy: int,
        new_occupancy: int,
        reason: str,
        actor_id: str | None = None,
        actor_name: str | None = None,
        recorded_at: str | None = None,
    ) -> dict[str, Any]:
        return self._occupancy_events.record_correction(
            enterprise_id=enterprise_id,
            camera_id=camera_id,
            old_occupancy=old_occupancy,
            new_occupancy=new_occupancy,
            reason=reason,
            actor_id=actor_id,
            actor_name=actor_name,
            recorded_at=recorded_at,
        )

    def enterprise_occupancy(self) -> int:
        return self._occupancy_events.current_occupancy()

    def list_occupancy_corrections(self, limit: int = 100) -> list[dict[str, Any]]:
        return self._occupancy_events.list_corrections(limit)

    def metrics_summary(
        self, include_submitted: bool = False, camera_id: int | None = None
    ) -> dict[str, int | str | None]:
        conditions = [] if include_submitted else ["submitted_report_id is null"]
        parameters: tuple[Any, ...] = ()
        if camera_id is not None:
            conditions.append("camera_id = ?")
            parameters = (camera_id,)
        submitted_filter = f"where {' and '.join(conditions)}" if conditions else ""
        camera_filter = " and camera_id = ?" if camera_id is not None else ""
        with self._connection() as connection:
            row = connection.execute(
                f"""
                select
                    count(*) as total_events,
                    sum(case when direction = 'entry' then 1 else 0 end) as entries,
                    sum(case when direction = 'exit' then 1 else 0 end) as exits,
                    sum(case when direction = 'entry' and is_unique_entry = 1 then 1 else 0 end) as unique_entries,
                    sum(case when direction = 'entry' and is_unique_entry = 1 and identity_confidence = 'high' then 1 else 0 end) as confirmed_unique_entries,
                    sum(case when direction = 'entry' and is_unique_entry = 1 and coalesce(identity_confidence, 'degraded') != 'high' then 1 else 0 end) as degraded_unique_entries,
                    sum(
                        case
                            when direction = 'entry'
                                and is_unique_entry = 0
                                and (reid_decision = 'pending' or (reid_decision = 'ambiguous_new'
                                and exists (
                                    select 1
                                    from visitor_identities
                                    where visitor_identities.visitor_id = count_events.visitor_id
                                        and visitor_identities.identity_status = 'provisional'
                                )))
                            then 1
                            else 0
                        end
                    ) as pending_unique_entries,
                    max(occupancy_count) as peak_occupancy,
                    max(enterprise_occupancy_count) as enterprise_peak_occupancy,
                    min(recorded_at) as first_event_at,
                    max(recorded_at) as last_event_at
                from count_events
                {submitted_filter}
                """,
                parameters,
            ).fetchone()

            unsynced_count = connection.execute(
                f"select count(*) from count_events where synced_at is null{camera_filter}",
                parameters if camera_id is not None else (),
            ).fetchone()[0]
            unsubmitted_count = connection.execute(
                f"select count(*) from count_events where submitted_report_id is null{camera_filter}",
                parameters if camera_id is not None else (),
            ).fetchone()[0]
            payload_rows = connection.execute(
                f"""
                select payload_json
                from count_events
                {submitted_filter}
                order by recorded_at asc
                limit 25
                """,
                parameters,
            ).fetchall()
            occupancy_rows = connection.execute(
                f"""
                select camera_id, occupancy_count
                from count_events
                {submitted_filter}
                order by recorded_at asc, id asc
                """,
                parameters,
            ).fetchall()
            correction_row = connection.execute(
                f"""
                select coalesce(sum(delta), 0) as correction_delta
                from occupancy_corrections
                {"where camera_id = ?" if camera_id is not None else ""}
                """,
                parameters if camera_id is not None else (),
            ).fetchone()
            enterprise_state = connection.execute(
                """
                select current_occupancy, peak_occupancy
                from enterprise_occupancy_state
                where singleton_id = 1
                """
            ).fetchone()

        entries = _safe_int(row["entries"])
        exits = _safe_int(row["exits"])
        correction_delta = _safe_int(correction_row["correction_delta"])
        current_occupancy = max(0, entries - exits + correction_delta)
        occupancy_by_camera: dict[int | str, int] = {}
        enterprise_peak_occupancy = 0
        for occupancy_row in occupancy_rows:
            camera_scope: int | str = (
                int(occupancy_row["camera_id"])
                if occupancy_row["camera_id"] is not None
                else "unattributed"
            )
            occupancy_by_camera[camera_scope] = max(0, _safe_int(occupancy_row["occupancy_count"]))
            enterprise_peak_occupancy = max(
                enterprise_peak_occupancy, sum(occupancy_by_camera.values())
            )
        estimated_unique_count = _safe_int(row["unique_entries"])
        pending_unique_entries = _safe_int(row["pending_unique_entries"])
        if camera_id is None and enterprise_state is not None:
            current_occupancy = max(0, _safe_int(enterprise_state["current_occupancy"]))
        recorded_enterprise_peak = _safe_int(row["enterprise_peak_occupancy"])
        if include_submitted and enterprise_state is not None:
            recorded_enterprise_peak = max(
                recorded_enterprise_peak, _safe_int(enterprise_state["peak_occupancy"])
            )
        return {
            "entries": entries,
            "exits": exits,
            "peak_occupancy": max(
                enterprise_peak_occupancy,
                recorded_enterprise_peak,
                _safe_int(row["peak_occupancy"]),
                current_occupancy,
            ),
            "current_occupancy": current_occupancy,
            "unique_count": estimated_unique_count,
            "estimated_unique_count": estimated_unique_count,
            "confirmed_unique_count": _safe_int(row["confirmed_unique_entries"]),
            "degraded_unique_count": _safe_int(row["degraded_unique_entries"]),
            "pending_unique_entries": pending_unique_entries,
            "repeat_entry_count": max(0, entries - estimated_unique_count - pending_unique_entries),
            "occupancy_correction_delta": correction_delta,
            "total_events": _safe_int(row["total_events"]),
            "unsubmitted_events": _safe_int(unsubmitted_count),
            "unsynced_events": _safe_int(unsynced_count),
            "first_event_at": row["first_event_at"],
            "last_event_at": row["last_event_at"],
            "period": _period_for_payload_rows(payload_rows),
        }

    def metrics_history(
        self, include_submitted: bool = False, now: datetime | None = None
    ) -> dict[str, Any]:
        now = _normalize_datetime(now or datetime.now().astimezone())
        local_timezone = now.tzinfo or UTC
        today_start = now.replace(hour=0, minute=0, second=0, microsecond=0)
        week_start = today_start - timedelta(days=6)
        month_start = today_start - timedelta(days=29)

        with self._connection() as connection:
            rows = connection.execute(
                f"""
                select
                    recorded_at,
                    direction,
                    coalesce(enterprise_occupancy_count, occupancy_count) as occupancy_count,
                    is_unique_entry
                from count_events
                {_submitted_filter_sql(include_submitted)}
                order by recorded_at asc
                """
            ).fetchall()

        hourly_buckets = [_MetricsBucket() for _ in range(24)]
        today_buckets = [_MetricsBucket() for _ in range(24)]
        week_buckets = [_MetricsBucket() for _ in range(7)]
        month_buckets = [_MetricsBucket() for _ in range(30)]

        for row in rows:
            recorded_at = _parse_recorded_at(row["recorded_at"]).astimezone(local_timezone)
            if recorded_at < month_start or recorded_at > now:
                continue

            month_buckets[(recorded_at.date() - month_start.date()).days].add_event(row)

            if recorded_at >= week_start:
                week_buckets[(recorded_at.date() - week_start.date()).days].add_event(row)

            if recorded_at.date() == today_start.date():
                hourly_buckets[recorded_at.hour].add_event(row)
                today_buckets[recorded_at.hour].add_event(row)

        return {
            "hourly_density": [
                {
                    "time": _format_hour_label(today_start + timedelta(hours=hour)),
                    "occupancy": bucket.peak_occupancy,
                    "entry": bucket.entries,
                    "exit": bucket.exits,
                    "unique": bucket.unique,
                }
                for hour, bucket in enumerate(hourly_buckets)
            ],
            "historical": {
                "Today": [
                    _trend_point(_format_hour_label(today_start + timedelta(hours=hour)), bucket)
                    for hour, bucket in enumerate(today_buckets)
                ],
                "Week": [
                    _trend_point(_format_day_label(week_start + timedelta(days=day)), bucket)
                    for day, bucket in enumerate(week_buckets)
                ],
                "Month": [
                    _trend_point(_format_month_day_label(month_start + timedelta(days=day)), bucket)
                    for day, bucket in enumerate(month_buckets)
                ],
            },
        }

    def record_report_submission(
        self,
        report_id: str,
        period: str,
        notes: str | None = None,
        payload: dict[str, Any] | None = None,
        metrics: dict[str, Any] | None = None,
        *,
        submitted_by_name: str | None = None,
        submitted_by_first_name: str | None = None,
        submitted_by_last_name: str | None = None,
        submitted_by_position: str | None = None,
        verification: dict[str, Any] | None = None,
    ) -> dict[str, Any]:
        with self._database.transaction():
            self.finalize_pending_entries()
            return self._record_report_submission(
                report_id,
                period,
                notes,
                payload,
                metrics,
                submitted_by_name=submitted_by_name,
                submitted_by_first_name=submitted_by_first_name,
                submitted_by_last_name=submitted_by_last_name,
                submitted_by_position=submitted_by_position,
                verification=verification,
            )

    def _record_report_submission(
        self,
        report_id: str,
        period: str,
        notes: str | None,
        payload: dict[str, Any] | None,
        metrics: dict[str, Any] | None,
        *,
        submitted_by_name: str | None = None,
        submitted_by_first_name: str | None = None,
        submitted_by_last_name: str | None = None,
        submitted_by_position: str | None = None,
        verification: dict[str, Any] | None = None,
    ) -> dict[str, Any]:
        submitted_at = _utc_now()
        submission_id = str(uuid4())
        summary = self.metrics_summary(include_submitted=False)
        # A month holds one live report; a refused report reopened for fixing gives way to the fix.
        latest = self._report_submission_for_period(period)
        if latest is not None and latest["reopened_at"] is None:
            raise ValueError(one_report_per_month_error(period))
        if self._report_submission(report_id) is not None:
            raise ValueError(f"Report {report_id} has already been submitted.")
        if metrics is not None:
            summary = _summary_with_report_metrics(summary, metrics)
        report_payload = payload or {}
        open_period = summary.get("period")
        open_period_key = (
            reporting_period_key(open_period) if isinstance(open_period, str) else None
        )
        submission_period_key = reporting_period_key(period)
        open_period_matches_submission = not isinstance(open_period, str) or (
            open_period_key is not None and open_period_key == submission_period_key
        )
        should_consume_open_events = open_period_matches_submission
        camera_breakdown = (
            self._camera_breakdown_for_open_events() if should_consume_open_events else []
        )
        with self._connection() as connection:
            connection.execute(
                """
                insert into report_submissions (
                    report_id,
                    submission_id,
                    period,
                    submitted_at,
                    entries,
                    exits,
                    peak_occupancy,
                    unique_count,
                    notes,
                    submitted_by_name,
                    submitted_by_first_name,
                    submitted_by_last_name,
                    submitted_by_position,
                    verification_json,
                    payload_json,
                    sync_status
                )
                values (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    report_id,
                    submission_id,
                    period,
                    submitted_at,
                    summary["entries"],
                    summary["exits"],
                    summary["peak_occupancy"],
                    summary["unique_count"],
                    notes,
                    submitted_by_name,
                    submitted_by_first_name,
                    submitted_by_last_name,
                    submitted_by_position,
                    json.dumps(verification, sort_keys=True) if verification else None,
                    json.dumps(report_payload, sort_keys=True),
                    "pending_cloud_sync",
                ),
            )
            if should_consume_open_events:
                connection.execute(
                    "delete from report_camera_totals where report_id = ?", (report_id,)
                )
                connection.executemany(
                    """
                    insert into report_camera_totals (
                        report_id,
                        camera_id,
                        camera_name,
                        entries,
                        exits,
                        peak_occupancy,
                        unique_count
                    )
                    values (?, ?, ?, ?, ?, ?, ?)
                    """,
                    [
                        (
                            report_id,
                            camera["camera_id"],
                            camera["camera_name"],
                            camera["entries"],
                            camera["exits"],
                            camera["peak_occupancy"],
                            camera["unique_count"],
                        )
                        for camera in camera_breakdown
                    ],
                )
                connection.execute(
                    """
                    update count_events
                    set submitted_report_id = ?
                    where submitted_report_id is null
                    """,
                    (report_id,),
                )

        return {
            **summary,
            "report_id": report_id,
            "submission_id": submission_id,
            "submitted_at": submitted_at,
            "submitted_by_name": submitted_by_name,
            "submitted_by_first_name": submitted_by_first_name,
            "submitted_by_last_name": submitted_by_last_name,
            "submitted_by_position": submitted_by_position,
            "verification": verification,
            "sync_status": "pending_cloud_sync",
            "camera_breakdown": camera_breakdown,
        }

    def _camera_breakdown_for_open_events(self) -> list[dict[str, Any]]:
        with self._connection() as connection:
            rows = connection.execute(
                """
                select
                    camera_id,
                    max(camera_name) as camera_name,
                    sum(case when direction = 'entry' then 1 else 0 end) as entries,
                    sum(case when direction = 'exit' then 1 else 0 end) as exits,
                    max(occupancy_count) as peak_occupancy,
                    sum(
                        case
                            when direction = 'entry' and is_unique_entry = 1 then 1
                            else 0
                        end
                    ) as unique_count
                from count_events
                where submitted_report_id is null
                group by camera_id
                order by camera_id
                """
            ).fetchall()
        return [_camera_breakdown_row(row) for row in rows]

    def _report_camera_breakdown(self, report_id: str) -> list[dict[str, Any]]:
        with self._connection() as connection:
            rows = connection.execute(
                """
                select camera_id, camera_name, entries, exits, peak_occupancy, unique_count
                from report_camera_totals
                where report_id = ?
                order by camera_id
                """,
                (report_id,),
            ).fetchall()
        return [_camera_breakdown_row(row) for row in rows]

    @staticmethod
    def _report_camera_breakdowns(
        connection: sqlite3.Connection, report_ids: list[str]
    ) -> dict[str, list[dict[str, Any]]]:
        """Every listed report's camera totals in one query, instead of one query per report."""
        breakdowns: dict[str, list[dict[str, Any]]] = {report_id: [] for report_id in report_ids}
        if not report_ids:
            return breakdowns
        for row in connection.execute(
            """
            select report_id, camera_id, camera_name, entries, exits, peak_occupancy, unique_count
            from report_camera_totals
            where report_id in (select value from json_each(?))
            order by report_id, camera_id
            """,
            (json.dumps(report_ids),),
        ):
            breakdowns[str(row["report_id"])].append(_camera_breakdown_row(row))
        return breakdowns

    def mark_report_synced(
        self, report_id: str, submission_id: str, synced_at: str | None = None
    ) -> bool:
        synced_at = synced_at or _utc_now()
        with self._connection() as connection:
            result = connection.execute(
                """
                update report_submissions
                set sync_status = 'synced', synced_at = ?
                where report_id = ? and submission_id = ?
                """,
                (synced_at, report_id, submission_id),
            )
        return result.rowcount > 0

    def mark_report_upload_rejected(
        self, report_id: str, submission_id: str, reason: str | None = None
    ) -> bool:
        """The backend refused this submission, so it is kept here and not uploaded again.

        The backend's reason is kept so the person can see what to fix.
        """
        reason = (reason or "").strip()[:2000] or None
        with self._connection() as connection:
            result = connection.execute(
                """
                update report_submissions
                set sync_status = 'upload_rejected',
                    rejection_reason = coalesce(?, rejection_reason)
                where report_id = ? and submission_id = ? and sync_status != 'synced'
                """,
                (reason, report_id, submission_id),
            )
        return result.rowcount > 0

    def reopen_report_submission(self, report_id: str) -> dict[str, Any]:
        """Reopen a report TANAW refused, so the month's report can be fixed and sent again.

        Only a report whose upload TANAW refused can be reopened: a report TANAW accepted is
        final. The refused report stays saved as history; reopening it again changes nothing.
        """
        with self._database.transaction() as connection:
            row = connection.execute(
                "select sync_status, reopened_at from report_submissions where report_id = ?",
                (report_id,),
            ).fetchone()
            if row is None:
                raise LookupError(f"Report {report_id} is not saved on this computer.")
            if row["reopened_at"] is None:
                if row["sync_status"] != "upload_rejected":
                    raise ValueError(
                        "Only a report TANAW did not accept can be fixed and sent again."
                    )
                connection.execute(
                    "update report_submissions set reopened_at = ? where report_id = ?",
                    (_utc_now(), report_id),
                )
        reopened = self._report_submission(report_id)
        assert reopened is not None
        return reopened

    def purge_report_raw_events(self, report_id: str) -> dict[str, int | str | None]:
        purged_at = _utc_now()
        with self._connection() as connection:
            report = connection.execute(
                "select report_id, raw_purged_at from report_submissions where report_id = ?",
                (report_id,),
            ).fetchone()
            if report is None:
                return {
                    "report_id": report_id,
                    "purged_events": 0,
                    "raw_purged_at": None,
                }

            result = connection.execute(
                "delete from count_events where submitted_report_id = ?",
                (report_id,),
            )
            purged_events = result.rowcount or 0
            next_purged_at = (
                purged_at
                if purged_events > 0 or report["raw_purged_at"] is None
                else report["raw_purged_at"]
            )
            connection.execute(
                "update report_submissions set raw_purged_at = ? where report_id = ?",
                (next_purged_at, report_id),
            )

        return {
            "report_id": report_id,
            "purged_events": _safe_int(purged_events),
            "raw_purged_at": next_purged_at,
        }

    def _report_submission(self, report_id: str) -> dict[str, Any] | None:
        with self._connection() as connection:
            row = connection.execute(
                """
                select
                    report_id,
                    submission_id,
                    period,
                    submitted_at,
                    entries,
                    exits,
                    peak_occupancy,
                    unique_count,
                    notes,
                    submitted_by_name,
                    submitted_by_first_name,
                    submitted_by_last_name,
                    submitted_by_position,
                    verification_json,
                    payload_json,
                    sync_status,
                    synced_at,
                    raw_purged_at,
                    rejection_reason,
                    reopened_at
                from report_submissions
                where report_id = ?
                """,
                (report_id,),
            ).fetchone()

        if row is None:
            return None
        return self._report_record(row)

    def _report_submission_for_period(self, period: str) -> dict[str, Any] | None:
        with self._connection() as connection:
            row = connection.execute(
                """
                select
                    report_id,
                    submission_id,
                    period,
                    submitted_at,
                    entries,
                    exits,
                    peak_occupancy,
                    unique_count,
                    notes,
                    submitted_by_name,
                    submitted_by_first_name,
                    submitted_by_last_name,
                    submitted_by_position,
                    verification_json,
                    payload_json,
                    sync_status,
                    synced_at,
                    raw_purged_at,
                    rejection_reason,
                    reopened_at
                from report_submissions
                where period = ?
                order by reopened_at is null desc, submitted_at desc
                limit 1
                """,
                (period,),
            ).fetchone()
        if row is None:
            return None
        return self._report_record(row)

    def list_report_submissions(self, limit: int = 100) -> list[dict[str, Any]]:
        limit = max(1, min(limit, 500))
        with self._connection() as connection:
            rows = connection.execute(
                """
                select
                    report_id,
                    submission_id,
                    period,
                    submitted_at,
                    entries,
                    exits,
                    peak_occupancy,
                    unique_count,
                    notes,
                    submitted_by_name,
                    submitted_by_first_name,
                    submitted_by_last_name,
                    submitted_by_position,
                    verification_json,
                    payload_json,
                    sync_status,
                    synced_at,
                    raw_purged_at,
                    rejection_reason,
                    reopened_at
                from report_submissions
                order by submitted_at desc
                limit ?
                """,
                (limit,),
            ).fetchall()
            breakdowns = self._report_camera_breakdowns(
                connection, [str(row["report_id"]) for row in rows]
            )

        return [self._report_record(row, breakdowns[str(row["report_id"])]) for row in rows]

    def list_pending_report_submissions(self, limit: int, after: str) -> dict[str, Any]:
        """Page on the stable report key even when the caller removes rows from the outbox."""
        limit = max(1, min(limit, 500))
        with self._connection() as connection:
            if not self._database.in_transaction:
                connection.execute("begin")
            rows = connection.execute(
                "select * from report_submissions "
                "where sync_status = 'pending_cloud_sync' and report_id > ? "
                "order by report_id limit ?",
                (after, limit + 1),
            ).fetchall()
            page = rows[:limit]
            breakdowns = self._report_camera_breakdowns(
                connection, [str(row["report_id"]) for row in page]
            )
            return {
                "next_after": str(rows[limit - 1]["report_id"]) if len(rows) > limit else None,
                "submissions": [
                    self._report_record(row, breakdowns[str(row["report_id"])]) for row in page
                ],
            }

    def get_report_submission(self, report_id: str, submission_id: str) -> dict[str, Any] | None:
        with self._connection() as connection:
            if not self._database.in_transaction:
                connection.execute("begin")
            row = connection.execute(
                "select * from report_submissions where report_id = ? and submission_id = ?",
                (report_id, submission_id),
            ).fetchone()
            return self._report_record(row) if row is not None else None

    def _report_record(
        self, row: sqlite3.Row, camera_breakdown: list[dict[str, Any]] | None = None
    ) -> dict[str, Any]:
        return {
            **_report_submission_row(row),
            "camera_breakdown": camera_breakdown
            if camera_breakdown is not None
            else self._report_camera_breakdown(str(row["report_id"])),
        }

    def get_report_draft(self, draft_key: str) -> dict[str, Any] | None:
        return self._report_drafts.get(draft_key)

    def save_report_draft(
        self,
        draft_key: str,
        period: str,
        payload: dict[str, Any],
        report_id: str | None = None,
    ) -> dict[str, Any]:
        return self._report_drafts.save(draft_key, period, payload, report_id)

    def delete_report_draft(self, draft_key: str) -> bool:
        return self._report_drafts.delete(draft_key)

    def _connection(self) -> AbstractContextManager[sqlite3.Connection]:
        return self._database.connection()
