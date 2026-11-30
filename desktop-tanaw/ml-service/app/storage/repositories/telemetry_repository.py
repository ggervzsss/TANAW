import sqlite3
from datetime import UTC, datetime
from typing import Any

from app.storage.local_database import LocalDatabase


def _ledger_id(db: sqlite3.Connection) -> str:
    row = db.execute("select ledger_id from server_backup_state where singleton_id=1").fetchone()
    if row is None:
        raise ValueError("The local ledger identity is missing.")
    return str(row["ledger_id"])


def telemetry_event_counts(database: LocalDatabase) -> dict[str, Any]:
    """Read the watermark and ledger counts inside the caller's aggregate transaction."""
    with database.connection() as db:
        row = db.execute(
            "select coalesce(max(id), 0) as event_id_through, "
            "count(*) filter (where submitted_report_id is null) as unsubmitted_events, "
            "count(*) filter (where synced_at is null) as unsynced_events from count_events"
        ).fetchone()
        return {
            "watermark": {
                "enterprise_id": database.enterprise_id,
                "ledger_id": _ledger_id(db),
                "event_id_through": str(row["event_id_through"]),
            },
            "unsubmitted_events": row["unsubmitted_events"],
            "unsynced_events": row["unsynced_events"],
        }


def acknowledge_telemetry(database: LocalDatabase, ledger_id: str, event_id_through: int) -> int:
    with database.transaction() as db:
        if _ledger_id(db) != ledger_id:
            raise ValueError("The local ledger changed since the check-in snapshot.")
        result = db.execute(
            "update count_events set synced_at = ? where synced_at is null and id <= ?",
            (datetime.now(UTC).isoformat(), event_id_through),
        )
        return result.rowcount
