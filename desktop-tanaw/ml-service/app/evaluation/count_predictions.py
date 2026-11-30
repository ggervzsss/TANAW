"""Adapters for numeric replay files. No video or detector imports."""

from pathlib import Path
from typing import Annotated, Literal, Self

from pydantic import BaseModel, ConfigDict, Field, model_validator

from app.analytics.polygon import Point, validate_polygon
from app.evaluation.count_labels import (
    AnnotationModel,
    BBox,
    ClipLabels,
    Count,
    Digest,
    Direction,
    Name,
    Seconds,
    ZoneId,
)


class Source(AnnotationModel):
    format: Literal["cadence", "tracking", "open_space", "unique_visitors"]
    path: Annotated[str, Field(min_length=1)]
    run: Count | None = None
    frame_size: tuple[Annotated[int, Field(gt=0)], Annotated[int, Field(gt=0)]] | None = None
    source_window: BBox | None = None

    @model_validator(mode="after")
    def valid_options(self) -> Self:
        if (self.format == "cadence") != (self.run is not None):
            raise ValueError("Select a zero-based run index for each cadence report.")
        if self.format != "tracking" and (self.frame_size or self.source_window):
            raise ValueError("Geometry overrides apply only to tracking JSONL.")
        return self


class AnchorZone(AnnotationModel):
    zone_id: ZoneId
    polygon: list[Point]

    @model_validator(mode="after")
    def valid_polygon(self) -> Self:
        validate_polygon(self.polygon)
        return self


class ClipSources(AnnotationModel):
    video_sha256: Digest
    crossings: Source | None = None
    frames: Source | None = None
    presence: Source | None = None
    visitors: Source | None = None
    anchor_zone: AnchorZone | None = None


class Manifest(AnnotationModel):
    independent_clips: bool = False
    clips: dict[Name, ClipSources]


class ReplayModel(BaseModel):
    model_config = ConfigDict(strict=True, allow_inf_nan=False)


class PredEvent(ReplayModel):
    t_seconds: Seconds
    direction: Direction
    track_id: int | None = None


class PredPresence(ReplayModel):
    t_seconds: Seconds
    zone_id: ZoneId
    count: Count | None


class PredTrack(ReplayModel):
    track_id: int
    bbox: BBox


class FrameEvent(ReplayModel):
    direction: Direction
    track_id: int | None = None
    t_seconds: Seconds | None = None


class PredFrame(ReplayModel):
    frame_index: Count
    timestamp: Seconds
    video_sha256: Digest | None = None
    frame_width: Annotated[int, Field(gt=0)] | None = None
    frame_height: Annotated[int, Field(gt=0)] | None = None
    source_window: BBox | None = None
    tracks: list[PredTrack]
    events: list[FrameEvent]


class CadenceDoorway(ReplayModel):
    crossings: list[PredEvent] | None = None
    entries: Count
    exits: Count


class CadenceArea(ReplayModel):
    zone_id: str | None = None
    presence_samples: list[Count | None]


class CadenceRun(ReplayModel):
    sampled_frame_indexes: list[Count]
    sampled_t_seconds: list[Seconds] | None = None
    doorway: CadenceDoorway
    open_space: CadenceArea


class Fingerprints(ReplayModel):
    video_sha256: Digest
    post_association_proxy_sha256: Digest | None = None


class CadenceReport(ReplayModel):
    input_fingerprints: Fingerprints
    results: list[CadenceRun]


class AreaReport(ReplayModel):
    video_sha256: Digest
    presence_samples: list[PredPresence] | None = None


class VisitorReport(ReplayModel):
    input_fingerprints: Fingerprints
    predicted_unique: Count
    track_visitors: dict[str, str | None]
    track_sources: dict[str, list[Count]]


