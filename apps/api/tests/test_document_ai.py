"""Offline tests for Sarvam Document AI routes, validation, async polling, and safe logging."""

import asyncio
import json
import unittest
from unittest.mock import patch

import httpx
from pydantic import SecretStr

from app.core.config import settings
from app.main import app
from app.routes.documents import get_document_ai_service
from app.services.document_ai import DOC_AI_BASE_URL, DocumentAIService, seal_job_handle

TEST_KEY = "offline-doc-ai-test-not-a-real-key"


def make_pdf(pages: int = 1, *, encrypted: bool = False) -> bytes:
    body = b"\n".join(b"<< /Type /Page /Parent 2 0 R >>" for _ in range(pages))
    if encrypted:
        body += b"\n/Encrypt 5 0 R"
    return b"%PDF-1.4\n" + body + b"\n%%EOF"


def make_png() -> bytes:
    return b"\x89PNG\r\n\x1a\n" + b"\x00" * 32


def make_jpeg() -> bytes:
    return b"\xff\xd8\xff\xe0" + b"\x00" * 32


def sample_results(text_blocks: list[tuple[int, int, str]] | None = None, pages_total: int = 1) -> dict:
    blocks = text_blocks or [(1, 2, "Second sentence."), (1, 1, "First sentence.")]
    pages_map: dict[int, list[dict]] = {}
    for page_num, order, text in blocks:
        pages_map.setdefault(page_num, []).append({
            "block_id": f"p{page_num}-b{order}",
            "text": text,
            "layout_tag": "paragraph",
            "reading_order": order,
        })
    return {
        "job_id": "job_doc_1234",
        "type": "digitise",
        "status": "completed",
        "usage": {
            "pages_total": pages_total,
            "pages_processed": pages_total,
            "pages_succeeded": pages_total,
            "pages_failed": 0,
        },
        "documents": [{
            "filename": "document.pdf",
            "page_count": pages_total,
            "language": "en-IN",
            "status": "completed",
            "pages": [
                {"page_num": page_num, "status": "completed", "blocks": page_blocks}
                for page_num, page_blocks in pages_map.items()
            ],
        }],
    }


