"""Report helpers shared by the establishment report and saved-fixture tests."""

from datetime import UTC, datetime
from typing import Any
from uuid import uuid4

import numpy as np

from app.identity.establishment_registry import EstablishmentRegistry

OBSERVED = datetime(2026, 10, 10, 2, tzinfo=UTC)

SUBMITTED = datetime(2026, 11, 2, 2, tzinfo=UTC)

# The declaration a report's sender ticked and their signature: a short scrawl and an underline
# in a 600 x 180 box.
VERIFICATION: dict[str, Any] = {
    "declaration_version": "2026-12",
    "declaration_accepted": True,
    "signature": {
        "kind": "drawn",
        "width": 600,
        "height": 180,
        "strokes": [
            [[40, 120], [60, 70], [80, 120], [100, 70], [120, 120], [140, 80]],
            [[40, 150], [320, 140]],
        ],
    },
}


def observed(
    service: EstablishmentRegistry,
    key: str = "first",
    *,
    vector: np.ndarray | None = None,
) -> None:
    service.observe(
        observation_id=key,
        camera_id=1,
        track_key=key,
        kind="entry",
        qualified=True,
        first_at=OBSERVED,
        observed_at=OBSERVED,
        embedding=vector if vector is not None else np.array([1, 0, 0], dtype=np.float32),
    )


def request(repo: Any, count: int = 1, **changes: Any) -> dict[str, Any]:
    summary = repo.period_summary("October 2026")
    return {
        "report_id": "REP-ONE",
        "period": "October 2026",
        "now": SUBMITTED,
        "request_id": str(uuid4()),
        "expected_snapshot_version": summary["counting"]["snapshot_version"],
        "metrics": summary["metrics"],
        "submitted_by_name": "Ana Reyes",
        "submitted_by_first_name": "Ana",
        "submitted_by_last_name": "Reyes",
        "submitted_by_position": "Front desk officer",
        "verification": VERIFICATION,
        "payload": {
            "status": "Submitted",
            "demo": {
                "thisProvMale": str(count),
                "thisProvFemale": "0",
                "otherProvMale": "0",
                "otherProvFemale": "0",
                "foreignMale": "0",
                "foreignFemale": "0",
            },
        },
        **changes,
    }
