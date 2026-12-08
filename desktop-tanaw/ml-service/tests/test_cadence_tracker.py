from collections.abc import Callable
from contextlib import ExitStack
from pathlib import Path
from types import SimpleNamespace
from typing import Any
from unittest.mock import patch

import numpy as np
import pytest
import torch
from ultralytics.engine.results import Boxes, Results
from ultralytics.trackers.basetrack import BaseTrack
from ultralytics.trackers.bot_sort import BOTSORT
from ultralytics.trackers.byte_tracker import BYTETracker
from ultralytics.utils import YAML, IterableSimpleNamespace

from app.detection.cadence_tracker import LOST_TRACK_SECONDS, CadenceBotSort, CadenceByteTracker
from app.detection.yolo_detector import _GLOBAL_INFERENCE_LOCK, YoloPersonTracker
from app.evaluation.detection_association import DetectionAssociation
from app.evaluation.raw_detection_cache import RawDetectionFrame
from app.evaluation.scenarios import Figures, Simulation, camera_request

FRAME = np.zeros((240, 240, 3), dtype=np.uint8)


def person_box(x: int, score: float = 0.9) -> list[float]:
    return [x - 16, 64, x + 16, 144, score, 0.0]


class SyntheticDetector:
    """Exercise the predictor startup callback and Results conversion without model inference."""

    def __init__(self) -> None:
        self.callbacks: list[Callable[[Any], None]] = []
        self.predictor: Any = None
        self.boxes: list[list[float]] = []

    def add_callback(self, event: str, callback: Callable[[Any], None]) -> None:
        assert event == "on_predict_start"
        self.callbacks.append(callback)

    def fuse(self) -> None:
        pass

    def predict(self, image: np.ndarray, **args: Any) -> list[Results]:
        assert _GLOBAL_INFERENCE_LOCK.locked()
        if self.predictor is None:
            self.predictor = SimpleNamespace()
        self.predictor.args = SimpleNamespace(mode="predict", tracker=None)
        vars(self.predictor.args).update(args)
        for callback in self.callbacks:
            callback(self.predictor)
        rows = torch.tensor(self.boxes, dtype=torch.float32).reshape(-1, 6)
        return [Results(image, "synthetic", {0: "person"}, boxes=rows)]


def detector_for(
    profile: str, monkeypatch: pytest.MonkeyPatch
) -> tuple[YoloPersonTracker, SyntheticDetector]:
    model = SyntheticDetector()
    monkeypatch.setattr("ultralytics.YOLO", lambda *_a, **_kw: model)
    monkeypatch.setattr(
        "app.detection.yolo_detector._resolve_model_path_for", lambda *_a, **_kw: Path("model.pt")
    )
    detector = YoloPersonTracker()
    detector.configure("balanced", "cpu", profile)
    assert detector._load_model() is model
    return detector, model


def ids(detector: YoloPersonTracker, at: float) -> list[int]:
    return [track.track_id for track in detector.track_people(FRAME, 0.15, captured_at=at)]


@pytest.mark.parametrize(
    ("profile", "tracker_class"), [("bytetrack", CadenceByteTracker), ("botsort", CadenceBotSort)]
)
def test_warmup_installs_no_tracker_and_first_analysis_selects_the_adapter(
    monkeypatch: pytest.MonkeyPatch, profile: str, tracker_class: type[CadenceByteTracker]
) -> None:
    detector, model = detector_for(profile, monkeypatch)
    detector.warmup()
    assert not hasattr(model.predictor, "trackers")
    model.boxes = [person_box(50)]
    assert ids(detector, 100.0) == [-1]
    [adapter] = model.predictor.trackers
    assert type(adapter) is tracker_class
    assert adapter.frame_id == 1
    assert adapter.cadence.latest_seconds is None
    assert ids(detector, 100.2) == [1]
    assert adapter.cadence.latest_seconds == pytest.approx(0.2)


@pytest.mark.parametrize("profile", ["bytetrack", "botsort"])
def test_video_cadence_stock_high_score_parity(
    monkeypatch: pytest.MonkeyPatch, profile: str
) -> None:
    detector, model = detector_for(profile, monkeypatch)
    args = IterableSimpleNamespace(**YAML.load(detector.tracker_config_path))
    reference_owner = YoloPersonTracker()
    with _GLOBAL_INFERENCE_LOCK, reference_owner._own_track_ids():
        reference = (BOTSORT if profile == "botsort" else BYTETracker)(args)
    for frame, raw in enumerate(
        [
            [],
            [person_box(40)],
            [person_box(43)],
            [person_box(46), person_box(180)],
            [person_box(49), person_box(177)],
            [person_box(52)],
            [],
            [person_box(58)],
        ]
    ):
        model.boxes = raw
        out = detector.track_people(FRAME, 0.15, captured_at=frame / 5)
        detections = Boxes(np.asarray(raw, dtype=np.float32).reshape(-1, 6), FRAME.shape[:2])
        with _GLOBAL_INFERENCE_LOCK, reference_owner._own_track_ids():
            expected = reference.update(detections, FRAME)
        assert [t.track_id for t in out if t.track_id > 0] == [int(row[4]) for row in expected]
        assert [t.bbox for t in out if t.track_id > 0] == [
            tuple(int(value) for value in row[:4]) for row in expected
        ]


