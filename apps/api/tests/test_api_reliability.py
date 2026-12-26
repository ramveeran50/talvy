"""Targeted reliability tests for retries, timeouts, pooling, and safe diagnostics."""

import asyncio
import json
import logging
import unittest
from unittest.mock import patch

import httpx
from pydantic import SecretStr

from app.core.config import settings
from app.main import app, lifespan
from app.services.learning import LearningService
from app.services.saaras import SaarasService
from test_tutor import TEST_KEY, completion, feedback


class ApiReliabilityTests(unittest.IsolatedAsyncioTestCase):
    async def asyncSetUp(self):
        self.client = httpx.AsyncClient(transport=httpx.ASGITransport(app=app), base_url="http://testserver")
        self.addAsyncCleanup(self.client.aclose)
        key_patch = patch.object(settings, "sarvam_api_key", SecretStr(TEST_KEY))
        key_patch.start()
        self.addCleanup(key_patch.stop)

    def _tutor_provider(self, handler):
        client = httpx.AsyncClient(transport=httpx.MockTransport(handler))
        return patch("app.services.tutor.httpx.AsyncClient", return_value=client)

    def _learning_provider(self, handler):
        client = httpx.AsyncClient(transport=httpx.MockTransport(handler))
        return patch("app.services.learning.httpx.AsyncClient", return_value=client)

    def _saaras_provider(self, handler):
        client = httpx.AsyncClient(transport=httpx.MockTransport(handler))
        return patch("app.services.saaras.httpx.AsyncClient", return_value=client)

    async def test_502_and_503_recover_on_single_transient_retry(self):
        text = "I enjoy learning English."
        for status in (502, 503):
            calls = []

            def handler(request):
                calls.append(request)
                if len(calls) == 1:
                    return httpx.Response(status, text=TEST_KEY)
                return httpx.Response(200, json=completion(feedback(text=text)))

            with self.subTest(status=status), patch("app.core.http.TRANSIENT_BACKOFF_SECONDS", 0.001), \
                    self.assertLogs("talvy.tutor", level="INFO") as logs, self._tutor_provider(handler):
                response = await self.client.post("/api/tutor", json={"text": text, "explanation_language": "ta"})

            self.assertEqual(response.status_code, 200)
            self.assertEqual(len(calls), 2)
            output = "\n".join(logs.output)
            self.assertIn("event=provider_transient_retry", output)
            self.assertIn("provider=sarvam_105b", output)
            self.assertIn("retry_count=1", output)
            self.assertIn("provider_ms=", output)
            self.assertIn("total_ms=", output)
            self.assertNotIn(TEST_KEY, output)
            self.assertNotIn(text, output)

    async def test_504_exhausts_single_retry_and_returns_502(self):
        text = "I enjoy learning English."
        calls = []

        def handler(request):
            calls.append(request)
            return httpx.Response(504, text=TEST_KEY)

        with patch("app.core.http.TRANSIENT_BACKOFF_SECONDS", 0.001), \
                self.assertLogs("talvy.tutor", level="WARNING") as logs, self._tutor_provider(handler):
            response = await self.client.post("/api/tutor", json={"text": text, "explanation_language": "ta"})

        self.assertEqual(response.status_code, 502)
        self.assertEqual(len(calls), 2)
        output = "\n".join(logs.output)
        self.assertIn("event=tutor_provider_error", output)
        self.assertIn("status=504", output)
        self.assertIn("retry_count=1", output)
        self.assertIn("failure_category=provider_5xx", output)
        self.assertNotIn(TEST_KEY, output)
        self.assertNotIn(text, output)

    async def test_connect_timeout_and_connect_error_retry_once_across_services(self):
        for exc_cls, expected_category in (
            (httpx.ConnectTimeout, "connect_timeout"),
            (httpx.ConnectError, "connect_error"),
        ):
            calls = []

            def mayura_handler(request):
                calls.append(request)
                if len(calls) == 1:
                    raise exc_cls(TEST_KEY)
                return httpx.Response(200, json={
                    "source_language_code": "en-IN",
                    "translated_text": "நான் ஆங்கிலம் கற்கிறேன்.",
                })

            with self.subTest(exc=exc_cls.__name__), patch("app.core.http.TRANSIENT_BACKOFF_SECONDS", 0.001), \
                    self.assertLogs("talvy.learning", level="INFO") as logs, self._learning_provider(mayura_handler):
                response = await self.client.post("/api/translations", json={
                    "text": "I enjoy learning English.",
                    "explanation_language": "ta",
                })

            self.assertEqual(response.status_code, 200)
            self.assertEqual(len(calls), 2)
            output = "\n".join(logs.output)
            self.assertIn("provider=mayura", output)
            self.assertIn(f"failure_category={expected_category}", output)
            self.assertIn("retry_count=1", output)
            self.assertNotIn(TEST_KEY, output)

    async def test_429_and_read_timeout_never_retry(self):
        text = "I enjoy learning English."
        calls = []

        def rate_limited(request):
            calls.append(request)
            return httpx.Response(429, text=TEST_KEY)

        with self.assertLogs("talvy.tutor", level="WARNING") as logs, self._tutor_provider(rate_limited):
            response = await self.client.post("/api/tutor", json={"text": text, "explanation_language": "ta"})
        self.assertEqual(response.status_code, 429)
        self.assertEqual(len(calls), 1)
        self.assertIn("failure_category=rate_limit", "\n".join(logs.output))
        self.assertIn("retry_count=0", "\n".join(logs.output))

        calls.clear()

        def read_timeout(request):
            calls.append(request)
            raise httpx.ReadTimeout(TEST_KEY)

        with self.assertLogs("talvy.saaras", level="WARNING") as logs, self._saaras_provider(read_timeout):
            response = await self.client.post(
                "/api/transcriptions",
                files={"file": ("sample.mp3", b"ID3dummy", "audio/mpeg")},
            )
        self.assertEqual(response.status_code, 504)
        self.assertEqual(len(calls), 1)
        output = "\n".join(logs.output)
        self.assertIn("provider=saaras", output)
        self.assertIn("failure_category=read_timeout", output)
        self.assertIn("retry_count=0", output)

    async def test_request_id_propagates_to_header_and_logs(self):
        text = "I enjoy learning English."
        custom_id = "req_test_correlation_12345"

        with self.assertLogs("talvy.tutor", level="INFO") as logs, \
                self._tutor_provider(lambda request: httpx.Response(200, json=completion(feedback(text=text)))):
            response = await self.client.post(
                "/api/tutor",
                headers={"X-Request-ID": custom_id},
                json={"text": text, "explanation_language": "ta"},
            )

        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.headers.get("X-Request-ID"), custom_id)
        output = "\n".join(logs.output)
        self.assertIn(f"operation={custom_id}", output)
        self.assertIn("provider=sarvam_105b", output)
        self.assertIn("provider_ms=", output)
        self.assertIn("total_ms=", output)
        self.assertNotIn(text, output)

    async def test_shared_client_lifespan_startup_shutdown_and_concurrent_requests(self):
        async with lifespan(app):
            shared = getattr(app.state, "http_client", None)
            self.assertIsInstance(shared, httpx.AsyncClient)
            self.assertFalse(shared.is_closed)

            async def fake_post(url, **kwargs):
                await asyncio.sleep(0.01)
                return httpx.Response(200, json={
                    "source_language_code": "en-IN",
                    "translated_text": "நான் ஆங்கிலம் கற்கிறேன்.",
                })

            with patch.object(shared, "post", side_effect=fake_post) as post_mock:
                responses = await asyncio.gather(*(
                    self.client.post("/api/translations", json={
                        "text": f"Sentence {idx}.",
                        "explanation_language": "ta",
                    })
                    for idx in range(5)
                ))

            self.assertEqual([r.status_code for r in responses], [200] * 5)
            self.assertEqual(post_mock.call_count, 5)
            self.assertEqual(len({r.headers.get("X-Request-ID") for r in responses}), 5)

        self.assertTrue(app.state.http_client.is_closed)


if __name__ == "__main__":
    unittest.main()
