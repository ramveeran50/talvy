"""Validated inputs and structured feedback for one English practice turn."""

from typing import Annotated, Literal, Self
import unicodedata

from pydantic import BaseModel, ConfigDict, Field, StrictBool, StringConstraints, field_validator, model_validator

from app.schemas.language import LanguageId
from app.core.practice_input import screen_text

MAX_LEARNER_TEXT = 2000
FeedbackText = Annotated[str, StringConstraints(strict=True, min_length=1, max_length=6000)]


class TutorRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    text: Annotated[str, StringConstraints(strict=True, min_length=1, max_length=MAX_LEARNER_TEXT)]
    explanation_language: LanguageId

    @field_validator("text", mode="before")
    @classmethod
    def require_visible_text(cls, value: object) -> object:
        if not isinstance(value, str) or len(value) > MAX_LEARNER_TEXT:
            return value
        screen_text(value)
        if any(ord(char) < 32 and char not in "\n\r\t" for char in value):
            raise ValueError("Enter a non-empty English sentence without control characters.")
        return value


class TutorMistake(BaseModel):
    model_config = ConfigDict(extra="forbid")

    original: Annotated[str, StringConstraints(strict=True, max_length=MAX_LEARNER_TEXT)]
    corrected: FeedbackText
    explanation: FeedbackText

    @field_validator("corrected", "explanation")
    @classmethod
    def require_nonblank(cls, value: str) -> str:
        if not value.strip():
            raise ValueError("Feedback cannot be blank.")
        return value


class TutorProviderFeedback(BaseModel):
    """Internal Sarvam output contract without original_text; populated server-side."""

    model_config = ConfigDict(extra="forbid")

    corrected_english: Annotated[str, StringConstraints(strict=True, max_length=6000)] | None
    is_correct: StrictBool
    mistakes: list[TutorMistake] = Field(max_length=20)
    explanation: FeedbackText
    explanation_language: LanguageId
    natural_english: FeedbackText
    tutor_reply_english: FeedbackText

    @field_validator("explanation", "natural_english", "tutor_reply_english")
    @classmethod
    def require_nonblank(cls, value: str) -> str:
        if not value.strip():
            raise ValueError("Feedback cannot be blank.")
        return value

    @field_validator("natural_english", "tutor_reply_english")
    @classmethod
    def require_english_text(cls, value: str) -> str:
        if not any("LATIN" in unicodedata.name(char, "") for char in value):
            raise ValueError("English feedback must include English text.")
        return value


class TutorResponse(BaseModel):
    model_config = ConfigDict(extra="forbid")

    original_text: FeedbackText
    corrected_english: FeedbackText
    is_correct: StrictBool
    mistakes: list[TutorMistake] = Field(max_length=20)
    explanation: FeedbackText
    explanation_language: LanguageId
    natural_english: FeedbackText
    tutor_reply_english: FeedbackText

    @field_validator("original_text", "corrected_english", "explanation", "natural_english", "tutor_reply_english")
    @classmethod
    def require_nonblank(cls, value: str) -> str:
        if not value.strip():
            raise ValueError("Feedback cannot be blank.")
        return value

    @field_validator("corrected_english", "natural_english", "tutor_reply_english")
    @classmethod
    def require_english_text(cls, value: str) -> str:
        if not any("LATIN" in unicodedata.name(char, "") for char in value):
            raise ValueError("English feedback must include English text.")
        return value

    @model_validator(mode="after")
    def require_consistent_feedback(self) -> Self:
        if self.is_correct:
            if self.mistakes or self.corrected_english != self.original_text:
                raise ValueError("Correct sentences must stay unchanged and have no mistakes.")
        elif not self.mistakes or self.corrected_english == self.original_text:
            raise ValueError("An incorrect sentence needs an actual correction and mistakes.")
        for mistake in self.mistakes:
            if mistake.original and mistake.original not in self.original_text:
                raise ValueError("Mistake excerpts must occur in the original text.")
            if mistake.original == mistake.corrected:
                raise ValueError("A mistake must describe an actual change.")
            if mistake.corrected not in self.corrected_english:
                raise ValueError("Corrected mistake excerpts must occur in corrected English.")
        return self


class TutorProviderResponse(BaseModel):
    """Internal assessment only; the public success response remains unchanged."""

    model_config = ConfigDict(extra="forbid")
    input_status: Literal["english", "unintelligible", "non_english", "needs_context"]
    feedback: TutorProviderFeedback | None

    @model_validator(mode="after")
    def require_consistent_assessment(self) -> Self:
        if (self.input_status == "english") != (self.feedback is not None):
            raise ValueError("Input assessment and feedback disagree.")
        return self
