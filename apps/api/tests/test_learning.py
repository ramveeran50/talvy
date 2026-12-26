"""Offline HTTP contract, privacy and playback tests; not live-provider claims."""

import base64
import io
import json
import unittest
import wave
from unittest.mock import patch

import httpx
from pydantic import SecretStr

from app.core.config import settings
from app.core.languages import LANGUAGES
from app.main import app
from app.services.learning import BULBUL_MODEL, BULBUL_SPEAKER, MAYURA_MODEL
from test_tutor import EXPLANATIONS

KEY = "offline-learning-not-a-real-key"
TEXT = "I enjoy learning English."


def wav_audio() -> bytes:
    output = io.BytesIO()
    with wave.open(output, "wb") as recording:
        recording.setnchannels(1); recording.setsampwidth(2); recording.setframerate(22050)
        recording.writeframes(b"\x01\x00" * 100)
    return output.getvalue()


class LearningTests(unittest.IsolatedAsyncioTestCase):
    async def asyncSetUp(self):
        self.client = httpx.AsyncClient(transport=httpx.ASGITransport(app=app), base_url="http://testserver")
        self.addAsyncCleanup(self.client.aclose)
        key = patch.object(settings, "sarvam_api_key", SecretStr(KEY))
        key.start(); self.addCleanup(key.stop)

    def provider(self, handler):
        return patch("app.services.learning.httpx.AsyncClient", return_value=httpx.AsyncClient(transport=httpx.MockTransport(handler)))

    async def test_mayura_all_ten_payloads_and_native_results(self):
        for language_id, language in LANGUAGES.items():
            def handler(request):
                self.assertEqual(str(request.url), "https://api.sarvam.ai/translate")
                self.assertEqual(request.headers["api-subscription-key"], KEY)
                self.assertEqual(json.loads(request.content), {
                    "input": TEXT, "source_language_code": "en-IN", "model": MAYURA_MODEL,
                    "target_language_code": language.provider_codes.mayura_translation,
                    "mode": "formal", "output_script": "fully-native",
                })
                return httpx.Response(200, json={"translated_text": EXPLANATIONS[language_id], "source_language_code": "en-IN", "request_id": "not-forwarded"})
            with self.subTest(language=language_id), self.provider(handler):
                response = await self.client.post("/api/translations", json={"text": TEXT, "explanation_language": language_id})
                self.assertEqual(response.status_code, 200)
                self.assertEqual(response.json(), {"original_text": TEXT, "translated_text": EXPLANATIONS[language_id], "explanation_language": language_id})
                self.assertEqual(response.headers["cache-control"], "no-store")

    async def test_bulbul_uses_documented_payload_and_returns_valid_wav(self):
        audio = wav_audio()
        def handler(request):
            self.assertEqual(str(request.url), "https://api.sarvam.ai/text-to-speech")
            self.assertEqual(request.headers["api-subscription-key"], KEY)
            self.assertEqual(json.loads(request.content), {
                "text": TEXT, "language_code": "en-IN", "model": BULBUL_MODEL, "speaker": BULBUL_SPEAKER,
                "output_audio_codec": "wav", "speech_sample_rate": 22050,
            })
            return httpx.Response(200, json={"audios": [base64.b64encode(audio).decode()]})
        with self.provider(handler):
            response = await self.client.post("/api/speech", json={"text": TEXT})
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.headers["content-type"], "audio/wav")
        self.assertEqual(response.headers["cache-control"], "no-store")
        self.assertEqual(response.content, audio)

    async def test_multiple_wav_chunks_are_joined_as_frames(self):
        encoded = base64.b64encode(wav_audio()).decode()
        with self.provider(lambda request: httpx.Response(200, json={"audios": [encoded, encoded]})):
            response = await self.client.post("/api/speech", json={"text": TEXT})
        with wave.open(io.BytesIO(response.content)) as recording:
            self.assertEqual(recording.getnframes(), 200)

    async def test_invalid_requests_do_not_call_provider_or_echo_values(self):
        cases = [("/api/speech", {"text": value}) for value in ("", "aaaaaaa", "123456", "தமிழ்", "x" * 2501)]
        cases += [("/api/translations", {"text": "A sentence.", "explanation_language": "od-IN"}),
                  ("/api/translations", {"text": "x" * 1001, "explanation_language": "ta"}),
                  ("/api/speech", {"text": TEXT, "PRIVATE_FIELD": "PRIVATE_VALUE"})]
        with patch("app.services.learning.httpx.AsyncClient") as provider:
            for path, body in cases:
                response = await self.client.post(path, json=body)
                self.assertEqual(response.status_code, 422)
                self.assertNotIn("PRIVATE", response.text)
            provider.assert_not_called()

    async def test_bad_translations_never_fall_back_to_tamil_or_english(self):
        for language_id in LANGUAGES:
            wrong = EXPLANATIONS["hi" if language_id == "ta" else "ta"]
            for translated, source in ((wrong, "en-IN"), ("English only", "en-IN"), ("", "en-IN"), (EXPLANATIONS[language_id], "ta-IN")):
                with self.provider(lambda request: httpx.Response(200, json={"translated_text": translated, "source_language_code": source})):
                    response = await self.client.post("/api/translations", json={"text": TEXT, "explanation_language": language_id})
                self.assertEqual(response.status_code, 502)
                self.assertNotIn("translated_text", response.json())

    async def test_invalid_audio_and_provider_json_fail_safely(self):
        for data in ({}, {"audios": []}, {"audios": ["not-base64"]}, {"audios": [base64.b64encode(b"not-wav").decode()]}, {"audios": [1]}, []):
            with self.provider(lambda request: httpx.Response(200, json=data)):
                response = await self.client.post("/api/speech", json={"text": TEXT})
            self.assertEqual(response.status_code, 502)
        with self.provider(lambda request: httpx.Response(200, text="PRIVATE_PROVIDER_BODY")):
            self.assertEqual((await self.client.post("/api/speech", json={"text": TEXT})).status_code, 502)

    async def test_provider_failures_timeouts_and_logs_are_private_without_paid_retries(self):
        for path, body in (("/api/speech", {"text": TEXT}), ("/api/translations", {"text": TEXT, "explanation_language": "ta"})):
            for status, expected in ((400, 502), (401, 502), (403, 502), (402, 503), (429, 429), (500, 502)):
                calls = []
                def handler(request):
                    calls.append(request)
                    return httpx.Response(status, text=KEY + TEXT)
                with self.assertLogs("talvy.learning", level="WARNING") as logs, self.provider(handler):
                    response = await self.client.post(path, json=body)
                self.assertEqual(response.status_code, expected)
                self.assertEqual(len(calls), 1)
                self.assertNotIn(KEY, response.text + "".join(logs.output))
                self.assertNotIn(TEXT, response.text + "".join(logs.output))
            for error, expected in ((httpx.ReadTimeout, 504), (httpx.ConnectError, 502)):
                def fail(request):
                    raise error(KEY + TEXT)
                with self.assertLogs("talvy.learning", level="WARNING") as logs, self.provider(fail):
                    self.assertEqual((await self.client.post(path, json=body)).status_code, expected)
                self.assertNotIn(KEY, "".join(logs.output)); self.assertNotIn(TEXT, "".join(logs.output))

    async def test_missing_credentials_never_calls_provider(self):
        with patch.object(settings, "sarvam_api_key", None), patch("app.services.learning.httpx.AsyncClient") as provider:
            self.assertEqual((await self.client.post("/api/speech", json={"text": TEXT})).status_code, 503)
            self.assertEqual((await self.client.post("/api/translations", json={"text": TEXT, "explanation_language": "ta"})).status_code, 503)
            provider.assert_not_called()
