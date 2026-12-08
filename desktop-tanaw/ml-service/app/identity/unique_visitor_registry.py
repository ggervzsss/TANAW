from collections.abc import Callable
from datetime import UTC, datetime, time, timedelta
from uuid import uuid4
from zoneinfo import ZoneInfo

import numpy as np

from app.identity.gallery_store import VisitorGalleryStore
from app.identity.models import (
    VisitorDecision,
    VisitorIdentity,
    VisitorModelEmbedding,
    VisitorPrototype,
)
from app.identity.models import (
    normalize_embedding as _normalize_embedding,
)
from app.storage.session_store import SessionStore


class UniqueVisitorRegistry:
    def __init__(
        self,
        session_store: SessionStore,
        model_name: str = "person_reid_onnx",
        timezone_name: str = "Asia/Manila",
        retention_grace_hours: int = 2,
        strong_match_threshold: float = 0.72,
        confirmed_match_threshold: float = 0.80,
        new_visitor_threshold: float = 0.60,
        top_match_margin: float = 0.05,
        quality_model_name: str | None = None,
        quality_strong_match_threshold: float = 0.74,
        quality_confirmed_match_threshold: float = 0.82,
        quality_top_match_margin: float = 0.05,
        reconciliation_match_threshold: float = 0.80,
        consensus_reconciliation_match_threshold: float = 0.75,
        quality_reconciliation_match_threshold: float = 0.80,
        min_provisional_observations: int = 2,
        max_prototypes_per_identity: int = 3,
        prototype_update_threshold: float = 0.82,
        identity_namespace: str | None = None,
        record_sightings: bool = True,
        view_learning_threshold: float = 0.72,
        provisional_decision_seconds: float = 0.0,
    ) -> None:
        # A gallery signature includes its identity scope as well as its model, so the
        # establishment gallery never matches a camera's own session gallery.
        if identity_namespace is not None:
            model_name = f"{model_name}@{identity_namespace}"
            if quality_model_name is not None:
                quality_model_name = f"{quality_model_name}@{identity_namespace}"
        self._gallery_store = VisitorGalleryStore(
            session_store, model_name, quality_model_name, record_sightings=record_sightings
        )
        self.model_name = model_name
        self.timezone = ZoneInfo(timezone_name)
        self.retention_grace_hours = retention_grace_hours
        self.strong_match_threshold = strong_match_threshold
        self.confirmed_match_threshold = max(strong_match_threshold, confirmed_match_threshold)
        self.new_visitor_threshold = new_visitor_threshold
        self.top_match_margin = top_match_margin
        self.quality_model_name = quality_model_name
        self.quality_strong_match_threshold = quality_strong_match_threshold
        self.quality_confirmed_match_threshold = max(
            quality_strong_match_threshold, quality_confirmed_match_threshold
        )
        self.quality_top_match_margin = quality_top_match_margin
        self.reconciliation_match_threshold = max(
            strong_match_threshold, reconciliation_match_threshold
        )
        self.consensus_reconciliation_match_threshold = max(
            strong_match_threshold,
            min(
                reconciliation_match_threshold,
                consensus_reconciliation_match_threshold,
            ),
        )
        self.quality_reconciliation_match_threshold = max(
            quality_strong_match_threshold,
            quality_reconciliation_match_threshold,
        )
        self.min_provisional_observations = max(2, min_provisional_observations)
        self.max_prototypes_per_identity = max(1, max_prototypes_per_identity)
        self.prototype_update_threshold = prototype_update_threshold
        # A bound physical track keeps teaching its visitor new views (front, back, turned)
        # while each view stays consistent with both the visitor and the track's own
        # appearance. A tracker ID switch shows another person, who must not be learned.
        self.view_learning_threshold = view_learning_threshold
        # With a positive wait, an uncertain identity is decided once, when its observation
        # ends or the wait elapses, from every view collected meanwhile.
        self.provisional_decision_seconds = max(0.0, provisional_decision_seconds)
        self._provisional_since: dict[str, datetime] = {}
        # Visitors seen at the same time as a given visitor, who are therefore other people.
        # An uncertain identity can be settled long after its person left, so the people
        # present at decision time say nothing about who stood beside it.
        self.co_visible_visitors: Callable[[str], frozenset[str]] = lambda _visitor_id: frozenset()
        # The last view each physical track taught its visitor; an unchanged view is not news.
        self._track_learned_views: dict[int, np.ndarray] = {}
        self._business_date: str | None = None
        self._camera_id: int | None = None
        self._gallery: list[VisitorIdentity] = []
        self._quality_gallery: dict[str, VisitorModelEmbedding] = {}
        self._track_visitors: dict[int, str] = {}
        self._stashed_track_visitors: dict[tuple[str, int | None], dict[int, str]] = {}
        self._last_cleanup_at: str | None = None

    def prepare(self, camera_id: int | None, now: datetime | None = None) -> None:
        now = now or datetime.now(UTC)
        self.cleanup_expired(now)
        business_date = self.business_date_for(now)
        if business_date == self._business_date and camera_id == self._camera_id:
            return

        # Keep each day's live track bindings: identifying an entry on the day it crossed,
        # just after midnight, briefly switches back to that day and must not make every
        # person in view today look new.
        if self._business_date is not None:
            self._stashed_track_visitors[(self._business_date, self._camera_id)] = dict(
                self._track_visitors
            )
        self._business_date = business_date
        self._camera_id = camera_id
        self._track_visitors = self._stashed_track_visitors.pop((business_date, camera_id), {})
        while len(self._stashed_track_visitors) > 2:
            self._stashed_track_visitors.pop(next(iter(self._stashed_track_visitors)))
        self._track_learned_views.clear()
        self._gallery = self._load_gallery(business_date, camera_id, now)
        self._quality_gallery = self._load_quality_gallery(business_date, camera_id, now)
        valid = {identity.visitor_id for identity in self._gallery}
        self._track_visitors = {
            track: visitor for track, visitor in self._track_visitors.items() if visitor in valid
        }

    def reset_session_tracks(self) -> None:
        self._track_visitors.clear()
        self._stashed_track_visitors.clear()
        self._track_learned_views.clear()

    def invalidate_gallery(self) -> None:
        """Discard the standalone camera's uncommitted identity state."""
        self.reset_session_tracks()
        self._business_date = None
        self._gallery.clear()
        self._quality_gallery.clear()
        self._provisional_since.clear()
        self._last_cleanup_at = None

    def refresh_gallery(self, camera_id: int | None, now: datetime) -> None:
        """Reload persisted identities without discarding current physical-track bindings."""
        self.prepare(camera_id, now)
        self._gallery = self._load_gallery(self.business_date_for(now), camera_id, now)
        self._quality_gallery = self._load_quality_gallery(
            self.business_date_for(now), camera_id, now
        )
        valid = {identity.visitor_id for identity in self._gallery}
        self._track_visitors = {
            track: visitor for track, visitor in self._track_visitors.items() if visitor in valid
        }

    def forget_session_track(self, track_id: int) -> None:
        self._track_visitors.pop(track_id, None)
        for bindings in self._stashed_track_visitors.values():
            bindings.pop(track_id, None)
        self._track_learned_views.pop(track_id, None)

    def confirmed_visitor_count(self, camera_id: int | None, now: datetime | None = None) -> int:
        now = now or datetime.now(UTC)
        if self.business_date_for(now) != self._business_date or camera_id != self._camera_id:
            self.prepare(camera_id, now)
        return sum(identity.identity_status == "confirmed" for identity in self._gallery)

    def remap_session_track(self, previous_track_id: int, target_track_id: int) -> None:
        visitor_id = self._track_visitors.pop(previous_track_id, None)
        if visitor_id is not None and target_track_id not in self._track_visitors:
            self._track_visitors[target_track_id] = visitor_id

    def visitor_id_for_track(self, track_id: int) -> str | None:
        return self._track_visitors.get(track_id)

    def cleanup_expired(self, now: datetime | None = None) -> int:
        now = now or datetime.now(UTC)
        deleted_count = self._gallery_store.cleanup_expired(now)
        self._last_cleanup_at = now.isoformat()
        if deleted_count and self._business_date is not None:
            self._gallery = self._load_gallery(self._business_date, self._camera_id, now)
            self._quality_gallery = self._load_quality_gallery(
                self._business_date, self._camera_id, now
            )
        return deleted_count

    def status(self) -> dict[str, int | str | None]:
        return {
            "reid_gallery_size": len(self._gallery),
            "reid_provisional_gallery_size": sum(
                identity.identity_status == "provisional" for identity in self._gallery
            ),
            "reid_quality_gallery_size": len(self._quality_gallery),
            "reid_business_date": self._business_date,
            "reid_last_cleanup_at": self._last_cleanup_at,
        }

    def resolve_entry(
        self,
        *,
        track_id: int,
        camera_id: int | None,
        embedding: np.ndarray | None,
        detection_confidence: float | None,
        bbox: tuple[int, int, int, int] | None,
        quality_embedding: np.ndarray | None = None,
        now: datetime | None = None,
        excluded_visitor_ids: frozenset[str] = frozenset(),
        view_embedding: np.ndarray | None = None,
        finalize: bool = False,
        allow_new_identity: bool = True,
    ) -> VisitorDecision:
        """Match a track's appearance to today's visitors.

        ``view_embedding`` is the track's latest view, learned by its bound visitor.
        ``finalize`` marks the observation's last update, which settles an uncertain identity.
        Without ``allow_new_identity`` an unmatched track stays unidentified.
        """
        now = now or datetime.now(UTC)
        self.prepare(camera_id, now)
        business_date = self.business_date_for(now)
        normalized = _normalize_embedding(embedding) if embedding is not None else None
        quality_normalized = (
            _normalize_embedding(quality_embedding) if quality_embedding is not None else None
        )
        view = _normalize_embedding(view_embedding) if view_embedding is not None else None

        if self._track_visitors.get(track_id) in excluded_visitor_ids:
            self._track_visitors.pop(track_id)
        if track_id in self._track_visitors:
            visitor_id = self._track_visitors[track_id]
            identity = self._identity_for_visitor(visitor_id)
            if (
                identity is not None
                and identity.identity_status == "provisional"
                and normalized is not None
            ):
                repeat_score = self._identity_score(identity, normalized)
                if repeat_score >= self.strong_match_threshold:
                    self._learn_from_track(identity, track_id, normalized, view, now)
                    self._update_quality_embedding_if_consistent(identity, quality_normalized, now)
                    if not self._provisional_decision_due(identity, now, finalize):
                        return self._provisional_pending(
                            identity,
                            track_id,
                            camera_id,
                            repeat_score,
                            detection_confidence,
                            bbox,
                            now,
                        )
                    return self._resolve_provisional_identity(
                        identity,
                        track_id=track_id,
                        camera_id=camera_id,
                        score=repeat_score,
                        detection_confidence=detection_confidence,
                        bbox=bbox,
                        now=now,
                        excluded_visitor_ids=excluded_visitor_ids,
                        force=finalize,
                    )
            elif (
                identity is not None
                and identity.identity_status == "confirmed"
                and normalized is not None
            ):
                self._learn_from_track(identity, track_id, normalized, view, now)

            decision = VisitorDecision(
                visitor_id=visitor_id,
                is_unique_entry=False,
                reid_score=1.0,
                reid_decision="track_existing",
                identity_confidence=(
                    "low"
                    if identity is not None and identity.identity_status == "provisional"
                    else "high"
                ),
                business_date=business_date,
            )
            self._persist_sighting(decision, track_id, camera_id, detection_confidence, bbox, now)
            return decision

        if normalized is None and embedding is None:
            return VisitorDecision(
                visitor_id=None,
                is_unique_entry=True,
                reid_score=None,
                reid_decision="degraded_no_embedding",
                identity_confidence="degraded",
                business_date=business_date,
            )

        if normalized is None:
            return VisitorDecision(
                visitor_id=None,
                is_unique_entry=True,
                reid_score=None,
                reid_decision="degraded_invalid_embedding",
                identity_confidence="degraded",
                business_date=business_date,
            )

        quality_match, quality_score, quality_margin = self._best_quality_match(
            quality_normalized, excluded_visitor_ids
        )
        fast_match, fast_score, fast_margin = self._best_match(normalized, excluded_visitor_ids)

        match = None
        score = fast_score
        decision_name = "matched_existing"
        if (
            quality_match is not None
            and quality_score is not None
            and quality_score >= self._quality_match_threshold(quality_match)
            and quality_margin >= self.quality_top_match_margin
        ):
            match = quality_match
            score = quality_score
            decision_name = "matched_existing_quality"
        elif (
            fast_match is not None
            and fast_score is not None
            and fast_score >= self._fast_match_threshold(fast_match)
            and fast_margin >= self.top_match_margin
            and not self._quality_disagrees_with_fast_match(
                fast_match,
                quality_match,
                quality_score,
                quality_margin,
            )
        ):
            match = fast_match

        if match is not None:
            selected_fast_score = float(match.embedding @ normalized)
            if match.identity_status == "provisional":
                self._update_identity(match, normalized, now)
            elif selected_fast_score >= max(
                self.confirmed_match_threshold, self.prototype_update_threshold
            ):
                self._update_identity(match, normalized, now)
            self._update_quality_embedding_if_consistent(match, quality_normalized, now)

            if match.identity_status == "provisional":
                if not self._provisional_decision_due(match, now, finalize):
                    return self._provisional_pending(
                        match, track_id, camera_id, score, detection_confidence, bbox, now
                    )
                return self._resolve_provisional_identity(
                    match,
                    track_id=track_id,
                    camera_id=camera_id,
                    score=score,
                    detection_confidence=detection_confidence,
                    bbox=bbox,
                    now=now,
                    excluded_visitor_ids=excluded_visitor_ids,
                )

            self._track_visitors[track_id] = match.visitor_id
            decision = VisitorDecision(
                visitor_id=match.visitor_id,
                is_unique_entry=False,
                reid_score=score,
                reid_decision=decision_name,
                identity_confidence="high",
                business_date=business_date,
            )
            self._persist_sighting(decision, track_id, camera_id, detection_confidence, bbox, now)
            return decision

        if not allow_new_identity:
            return VisitorDecision(
                visitor_id=None,
                is_unique_entry=False,
                reid_score=fast_score,
                reid_decision="unmatched",
                identity_confidence="unmatched",
                business_date=business_date,
            )

        visitor_id = str(uuid4())
        decision_name = "new"
        confidence = "high"
        if fast_score is not None and fast_score >= self.new_visitor_threshold:
            decision_name = "ambiguous_new"
            confidence = "low"

        identity = VisitorIdentity(
            visitor_id=visitor_id,
            business_date=business_date,
            camera_id=camera_id,
            embedding=normalized,
            embedding_count=1,
            model_name=self.model_name,
            expires_at=self.expires_at_for(now).isoformat(),
            identity_status="provisional" if confidence == "low" else "confirmed",
            prototypes=[
                VisitorPrototype(
                    prototype_index=0,
                    embedding=normalized,
                    embedding_count=1,
                )
            ],
        )
        self._gallery.append(identity)
        self._track_visitors[track_id] = visitor_id
        if identity.identity_status == "provisional":
            self._provisional_since[visitor_id] = now
        self._persist_identity(identity, now)
        if quality_normalized is not None:
            self._update_quality_embedding(visitor_id, quality_normalized, now)
        decision = VisitorDecision(
            visitor_id=visitor_id,
            is_unique_entry=confidence == "high",
            reid_score=fast_score,
            reid_decision=decision_name,
            identity_confidence=confidence,
            business_date=business_date,
        )
        self._persist_sighting(decision, track_id, camera_id, detection_confidence, bbox, now)
        return decision

    def restore_merged_identity(
        self,
        visitor_id: str,
        now: datetime | None = None,
    ) -> bool:
        now = now or datetime.now(UTC)
        restored = self._gallery_store.restore_identity(visitor_id, now)
        if not restored:
            return False

        self._track_visitors.clear()
        if self._business_date is not None:
            self._gallery = self._load_gallery(self._business_date, self._camera_id, now)
            self._quality_gallery = self._load_quality_gallery(
                self._business_date, self._camera_id, now
            )
        return True

    def record_quality_embedding_for_track(
        self,
        track_id: int,
        embedding: np.ndarray,
        now: datetime | None = None,
    ) -> bool:
        visitor_id = self._track_visitors.get(track_id)
        normalized = _normalize_embedding(embedding)
        if visitor_id is None or normalized is None:
            return False
        identity = self._identity_for_visitor(visitor_id)
        if identity is None:
            return False
        existing = self._quality_gallery.get(visitor_id)
        if existing is not None and (
            existing.embedding.shape != normalized.shape
            or float(existing.embedding @ normalized) < self._quality_match_threshold(identity)
        ):
            return False
        self._update_quality_embedding(visitor_id, normalized, now or datetime.now(UTC))
        return True

    def business_date_for(self, now: datetime) -> str:
        return now.astimezone(self.timezone).date().isoformat()

    def expires_at_for(self, now: datetime) -> datetime:
        local_now = now.astimezone(self.timezone)
        end_of_day = datetime.combine(local_now.date(), time.max, tzinfo=self.timezone)
        return (end_of_day + timedelta(hours=self.retention_grace_hours)).astimezone(UTC)

    def _load_gallery(
        self, business_date: str, camera_id: int | None, now: datetime
    ) -> list[VisitorIdentity]:
        return self._gallery_store.load_gallery(business_date, camera_id, now)

    def _load_quality_gallery(
        self,
        business_date: str,
        camera_id: int | None,
        now: datetime,
    ) -> dict[str, VisitorModelEmbedding]:
        valid_visitor_ids = {identity.visitor_id for identity in self._gallery}
        return self._gallery_store.load_quality_gallery(
            business_date, camera_id, now, valid_visitor_ids
        )

    def match_quality_only(
        self, embedding: np.ndarray, excluded: frozenset[str]
    ) -> tuple[str | None, float | None, str]:
        """Match consensus to a confirmed visitor without teaching either gallery."""
        identity, score, margin = self._best_quality_match(embedding, excluded)
        if identity is None or score is None or score < self.quality_confirmed_match_threshold:
            return None, score, "quality_only_unmatched"
        if margin < self.quality_top_match_margin or identity.identity_status != "confirmed":
            return None, score, "quality_only_ambiguous"
        return identity.visitor_id, score, "matched_existing_quality_only"

    def _identity_for_visitor(self, visitor_id: str) -> VisitorIdentity | None:
        return next(
            (identity for identity in self._gallery if identity.visitor_id == visitor_id),
            None,
        )

    def _fast_match_threshold(self, identity: VisitorIdentity) -> float:
        if identity.identity_status == "provisional":
            return self.strong_match_threshold
        return self.confirmed_match_threshold

    def _quality_match_threshold(self, identity: VisitorIdentity) -> float:
        if identity.identity_status == "provisional":
            return self.quality_strong_match_threshold
        return self.quality_confirmed_match_threshold

    def _quality_disagrees_with_fast_match(
        self,
        fast_match: VisitorIdentity,
        quality_match: VisitorIdentity | None,
        quality_score: float | None,
        quality_margin: float,
    ) -> bool:
        if quality_match is None or quality_score is None:
            return False
        if (
            quality_score < self._quality_match_threshold(quality_match)
            or quality_margin < self.quality_top_match_margin
        ):
            return False
        return quality_match.visitor_id != fast_match.visitor_id

    def _update_quality_embedding_if_consistent(
        self,
        identity: VisitorIdentity,
        embedding: np.ndarray | None,
        now: datetime,
    ) -> None:
        if embedding is None or self.quality_model_name is None:
            return

        existing = self._quality_gallery.get(identity.visitor_id)
        if existing is None:
            self._update_quality_embedding(identity.visitor_id, embedding, now)
            return

        if existing.embedding.shape != embedding.shape:
            return
        score = float(existing.embedding @ embedding)
        if score >= self._quality_match_threshold(identity):
            self._update_quality_embedding(identity.visitor_id, embedding, now)

    def _resolve_provisional_identity(
        self,
        provisional: VisitorIdentity,
        *,
        track_id: int,
        camera_id: int | None,
        score: float | None,
        detection_confidence: float | None,
        bbox: tuple[int, int, int, int] | None,
        now: datetime,
        excluded_visitor_ids: frozenset[str] = frozenset(),
        force: bool = False,
    ) -> VisitorDecision:
        business_date = self.business_date_for(now)
        if not force and provisional.embedding_count < self.min_provisional_observations:
            self._track_visitors[track_id] = provisional.visitor_id
            decision = VisitorDecision(
                visitor_id=provisional.visitor_id,
                is_unique_entry=False,
                reid_score=score,
                reid_decision="provisional_pending",
                identity_confidence="low",
                business_date=business_date,
            )
            self._persist_sighting(
                decision,
                track_id,
                camera_id,
                detection_confidence,
                bbox,
                now,
            )
            return decision

        canonical, reconciliation_score = self._best_reconciliation_match(
            provisional, excluded_visitor_ids | self.co_visible_visitors(provisional.visitor_id)
        )
        if canonical is not None:
            self._merge_identity(provisional, canonical, now)
            self._track_visitors[track_id] = canonical.visitor_id
            decision = VisitorDecision(
                visitor_id=canonical.visitor_id,
                is_unique_entry=False,
                reid_score=reconciliation_score,
                reid_decision="reconciled_existing",
                identity_confidence="high",
                business_date=business_date,
            )
            self._persist_sighting(
                decision,
                track_id,
                camera_id,
                detection_confidence,
                bbox,
                now,
            )
            return decision

        provisional.identity_status = "confirmed"
        self._provisional_since.pop(provisional.visitor_id, None)
        self._gallery_store.resolve_identity(provisional.visitor_id, "confirmed", None, now)
        self._track_visitors[track_id] = provisional.visitor_id
        decision = VisitorDecision(
            visitor_id=provisional.visitor_id,
            is_unique_entry=True,
            reid_score=score,
            reid_decision="provisional_confirmed",
            identity_confidence="high",
            business_date=business_date,
        )
        self._persist_sighting(
            decision,
            track_id,
            camera_id,
            detection_confidence,
            bbox,
            now,
        )
        return decision

    def bind_track(self, track_id: int, visitor_id: str) -> bool:
        """Attach a physical track to a known visitor, e.g. a track that resumed a lost one."""
        if self._identity_for_visitor(visitor_id) is None:
            return False
        self._track_visitors[track_id] = visitor_id
        return True

    def note_provisional_since(self, visitor_id: str, since: datetime) -> None:
        """When an uncertain identity began waiting, e.g. one loaded after a restart."""
        self._provisional_since.setdefault(visitor_id, since)

    def merge_visitors(self, alias_id: str, canonical_id: str, now: datetime) -> str | None:
        """Fold one visitor into another known to be the same person; returns the survivor.

        A confirmed visitor survives an uncertain one; otherwise ``canonical_id`` does.
        """
        alias = self._identity_for_visitor(alias_id)
        canonical = self._identity_for_visitor(canonical_id)
        if alias is None or canonical is None or alias is canonical:
            return None
        if canonical.identity_status == "provisional" and alias.identity_status == "confirmed":
            alias, canonical = canonical, alias
        self._merge_identity(alias, canonical, now)
        return canonical.visitor_id

    def finalize_due_provisionals(
        self,
        now: datetime,
        excluded_visitor_ids: frozenset[str] = frozenset(),
        *,
        force: bool = False,
    ) -> bool:
        """Settle uncertain identities whose decision wait has elapsed; True if any changed.

        ``force`` settles every uncertain identity now, e.g. when its business day has ended.
        """
        if self.provisional_decision_seconds <= 0 or self._business_date is None:
            return False
        changed = False
        for identity in list(self._gallery):
            if identity.identity_status != "provisional" or not self._provisional_decision_due(
                identity, now, force
            ):
                continue
            track_id = next(
                (
                    track
                    for track, visitor in self._track_visitors.items()
                    if visitor == identity.visitor_id
                ),
                0,
            )
            self._resolve_provisional_identity(
                identity,
                track_id=track_id,
                camera_id=self._camera_id,
                score=None,
                detection_confidence=None,
                bbox=None,
                now=now,
                excluded_visitor_ids=excluded_visitor_ids,
                force=True,
            )
            if track_id == 0:
                self._track_visitors.pop(0, None)
            changed = True
        return changed

    def _provisional_decision_due(
        self, identity: VisitorIdentity, now: datetime, finalize: bool
    ) -> bool:
        if finalize or self.provisional_decision_seconds <= 0:
            return True
        since = self._provisional_since.setdefault(identity.visitor_id, now)
        return (now - since).total_seconds() >= self.provisional_decision_seconds

    def _provisional_pending(
        self,
        identity: VisitorIdentity,
        track_id: int,
        camera_id: int | None,
        score: float | None,
        detection_confidence: float | None,
        bbox: tuple[int, int, int, int] | None,
        now: datetime,
    ) -> VisitorDecision:
        self._track_visitors[track_id] = identity.visitor_id
        decision = VisitorDecision(
            visitor_id=identity.visitor_id,
            is_unique_entry=False,
            reid_score=score,
            reid_decision="provisional_pending",
            identity_confidence="low",
            business_date=self.business_date_for(now),
        )
        self._persist_sighting(decision, track_id, camera_id, detection_confidence, bbox, now)
        return decision

    def _learn_from_track(
        self,
        identity: VisitorIdentity,
        track_id: int,
        track_embedding: np.ndarray,
        view: np.ndarray | None,
        now: datetime,
    ) -> None:
        """Teach a visitor its bound track's latest view, when that view is new and consistent.

        The view is compared with the visitor's overall appearance, not its best single view,
        so learned views cannot lead it step by step towards someone else. It must also agree
        with the track's own samples: a view unlike both is another person after a tracker
        ID switch, and learning it would let that person match this visitor later.
        """
        learned = view if view is not None else track_embedding
        previous = self._track_learned_views.get(track_id)
        if previous is not None and previous.shape == learned.shape:
            if float(previous @ learned) >= 0.9999:
                return
        if view is not None and float(view @ track_embedding) < self.view_learning_threshold:
            return
        if (
            identity.embedding.shape != learned.shape
            or float(identity.embedding @ learned) < self.view_learning_threshold
        ):
            return
        self._track_learned_views[track_id] = learned
        if len(self._track_learned_views) > 1024:
            self._track_learned_views.pop(next(iter(self._track_learned_views)))
        self._update_identity(identity, learned, now)

    def _best_match(
        self, embedding: np.ndarray, excluded_visitor_ids: frozenset[str] = frozenset()
    ) -> tuple[VisitorIdentity | None, float | None, float]:
        gallery = [
            identity
            for identity in self._gallery
            if identity.visitor_id not in excluded_visitor_ids
        ]
        if not gallery:
            return None, None, 1.0

        scores = np.asarray(
            [self._identity_score(identity, embedding) for identity in gallery],
            dtype=np.float32,
        )
        order = np.argsort(scores)[::-1]
        best_index = int(order[0])
        best_score = float(scores[best_index])
        second_score = float(scores[int(order[1])]) if len(order) > 1 else -1.0
        return gallery[best_index], best_score, best_score - second_score

    def _best_quality_match(
        self,
        embedding: np.ndarray | None,
        excluded_visitor_ids: frozenset[str] = frozenset(),
    ) -> tuple[VisitorIdentity | None, float | None, float]:
        if embedding is None or not self._quality_gallery:
            return None, None, 1.0

        quality_entries = [
            entry
            for entry in self._quality_gallery.values()
            if entry.visitor_id not in excluded_visitor_ids
            and entry.embedding.shape == embedding.shape
        ]
        if not quality_entries:
            return None, None, 1.0
        gallery_embeddings = np.stack([entry.embedding for entry in quality_entries]).astype(
            np.float32
        )
        scores = gallery_embeddings @ embedding.astype(np.float32)
        order = np.argsort(scores)[::-1]
        best_index = int(order[0])
        best_score = float(scores[best_index])
        second_score = float(scores[int(order[1])]) if len(order) > 1 else -1.0
        visitor_id = quality_entries[best_index].visitor_id
        identity = next((item for item in self._gallery if item.visitor_id == visitor_id), None)
        return identity, best_score, best_score - second_score

    def _update_identity(
        self, identity: VisitorIdentity, embedding: np.ndarray, now: datetime
    ) -> None:
        updated_count = identity.embedding_count + 1
        updated_embedding = _normalize_embedding(
            (identity.embedding * identity.embedding_count + embedding) / updated_count
        )
        if updated_embedding is None:
            return

        identity.embedding = updated_embedding
        identity.embedding_count = updated_count
        identity.expires_at = self.expires_at_for(now).isoformat()
        self._update_prototype(identity, embedding, now)
        self._persist_identity(identity, now)

    def _identity_score(self, identity: VisitorIdentity, embedding: np.ndarray) -> float:
        if identity.embedding.shape != embedding.shape:
            return -1.0
        scores = [float(identity.embedding @ embedding)]
        scores.extend(
            float(prototype.embedding @ embedding)
            for prototype in identity.prototypes
            if prototype.embedding.shape == embedding.shape
        )
        return max(scores)

    def _update_prototype(
        self,
        identity: VisitorIdentity,
        embedding: np.ndarray,
        now: datetime,
        sample_count: int = 1,
    ) -> None:
        if not identity.prototypes:
            prototype = VisitorPrototype(0, embedding, sample_count)
            identity.prototypes.append(prototype)
            self._persist_prototype(identity, prototype, now)
            return

        scores = [float(prototype.embedding @ embedding) for prototype in identity.prototypes]
        best_index = int(np.argmax(scores))
        if (
            scores[best_index] < self.prototype_update_threshold
            and len(identity.prototypes) < self.max_prototypes_per_identity
        ):
            prototype = VisitorPrototype(
                prototype_index=max(item.prototype_index for item in identity.prototypes) + 1,
                embedding=embedding,
                embedding_count=sample_count,
            )
            identity.prototypes.append(prototype)
            self._persist_prototype(identity, prototype, now)
            return

        prototype = identity.prototypes[best_index]
        updated_count = prototype.embedding_count + sample_count
        updated_embedding = _normalize_embedding(
            (prototype.embedding * prototype.embedding_count + embedding * sample_count)
            / updated_count
        )
        if updated_embedding is None:
            return
        prototype.embedding = updated_embedding
        prototype.embedding_count = updated_count
        self._persist_prototype(identity, prototype, now)

    def _best_reconciliation_match(
        self, provisional: VisitorIdentity, excluded_visitor_ids: frozenset[str] = frozenset()
    ) -> tuple[VisitorIdentity | None, float | None]:
        confirmed = [
            identity
            for identity in self._gallery
            if identity.visitor_id != provisional.visitor_id
            and identity.identity_status == "confirmed"
            and identity.visitor_id not in excluded_visitor_ids
        ]
        if not confirmed:
            return None, None

        provisional_embeddings = [provisional.embedding]
        provisional_embeddings.extend(item.embedding for item in provisional.prototypes)
        scores = [
            max(self._identity_score(identity, embedding) for embedding in provisional_embeddings)
            for identity in confirmed
        ]
        order = np.argsort(np.asarray(scores, dtype=np.float32))[::-1]
        best_index = int(order[0])
        best_score = float(scores[best_index])
        second_score = float(scores[int(order[1])]) if len(order) > 1 else -1.0
        candidate = confirmed[best_index]
        quality_agreement = self._quality_reconciliation_agreement(
            provisional, candidate, confirmed
        )
        required_fast_score = (
            self.consensus_reconciliation_match_threshold
            if quality_agreement is True
            else self.reconciliation_match_threshold
        )
        if (
            best_score >= required_fast_score
            and best_score - second_score >= self.top_match_margin
            and quality_agreement is not False
        ):
            return candidate, best_score
        return None, best_score

    def _quality_reconciliation_agreement(
        self,
        provisional: VisitorIdentity,
        candidate: VisitorIdentity,
        confirmed: list[VisitorIdentity],
    ) -> bool | None:
        provisional_quality = self._quality_gallery.get(provisional.visitor_id)
        candidate_quality = self._quality_gallery.get(candidate.visitor_id)
        if provisional_quality is None or candidate_quality is None:
            return None
        if provisional_quality.embedding.shape != candidate_quality.embedding.shape:
            return False

        quality_candidates = [
            identity
            for identity in confirmed
            if identity.visitor_id in self._quality_gallery
            and self._quality_gallery[identity.visitor_id].embedding.shape
            == provisional_quality.embedding.shape
        ]
        scores = [
            float(
                self._quality_gallery[identity.visitor_id].embedding @ provisional_quality.embedding
            )
            for identity in quality_candidates
        ]
        order = np.argsort(np.asarray(scores, dtype=np.float32))[::-1]
        best_index = int(order[0])
        best_score = float(scores[best_index])
        second_score = float(scores[int(order[1])]) if len(order) > 1 else -1.0
        return (
            quality_candidates[best_index].visitor_id == candidate.visitor_id
            and best_score >= self.quality_reconciliation_match_threshold
            and best_score - second_score >= self.quality_top_match_margin
        )

    def _merge_identity(
        self, provisional: VisitorIdentity, canonical: VisitorIdentity, now: datetime
    ) -> None:
        # Keep reconciled appearance data on the alias identity. This prevents an
        # incorrect merge from permanently contaminating the canonical gallery
        # and makes the merge safe to roll back.
        canonical.expires_at = self.expires_at_for(now).isoformat()
        self._persist_identity(canonical, now)

        provisional.identity_status = "merged"
        provisional.canonical_visitor_id = canonical.visitor_id
        self._provisional_since.pop(provisional.visitor_id, None)
        self._gallery_store.resolve_identity(
            provisional.visitor_id, "merged", canonical.visitor_id, now
        )
        self._gallery = [
            identity for identity in self._gallery if identity.visitor_id != provisional.visitor_id
        ]
        self._quality_gallery.pop(provisional.visitor_id, None)
        for track_id, visitor_id in list(self._track_visitors.items()):
            if visitor_id == provisional.visitor_id:
                self._track_visitors[track_id] = canonical.visitor_id

    def _update_quality_embedding(
        self, visitor_id: str, embedding: np.ndarray, now: datetime
    ) -> None:
        if self.quality_model_name is None:
            return

        existing = self._quality_gallery.get(visitor_id)
        if existing is None:
            updated_embedding = embedding
            updated_count = 1
        else:
            updated_count = existing.embedding_count + 1
            normalized_embedding = _normalize_embedding(
                (existing.embedding * existing.embedding_count + embedding) / updated_count
            )
            if normalized_embedding is None:
                return
            updated_embedding = normalized_embedding

        entry = VisitorModelEmbedding(
            visitor_id=visitor_id,
            embedding=updated_embedding,
            embedding_count=updated_count,
            model_name=self.quality_model_name,
        )
        self._quality_gallery[visitor_id] = entry
        self._gallery_store.persist_model_embedding(
            visitor_id, updated_embedding, updated_count, now
        )

    def _persist_identity(self, identity: VisitorIdentity, now: datetime) -> None:
        self._gallery_store.persist_identity(identity, now)

    def _persist_prototype(
        self, identity: VisitorIdentity, prototype: VisitorPrototype, now: datetime
    ) -> None:
        self._gallery_store.persist_prototype(identity, prototype, now)

    def _persist_sighting(
        self,
        decision: VisitorDecision,
        track_id: int,
        camera_id: int | None,
        detection_confidence: float | None,
        bbox: tuple[int, int, int, int] | None,
        now: datetime,
    ) -> None:
        self._gallery_store.persist_sighting(
            decision, track_id, camera_id, detection_confidence, bbox, now
        )
