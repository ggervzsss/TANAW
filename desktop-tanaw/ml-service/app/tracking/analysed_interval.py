"""Capture-time cadence estimates for one camera's analysed frames."""

from collections import deque
from math import isfinite
from statistics import median

_MIN_INTERVALS = 3
_WINDOW_SIZE = 7
ANALYSED_DISCONTINUITY_SECONDS = 5.0


class AnalysedIntervalEstimator:
    """Use the median of recent intervals once three have been observed.

    Only strictly increasing, finite capture timestamps contribute. A long gap
    restarts warmup without feeding the gap into the median. Its actual duration
    remains available for decisions about the current frame. On reconnect or
    restart call reset() before accepting the new stream's first frame.
    """

    def __init__(self) -> None:
        self._intervals: deque[float] = deque(maxlen=_WINDOW_SIZE)
        self.reset()

    def reset(self) -> None:
        self._last_capture: float | None = None
        self.latest_seconds: float | None = None
        self._intervals.clear()

    @property
    def last_capture_at(self) -> float | None:
        return self._last_capture

    def observe(self, capture_at: float) -> bool:
        if not isfinite(capture_at):
            return False
        if self._last_capture is not None:
            elapsed = capture_at - self._last_capture
            if elapsed <= 0:
                return False
            self.latest_seconds = elapsed
            if elapsed > ANALYSED_DISCONTINUITY_SECONDS:
                self._intervals.clear()
            else:
                self._intervals.append(elapsed)
        self._last_capture = capture_at
        return True

    @property
    def estimate_seconds(self) -> float | None:
        if len(self._intervals) < _MIN_INTERVALS:
            return None
        return median(self._intervals)

    @property
    def longest_recent_seconds(self) -> float:
        return max(self._intervals, default=0.0)
