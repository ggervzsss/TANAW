"""Turn an Admin's question into a plan: what to answer, for which period, place and language."""

from __future__ import annotations

import re
from collections.abc import Sequence
from dataclasses import dataclass, field
from datetime import date
from typing import Literal

from app.features.assistant.lexicon import (
    CONVERSATION_INTENTS,
    DATA_INTENTS,
    GROUP_CUES,
    INTENT_CUES,
    LANGUAGE_MARKERS,
    LEAST_CUES,
    MISSING_CUES,
    MONTH_WORDS,
    NAME_STOPWORDS,
    PROFILE_CUES,
)
from app.features.assistant.periods import Period, detect_periods
from app.features.assistant.schemas import (
    AssistantIntent,
    AssistantLanguage,
    AssistantLanguagePreference,
)
from app.features.assistant.text import (
    count_phrase,
    find_phrase,
    has_phrase,
    tokenize,
    word_matches,
)

Group = Literal["enterprise", "barangay", "category"]
DEFAULT_LIMIT = 5
MAX_LIMIT = 20
_ROMAN = {"1": "i", "2": "ii", "3": "iii"}
_NOW_CUES = ("now", "right now", "currently", "inside", "sa loob", "nasa loob")


@dataclass(frozen=True)
class Place:
    enterprise_id: str
    name: str
    barangay: str
    category: str


@dataclass(frozen=True)
class Directory:
    """The names a question can mention: active establishments, barangays and categories."""

    places: tuple[Place, ...]
    barangays: tuple[str, ...]

    @property
    def categories(self) -> tuple[str, ...]:
        return tuple(sorted({place.category for place in self.places}))

    def place(self, enterprise_id: str | None) -> Place | None:
        return next((item for item in self.places if item.enterprise_id == enterprise_id), None)


@dataclass(frozen=True)
class Plan:
    question: str
    intent: AssistantIntent
    language: AssistantLanguage
    periods: tuple[Period, ...] = ()
    places: tuple[Place, ...] = ()
    barangay: str | None = None
    categories: tuple[str, ...] = ()
    group: Group = "enterprise"
    least: bool = False
    missing: bool = False
    limit: int = DEFAULT_LIMIT
    asks_now: bool = False
    scores: dict[str, int] = field(default_factory=dict, compare=False)

    @property
    def place(self) -> Place | None:
        return self.places[0] if self.places else None

    @property
    def period(self) -> Period | None:
        return self.periods[0] if self.periods else None


def score_intents(words: Sequence[str]) -> dict[str, int]:
    scores: dict[str, int] = {}
    for intent in (*DATA_INTENTS, *CONVERSATION_INTENTS):
        cues = INTENT_CUES[intent]
        single = [(cue, weight) for cue, weight in cues if " " not in cue]
        score = 0
        for word in words:
            score += max((weight for cue, weight in single if _cue_matches(word, cue)), default=0)
        for cue, weight in cues:
            if " " in cue:
                score += count_phrase(words, cue) * weight
        if score:
            scores[intent] = score
    return scores


def _cue_matches(word: str, cue: str) -> bool:
    # Short cues ("hi", "vs", "top") must match exactly, or "this" would greet.
    return word == cue if len(cue) <= 3 else word_matches(word, cue)


def _best(scores: dict[str, int], intents: Sequence[str]) -> str | None:
    best: str | None = None
    for intent in intents:
        if scores.get(intent, 0) > scores.get(best or "", 0):
            best = intent
    return best


def detect_language(
    words: Sequence[str], preference: AssistantLanguagePreference
) -> AssistantLanguage:
    if preference != "auto":
        return preference
    tl = sum(1 for word in words if word in LANGUAGE_MARKERS["tl"])
    en = sum(1 for word in words if word in LANGUAGE_MARKERS["en"])
    # Taglish with as many Tagalog as English markers is answered in Tagalog.
    return "tl" if tl > 0 and tl >= en else "en"


def _name_tokens(name: str) -> list[str]:
    tokens = [_ROMAN.get(token, token) for token in tokenize(name)]
    significant = [token for token in tokens if token not in NAME_STOPWORDS]
    return significant or tokens


def _question_words(words: Sequence[str]) -> list[str]:
    return [_ROMAN.get(word, word) for word in words]


def _token_index(words: Sequence[str], token: str, taken: set[int]) -> int | None:
    for index, word in enumerate(words):
        if index in taken:
            continue
        if word == token or (len(token) >= 5 and word_matches(word, token)):
            return index
    return None


def match_places(
    words: Sequence[str], places: Sequence[Place], category_words: frozenset[str] = frozenset()
) -> tuple[list[Place], set[int]]:
    """Establishments the question names, best match first, and the words that named them.

    A name matches when every significant word of it appears. One distinctive word (five letters
    or more, in no other establishment's name) also matches, so "Pilgrim" finds Pilgrim Church.
    Category words ("museum", "church") are never distinctive, and a name made only of them
    ("San Pedro Museum") must be written in full, so "museums" asks about the category.
    """
    counts: dict[str, int] = {}
    for place in places:
        for token in set(_name_tokens(place.name)):
            counts[token] = counts.get(token, 0) + 1
    matches: list[tuple[int, Place, set[int]]] = []
    for place in places:
        tokens = _name_tokens(place.name)
        if all(token in category_words for token in tokens):
            full = [_ROMAN.get(token, token) for token in tokenize(place.name)]
            index = find_phrase(words, full)
            if index is not None:
                matches.append((len(full) * 10, place, set(range(index, index + len(full)))))
            continue
        used: set[int] = set()
        for token in tokens:
            index = _token_index(words, token, used)
            if index is not None:
                used.add(index)
        if len(used) == len(tokens):
            matches.append((len(tokens) * 10, place, used))
            continue
        distinctive = [
            index
            for index in used
            if len(words[index]) >= 5
            and any(
                counts.get(token) == 1
                and token not in category_words
                and word_matches(words[index], token)
                for token in tokens
            )
        ]
        if distinctive:
            matches.append((len(used) * 5, place, used))
    matches.sort(key=lambda item: item[0], reverse=True)
    chosen: list[tuple[int, Place]] = []
    words_used: set[int] = set()
    for _, place, used in matches:
        if used & words_used or len(chosen) == 2:
            continue
        chosen.append((min(used), place))
        words_used |= used
    # In the order the question names them, so "compare A and B" compares A with B.
    return [place for _, place in sorted(chosen, key=lambda item: item[0])], words_used


