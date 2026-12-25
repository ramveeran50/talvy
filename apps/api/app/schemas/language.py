"""Public language metadata and reusable Pydantic language-ID validation."""

from enum import StrEnum
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field


class LanguageId(StrEnum):
    """Explanation language IDs, independent of provider-specific codes."""

    TAMIL = "ta"
    HINDI = "hi"
    TELUGU = "te"
    KANNADA = "kn"
    MALAYALAM = "ml"
    BENGALI = "bn"
    MARATHI = "mr"
    GUJARATI = "gu"
    PUNJABI = "pa"
    ODIA = "or"


class ProviderCapability(StrEnum):
    SAARAS_REST_STT = "saaras_rest_stt"
    SAARAS_REALTIME_STT = "saaras_realtime_stt"
    BULBUL_TTS = "bulbul_tts"
    MAYURA_TRANSLATION = "mayura_translation"
    SARVAM_TRANSLATION = "sarvam_translation"


ScriptCode = Literal["Taml", "Deva", "Telu", "Knda", "Mlym", "Beng", "Gujr", "Guru", "Orya"]


class LanguageResponse(BaseModel):
    model_config = ConfigDict(frozen=True, extra="forbid")

    id: LanguageId
    english_name: str
    native_name: str
    script: ScriptCode = Field(description="ISO 15924 script code.")
    supported_capabilities: tuple[ProviderCapability, ...] = Field(
        description=(
            "Documented provider language coverage, not implemented TALVY features, "
            "account availability, or successful live verification."
        )
    )
