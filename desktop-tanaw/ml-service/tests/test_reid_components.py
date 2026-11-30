import tempfile
import unittest
from pathlib import Path

import numpy as np

from app.counting.geometry import Centroid
from app.detection.yolo_detector import TrackResult
from app.reid import (
    PersonReIdentifier,
    TrackAppearanceBuffer,
    get_reid_model_availability,
    get_reid_model_profile,
)
from app.reid.person_reid import model_artifact_digest


class ReIdComponentsTest(unittest.TestCase):
    def test_replacing_weights_under_the_same_filename_changes_the_feature_space(self) -> None:
        with tempfile.TemporaryDirectory() as directory:
            path = Path(directory) / "model.onnx"
            path.write_bytes(b"first weights")
            first = model_artifact_digest(path)
            path.write_bytes(b"other weights")
            self.assertNotEqual(first, model_artifact_digest(path))

    def test_missing_reid_model_degrades_without_raising(self) -> None:
        with tempfile.TemporaryDirectory() as directory:
            reidentifier = PersonReIdentifier(model_path=str(Path(directory) / "missing.onnx"))

            reidentifier.warmup()
            status = reidentifier.status()

            self.assertFalse(status["reid_model_ready"])
            self.assertEqual(status["reid_status"], "degraded")
            self.assertIsNotNone(status["reid_error"])

    def test_bundled_reid_model_loads_and_outputs_normalized_embedding(self) -> None:
        if not get_reid_model_profile("fast").path().is_file():
            self.skipTest("Bundled fast ReID model is not installed.")
        reidentifier = PersonReIdentifier()

        reidentifier.warmup()
        result = reidentifier.embed_crop(np.zeros((256, 128, 3), dtype=np.uint8))

        self.assertIsNotNone(result)
        assert result is not None
        self.assertEqual(result.embedding.shape, (512,))
        self.assertAlmostEqual(float(np.linalg.norm(result.embedding)), 1.0, places=5)
        self.assertTrue(reidentifier.status()["reid_model_ready"])

    def test_absolute_reid_model_path_resolves_when_present(self) -> None:
        with tempfile.TemporaryDirectory() as directory:
            model_path = Path(directory) / "model.onnx"
            model_path.write_bytes(b"placeholder")
            reidentifier = PersonReIdentifier(model_path=str(model_path))

            self.assertEqual(reidentifier._resolve_model_path(), str(model_path))

    def test_appearance_buffer_skips_low_quality_tracks(self) -> None:
        buffer = TrackAppearanceBuffer(min_detection_confidence=0.45, min_bbox_height_px=80)
        low_confidence = _track(confidence=0.2, bbox=(10, 10, 90, 140))
        small_bbox = _track(confidence=0.9, bbox=(10, 10, 90, 40))

        self.assertFalse(buffer.should_sample(low_confidence, 200, 200, 1))
        self.assertFalse(buffer.should_sample(small_bbox, 200, 200, 1))

    def test_appearance_buffer_returns_weighted_normalized_embedding(self) -> None:
        buffer = TrackAppearanceBuffer()
        buffer.record_sample(1, np.array([1.0, 0.0], dtype=np.float32), quality=0.9, requested_at=1)
        buffer.record_sample(1, np.array([0.0, 1.0], dtype=np.float32), quality=0.1, requested_at=2)

        embedding = buffer.embedding_for_track(1)

        self.assertIsNotNone(embedding)
        assert embedding is not None
        self.assertAlmostEqual(float(np.linalg.norm(embedding)), 1.0, places=5)
        self.assertGreater(float(embedding[0]), float(embedding[1]))
        self.assertEqual(buffer.sample_count_for_track(1), 2)
        self.assertEqual(buffer.sample_count_for_track(999), 0)

    def test_quality_buffer_stops_sampling_when_full(self) -> None:
        buffer = TrackAppearanceBuffer(max_samples_per_track=1, stop_when_full=True)
        track = _track(confidence=0.9, bbox=(10, 10, 90, 180))
        buffer.record_sample(1, np.array([1.0, 0.0], dtype=np.float32), quality=0.9, requested_at=1)

        self.assertFalse(buffer.should_sample(track, 200, 200, 2))

    def test_reid_profiles_have_distinct_required_assets(self) -> None:
        fast = get_reid_model_profile("fast")
        quality = get_reid_model_profile("quality")
        availability = get_reid_model_availability()

        self.assertNotEqual(fast.filename, quality.filename)
        self.assertEqual(availability["fast"]["path"], str(fast.path()))
        self.assertEqual(availability["quality"]["path"], str(quality.path()))
        self.assertTrue(availability["fast"]["required"])


def _track(confidence: float, bbox: tuple[int, int, int, int]) -> TrackResult:
    x1, y1, x2, y2 = bbox
    center = Centroid((x1 + x2) / 2, (y1 + y2) / 2)
    return TrackResult(
        track_id=1,
        bbox=bbox,
        confidence=confidence,
        centroid=center,
        counting_point=center,
    )


if __name__ == "__main__":
    unittest.main()
