"""Deterministic driver for the live ReID queue with simulated inference time."""

from __future__ import annotations

import queue
from collections.abc import Callable
from typing import Literal, Unpack

from app.reid.async_worker import (
    FAST_REID_WORK_MAX_AGE_SECONDS,
    ReIdQueueCore,
    ReIdTask,
    ReIdTaskArguments,
)
from app.reid.person_reid import PersonReIdentifier

type ReIdQueueMode = Literal["sync", "live"]

FAST_LATENCY_SECONDS = 0.20
QUALITY_LATENCY_SECONDS = 0.45
FINAL_DRAIN_SECONDS = 0.50


class ReplayQueue(ReIdQueueCore):
    """One in-flight task per head. Completions at a poll timestamp precede the poll."""

    def __init__(
        self,
        reidentifier: PersonReIdentifier,
        *,
        capacity: int,
        latency: float,
        clock: Callable[[], float],
        max_queue_age: float = FAST_REID_WORK_MAX_AGE_SECONDS,
    ) -> None:
        super().__init__(reidentifier, capacity, clock=clock, max_queue_age=max_queue_age)
        self.latency = latency
        self._in_flight: tuple[ReIdTask, float] | None = None

    def submit(self, **kwargs: Unpack[ReIdTaskArguments]) -> bool:
        now = self._clock()
        self.advance(now)
        accepted = super().submit(**kwargs)
        if accepted:
            self.advance(now)
        return accepted

    def advance(self, until: float) -> None:
        available_at = until
        while True:
            if self._in_flight is not None:
                task, completed_at = self._in_flight
                if completed_at > until:
                    return
                self._execute(task, completed_at=completed_at)
                self._in_flight = None
                available_at = completed_at
            try:
                queued = self._tasks.get_nowait()
            except queue.Empty:
                return
            if queued is not None:
                started_at = max(available_at, queued.requested_at)
                if self._can_run(queued, started_at):
                    self._in_flight = queued, started_at + self.latency

    def status(self) -> dict[str, int | float | bool | None]:
        return self._status(alive=not self._stopping.is_set())

    def close(self, timeout: float = 2.0) -> None:
        self._stop()
        if self._in_flight is not None:
            self._record_outcome("cancelled")
            self._in_flight = None


def queue_schedule(mode: ReIdQueueMode) -> dict[str, object]:
    return {
        "mode": mode,
        "fast_latency_seconds": FAST_LATENCY_SECONDS if mode == "live" else 0,
        "quality_latency_seconds": QUALITY_LATENCY_SECONDS if mode == "live" else 0,
        "poll": "manager frame polls; doorway once more at the final drain deadline",
        "final_drain_seconds": FINAL_DRAIN_SECONDS if mode == "live" else 0,
    }
