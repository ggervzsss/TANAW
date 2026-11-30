import asyncio
import threading
import time
import unittest
from collections.abc import AsyncGenerator
from contextlib import ExitStack
from pathlib import Path
from tempfile import TemporaryDirectory
from typing import cast
from unittest.mock import patch

import cv2
import numpy as np
from fastapi import Request

from app.camera.camera_manager import CameraProcessingManager
from app.camera.models import ProcessingSession
from app.camera.pipeline_manager import CameraPipelineRegistry
from app.config.camera_config import CameraStartRequest
from app.main import build_camera_state_envelope, camera_states, create_app, stream


def body_frames(body: object) -> AsyncGenerator[bytes, None]:
    """The stream route's body is its frames() async generator."""
    return cast(AsyncGenerator[bytes, None], body)


class LiveCameraStreamTest(unittest.IsolatedAsyncioTestCase):
    async def test_stream_waits_for_real_camera_frames_across_start_reconnect_and_restart(self):
        with TemporaryDirectory() as directory, ExitStack() as resources:
            manager = CameraProcessingManager(directory, camera_id=1)
            resources.callback(manager.close)
            manager.bind_enterprise("test-camera-stream", "Test stream")
            registry = CameraPipelineRegistry(directory)
            registry._pipelines[1] = manager
            request = Request({"type": "http", "app": create_app(registry=registry)})
            config = CameraStartRequest(
                camera_id=1,
                stream_url="rtsp://192.0.2.1/stream2",
                analysis_mode="open_space",
                preview_only=True,
            )
            validation_started = threading.Event()
            finish_validation = threading.Event()

            def validate(_config: object) -> tuple[bool, str]:
                validation_started.set()
                self.assertTrue(finish_validation.wait(4))
                return True, "Verified"

            def hold_capture(session: ProcessingSession) -> None:
                session.stop_event.wait()

            with (
                patch.object(manager, "_validate_config_stream", side_effect=validate),
                patch.object(manager, "_capture_loop", side_effect=hold_capture),
                patch.object(manager, "_detect_and_count", return_value=[]),
            ):
                start = asyncio.create_task(asyncio.to_thread(manager.start, config))
                try:
                    self.assertTrue(await asyncio.to_thread(validation_started.wait, 3))
                    responses = [
                        await stream(1, request, overlay=overlay) for overlay in (False, True)
                    ]
                    self.assertEqual(responses[0].headers["cache-control"], "no-store")
                    self.assertEqual(responses[0].headers["x-tanaw-stream-frames"], "live-only")
                    iterators = [body_frames(response.body_iterator) for response in responses]
                    first = await self.assert_waiting_for_video(iterators)
                finally:
                    finish_validation.set()
                    await start
                self.assertEqual(manager.counts()["status"], "connecting")
                self.assertTrue(all(not task.done() for task in first))
                session = manager._active_session
                assert session is not None
                generation = camera_states(request).cameras[0].health.stream_generation
                self.assertEqual(generation, manager.model_status()["stream_generation"])
                self.assertEqual(
                    build_camera_state_envelope(registry)["data"]["cameras"][0]["health"][
                        "stream_generation"
                    ],
                    generation,
                )
                bound = await stream(1, request, overlay=False, generation=generation)
                bound_frames = body_frames(bound.body_iterator)
                self.assert_live_jpeg(
                    await self.publish_and_read(manager, session, first, (101, 138, 72)),
                    (101, 138, 72),
                )
                await asyncio.wait_for(anext(bound_frames), 3)
                reconnect = await self.assert_waiting_for_video(iterators)
                manager._mark_reconnecting(session, "Test camera disconnected")
                self.assertEqual(manager.counts()["status"], "reconnecting")
                with self.assertRaises(StopAsyncIteration):
                    await asyncio.wait_for(anext(bound_frames), 3)
                self.assertTrue(all(not task.done() for task in reconnect))
                self.assert_live_jpeg(
                    await self.publish_and_read(manager, session, reconnect, (64, 91, 160)),
                    (64, 91, 160),
                )
                await asyncio.to_thread(manager.stop)
                stopped = await self.assert_waiting_for_video(iterators)
                await asyncio.to_thread(manager.start, config)
                self.assertTrue(all(not task.done() for task in stopped))
                restarted = manager._active_session
                assert restarted is not None
                self.assertIsNot(restarted, session)
                self.assert_live_jpeg(
                    await self.publish_and_read(manager, restarted, stopped, (71, 163, 104)),
                    (71, 163, 104),
                )
                for iterator in iterators:
                    await iterator.aclose()

    async def test_raw_encoder_discards_frame_if_camera_disconnects_during_encoding(self):
        with TemporaryDirectory() as directory, ExitStack() as resources:
            manager = CameraProcessingManager(directory, camera_id=1)
            resources.callback(manager.close)
            config = CameraStartRequest(camera_id=1, stream_url="rtsp://192.0.2.1/stream2")
            session = ProcessingSession(1, config, threading.Event(), "test")
            with manager._lock:
                manager._active_session = session
            manager._publish_raw_frame(session, np.zeros((72, 112, 3), dtype=np.uint8))
            encoding_started = threading.Event()
            finish_encoding = threading.Event()

            def encode(_frame):
                encoding_started.set()
                self.assertTrue(finish_encoding.wait(4))
                return b"old JPEG"

            with patch.object(manager._frame_renderer, "encode_frame", side_effect=encode):
                cursor = (-1, 0)
                result = asyncio.create_task(
                    asyncio.to_thread(manager.wait_for_stream_frame, cursor, overlay=False)
                )
                try:
                    self.assertTrue(await asyncio.to_thread(encoding_started.wait, 3))
                    manager._mark_reconnecting(session, "Test camera disconnected")
                finally:
                    finish_encoding.set()
                    self.assertEqual(await result, (None, cursor))

    async def assert_waiting_for_video(self, iterators):
        tasks = [asyncio.create_task(anext(iterator)) for iterator in iterators]
        done, _ = await asyncio.wait(tasks, timeout=0.06)
        self.assertEqual(done, set(), "An idle connection emitted a JPEG")
        return tasks

    async def publish_and_read(self, manager, session, tasks, color):
        frame = np.full((72, 112, 3), color, dtype=np.uint8)
        manager._publish_raw_frame(session, frame)
        return await asyncio.wait_for(asyncio.gather(*tasks), 3)

    def assert_live_jpeg(self, parts, color):
        for part in parts:
            headers, jpeg = part.split(b"\r\n\r\n", 1)
            self.assertIn(f"Content-Length: {len(jpeg) - 2}".encode(), headers)
            frame = cv2.imdecode(np.frombuffer(jpeg[:-2], dtype=np.uint8), cv2.IMREAD_COLOR)
            assert frame is not None
            self.assertEqual(frame.shape, (72, 112, 3))
            np.testing.assert_allclose(frame[44, 25], color, atol=3)