def test_empty_frame_and_over_age_gap_veto_reacquisition(monkeypatch: pytest.MonkeyPatch) -> None:
    detector, model = detector_for("bytetrack", monkeypatch)
    model.boxes = [person_box(60)]
    assert ids(detector, 0.0) == [-1]
    assert ids(detector, 0.2) == [1]
    model.boxes = []
    assert ids(detector, 0.3) == []
    model.boxes = [person_box(60)]
    at = 0.2 + LOST_TRACK_SECONDS + 0.1
    assert ids(detector, at) == [-1]
    assert ids(detector, at + 0.2) == [2]
    assert not model.predictor.trackers[0].lost_stracks


def test_nonincreasing_capture_times_keep_tracking_without_changing_cadence(
    monkeypatch: pytest.MonkeyPatch, caplog: pytest.LogCaptureFixture
) -> None:
    detector, model = detector_for("bytetrack", monkeypatch)
    model.boxes = [person_box(60)]
    assert ids(detector, 10.0) == [-1]
    assert ids(detector, 10.5) == [1]
    [adapter] = model.predictor.trackers

    model.boxes = [person_box(63)]
    assert ids(detector, 10.5) == [1]
    assert ids(detector, 10.25) == [1]
    assert adapter.frame_id == 4
    assert adapter.cadence.last_capture_at == 10.5
    assert adapter.cadence.latest_seconds == 0.5
    assert (
        sum("Processing frame without cadence" in record.message for record in caplog.records) == 1
    )

    assert ids(detector, 11.25) == [1]
    assert adapter.cadence.latest_seconds == 0.75
    assert adapter.cadence.estimate_seconds is None


def test_live_tracker_fallback_preserves_allocated_ids(monkeypatch: pytest.MonkeyPatch) -> None:
    detector, model = detector_for("botsort", monkeypatch)
    model.boxes = [person_box(60)]
    assert ids(detector, 0.0) == [-1]
    assert ids(detector, 0.2) == [1]
    [failed] = model.predictor.trackers

    def fail_after_allocating(*_args: Any, **_kwargs: Any) -> None:
        assert _GLOBAL_INFERENCE_LOCK.locked()
        assert BaseTrack.next_id() == 2
        raise RuntimeError("synthetic BoT-SORT failure")

    with patch.object(failed, "update", side_effect=fail_after_allocating):
        assert ids(detector, 0.4) == [-1]
    [replacement] = model.predictor.trackers
    assert type(replacement) is CadenceByteTracker
    assert replacement.cadence.latest_seconds is None
    assert ids(detector, 0.6) == [3]


