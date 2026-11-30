from threading import Event

import numpy as np
import pytest

from app.camera.camera_manager import FAST_REID_QUEUE_SIZE, QUALITY_REID_QUEUE_SIZE
from app.evaluation.replay_queue import ReplayQueue
from app.reid.async_worker import AsyncReIdWorker, ReIdQueueCore
from app.reid.person_reid import EmbeddingResult, PersonReIdentifier

CROP = np.zeros((2, 2, 3), dtype=np.uint8)
VECTOR = np.array([1.0, 0.0], dtype=np.float32)


def submit(worker: ReIdQueueCore, session: int, track: int, now: float = 0) -> bool:
    return worker.submit(
        session_id=session,
        track_id=track,
        source_track_id=track,
        crop=CROP,
        quality=1.0,
        requested_at=now,
    )


@pytest.mark.parametrize(
    "capacity", [FAST_REID_QUEUE_SIZE, QUALITY_REID_QUEUE_SIZE], ids=["fast", "quality"]
)
def test_threaded_queue_capacity_generation_and_bounded_shutdown(
    capacity: int, monkeypatch: pytest.MonkeyPatch
) -> None:
    first_started = Event()
    second_started = Event()
    first_release = Event()
    second_release = Event()
    model = PersonReIdentifier()
    calls = 0

    def embed(_: np.ndarray) -> EmbeddingResult:
        nonlocal calls
        calls += 1
        if calls == 1:
            first_started.set()
            assert first_release.wait(5)
        else:
            second_started.set()
            assert second_release.wait(5)
        return EmbeddingResult(VECTOR, 0.0)

    monkeypatch.setattr(model, "embed_crop", embed)
    worker = AsyncReIdWorker(model, max_queue_size=capacity, clock=lambda: 0.5)
    try:
        worker.begin_session(1)
        assert submit(worker, 1, 1)
        assert first_started.wait(5)
        for i in range(capacity):
            assert submit(worker, 1, i + 2)
        assert worker.status()["reid_queue_depth"] == capacity
        assert worker.status()["reid_tasks_pending"] == capacity + 1
        assert not submit(worker, 1, 1)
        assert not submit(worker, 2, 1)
        assert not submit(worker, 1, capacity + 2)
        outcomes = worker.outcomes()
        assert outcomes["accepted"] == capacity + 1
        assert outcomes["duplicate_submission"] == 1
        assert outcomes["invalid_submission"] == 1
        assert outcomes["full_queue_drop"] == 1

        worker.begin_session(2)
        assert worker.status()["reid_tasks_cleared"] == capacity
        assert submit(worker, 2, 1)
        assert submit(worker, 2, 2)
        first_release.set()
        assert second_started.wait(5)
        assert worker.poll(2) == []
        assert worker.outcomes()["stale_session"] == 1

        # A blocked inference may outlive the bounded join. Waiting tasks are cancelled.
        worker.close(timeout=0.01)
        assert worker.status()["reid_worker_alive"] is True
        assert worker.status()["reid_queue_depth"] in (0, 1)  # shutdown sentinel
        assert worker.outcomes()["cancelled"] == capacity + 1
        second_release.set()
        worker._thread.join(timeout=5)
        assert worker.status()["reid_worker_alive"] is False
        assert [(r.session_id, r.track_id, r.completed_at) for r in worker.poll(2)] == [(2, 1, 0.5)]
        assert calls == 2
    finally:
        first_release.set()
        second_release.set()
        worker.close()


def test_tick_orders_completion_admission_and_poll_with_fake_time(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    model = PersonReIdentifier()
    outcomes = iter((EmbeddingResult(VECTOR, 0), RuntimeError("synthetic failure"), None))

    def embed(_: np.ndarray) -> EmbeddingResult | None:
        result = next(outcomes)
        if isinstance(result, Exception):
            raise result
        return result

    monkeypatch.setattr(model, "embed_crop", embed)
    now = 0.0
    worker = ReplayQueue(model, capacity=1, latency=0.5, clock=lambda: now)
    worker.begin_session(1)
    assert submit(worker, 1, 1)
    assert submit(worker, 1, 2)
    assert not submit(worker, 1, 1)
    assert not submit(worker, 1, 3)
    now = 0.5
    assert submit(worker, 1, 3, now)
    [first] = worker.poll(1)
    assert first.completed_at == 0.5
    assert first.embedding is not None
    now = 1.5
    worker.advance(now)
    assert [(r.track_id, r.completed_at) for r in worker.poll(1)] == [(2, 1.0), (3, 1.5)]
    assert worker.outcomes() == {
        "accepted": 3,
        "full_queue_drop": 1,
        "duplicate_submission": 1,
        "invalid_submission": 0,
        "failed_inference": 1,
        "empty_inference": 1,
        "stale_session": 0,
        "stale_queue_age": 0,
        "cancelled": 0,
    }
    assert worker.status()["reid_tasks_completed"] == 1
    assert worker.status()["reid_tasks_failed"] == 1
    assert worker.status()["reid_tasks_empty"] == 1
    assert worker.status()["reid_evidence_degraded"] is False


def test_persistent_reid_evidence_degradation_recovers_on_success(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    model = PersonReIdentifier()
    results = iter((None, ValueError("synthetic failure"), None, EmbeddingResult(VECTOR, 0)))

    def embed(_: np.ndarray) -> EmbeddingResult | None:
        result = next(results)
        if isinstance(result, Exception):
            raise result
        return result

    monkeypatch.setattr(model, "embed_crop", embed)
    worker = ReplayQueue(model, capacity=1, latency=0, clock=lambda: 0)
    worker.begin_session(1)
    for track in range(1, 4):
        assert submit(worker, 1, track)
        assert worker.status()["reid_evidence_degraded"] is (track == 3)
    assert worker.status()["reid_tasks_completed"] == 0
    assert worker.status()["reid_tasks_failed"] == 1
    assert worker.status()["reid_tasks_empty"] == 2

    assert submit(worker, 1, 4)
    assert worker.status()["reid_evidence_degraded"] is False
    assert worker.status()["reid_tasks_completed"] == 1
    worker.begin_session(2)
    assert worker.status()["reid_tasks_completed"] == 0
    assert worker.status()["reid_tasks_failed"] == 0
    assert worker.status()["reid_tasks_empty"] == 0


def test_queue_age_expires_waiting_work_before_inference(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    model = PersonReIdentifier()
    calls: list[np.ndarray] = []

    def embed(crop: np.ndarray) -> EmbeddingResult:
        calls.append(crop)
        return EmbeddingResult(VECTOR, 0)

    monkeypatch.setattr(model, "embed_crop", embed)
    now = 0.0
    worker = ReplayQueue(model, capacity=1, latency=0.8, clock=lambda: now, max_queue_age=0.5)
    worker.begin_session(1)
    assert submit(worker, 1, 1)
    assert submit(worker, 1, 2)

    now = 0.8
    worker.advance(now)
    assert [result.track_id for result in worker.poll(1)] == [1]
    assert len(calls) == 1
    outcomes = worker.outcomes()
    assert outcomes["accepted"] == 2
    assert outcomes["stale_queue_age"] == 1
    assert outcomes["full_queue_drop"] == outcomes["failed_inference"] == 0