def test_capture_converts_frames_only_for_a_waiting_loop_or_a_raw_viewer(tmp_path: Path) -> None:
    from support.cameras import processing_session

    manager = CameraProcessingManager(str(tmp_path), camera_id=1)
    try:
        session = processing_session(1, camera_id=1)
        manager._active_session = session
        # Before the first frame, capture always converts one.
        assert manager._capture_wants_frame(session)
        manager._publish_raw_frame(session, np.zeros((72, 112, 3), dtype=np.uint8))
        # Busy processing and nobody watching: the newest frame is enough.
        assert not manager._capture_wants_frame(session)
        manager._processing_waiting = True
        assert manager._capture_wants_frame(session)
        manager._processing_waiting = False
        # A raw preview viewer gets frames at the preview rate.
        manager._raw_demand_at = time.monotonic()
        manager._viewer_grant_at = time.monotonic() - 1.0
        assert manager._capture_wants_frame(session)
        # A session that is no longer current never wants frames.
        assert not manager._capture_wants_frame(processing_session(2, camera_id=1))
    finally:
        manager._active_session = None
        manager.close()


def test_raw_preview_viewers_share_one_jpeg_per_frame(tmp_path: Path) -> None:
    from support.cameras import processing_session

    manager = CameraProcessingManager(str(tmp_path), camera_id=1)
    try:
        session = processing_session(1, camera_id=1)
        manager._active_session = session
        manager._publish_raw_frame(session, np.zeros((72, 112, 3), dtype=np.uint8))
        encodes: list[int] = []
        encode = manager._frame_renderer.encode_frame

        def counting_encode(frame: np.ndarray) -> bytes:
            encodes.append(1)
            return encode(frame)

        with patch.object(manager._frame_renderer, "encode_frame", counting_encode):
            first, cursor = manager.wait_for_stream_frame((-1, 0), 0.5, overlay=False)
            second, again = manager.wait_for_stream_frame((-1, 0), 0.5, overlay=False)
        assert first is not None and first == second and cursor == again
        assert len(encodes) == 1
    finally:
        manager._active_session = None
        manager.close()


