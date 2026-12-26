"""Bulbul and Mayura REST clients. Never log text, audio, keys or response bodies.

Contracts: https://docs.sarvam.ai/api-reference/text-to-speech/convert
https://docs.sarvam.ai/api-reference/text/translate-text
"""

import asyncio
import base64
import binascii
import io
import logging
import unicodedata
import wave

import httpx
from pydantic import SecretStr

from app.core.languages import LANGUAGES, SCRIPT_UNICODE_NAMES
from app.schemas.learning import TranslationRequest, TranslationResponse

BULBUL_MODEL = "bulbul:v4-flash"
BULBUL_SPEAKER = "simran_en_customer"
MAYURA_MODEL = "mayura:v1"
MAX_AUDIO_BYTES = 8 * 1024 * 1024
logger = logging.getLogger("talvy.learning")


class LearningError(Exception):
    def __init__(self, status_code: int, detail: str):
        super().__init__(detail)
        self.status_code = status_code
        self.detail = detail


class LearningService:
    def __init__(self, api_key: SecretStr | None, timeout_seconds: float = 45):
        self._api_key = api_key
        self._timeout_seconds = timeout_seconds

    async def _post(self, product: str, path: str, payload: dict) -> dict:
        if self._api_key is None or not self._api_key.get_secret_value().strip():
            raise LearningError(503, "This learning tool is not configured on the backend.")
        try:
            async with asyncio.timeout(self._timeout_seconds):
                async with httpx.AsyncClient(
                    timeout=httpx.Timeout(self._timeout_seconds, connect=min(5, self._timeout_seconds)),
                    follow_redirects=False,
                ) as client:
                    response = await client.post(
                        "https://api.sarvam.ai" + path,
                        headers={"api-subscription-key": self._api_key.get_secret_value()},
                        json=payload,
                    )
        except (httpx.TimeoutException, TimeoutError):
            logger.warning("event=learning_timeout product=%s", product)
            raise LearningError(504, "The learning tool took too long. Please try again.") from None
        except httpx.RequestError:
            logger.warning("event=learning_network_error product=%s", product)
            raise LearningError(502, "Could not reach the learning tool. Please try again.") from None
        if not 200 <= response.status_code < 300:
            logger.warning("event=learning_provider_error product=%s status=%d", product, response.status_code)
            if response.status_code == 429:
                raise LearningError(429, "Please wait before trying this learning tool again.")
            if response.status_code == 402:
                raise LearningError(503, "This learning tool is temporarily unavailable.")
            raise LearningError(502, "The learning tool could not complete this request.")
        try:
            data = response.json()
            if not isinstance(data, dict):
                raise ValueError
            return data
        except ValueError:
            raise LearningError(502, "The learning tool returned an unreadable response.") from None

    async def speak(self, text: str) -> bytes:
        data = await self._post("bulbul", "/text-to-speech", {
            "text": text, "language_code": "en-IN", "model": BULBUL_MODEL,
            "speaker": BULBUL_SPEAKER, "output_audio_codec": "wav", "speech_sample_rate": 22050,
        })
        try:
            audios = data["audios"]
            if not isinstance(audios, list) or not 1 <= len(audios) <= 20:
                raise ValueError
            if any(not isinstance(item, str) for item in audios) or sum(map(len, audios)) > MAX_AUDIO_BYTES * 4 // 3:
                raise ValueError
            # Combine decoded PCM frames, not WAV files with multiple RIFF headers.
            params = None
            frames = []
            size = 0
            for encoded in audios:
                decoded = base64.b64decode(encoded, validate=True)
                with wave.open(io.BytesIO(decoded), "rb") as recording:
                    current = (recording.getnchannels(), recording.getsampwidth(), recording.getframerate())
                    content = recording.readframes(recording.getnframes())
                    if (params is not None and current != params) or not content or recording.getcomptype() != "NONE":
                        raise ValueError
                    if len(content) != recording.getnframes() * current[0] * current[1]:
                        raise ValueError
                    params = current
                    size += len(content)
                    if size > MAX_AUDIO_BYTES:
                        raise ValueError
                    frames.append(content)
            output = io.BytesIO()
            with wave.open(output, "wb") as recording:
                recording.setnchannels(params[0])
                recording.setsampwidth(params[1])
                recording.setframerate(params[2])
                recording.writeframes(b"".join(frames))
            return output.getvalue()
        except (KeyError, ValueError, TypeError, wave.Error, EOFError, binascii.Error):
            logger.warning("event=learning_invalid_audio product=bulbul")
            raise LearningError(502, "Speech audio could not be read. Please try again.") from None

    async def translate(self, request: TranslationRequest) -> TranslationResponse:
        language = LANGUAGES[request.explanation_language]
        target = language.provider_codes.mayura_translation
        if target is None:
            raise LearningError(422, "Translation is not available for this language.")
        data = await self._post("mayura", "/translate", {
            "input": request.text, "source_language_code": "en-IN",
            "target_language_code": target, "model": MAYURA_MODEL,
            "mode": "formal", "output_script": "fully-native",
        })
        translated = data.get("translated_text")
        prefix = SCRIPT_UNICODE_NAMES[language.script] + " "
        if (not isinstance(translated, str) or not translated.strip() or len(translated) > 8000
                or data.get("source_language_code") != "en-IN"
                or not any(unicodedata.name(char, "").startswith(prefix) for char in translated)):
            logger.warning("event=learning_invalid_translation product=mayura")
            raise LearningError(502, "Translation did not use the selected native script. Please try again.")
        return TranslationResponse(original_text=request.text, translated_text=translated,
                                   explanation_language=request.explanation_language)
