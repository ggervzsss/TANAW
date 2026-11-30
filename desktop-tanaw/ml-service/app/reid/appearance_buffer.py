from dataclasses import dataclass, field
from typing import Protocol

import numpy as np

from app.counting.geometry import Centroid


class TrackLike(Protocol):
    @property
    def track_id(self) -> int: ...

    @property
    def bbox(self) -> tuple[int, int, int, int]: ...

    @property
    def confidence(self) -> float: ...

    @property
    def centroid(self) -> Centroid: ...

    @property
    def counting_point(self) -> Centroid: ...


@dataclass(frozen=True)
class AppearanceSample:
    embedding: np.ndarray
    quality: float
    requested_at: float
    completed_at: float
    source_track_id: int


@dataclass
class TrackAppearance:
    last_seen_at: float
    last_requested_at: float | None = None
    eligible_since: float | None = None
    first_sample_needed: bool = False
    refresh_requested_at: float | None = None
    first_sample_at: float | None = None
    samples: list[AppearanceSample] = field(default_factory=list)
    # The newest samples regardless of quality, so a long track keeps showing its current view.
    recent: list[AppearanceSample] = field(default_factory=list)


class TrackAppearanceBuffer:
    def __init__(
        self,
        max_samples_per_track: int = 5,
        sample_interval_seconds: float = 1 / 3,
        track_ttl_seconds: float = 10.0,
        min_detection_confidence: float = 0.45,
        min_bbox_height_px: int = 80,
        max_edge_clip_fraction: float = 0.30,
        stop_when_full: bool = False,
        max_occlusion_fraction: float = 0.25,
        recent_samples_per_track: int = 3,
        keep_first_samples: bool = False,
        consensus_selection_seconds: float = 0.0,
    ) -> None:
        self.max_samples_per_track = max_samples_per_track
        self.sample_interval_seconds = sample_interval_seconds
        self.track_ttl_seconds = track_ttl_seconds
        self.min_detection_confidence = min_detection_confidence
        self.min_bbox_height_px = min_bbox_height_px
        self.max_edge_clip_fraction = max_edge_clip_fraction
        self.stop_when_full = stop_when_full
        self.max_occlusion_fraction = max_occlusion_fraction
        self.recent_samples_per_track = max(1, recent_samples_per_track)
        self.keep_first_samples = keep_first_samples
        self.consensus_selection_seconds = consensus_selection_seconds
        self._tracks: dict[int, TrackAppearance] = {}

    def reset(self) -> None:
        self._tracks.clear()

    def begin_frame(self, observed_at: float) -> None:
        stale_before_frame = observed_at - self.track_ttl_seconds
        for track_id, state in list(self._tracks.items()):
            if state.last_seen_at < stale_before_frame:
                del self._tracks[track_id]

    def should_sample(
        self,
        track: TrackLike,
        frame_width: int,
        frame_height: int,
        observed_at: float,
        occlusion: float = 0.0,
        *,
        evidence_needed: bool = False,
        sample_required: bool = True,
    ) -> bool:
        """Whether to embed this crop now; ``occlusion`` is the share another box covers."""
        if track.track_id <= 0:
            return False
        state = self._tracks.setdefault(track.track_id, TrackAppearance(observed_at))
        state.last_seen_at = observed_at
        if not sample_required:
            state.eligible_since = None
            return False
        state.first_sample_needed |= evidence_needed
        if (
            track.confidence < self.min_detection_confidence
            or occlusion > self.max_occlusion_fraction
            or self.quality_score(track, frame_width, frame_height) <= 0
        ):
            return False
        if self.stop_when_full and len(state.samples) >= self.max_samples_per_track:
            return False
        if (
            state.last_requested_at is not None
            and observed_at + 1e-9 < state.last_requested_at + self.sample_interval_seconds
        ):
            return False
        if state.eligible_since is None:
            state.eligible_since = observed_at
        return True

    def admission_priority(self, track_id: int) -> tuple[bool, float, int]:
        state = self._tracks[track_id]
        assert state.eligible_since is not None
        return not (state.first_sample_needed and not state.samples), state.eligible_since, track_id

    def request_refresh(self, track_id: int, requested_at: float) -> None:
        if (state := self._tracks.get(track_id)) is not None and state.samples:
            state.refresh_requested_at = requested_at

    def refresh_needed(self, track_id: int, observed_at: float, interval: float) -> bool:
        state = self._tracks.get(track_id)
        return bool(
            state
            and state.samples
            and (
                state.refresh_requested_at is not None
                or observed_at >= (state.last_requested_at or 0.0) + interval
            )
        )

    def has_sample_since(self, track_id: int, capture_at: float) -> bool:
        state = self._tracks.get(track_id)
        return bool(state and state.recent and state.recent[-1].requested_at >= capture_at)

    def _inside_selection_window(self, state: TrackAppearance, requested_at: float) -> bool:
        return bool(
            self.consensus_selection_seconds
            and state.first_sample_at is not None
            and 0 <= requested_at - state.first_sample_at <= self.consensus_selection_seconds
        )

    def record_sample(
        self,
        track_id: int,
        embedding: np.ndarray,
        quality: float,
        requested_at: float,
        completed_at: float | None = None,
        *,
        source_track_id: int | None = None,
    ) -> None:
        if track_id <= 0:
            return

        state = self._tracks.setdefault(track_id, TrackAppearance(requested_at))
        if state.first_sample_at is None:
            state.first_sample_at = requested_at
        sample = AppearanceSample(
            embedding=embedding.astype(np.float32),
            quality=quality,
            requested_at=requested_at,
            completed_at=requested_at if completed_at is None else completed_at,
            source_track_id=track_id if source_track_id is None else source_track_id,
        )
        if (
            not self.keep_first_samples
            or len(state.samples) < self.max_samples_per_track
            or self._inside_selection_window(state, requested_at)
        ):
            state.samples.append(sample)
            state.samples.sort(
                key=lambda sample: (sample.quality, sample.requested_at), reverse=True
            )
            state.samples = state.samples[: self.max_samples_per_track]
        if state.refresh_requested_at is not None and requested_at >= state.refresh_requested_at:
            state.refresh_requested_at = None
        state.recent = sorted([*state.recent, sample], key=lambda sample: sample.requested_at)[
            -self.recent_samples_per_track :
        ]

    def mark_sample_requested(self, track_id: int, observed_at: float) -> None:
        state = self._tracks[track_id]
        state.last_requested_at = observed_at
        state.eligible_since = None

    def remap_track(self, previous_track_id: int, target_track_id: int) -> None:
        if previous_track_id == target_track_id:
            return
        previous = self._tracks.pop(previous_track_id, None)
        if previous is None:
            return
        target = self._tracks.get(target_track_id)
        if target is None:
            self._tracks[target_track_id] = previous
            return
        target.last_seen_at = max(target.last_seen_at, previous.last_seen_at)
        target.first_sample_needed |= previous.first_sample_needed
        if previous.refresh_requested_at is not None and (
            target.refresh_requested_at is None
            or previous.refresh_requested_at > target.refresh_requested_at
        ):
            target.refresh_requested_at = previous.refresh_requested_at
        if previous.last_requested_at is not None and (
            target.last_requested_at is None
            or target.last_requested_at < previous.last_requested_at
        ):
            target.last_requested_at = previous.last_requested_at
        if previous.eligible_since is not None and (
            target.eligible_since is None or previous.eligible_since < target.eligible_since
        ):
            target.eligible_since = previous.eligible_since
        target.samples.extend(previous.samples)
        if self.keep_first_samples:
            target.samples.sort(key=lambda sample: sample.requested_at)
            target.samples = target.samples[: self.max_samples_per_track]
        target.samples.sort(key=lambda sample: (sample.quality, sample.requested_at), reverse=True)
        target.samples = target.samples[: self.max_samples_per_track]
        target.recent = sorted(
            [*target.recent, *previous.recent], key=lambda sample: sample.requested_at
        )[-self.recent_samples_per_track :]

    def embedding_for_track(self, track_id: int) -> np.ndarray | None:
        state = self._tracks.get(track_id)
        if state is None or not state.samples:
            return None

        weights = np.array(
            [max(sample.quality, 1e-6) for sample in state.samples], dtype=np.float32
        )
        embeddings = np.stack([sample.embedding for sample in state.samples]).astype(np.float32)
        weighted = np.average(embeddings, axis=0, weights=weights)
        norm = float(np.linalg.norm(weighted))
        if norm <= 1e-9:
            return None
        return (weighted / norm).astype(np.float32)

    def recent_embedding_for_track(self, track_id: int) -> np.ndarray | None:
        """The track's latest view: the mean of its newest samples."""
        state = self._tracks.get(track_id)
        if state is None or not state.recent:
            return None
        stacked = np.stack([sample.embedding for sample in state.recent]).astype(np.float32)
        weighted = stacked.sum(axis=0)
        norm = float(np.linalg.norm(weighted))
        if norm <= 1e-9:
            return None
        return np.asarray(weighted / norm, dtype=np.float32)

    def samples_for_track(self, track_id: int) -> list[tuple[np.ndarray, float]]:
        """The kept embeddings with their quality scores, best first."""
        return [(sample.embedding, sample.quality) for sample in self.kept_views(track_id)]

    def kept_views(self, track_id: int) -> tuple[AppearanceSample, ...]:
        """The kept samples with their original request metadata, including after a remap."""
        state = self._tracks.get(track_id)
        return tuple(state.samples) if state is not None else ()

    def sample_count_for_track(self, track_id: int) -> int:
        state = self._tracks.get(track_id)
        return len(state.samples) if state is not None else 0

    def quality_score(self, track: TrackLike, frame_width: int, frame_height: int) -> float:
        x1, y1, x2, y2 = track.bbox
        bbox_width = max(0, x2 - x1)
        bbox_height = max(0, y2 - y1)
        if bbox_height < self.min_bbox_height_px or bbox_width <= 0:
            return 0.0

        horizontal_clip = 0
        if x1 <= 0:
            horizontal_clip += 1
        if x2 >= frame_width:
            horizontal_clip += 1
        vertical_clip = 0
        if y1 <= 0:
            vertical_clip += 1
        if y2 >= frame_height:
            vertical_clip += 1
        clip_fraction = (horizontal_clip + vertical_clip) / 4.0
        if clip_fraction > self.max_edge_clip_fraction:
            return 0.0

        size_score = min(1.0, bbox_height / max(float(frame_height) * 0.45, 1.0))
        return float(track.confidence * 0.65 + size_score * 0.35)
