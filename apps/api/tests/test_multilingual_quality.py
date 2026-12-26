"""Fixture-based contract/teaching regressions, not an AI quality benchmark."""

import copy
import unittest
from unittest.mock import patch

import httpx
from pydantic import SecretStr

from app.core.config import settings
from app.core.languages import LANGUAGES
from app.main import app
from test_tutor import EXPLANATIONS, completion, feedback

NATIVE_INSTRUCTION = {
    "ta": "இங்கு {after} பயன்படுத்துங்கள்.", "hi": "यहाँ {after} का प्रयोग करें।",
    "te": "ఇక్కడ {after} ఉపయోగించండి.", "kn": "ಇಲ್ಲಿ {after} ಬಳಸಿ.",
    "ml": "ഇവിടെ {after} ഉപയോഗിക്കുക.", "bn": "এখানে {after} ব্যবহার করুন।",
    "mr": "येथे {after} वापरा.", "gu": "અહીં {after} વાપરો.",
    "pa": "ਇੱਥੇ {after} ਵਰਤੋ।", "or": "ଏଠାରେ {after} ବ୍ୟବହାର କରନ୍ତୁ।",
}

CASES = (
    ("He go to school yesterday.", "He went to school yesterday.", "go", "went"),
    ("She is teacher.", "She is a teacher.", "", "a"),
    ("I am interested learning English.", "I am interested in learning English.", "interested", "interested in"),
    ("I recieved your message.", "I received your message.", "recieved", "received"),
    ("She have finished her work.", "She has finished her work.", "have", "has"),
    ("If I was you, I would ask.", "If I were you, I would ask.", "was", "were"),
)


