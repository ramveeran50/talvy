"""Backend-only client for Sarvam Saaras speech-to-text."""

import asyncio

import httpx
from pydantic import SecretStr, ValidationError

from app.schemas.transcription import TranscriptionResponse

SAARAS_URL = "https://api.sarvam.ai/speech-to-text"
SAARAS_MODEL = "saaras:v4"


class SaarasError(Exception):
    """A safe, application-owned message; never includes provider bodies."""

    def __init__(self, status_code: int, detail: str):
        super().__init__(detail)
        self.status_code = status_code
        self.detail = detail


class SaarasService:
    def __init__(self, api_key: SecretStr | None, timeout_seconds: float = 45):
        self._api_key = api_key
        self._timeout_seconds = timeout_seconds

    async def transcribe(
        self, audio: bytes, extension: str, content_type: str
    ) -> TranscriptionResponse:
        if self._api_key is None or not self._api_key.get_secret_value().strip():
            raise SaarasError(
                503, "Speech-to-text is not configured. Set SARVAM_API_KEY in the backend .env file."
            )

        try:
            # The outer deadline bounds the entire request, not just socket inactivity.
            async with asyncio.timeout(self._timeout_seconds):
                async with httpx.AsyncClient(
                    timeout=httpx.Timeout(
                        self._timeout_seconds,
                        connect=min(5, self._timeout_seconds),
                    ),
                    follow_redirects=False,
                ) as client:
                    response = await client.post(
                        SAARAS_URL,
                        headers={"api-subscription-key": self._api_key.get_secret_value()},
                        data={"model": SAARAS_MODEL, "mode": "transcribe"},
                        # Use a fixed basename rather than forwarding user filenames.
                        files={"file": (f"recording{extension}", audio, content_type)},
                    )
        except (httpx.TimeoutException, TimeoutError):
            raise SaarasError(504, "Speech-to-text timed out. Try a shorter recording.") from None
        except httpx.RequestError:
            raise SaarasError(502, "Could not reach Sarvam. Please try again later.") from None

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
        if not 200 <= response.status_code < 300:
            raise SaarasError(502, "Sarvam could not transcribe the recording. Please try again later.")

        try:
            return TranscriptionResponse.model_validate(response.json())
        except (ValueError, ValidationError):
            raise SaarasError(502, "Sarvam returned an invalid transcription response.") from None
