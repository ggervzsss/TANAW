import logging
import queue
import threading
from collections import Counter, deque
from collections.abc import Callable
from dataclasses import dataclass
from time import monotonic
from typing import NotRequired, TypedDict

import numpy as np

from app.reid.person_reid import PersonReIdentifier

logger = logging.getLogger(__name__)


FAST_REID_WORK_MAX_AGE_SECONDS = 2.5
QUALITY_REID_WORK_MAX_AGE_SECONDS = 6.0
REID_POLL_MAX_AGE_SECONDS = 5.0
REID_ABSOLUTE_MAX_AGE_SECONDS = 8.0
REID_DEGRADED_CONSECUTIVE_ATTEMPTS = 3


@dataclass(frozen=True)
class ReIdGeneration:
    stream: int
    run: str | None


class ReIdTaskArguments(TypedDict):
    session_id: int
    track_id: int
    source_track_id: int
    crop: np.ndarray
    quality: float
    requested_at: float
    generation: NotRequired[ReIdGeneration | None]
    doorway_bank_frame: NotRequired[int | None]


@dataclass(frozen=True)
class ReIdTask:
    session_id: int
    track_id: int
    source_track_id: int
    crop: np.ndarray
    quality: float
    requested_at: float
    generation: ReIdGeneration | None = None
    doorway_bank_frame: int | None = None


@dataclass(frozen=True)
class ReIdResult:
    session_id: int
    track_id: int
    source_track_id: int
    embedding: np.ndarray | None
    quality: float
    requested_at: float
    completed_at: float
    generation: ReIdGeneration | None = None
    doorway_bank_frame: int | None = None


def summarize_reid_outcomes(detail: dict[str, int]) -> dict[str, int]:
    """Use these names in replay, benchmark and future service diagnostics.

    Accepted counts submissions admitted to a queue. Stale, failed and cancelled
    work may already have been admitted. Rejected work was never admitted.
    """
    return detail | {
        "stale": sum(count for reason, count in detail.items() if reason.startswith("stale_")),
        "rejected": sum(
            detail[key]
            for key in (
                "full_queue_drop",
                "duplicate_submission",
                "invalid_submission",
                "invalid_crop",
            )
        ),
        "failed": detail["failed_inference"] + detail["empty_inference"],
    }


