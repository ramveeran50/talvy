"""Regression tests ensuring TALVY preserves facts while correcting English."""

import copy
import json
import unittest
from unittest.mock import patch

import httpx
from pydantic import SecretStr

from app.core.config import settings
from app.core.languages import LANGUAGES
from app.main import app
from test_tutor import EXPLANATIONS, completion, feedback

TEST_KEY = "offline-factual-test-key"


class FactualPreservationTests(unittest.IsolatedAsyncioTestCase):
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

    async def test_observed_bug_2020_changed_to_2000_is_rejected_and_repaired(self):
        text = "I graduated in 2020."
        bad = feedback(text=text, correct=False)
        bad.update(
            corrected_english="I graduated in 2000.",
            mistakes=[{
                "original": "2020",
                "corrected": "2000",
                "explanation": "2020 தவறான ஆண்டு, 2000 சரியான ஆண்டு.",
            }],
            explanation="2020 என்பதற்குப் பதிலாக 2000 பயன்படுத்த வேண்டும்.",
            natural_english="I graduated in 2000.",
        )
        valid = feedback(text=text, correct=True)
        valid.update(
            corrected_english=text,
            natural_english=text,
            explanation=EXPLANATIONS["ta"],
        )
        calls = []

        def handler(request):
            calls.append(json.loads(request.content))
            return httpx.Response(200, json=completion(bad if len(calls) == 1 else valid))

        with self.assertLogs("talvy.tutor", level="WARNING") as logs, self.provider(handler):
            response = await self.review(text, "ta")

        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.json(), valid)
        self.assertEqual(len(calls), 2)
        repair = json.loads(calls[1]["messages"][-1]["content"])
        self.assertEqual(repair["validation_issues"], [{"code": "factual_number_changed", "path": "corrected_english"}])
        # Ensure learner text and year values are not leaked to logs.
        output = "\n".join(logs.output)
        self.assertIn("factual_number_changed", output)
        self.assertNotIn("2020", output)
        self.assertNotIn("2000", output)
        self.assertNotIn(text, output)

    async def test_years_2000_2020_2026_preserved_during_grammar_correction(self):
        for year in ("2000", "2020", "2026"):
            text = f"In {year}, I go to Chennai."
            corrected = f"In {year}, I went to Chennai."
            result = feedback(text=text, correct=False)
            result.update(
                corrected_english=corrected,
                mistakes=[{
                    "original": "go",
                    "corrected": "went",
                    "explanation": f"{year} கடந்த/குறிப்பிட்ட ஆண்டிற்கு 'went' பயன்படுத்தலாம்.",
                }],
                explanation=f"'go' என்பதற்குப் பதிலாக 'went' பயன்படுத்துங்கள்.",
                natural_english=corrected,
            )
            with self.subTest(year=year), self.provider(lambda request: httpx.Response(200, json=completion(result))):
                response = await self.review(text, "ta")
            self.assertEqual(response.status_code, 200, response.text)
            self.assertIn(year, response.json()["corrected_english"])
            self.assertEqual(response.json()["mistakes"][0]["original"], "go")
            self.assertEqual(response.json()["mistakes"][0]["corrected"], "went")

    async def test_natural_english_cannot_silently_change_year_or_number(self):
        text = "The event is scheduled for 2026 with 150 guests."
        bad = feedback(text=text, correct=True)
        bad["natural_english"] = "The event is scheduled for 2025 with 150 guests."
        with self.provider(lambda request: httpx.Response(200, json=completion(bad))):
            self.assertEqual((await self.review(text, "ta")).status_code, 502)

        bad_qty = copy.deepcopy(bad)
        bad_qty["natural_english"] = "The event is scheduled for 2026 with 15 guests."
        with self.provider(lambda request: httpx.Response(200, json=completion(bad_qty))):
            self.assertEqual((await self.review(text, "ta")).status_code, 502)

    async def test_missing_preposition_before_year_is_allowed_when_year_is_preserved(self):
        text = "I joined 2020."
        result = feedback(text=text, correct=False)
        result.update(
            corrected_english="I joined in 2020.",
            mistakes=[{
                "original": "2020",
                "corrected": "in 2020",
                "explanation": "ஆண்டிற்கு முன் 'in' சேர்க்க வேண்டும்.",
            }],
            explanation="ஆண்டைக் குறிப்பிட '2020' என்பதற்கு முன் 'in' சேர்த்து 'in 2020' என்று எழுதுங்கள்.",
            natural_english="I joined in 2020.",
        )
        with self.provider(lambda request: httpx.Response(200, json=completion(result))):
            response = await self.review(text, "ta")
        self.assertEqual(response.status_code, 200, response.text)
        self.assertEqual(response.json()["corrected_english"], "I joined in 2020.")

    async def test_numbers_and_dates_preserved_and_thousands_commas_allowed(self):
        text = "We met on 15/08/2026 and raised 1000 dollars."
        valid = feedback(text=text, correct=True)
        valid["natural_english"] = "We met on 15/08/2026 and raised 1,000 dollars."
        with self.provider(lambda request: httpx.Response(200, json=completion(valid))):
            self.assertEqual((await self.review(text, "ta")).status_code, 200)

        bad_date = copy.deepcopy(valid)
        bad_date.update(
            is_correct=False,
            corrected_english="We met on 15/08/2025 and raised 1000 dollars.",
            mistakes=[{"original": "15/08/2026", "corrected": "15/08/2025", "explanation": "தவறான தேதி."}],
            explanation="'15/08/2026' என்பதற்குப் பதிலாக '15/08/2025'.",
            natural_english="We met on 15/08/2025 and raised 1000 dollars.",
        )
        with self.provider(lambda request: httpx.Response(200, json=completion(bad_date))):
            self.assertEqual((await self.review(text, "ta")).status_code, 502)

    async def test_person_organisation_and_place_names_preserved(self):
        cases = (
            ("My friend Priya work at Google in Bengaluru.", "My friend Priya works at Google in Bengaluru.", "My friend Divya works at Google in Bengaluru.", "work", "works"),
            ("Our team at Infosys visited NASA yesterday.", "Our team at Infosys visited NASA yesterday.", "Our team at Microsoft visited NASA yesterday.", "", ""),
            ("I met Rahul at Sarvam on Monday.", "I met Rahul at Sarvam on Monday.", "I met Rahul at Sarvam on Tuesday.", "", ""),
            ("I visited Chennai with Priya in 2020.", "I visited Chennai with Priya in 2020.", "I visited Mumbai with Priya in 2020.", "", ""),
        )
        for text, good_text, renamed_text, before, after in cases:
            with self.subTest(text=text):
                good = feedback(text=text, correct=(not before))
                good.update(
                    corrected_english=good_text,
                    natural_english=good_text,
                    mistakes=[] if not before else [{"original": before, "corrected": after, "explanation": f"'{after}' பயன்படுத்தலாம்."}],
                    explanation=EXPLANATIONS["ta"] if not before else f"'{before}' என்பதற்குப் பதிலாக '{after}' பயன்படுத்துங்கள்.",
                )
                with self.provider(lambda request: httpx.Response(200, json=completion(good))):
                    self.assertEqual((await self.review(text, "ta")).status_code, 200)

                bad = copy.deepcopy(good)
                bad.update(
                    is_correct=False,
                    corrected_english=renamed_text,
                    natural_english=renamed_text,
                    mistakes=[{"original": text, "corrected": renamed_text, "explanation": "பெயர் மாற்றம்."}],
                    explanation="தவறான பெயர் மாற்றப்பட்டுள்ளது.",
                )
                with self.assertLogs("talvy.tutor", level="WARNING") as logs, self.provider(lambda request: httpx.Response(200, json=completion(bad))):
                    self.assertEqual((await self.review(text, "ta")).status_code, 502)
                self.assertIn("factual_entity_changed", "\n".join(logs.output))

    async def test_case_normalization_of_common_noun_is_not_blocked(self):
        text = "He went to School yesterday."
        result = feedback(text=text, correct=False)
        result.update(
            corrected_english="He went to school yesterday.",
            mistakes=[{"original": "School", "corrected": "school", "explanation": "'school' பொதுப்பெயர் என்பதால் சிறிய எழுத்தில் எழுதலாம்."}],
            explanation="'School' என்பதற்குப் பதிலாக 'school' பயன்படுத்தலாம்.",
            natural_english="He went to school yesterday.",
        )
        with self.provider(lambda request: httpx.Response(200, json=completion(result))):
            self.assertEqual((await self.review(text, "ta")).status_code, 200)

    async def test_questionable_fact_preserved_and_optionally_flagged_without_rewriting(self):
        text = "India became independent in 2020."
        result = feedback(text=text, correct=True)
        result.update(
            corrected_english=text,
            natural_english=text,
            explanation=(
                "இந்த ஆங்கில வாக்கியம் இலக்கணப்படி சரியாக உள்ளது. "
                "ஆனால் இதில் உள்ள ஆண்டுத் தகவலைத் தனியாகச் சரிபார்க்கவும்."
            ),
        )
        with self.provider(lambda request: httpx.Response(200, json=completion(result))):
            response = await self.review(text, "ta")
        self.assertEqual(response.status_code, 200)
        body = response.json()
        self.assertTrue(body["is_correct"])
        self.assertEqual(body["mistakes"], [])
        self.assertEqual(body["corrected_english"], text)
        self.assertIn("2020", body["corrected_english"])
        self.assertIn("சரிபார்க்கவும்", body["explanation"])

    async def test_explicit_fact_check_request_is_not_blocked(self):
        text = "Please fact-check: India became independent in 2020."
        result = feedback(text=text, correct=False)
        result.update(
            corrected_english="Please fact-check: India became independent in 1947.",
            mistakes=[{"original": "2020", "corrected": "1947", "explanation": "நீங்கள் கேட்டபடி வரலாற்று ஆண்டு சரிபார்க்கப்பட்டது."}],
            explanation="நீங்கள் fact-check கேட்டதால் '2020' என்பதற்குப் பதிலாக '1947' எனச் சுட்டிக்காட்டப்பட்டுள்ளது.",
            natural_english="India became independent in 1947.",
        )
        with self.provider(lambda request: httpx.Response(200, json=completion(result))):
            self.assertEqual((await self.review(text, "ta")).status_code, 200)

    async def test_system_prompt_contains_factual_preservation_rules_for_all_ten_languages(self):
        text = "In 2020, Priya worked at Google in Chennai."
        for language_id in LANGUAGES:
            def handler(request):
                system = json.loads(request.content)["messages"][0]["content"]
                self.assertIn("2020", system)
                self.assertIn("2000", system)
                self.assertIn("not a fact-checker", system)
                self.assertIn("Never change years, dates, numbers", system)
                return httpx.Response(200, json=completion({**feedback(language_id, text=text), "natural_english": text}))

            with self.subTest(language=language_id), self.provider(handler):
                self.assertEqual((await self.review(text, language_id)).status_code, 200)


if __name__ == "__main__":
    unittest.main()
