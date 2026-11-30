"""Camera starts stay owned by the operation and establishment that accepted them."""

import tempfile
import threading
import unittest
from collections.abc import Callable
from typing import Any, cast
from unittest.mock import patch

from support.cameras import FakePipeline, pipeline_config
from test_pipeline_manager import _profile

from app.camera.pipeline_manager import CameraPipelineRegistry
from app.config.camera_config import CameraStartRequest

WAIT = 5.0


def _wait_until(condition: Any, timeout: float = WAIT) -> bool:
    finished = threading.Event()
    deadline = threading.Timer(timeout, finished.set)
    deadline.start()
    try:
        while not finished.is_set():
            if condition():
                return True
            finished.wait(0.01)
        return bool(condition())
    finally:
        deadline.cancel()


class CancellablePipeline(FakePipeline):
    """A fake whose start waits for a gate and honours cancellation like the real manager."""

    gate: threading.Event
    entered: threading.Event
    cancelled_calls: int

    def start(self, config: CameraStartRequest, should_continue: Any = None) -> None:
        self.entered.set()
        self.gate.wait(WAIT)
        if should_continue is not None and not should_continue():
            self.cancelled_calls += 1
            return
        super().start(config)


class PipelineStartFencingTest(unittest.TestCase):
    def setUp(self) -> None:
        summary_worker = patch.object(CameraPipelineRegistry, "_start_summary_worker")
        summary_worker.start()
        self.addCleanup(summary_worker.stop)

    def test_start_racing_an_enterprise_switch_never_binds_the_next_start_to_the_old_scope(
        self,
    ) -> None:
        construction_started = threading.Event()
        release_construction = threading.Event()
        created: list[FakePipeline] = []

        def slow_factory(app_data_dir: str | None, camera_id: int | None = None) -> FakePipeline:
            pipeline = FakePipeline(app_data_dir, camera_id=camera_id)
            created.append(pipeline)
            if len(created) == 1:
                construction_started.set()
                release_construction.wait(WAIT)
            return pipeline

        with tempfile.TemporaryDirectory() as directory:
            registry = CameraPipelineRegistry(directory, pipeline_factory=slow_factory)
            registry.bind_enterprise("enterprise-a")
            self.assertTrue(registry.request_start(pipeline_config(1)))
            self.assertTrue(construction_started.wait(WAIT))

            registry.bind_enterprise("enterprise-b")
            release_construction.set()

            # The stale pipeline is discarded instead of being published for enterprise B.
            self.assertTrue(_wait_until(lambda: created[0].close_calls >= 1))
            self.assertTrue(
                _wait_until(lambda: registry.camera_states()["pending_camera_ids"] == [])
            )
            self.assertIsNone(registry.pipeline(1))
            self.assertFalse(created[0].running)

            self.assertTrue(registry.request_start(pipeline_config(1)))
            self.assertTrue(_wait_until(lambda: registry.pipeline(1) is not None))
            self.assertTrue(_wait_until(lambda: cast(FakePipeline, registry.pipeline(1)).running))
            fresh = cast(FakePipeline, registry.require_pipeline(1))
            self.assertIsNot(fresh, created[0])
            self.assertEqual(fresh.enterprise_id, "enterprise-b")
            registry_b = registry.establishment_repository().database
            self.assertEqual(fresh.establishment_registry.database.path, registry_b.path)

    def test_retained_pipeline_from_another_scope_is_replaced_not_reused(self) -> None:
        with tempfile.TemporaryDirectory() as directory:
            registry = CameraPipelineRegistry(directory, pipeline_factory=FakePipeline)
            registry.bind_enterprise("enterprise-a")
            registry.start(pipeline_config(1))
            first = cast(FakePipeline, registry.require_pipeline(1))
            # Simulate a pipeline recorded for another scope (e.g. one published by an older
            # build or a missed disposal).
            registry._pipeline_scopes[1] = "enterprise-z"

            self.assertTrue(registry.start(pipeline_config(1)))

            replacement = cast(FakePipeline, registry.require_pipeline(1))
            self.assertIsNot(replacement, first)
            self.assertEqual(first.close_calls, 1)
            self.assertTrue(replacement.running)

    def test_stop_then_identical_start_belongs_to_the_new_operation(self) -> None:
        gate = threading.Event()
        entered = threading.Event()

        class Pipeline(CancellablePipeline):
            pass

        Pipeline.gate = gate
        Pipeline.entered = entered
        Pipeline.cancelled_calls = 0

        with tempfile.TemporaryDirectory() as directory:
            registry = CameraPipelineRegistry(directory, pipeline_factory=Pipeline)
            registry.bind_enterprise("enterprise-a")
            config = pipeline_config(1)

            self.assertTrue(registry.request_start(config))
            self.assertTrue(entered.wait(WAIT))
            registry.stop(1)
            # Same configuration, new operation: it is accepted, not treated as a duplicate.
            self.assertTrue(registry.request_start(config))
            self.assertEqual(registry.camera_states()["pending_camera_ids"], [1])

            gate.set()

            self.assertTrue(
                _wait_until(lambda: registry.camera_states()["pending_camera_ids"] == [])
            )
            pipeline = cast(Pipeline, registry.require_pipeline(1))
            self.assertTrue(_wait_until(lambda: pipeline.running))
            # The superseded worker saw that it no longer owned the start and did nothing.
            self.assertEqual(pipeline.cancelled_calls, 1)
            self.assertEqual(pipeline.start_calls, 1)

    def test_stop_during_startup_leaves_the_camera_stopped(self) -> None:
        gate = threading.Event()
        entered = threading.Event()

        class Pipeline(CancellablePipeline):
            pass

        Pipeline.gate = gate
        Pipeline.entered = entered
        Pipeline.cancelled_calls = 0

        with tempfile.TemporaryDirectory() as directory:
            registry = CameraPipelineRegistry(directory, pipeline_factory=Pipeline)
            registry.bind_enterprise("enterprise-a")
            self.assertTrue(registry.request_start(pipeline_config(1)))
            self.assertTrue(entered.wait(WAIT))

            registry.stop(1)
            gate.set()

            pipeline = cast(Pipeline, registry.require_pipeline(1))
            self.assertTrue(_wait_until(lambda: pipeline.cancelled_calls == 1))
            self.assertFalse(pipeline.running)
            self.assertEqual(registry.camera_states()["pending_camera_ids"], [])

    def test_deleting_a_camera_cancels_a_start_that_has_no_pipeline_yet(self) -> None:
        construction_started = threading.Event()
        release_construction = threading.Event()
        created: list[FakePipeline] = []

        def slow_factory(app_data_dir: str | None, camera_id: int | None = None) -> FakePipeline:
            pipeline = FakePipeline(app_data_dir, camera_id=camera_id)
            created.append(pipeline)
            construction_started.set()
            release_construction.wait(WAIT)
            return pipeline

        with tempfile.TemporaryDirectory() as directory:
            registry = CameraPipelineRegistry(directory, pipeline_factory=slow_factory)
            registry.bind_enterprise("enterprise-a")
            registry.replace_camera_profiles([_profile(1)])
            self.assertTrue(registry.request_start(pipeline_config(1)))
            self.assertTrue(construction_started.wait(WAIT))

            registry.replace_camera_profiles([])
            self.assertEqual(registry.camera_states()["pending_camera_ids"], [])
            release_construction.set()

            self.assertTrue(_wait_until(lambda: created[0].close_calls == 1))
            self.assertIsNone(registry.pipeline(1))
            self.assertFalse(created[0].running)