class ReIdQueueCore:
    """Admission and completion shared by the threaded and deterministic drivers."""

    def __init__(
        self,
        reidentifier: PersonReIdentifier,
        max_queue_size: int,
        *,
        clock: Callable[[], float] = monotonic,
        max_queue_age: float = FAST_REID_WORK_MAX_AGE_SECONDS,
    ) -> None:
        self._reidentifier = reidentifier
        self._clock = clock
        self._max_queue_age = max_queue_age
        self._outcomes: Counter[str] = Counter()
        self._tasks: queue.Queue[ReIdTask | None] = queue.Queue(maxsize=max_queue_size)
        self._results: queue.SimpleQueue[ReIdResult] = queue.SimpleQueue()
        self._pending: set[tuple[int, int]] = set()
        self._lock = threading.Lock()
        self._dropped = 0
        self._cleared = 0
        self._completed = 0
        self._consecutive_unusable = 0
        self._latencies_ms: deque[float] = deque(maxlen=128)
        self._stopping = threading.Event()
        self._active_session_id: int | None = None
        self._session_managed = False

    def _accepts_session(self, session_id: int) -> bool:
        return not self._session_managed or self._active_session_id == session_id

    def submit(
        self,
        *,
        session_id: int,
        track_id: int,
        source_track_id: int,
        crop: np.ndarray,
        quality: float,
        requested_at: float,
        generation: ReIdGeneration | None = None,
        doorway_bank_frame: int | None = None,
    ) -> bool:
        key = (session_id, track_id)
        task = ReIdTask(
            session_id=session_id,
            track_id=track_id,
            source_track_id=source_track_id,
            crop=crop,
            quality=quality,
            requested_at=requested_at,
            generation=generation,
            doorway_bank_frame=doorway_bank_frame,
        )
        with self._lock:
            if self._stopping.is_set() or not self._accepts_session(session_id):
                self._outcomes["invalid_submission"] += 1
                return False
            if key in self._pending:
                self._outcomes["duplicate_submission"] += 1
                return False
            try:
                self._tasks.put_nowait(task)
            except queue.Full:
                self._dropped += 1
                self._outcomes["full_queue_drop"] += 1
                return False
            self._pending.add(key)
            self._outcomes["accepted"] += 1
            return True

    def poll(self, session_id: int) -> list[ReIdResult]:
        results: list[ReIdResult] = []
        while True:
            try:
                result = self._results.get_nowait()
            except queue.Empty:
                break
            if result.session_id == session_id:
                results.append(result)
            else:
                self._record_outcome("stale_session")
        return results

    def record_stale_session(self) -> None:
        self._record_outcome("stale_session")

    def _record_outcome(self, key: str) -> None:
        with self._lock:
            self._outcomes[key] += 1

    def outcomes(self) -> dict[str, int]:
        with self._lock:
            return {
                key: self._outcomes[key]
                for key in (
                    "accepted",
                    "full_queue_drop",
                    "duplicate_submission",
                    "invalid_submission",
                    "failed_inference",
                    "empty_inference",
                    "stale_session",
                    "cancelled",
                    "stale_queue_age",
                )
            }

    def _status(self, *, alive: bool) -> dict[str, int | float | bool | None]:
        with self._lock:
            latencies = sorted(self._latencies_ms)
            return {
                "reid_queue_depth": self._tasks.qsize(),
                "reid_tasks_pending": len(self._pending),
                "reid_tasks_dropped": self._dropped,
                "reid_tasks_cleared": self._cleared,
                "reid_tasks_completed": self._completed,
                "reid_tasks_failed": self._outcomes["failed_inference"],
                "reid_tasks_empty": self._outcomes["empty_inference"],
                "reid_evidence_degraded": (
                    self._consecutive_unusable >= REID_DEGRADED_CONSECUTIVE_ATTEMPTS
                ),
                "reid_worker_alive": alive,
                "reid_worker_p50_ms": _percentile(latencies, 0.50),
                "reid_worker_p95_ms": _percentile(latencies, 0.95),
            }

    def begin_session(self, session_id: int) -> None:
        with self._lock:
            cleared_tasks = self._clear_queue()
            cleared_results = self._clear_results()
            self._session_managed = True
            self._active_session_id = session_id
            self._outcomes.clear()
            self._outcomes["cancelled"] = cleared_tasks
            self._outcomes["stale_session"] = cleared_results
            self._dropped = 0
            self._cleared = cleared_tasks
            self._completed = 0
            self._consecutive_unusable = 0
            self._latencies_ms.clear()
            self._pending.clear()

    def end_session(self, session_id: int) -> None:
        with self._lock:
            cleared_tasks = self._clear_queue(session_id)
            cleared_results = self._clear_results(session_id)
            if self._active_session_id == session_id:
                self._active_session_id = None
                self._consecutive_unusable = 0
            self._pending = {key for key in self._pending if key[0] != session_id}
            self._cleared += cleared_tasks
            self._outcomes["cancelled"] += cleared_tasks
            self._outcomes["stale_session"] += cleared_results

    def _stop(self) -> None:
        self._stopping.set()
        cleared_tasks = self._clear_queue()
        with self._lock:
            self._pending.clear()
            self._cleared += cleared_tasks
            self._outcomes["cancelled"] += cleared_tasks

    def _can_run(self, task: ReIdTask, started_at: float) -> bool:
        with self._lock:
            if not self._accepts_session(task.session_id):
                reason = "cancelled"
            elif started_at - task.requested_at > self._max_queue_age:
                reason = "stale_queue_age"
            else:
                return True
            self._pending.discard((task.session_id, task.track_id))
            self._outcomes[reason] += 1
            return False

    def _execute(self, task: ReIdTask, *, completed_at: float | None = None) -> None:
        outcome = None
        try:
            result = self._reidentifier.embed_crop(task.crop)
        except Exception:
            # One bad crop must not end the worker and every later identification.
            logger.exception("Visitor appearance embedding failed.")
            outcome = "failed_inference"
            result = None
        else:
            if result is None:
                outcome = "empty_inference"
        if completed_at is None:
            completed_at = self._clock()
        with self._lock:
            self._pending.discard((task.session_id, task.track_id))
            if not self._accepts_session(task.session_id):
                self._outcomes["stale_session"] += 1
                return
            if outcome is not None:
                self._outcomes[outcome] += 1
                self._consecutive_unusable += 1
            else:
                self._completed += 1
                self._consecutive_unusable = 0
                self._latencies_ms.append((completed_at - task.requested_at) * 1000.0)
            self._results.put(
                ReIdResult(
                    session_id=task.session_id,
                    track_id=task.track_id,
                    source_track_id=task.source_track_id,
                    embedding=result.embedding if result is not None else None,
                    quality=task.quality,
                    requested_at=task.requested_at,
                    completed_at=completed_at,
                    generation=task.generation,
                    doorway_bank_frame=task.doorway_bank_frame,
                )
            )

    def _clear_queue(self, session_id: int | None = None) -> int:
        cleared = 0
        kept: list[ReIdTask | None] = []
        while True:
            try:
                task = self._tasks.get_nowait()
            except queue.Empty:
                break
            if task is None:
                if session_id is None:
                    cleared += 1
                else:
                    kept.append(task)
                continue
            if session_id is None or task.session_id == session_id:
                cleared += 1
            else:
                kept.append(task)

        for task in kept:
            try:
                self._tasks.put_nowait(task)
            except queue.Full:
                cleared += 1
        return cleared

    def _clear_results(self, session_id: int | None = None) -> int:
        cleared = 0
        kept: list[ReIdResult] = []
        while True:
            try:
                result = self._results.get_nowait()
            except queue.Empty:
                break
            if session_id is not None and result.session_id != session_id:
                kept.append(result)
            else:
                cleared += 1
        for result in kept:
            self._results.put(result)
        return cleared


