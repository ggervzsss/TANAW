"""Short-lived caching for values that status polls read many times a second."""

from collections.abc import Callable
from threading import Lock
from time import monotonic

# Model files do not change while the service runs; a developer replacing one is picked up
# within this long. Selection at camera start always checks the files themselves.
STATUS_CACHE_SECONDS = 60.0


class TimedValue[T]:
    """A value recomputed at most every ``max_age`` seconds."""

    def __init__(self, compute: Callable[[], T], max_age: float = STATUS_CACHE_SECONDS) -> None:
        self._compute = compute
        self._max_age = max_age
        self._lock = Lock()
        self._value: tuple[float, T] | None = None

    def get(self) -> T:
        with self._lock:
            cached = self._value
            if cached is not None and monotonic() - cached[0] < self._max_age:
                return cached[1]
            value = self._compute()
            self._value = (monotonic(), value)
            return value