def test_interleaved_cameras_keep_independent_cadence_and_ids(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    first, model_a = detector_for("bytetrack", monkeypatch)
    second, model_b = detector_for("botsort", monkeypatch)
    model_a.boxes = [person_box(60)]
    model_b.boxes = [person_box(180)]
    assert ids(first, 0) == [-1]
    assert ids(second, 10) == [-1]
    assert ids(first, 0.2) == [1]
    assert ids(second, 11) == [1]
    [tracker_a] = model_a.predictor.trackers
    [tracker_b] = model_b.predictor.trackers
    assert tracker_a.cadence.latest_seconds == pytest.approx(0.2)
    assert tracker_b.cadence.latest_seconds == 1.0
    first.reset_tracking(restart_ids=False)
    assert ids(first, 0.4) == [-1]
    assert tracker_a.cadence.latest_seconds is None
    assert ids(first, 0.6) == [2]
    assert ids(second, 12) == [1]


@pytest.mark.parametrize("profile", ["bytetrack", "botsort"])
def test_high_and_weak_matches_keep_distinct_original_detection_indexes(profile: str) -> None:
    association = DetectionAssociation(profile)
    high_a = (40, 30, 72, 110, 0.9, 0)
    high_b = (140, 30, 172, 110, 0.9, 0)
    weak_b = (140, 30, 172, 110, 0.24, 0)
    for frame, boxes in enumerate(((high_a, high_b), (high_a, high_b), (weak_b, high_a))):
        tracks, indexes = association.update(
            RawDetectionFrame(frame, frame / 5, 240, 240, boxes), 0.15
        )
        if frame:
            assert indexes == {0, 1}
            assert {track.track_id: track.bbox for track in tracks} == {
                1: high_a[:4],
                2: high_b[:4],
            }


def test_reconnect_resets_capture_cadence_and_partial_crossing(
    monkeypatch: pytest.MonkeyPatch, tmp_path: Path
) -> None:
    detector, model = detector_for("bytetrack", monkeypatch)
    with ExitStack() as stack:
        sim = Simulation(tmp_path, stack)
        driver = sim.start(camera_request())
        driver.manager._tracker = detector
        for at, x in ((0, 60), (0.2, 68), (0.8, 101), (1.4, 121)):
            model.boxes = [person_box(x)]
            sim.frame(at)
        assert [state.pending_line for state in driver.manager._counter.tracks.values()] == ["exit"]
        [adapter] = model.predictor.trackers
        assert adapter.cadence.estimate_seconds is not None
        driver.generation += 1
        model.boxes = [person_box(164)]
        [tentative] = sim.frame(2.0)
        assert tentative.source_track_id < 0 and not tentative.counting_eligible
        assert adapter.cadence.latest_seconds is None
        assert adapter.cadence.estimate_seconds is None
        [new_track] = sim.frame(2.2)
        assert new_track.source_track_id == 2
        assert sim.figures(wall=sim.clock.wall_now()) == Figures(0, 0, 0, 0)


@pytest.mark.parametrize("profile", ["bytetrack", "botsort"])
def test_sparse_doorway_counts_the_observed_centroid(
    monkeypatch: pytest.MonkeyPatch, tmp_path: Path, profile: str
) -> None:
    detector, model = detector_for(profile, monkeypatch)
    with ExitStack() as stack:
        sim = Simulation(tmp_path, stack)
        sim.start(camera_request(entry_line=None, exit_line=None)).manager._tracker = detector
        for at, x in ((0, 70), (1, 78), (2, 125)):
            model.boxes = [person_box(x)]
            [track] = sim.frame(at)
        assert track.source_track_id == 1
        assert track.centroid[0] < 120
        assert track.trigger_point[0] == 125
        assert sim.figures(wall=sim.clock.wall_now()) == Figures(1, 0, 1, 1)


@pytest.mark.parametrize("profile", ["bytetrack", "botsort"])
def test_long_confirmation_rejects_a_reachable_rival_with_different_height(profile: str) -> None:
    association = DetectionAssociation(profile)
    first = (
        (34, 80, 66, 160, 0.9, 0.0),
        (101, 62, 133, 178, 0.9, 0.0),
    )
    second = ((74, 80, 106, 160, 0.9, 0.0),)
    for frame, boxes in enumerate((first, second)):
        tracks, indexes = association.update(
            RawDetectionFrame(frame, frame * 2, 240, 240, boxes), 0.15
        )
        assert all(track.track_id < 0 for track in tracks)
        assert indexes == set()
    [track], indexes = association.update(RawDetectionFrame(2, 4, 240, 240, second), 0.15)
    assert track.track_id == 3
    assert indexes == {0}


def test_doorway_passes_capture_time_despite_delayed_dispatch(
    monkeypatch: pytest.MonkeyPatch, tmp_path: Path
) -> None:
    detector, model = detector_for("bytetrack", monkeypatch)
    with ExitStack() as stack:
        sim = Simulation(tmp_path, stack)
        sim.start(camera_request()).manager._tracker = detector
        model.boxes = [person_box(120)]
        # A new track stays tentative until its second view.
        [tentative] = sim.frame(0)
        assert tentative.track_id < 0
        [track] = sim.frame(0.2, processing_delay=2.0)
        assert track.source_track_id == 1
        [adapter] = model.predictor.trackers
        assert adapter.cadence.latest_seconds == pytest.approx(0.2)


@pytest.mark.parametrize("cutoff", [0.15, 0.30])
def test_weak_to_high_recovery_through_both_resolvers_keeps_one_crossing(
    monkeypatch: pytest.MonkeyPatch, tmp_path: Path, cutoff: float
) -> None:
    detector, model = detector_for("botsort", monkeypatch)
    with ExitStack() as stack:
        sim = Simulation(tmp_path, stack)
        driver = sim.start(camera_request(tracking_confidence=cutoff))
        manager = driver.manager
        manager._tracker = detector
        resolvers = [manager._identity_resolver, manager._counting_track_resolver]
        observed = [
            stack.enter_context(patch.object(resolver, "resolve", wraps=resolver.resolve))
            for resolver in resolvers
        ]

        def frame(at: float, x: int, score: float = 0.9) -> list[int]:
            model.boxes = [person_box(x, score)]
            return [track.source_track_id for track in sim.frame(at)]

        assert frame(0, 60) == [-1]
        assert frame(0.2, 65) == [1]
        assert frame(0.4, 67, 0.24) == []
        for resolver in observed:
            tracks = resolver.call_args.args[0]
            assert [t.track_id for t in tracks] == ([1] if cutoff < 0.24 else [])
        for at, x in ((0.6, 71), (1.2, 101), (1.8, 132), (2.4, 160), (3.0, 176)):
            assert frame(at, x) == [1]
        assert all(resolver.status()["identity_splits"] == 0 for resolver in resolvers)
        assert sim.figures(wall=sim.clock.wall_now()) == Figures(1, 0, 1, 1)
