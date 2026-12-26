"""Small request contracts for listening to and understanding corrected English."""

from typing import Annotated

from pydantic import BaseModel, ConfigDict, StringConstraints, field_validator

from app.core.practice_input import screen_text
from app.schemas.language import LanguageId


class SpeechRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")
    text: Annotated[str, StringConstraints(strict=True, min_length=1, max_length=2500)]

    @field_validator("text")
    @classmethod
    def require_english_text(cls, value: str) -> str:
        screen_text(value)
        if any(ord(char) < 32 and char not in "\n\r\t" for char in value):
            raise ValueError("Unsupported control characters.")
        return value


class TranslationRequest(SpeechRequest):
    text: Annotated[str, StringConstraints(strict=True, min_length=1, max_length=1000)]
    explanation_language: LanguageId


class TranslationResponse(BaseModel):
    model_config = ConfigDict(extra="forbid")
    original_text: str
    translated_text: str
    explanation_language: LanguageId
