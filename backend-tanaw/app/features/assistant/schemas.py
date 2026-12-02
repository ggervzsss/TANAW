"""Request and reply shapes for TANAW Insights, the Admin's question-and-answer assistant."""

from __future__ import annotations

from datetime import date
from typing import Literal

from pydantic import BaseModel, Field, field_validator, model_validator

AssistantLanguage = Literal["en", "tl"]
AssistantLanguagePreference = Literal["auto", "en", "tl"]
AssistantPage = Literal["dashboard", "reports", "enterprise", "other"]
AssistantIntent = Literal[
    "live",
    "visitors",
    "ranking",
    "compare",
    "peak",
    "alerts",
    "cameras",
    "reports",
    "requests",
    "enterprise",
    "help",
    "greeting",
    "unknown",
]
AssistantActionTarget = Literal["dashboard", "reports", "enterprise", "requests"]

MONTH_KEY_PATTERN = r"^\d{4}-(0[1-9]|1[0-2])$"


class AssistantContext(BaseModel):
    """What the Admin is looking at, so a question that names no period or place follows it."""

    page: AssistantPage = "other"
    start: date | None = Field(default=None, description="The page's first day, Philippine time.")
    end: date | None = Field(default=None, description="The page's last day, Philippine time.")
    month: str | None = Field(
        default=None,
        pattern=MONTH_KEY_PATTERN,
        description="The reporting month the page shows, as YYYY-MM.",
    )
    enterpriseId: str | None = Field(
        default=None, min_length=1, max_length=120, description="The establishment on screen."
    )

    @model_validator(mode="after")
    def validate_days(self) -> AssistantContext:
        if (self.start is None) != (self.end is None):
            raise ValueError("Give both a start and an end day, or neither.")
        if self.start is not None and self.end is not None and self.start > self.end:
            raise ValueError("The start day must be on or before the end day.")
        return self


class AssistantQuestion(BaseModel):
    question: str = Field(min_length=1, max_length=500)
    language: AssistantLanguagePreference = "auto"
    context: AssistantContext = Field(default_factory=AssistantContext)

    @field_validator("question")
    @classmethod
    def strip_question(cls, value: str) -> str:
        text = " ".join(value.split())
        if not text:
            raise ValueError("Type a question.")
        return text


class AssistantTable(BaseModel):
    columns: list[str]
    rows: list[list[str]]


class AssistantAction(BaseModel):
    """A page the answer points to. The portal turns the target into a link."""

    label: str
    target: AssistantActionTarget
    enterpriseId: str | None = None
    month: str | None = Field(default=None, pattern=MONTH_KEY_PATTERN)


class AssistantReply(BaseModel):
    intent: AssistantIntent
    language: AssistantLanguage
    text: str = Field(description="The answer, in one or two sentences.")
    details: list[str] = Field(default_factory=list, description="Supporting facts.")
    table: AssistantTable | None = None
    notes: list[str] = Field(
        default_factory=list, description="Caveats about missing, partial or uncovered data."
    )
    basis: str | None = Field(
        default=None, description="Which period and time the answer is based on."
    )
    actions: list[AssistantAction] = Field(default_factory=list)
    suggestions: list[str] = Field(
        default_factory=list, description="Questions to try, for replies that could not answer."
    )


class AssistantSuggestions(BaseModel):
    en: list[str]
    tl: list[str]
