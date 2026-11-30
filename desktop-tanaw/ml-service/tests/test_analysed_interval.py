import pytest

from app.tracking.analysed_interval import AnalysedIntervalEstimator


def test_capture_interval_warmup_and_median_reject_jitter_and_nonmonotonic_samples() -> None:
    cadence = AnalysedIntervalEstimator()
    for at in (40.0, 40.9, 41.8):
        assert cadence.observe(at)
        assert cadence.estimate_seconds is None
    assert cadence.observe(43.5)
    assert cadence.latest_seconds == pytest.approx(1.7)
    assert cadence.estimate_seconds == pytest.approx(0.9)
    for invalid in (43.5, 43.1, float("nan"), float("inf")):
        assert not cadence.observe(invalid)
    assert cadence.observe(44.5)
    assert cadence.latest_seconds == pytest.approx(1.0)
    assert cadence.estimate_seconds == pytest.approx(0.95)
    for at in (45.0, 45.5, 46.0, 46.5, 47.0, 47.5, 48.0):
        assert cadence.observe(at)
    assert cadence.estimate_seconds == 0.5


def test_capture_interval_warms_up_again_after_gap_or_reconnect() -> None:
    cadence = AnalysedIntervalEstimator()
    for at in (0.0, 0.5, 1.0, 1.5):
        assert cadence.observe(at)
    assert cadence.estimate_seconds == 0.5
    assert cadence.observe(20.0)
    assert cadence.latest_seconds == 18.5
    assert cadence.estimate_seconds is None
    assert cadence.observe(20.5)
    assert cadence.latest_seconds == 0.5
    cadence.reset()
    assert cadence.observe(0.0)
    assert cadence.latest_seconds is None
    assert cadence.estimate_seconds is None
