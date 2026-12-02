"""Questions TANAW Insights suggests. Each is understood as intended (see the unit tests)."""

from typing import Final

from app.features.assistant.schemas import AssistantLanguage

SUGGESTIONS: Final[dict[AssistantLanguage, tuple[str, ...]]] = {
    "en": (
        "How many people are inside right now?",
        "Which establishments had the most visitors this month?",
        "Compare this month with last month",
        "Who has not submitted last month's report?",
        "Are there any active alerts?",
        "Which cameras are not counting?",
    ),
    "tl": (
        "Ilan ang tao sa loob ngayon?",
        "Aling lugar ang may pinakamaraming bisita ngayong buwan?",
        "Ikumpara ang ngayong buwan sa nakaraang buwan",
        "Sino ang hindi pa nagpasa ng ulat noong nakaraang buwan?",
        "May babala ba ngayon?",
        "Aling kamera ang hindi nagbibilang?",
    ),
}
