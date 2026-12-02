from datetime import date

import pytest

from app.features.accounts.options import SAN_PEDRO_BARANGAYS
from app.features.assistant.periods import Period
from app.features.assistant.schemas import AssistantLanguagePreference
from app.features.assistant.suggestions import SUGGESTIONS
from app.features.assistant.text import tokenize, within_one_edit, word_matches
from app.features.assistant.understand import Directory, Place, Plan, understand

TODAY = date(2026, 12, 2)
DIRECTORY = Directory(
    places=(
        Place(
            "ENT-001",
            "Pilgrim Church",
            "Poblacion",
            "Church, Mosque, temples or other religious sites",
        ),
        Place("ENT-002", "Sampaguita Gardens", "Sampaguita", "Theme Parks"),
        Place("ENT-003", "San Pedro Museum", "Landayan", "Museum"),
        Place("ENT-004", "Laram Heritage House", "Laram", "Museum"),
    ),
    barangays=SAN_PEDRO_BARANGAYS,
)


def plan(question: str, language: AssistantLanguagePreference = "auto") -> Plan:
    return understand(question, DIRECTORY, today=TODAY, language=language)


def period(question: str) -> Period:
    found = plan(question).period
    assert found is not None
    return found


def test_words_fold_accents_and_tolerate_one_typo() -> None:
    assert tokenize("Santo Niño's report!") == ["santo", "nino", "s", "report"]
    assert within_one_edit("visitors", "vistors")
    assert word_matches("vistors", "visitor")
    assert word_matches("reports", "report")
    # Short cue words must match exactly.
    assert not word_matches("know", "now")


@pytest.mark.parametrize(
    ("question", "intent"),
    [
        ("How many people are inside right now?", "live"),
        ("Which establishments had the most visitors this month?", "ranking"),
        ("Compare this month with last month", "compare"),
        ("Who has not submitted last month's report?", "reports"),
        ("Are there any active alerts?", "alerts"),
        ("Which cameras are not counting?", "cameras"),
        ("Ilan ang tao sa loob ngayon?", "live"),
        ("Aling lugar ang may pinakamaraming bisita ngayong buwan?", "ranking"),
        ("Ikumpara ang ngayong buwan sa nakaraang buwan", "compare"),
        ("Sino ang hindi pa nagpasa ng ulat noong nakaraang buwan?", "reports"),
        ("May babala ba ngayon?", "alerts"),
        ("Aling kamera ang hindi nagbibilang?", "cameras"),
    ],
)
def test_every_suggestion_is_understood_as_intended(question: str, intent: str) -> None:
    assert question in SUGGESTIONS["en"] or question in SUGGESTIONS["tl"]
    assert plan(question).intent == intent


def test_suggestions_are_all_covered_by_the_intent_test() -> None:
    covered = {
        "How many people are inside right now?",
        "Which establishments had the most visitors this month?",
        "Compare this month with last month",
        "Who has not submitted last month's report?",
        "Are there any active alerts?",
        "Which cameras are not counting?",
        "Ilan ang tao sa loob ngayon?",
        "Aling lugar ang may pinakamaraming bisita ngayong buwan?",
        "Ikumpara ang ngayong buwan sa nakaraang buwan",
        "Sino ang hindi pa nagpasa ng ulat noong nakaraang buwan?",
        "May babala ba ngayon?",
        "Aling kamera ang hindi nagbibilang?",
    }
    assert set(SUGGESTIONS["en"]) | set(SUGGESTIONS["tl"]) == covered


@pytest.mark.parametrize(
    ("question", "intent"),
    [
        ("What was the busiest time today?", "peak"),
        ("Which day was busiest this week?", "peak"),
        ("which establishments are busier than usual", "alerts"),
        ("Show open requests", "requests"),
        ("VAR2M status for October", "reports"),
        ("past 30 days visitors", "visitors"),
        ("How many visitors now?", "live"),
        ("hello", "greeting"),
        ("salamat po", "greeting"),
        ("what can you do?", "help"),
        ("what's the weather", "unknown"),
        ("Tell me about Sampaguita Gardens", "enterprise"),
    ],
)
def test_intents(question: str, intent: str) -> None:
    assert plan(question).intent == intent


def test_language_follows_the_question_or_the_preference() -> None:
    assert plan("How many visitors today?").language == "en"
    assert plan("Ilang bisita ngayong araw?").language == "tl"
    # Taglish with as many Tagalog as English markers is answered in Tagalog.
    assert plan("Ilan ang visitors today?").language == "tl"
    assert plan("How many visitors today?", "tl").language == "tl"


def test_establishments_are_matched_by_name_typo_or_distinctive_word() -> None:
    assert [place.name for place in plan("visitors at Pilgrim Church in November").places] == [
        "Pilgrim Church"
    ]
    assert [place.name for place in plan("How is pilgrm doing?").places] == ["Pilgrim Church"]
    named = plan("Compare Sampaguita Gardens and Pilgrim Church this month")
    assert [place.name for place in named.places] == ["Sampaguita Gardens", "Pilgrim Church"]


def test_category_words_ask_about_the_category_not_one_establishment() -> None:
    result = plan("How many visitors went to museums in May 2026?")
    assert result.places == ()
    assert result.categories == ("Museum",)
    assert period("How many visitors went to museums in May 2026?").start == date(2026, 5, 1)
    assert [place.name for place in plan("visitors at San Pedro Museum").places] == [
        "San Pedro Museum"
    ]


def test_barangays_need_their_full_name_and_lose_to_an_establishment_named_after_them() -> None:
    assert plan("visitors in Barangay Poblacion last week").barangay == "Poblacion"
    assert plan("May bisita ba sa Landayan kahapon?").barangay == "Landayan"
    gardens = plan("How many visitors did Sampaguita Gardens have?")
    assert gardens.barangay is None
    assert [place.name for place in gardens.places] == ["Sampaguita Gardens"]
    assert plan("visitors in Pacita 1 today").barangay == "Pacita I"


def test_rankings_read_least_top_n_and_grouping() -> None:
    least = plan("least visited establishments last month")
    assert least.intent == "ranking" and least.least
    assert plan("top 3 places this week").limit == 3
    assert plan("Which barangay had the most visitors this year?").group == "barangay"
    assert plan("most visited by category").group == "category"


def test_may_is_a_month_only_beside_a_year_or_after_a_preposition() -> None:
    assert period("May bisita ba kahapon?").label_en == "yesterday"
    assert period("visitors in May").start == date(2026, 5, 1)
    assert plan("May I see the visitors?").periods == ()
