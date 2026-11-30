"""One establishment-wide Entry / Exit balance for a business day.

Every Entry / Exit camera feeds the same balance: a visitor may enter through one
doorway and leave through another. The balance starts at zero each business day
and never goes below zero, so a missed exit cannot accumulate across days.
"""

from datetime import datetime
from typing import Any
from zoneinfo import ZoneInfo

from app.config.report_config import DoorwayCheckpoint

TIMEZONE = ZoneInfo("Asia/Manila")


def daily_movements(
    rows: list[dict[str, Any]],
    business_date: str,
    corrections: list[dict[str, Any]] | None = None,
    until: datetime | None = None,
    checkpoint: DoorwayCheckpoint | None = None,
    restored_correction_rowid: int | None = None,
) -> dict[str, Any]:
    """Count entries and exits, and replay the shared balance in time order.

    ``rows`` are qualified establishment observations for the day. A correction
    sets the balance to its ``new_occupancy`` at ``recorded_at``. At a tie,
    entries precede exits and corrections come last in ledger order.
    Corrections inserted locally after a restore can apply at the checkpoint cutoff
    when their wall time ties or falls before it.
    """
    events: list[tuple[str, int, str, str | None]] = []
    measured = False
    for row in rows:
        if row["analysis_mode"] != "entrance_exit":
            continue
        measured = True
        identity = (
            str(row["visitor_id"])
            if row["visitor_id"] is not None and row["identity_confidence"] == "high"
            else None
        )
        for direction, supported, at in (
            ("entry", row["kind"] == "entry" or row["arrival_observed"], row["first_at"]),
            (
                "exit",
                row["kind"] == "exit" or row["departure_observed"],
                row["ended_at"] or row["last_at"],
            ),
        ):
            if supported and _within(at, business_date):
                events.append((at, 0, direction, identity))
    entries = exits = returns = balance = 0
    departed: set[str] = set()
    latest_movement_at = next_movement_at = cutoff = None
    checkpoint_at = (
        checkpoint.through_at
        if checkpoint is not None and checkpoint.business_date.isoformat() == business_date
        else None
    )
    cutoff_corrections: list[tuple[int, int]] = []
    for item in corrections or []:
        at = item["recorded_at"]
        if not _within(at, business_date):
            continue
        stamp = datetime.fromisoformat(at)
        if (
            checkpoint_at is not None
            and restored_correction_rowid is not None
            and item["rowid"] > restored_correction_rowid
            and stamp <= checkpoint_at
            and (until is None or stamp <= until)
        ):
            cutoff_corrections.append((item["rowid"], item["new_occupancy"]))
        else:
            events.append((at, 1, "correction", str(item["new_occupancy"])))

    if checkpoint is not None and checkpoint_at is not None:
        if until is None or checkpoint_at <= until or cutoff_corrections:
            cutoff = latest_movement_at = checkpoint_at
            balance = checkpoint.balance
            if cutoff_corrections:
                # The last correction in local insertion order sets the balance after the seed.
                balance = max(cutoff_corrections)[1]
        else:
            next_movement_at = checkpoint_at
    for at, _rank, kind, value in sorted(events, key=lambda item: item[:3]):
        if until is not None or cutoff is not None:
            stamp = datetime.fromisoformat(at)
            if until is not None and stamp > until:
                next_movement_at = (
                    stamp if next_movement_at is None else min(next_movement_at, stamp)
                )
                continue
            latest_movement_at = (
                stamp if latest_movement_at is None else max(latest_movement_at, stamp)
            )
            affects_balance = cutoff is None or stamp > cutoff
        else:
            affects_balance = True
        if kind == "correction":
            if affects_balance:
                balance = int(value or 0)
        elif kind == "entry":
            entries += 1
            if affects_balance:
                balance += 1
            if value is not None and value in departed:
                returns += 1
            departed.discard(value or "")
        else:
            exits += 1
            if affects_balance:
                balance = max(0, balance - 1)
            if value is not None:
                departed.add(value)
    return {
        "entries": entries,
        "exits": exits,
        "repeat_entry_count": returns,
        "balance": balance,
        "movement_state": "available" if measured else "unavailable",
        "latest_movement_at": latest_movement_at,
        "next_movement_at": next_movement_at,
    }


def _within(at: str, business_date: str) -> bool:
    return datetime.fromisoformat(at).astimezone(TIMEZONE).date().isoformat() == business_date
