import threading
import unittest
from datetime import datetime
from typing import cast
from unittest.mock import patch

import numpy as np

from app.camera.capture_worker import CaptureWorker
from app.camera.frame_renderer import CameraFrameRenderer
from app.camera.models import ProcessingSession
from app.config.camera_config import CameraStartRequest


class _Capture:
    def __init__(self, frames: list[tuple[bool, np.ndarray | None]], opened: bool = True) -> None:
        self._frames = iter(frames)
        self._opened = opened
        self.released = False

    def isOpened(self) -> bool:
        return self._opened

    def read(self) -> tuple[bool, np.ndarray | None]:
        return next(self._frames)

    def release(self) -> None:
        self.released = True


class _GrabCapture(_Capture):
    """A capture that also supports grab() / retrieve(), counting conversions."""

    def __init__(self, frames: list[tuple[bool, np.ndarray | None]]) -> None:
        super().__init__(frames)
        self.grabs = 0
        self.retrieves = 0
        self._current: tuple[bool, np.ndarray | None] = (False, None)

    def grab(self) -> bool:
        self.grabs += 1
        self._current = next(self._frames)
        return self._current[0]

    def retrieve(self) -> tuple[bool, np.ndarray | None]:
        self.retrieves += 1
        return self._current


class CaptureWorkerTest(unittest.TestCase):
    def test_frames_nobody_wants_are_grabbed_but_never_converted(self) -> None:
        stop_event = threading.Event()
        session = _session(stop_event)
        frame = np.zeros((24, 32, 3), dtype=np.uint8)
        capture = _GrabCapture([(True, frame)] * 6)
        published: list[int] = []
        wanted = iter([False, False, True, False, True, True])

        def publish(_session: ProcessingSession, _frame: np.ndarray, *timing: object) -> None:
            published.append(cast(int, timing[2]))
            if len(published) == 3:
                stop_event.set()

        worker = CaptureWorker(
            CameraFrameRenderer(),
            is_current_session=lambda candidate: candidate is session,
            processing_width=lambda _config: 32,
            publish_frame=publish,
            mark_reconnecting=lambda _session, _message: None,
            wants_frame=lambda _session: next(wanted),
        )
        with patch("app.camera.capture_worker.open_capture", return_value=capture):
            worker.run(session, "rtsp://camera")

        self.assertEqual(capture.grabs, 6)
        self.assertEqual(capture.retrieves, 3)
        # Source indices keep counting the frames that were skipped.
        self.assertEqual(published, [3, 5, 6])

    def test_publishes_frames_and_releases_capture_on_stop(self) -> None:
        stop_event = threading.Event()
        session = _session(stop_event)
        frame = np.zeros((24, 32, 3), dtype=np.uint8)
        capture = _Capture([(True, frame)])
        published: list[np.ndarray] = []

        timings: list[tuple[object, ...]] = []

        def publish(_session: ProcessingSession, resized: np.ndarray, *timing: object) -> None:
            published.append(resized)
            timings.append(timing)
            stop_event.set()

        worker = CaptureWorker(
            CameraFrameRenderer(),
            is_current_session=lambda candidate: candidate is session,
            processing_width=lambda _config: 32,
            publish_frame=publish,
            mark_reconnecting=lambda _session, _message: None,
        )
        with patch("app.camera.capture_worker.open_capture", return_value=capture):
            worker.run(session, "rtsp://camera")

        self.assertEqual(len(published), 1)
        self.assertTrue(capture.released)
        # Both clocks are sampled at decode: monotonic for pacing, UTC wall time for dating.
        captured_at, captured_wall, source_index = timings[0]
        self.assertEqual(source_index, 1)
        self.assertIsInstance(captured_at, float)
        self.assertIsInstance(captured_wall, datetime)
        self.assertIsNotNone(cast(datetime, captured_wall).tzinfo)

    def test_unavailable_capture_notifies_reconnect_and_stops_cleanly(self) -> None:
        stop_event = threading.Event()
        session = _session(stop_event)
        capture = _Capture([], opened=False)
        messages: list[str] = []

        def reconnect(_session: ProcessingSession, message: str) -> None:
            messages.append(message)
            stop_event.set()

        worker = CaptureWorker(
            CameraFrameRenderer(),
            is_current_session=lambda candidate: candidate is session,
            processing_width=lambda _config: 32,
            publish_frame=lambda *_args: None,
            mark_reconnecting=reconnect,
        )
        with patch("app.camera.capture_worker.open_capture", return_value=capture):
            worker.run(session, "rtsp://camera")

        self.assertEqual(messages, ["Camera stream could not be opened."])
        self.assertTrue(capture.released)

    def test_disabling_reconnect_never_opens_a_second_capture(self) -> None:
        session = _session(threading.Event())
        session.config.auto_reconnect = False
        capture = _Capture([], opened=False)
        messages: list[str] = []
        worker = CaptureWorker(
            CameraFrameRenderer(),
            is_current_session=lambda candidate: candidate is session,
            processing_width=lambda _config: 32,
            publish_frame=lambda *_args: None,
            mark_reconnecting=lambda _session, message: messages.append(message),
        )
        with patch("app.camera.capture_worker.open_capture", return_value=capture) as open_stream:
            worker.run(session, "rtsp://camera")
        self.assertEqual(open_stream.call_count, 1)
        self.assertEqual(len(messages), 1)
        self.assertTrue(capture.released)

    def test_reconnect_backoff_is_bounded(self) -> None:
        self.assertEqual(
            [CaptureWorker.reconnect_delay(value) for value in (1, 2, 3)], [1.0, 2.0, 4.0]
        )
        self.assertEqual(CaptureWorker.reconnect_delay(20), 15.0)


