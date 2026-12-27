"""Offline input screening and semantic rejection; provider responses are mocked."""

import json
import unittest
from unittest.mock import patch

import httpx
from pydantic import SecretStr

from app.core.config import settings
from app.core.practice_input import INSTRUCTIONS, UNCLEAR
from app.main import app
from test_tutor import completion, feedback, provider_feedback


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
            return httpx.Response(200, json=completion({**feedback(text=text), "natural_english": text}))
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

    async def test_multi_word_grammar_error_rejected_as_needs_context_is_repaired(self):
        text = "I am study English since 2023."
        rejected = {"input_status": "needs_context", "feedback": None}
        repaired = feedback("ta", text=text, correct=False)
        repaired.update(
            corrected_english="I have been studying English since 2023.",
            natural_english="I have been studying English since 2023.",
            mistakes=[{
                "original": "am study",
                "corrected": "have been studying",
                "explanation": "2023 முதல் தொடர்ந்து நடக்கும் செயலுக்கு 'have been studying' பயன்படுத்தவும்.",
            }],
            explanation="2023 முதல் தொடர்வதால் 'am study' என்பதற்குப் பதிலாக 'have been studying' பயன்படுத்தவும்.",
        )
        calls = []

        def handler(request):
            calls.append(json.loads(request.content))
            payload = rejected if len(calls) == 1 else {"input_status": "english", "feedback": provider_feedback(repaired)}
            return httpx.Response(200, json={"choices": [{"finish_reason": "stop", "message": {"content": json.dumps(payload)}}]})

        with patch("app.services.tutor.httpx.AsyncClient", return_value=httpx.AsyncClient(transport=httpx.MockTransport(handler))):
            response = await self.client.post("/api/tutor", json={"text": text, "explanation_language": "ta"})

        self.assertEqual(response.status_code, 200)
        self.assertEqual(len(calls), 2)
        repair = json.loads(calls[1]["messages"][-1]["content"])
        self.assertEqual(repair["validation_issues"], [{"code": "unexpected_needs_context", "path": "input_status"}])
        self.assertEqual(response.json()["corrected_english"], "I have been studying English since 2023.")
        self.assertIn("2023", response.json()["corrected_english"])

    async def test_repeated_needs_context_on_multi_word_sentence_returns_502_not_context_422(self):
        text = "I am study English since 2023."
        rejected = {"input_status": "needs_context", "feedback": None}
        with patch("app.services.tutor.httpx.AsyncClient", return_value=httpx.AsyncClient(transport=httpx.MockTransport(lambda request: httpx.Response(200, json={"choices": [{"finish_reason": "stop", "message": {"content": json.dumps(rejected)}}]})))):
            response = await self.client.post("/api/tutor", json={"text": text, "explanation_language": "ta"})
        self.assertEqual(response.status_code, 502)
        self.assertNotIn("Add a short English sentence around this word", response.text)

    async def test_valid_224_char_paragraph_rejected_as_unintelligible_is_repaired(self):
        # Representative 224-character learner paragraph (mixed simple/complex sentences,
        # contractions, punctuation, and a grammar mistake). Not the user's unrecovered text.
        base = "I'm learning English because I want to speak clearly at work. Yesterday, I go to a meeting where everyone was sharing new ideas, and I felt nervous! Even though I made some mistakes, I didn't stop trying, which made me proud."
        text = base[:224]
        self.assertEqual(len(text), 224)
        rejected = {"input_status": "unintelligible", "feedback": None}
        repaired = feedback("ta", text=text, correct=False)
        repaired.update(
            corrected_english=text.replace("Yesterday, I go to", "Yesterday, I went to"),
            natural_english=text.replace("Yesterday, I go to", "Yesterday, I went to"),
            mistakes=[{
                "original": "go",
                "corrected": "went",
                "explanation": "நேற்று நடந்ததால் 'went' பயன்படுத்தலாம்.",
            }],
            explanation="நேற்று நடந்ததைக் குறிப்பிட 'go' என்பதற்குப் பதிலாக 'went' பயன்படுத்துங்கள்.",
        )
        calls = []

        def handler(request):
            calls.append(json.loads(request.content))
            payload = rejected if len(calls) == 1 else {"input_status": "english", "feedback": provider_feedback(repaired)}
            return httpx.Response(200, json={"choices": [{"finish_reason": "stop", "message": {"content": json.dumps(payload)}}]})

        with self.assertLogs("talvy.tutor", level="WARNING") as logs, patch("app.services.tutor.httpx.AsyncClient", return_value=httpx.AsyncClient(transport=httpx.MockTransport(handler))):
            response = await self.client.post("/api/tutor", json={"text": text, "explanation_language": "ta"})

        self.assertEqual(response.status_code, 200)
        self.assertEqual(len(calls), 2)
        # Do not anchor repair on the wrong assistant rejection payload.
        self.assertFalse(any(message["role"] == "assistant" for message in calls[1]["messages"]))
        repair = json.loads(calls[1]["messages"][-1]["content"])
        self.assertEqual(repair["validation_issues"], [{"code": "unexpected_unintelligible", "path": "input_status"}])
        self.assertEqual(response.json()["original_text"], text)
        log_output = "\n".join(logs.output)
        self.assertIn("stage=input_status", log_output)
        self.assertIn("unexpected_unintelligible", log_output)
        self.assertNotIn(text, log_output)

    async def test_exhausted_unintelligible_repair_logs_final_stage_safely(self):
        text = "I'm learning English because I want to speak clearly at work. Yesterday, I go to a meeting where everyone was sharing new ideas, and I felt nervous! Even though I made some mistakes, I didn't stop trying, which made me proud."[:223]
        self.assertEqual(len(text), 223)
        rejected = {"input_status": "unintelligible", "feedback": None}
        calls = []

        def handler(request):
            calls.append(json.loads(request.content))
            return httpx.Response(200, json={"choices": [{"finish_reason": "stop", "message": {"content": json.dumps(rejected)}}]})

        with self.assertLogs("talvy.tutor", level="WARNING") as logs, patch("app.services.tutor.httpx.AsyncClient", return_value=httpx.AsyncClient(transport=httpx.MockTransport(handler))):
            response = await self.client.post("/api/tutor", json={"text": text, "explanation_language": "ta"})

        self.assertEqual(response.status_code, 502)
        self.assertEqual(len(calls), 2)
        log_output = "\n".join(logs.output)
        self.assertIn("stage=input_status", log_output)
        self.assertIn("event=tutor_repair_exhausted", log_output)
        self.assertIn("final_stage=input_status", log_output)
        self.assertIn("unexpected_unintelligible", log_output)
        self.assertNotIn(text, log_output)

    async def test_286_char_multi_sentence_paragraph_starting_with_subordinator_is_not_incomplete(self):
        # Representative 286-character multi-sentence paragraph starting with "When" and no comma.
        text = (
            "When I went home. I ate dinner with my family and talked about my work day. "
            "Then I study English for thirty minutes because I want to improve my speaking skills every week. "
            "I read a short story and practiced new words aloud before going to sleep at ten so I feel more confident tonight."
        )
        self.assertEqual(len(text), 286)
        corrected = text.replace("Then I study English", "Then I studied English")
        repaired = feedback("ta", text=text, correct=False)
        repaired.update(
            corrected_english=corrected,
            natural_english=corrected.replace("talked about my work day", "shared stories about my workday"),
            mistakes=[{
                "original": "study",
                "corrected": "studied",
                "explanation": "கடந்த கால 'verb' வடிவமாக 'studied' பயன்படுத்தலாம்.",
            }],
            explanation="கடந்த காலச் செயலுக்கு 'study' என்பதற்குப் பதிலாக 'studied' பயன்படுத்துங்கள்.",
        )
        rejected = {"input_status": "unintelligible", "feedback": None}
        calls = []

        def handler(request):
            calls.append(json.loads(request.content))
            payload = rejected if len(calls) == 1 else {"input_status": "english", "feedback": provider_feedback(repaired)}
            return httpx.Response(200, json={"choices": [{"finish_reason": "stop", "message": {"content": json.dumps(payload)}}]})

        with self.assertLogs("talvy.tutor", level="WARNING") as logs, patch("app.services.tutor.httpx.AsyncClient", return_value=httpx.AsyncClient(transport=httpx.MockTransport(handler))):
            response = await self.client.post("/api/tutor", json={"text": text, "explanation_language": "ta"})

        self.assertEqual(response.status_code, 200, response.text)
        self.assertEqual(len(calls), 2)
        self.assertFalse(any(message["role"] == "assistant" for message in calls[1]["messages"]))
        self.assertEqual(response.json()["corrected_english"], corrected)
        self.assertIn("stage=input_status", "\n".join(logs.output))

    async def test_multi_word_gibberish_still_rejected_as_unintelligible(self):
        rejected = {"input_status": "unintelligible", "feedback": None}
        for gibberish in ("asdf jkl qwer zxcv", "zzxqwp fgrtyu plmnbv kjhdfg", "asdf I qwer zxcv"):
            calls = []

            def handler(request):
                calls.append(request)
                return httpx.Response(200, json={"choices": [{"finish_reason": "stop", "message": {"content": json.dumps(rejected)}}]})

            with self.subTest(gibberish=gibberish), patch("app.services.tutor.httpx.AsyncClient", return_value=httpx.AsyncClient(transport=httpx.MockTransport(handler))):
                response = await self.client.post("/api/tutor", json={"text": gibberish, "explanation_language": "ta"})

            self.assertEqual(response.status_code, 422)
            self.assertEqual(response.json()["detail"][0]["code"], "unintelligible_input")
            self.assertEqual(len(calls), 1)
