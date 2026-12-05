import unittest
from typing import Any
from unittest.mock import patch

import cv2
import numpy as np

from app.camera import frame_renderer
from app.camera.frame_renderer import CameraFrameRenderer, DisplayTrack, _blend_rectangle
from app.config.camera_config import RegionOfInterest, TripwireLine, TripwirePoint


def _whole_frame_blend(
    frame: np.ndarray,
    corners: tuple[int, int, int, int],
    color: tuple[int, int, int],
    alpha: float,
    beta: float,
) -> None:
    """The earlier tint: draw on a copy of the whole frame, then blend the whole frame."""
    x1, y1, x2, y2 = corners
    overlay = frame.copy()
    cv2.rectangle(overlay, (x1, y1), (x2, y2), color, -1)
    cv2.addWeighted(overlay, alpha, frame, beta, 0, frame)


class _WholeFrameBlendRenderer(CameraFrameRenderer):
    def render_display_frame(self, *args: Any, **kwargs: Any) -> np.ndarray:
        with patch.object(frame_renderer, "_blend_rectangle", _whole_frame_blend):
            return super().render_display_frame(*args, **kwargs)


class CameraFrameRendererTest(unittest.TestCase):
    def setUp(self) -> None:
        self.renderer = CameraFrameRenderer()

    def test_normalized_line_prefers_sampled_curve_points(self) -> None:
        line = TripwireLine(
            start=TripwirePoint(x=0.1, y=0.2),
            end=TripwirePoint(x=0.9, y=0.8),
            sampled_points=[
                TripwirePoint(x=0.1, y=0.2),
                TripwirePoint(x=0.5, y=0.6),
                TripwirePoint(x=0.9, y=0.8),
            ],
        )

        self.assertEqual(
            self.renderer.normalized_line(line),
            ((0.1, 0.2), (0.5, 0.6), (0.9, 0.8)),
        )

    def test_tinted_rectangles_match_a_whole_frame_blend(self) -> None:
        rng = np.random.default_rng(11)
        frame = rng.integers(0, 256, (90, 160, 3), dtype=np.uint8)
        cases = [
            ((10, 12, 70, 60), (34, 197, 94), 0.07, 0.93),
            ((70, 60, 10, 12), (248, 113, 113), 0.07, 0.93),
            ((0, 0, 159, 89), (15, 23, 42), 0.78, 0.22),
            ((-20, -5, 30, 40), (15, 23, 42), 0.78, 0.22),
            ((140, 80, 400, 300), (74, 222, 128), 0.07, 0.93),
            ((5, 5, 5, 5), (255, 255, 255), 0.78, 0.22),
        ]
        for corners, color, alpha, beta in cases:
            with self.subTest(corners=corners):
                expected = frame.copy()
                overlay = expected.copy()
                x1, y1, x2, y2 = corners
                cv2.rectangle(overlay, (x1, y1), (x2, y2), color, -1)
                cv2.addWeighted(overlay, alpha, expected, beta, 0, expected)

                actual = frame.copy()
                _blend_rectangle(actual, corners, color, alpha, beta)

                np.testing.assert_array_equal(actual, expected)

    def test_rectangles_outside_the_frame_leave_it_unchanged(self) -> None:
        frame = np.full((40, 60, 3), 90, dtype=np.uint8)
        _blend_rectangle(frame, (70, 50, 90, 80), (255, 0, 0), 0.78, 0.22)
        self.assertTrue((frame == 90).all())

    def test_people_and_labels_draw_as_before(self) -> None:
        rng = np.random.default_rng(5)
        frame = rng.integers(0, 256, (240, 320, 3), dtype=np.uint8)
        tracks = [
            DisplayTrack(
                track_id=index + 1,
                source_track_id=index + 1,
                bbox=bbox,
                confidence=0.9,
                centroid=(0, 0),
                trigger_point=(bbox[0] + 4, bbox[3] - 4),
                direction=direction,
            )
            for index, (bbox, direction) in enumerate(
                [
                    ((20, 40, 90, 200), "entry"),
                    ((250, 2, 330, 120), "exit"),
                    ((0, 150, 40, 239), None),
                ]
            )
        ]
        roi = RegionOfInterest(left=0.1, top=0.1, width=0.8, height=0.8)

        actual = self.renderer.render_display_frame(
            frame.copy(), tracks, 0.5, None, None, roi, False
        )
        expected = _WholeFrameBlendRenderer().render_display_frame(
            frame.copy(), tracks, 0.5, None, None, roi, False
        )

        np.testing.assert_array_equal(actual, expected)

    def test_resize_preserves_aspect_ratio_and_skips_small_frames(self) -> None:
        large = np.zeros((100, 200, 3), dtype=np.uint8)
        small = np.zeros((50, 80, 3), dtype=np.uint8)

        self.assertEqual(self.renderer.resize_for_processing(large, 100).shape, (50, 100, 3))
        self.assertIs(self.renderer.resize_for_processing(small, 100), small)


if __name__ == "__main__":
    unittest.main()
