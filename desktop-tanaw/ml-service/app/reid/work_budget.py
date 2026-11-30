"""Capture-time allowance shared by all fast appearance requests on a camera."""

FAST_REID_SAMPLES_PER_SECOND = 1.0
_FAST_REID_BURST = 3


class FastReIdBudget:
    def __init__(self) -> None:
        self._remaining = float(_FAST_REID_BURST)
        self._last_at: float | None = None

    def available(self, capture_at: float) -> float:
        elapsed = max(0.0, capture_at - self._last_at) if self._last_at is not None else 0.0
        return min(
            float(_FAST_REID_BURST), self._remaining + FAST_REID_SAMPLES_PER_SECOND * elapsed
        )

    def admit(self, capture_at: float) -> None:
        self._remaining = max(0.0, self.available(capture_at) - 1)
        if self._last_at is None or capture_at > self._last_at:
            self._last_at = capture_at
