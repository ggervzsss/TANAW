import os
import subprocess
import sys
import threading
import unittest
from typing import Any
from unittest import mock

import main as service_main
from app.runtime import parent_watchdog
from app.runtime.parent_watchdog import (
    is_process_alive,
    parent_pid_from_environment,
    watch_parent,
)


def start_stand_in_parent() -> subprocess.Popen[bytes]:
    return subprocess.Popen([sys.executable, "-c", "import time; time.sleep(60)"])


class ParentPidFromEnvironmentTest(unittest.TestCase):
    def test_reads_a_positive_process_id(self) -> None:
        self.assertEqual(parent_pid_from_environment({"TANAW_PARENT_PID": " 4242 "}), 4242)

    def test_ignores_a_missing_or_unusable_value(self) -> None:
        for environ in (
            {},
            {"TANAW_PARENT_PID": ""},
            {"TANAW_PARENT_PID": "0"},
            {"TANAW_PARENT_PID": "-3"},
            {"TANAW_PARENT_PID": "abc"},
        ):
            with self.subTest(environ=environ):
                self.assertIsNone(parent_pid_from_environment(environ))


class WatchParentTest(unittest.TestCase):
    def test_this_process_is_alive(self) -> None:
        self.assertTrue(is_process_alive(os.getpid()))

    def test_calls_back_once_the_parent_ends(self) -> None:
        parent = start_stand_in_parent()
        ended = threading.Event()
        try:
            watch_parent(parent.pid, ended.set, poll_seconds=0.05)
            self.assertFalse(ended.wait(0.3), "The watchdog fired while the parent was running.")
        finally:
            parent.kill()
            parent.wait()
        self.assertTrue(ended.wait(5), "The watchdog did not notice the parent ending.")
        self.assertFalse(is_process_alive(parent.pid))

    def test_calls_back_at_once_when_the_parent_is_already_gone(self) -> None:
        parent = start_stand_in_parent()
        parent.kill()
        parent.wait()
        ended = threading.Event()
        watch_parent(parent.pid, ended.set, poll_seconds=0.05)
        self.assertTrue(ended.wait(5))

    def test_polls_where_a_process_handle_cannot_be_waited_on(self) -> None:
        parent = start_stand_in_parent()
        ended = threading.Event()
        with mock.patch.object(parent_watchdog, "_windows_waiter", return_value=None):
            try:
                watch_parent(parent.pid, ended.set, poll_seconds=0.05)
                self.assertFalse(ended.wait(0.2))
            finally:
                parent.kill()
                parent.wait()
        self.assertTrue(ended.wait(5))


class StopOrphanedServerTest(unittest.TestCase):
    def test_asks_the_server_to_shut_down_and_ends_the_process_if_that_stalls(self) -> None:
        server = mock.Mock(should_exit=False)
        timers: list[tuple[float, Any, tuple[Any, ...]]] = []

        class RecordingTimer:
            def __init__(self, interval: float, function: Any, args: tuple[Any, ...]) -> None:
                timers.append((interval, function, args))
                self.daemon = False

            def start(self) -> None:
                assert self.daemon, "The fallback must not keep the process alive on its own."

        with mock.patch.object(service_main.threading, "Timer", RecordingTimer):
            service_main.stop_orphaned_server(server)

        self.assertTrue(server.should_exit)
        self.assertEqual(timers, [(service_main.ORPHAN_SHUTDOWN_GRACE_SECONDS, os._exit, (0,))])


if __name__ == "__main__":
    unittest.main()
