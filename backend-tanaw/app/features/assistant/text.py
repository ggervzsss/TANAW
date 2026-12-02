"""Word matching for questions: folded, tokenized and forgiving of one typo in longer words."""

import re
import unicodedata
from collections.abc import Sequence

_WORD = re.compile(r"[a-z0-9]+")


def fold(text: str) -> str:
    """Lowercase without accents, so "Niño" matches "nino"."""
    decomposed = unicodedata.normalize("NFKD", text)
    return "".join(char for char in decomposed if not unicodedata.combining(char)).casefold()


def tokenize(text: str) -> list[str]:
    return _WORD.findall(fold(text))


def within_one_edit(first: str, second: str) -> bool:
    if first == second:
        return True
    if abs(len(first) - len(second)) > 1:
        return False
    if len(first) > len(second):
        first, second = second, first
    index = 0
    while index < len(first) and first[index] == second[index]:
        index += 1
    if len(first) == len(second):
        return first[index + 1 :] == second[index + 1 :]
    return first[index:] == second[index + 1 :]


def singular(word: str) -> str:
    if len(word) > 4 and word.endswith("ies"):
        return word[:-3] + "y"
    if len(word) > 4 and word.endswith(("ches", "shes", "sses")):
        return word[:-2]
    if len(word) > 3 and word.endswith("s") and not word.endswith("ss"):
        return word[:-1]
    return word


def word_matches(word: str, cue: str) -> bool:
    """Exact, a plural of the cue, or one edit away when both are five letters or more."""
    base = singular(word)
    if word == cue or base == cue:
        return True
    if len(cue) < 5 or len(word) < 5:
        return False
    return within_one_edit(word, cue) or within_one_edit(base, cue)


def find_phrase(words: Sequence[str], phrase: Sequence[str], start: int = 0) -> int | None:
    """Where ``phrase`` starts in ``words``, matching word by word, or None."""
    if not phrase:
        return None
    for index in range(start, len(words) - len(phrase) + 1):
        if all(word_matches(words[index + offset], part) for offset, part in enumerate(phrase)):
            return index
    return None


def has_phrase(words: Sequence[str], phrase: str) -> bool:
    return find_phrase(words, phrase.split()) is not None


def count_phrase(words: Sequence[str], phrase: str) -> int:
    parts = phrase.split()
    count = 0
    index = find_phrase(words, parts)
    while index is not None:
        count += 1
        index = find_phrase(words, parts, index + len(parts))
    return count
