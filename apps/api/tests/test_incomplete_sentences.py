"""Regression tests for TALVY's incomplete sentence handling."""

import copy
import json
import unittest
from unittest.mock import patch

import httpx
from pydantic import SecretStr

from app.core.config import settings
from app.core.languages import LANGUAGES
from app.main import app
from app.services.tutor import _INCOMPLETE_GUIDANCE, _detect_incomplete_ending
from test_tutor import EXPLANATIONS, completion, feedback

TEST_KEY = "offline-incomplete-test-key"
OBSERVED_INPUT = "Skyroot built Vikram S, India's first"


class IncompleteSentenceTests(unittest.IsolatedAsyncioTestCase):
    async def asyncSetUp(self):
        self.client = httpx.AsyncClient(transport=httpx.ASGITransport(app=app), base_url="http://testserver")
        self.addAsyncCleanup(self.client.aclose)
        key_patch = patch.object(settings, "sarvam_api_key", SecretStr(TEST_KEY))
        key_patch.start()
        self.addCleanup(key_patch.stop)

    def provider(self, handler):
        client = httpx.AsyncClient(transport=httpx.MockTransport(handler))
        return patch("app.services.tutor.httpx.AsyncClient", return_value=client)

    async def review(self, text: str, language: str = "ta"):
        return await self.client.post("/api/tutor", json={"text": text, "explanation_language": language})

    def test_detector_flags_clearly_incomplete_endings(self):
        incomplete_samples = (
            OBSERVED_INPUT,
            f"{OBSERVED_INPUT}.",
            "I bought a",
            "Please open the",
            "Yesterday I visited my",
            "I went to the market and",
            "She stayed home because",
            "This is a photo of",
            "We walked into",
            "The meeting will happen between",
            "Skyroot built Vikram S,",
            "She is very",
            "This is the world's largest",
            "They announced their new",
            "When I went home",
            "When I went home.",
            "Although it was raining",
            "Even though she studied hard",
            "Before the meeting ended",
            "After I ate",
            "While I was cooking dinner",
            "If it rains",
            "Unless he arrives soon",
            "Until they call back",
            "As soon as she arrives",
            "Whenever it rains in Chennai",
        )
        for sample in incomplete_samples:
            with self.subTest(sample=sample):
                self.assertTrue(_detect_incomplete_ending(sample), f"Expected incomplete: {sample!r}")

    def test_detector_does_not_flag_intentional_short_sentences_titles_or_fragments(self):
        complete_samples = (
            "I agree.",
            "Sounds good!",
            "Where are you from?",
            "I did my best.",
            "Wait a second.",
            "Not yet.",
            "Me too.",
            "Come in.",
            "Chapter 1",
            "India's First",
            "The First",
            "The Future of AI",
            "Good morning.",
            "Yes, please.",
            "Thank you.",
            "I enjoy learning English.",
            "I graduated in 2020.",
            "Because I was tired.",
            "Looking forward!",
            "When I went home, I called my mother.",
            "Although it was raining, we walked to school.",
            "If you finish early, please let me know.",
            "I called my mother when I went home.",
            "When did you go home?",
            "When are you coming",
            "Before the meeting",
            "Before Sunrise",
            "When You Call",
            "After you.",
            "If needed",
            "Until tomorrow",
            "Since 2020",
        )
        for sample in complete_samples:
            with self.subTest(sample=sample):
                self.assertFalse(_detect_incomplete_ending(sample), f"Unexpectedly flagged: {sample!r}")

    async def test_observed_incomplete_sentence_triggers_repair_and_preserves_text(self):
        unflagged = {
            **feedback("ta", text=OBSERVED_INPUT, correct=True),
            "natural_english": OBSERVED_INPUT,
            "explanation": EXPLANATIONS["ta"],
            "tutor_reply_english": "Good sentence!",
        }
        repaired = {
            **unflagged,
            "explanation": "இந்த வாக்கியம் முழுமையடையவில்லை எனத் தெரிகிறது. தயவுசெய்து முடிவை எழுதுங்கள்.",
            "tutor_reply_english": "This sentence appears incomplete. Please finish your thought.",
        }
        calls = []

        def handler(request):
            calls.append(json.loads(request.content))
            return httpx.Response(200, json=completion(unflagged if len(calls) == 1 else repaired))

        with self.provider(handler):
            response = await self.review(OBSERVED_INPUT, "ta")

        self.assertEqual(response.status_code, 200)
        body = response.json()
        self.assertEqual(len(calls), 2)
        repair = json.loads(calls[1]["messages"][-1]["content"])
        self.assertEqual(repair["validation_issues"], [{"code": "incomplete_sentence_unflagged", "path": "explanation"}])
        self.assertEqual(body["original_text"], OBSERVED_INPUT)
        self.assertEqual(body["corrected_english"], OBSERVED_INPUT)
        self.assertEqual(body["natural_english"], OBSERVED_INPUT)
        self.assertTrue(body["is_correct"])
        self.assertEqual(body["mistakes"], [])
        self.assertIn("முழுமையடையவில்லை", body["explanation"])
        self.assertIn("incomplete", body["tutor_reply_english"].casefold())

    async def test_unflagged_incomplete_sentence_falls_back_in_all_ten_languages(self):
        for language_id in LANGUAGES:
            unflagged = {
                **feedback(language_id.value, text=OBSERVED_INPUT, correct=True),
                "natural_english": OBSERVED_INPUT,
                "explanation": EXPLANATIONS[language_id.value],
                "tutor_reply_english": "Nice work!",
            }
            with self.subTest(language=language_id.value), self.provider(lambda request: httpx.Response(200, json=completion(unflagged))):
                response = await self.review(OBSERVED_INPUT, language_id.value)

            self.assertEqual(response.status_code, 200)
            body = response.json()
            self.assertEqual(body["original_text"], OBSERVED_INPUT)
            self.assertEqual(body["corrected_english"], OBSERVED_INPUT)
            self.assertEqual(body["natural_english"], OBSERVED_INPUT)
            self.assertEqual(body["explanation"], _INCOMPLETE_GUIDANCE[language_id.value])
            self.assertIn("incomplete", body["tutor_reply_english"].casefold())

    async def test_fabricated_completion_in_corrected_or_natural_english_is_rejected(self):
        fabricated_corrected = {
            **feedback("ta", text=OBSERVED_INPUT, correct=False),
            "corrected_english": "Skyroot built Vikram S, India's first private rocket.",
            "natural_english": "Skyroot built Vikram S, India's first private rocket.",
            "mistakes": [{"original": "first", "corrected": "first private rocket", "explanation": "முடிவு சேர்க்கப்பட்டது."}],
            "explanation": "'first' என்பதற்குப் பிறகு 'private rocket' சேர்க்கப்பட்டது.",
        }
        with self.provider(lambda request: httpx.Response(200, json=completion(fabricated_corrected))):
            self.assertEqual((await self.review(OBSERVED_INPUT, "ta")).status_code, 502)

        fabricated_natural = copy.deepcopy({
            **feedback("ta", text=OBSERVED_INPUT, correct=True),
            "natural_english": "Skyroot built Vikram S, India's first private rocket.",
            "explanation": _INCOMPLETE_GUIDANCE["ta"],
            "tutor_reply_english": "This sentence appears incomplete. Please finish it.",
        })
        with self.assertLogs("talvy.tutor", level="WARNING") as logs, self.provider(lambda request: httpx.Response(200, json=completion(fabricated_natural))):
            self.assertEqual((await self.review(OBSERVED_INPUT, "ta")).status_code, 502)
        self.assertIn("incomplete_sentence_rewrite", "\n".join(logs.output))

    async def test_standalone_dependent_clause_when_i_went_home_is_flagged_without_invented_clause(self):
        clause = "When I went home"
        unflagged = {
            **feedback("ta", text=clause, correct=True),
            "natural_english": clause,
            "explanation": EXPLANATIONS["ta"],
            "tutor_reply_english": "Good sentence!",
        }
        with self.provider(lambda request: httpx.Response(200, json=completion(unflagged))):
            response = await self.review(clause, "ta")
        self.assertEqual(response.status_code, 200)
        body = response.json()
        self.assertEqual(body["original_text"], clause)
        self.assertEqual(body["corrected_english"], clause)
        self.assertEqual(body["natural_english"], clause)
        self.assertEqual(body["explanation"], _INCOMPLETE_GUIDANCE["ta"])
        self.assertIn("incomplete", body["tutor_reply_english"].casefold())

        fabricated = {
            **feedback("ta", text=clause, correct=False),
            "corrected_english": "When I went home, I ate dinner.",
            "natural_english": "When I went home, I ate dinner.",
            "mistakes": [{"original": "home", "corrected": "home, I ate dinner", "explanation": "முக்கிய வாக்கியம் சேர்க்கப்பட்டது."}],
            "explanation": "'home' என்பதற்குப் பிறகு 'I ate dinner' சேர்க்கப்பட்டது.",
        }
        with self.provider(lambda request: httpx.Response(200, json=completion(fabricated))):
            self.assertEqual((await self.review(clause, "ta")).status_code, 502)


if __name__ == "__main__":
    unittest.main()
