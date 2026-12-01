"""Cameras share loaded ReID sessions but keep their own status, timing, and failures."""

import gc
import shutil
import sys
import threading
import time
from pathlib import Path
from typing import Any
from unittest.mock import patch

import numpy as np
import pytest

from app.reid import PersonReIdentifier, get_reid_model_profile, person_reid
from app.runtime.assets import model_directory
from app.runtime.status_cache import TimedValue


def _crop() -> np.ndarray:
    return np.full((180, 80, 3), 127, dtype=np.uint8)


def test_two_cameras_share_one_loaded_session_per_model() -> None:
    first = PersonReIdentifier.from_profile(get_reid_model_profile("fast"))
    second = PersonReIdentifier.from_profile(get_reid_model_profile("fast"))
    quality = PersonReIdentifier.from_profile(get_reid_model_profile("quality"))
    first.warmup()
    second.warmup()
    quality.warmup()

    assert first._session is not None
    assert first._session is second._session
    assert quality._session is not first._session
    # Status and timing stay per camera.
    assert first.status()["reid_model_ready"] and second.status()["reid_model_ready"]


def test_one_cameras_failure_does_not_change_another_cameras_status() -> None:
    first = PersonReIdentifier.from_profile(get_reid_model_profile("fast"))
    second = PersonReIdentifier.from_profile(get_reid_model_profile("fast"))
    first.warmup()
    second.warmup()
    with first._lock:
        first._mark_failed_locked("this camera's inference failed")

    assert first.status()["reid_status"] == "degraded"
    assert second.status()["reid_status"] == "ready"
    assert second.embed_crop(_crop()) is not None


def test_a_closed_camera_never_disposes_of_a_session_another_still_uses() -> None:
    first = PersonReIdentifier.from_profile(get_reid_model_profile("fast"))
    second = PersonReIdentifier.from_profile(get_reid_model_profile("fast"))
    first.warmup()
    second.warmup()
    shared = second._session

    del first
    gc.collect()

    assert second._session is shared
    assert second.embed_crop(_crop()) is not None


def test_cameras_starting_together_load_a_model_once(tmp_path: Path) -> None:
    # An isolated copy of the model gives this test its own sharing key.
    model = tmp_path / "isolated_reid.onnx"
    shutil.copy(model_directory() / get_reid_model_profile("fast").filename, model)
    created: list[int] = []
    original = person_reid._create_session

    def counting(*args: Any) -> person_reid._SharedSession:
        created.append(1)
        time.sleep(0.05)
        return original(*args)

    identifiers = [PersonReIdentifier(model_path=str(model)) for _ in range(4)]
    with patch.object(person_reid, "_create_session", counting):
        threads = [threading.Thread(target=identifier.warmup) for identifier in identifiers]
        for thread in threads:
            thread.start()
        for thread in threads:
            thread.join(10)
    assert created == [1]
    sessions = {id(identifier._session) for identifier in identifiers}
    assert len(sessions) == 1 and identifiers[0]._session is not None
    assert all(identifier.status()["reid_model_ready"] for identifier in identifiers)


def test_a_symlink_to_a_model_shares_its_session(tmp_path: Path) -> None:
    model = tmp_path / "linked_target.onnx"
    shutil.copy(model_directory() / get_reid_model_profile("fast").filename, model)
    link = tmp_path / "link.onnx"
    try:
        link.symlink_to(model)
    except OSError as error:
        # Windows lets only administrators or Developer Mode create symlinks (WinError 1314).
        if sys.platform == "win32" and getattr(error, "winerror", None) == 1314:
            pytest.skip("creating a symlink needs administrator rights or Developer Mode")
        raise
    direct = PersonReIdentifier(model_path=str(model))
    linked = PersonReIdentifier(model_path=str(link))
    direct.warmup()
    linked.warmup()
    assert direct._session is not None and direct._session is linked._session


def test_timed_value_recomputes_only_after_its_age() -> None:
    calls: list[int] = []

    def compute() -> int:
        calls.append(1)
        return len(calls)

    value = TimedValue(compute, max_age=0.2)
    assert value.get() == 1
    assert value.get() == 1
    time.sleep(0.25)
    assert value.get() == 2