class StopOrderingTest(unittest.TestCase):
    def setUp(self) -> None:
        summary_worker = patch.object(CameraPipelineRegistry, "_start_summary_worker")
        summary_worker.start()
        self.addCleanup(summary_worker.stop)

    def test_a_stop_in_progress_never_stops_a_newer_start(self) -> None:
        stopping = threading.Event()
        finish_stop = threading.Event()

        class SlowStop(FakePipeline):
            block_stop = False

            def stop(self, *, persist_if: Callable[[], bool] | None = None) -> None:
                if self.block_stop:
                    stopping.set()
                    finish_stop.wait(WAIT)
                super().stop(persist_if=persist_if)

        with tempfile.TemporaryDirectory() as directory:
            registry = CameraPipelineRegistry(directory, pipeline_factory=SlowStop)
            registry.bind_enterprise("enterprise-a")
            registry.start(pipeline_config(1))
            pipeline = cast(SlowStop, registry.require_pipeline(1))
            pipeline.block_stop = True

            stop = threading.Thread(target=registry.stop, args=(1,))
            stop.start()
            self.assertTrue(stopping.wait(WAIT))
            pipeline.block_stop = False
            # The operator starts the camera again while the earlier Stop is still stopping.
            self.assertTrue(registry.request_start(pipeline_config(1)))
            finish_stop.set()
            stop.join(WAIT)

            self.assertTrue(
                _wait_until(lambda: registry.camera_states()["pending_camera_ids"] == [])
            )
            self.assertTrue(pipeline.running)


