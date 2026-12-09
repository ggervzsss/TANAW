"""Made-up handwritten signatures for the mock dataset's reports.

Each submitter gets the same looping scrawl on every run: one stroke per word of their name and
an underline, drawn in the same box the desktop app records signatures in.
"""

import math
from typing import Any

from app.features.mock_data.seeds import seeded_random
from app.features.reporting.declaration import REPORT_DECLARATION_VERSION

SIGNATURE_WIDTH = 600
SIGNATURE_HEIGHT = 180


def mock_signature(name: str) -> dict[str, Any]:
    """A deterministic signature for ``name`` as the desktop sends it: strokes of [x, y] points."""
    rng = seeded_random("signature", name)
    strokes: list[list[list[int]]] = []
    x = 36.0
    words = name.split()[:3] or ["Signed"]
    for index, word in enumerate(words):
        letters = max(3, min(len(word), 9))
        span = letters * rng.uniform(16, 22)
        amplitude = rng.uniform(24, 40) * (1.25 if index == 0 else 1.0)
        baseline = SIGNATURE_HEIGHT * 0.62 + rng.uniform(-8, 8)
        steps = letters * 8
        stroke: list[list[int]] = []
        for step in range(steps + 1):
            t = step / steps
            angle = t * letters * 2 * math.pi
            px = x + t * span + 7 * math.cos(angle)
            py = baseline - amplitude * 0.5 * (1 - math.cos(angle)) * (0.7 + 0.3 * math.sin(t * 5))
            stroke.append([_clamp(px, SIGNATURE_WIDTH), _clamp(py, SIGNATURE_HEIGHT)])
        strokes.append(stroke)
        x += span + rng.uniform(18, 30)
    underline_y = SIGNATURE_HEIGHT * 0.8
    strokes.append(
        [
            [
                _clamp(40 + step * (x - 40) / 12, SIGNATURE_WIDTH),
                _clamp(underline_y - step, SIGNATURE_HEIGHT),
            ]
            for step in range(13)
        ]
    )
    return {"width": SIGNATURE_WIDTH, "height": SIGNATURE_HEIGHT, "strokes": strokes}


def mock_declaration() -> dict[str, Any]:
    """The declaration every mock report's submitter acknowledged."""
    return {"version": REPORT_DECLARATION_VERSION, "accepted": True}


def _clamp(value: float, limit: int) -> int:
    return max(0, min(limit, round(value)))