def _session(stop_event: threading.Event) -> ProcessingSession:
    return ProcessingSession(
        session_id=1,
        config=CameraStartRequest(
            camera_id=1,
            camera_name="Test Camera",
            stream_url="rtsp://192.168.1.20/stream2",
        ),
        stop_event=stop_event,
        event_scope="test",
    )


if __name__ == "__main__":
    unittest.main()


class _ScriptedGrabCapture(_Capture):
    """grab() / retrieve() results follow a script of (grab_ok, retrieve_ok) pairs."""

    def __init__(self, script: list[tuple[bool, bool]]) -> None:
        super().__init__([])
        self._script = iter(script)
        self._retrieve_ok = False

    def grab(self) -> bool:
        grab_ok, self._retrieve_ok = next(self._script)
        return grab_ok

    def retrieve(self) -> tuple[bool, np.ndarray | None]:
        frame = np.zeros((24, 32, 3), dtype=np.uint8)
        return (True, frame) if self._retrieve_ok else (False, None)


class SourceIndexTest(unittest.TestCase):
    def test_every_grabbed_frame_counts_even_when_its_retrieve_fails(self) -> None:
        stop_event = threading.Event()
        session = _session(stop_event)
        # Published; failed grab; grabbed but retrieve failed; grabbed and skipped; published.
        capture = _ScriptedGrabCapture(
            [(True, True), (False, False), (True, False), (True, True), (True, True)]
        )
        wanted = iter([True, True, False, True])
        indices: list[int] = []

        def publish(_session: ProcessingSession, _frame: np.ndarray, *timing: object) -> None:
            indices.append(cast(int, timing[2]))
            if len(indices) == 2:
                stop_event.set()

        worker = CaptureWorker(
            CameraFrameRenderer(),
            is_current_session=lambda candidate: candidate is session,
            processing_width=lambda _config: 32,
            publish_frame=publish,
            mark_reconnecting=lambda _session, _message: None,
            wants_frame=lambda _session: next(wanted),
        )
        with patch("app.camera.capture_worker.open_capture", return_value=capture):
            worker.run(session, "rtsp://camera")

        self.assertEqual(indices, [1, 4])
