"""Offline registry, Pydantic contract, and HTTP endpoint tests."""

from dataclasses import FrozenInstanceError, replace
import unittest
from unittest.mock import patch

import httpx
from pydantic import TypeAdapter, ValidationError

from app.core.config import settings
from app.core.languages import LANGUAGES, ProviderLanguageCodes
from app.main import app
from app.schemas.language import LanguageId, LanguageResponse, ProviderCapability


# Independent expected data catches incorrect codes, scripts, names, or ordering.
EXPECTED = (
    ("ta", "Tamil", "தமிழ்", "Taml", "ta-IN", "ta-IN"),
    ("hi", "Hindi", "हिन्दी", "Deva", "hi-IN", "hi-IN"),
    ("te", "Telugu", "తెలుగు", "Telu", "te-IN", "te-IN"),
    ("kn", "Kannada", "ಕನ್ನಡ", "Knda", "kn-IN", "kn-IN"),
    ("ml", "Malayalam", "മലയാളം", "Mlym", "ml-IN", "ml-IN"),
    ("bn", "Bengali", "বাংলা", "Beng", "bn-IN", "bn-IN"),
    ("mr", "Marathi", "मराठी", "Deva", "mr-IN", "mr-IN"),
    ("gu", "Gujarati", "ગુજરાતી", "Gujr", "gu-IN", "gu-IN"),
    ("pa", "Punjabi", "ਪੰਜਾਬੀ", "Guru", "pa-IN", "pa-IN"),
    ("or", "Odia", "ଓଡ଼ିଆ", "Orya", "od-IN", "or-IN"),
)
EXPECTED_CAPABILITIES = {
    "saaras_rest_stt", "saaras_realtime_stt", "bulbul_tts",
    "mayura_translation", "sarvam_translation",
}


class LanguageRegistryTests(unittest.TestCase):
    def test_exactly_ten_unique_explanation_languages(self):
        expected_ids = [row[0] for row in EXPECTED]
        self.assertEqual(list(LANGUAGES), expected_ids)
        self.assertEqual({item.value for item in LanguageId}, set(expected_ids))
        self.assertNotIn("en", LANGUAGES)

    def test_all_language_metadata_and_provider_mappings(self):
        for language_id, english, native, script, rest, realtime in EXPECTED:
            with self.subTest(language=language_id):
                entry = LANGUAGES[LanguageId(language_id)]
                self.assertEqual(entry.english_name, english)
                self.assertEqual(entry.native_name, native)
                self.assertEqual(entry.script, script)
                codes = entry.provider_codes
                self.assertEqual(codes.saaras_rest_stt, rest)
                self.assertEqual(codes.saaras_realtime_stt, realtime)
                self.assertEqual(codes.bulbul_tts, rest)
                self.assertEqual(codes.mayura_translation, rest)
                self.assertEqual(codes.sarvam_translation, rest)
                self.assertEqual(set(entry.public_metadata().supported_capabilities), EXPECTED_CAPABILITIES)

    def test_pydantic_accepts_all_ten_ids(self):
        adapter = TypeAdapter(LanguageId)
        for language_id, *_ in EXPECTED:
            with self.subTest(language=language_id):
                self.assertEqual(adapter.validate_python(language_id), LanguageId(language_id))
                self.assertEqual(adapter.validate_json(f'"{language_id}"'), LanguageId(language_id))

    def test_pydantic_rejects_unknown_ids_and_provider_codes(self):
        adapter = TypeAdapter(LanguageId)
        for value in ("en", "ur", "od", "ta-IN", "od-IN", "Tamil", "TA", " ta", "", None, 1):
            with self.subTest(value=value), self.assertRaises(ValidationError):
                adapter.validate_python(value)
        data = LANGUAGES[LanguageId.TAMIL].public_metadata().model_dump()
        data["id"] = "unsupported"
        with self.assertRaises(ValidationError):
            LanguageResponse.model_validate(data)

    def test_registry_and_nested_definitions_are_immutable(self):
        with self.assertRaises(TypeError):
            LANGUAGES[LanguageId.TAMIL] = LANGUAGES[LanguageId.HINDI]
        with self.assertRaises(FrozenInstanceError):
            LANGUAGES[LanguageId.ODIA].provider_codes.saaras_rest_stt = "or-IN"
        with self.assertRaises(ValidationError):
            LANGUAGES[LanguageId.TAMIL].public_metadata().id = LanguageId.HINDI

    def test_capabilities_follow_available_provider_mappings(self):
        partial = replace(
            LANGUAGES[LanguageId.TAMIL],
            provider_codes=ProviderLanguageCodes(saaras_rest_stt="ta-IN"),
        )
        self.assertEqual(
            partial.public_metadata().supported_capabilities,
            (ProviderCapability.SAARAS_REST_STT,),
        )
        unsupported = replace(partial, provider_codes=ProviderLanguageCodes())
        self.assertEqual(unsupported.public_metadata().supported_capabilities, ())


class LanguageEndpointTests(unittest.IsolatedAsyncioTestCase):
    async def asyncSetUp(self):
        self.client = httpx.AsyncClient(
            transport=httpx.ASGITransport(app=app), base_url="http://testserver"
        )
        self.addAsyncCleanup(self.client.aclose)

    async def test_endpoint_returns_exact_public_contract_for_all_ten_languages(self):
        response = await self.client.get("/api/languages")
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.headers["content-type"], "application/json")
        data = response.json()
        self.assertEqual(len(data), 10)
        for item, (language_id, english, native, script, *_) in zip(data, EXPECTED):
            with self.subTest(language=language_id):
                self.assertEqual(set(item), {
                    "id", "english_name", "native_name", "script", "supported_capabilities",
                })
                self.assertEqual(item["id"], language_id)
                self.assertEqual(item["english_name"], english)
                self.assertEqual(item["native_name"], native)
                self.assertEqual(item["script"], script)
                self.assertEqual(set(item["supported_capabilities"]), EXPECTED_CAPABILITIES)
                LanguageResponse.model_validate(item)

    async def test_endpoint_needs_no_key_and_makes_no_provider_requests(self):
        with patch.object(settings, "sarvam_api_key", None), patch(
            "httpx.AsyncClient.request", side_effect=AssertionError("Unexpected outbound request")
        ):
            # ASGITransport calls the application directly, without an HTTP client request.
            transport = httpx.ASGITransport(app=app)
            response = await transport.handle_async_request(
                httpx.Request("GET", "http://testserver/api/languages")
            )
            await response.aread()
            self.assertEqual(response.status_code, 200)
            self.assertEqual(len(response.json()), 10)
            self.assertNotIn("SARVAM_API_KEY", response.text)
            await response.aclose()
            await transport.aclose()

    async def test_openapi_documents_ids_and_capability_meaning(self):
        document = (await self.client.get("/openapi.json")).json()
        operation = document["paths"]["/api/languages"]["get"]
        self.assertIn("not mean those features", operation["description"])
        self.assertEqual(
            set(document["components"]["schemas"]["LanguageId"]["enum"]),
            {row[0] for row in EXPECTED},
        )
        self.assertEqual(set(document["paths"]), {
            "/health", "/api/transcriptions", "/api/documents", "/api/documents/{job_id}",
            "/api/languages", "/api/tutor", "/api/speech", "/api/translations",
        })


if __name__ == "__main__":
    unittest.main()