class MultilingualQualityTests(unittest.IsolatedAsyncioTestCase):
    async def test_quoted_grammar_labels_do_not_reject_meaningful_native_teaching(self):
        result = feedback(text="She have finished her work.")
        reason = "'She' என்பது 'third person singular'; எனவே 'have' என்பதற்குப் பதிலாக 'has' பயன்படுத்துங்கள்."
        result.update(corrected_english="She has finished her work.", is_correct=False,
                      mistakes=[{"original": "have", "corrected": "has", "explanation": reason}],
                      explanation=reason, natural_english="She has finished her work.")
        async with httpx.AsyncClient(transport=httpx.ASGITransport(app=app), base_url="http://testserver") as client:
            with patch.object(settings, "sarvam_api_key", SecretStr("offline-quality-key")), patch("app.services.tutor.httpx.AsyncClient", return_value=httpx.AsyncClient(transport=httpx.MockTransport(lambda request: httpx.Response(200, json=completion(result))))):
                self.assertEqual((await client.post("/api/tutor", json={"text": result["original_text"], "explanation_language": "ta"})).status_code, 200)

    async def test_optional_rewrite_cannot_invent_completion_timing(self):
        result = feedback(text="She have finished her work.")
        reason = "மூன்றாம் நபர் ஒருமைக்கு 'has' பயன்படுத்த வேண்டும்."
        result.update(corrected_english="She has finished her work.", is_correct=False,
                      mistakes=[{"original": "have", "corrected": "has", "explanation": reason}],
                      explanation=reason, natural_english="She has finished her work.")
        invalid = copy.deepcopy(result)
        invalid["natural_english"] = "She has already finished her work."
        calls = []
        def handler(request):
            calls.append(request)
            return httpx.Response(200, json=completion(invalid if len(calls) == 1 else result))
        async with httpx.AsyncClient(transport=httpx.ASGITransport(app=app), base_url="http://testserver") as client:
            with patch.object(settings, "sarvam_api_key", SecretStr("offline-quality-key")), patch("app.services.tutor.httpx.AsyncClient", return_value=httpx.AsyncClient(transport=httpx.MockTransport(handler))):
                response = await client.post("/api/tutor", json={"text": result["original_text"], "explanation_language": "ta"})
            self.assertEqual(response.status_code, 200)
            self.assertEqual(response.json(), result)
            self.assertEqual(len(calls), 2)
            # A learner who did supply timing must not be rejected by this guard.
            supplied = feedback(text="She finished her work earlier.")
            supplied["natural_english"] = "She has already finished her work."
            with patch.object(settings, "sarvam_api_key", SecretStr("offline-quality-key")), patch("app.services.tutor.httpx.AsyncClient", return_value=httpx.AsyncClient(transport=httpx.MockTransport(lambda request: httpx.Response(200, json=completion(supplied))))):
                self.assertEqual((await client.post("/api/tutor", json={"text": supplied["original_text"], "explanation_language": "ta"})).status_code, 200)

    async def test_actual_article_edit_can_compare_a_with_an(self):
        result = feedback(text="She is teacher.")
        reason = "'teacher' மெய்யொலியால் தொடங்குவதால் 'a' பயன்படுத்துங்கள்; உயிரொலிக்கு 'an' பயன்படுத்தலாம்."
        result.update(corrected_english="She is a teacher.", is_correct=False,
                      mistakes=[{"original": "", "corrected": "a", "explanation": reason}],
                      explanation=reason, natural_english="She is a teacher.")
        provider = httpx.AsyncClient(transport=httpx.MockTransport(lambda request: httpx.Response(200, json=completion(result))))
        async with httpx.AsyncClient(transport=httpx.ASGITransport(app=app), base_url="http://testserver") as client:
            with patch.object(settings, "sarvam_api_key", SecretStr("offline-quality-key")), patch("app.services.tutor.httpx.AsyncClient", return_value=provider):
                self.assertEqual((await client.post("/api/tutor", json={"text": result["original_text"], "explanation_language": "ta"})).status_code, 200)

    async def test_correction_contract_for_beginner_and_intermediate_cases_in_every_language(self):
        async with httpx.AsyncClient(transport=httpx.ASGITransport(app=app), base_url="http://testserver") as client:
            with patch.object(settings, "sarvam_api_key", SecretStr("offline-quality-key")):
                for language in LANGUAGES:
                    for original, corrected, before, after in CASES:
                        # Native fixture copy tests routing/script preservation, not AI fluency.
                        reason = NATIVE_INSTRUCTION[language].format(after=after)
                        result = feedback(language, text=original)
                        result.update(corrected_english=corrected, is_correct=False,
                                      mistakes=[{"original": before, "corrected": after, "explanation": reason}],
                                      explanation=reason, natural_english=corrected)
                        provider = httpx.AsyncClient(transport=httpx.MockTransport(lambda request: httpx.Response(200, json=completion(result))))
                        with self.subTest(language=language, case=before), patch("app.services.tutor.httpx.AsyncClient", return_value=provider):
                            response = await client.post("/api/tutor", json={"text": original, "explanation_language": language})
                        self.assertEqual(response.status_code, 200)
                        self.assertEqual(response.json(), result)

    async def test_wrong_native_script_and_native_only_english_fields_are_never_accepted(self):
        async with httpx.AsyncClient(transport=httpx.ASGITransport(app=app), base_url="http://testserver") as client:
            with patch.object(settings, "sarvam_api_key", SecretStr("offline-quality-key")):
                for language in LANGUAGES:
                    for field in ("explanation", "natural_english", "tutor_reply_english"):
                        result = feedback(language)
                        result[field] = EXPLANATIONS["hi" if language == "ta" else "ta"]
                        provider = httpx.AsyncClient(transport=httpx.MockTransport(lambda request: httpx.Response(200, json=completion(result))))
                        with patch("app.services.tutor.httpx.AsyncClient", return_value=provider):
                            response = await client.post("/api/tutor", json={"text": result["original_text"], "explanation_language": language})
                        self.assertEqual(response.status_code, 502)

    async def test_invented_corrected_excerpt_is_rejected(self):
        result = feedback(text=CASES[0][0], correct=False)
        result["mistakes"][0]["corrected"] = "invented"
        provider = httpx.AsyncClient(transport=httpx.MockTransport(lambda request: httpx.Response(200, json=completion(copy.deepcopy(result)))))
        async with httpx.AsyncClient(transport=httpx.ASGITransport(app=app), base_url="http://testserver") as client:
            with patch.object(settings, "sarvam_api_key", SecretStr("offline-quality-key")), patch("app.services.tutor.httpx.AsyncClient", return_value=provider):
                self.assertEqual((await client.post("/api/tutor", json={"text": result["original_text"], "explanation_language": "ta"})).status_code, 502)
