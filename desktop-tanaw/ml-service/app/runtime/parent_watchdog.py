"""Stop the ML service when the desktop app that started it is gone.

Windows does not end a child process with its parent, so a desktop app that crashes, is
killed by a test runner, or loses its terminal to Ctrl+C would otherwise leave this service
holding its port and the local database. The desktop app passes its own process ID in
``TANAW_PARENT_PID``; the service watches that process and shuts down when it exits.
"""

import logging
import os
import sys
import threading
import time
from collections.abc import Callable

PARENT_PID_ENV = "TANAW_PARENT_PID"
POLL_SECONDS = 2.0
_ERROR_ACCESS_DENIED = 5

logger = logging.getLogger(__name__)


def parent_pid_from_environment(environ: dict[str, str] | None = None) -> int | None:
    """The desktop app's process ID, or None when the service was started some other way."""
    value = (environ if environ is not None else os.environ).get(PARENT_PID_ENV, "").strip()
    if not value.isdigit():
        return None
    pid = int(value)
    return pid if pid > 0 else None


def watch_parent(
    pid: int,
    on_parent_exit: Callable[[], None],
    *,
    poll_seconds: float = POLL_SECONDS,
) -> threading.Thread:
    """Call ``on_parent_exit`` once, from a daemon thread, after process ``pid`` ends."""
    wait = _windows_waiter(pid) if sys.platform == "win32" else None
    if wait is None:
        wait = _polling_waiter(pid, poll_seconds)

    def run() -> None:
        wait()
        logger.warning("The desktop app (process %s) has ended; stopping the ML service.", pid)
        on_parent_exit()

    thread = threading.Thread(target=run, name="tanaw-parent-watchdog", daemon=True)
    thread.start()
    return thread


def _polling_waiter(pid: int, poll_seconds: float) -> Callable[[], None]:
    def wait() -> None:
        while is_process_alive(pid):
            time.sleep(poll_seconds)

    return wait


def _windows_waiter(pid: int) -> Callable[[], None] | None:
    """Waits on a handle opened now, so a later process that reuses the ID is never mistaken for it."""
    import ctypes
    from ctypes import wintypes

    synchronize = 0x00100000
    infinite = 0xFFFFFFFF
    kernel32 = ctypes.WinDLL("kernel32", use_last_error=True)
    kernel32.OpenProcess.restype = wintypes.HANDLE
    kernel32.OpenProcess.argtypes = (wintypes.DWORD, wintypes.BOOL, wintypes.DWORD)
    kernel32.WaitForSingleObject.restype = wintypes.DWORD
    kernel32.WaitForSingleObject.argtypes = (wintypes.HANDLE, wintypes.DWORD)
    kernel32.CloseHandle.argtypes = (wintypes.HANDLE,)

    handle = kernel32.OpenProcess(synchronize, False, pid)
    if not handle:
        # The process has already ended, or cannot be opened: fall back to polling, which
        # reports an ended process straight away.
        return None

    def wait() -> None:
        try:
            kernel32.WaitForSingleObject(handle, infinite)
        finally:
            kernel32.CloseHandle(handle)

    return wait


def is_process_alive(pid: int) -> bool:
    if sys.platform == "win32":
        return _windows_process_alive(pid)
    try:
        os.kill(pid, 0)
    except ProcessLookupError:
        return False
    except PermissionError:
        return True
    return True


def _windows_process_alive(pid: int) -> bool:
    import ctypes
    from ctypes import wintypes

    query_limited_information = 0x1000
    still_active = 259
    kernel32 = ctypes.WinDLL("kernel32", use_last_error=True)
    kernel32.OpenProcess.restype = wintypes.HANDLE
    kernel32.OpenProcess.argtypes = (wintypes.DWORD, wintypes.BOOL, wintypes.DWORD)
    kernel32.GetExitCodeProcess.argtypes = (wintypes.HANDLE, ctypes.POINTER(wintypes.DWORD))
    kernel32.CloseHandle.argtypes = (wintypes.HANDLE,)

    handle = kernel32.OpenProcess(query_limited_information, False, pid)
    if not handle:
        # Access denied means the process exists but belongs to someone else.
        return ctypes.get_last_error() == _ERROR_ACCESS_DENIED
    try:
        code = wintypes.DWORD()
        if not kernel32.GetExitCodeProcess(handle, ctypes.byref(code)):
            return False
        return code.value == still_active
    finally:
        kernel32.CloseHandle(handle)