class AsyncReIdWorker(ReIdQueueCore):
    def __init__(
        self,
        reidentifier: PersonReIdentifier,
        max_queue_size: int = 2,
        *,
        clock: Callable[[], float] = monotonic,
        max_queue_age: float = FAST_REID_WORK_MAX_AGE_SECONDS,
    ) -> None:
        super().__init__(reidentifier, max_queue_size, clock=clock, max_queue_age=max_queue_age)
        self._thread = threading.Thread(target=self._run, name="tanaw-reid-worker", daemon=True)
        self._thread.start()

    def status(self) -> dict[str, int | float | bool | None]:
        return self._status(alive=self._thread.is_alive())

    def close(self, timeout: float = 2.0) -> None:
        self._stop()
        while True:
            try:
                self._tasks.put_nowait(None)
                break
            except queue.Full:
                cleared_tasks = self._clear_queue()
                with self._lock:
                    self._cleared += cleared_tasks
                    self._outcomes["cancelled"] += cleared_tasks

        if self._thread is not threading.current_thread():
            self._thread.join(timeout=timeout)
            if self._thread.is_alive():
                logger.warning("ReID worker thread did not stop cleanly.")

    def _run(self) -> None:
        while True:
            task = self._tasks.get()
            if task is None:
                return
            if self._can_run(task, self._clock()):
                self._execute(task)
                if self._stopping.is_set():
                    return


def _percentile(values: list[float], quantile: float) -> float | None:
    if not values:
        return None
    index = min(len(values) - 1, max(0, int(round((len(values) - 1) * quantile))))
    return float(values[index])