class CancelledStartStateTest(unittest.TestCase):
    def test_a_stopped_camera_is_not_marked_failed_by_its_cancelled_probe(self) -> None:
        from app.camera.camera_manager import CameraProcessingManager

        probing = threading.Event()
        finish_probe = threading.Event()
        wanted = {"start": True}

        def failing_probe(config: Any) -> tuple[bool, str]:
            probing.set()
            finish_probe.wait(WAIT)
            return False, "Camera stream could not be opened."

        with tempfile.TemporaryDirectory() as directory:
            manager = CameraProcessingManager(directory, camera_id=1)
            try:
                manager.bind_enterprise("enterprise-a", restore_session=False)
                with patch.object(manager, "_validate_config_stream", failing_probe):
                    starter = threading.Thread(
                        target=lambda: manager.start(
                            pipeline_config(1), should_continue=lambda: wanted["start"]
                        )
                    )
                    starter.start()
                    self.assertTrue(probing.wait(WAIT))
                    # The operator presses Stop while the camera is still being probed.
                    wanted["start"] = False
                    manager.stop()
                    finish_probe.set()
                    starter.join(WAIT)

                self.assertEqual(manager.counts()["status"], "stopped")
                saved = manager._session_store.load_session() or {}
                self.assertEqual(saved.get("status"), "stopped")
            finally:
                manager.close()


class SummaryWorkerTest(unittest.TestCase):
    def test_concurrent_starts_create_one_summary_worker(self) -> None:
        started: list[threading.Thread] = []
        release = threading.Event()

        def summary_loop(self: CameraPipelineRegistry) -> None:
            started.append(threading.current_thread())
            release.wait(WAIT)

        with (
            tempfile.TemporaryDirectory() as directory,
            patch.object(CameraPipelineRegistry, "_summary_loop", summary_loop),
        ):
            registry = CameraPipelineRegistry(directory, pipeline_factory=FakePipeline)
            barrier = threading.Barrier(8)

            def start_worker() -> None:
                barrier.wait(WAIT)
                registry._start_summary_worker()

            threads = [threading.Thread(target=start_worker) for _ in range(8)]
            for thread in threads:
                thread.start()
            for thread in threads:
                thread.join(WAIT)
            try:
                self.assertTrue(_wait_until(lambda: len(started) >= 1))
                self.assertEqual(len(started), 1)
            finally:
                release.set()


if __name__ == "__main__":
    unittest.main()


