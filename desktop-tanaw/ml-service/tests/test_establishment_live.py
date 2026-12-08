"""Live occupancy is the shared Entry / Exit balance of every running doorway camera."""

from collections.abc import Iterator
from datetime import UTC, datetime, timedelta
from pathlib import Path
from typing import Any

import pytest

from app.camera.pipeline_manager import CameraPipelineRegistry
from app.identity.establishment_registry import EstablishmentRegistry

NOW = datetime(2026, 11, 10, 2, tzinfo=UTC)
Setup = dict[str, list[dict[str, Any]]]


def door_state(camera_id: int, *, running: bool = True) -> dict[str, Any]:
    return {
        "camera_id": camera_id,
        "counts": {"running": running, "status": "running" if running else "stopped"},
        "health": {"processed_frame_stale_ms": 100 if running else None, "reid_model_ready": True},
    }


@pytest.fixture
def registry(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> Iterator[tuple[CameraPipelineRegistry, Setup]]:
    pipelines = CameraPipelineRegistry(str(tmp_path))
    pipelines.bind_enterprise("park")
    setup: Setup = {"profiles": [], "states": []}
    monkeypatch.setattr(pipelines, "list_camera_profiles", lambda: setup["profiles"])
    monkeypatch.setattr(
        pipelines,
        "camera_states",
        lambda: {"cameras": setup["states"], "enterprise_occupancy": 0},
    )
    yield pipelines, setup
    pipelines.close()


def cameras(setup: Setup, *items: tuple[int, dict[str, Any]]) -> None:
    setup["profiles"] = [{"id": camera_id, "name": f"Camera {camera_id}"} for camera_id, _ in items]
    setup["states"] = [state for _, state in items]


def enter(service: EstablishmentRegistry, count: int) -> None:
    for index in range(count):
        service.observe(
            observation_id=f"entry:{index}",
            camera_id=1,
            track_key=f"entry:{index}",
            kind="entry",
            qualified=True,
            first_at=NOW,
            observed_at=NOW,
        )


def test_live_occupancy_is_the_shared_balance_of_every_running_door(registry):
    pipelines, setup = registry
    enter(pipelines._establishment_registry, 4)
    cameras(setup, (1, door_state(1)), (2, door_state(2)))

    live = pipelines.establishment_live(NOW + timedelta(seconds=1))

    assert live["occupancy"] == 4
    assert live["state"] == "estimated"
    assert live["missing_camera_ids"] == []
    assert live["contributions"] == [
        {
            "camera_ids": [1, 2],
            "occupancy": 4,
            "state": "estimated",
            "basis": "entry_exit_balance",
        }
    ]
    assert live["measurement_sources"] == [
        {"camera_id": 1, "camera_name": "Camera 1", "available": True},
        {"camera_id": 2, "camera_name": "Camera 2", "available": True},
    ]


def test_offline_camera_is_left_out_and_reported(registry):
    pipelines, setup = registry
    enter(pipelines._establishment_registry, 4)
    cameras(setup, (1, door_state(1)), (2, door_state(2, running=False)))

    live = pipelines.establishment_live(NOW + timedelta(seconds=1))

    assert live["occupancy"] == 4
    assert live["state"] == "partial"
    assert live["missing_camera_ids"] == [2]
    assert live["contributions"][0]["camera_ids"] == [1]


def test_no_running_camera_has_no_live_occupancy(registry):
    pipelines, setup = registry
    cameras(setup, (1, door_state(1, running=False)))

    live = pipelines.establishment_live(NOW)

    assert live["occupancy"] is None
    assert live["partial_occupancy"] == 0
    assert live["state"] == "unavailable"
    assert live["contributions"] == []
    assert live["movement_available"] is False


def test_cameras_without_any_counting_setup_still_count(registry):
    pipelines, setup = registry
    enter(pipelines._establishment_registry, 2)
    setup["profiles"] = [{"id": 1, "name": "Front"}]
    setup["states"] = [door_state(1)]

    assert pipelines.establishment_live(NOW + timedelta(seconds=1))["occupancy"] == 2


def test_fresh_video_with_stalled_analysis_does_not_count_as_available(registry):
    pipelines, setup = registry
    enter(pipelines._establishment_registry, 2)
    stalled = door_state(1)
    stalled["health"] = {"raw_frame_stale_ms": 50, "processed_frame_stale_ms": 60_000}
    cameras(setup, (1, stalled))

    live = pipelines.establishment_live(NOW + timedelta(seconds=1))

    assert live["missing_camera_ids"] == [1]
    assert live["occupancy"] is None
    assert live["state"] == "unavailable"
