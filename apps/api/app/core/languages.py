"""Immutable registry of TALVY's ten Indian explanation languages.

Provider coverage verified against Sarvam's documentation on 2026-12-25:
https://docs.sarvam.ai/api/getting-started/supported-languages

Mappings describe Saaras v4, Bulbul v3/v4 Flash, Mayura v1, and Sarvam
Translate v1. They do not enable any additional integration. English remains
the learning language and is deliberately not an explanation-language entry.
"""

from collections.abc import Mapping
from dataclasses import dataclass
from types import MappingProxyType

from app.schemas.language import LanguageId, LanguageResponse, ProviderCapability, ScriptCode

# Unicode character names use ORIYA for the script now commonly called Odia.
# Scripts are shared metadata, not per-language tutor branches.
SCRIPT_UNICODE_NAMES: Mapping[ScriptCode, str] = MappingProxyType({
    "Taml": "TAMIL", "Deva": "DEVANAGARI", "Telu": "TELUGU",
    "Knda": "KANNADA", "Mlym": "MALAYALAM", "Beng": "BENGALI",
    "Gujr": "GUJARATI", "Guru": "GURMUKHI", "Orya": "ORIYA",
})


@dataclass(frozen=True)
class ProviderLanguageCodes:
    # Keep endpoints separate even where their current codes happen to match.
    # None represents an unsupported provider capability.
    saaras_rest_stt: str | None = None
    saaras_realtime_stt: str | None = None
    bulbul_tts: str | None = None
    mayura_translation: str | None = None
    sarvam_translation: str | None = None


@dataclass(frozen=True)
class LanguageDefinition:
    id: LanguageId
    english_name: str
    native_name: str
    script: ScriptCode
    provider_codes: ProviderLanguageCodes

    def public_metadata(self) -> LanguageResponse:
        return LanguageResponse(
            id=self.id,
            english_name=self.english_name,
            native_name=self.native_name,
            script=self.script,
            supported_capabilities=tuple(
                capability for capability in ProviderCapability
                if getattr(self.provider_codes, capability.value) is not None
            ),
        )


LANGUAGES: Mapping[LanguageId, LanguageDefinition] = MappingProxyType({
    language.id: language for language in (
        LanguageDefinition(
            LanguageId.TAMIL, "Tamil", "தமிழ்", "Taml",
            ProviderLanguageCodes("ta-IN", "ta-IN", "ta-IN", "ta-IN", "ta-IN"),
        ),
        LanguageDefinition(
            LanguageId.HINDI, "Hindi", "हिन्दी", "Deva",
            ProviderLanguageCodes("hi-IN", "hi-IN", "hi-IN", "hi-IN", "hi-IN"),
        ),
        LanguageDefinition(
            LanguageId.TELUGU, "Telugu", "తెలుగు", "Telu",
            ProviderLanguageCodes("te-IN", "te-IN", "te-IN", "te-IN", "te-IN"),
        ),
        LanguageDefinition(
            LanguageId.KANNADA, "Kannada", "ಕನ್ನಡ", "Knda",
            ProviderLanguageCodes("kn-IN", "kn-IN", "kn-IN", "kn-IN", "kn-IN"),
        ),
        LanguageDefinition(
            LanguageId.MALAYALAM, "Malayalam", "മലയാളം", "Mlym",
            ProviderLanguageCodes("ml-IN", "ml-IN", "ml-IN", "ml-IN", "ml-IN"),
        ),
        LanguageDefinition(
            LanguageId.BENGALI, "Bengali", "বাংলা", "Beng",
            ProviderLanguageCodes("bn-IN", "bn-IN", "bn-IN", "bn-IN", "bn-IN"),
        ),
        LanguageDefinition(
            LanguageId.MARATHI, "Marathi", "मराठी", "Deva",
            ProviderLanguageCodes("mr-IN", "mr-IN", "mr-IN", "mr-IN", "mr-IN"),
        ),
        LanguageDefinition(
            LanguageId.GUJARATI, "Gujarati", "ગુજરાતી", "Gujr",
            ProviderLanguageCodes("gu-IN", "gu-IN", "gu-IN", "gu-IN", "gu-IN"),
        ),
        LanguageDefinition(
            LanguageId.PUNJABI, "Punjabi", "ਪੰਜਾਬੀ", "Guru",
            ProviderLanguageCodes("pa-IN", "pa-IN", "pa-IN", "pa-IN", "pa-IN"),
        ),
        LanguageDefinition(
            LanguageId.ODIA, "Odia", "ଓଡ଼ିଆ", "Orya",
            ProviderLanguageCodes(
                saaras_rest_stt="od-IN",
                saaras_realtime_stt="or-IN",
                bulbul_tts="od-IN",
                mayura_translation="od-IN",
                sarvam_translation="od-IN",
            ),
        ),
    )
})