class DocumentAITests(unittest.IsolatedAsyncioTestCase):
    async def asyncSetUp(self):
        self.client = httpx.AsyncClient(transport=httpx.ASGITransport(app=app), base_url="http://testserver")
        self.addAsyncCleanup(self.client.aclose)
        key_patch = patch.object(settings, "sarvam_api_key", SecretStr(TEST_KEY))
        key_patch.start()
        self.addCleanup(key_patch.stop)
        app.dependency_overrides[get_document_ai_service] = lambda: DocumentAIService(
            settings.sarvam_api_key,
            settings.sarvam_doc_timeout_seconds,
            poll_interval_seconds=0.001,
        )
        self.addCleanup(app.dependency_overrides.clear)

    def _provider(self, handler):
        client = httpx.AsyncClient(transport=httpx.MockTransport(handler))
        return patch("app.services.document_ai.httpx.AsyncClient", return_value=client)

    async def test_rejects_invalid_extension_mime_magic_empty_oversized_and_too_many_pages(self):
        with patch("app.services.document_ai.httpx.AsyncClient") as provider:
            # Unsupported extension
            r = await self.client.post("/api/documents", files={"file": ("notes.txt", b"hello", "text/plain")})
            self.assertEqual(r.status_code, 415)

            # Mismatched MIME type
            r = await self.client.post("/api/documents", files={"file": ("notes.pdf", make_pdf(), "text/plain")})
            self.assertEqual(r.status_code, 415)

            # Empty file
            r = await self.client.post("/api/documents", files={"file": ("empty.pdf", b"", "application/pdf")})
            self.assertEqual(r.status_code, 400)

            # Fake magic bytes for PDF, PNG, JPEG
            for fname, payload, mime in (
                ("fake.pdf", b"not-a-pdf", "application/pdf"),
                ("fake.png", b"not-a-png", "image/png"),
                ("fake.jpg", b"not-a-jpg", "image/jpeg"),
            ):
                with self.subTest(fname=fname):
                    r = await self.client.post("/api/documents", files={"file": (fname, payload, mime)})
                    self.assertEqual(r.status_code, 422)

            # Encrypted PDF
            r = await self.client.post("/api/documents", files={"file": ("secret.pdf", make_pdf(1, encrypted=True), "application/pdf")})
            self.assertEqual(r.status_code, 422)

            # > 5 PDF pages
            r = await self.client.post("/api/documents", files={"file": ("long.pdf", make_pdf(6), "application/pdf")})
            self.assertEqual(r.status_code, 422)
            self.assertIn("5 pages", r.json()["detail"])

            # > max bytes (patch max bytes small for fast test)
            with patch.object(settings, "sarvam_doc_max_bytes", 16):
                r = await self.client.post("/api/documents", files={"file": ("big.png", make_png(), "image/png")})
                self.assertEqual(r.status_code, 413)

            provider.assert_not_called()

    async def test_async_parse_polling_orders_blocks_and_never_logs_filename_content_or_key(self):
        secret_filename = "PRIVATE_STUDENT_ESSAY_991.pdf"
        secret_text = "PRIVATE_DOCUMENT_CONTENT_442."
        calls = []

        def handler(request):
            calls.append((request.method, str(request.url)))
            self.assertEqual(request.headers["api-subscription-key"], TEST_KEY)
            if request.url.path.endswith("/parse"):
                body_text = request.content.decode("latin-1", errors="ignore")
                self.assertNotIn(secret_filename, body_text)
                self.assertIn("document.pdf", body_text)
                return httpx.Response(200, json={"job_id": "job_doc_1234", "status": "pending", "run_id": "run_1"})
            if request.url.path.endswith("/status"):
                status_calls = sum(1 for _, u in calls if u.endswith("/status"))
                state = "running" if status_calls == 1 else "completed"
                return httpx.Response(200, json={"job_id": "job_doc_1234", "status": state})
            if request.url.path.endswith("/results"):
                return httpx.Response(200, json=sample_results([(1, 2, secret_text), (1, 1, "Intro.")]))
            raise AssertionError(f"Unexpected URL: {request.url}")

        with self.assertLogs("talvy.document_ai", level="INFO") as logs, self._provider(handler):
            response = await self.client.post(
                "/api/documents",
                files={"file": (secret_filename, make_pdf(1), "application/pdf")},
            )

        self.assertEqual(response.status_code, 200, response.text)
        body = response.json()
        self.assertNotEqual(body["job_id"], "job_doc_1234")
        self.assertNotIn("job_doc_1234", body["job_id"])
        self.assertEqual(body["status"], "completed")
        self.assertEqual(body["page_count"], 1)
        self.assertEqual(body["extracted_text"], f"Intro.\n\n{secret_text}")
        self.assertEqual(body["segments"], [f"Intro.\n\n{secret_text}"])
        self.assertEqual(
            calls,
            [
                ("POST", f"{DOC_AI_BASE_URL}/parse"),
                ("GET", f"{DOC_AI_BASE_URL}/job_doc_1234/status"),
                ("GET", f"{DOC_AI_BASE_URL}/job_doc_1234/status"),
                ("GET", f"{DOC_AI_BASE_URL}/job_doc_1234/results"),
            ],
        )
        log_output = "\n".join(logs.output)
        self.assertIn("event=document_ai_succeeded", log_output)
        self.assertIn("provider=document_ai", log_output)
        self.assertNotIn(TEST_KEY, log_output)
        self.assertNotIn(secret_filename, log_output)
        self.assertNotIn(secret_text, log_output)

    async def test_supports_jpg_and_png_and_splits_long_text_into_tutor_segments(self):
        long_para_1 = "Sentence one. " * 100  # 1400 chars
        long_para_2 = "Sentence two. " * 100  # 1400 chars

        def handler(request):
            if request.url.path.endswith("/parse"):
                return httpx.Response(200, json={"job_id": "job_img_5678", "status": "completed"})
            return httpx.Response(200, json=sample_results([(1, 1, long_para_1), (1, 2, long_para_2)]))

        for fname, payload, mime in (("page.jpg", make_jpeg(), "image/jpeg"), ("page.png", make_png(), "image/png")):
            with self.subTest(fname=fname), self._provider(handler):
                response = await self.client.post("/api/documents", files={"file": (fname, payload, mime)})
            self.assertEqual(response.status_code, 200)
            segments = response.json()["segments"]
            self.assertEqual(len(segments), 2)
            self.assertTrue(all(len(seg) <= 2000 for seg in segments))

    async def test_job_failed_rejected_and_empty_extraction_map_safely(self):
        for terminal, expected in (("failed", 502), ("rejected", 422)):
            def handler(request):
                if request.url.path.endswith("/parse"):
                    return httpx.Response(200, json={"job_id": "job_fail_1", "status": "pending"})
                return httpx.Response(200, json={"job_id": "job_fail_1", "status": terminal})

            with self.subTest(terminal=terminal), self._provider(handler):
                r = await self.client.post("/api/documents", files={"file": ("doc.pdf", make_pdf(), "application/pdf")})
            self.assertEqual(r.status_code, expected)

        def empty_handler(request):
            if request.url.path.endswith("/parse"):
                return httpx.Response(200, json={"job_id": "job_empty_1", "status": "completed"})
            return httpx.Response(200, json={"job_id": "job_empty_1", "status": "completed", "documents": [{"pages": []}]})

        with self._provider(empty_handler):
            r = await self.client.post("/api/documents", files={"file": ("doc.pdf", make_pdf(), "application/pdf")})
        self.assertEqual(r.status_code, 422)

    async def test_parse_job_submission_never_retries_to_prevent_duplicate_paid_jobs(self):
        for failure in (
            lambda req: httpx.Response(503, text=TEST_KEY),
            lambda req: httpx.Response(502, text=TEST_KEY),
            lambda req: (_ for _ in ()).throw(httpx.ConnectTimeout(TEST_KEY)),
            lambda req: (_ for _ in ()).throw(httpx.ConnectError(TEST_KEY)),
        ):
            calls = []

            def handler(request):
                calls.append(request)
                return failure(request)

            with patch("app.core.http.TRANSIENT_BACKOFF_SECONDS", 0.001), self._provider(handler):
                r = await self.client.post("/api/documents", files={"file": ("doc.pdf", make_pdf(), "application/pdf")})
            self.assertEqual(len(calls), 1)
            self.assertIn(r.status_code, {502, 504})

    async def test_get_document_job_status_endpoint_and_transient_retry(self):
        calls = []
        valid_handle = seal_job_handle("job_poll_99", SecretStr(TEST_KEY))

        def handler(request):
            calls.append(request.url.path)
            if len(calls) == 1:
                return httpx.Response(503, text=TEST_KEY)
            if request.url.path.endswith("/status"):
                return httpx.Response(200, json={"job_id": "job_poll_99", "status": "completed"})
            return httpx.Response(200, json=sample_results([(1, 1, "Extracted paragraph.")]))

        with patch("app.core.http.TRANSIENT_BACKOFF_SECONDS", 0.001), self._provider(handler):
            r = await self.client.get(f"/api/documents/{valid_handle}")

        self.assertEqual(r.status_code, 200)
        self.assertEqual(r.json()["job_id"], valid_handle)
        self.assertEqual(r.json()["status"], "completed")
        self.assertEqual(r.json()["extracted_text"], "Extracted paragraph.")
        self.assertEqual(len(calls), 3)

    async def test_forged_modified_and_expired_job_handles_are_rejected_without_calling_provider(self):
        valid_handle = seal_job_handle("job_secret_1", SecretStr(TEST_KEY))
        tampered_sig = valid_handle[:-1] + ("A" if valid_handle[-1] != "A" else "B")
        expired_handle = seal_job_handle("job_secret_1", SecretStr(TEST_KEY), ttl_seconds=-10)

        with patch("app.services.document_ai.httpx.AsyncClient") as provider:
            for bad_handle in ("job_secret_1", "forged.handle", tampered_sig, expired_handle):
                with self.subTest(bad_handle=bad_handle):
                    r = await self.client.get(f"/api/documents/{bad_handle}")
                    self.assertEqual(r.status_code, 403)
            provider.assert_not_called()

    async def test_429_and_read_timeout_never_retry(self):
        calls = []

        def rate_limited(request):
            calls.append(request)
            return httpx.Response(429, text=TEST_KEY)

        with self._provider(rate_limited):
            r = await self.client.post("/api/documents", files={"file": ("doc.pdf", make_pdf(), "application/pdf")})
        self.assertEqual(r.status_code, 429)
        self.assertEqual(len(calls), 1)

        calls.clear()

        def read_timeout(request):
            calls.append(request)
            raise httpx.ReadTimeout(TEST_KEY)

        with self._provider(read_timeout):
            r = await self.client.post("/api/documents", files={"file": ("doc.pdf", make_pdf(), "application/pdf")})
        self.assertEqual(r.status_code, 504)
        self.assertEqual(len(calls), 1)


if __name__ == "__main__":
    unittest.main()