class RecheckRegressionsTest(unittest.TestCase):
    def setUp(self) -> None:
        summary_worker = patch.object(CameraPipelineRegistry, "_start_summary_worker")
        summary_worker.start()
        self.addCleanup(summary_worker.stop)

    def test_a_start_paused_at_its_initial_stop_writes_nothing_after_close(self) -> None:
        from app.camera.camera_manager import CameraProcessingManager

        with tempfile.TemporaryDirectory() as directory:
            manager = CameraProcessingManager(directory, camera_id=1)
            manager.bind_enterprise("enterprise-a", restore_session=False)
            original_stop = manager.stop
            paused, release = threading.Event(), threading.Event()
            calls = {"count": 0}

            def stop(**kwargs: Any) -> None:
                calls["count"] += 1
                if calls["count"] == 1:
                    paused.set()
                    release.wait(WAIT)
                original_stop(**kwargs)

            # A configured camera whose last attempt failed, with a crossing still pending.
            manager._config = pipeline_config(1)
            with manager._lock:
                manager._persist_session_locked()
            manager._session_store.append_event(
                {
                    "event_id": "pending-entry",
                    "camera_id": 1,
                    "direction": "entry",
                    "reid_decision": "pending",
                    "identity_confidence": "pending",
                }
            )

            with (
                patch.object(manager, "stop", stop),
                patch.object(manager, "_validate_config_stream", lambda config: (True, "ok")),
            ):
                starter = threading.Thread(target=lambda: manager.start(pipeline_config(1)))
                starter.start()
                self.assertTrue(paused.wait(WAIT))
                # An enterprise switch disposes the pipeline while its start is paused.
                manager.close()
                closed_state = manager._session_store.load_session() or {}
                release.set()
                starter.join(WAIT)

            saved = manager._session_store.load_session() or {}
            # Nothing was written after close: not the session, not the pending ledger entry.
            self.assertEqual(saved.get("updated_at"), closed_state.get("updated_at"))
            self.assertNotEqual(saved.get("status"), "starting")
            self.assertFalse(saved.get("running"))
            with manager._session_store._data_store._connection() as db:
                decision = db.execute(
                    "select reid_decision from count_events where event_id='pending-entry'"
                ).fetchone()[0]
            self.assertEqual(decision, "pending")

    def test_stop_all_never_stops_a_start_accepted_for_a_later_camera(self) -> None:
        stopping = threading.Event()
        finish_stop = threading.Event()

        class SlowStop(FakePipeline):
            block_stop = False

            def stop(self, *, persist_if: Callable[[], bool] | None = None) -> None:
                if self.block_stop:
                    stopping.set()
                    finish_stop.wait(WAIT)
                super().stop(persist_if=persist_if)

        with tempfile.TemporaryDirectory() as directory:
            registry = CameraPipelineRegistry(directory, pipeline_factory=SlowStop)
            registry.bind_enterprise("enterprise-a")
            registry.start(pipeline_config(1))
            registry.start(pipeline_config(2))
            cast(SlowStop, registry.require_pipeline(1)).block_stop = True

            stop_all = threading.Thread(target=registry.stop_all)
            stop_all.start()
            self.assertTrue(stopping.wait(WAIT))
            cast(SlowStop, registry.require_pipeline(1)).block_stop = False
            # While Stop All is still stopping camera 1, the operator starts camera 2 again.
            self.assertTrue(registry.request_start(pipeline_config(2)))
            changed = pipeline_config(2).model_copy(update={"processing_profile": "balanced"})
            self.assertTrue(registry.request_start(changed))
            finish_stop.set()
            stop_all.join(WAIT)

            second = cast(SlowStop, registry.require_pipeline(2))
            self.assertTrue(
                _wait_until(lambda: registry.camera_states()["pending_camera_ids"] == [])
            )
            self.assertTrue(second.running)
            self.assertIs(second.config, changed)
            self.assertFalse(registry.require_pipeline(1).running)
