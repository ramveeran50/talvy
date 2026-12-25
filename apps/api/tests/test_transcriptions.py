"""Offline integration tests: real FastAPI routes, mocked Sarvam HTTP calls."""

import asyncio
import io
import os
from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch
import wave

import httpx
from pydantic import SecretStr

from app.core.config import Settings, settings
from app.main import app
from app.routes.transcriptions import MAX_AUDIO_BYTES
from app.services.saaras import SAARAS_URL

TEST_KEY = "offline-test-key-never-a-real-credential"


def wav_sample(seconds: int = 1) -> bytes:
    """Generate silent PCM bytes for transport tests, not a speech recognition sample."""
    output = io.BytesIO()
    with wave.open(output, "wb") as recording:
        recording.setnchannels(1)
        recording.setsampwidth(2)
        recording.setframerate(16000)
        recording.writeframes(b"\x00\x00" * 16000 * seconds)
    return output.getvalue()


class TranscriptionTests(unittest.IsolatedAsyncioTestCase):
    async def asyncSetUp(self):
        self.client = httpx.AsyncClient(
            transport=httpx.ASGITransport(app=app), base_url="http://testserver"
        )
        self.addAsyncCleanup(self.client.aclose)
        self.key_patch = patch.object(settings, "sarvam_api_key", SecretStr(TEST_KEY))
        self.key_patch.start()
        self.addCleanup(self.key_patch.stop)

    async def upload(self, content=None, filename="sample.wav", content_type="audio/wav"):
        return await self.client.post(
            "/api/transcriptions",
            files={"file": (filename, wav_sample() if content is None else content, content_type)},
        )

    def mock_provider(self, handler):
        client = httpx.AsyncClient(transport=httpx.MockTransport(handler))
        return patch("app.services.saaras.httpx.AsyncClient", return_value=client)

    async def test_success_sends_official_multipart_contract_and_filters_response(self):
        def handler(request):
            self.assertEqual(str(request.url), SAARAS_URL)
            self.assertEqual(request.method, "POST")
            self.assertEqual(request.headers["api-subscription-key"], TEST_KEY)
            body = request.read()
            self.assertIn(b"multipart/form-data", request.headers["content-type"].encode())
            for value in (b'saaras:v4', b'transcribe', b'name="file"', b'recording.wav'):
                self.assertIn(value, body)
            self.assertNotIn(b"private-filename", body)
            return httpx.Response(200, json={
                "transcript": "I am learning English.", "language_code": "en-IN",
                "request_id": "offline-request", "ignored_provider_field": "not returned",
            })

        with self.mock_provider(handler):
            response = await self.upload(filename="private-filename.wav")
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.json(), {
            "transcript": "I am learning English.", "language_code": "en-IN",
            "request_id": "offline-request",
        })
        self.assertNotIn(TEST_KEY, response.text)

    async def test_validation_rejects_bad_inputs_without_provider_call(self):
        cases = [
            (b"", "empty.wav", "audio/wav", 400),
            (b"text", "notes.txt", "text/plain", 415),
            (b"text", "sample.wav", "text/plain", 415),
            (b"not a wav", "broken.wav", "audio/wav", 400),
            (wav_sample()[:-2], "truncated.wav", "audio/wav", 400),
            (wav_sample(31), "long.wav", "audio/wav", 400),
            (b"x" * (MAX_AUDIO_BYTES + 1), "large.mp3", "audio/mpeg", 413),
        ]
        with patch("app.services.saaras.httpx.AsyncClient") as provider:
            for audio, filename, mime_type, status in cases:
                with self.subTest(filename=filename):
                    response = await self.upload(audio, filename, mime_type)
                    self.assertEqual(response.status_code, status, response.text)
            self.assertEqual((await self.client.post("/api/transcriptions")).status_code, 422)
            provider.assert_not_called()

    async def test_missing_key_is_safe_and_does_not_call_provider(self):
        for key in (None, SecretStr(""), SecretStr("  ")):
            with self.subTest(key=key), patch.object(settings, "sarvam_api_key", key), patch("app.services.saaras.httpx.AsyncClient") as provider:
                response = await self.upload()
                self.assertEqual(response.status_code, 503)
                self.assertIn("not configured", response.json()["detail"])
                provider.assert_not_called()

    async def test_provider_errors_are_mapped_without_echoing_body_or_key(self):
        for upstream, expected in ((400, 400), (401, 502), (403, 502), (413, 413), (415, 400), (422, 400), (429, 503), (500, 502), (503, 502), (302, 502)):
            with self.subTest(upstream=upstream):
                with self.mock_provider(lambda request: httpx.Response(upstream, text=TEST_KEY)):
                    response = await self.upload()
                self.assertEqual(response.status_code, expected)
                self.assertNotIn(TEST_KEY, response.text)

    async def test_network_and_timeout_errors_are_safe(self):
        for error, expected in ((httpx.ReadTimeout, 504), (httpx.ConnectError, 502), (TimeoutError, 504)):
            def handler(request):
                raise error(TEST_KEY)
            with self.subTest(error=error.__name__), self.mock_provider(handler):
                response = await self.upload()
                self.assertEqual(response.status_code, expected)
                self.assertNotIn(TEST_KEY, response.text)

    async def test_total_deadline_cancels_a_slow_provider(self):
        async def handler(request):
            await asyncio.sleep(0.1)
            return httpx.Response(200, json={"transcript": "too late"})
        with patch.object(settings, "sarvam_stt_timeout_seconds", 0.01), self.mock_provider(handler):
            response = await self.upload()
        self.assertEqual(response.status_code, 504)

    async def test_malformed_provider_responses_are_safe(self):
        for payload in ({}, {"transcript": 42}, ["unexpected"], {"transcript": "ok", "language_code": 42}):
            with self.subTest(payload=payload), self.mock_provider(lambda request: httpx.Response(200, json=payload)):
                response = await self.upload()
                self.assertEqual(response.status_code, 502)
        with self.mock_provider(lambda request: httpx.Response(200, text=TEST_KEY)):
            response = await self.upload()
            self.assertEqual(response.status_code, 502)
            self.assertNotIn(TEST_KEY, response.text)

    async def test_compressed_audio_is_forwarded_and_can_have_empty_transcript(self):
        def handler(request):
            self.assertIn(b'Content-Type: audio/webm', request.read())
            return httpx.Response(200, json={"transcript": ""})
        with self.mock_provider(handler):
            response = await self.upload(b"mock compressed audio", "voice.webm", "video/webm")
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.json()["transcript"], "")

    async def test_settings_accept_exact_unprefixed_key_and_mask_its_representation(self):
        with patch.dict("os.environ", {"SARVAM_API_KEY": TEST_KEY}):
            configured = Settings(_env_file=None)
        self.assertEqual(configured.sarvam_api_key.get_secret_value(), TEST_KEY)
        self.assertNotIn(TEST_KEY, repr(configured))

    async def test_settings_load_key_from_dotenv_file(self):
        with tempfile.TemporaryDirectory() as directory, patch.dict(os.environ):
            os.environ.pop("SARVAM_API_KEY", None)
            env_file = Path(directory) / ".env"
            env_file.write_text(f"SARVAM_API_KEY={TEST_KEY}\n", encoding="utf-8")
            configured = Settings(_env_file=env_file)
        self.assertEqual(configured.sarvam_api_key.get_secret_value(), TEST_KEY)
        self.assertNotIn(TEST_KEY, repr(configured))

    async def test_health_and_cors_preflight(self):
        self.assertEqual((await self.client.get("/health")).json(), {"status": "ok"})
        response = await self.client.options("/api/transcriptions", headers={
            "Origin": "http://127.0.0.1:5173",
            "Access-Control-Request-Method": "POST",
        })
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.headers["access-control-allow-origin"], "http://127.0.0.1:5173")


if __name__ == "__main__":
    unittest.main()
