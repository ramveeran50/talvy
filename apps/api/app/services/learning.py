"""Bulbul and Mayura REST clients. Never log text, audio, keys or response bodies.

Contracts: https://docs.sarvam.ai/api-reference/text-to-speech/convert
https://docs.sarvam.ai/api-reference/text/translate-text
"""

import asyncio
import base64
import binascii
from contextlib import nullcontext
import io
import logging
from time import monotonic
import unicodedata
import wave

import httpx
from pydantic import SecretStr

from app.core.http import (
    _REAL_ASYNC_CLIENT,
    current_operation_id,
    post_with_transient_retry,
    status_category,
    timeout_category,
)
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
    def __init__(
        self,
        api_key: SecretStr | None,
        timeout_seconds: float = 45,
        http_client: httpx.AsyncClient | None = None,
    ):
        self._api_key = api_key
        self._timeout_seconds = timeout_seconds
        self._http_client = http_client

    async def _post(self, product: str, path: str, payload: dict) -> tuple[dict, str, int, int, int, int]:
        started = monotonic()
        operation_id = current_operation_id()
        retry_count = 0
        if self._api_key is None or not self._api_key.get_secret_value().strip():
            logger.warning(
                "event=learning_not_configured operation=%s provider=%s status=none provider_ms=0 total_ms=%d retry_count=0 failure_category=not_configured",
                operation_id, product, int((monotonic() - started) * 1000),
            )
            raise LearningError(503, "This learning tool is not configured on the backend.")
        use_shared = httpx.AsyncClient is _REAL_ASYNC_CLIENT and self._http_client is not None
        client_cm = (
            nullcontext(self._http_client)
            if use_shared
            else httpx.AsyncClient(
                timeout=httpx.Timeout(self._timeout_seconds, connect=min(5, self._timeout_seconds)),
                follow_redirects=False,
            )
        )
        request_timeout = httpx.Timeout(self._timeout_seconds, connect=min(5, self._timeout_seconds))
        try:
            async with asyncio.timeout(self._timeout_seconds):
                async with client_cm as client:
                    response, provider_ms, retry_count = await post_with_transient_retry(
                        client,
                        "https://api.sarvam.ai" + path,
                        provider=product,
                        operation_id=operation_id,
                        logger=logger,
                        started=started,
                        headers={"api-subscription-key": self._api_key.get_secret_value()},
                        json=payload,
                        **(dict(timeout=request_timeout) if use_shared else {}),
                    )
        except (httpx.TimeoutException, TimeoutError) as error:
            retries = getattr(error, "_retry_count", retry_count)
            logger.warning(
                "event=learning_timeout operation=%s provider=%s status=none provider_ms=0 total_ms=%d retry_count=%d failure_category=%s",
                operation_id, product, int((monotonic() - started) * 1000), retries, timeout_category(error),
            )
            raise LearningError(504, "The learning tool took too long. Please try again.") from None
        except httpx.RequestError as error:
            retries = getattr(error, "_retry_count", retry_count)
            logger.warning(
                "event=learning_network_error operation=%s provider=%s status=none provider_ms=0 total_ms=%d retry_count=%d failure_category=network_error",
                operation_id, product, int((monotonic() - started) * 1000), retries,
            )
            raise LearningError(502, "Could not reach the learning tool. Please try again.") from None
        total_ms = int((monotonic() - started) * 1000)
        if not 200 <= response.status_code < 300:
            logger.warning(
                "event=learning_provider_error operation=%s provider=%s status=%d provider_ms=%d total_ms=%d retry_count=%d failure_category=%s",
                operation_id, product, response.status_code, provider_ms, total_ms, retry_count, status_category(response.status_code),
            )
            if response.status_code == 429:
                raise LearningError(429, "Please wait before trying this learning tool again.")
            if response.status_code == 402:
                raise LearningError(503, "This learning tool is temporarily unavailable.")
            raise LearningError(502, "The learning tool could not complete this request.")
        try:
            data = response.json()
            if not isinstance(data, dict):
                raise ValueError
            return data, operation_id, response.status_code, provider_ms, total_ms, retry_count
        except ValueError:
            logger.warning(
                "event=learning_invalid_response operation=%s provider=%s status=%d provider_ms=%d total_ms=%d retry_count=%d failure_category=invalid_response",
                operation_id, product, response.status_code, provider_ms, total_ms, retry_count,
            )
            raise LearningError(502, "The learning tool returned an unreadable response.") from None

    async def speak(self, text: str) -> bytes:
        data, operation_id, status_code, provider_ms, total_ms, retry_count = await self._post("bulbul", "/text-to-speech", {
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
            logger.info(
                "event=learning_succeeded operation=%s provider=bulbul status=%d provider_ms=%d total_ms=%d retry_count=%d failure_category=none",
                operation_id, status_code, provider_ms, total_ms, retry_count,
            )
            return output.getvalue()
        except (KeyError, ValueError, TypeError, wave.Error, EOFError, binascii.Error):
            logger.warning(
                "event=learning_invalid_audio operation=%s provider=bulbul status=%d provider_ms=%d total_ms=%d retry_count=%d failure_category=invalid_response",
                operation_id, status_code, provider_ms, total_ms, retry_count,
            )
            raise LearningError(502, "Speech audio could not be read. Please try again.") from None

    async def translate(self, request: TranslationRequest) -> TranslationResponse:
        language = LANGUAGES[request.explanation_language]
        target = language.provider_codes.mayura_translation
        if target is None:
            raise LearningError(422, "Translation is not available for this language.")
        data, operation_id, status_code, provider_ms, total_ms, retry_count = await self._post("mayura", "/translate", {
            "input": request.text, "source_language_code": "en-IN",
            "target_language_code": target, "model": MAYURA_MODEL,
            "mode": "formal", "output_script": "fully-native",
        })
        translated = data.get("translated_text")
        prefix = SCRIPT_UNICODE_NAMES[language.script] + " "
        if (not isinstance(translated, str) or not translated.strip() or len(translated) > 8000
                or data.get("source_language_code") != "en-IN"
                or not any(unicodedata.name(char, "").startswith(prefix) for char in translated)):
            logger.warning(
                "event=learning_invalid_translation operation=%s provider=mayura status=%d provider_ms=%d total_ms=%d retry_count=%d failure_category=invalid_response",
                operation_id, status_code, provider_ms, total_ms, retry_count,
            )
            raise LearningError(502, "Translation did not use the selected native script. Please try again.")
        logger.info(
            "event=learning_succeeded operation=%s provider=mayura status=%d provider_ms=%d total_ms=%d retry_count=%d failure_category=none",
            operation_id, status_code, provider_ms, total_ms, retry_count,
        )
        return TranslationResponse(original_text=request.text, translated_text=translated,
                                   explanation_language=request.explanation_language)
