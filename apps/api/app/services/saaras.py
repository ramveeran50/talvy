"""Backend-only client for Sarvam Saaras speech-to-text."""

import asyncio
from contextlib import nullcontext
import logging
from time import monotonic

import httpx
from pydantic import SecretStr, ValidationError

from app.core.http import (
    _REAL_ASYNC_CLIENT,
    current_operation_id,
    post_with_transient_retry,
    status_category,
    timeout_category,
)
from app.schemas.transcription import TranscriptionResponse

SAARAS_URL = "https://api.sarvam.ai/speech-to-text"
SAARAS_MODEL = "saaras:v4"
PROVIDER_NAME = "saaras"
logger = logging.getLogger("talvy.saaras")


class SaarasError(Exception):
    """A safe, application-owned message; never includes provider bodies."""

    def __init__(self, status_code: int, detail: str):
        super().__init__(detail)
        self.status_code = status_code
        self.detail = detail


class SaarasService:
    def __init__(
        self,
        api_key: SecretStr | None,
        timeout_seconds: float = 45,
        http_client: httpx.AsyncClient | None = None,
    ):
        self._api_key = api_key
        self._timeout_seconds = timeout_seconds
        self._http_client = http_client

    async def transcribe(
        self, audio: bytes, extension: str, content_type: str
    ) -> TranscriptionResponse:
        started = monotonic()
        operation_id = current_operation_id()
        retry_count = 0
        if self._api_key is None or not self._api_key.get_secret_value().strip():
            logger.warning(
                "event=saaras_not_configured operation=%s provider=%s status=none provider_ms=0 total_ms=%d retry_count=0 failure_category=not_configured",
                operation_id, PROVIDER_NAME, int((monotonic() - started) * 1000),
            )
            raise SaarasError(
                503, "Speech-to-text is not configured. Set SARVAM_API_KEY in the backend .env file."
            )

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
            # The outer deadline bounds the entire request, not just socket inactivity.
            async with asyncio.timeout(self._timeout_seconds):
                async with client_cm as client:
                    response, provider_ms, retry_count = await post_with_transient_retry(
                        client,
                        SAARAS_URL,
                        provider=PROVIDER_NAME,
                        operation_id=operation_id,
                        logger=logger,
                        started=started,
                        headers={"api-subscription-key": self._api_key.get_secret_value()},
                        data={"model": SAARAS_MODEL, "mode": "transcribe"},
                        # Use a fixed basename rather than forwarding user filenames.
                        files={"file": (f"recording{extension}", audio, content_type)},
                        **(dict(timeout=request_timeout) if use_shared else {}),
                    )
        except (httpx.TimeoutException, TimeoutError) as error:
            retries = getattr(error, "_retry_count", retry_count)
            logger.warning(
                "event=saaras_timeout operation=%s provider=%s status=none provider_ms=0 total_ms=%d retry_count=%d failure_category=%s",
                operation_id, PROVIDER_NAME, int((monotonic() - started) * 1000), retries, timeout_category(error),
            )
            raise SaarasError(504, "Speech-to-text timed out. Try a shorter recording.") from None
        except httpx.RequestError as error:
            retries = getattr(error, "_retry_count", retry_count)
            logger.warning(
                "event=saaras_network_error operation=%s provider=%s status=none provider_ms=0 total_ms=%d retry_count=%d failure_category=network_error",
                operation_id, PROVIDER_NAME, int((monotonic() - started) * 1000), retries,
            )
            raise SaarasError(502, "Could not reach Sarvam. Please try again later.") from None

        total_ms = int((monotonic() - started) * 1000)
        if not 200 <= response.status_code < 300:
            logger.warning(
                "event=saaras_provider_error operation=%s provider=%s status=%d provider_ms=%d total_ms=%d retry_count=%d failure_category=%s",
                operation_id, PROVIDER_NAME, response.status_code, provider_ms, total_ms, retry_count, status_category(response.status_code),
            )
            if response.status_code in {401, 403}:
                raise SaarasError(502, "Sarvam authentication failed. Check the backend SARVAM_API_KEY.")
            if response.status_code == 429:
                raise SaarasError(503, "Sarvam is rate limited or out of credits. Check your account and retry later.")
            if response.status_code == 413:
                raise SaarasError(413, "Sarvam rejected the audio size. Upload a smaller recording.")
            if response.status_code in {400, 415, 422}:
                raise SaarasError(
                    400, "Sarvam could not read this audio. Use a playable supported file no longer than 30 seconds."
                )
            raise SaarasError(502, "Sarvam could not transcribe the recording. Please try again later.")

        try:
            parsed = TranscriptionResponse.model_validate(response.json())
        except (ValueError, ValidationError):
            logger.warning(
                "event=saaras_invalid_response operation=%s provider=%s status=%d provider_ms=%d total_ms=%d retry_count=%d failure_category=invalid_response",
                operation_id, PROVIDER_NAME, response.status_code, provider_ms, total_ms, retry_count,
            )
            raise SaarasError(502, "Sarvam returned an invalid transcription response.") from None

        logger.info(
            "event=saaras_succeeded operation=%s provider=%s status=%d provider_ms=%d total_ms=%d retry_count=%d failure_category=none",
            operation_id, PROVIDER_NAME, response.status_code, provider_ms, total_ms, retry_count,
        )
        return parsed