def test_a_frame_left_in_the_slot_through_an_inference_is_not_analysed(tmp_path: Path) -> None:
    from support.cameras import processing_session

    manager = CameraProcessingManager(str(tmp_path), camera_id=1)
    try:
        session = processing_session(1, camera_id=1)
        manager._active_session = session
        manager._source_interval = 0.05  # a 20 fps camera
        frame = np.zeros((72, 112, 3), dtype=np.uint8)
        manager._publish_raw_frame(session, frame, time.monotonic() - 1.5)
        with manager._lock:
            assert not manager._fresh_frame_ready_locked(0)
        manager._publish_raw_frame(session, frame, time.monotonic())
        with manager._lock:
            assert manager._fresh_frame_ready_locked(0)
        # Before the camera's rate is known, a fixed allowance applies.
        manager._source_interval = None
        manager._publish_raw_frame(session, frame, time.monotonic() - 0.4)
        with manager._lock:
            assert manager._fresh_frame_ready_locked(0)
        manager._publish_raw_frame(session, frame, time.monotonic() - 0.6)
        with manager._lock:
            assert not manager._fresh_frame_ready_locked(0)
    finally:
        manager._active_session = None
        manager.close()


def test_concurrent_raw_viewers_share_a_single_encode(tmp_path: Path) -> None:
    from support.cameras import processing_session

    manager = CameraProcessingManager(str(tmp_path), camera_id=1)
    try:
        session = processing_session(1, camera_id=1)
        manager._active_session = session
        manager._publish_raw_frame(session, np.zeros((72, 112, 3), dtype=np.uint8))
        encoding = threading.Event()
        release = threading.Event()
        encodes: list[int] = []
        encode = manager._frame_renderer.encode_frame

        def slow_encode(frame: np.ndarray) -> bytes:
            encodes.append(1)
            encoding.set()
            release.wait(5)
            return encode(frame)

        results: list[bytes | None] = []
        with patch.object(manager._frame_renderer, "encode_frame", slow_encode):
            first = threading.Thread(
                target=lambda: results.append(
                    manager.wait_for_stream_frame((-1, 0), 1.0, overlay=False)[0]
                )
            )
            first.start()
            assert encoding.wait(5)
            second = threading.Thread(
                target=lambda: results.append(
                    manager.wait_for_stream_frame((-1, 0), 1.0, overlay=False)[0]
                )
            )
            second.start()
            time.sleep(0.1)
            release.set()
            first.join(5)
            second.join(5)
        assert len(encodes) == 1
        assert len(results) == 2 and results[0] == results[1] is not None
    finally:
        manager._active_session = None
        manager.close()


