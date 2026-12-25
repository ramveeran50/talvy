"""Offline input screening and semantic rejection; provider responses are mocked."""

import json
import unittest
from unittest.mock import patch

import httpx
from pydantic import SecretStr

from app.core.config import settings
from app.core.practice_input import INSTRUCTIONS, UNCLEAR
from app.main import app
from test_tutor import completion, feedback


class PracticeInputTests(unittest.IsolatedAsyncioTestCase):
    async def asyncSetUp(self):
        self.client = httpx.AsyncClient(transport=httpx.ASGITransport(app=app), base_url="http://testserver")
        self.addAsyncCleanup(self.client.aclose)
        key = patch.object(settings, "sarvam_api_key", SecretStr("offline-input-test-key"))
        key.start(); self.addCleanup(key.stop)

    async def test_clear_junk_is_rejected_before_any_provider_request(self):
        cases = {"": "empty_input", " \n\t ": "empty_input", "aaaaaaaa": "repeated_input", "!!!!!!": "repeated_input", "12345678": "numbers_or_symbols_only", "@@@###": "numbers_or_symbols_only", "asdfghjkl": "unintelligible_input", "xzxzxz": "unintelligible_input", "qwertyuiop": "unintelligible_input", "zxcvbnm": "unintelligible_input"}
        with patch("app.routes.tutor.TutorService.review") as provider:
            for text, code in cases.items():
                with self.subTest(code=code, size=len(text)):
                    response = await self.client.post("/api/tutor", json={"text": text, "explanation_language": "ta"})
                    self.assertEqual(response.status_code, 422)
                    issue = response.json()["detail"][0]
                    self.assertEqual(issue["code"], code)
                    self.assertEqual(issue["explanation_language"], "ta")
                    self.assertNotIn('"input"', response.text)
            provider.assert_not_called()

    async def test_native_input_gets_english_mode_guidance_in_all_ten_languages(self):
        self.assertEqual(set(INSTRUCTIONS), set(UNCLEAR))
        with patch("app.routes.tutor.TutorService.review") as provider:
            for language, native in INSTRUCTIONS.items():
                response = await self.client.post("/api/tutor", json={"text": native, "explanation_language": language})
                self.assertEqual(response.status_code, 422)
                issue = response.json()["detail"][0]
                self.assertEqual(issue["code"], "english_input_required")
                self.assertEqual(issue["explanation_language"], language)
                self.assertEqual(issue["localized_message"], native)
            provider.assert_not_called()

    async def test_short_words_names_abbreviations_and_beginner_english_are_not_locally_blocked(self):
        texts = ["I", "a", "Hi", "OK", "AI", "Dr.", "NASA", "HTTP", "SQL", "WWW", "AAAA", "QWERTY", "Ram", "Srinivasan", "Kshitij", "Nguyen", "Afghanistan", "O'Connor", "Amélie", "ChatGPT", "R2D2", "3M", "rhythm", "strengths", "queue", "hahaha", "He go to school yesterday.", "I enjoy learning English.", "My name is ராம்."]
        calls = []
        def handler(request):
            text = json.loads(json.loads(request.content)["messages"][1]["content"])["learner_text"]
            calls.append(text)
            return httpx.Response(200, json=completion(feedback(text=text)))
        # A client context is opened per request; use a fresh transport each time.
        for text in texts:
            with self.subTest(text=text), patch("app.services.tutor.httpx.AsyncClient", return_value=httpx.AsyncClient(transport=httpx.MockTransport(handler))):
                response = await self.client.post("/api/tutor", json={"text": text, "explanation_language": "ta"})
            self.assertEqual(response.status_code, 200)
            self.assertEqual(response.json()["original_text"], text)
        self.assertEqual(calls, texts)

    async def test_ambiguous_random_text_is_rejected_semantically_without_fake_feedback(self):
        calls = []
        def handler(request):
            calls.append(request)
            return httpx.Response(200, json={"choices": [{"finish_reason": "stop", "message": {"content": json.dumps({"input_status": "unintelligible", "feedback": None})}}]})
        with patch("app.services.tutor.httpx.AsyncClient", return_value=httpx.AsyncClient(transport=httpx.MockTransport(handler))):
            response = await self.client.post("/api/tutor", json={"text": "fgheduhed", "explanation_language": "ta"})
        self.assertEqual(response.status_code, 422)
        issue = response.json()["detail"][0]
        self.assertEqual(issue["code"], "unintelligible_input")
        self.assertEqual(issue["msg"], "That doesn't look like a meaningful English word or sentence.")
        self.assertEqual(issue["localized_message"], UNCLEAR["ta"])
        self.assertNotIn("fgheduhed", response.text)
        self.assertNotIn("corrected_english", response.text)
        self.assertEqual(len(calls), 1)

    async def test_semantic_rejection_cannot_include_fabricated_feedback(self):
        invalid = {"input_status": "unintelligible", "feedback": feedback(text="fgheduhed")}
        def handler(request):
            return httpx.Response(200, json={"choices": [{"finish_reason": "stop", "message": {"content": json.dumps(invalid)}}]})
        with patch("app.services.tutor.httpx.AsyncClient", return_value=httpx.AsyncClient(transport=httpx.MockTransport(handler))):
            response = await self.client.post("/api/tutor", json={"text": "fgheduhed", "explanation_language": "ta"})
        self.assertEqual(response.status_code, 502)
        self.assertNotIn("corrected_english", response.text)

    async def test_semantic_language_and_context_errors_preserve_selected_language(self):
        for status, text, code in (("non_english", "Bonjour tout le monde.", "english_input_required"), ("needs_context", "Xhruven", "context_needed")):
            def handler(request):
                return httpx.Response(200, json={"choices": [{"finish_reason": "stop", "message": {"content": json.dumps({"input_status": status, "feedback": None})}}]})
            with patch("app.services.tutor.httpx.AsyncClient", return_value=httpx.AsyncClient(transport=httpx.MockTransport(handler))):
                response = await self.client.post("/api/tutor", json={"text": text, "explanation_language": "gu"})
            self.assertEqual(response.status_code, 422)
            issue = response.json()["detail"][0]
            self.assertEqual(issue["code"], code)
            self.assertEqual(issue["explanation_language"], "gu")
            self.assertEqual(issue["localized_message"], INSTRUCTIONS["gu"])
            self.assertNotIn(text, response.text)
