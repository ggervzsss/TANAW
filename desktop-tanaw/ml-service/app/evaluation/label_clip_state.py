"""Pure keystroke handling and numeric pre-fills for the local annotator."""

from dataclasses import dataclass
from typing import Literal

from app.evaluation.count_labels import (
    BBox,
    ClipLabels,
    Crossing,
    CrossingWindow,
    Detection,
    Frame,
    FramePerson,
    IgnoredInterval,
    Label,
    Presence,
    Visibility,
    Visitor,
    VisitorInventory,
)

type NumberAction = Literal["seek", "person", "count"]


@dataclass(frozen=True)
class Candidate:
    detection: Detection
    source_track_id: int | None = None


@dataclass
class LabelState:
    labels: ClipLabels
    zone_id: str = "main"
    line: str | None = None
    frame: int = 0
    person: int = 1
    selected_box: int = 0
    active: int | None = None
    interval_start: int | None = None
    manual_box: BBox | None = None
    number_action: NumberAction | None = None
    digits: str = ""

    @property
    def time(self) -> float:
        return self.frame / self.labels.source_fps

    @property
    def person_ref(self) -> str:
        return f"p{self.person}"

    @property
    def active_record(self) -> Label | None:
        return None if self.active is None else self.labels.records[self.active]

    def seek(self, frame: int) -> None:
        self.frame = max(0, min(frame, self.labels.source_frame_count - 1))
        self.selected_box = 0
        self.manual_box = None
        self.active = None

    def _write(self, record: Label, index: int | None = None) -> None:
        if index is None:
            index = len(self.labels.records)
            self.labels.records.append(record)
        else:
            self.labels.records[index] = record
        self.active = index
        if isinstance(record, Visitor):
            self._invalidate_inventory()

    def _invalidate_inventory(self) -> None:
        for i, record in enumerate(self.labels.records):
            if isinstance(record, VisitorInventory) and record.verified:
                self.labels.records[i] = VisitorInventory(clip=record.clip)

    def _frame_record(self) -> tuple[int | None, Frame]:
        for index, record in enumerate(self.labels.records):
            if isinstance(record, Frame) and record.frame_index == self.frame:
                return index, record
        return None, Frame(clip=self.labels.clip, frame_index=self.frame)

    def _visit(self, source_id: int | None) -> None:
        visits = [(i, row) for i, row in enumerate(self.labels.records) if isinstance(row, Visitor)]
        index = None
        existing = None
        if source_id is not None:
            for i, record in visits:
                if record.source_track_id == source_id:
                    index, existing = i, record
                    break
        refs = {record.visit_ref for _, record in visits}
        ordinal = len(refs) + 1
        while f"v{ordinal}" in refs:
            ordinal += 1
        self._write(
            Visitor(
                clip=self.labels.clip,
                person_ref=self.person_ref,
                visit_ref=existing.visit_ref if existing else f"v{ordinal}",
                source_track_id=source_id,
                t_seconds=self.time,
            ),
            index,
        )

    def _number(self, key: str) -> bool:
        if key in ("escape", "backspace"):
            self.digits = self.digits[:-1] if key == "backspace" else ""
            if key == "escape":
                self.number_action = None
        elif key in "0123456789" and len(key) == 1 and len(self.digits) < 9:
            self.digits += key
        elif key == "enter" and self.digits:
            value = int(self.digits)
            action = self.number_action
            self.number_action = None
            self.digits = ""
            if action == "seek":
                self.seek(value)
            elif action == "person":
                if value == 0:
                    raise ValueError("Person numbers start at 1.")
                self.person = value
            else:
                index = next(
                    (
                        i
                        for i, record in enumerate(self.labels.records)
                        if isinstance(record, Presence)
                        and record.t_seconds == self.time
                        and record.zone_id == self.zone_id
                    ),
                    None,
                )
                self._write(
                    Presence(
                        clip=self.labels.clip,
                        t_seconds=self.time,
                        zone_id=self.zone_id,
                        count=value,
                    ),
                    index,
                )
                return True
        return False

    def _range(self, key: str) -> None:
        if self.interval_start is None or self.frame < self.interval_start:
            raise ValueError("Mark an interval start with M and go to its last frame.")
        start = self.interval_start / self.labels.source_fps
        end = (self.frame + 1) / self.labels.source_fps
        if key == "w":
            record: Label = CrossingWindow(
                clip=self.labels.clip, start_seconds=start, end_seconds=end
            )
        elif key == "i":
            record = Visibility(
                clip=self.labels.clip,
                start_seconds=start,
                end_seconds=end,
                person_ref=self.person_ref,
            )
        else:
            scope: Literal["crossings", "presence", "tracking"] = (
                "crossings" if key == "o" else "presence" if key == "k" else "tracking"
            )
            record = IgnoredInterval(
                clip=self.labels.clip, start_seconds=start, end_seconds=end, scope=scope
            )
        self._write(record)
        self.interval_start = None

    def _navigate_record(self) -> None:
        if self.labels.records:
            index = 0 if self.active is None else (self.active + 1) % len(self.labels.records)
            record = self.labels.records[index]
            if isinstance(record, Frame):
                self.seek(record.frame_index)
            elif isinstance(record, Crossing | Presence | Visitor) and record.t_seconds is not None:
                self.seek(round(record.t_seconds * self.labels.source_fps))
            elif isinstance(record, CrossingWindow | IgnoredInterval | Visibility):
                self.seek(round(record.start_seconds * self.labels.source_fps))
            self.active = index

    def apply(self, key: str, candidates: tuple[Candidate, ...], reviewer: str) -> bool:
        """Apply one UI key. Return whether the annotation file needs saving."""
        if self.number_action is not None:
            return self._number(key)

        clip = self.labels.clip
        candidate = candidates[self.selected_box % len(candidates)] if candidates else None
        match key:
            case "a" | "d" | "j" | "l":
                one_second = max(1, round(self.labels.source_fps))
                self.seek(self.frame + {"a": -1, "d": 1, "j": -one_second, "l": one_second}[key])
            case "g":
                self.number_action = "seek"
            case "n":
                self.number_action = "person"
            case "c":
                self.number_action = "count"
            case "b":
                if candidates:
                    self.selected_box = (self.selected_box + 1) % len(candidates)
                self.manual_box = None
            case "r":
                self._navigate_record()
            case "m":
                self.interval_start = self.frame
            case "e" | "q":
                self._write(
                    Crossing(
                        clip=clip,
                        t_seconds=self.time,
                        direction="entry" if key == "e" else "exit",
                        person_ref=self.person_ref,
                        line=self.line,
                    )
                )
                return True
            case "w" | "i" | "o" | "k" | "h":
                self._range(key)
                return True
            case "t":
                for i, record in enumerate(self.labels.records):
                    if isinstance(record, VisitorInventory):
                        self.active = i
                        return False
                self._write(VisitorInventory(clip=clip))
                return True
            case "s" | "u":
                if key == "s" and (
                    candidate is None or candidate.source_track_id is None or self.manual_box
                ):
                    raise ValueError("Select a legacy cache box with a source track ID.")
                self._visit(candidate.source_track_id if key == "s" and candidate else None)
                return True
            case "y":
                index, record = self._frame_record()
                people = [person for person in record.people if person.id != self.person_ref]
                if index is not None and len(people) != len(record.people):
                    self._write(
                        Frame(
                            clip=clip,
                            frame_index=self.frame,
                            people=people,
                            candidates=record.candidates,
                        ),
                        index,
                    )
                    return True
            case "f" | "z" | "p":
                index, record = self._frame_record()
                if index is not None and key in ("f", "z"):
                    self.active = index
                    return False
                if key == "f":
                    record.candidates = [item.detection for item in candidates]
                elif key == "p":
                    if self.manual_box is not None:
                        detection = Detection(bbox=self.manual_box)
                    elif candidate is not None:
                        detection = candidate.detection
                    else:
                        raise ValueError("Select a cache box or drag a manual box.")
                    people = [
                        item
                        for item in record.people
                        if item.id != self.person_ref
                        and (
                            detection.detection_index is None
                            or item.detection_index != detection.detection_index
                        )
                    ]
                    record = Frame(
                        clip=clip,
                        frame_index=self.frame,
                        people=[
                            *people,
                            FramePerson(
                                id=self.person_ref,
                                bbox=detection.bbox,
                                detection_index=detection.detection_index,
                            ),
                        ],
                        candidates=record.candidates,
                    )
                self._write(record, index)
                return True
            case "v" if (active := self.active_record) is not None:
                # Verification is an explicit review of this record. Suggestions never score.
                changes: dict[str, object] = {"verified": True, "verified_by": reviewer}
                if isinstance(active, Frame):
                    changes["candidates"] = []
                verified = type(active).model_validate({**active.model_dump(), **changes})
                self._write(verified, self.active)
                return True
            case "x" if (active := self.active_record) is not None and self.active is not None:
                del self.labels.records[self.active]
                if isinstance(active, Visitor):
                    self._invalidate_inventory()
                self.active = None
                return True
        return False