def category_words(categories: Sequence[str]) -> frozenset[str]:
    return frozenset(token for category in categories for token in _name_tokens(category))


def match_barangay(words: Sequence[str], barangays: Sequence[str], taken: set[int]) -> str | None:
    """A barangay named in full. Words that named an establishment count only after "barangay"."""
    best: tuple[int, str] | None = None
    for barangay in barangays:
        tokens = [_ROMAN.get(token, token) for token in tokenize(barangay)]
        index = find_phrase(words, tokens)
        while index is not None:
            span = set(range(index, index + len(tokens)))
            led = index > 0 and words[index - 1] in {"barangay", "brgy", "bgy"}
            if (not span & taken or led) and (best is None or len(tokens) > best[0]):
                best = (len(tokens), barangay)
            index = find_phrase(words, tokens, index + 1)
    return best[1] if best else None


def _reserved_words() -> frozenset[str]:
    words: set[str] = set(MONTH_WORDS) | set().union(*LANGUAGE_MARKERS.values())
    for cues in INTENT_CUES.values():
        for cue, _ in cues:
            words.update(cue.split())
    return frozenset(words)


_RESERVED = _reserved_words()


def match_categories(
    words: Sequence[str], categories: Sequence[str], taken: set[int]
) -> tuple[str, ...]:
    """Categories one of whose distinctive words the question uses, such as "museums"."""
    free = [
        word for index, word in enumerate(words) if index not in taken and word not in _RESERVED
    ]
    found: list[str] = []
    for category in categories:
        tokens = [
            token for token in _name_tokens(category) if len(token) >= 4 and token not in _RESERVED
        ]
        if any(word_matches(word, token) for word in free for token in tokens):
            found.append(category)
    return tuple(found)


def _limit(words: Sequence[str]) -> int:
    for index, word in enumerate(words[:-1]):
        if word in {"top", "first", "unang"} and re.fullmatch(r"\d{1,2}", words[index + 1]):
            return max(1, min(int(words[index + 1]), MAX_LIMIT))
    return DEFAULT_LIMIT


def _group(words: Sequence[str], barangay: str | None, categories: tuple[str, ...]) -> Group:
    if barangay is None and any(has_phrase(words, cue) for cue in GROUP_CUES["barangay"]):
        return "barangay"
    if not categories and any(has_phrase(words, cue) for cue in GROUP_CUES["category"]):
        return "category"
    return "enterprise"


def _intent(
    scores: dict[str, int],
    words: Sequence[str],
    *,
    places: Sequence[Place],
    periods: Sequence[Period],
    scoped: bool,
) -> AssistantIntent:
    best = _best(scores, DATA_INTENTS)
    profile = any(has_phrase(words, cue) for cue in PROFILE_CUES)
    if places and (best is None or (profile and scores.get(best, 0) <= 1)):
        return "enterprise"
    if best is None:
        conversation = _best(scores, CONVERSATION_INTENTS)
        if conversation is not None:
            return conversation  # type: ignore[return-value]
        return "visitors" if periods or scoped else "unknown"
    asks_now = any(has_phrase(words, cue) for cue in _NOW_CUES)
    if best in {"ranking", "visitors"} and asks_now and not periods:
        return "live"
    return best  # type: ignore[return-value]


def understand(
    question: str,
    directory: Directory,
    *,
    today: date,
    language: AssistantLanguagePreference = "auto",
) -> Plan:
    raw = tokenize(question)
    words = _question_words(raw)
    scores = score_intents(raw)
    periods = detect_periods(raw, today)
    places, taken = match_places(words, directory.places, category_words(directory.categories))
    barangay = match_barangay(words, directory.barangays, taken)
    if barangay is not None:
        taken |= {index for index, word in enumerate(words) if word in tokenize(barangay)}
    categories = match_categories(words, directory.categories, taken)
    intent = _intent(
        scores,
        raw,
        places=places,
        periods=periods,
        scoped=barangay is not None or bool(categories),
    )
    return Plan(
        question=question.strip(),
        intent=intent,
        language=detect_language(raw, language),
        periods=tuple(periods[:2]),
        places=tuple(places),
        barangay=barangay,
        categories=categories,
        group=_group(raw, barangay, categories),
        least=any(has_phrase(raw, cue) for cue in LEAST_CUES),
        missing=any(has_phrase(raw, cue) for cue in MISSING_CUES),
        limit=_limit(raw),
        asks_now=any(has_phrase(raw, cue) for cue in _NOW_CUES),
        scores=scores,
    )
