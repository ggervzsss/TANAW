"""Shared wording for answers in English and Tagalog."""

from __future__ import annotations

from collections.abc import Sequence
from dataclasses import dataclass
from datetime import date, datetime
from typing import Literal

from app.core.date_time import PHILIPPINE_TIME_ZONE
from app.features.assistant.periods import Period, short_day
from app.features.assistant.schemas import AssistantLanguage
from app.features.assistant.understand import Directory, Plan

ScopeKind = Literal["city", "enterprise", "barangay", "category"]


def say(language: AssistantLanguage, en: str, tl: str) -> str:
    return tl if language == "tl" else en


def count(value: int) -> str:
    return f"{value:,}"


def plural(value: int, singular: str, many: str) -> str:
    return f"{count(value)} {singular if value == 1 else many}"


def people(value: int, language: AssistantLanguage) -> str:
    return say(language, plural(value, "person", "people"), f"{count(value)} tao")


def visitors(value: int, language: AssistantLanguage) -> str:
    return say(language, plural(value, "visitor", "visitors"), f"{count(value)} bisita")


def clock(moment: datetime) -> str:
    local = moment.astimezone(PHILIPPINE_TIME_ZONE)
    return f"{local.hour % 12 or 12}:{local.minute:02d} {'AM' if local.hour < 12 else 'PM'}"


def moment_label(moment: datetime, today: date, language: AssistantLanguage) -> str:
    """ "3:05 PM" today, otherwise "Nov 30, 3:05 PM"."""
    local = moment.astimezone(PHILIPPINE_TIME_ZONE)
    if local.date() == today:
        return clock(local)
    return f"{short_day(local.date(), language)}, {clock(local)}"


def as_of(now: datetime, language: AssistantLanguage) -> str:
    return say(language, f"as of {clock(now)}", f"hanggang {clock(now)}")


def in_period(period: Period, language: AssistantLanguage) -> str:
    """ "today", "yesterday", "in November 2026" or "sa Nobyembre 2026"."""
    label = period.label(language)
    if label in {"today", "yesterday", "ngayong araw", "kahapon"} or label.startswith(
        ("last week", "noong nakaraang")
    ):
        return label
    return say(language, f"in {label}", f"sa {label}")


def basis(period: Period, now: datetime, today: date, language: AssistantLanguage) -> str:
    label = period.label(language)
    label = label[:1].upper() + label[1:]
    if period.start <= today <= period.end:
        return f"{label} · {as_of(now, language)}"
    return label


def joined(items: Sequence[str], language: AssistantLanguage) -> str:
    if len(items) <= 1:
        return "".join(items)
    last = say(language, "and", "at")
    return f"{', '.join(items[:-1])} {last} {items[-1]}"


@dataclass(frozen=True)
class Scope:
    """Which establishments an answer covers, and how a sentence names them."""

    kind: ScopeKind
    name_en: str
    name_tl: str
    enterprise_ids: frozenset[str] | None = None

    def name(self, language: AssistantLanguage) -> str:
        return self.name_tl if language == "tl" else self.name_en

    def includes(self, enterprise_id: str | None) -> bool:
        return self.enterprise_ids is None or enterprise_id in self.enterprise_ids


CITY = Scope("city", "San Pedro", "San Pedro")


def scope_of(plan: Plan, directory: Directory) -> Scope:
    if plan.place is not None:
        place = plan.place
        return Scope("enterprise", place.name, place.name, frozenset({place.enterprise_id}))
    if plan.barangay is not None:
        ids = frozenset(
            place.enterprise_id
            for place in directory.places
            if place.barangay.casefold() == plan.barangay.casefold()
        )
        return Scope("barangay", f"Barangay {plan.barangay}", f"Barangay {plan.barangay}", ids)
    if plan.categories:
        chosen = {category.casefold() for category in plan.categories}
        ids = frozenset(
            place.enterprise_id for place in directory.places if place.category.casefold() in chosen
        )
        names = " / ".join(plan.categories)
        return Scope("category", f"{names} establishments", f"mga establisimyentong {names}", ids)
    return CITY