def test_raw_viewer_demand_ends_when_the_viewer_disconnects(tmp_path: Path) -> None:
    from support.cameras import processing_session

    manager = CameraProcessingManager(str(tmp_path), camera_id=1)
    try:
        session = processing_session(1, camera_id=1)
        manager._active_session = session
        manager._publish_raw_frame(session, np.zeros((72, 112, 3), dtype=np.uint8))
        manager._viewer_grant_at = time.monotonic() - 1.0
        manager.raw_viewer_started()
        assert manager._capture_wants_frame(session)
        manager.raw_viewer_stopped()
        manager._viewer_grant_at = time.monotonic() - 1.0
        assert not manager._capture_wants_frame(session)
    finally:
        manager._active_session = None
        manager.close()


def test_a_queued_raw_viewer_never_replaces_a_newer_cached_frame(tmp_path: Path) -> None:
    from support.cameras import processing_session

    manager = CameraProcessingManager(str(tmp_path), camera_id=1)
    try:
        session = processing_session(1, camera_id=1)
        manager._active_session = session
        frame = np.zeros((72, 112, 3), dtype=np.uint8)
        manager._publish_raw_frame(session, frame)
        encoding, release = threading.Event(), threading.Event()
        encode = manager._frame_renderer.encode_frame
        calls: list[int] = []

        def slow_first(image: np.ndarray) -> bytes:
            calls.append(1)
            if len(calls) == 1:
                encoding.set()
                release.wait(5)
            return encode(image)

        results: list[tuple[int, int]] = []
        with patch.object(manager._frame_renderer, "encode_frame", slow_first):
            first = threading.Thread(
                target=lambda: results.append(
                    manager.wait_for_stream_frame((-1, 0), 1.0, False, True)[1]
                )
            )
            first.start()
            assert encoding.wait(5)
            # A newer frame arrives while the first viewer is still encoding frame 1.
            manager._publish_raw_frame(session, frame)
            second = threading.Thread(
                target=lambda: results.append(
                    manager.wait_for_stream_frame((-1, 0), 1.0, False, True)[1]
                )
            )
            second.start()
            time.sleep(0.1)
            release.set()
            first.join(5)
            second.join(5)
        cached = manager._raw_jpeg
        assert cached is not None and cached[0][1] == 2
        assert max(results) == cached[0]
    finally:
        manager._active_session = None
        manager.close()


def test_raw_subscribers_do_not_extend_the_direct_request_window(tmp_path: Path) -> None:
    from support.cameras import processing_session

    manager = CameraProcessingManager(str(tmp_path), camera_id=1)
    try:
        session = processing_session(1, camera_id=1)
        manager._active_session = session
        manager._publish_raw_frame(session, np.zeros((72, 112, 3), dtype=np.uint8))
        manager.wait_for_stream_frame((-1, 0), 0.2, False, True)
        assert manager._raw_demand_at is None
        manager.wait_for_stream_frame((-1, 0), 0.2, False)
        assert manager._raw_demand_at is not None
    finally:
        manager._active_session = None
        manager.close()


def test_a_raw_viewer_gets_every_frame_from_a_source_slower_than_the_preview_rate(
    tmp_path: Path,
) -> None:
    from support.cameras import processing_session

    manager = CameraProcessingManager(str(tmp_path), camera_id=1)
    try:
        session = processing_session(1, camera_id=1, stream_fps=24.0)
        manager._active_session = session
        manager._publish_raw_frame(session, np.zeros((72, 112, 3), dtype=np.uint8))
        manager.raw_viewer_started()
        # A 20 fps camera: grabs 50 ms apart, against a 41.7 ms preview interval.
        start = time.monotonic()
        granted = []
        for index in range(5):
            with patch(
                "app.camera.camera_manager.time.monotonic", return_value=start + 0.05 * index
            ):
                granted.append(manager._capture_wants_frame(session))
        assert granted == [True] * 5
    finally:
        manager._active_session = None
        manager.close()