class ReplayInputs:
    def __init__(self, root: Path, sources: ClipSources, labels: ClipLabels) -> None:
        self._root = root
        self._sources = sources
        self._labels = labels
        self._tracking_files: dict[Path, list[PredFrame]] = {}
        self._cadence_files: dict[Path, CadenceReport] = {}
        self._check_video(sources.video_sha256)

    def _check_video(self, digest: str) -> None:
        if digest != self._labels.video_sha256:
            raise ValueError(f"{self._labels.clip}: replay and label video digests differ.")

    def _tracking(self, source: Source) -> list[PredFrame]:
        path = self._root / source.path
        if path not in self._tracking_files:
            frames = [
                PredFrame.model_validate_json(line)
                for line in path.read_text(encoding="utf-8").splitlines()
                if line.strip()
            ]
            if not frames:
                raise ValueError(f"{path}: no tracking frames.")
            self._check_clock(
                [frame.frame_index for frame in frames], [frame.timestamp for frame in frames]
            )
            for frame in frames:
                if frame.video_sha256 is not None:
                    self._check_video(frame.video_sha256)
            self._tracking_files[path] = frames
        return self._tracking_files[path]

    def _cadence(self, source: Source) -> CadenceRun:
        path = self._root / source.path
        if path not in self._cadence_files:
            report = CadenceReport.model_validate_json(path.read_bytes())
            self._check_video(report.input_fingerprints.video_sha256)
            self._cadence_files[path] = report
        report = self._cadence_files[path]
        if source.run is None or source.run >= len(report.results):
            raise ValueError(f"{path}: cadence run index is out of range.")
        return report.results[source.run]

    def _check_clock(self, indexes: list[int], times: list[float]) -> None:
        ordered = sorted(set(indexes))
        if not indexes or indexes != ordered or indexes[-1] >= self._labels.source_frame_count:
            raise ValueError("Replay source frame indexes are missing, repeated or out of range.")
        if len(times) != len(indexes) or any(
            abs(index / self._labels.source_fps - time) > 1e-6
            for index, time in zip(indexes, times, strict=True)
        ):
            raise ValueError("Replay timestamps differ from the label source frame clock.")

    def _cadence_times(self, run: CadenceRun) -> list[float]:
        indexes = run.sampled_frame_indexes
        times = run.sampled_t_seconds
        if times is None:
            times = [index / self._labels.source_fps for index in indexes]
        self._check_clock(indexes, times)
        return times

    def crossings(self) -> list[PredEvent]:
        source = self._sources.crossings
        if source is not None and source.format == "tracking":
            return [
                PredEvent(
                    t_seconds=frame.timestamp if event.t_seconds is None else event.t_seconds,
                    direction=event.direction,
                    track_id=event.track_id,
                )
                for frame in self._tracking(source)
                for event in frame.events
            ]
        if source is not None and source.format == "cadence":
            run = self._cadence(source)
            self._cadence_times(run)
            if run.doorway.crossings is None:
                raise ValueError("Cadence report lacks event timestamps. Regenerate the replay.")
            if (
                sum(e.direction == "entry" for e in run.doorway.crossings) != run.doorway.entries
                or sum(e.direction == "exit" for e in run.doorway.crossings) != run.doorway.exits
            ):
                raise ValueError("Cadence event totals differ from its recorded entry/exit counts.")
            return run.doorway.crossings
        raise ValueError("Crossing labels need a tracking or cadence replay source.")

    def frames(self) -> list[PredFrame]:
        source = self._sources.frames
        if source is None or source.format != "tracking":
            raise ValueError("Frame labels or anchor comparisons need a tracking JSONL source.")
        result = []
        for frame in self._tracking(source):
            width = frame.frame_width
            height = frame.frame_height
            if source.frame_size and (width is None or height is None):
                width, height = source.frame_size
            if width is None or height is None:
                raise ValueError(
                    "Tracking JSONL lacks dimensions. Supply frame_size or regenerate it."
                )
            left, top, span_x, span_y = frame.source_window or source.source_window or (0, 0, 1, 1)
            if not (0 <= left < left + span_x <= 1 and 0 <= top < top + span_y <= 1):
                raise ValueError("Tracking source_window lies outside the source frame.")
            tracks = []
            for track in frame.tracks:
                x1, y1, x2, y2 = track.bbox
                x1, x2 = (left + span_x * min(1, max(0, x / width)) for x in (x1, x2))
                y1, y2 = (top + span_y * min(1, max(0, y / height)) for y in (y1, y2))
                if x2 > x1 and y2 > y1:
                    tracks.append(PredTrack(track_id=track.track_id, bbox=(x1, y1, x2, y2)))
            result.append(frame.model_copy(update={"tracks": tracks}))
        return result

    def presence(self) -> list[PredPresence]:
        source = self._sources.presence
        if source is not None and source.format == "cadence":
            run = self._cadence(source)
            if not run.open_space.zone_id:
                raise ValueError("Cadence report lacks the zone ID. Regenerate the replay.")
            times = self._cadence_times(run)
            return [
                PredPresence(t_seconds=t, zone_id=run.open_space.zone_id, count=count)
                for t, count in zip(times, run.open_space.presence_samples, strict=True)
            ]
        if source is not None and source.format == "open_space":
            report = AreaReport.model_validate_json((self._root / source.path).read_bytes())
            self._check_video(report.video_sha256)
            if report.presence_samples is None:
                raise ValueError(
                    "Open Space report lacks presence snapshots. Regenerate the replay."
                )
            return report.presence_samples
        raise ValueError("Presence labels need an Open Space or cadence replay source.")

    def visitors(self) -> VisitorReport:
        source = self._sources.visitors
        if source is None or source.format != "unique_visitors":
            raise ValueError("A visitor inventory needs an evaluate_unique_visitors replay source.")
        report = VisitorReport.model_validate_json((self._root / source.path).read_bytes())
        self._check_video(report.input_fingerprints.video_sha256)
        return report
