import json
from pathlib import Path

import numpy as np
import pytest
from pydantic import ValidationError

from app.evaluation.count_labels import (
    ClipLabels,
    Crossing,
    Detection,
    Frame,
    IgnoredInterval,
    Visibility,
    Visitor,
    VisitorInventory,
    atomic_save,
    load_labels,
)
from app.evaluation.label_clip_state import Candidate, LabelState


@pytest.fixture
def state() -> LabelState:
    return LabelState(
        ClipLabels(
            clip="test",
            video_sha256="a" * 64,
            source_fps=10,
            source_frame_count=100,
            source_cache_sha256="b" * 64,
        )
    )


@pytest.fixture
def candidates() -> tuple[Candidate, ...]:
    boxes = np.array([[0.1, 0.2, 0.3, 0.8], [0.4, 0.2, 0.6, 0.8]])
    return tuple(
        Candidate(Detection(bbox=(x1, y1, x2, y2), detection_index=i), source_track_id=10 + i)
        for i, (x1, y1, x2, y2) in enumerate(boxes.tolist())
    )


def test_numeric_suggestions_are_drafts_and_review_only_verifies_active_record(
    state: LabelState, candidates: tuple[Candidate, ...], tmp_path: Path
) -> None:
    assert state.apply("f", candidates, "R1")
    assert state.apply("e", candidates, "R1")
    assert state.apply("v", candidates, "R1")
    output = tmp_path / "labels.json"
    atomic_save(output, state.labels)
    draft, crossing = load_labels(output).records
    assert isinstance(draft, Frame)
    assert draft.candidates == [c.detection for c in candidates]
    assert not draft.verified and draft.verified_by is None and draft.people == []
    assert isinstance(crossing, Crossing)
    assert crossing.verified and crossing.verified_by == "R1"
    assert json.loads(output.read_text())["schema_version"] == 1
    assert not output.with_suffix(".tmp").exists()

    assert not state.apply("r", candidates, "R1")
    assert not state.apply("b", candidates, "R1")
    assert state.apply("p", candidates, "R1")
    assert state.apply("v", candidates, "R1")
    verified = state.active_record
    assert isinstance(verified, Frame)
    assert not verified.candidates
    assert [person.detection_index for person in verified.people] == [1]
    assert verified.verified

    assert state.apply("y", candidates, "R2")
    updated = state.active_record
    assert isinstance(updated, Frame)
    assert not updated.people and not updated.verified and updated.verified_by is None


def test_keyboard_navigation_person_numbers_and_half_open_ranges(state: LabelState) -> None:
    for key in ("g", "2", "0", "enter", "m", "d", "d"):
        assert not state.apply(key, (), "R1")
    assert state.apply("i", (), "R1")
    visibility = state.active_record
    assert isinstance(visibility, Visibility)
    assert (visibility.start_seconds, visibility.end_seconds) == (2.0, 2.3)
    for key in ("m", "d", "o"):
        state.apply(key, (), "R1")
    ignored = state.active_record
    assert isinstance(ignored, IgnoredInterval)
    assert ignored.scope == "crossings"
    assert (ignored.start_seconds, ignored.end_seconds) == (2.2, 2.4)
    for key in ("n", "7", "enter"):
        assert not state.apply(key, (), "R1")
    assert state.person_ref == "p7"
    for key in ("n", "0"):
        assert not state.apply(key, (), "R1")
    with pytest.raises(ValueError, match="start at 1"):
        state.apply("enter", (), "R1")
    for key in ("n", "3", "escape"):
        assert not state.apply(key, (), "R1")
    assert state.person_ref == "p7" and state.number_action is None
    state.seek(500)
    assert state.frame == 99


def test_manual_locations_and_visitor_inventory_invalidate_on_edit(
    state: LabelState, candidates: tuple[Candidate, ...]
) -> None:
    state.manual_box = (0.1, 0.2, 0.3, 0.7)
    assert state.apply("p", (), "R1")
    with pytest.raises(ValueError, match="legacy cache"):
        state.apply("s", candidates, "R1")
    assert state.apply("u", (), "R1")
    visit = state.active_record
    assert isinstance(visit, Visitor) and visit.source_track_id is None
    assert state.apply("v", (), "R1")
    assert state.apply("t", (), "R1")
    assert state.apply("v", (), "R1")
    assert not state.apply("b", candidates, "R1")
    assert state.apply("s", candidates, "R1")
    source_visit = state.active_record
    assert isinstance(source_visit, Visitor)
    assert source_visit.source_track_id == 11
    inventory = next(row for row in state.labels.records if isinstance(row, VisitorInventory))
    assert not inventory.verified and inventory.verified_by is None


def test_a_review_requires_anonymous_initials_or_role(state: LabelState) -> None:
    state.apply("e", (), "R1")
    with pytest.raises(ValidationError, match="string_pattern_mismatch"):
        state.apply("v", (), "Reviewer Name")
    assert state.active_record is not None and not state.active_record.verified
