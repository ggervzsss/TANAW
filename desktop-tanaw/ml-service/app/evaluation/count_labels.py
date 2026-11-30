"""Versioned local annotation records shared by the annotator and scorer."""

from pathlib import Path
from typing import Annotated, Literal, Self

from pydantic import BaseModel, ConfigDict, Field, model_validator

type Name = Annotated[str, Field(pattern=r"^[A-Za-z0-9][A-Za-z0-9_-]{0,79}$")]
type ZoneId = Annotated[str, Field(min_length=1, max_length=80)]
type Reviewer = Annotated[str, Field(pattern=r"^[A-Za-z][A-Za-z0-9_-]{0,31}$")]
type PersonRef = Annotated[str, Field(pattern=r"^p[1-9][0-9]{0,8}$")]
type Digest = Annotated[str, Field(pattern=r"^[0-9a-f]{64}$")]
type Seconds = Annotated[float, Field(ge=0)]
type Count = Annotated[int, Field(ge=0)]
type BBox = tuple[float, float, float, float]
type Direction = Literal["entry", "exit"]
type Scope = Literal["crossings", "presence", "tracking"]


class AnnotationModel(BaseModel):
    model_config = ConfigDict(extra="forbid", strict=True, allow_inf_nan=False)


class Verification(AnnotationModel):
    clip: Name
    verified: bool = False
    verified_by: Reviewer | None = None

    @model_validator(mode="after")
    def reviewer_required(self) -> Self:
        if self.verified != (self.verified_by is not None):
            raise ValueError("Verified records require a reviewer and drafts must omit it.")
        return self


class Crossing(Verification):
    kind: Literal["crossing"] = "crossing"
    t_seconds: Seconds
    direction: Direction
    person_ref: PersonRef
    line: Name | None = None


class Presence(Verification):
    kind: Literal["presence"] = "presence"
    t_seconds: Seconds
    zone_id: ZoneId
    count: Count


class Detection(AnnotationModel):
    bbox: BBox
    detection_index: Count | None = None

    @model_validator(mode="after")
    def valid_bbox(self) -> Self:
        x1, y1, x2, y2 = self.bbox
        if not (0 <= x1 < x2 <= 1 and 0 <= y1 < y2 <= 1):
            raise ValueError("Expected full-frame normalized xyxy with positive area.")
        return self


class FramePerson(Detection):
    id: PersonRef


class Frame(Verification):
    kind: Literal["frame"] = "frame"
    frame_index: Count
    people: list[FramePerson] = Field(default_factory=list)
    candidates: list[Detection] = Field(default_factory=list)

    @model_validator(mode="after")
    def unique_assignments(self) -> Self:
        if len({person.id for person in self.people}) != len(self.people):
            raise ValueError("Frame person references must be unique.")
        indexes = [p.detection_index for p in self.people if p.detection_index is not None]
        if len(set(indexes)) != len(indexes):
            raise ValueError("A detection can be assigned to only one person per frame.")
        if self.verified and self.candidates:
            raise ValueError("Verified frames must have their suggestions cleared.")
        return self


class Interval(Verification):
    start_seconds: Seconds
    end_seconds: Seconds

    @model_validator(mode="after")
    def valid_interval(self) -> Self:
        if self.end_seconds <= self.start_seconds:
            raise ValueError("An interval must end after it starts.")
        return self


class CrossingWindow(Interval):
    kind: Literal["crossing_window"] = "crossing_window"


class IgnoredInterval(Interval):
    kind: Literal["ignored_interval"] = "ignored_interval"
    scope: Scope


class Visibility(Interval):
    kind: Literal["visibility"] = "visibility"
    person_ref: PersonRef


class VisitorInventory(Verification):
    kind: Literal["visitor_inventory"] = "visitor_inventory"


class Visitor(Verification):
    kind: Literal["visitor"] = "visitor"
    person_ref: PersonRef
    # Unique local visit reference for people with or without a detector track.
    visit_ref: Name
    t_seconds: Seconds | None = None
    source_track_id: Count | None = None


type Label = Annotated[
    Crossing
    | Presence
    | Frame
    | CrossingWindow
    | IgnoredInterval
    | Visibility
    | Visitor
    | VisitorInventory,
    Field(discriminator="kind"),
]


class ClipLabels(AnnotationModel):
    schema_version: Literal[1] = 1
    clip: Name
    video_sha256: Digest
    source_fps: Annotated[float, Field(gt=0)]
    source_frame_count: Annotated[int, Field(gt=0)]
    source_cache_sha256: Digest | None = None
    raw_cache_sha256: Digest | None = None
    records: list[Label] = Field(default_factory=list)

    @model_validator(mode="after")
    def in_clip(self) -> Self:
        duration = self.source_frame_count / self.source_fps
        for record in self.records:
            if record.clip != self.clip:
                raise ValueError("A record's clip differs from the label file's clip.")
            if isinstance(record, Interval) and record.end_seconds > duration:
                raise ValueError("An interval extends beyond the clip.")
            if (
                isinstance(record, Crossing | Presence | Visitor)
                and record.t_seconds is not None
                and record.t_seconds >= duration
            ):
                raise ValueError("A timestamp is outside the clip.")
            if isinstance(record, Frame) and record.frame_index >= self.source_frame_count:
                raise ValueError("A frame index is outside the clip.")
        return self


def dump_labels(labels: ClipLabels) -> str:
    # Validate edited lists before writing. JSON-mode validation also accepts JSON tuples.
    return (
        ClipLabels.model_validate_json(labels.model_dump_json()).model_dump_json(
            indent=2, exclude_none=True
        )
        + "\n"
    )


def load_labels(path: Path) -> ClipLabels:
    return ClipLabels.model_validate_json(path.read_text(encoding="utf-8"))


def atomic_save(path: Path, labels: ClipLabels) -> None:
    encoded = dump_labels(labels)
    temporary = path.with_suffix(".tmp")
    temporary.write_text(encoded, encoding="utf-8")
    temporary.replace(path)
