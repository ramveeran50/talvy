"""Request validation must not reflect learner text or credential-like input."""

import unittest
from unittest.mock import patch

import httpx

from app.main import app


class ValidationPrivacyTests(unittest.IsolatedAsyncioTestCase):
    async def test_invalid_requests_never_echo_values_field_names_or_exception_context(self):
        marker = "SYNTHETIC_PRIVATE_VALUE_483"
        bodies = [
            {"text": marker, "explanation_language": "not-a-language"},
            {"text": [marker], "explanation_language": "ta"},
            {"text": "A safe sentence.", "explanation_language": "ta", marker: marker},
            {"text": "x" * 2001 + marker, "explanation_language": "ta"},
        ]
        async with httpx.AsyncClient(transport=httpx.ASGITransport(app=app), base_url="http://testserver") as client:
            with patch("app.routes.tutor.TutorService.review") as provider:
                for body in bodies:
                    with self.subTest(body_type=type(body["text"]).__name__):
                        response = await client.post("/api/tutor", json=body)
                        self.assertEqual(response.status_code, 422)
                        self.assertNotIn(marker, response.text)
                        self.assertEqual(response.json(), {"detail": [{
                            "loc": ["body"], "msg": "Invalid request. Check your input and try again.",
                            "type": "value_error",
                            "code": "invalid_request",
                        }]})
                provider.assert_not_called()

    async def test_malformed_json_and_transcription_validation_are_also_private(self):
        marker = "SYNTHETIC_PRIVATE_JSON_584"
        async with httpx.AsyncClient(transport=httpx.ASGITransport(app=app), base_url="http://testserver") as client:
            malformed = await client.post("/api/tutor", content='{"' + marker + '":', headers={"Content-Type": "application/json"})
            missing_audio = await client.post("/api/transcriptions", json={marker: marker})
            for response in (malformed, missing_audio):
                self.assertEqual(response.status_code, 422)
                self.assertNotIn(marker, response.text)
                self.assertNotIn('"input"', response.text)
                self.assertNotIn('"ctx"', response.text)


if __name__ == "__main__":
    unittest.main()
