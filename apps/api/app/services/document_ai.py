"""Backend-only client for Sarvam Document AI (/doc-ai/v1).

Official contract: https://docs.sarvam.ai/
Never log document content, filenames, API keys, or raw provider bodies.
"""

import asyncio
import base64
from contextlib import nullcontext
import hashlib
import hmac
import logging
import os
import re
from time import monotonic, time

import httpx
from pydantic import SecretStr

from app.core.http import (
    _REAL_ASYNC_CLIENT,
    current_operation_id,
    request_with_transient_retry,
    status_category,
    timeout_category,
)
from app.schemas.documents import DocumentJobStatusResponse, DocumentParseResponse
from app.schemas.tutor import MAX_LEARNER_TEXT

DOC_AI_BASE_URL = "https://api.sarvam.ai/doc-ai/v1/job"
PROVIDER_NAME = "document_ai"
TERMINAL_JOB_STATUSES = frozenset({"completed", "partially_completed", "failed", "rejected"})
POLL_INTERVAL_SECONDS = 1.0
JOB_HANDLE_TTL_SECONDS = 900
_JOB_ID_RE = re.compile(r"^[A-Za-z0-9_-]{4,128}$")
_PROCESS_FALLBACK_SECRET = os.urandom(32)
logger = logging.getLogger("talvy.document_ai")


def _signing_key(api_key: SecretStr | None) -> bytes:
    raw = api_key.get_secret_value().strip() if api_key is not None else ""
    seed = raw.encode("utf-8") if raw else _PROCESS_FALLBACK_SECRET
    return hashlib.sha256(b"talvy-doc-job-v1:" + seed).digest()


def seal_job_handle(raw_job_id: str, api_key: SecretStr | None, *, ttl_seconds: int = JOB_HANDLE_TTL_SECONDS, now: float | None = None) -> str:
    """Create an expiring, HMAC-signed opaque handle so raw provider job IDs are never exposed."""
    expires_at = int((time() if now is None else now) + ttl_seconds)
    payload = f"{raw_job_id}:{expires_at}".encode("utf-8")
    payload_b64 = base64.urlsafe_b64encode(payload).decode("ascii").rstrip("=")
    sig = hmac.new(_signing_key(api_key), payload_b64.encode("ascii"), hashlib.sha256).digest()
    sig_b64 = base64.urlsafe_b64encode(sig).decode("ascii").rstrip("=")
    return f"{payload_b64}.{sig_b64}"


def unseal_job_handle(handle: str, api_key: SecretStr | None, *, now: float | None = None) -> str:
    """Verify and unwrap an opaque job handle; never accepts arbitrary provider job IDs."""
    if not handle or "." not in handle or len(handle) > 512:
        raise DocumentAIError(403, "Invalid or expired document job handle.")
    payload_b64, sig_b64 = handle.split(".", 1)
    if not payload_b64 or not sig_b64:
        raise DocumentAIError(403, "Invalid or expired document job handle.")
    expected_sig = hmac.new(_signing_key(api_key), payload_b64.encode("ascii"), hashlib.sha256).digest()
    expected_b64 = base64.urlsafe_b64encode(expected_sig).decode("ascii").rstrip("=")
    if not hmac.compare_digest(sig_b64, expected_b64):
        raise DocumentAIError(403, "Invalid or expired document job handle.")
    try:
        padded = payload_b64 + "=" * (-len(payload_b64) % 4)
        decoded = base64.urlsafe_b64decode(padded.encode("ascii")).decode("utf-8")
        raw_job_id, exp_str = decoded.rsplit(":", 1)
        expires_at = int(exp_str)
    except (ValueError, UnicodeDecodeError):
        raise DocumentAIError(403, "Invalid or expired document job handle.") from None
    if not _JOB_ID_RE.fullmatch(raw_job_id):
        raise DocumentAIError(403, "Invalid or expired document job handle.")
    current_time = time() if now is None else now
    if expires_at < current_time:
        raise DocumentAIError(403, "This document job handle has expired. Upload the document again.")
    return raw_job_id


class DocumentAIError(Exception):
    """A safe, application-owned error; never includes document contents or provider keys."""

    def __init__(self, status_code: int, detail: str):
        super().__init__(detail)
        self.status_code = status_code
        self.detail = detail


def _split_segments(text: str, max_chars: int = MAX_LEARNER_TEXT) -> list[str]:
    """Split extracted English text into tutor-sized chunks (<= MAX_LEARNER_TEXT)."""
    paragraphs = [part.strip() for part in re.split(r"\n{2,}", text) if part.strip()]
    if not paragraphs:
        return []
    segments: list[str] = []
    current = ""
    for para in paragraphs:
        if len(para) > max_chars:
            if current:
                segments.append(current)
                current = ""
            # Split oversized paragraphs on sentence boundaries, then hard-wrap if needed.
            sentences = re.split(r"(?<=[.!?])\s+", para)
            buf = ""
            for sentence in sentences:
                if len(sentence) > max_chars:
                    if buf:
                        segments.append(buf)
                        buf = ""
                    for idx in range(0, len(sentence), max_chars):
                        segments.append(sentence[idx:idx + max_chars].strip())
                elif not buf:
                    buf = sentence
                elif len(buf) + 1 + len(sentence) <= max_chars:
                    buf = f"{buf} {sentence}"
                else:
                    segments.append(buf)
                    buf = sentence
            if buf:
                segments.append(buf)
        elif not current:
            current = para
        elif len(current) + 2 + len(para) <= max_chars:
            current = f"{current}\n\n{para}"
        else:
            segments.append(current)
            current = para
    if current:
        segments.append(current)
    return [seg for seg in segments if seg]


def _extract_text_from_results(payload: dict) -> tuple[str, int]:
    """Extract ordered English text blocks and page count from /doc-ai/v1/job/{id}/results."""
    documents = payload.get("documents")
    if not isinstance(documents, list) or not documents:
        raise ValueError("Missing documents in Document AI results")
    blocks_text: list[str] = []
    total_pages = 0
    for doc in documents:
        if not isinstance(doc, dict):
            continue
        pages = doc.get("pages")
        if isinstance(pages, list):
            total_pages += len(pages)
            ordered_pages = sorted(
                (p for p in pages if isinstance(p, dict)),
                key=lambda p: p.get("page_num", 0) if isinstance(p.get("page_num"), int) else 0,
            )
            for page in ordered_pages:
                blocks = page.get("blocks")
                if not isinstance(blocks, list):
                    continue
                ordered_blocks = sorted(
                    (b for b in blocks if isinstance(b, dict)),
                    key=lambda b: b.get("reading_order", 0) if isinstance(b.get("reading_order"), int) else 0,
                )
                for block in ordered_blocks:
                    raw = block.get("text")
                    if isinstance(raw, str) and raw.strip():
                        blocks_text.append(raw.strip())
    usage = payload.get("usage")
    if total_pages == 0 and isinstance(usage, dict) and isinstance(usage.get("pages_total"), int):
        total_pages = usage["pages_total"]
    combined = "\n\n".join(blocks_text).strip()
    if not combined:
        raise ValueError("No readable English text found in document")
    return combined, max(total_pages, 1)


class DocumentAIService:
    def __init__(
        self,
        api_key: SecretStr | None,
        timeout_seconds: float = 60,
        http_client: httpx.AsyncClient | None = None,
        poll_interval_seconds: float = POLL_INTERVAL_SECONDS,
    ):
        self._api_key = api_key
        self._timeout_seconds = timeout_seconds
        self._http_client = http_client
        self._poll_interval_seconds = poll_interval_seconds

    def _client_context(self):
        use_shared = httpx.AsyncClient is _REAL_ASYNC_CLIENT and self._http_client is not None
        if use_shared:
            return nullcontext(self._http_client), True
        return (
            httpx.AsyncClient(
                timeout=httpx.Timeout(self._timeout_seconds, connect=min(5, self._timeout_seconds)),
                follow_redirects=False,
            ),
            False,
        )

    async def _call(
        self,
        client: httpx.AsyncClient,
        method: str,
        url: str,
        *,
        operation_id: str,
        started: float,
        use_shared: bool,
        can_retry: bool = True,
        **kwargs,
    ) -> tuple[dict, int, int, int]:
        request_timeout = httpx.Timeout(self._timeout_seconds, connect=min(5, self._timeout_seconds))
        response, provider_ms, retry_count = await request_with_transient_retry(
            client,
            method,
            url,
            provider=PROVIDER_NAME,
            operation_id=operation_id,
            logger=logger,
            started=started,
            can_retry=can_retry,
            headers={"api-subscription-key": self._api_key.get_secret_value()},  # type: ignore[union-attr]
            **kwargs,
            **(dict(timeout=request_timeout) if use_shared else {}),
        )
        total_ms = int((monotonic() - started) * 1000)
        if not 200 <= response.status_code < 300:
            logger.warning(
                "event=document_ai_provider_error operation=%s provider=%s status=%d provider_ms=%d total_ms=%d retry_count=%d failure_category=%s",
                operation_id, PROVIDER_NAME, response.status_code, provider_ms, total_ms, retry_count, status_category(response.status_code),
            )
            if response.status_code in {401, 403}:
                raise DocumentAIError(502, "Document AI authentication failed. Check the backend SARVAM_API_KEY.")
            if response.status_code == 429:
                raise DocumentAIError(429, "Document AI is receiving too many requests. Please wait and try again.")
            if response.status_code == 413:
                raise DocumentAIError(413, "Document is too large for Document AI. Upload a smaller file.")
            if response.status_code in {400, 415, 422}:
                raise DocumentAIError(400, "Document AI could not read this file. Upload a valid PDF, JPG, or PNG.")
            raise DocumentAIError(502, "Document AI could not process this file. Please try again later.")
        try:
            data = response.json()
            if not isinstance(data, dict):
                raise ValueError
            return data, response.status_code, provider_ms, retry_count
        except ValueError:
            logger.warning(
                "event=document_ai_invalid_response operation=%s provider=%s status=%d provider_ms=%d total_ms=%d retry_count=%d failure_category=invalid_response",
                operation_id, PROVIDER_NAME, response.status_code, provider_ms, total_ms, retry_count,
            )
            raise DocumentAIError(502, "Document AI returned an unreadable response. Please try again.") from None

    async def parse_document(self, content: bytes, extension: str, content_type: str) -> DocumentParseResponse:
        started = monotonic()
        operation_id = current_operation_id()
        if self._api_key is None or not self._api_key.get_secret_value().strip():
            logger.warning(
                "event=document_ai_not_configured operation=%s provider=%s status=none provider_ms=0 total_ms=%d retry_count=0 failure_category=not_configured",
                operation_id, PROVIDER_NAME, int((monotonic() - started) * 1000),
            )
            raise DocumentAIError(503, "Document AI is not configured. Set SARVAM_API_KEY in the backend .env file.")

        client_cm, use_shared = self._client_context()
        total_retries = 0
        try:
            async with asyncio.timeout(self._timeout_seconds):
                async with client_cm as client:
                    submit_data, _, _, retries = await self._call(
                        client,
                        "POST",
                        f"{DOC_AI_BASE_URL}/parse",
                        operation_id=operation_id,
                        started=started,
                        use_shared=use_shared,
                        can_retry=False,
                        data={"language": "en-IN", "output_format": "json"},
                        # Use a fixed basename rather than forwarding user filenames.
                        files={"file": (f"document{extension}", content, content_type)},
                    )
                    total_retries += retries
                    job_id = submit_data.get("job_id")
                    if not isinstance(job_id, str) or not _JOB_ID_RE.fullmatch(job_id):
                        raise DocumentAIError(502, "Document AI did not return a valid job identifier.")

                    status_value = str(submit_data.get("status", "pending")).lower()
                    while status_value not in TERMINAL_JOB_STATUSES:
                        await asyncio.sleep(self._poll_interval_seconds)
                        status_data, _, _, retries = await self._call(
                            client,
                            "GET",
                            f"{DOC_AI_BASE_URL}/{job_id}/status",
                            operation_id=operation_id,
                            started=started,
                            use_shared=use_shared,
                            can_retry=(total_retries == 0),
                        )
                        total_retries += retries
                        status_value = str(status_data.get("status", "")).lower()
                        if not status_value:
                            raise DocumentAIError(502, "Document AI returned an invalid job status.")

                    if status_value in {"failed", "rejected"}:
                        logger.warning(
                            "event=document_ai_job_failed operation=%s provider=%s status=200 job_status=%s total_ms=%d retry_count=%d failure_category=job_%s",
                            operation_id, PROVIDER_NAME, status_value, int((monotonic() - started) * 1000), total_retries, status_value,
                        )
                        if status_value == "rejected":
                            raise DocumentAIError(422, "Document AI rejected this file. Check the file format and try again.")
                        raise DocumentAIError(502, "Document AI failed to process this document. Please try again.")

                    results_data, status_code, provider_ms, retries = await self._call(
                        client,
                        "GET",
                        f"{DOC_AI_BASE_URL}/{job_id}/results",
                        operation_id=operation_id,
                        started=started,
                        use_shared=use_shared,
                        can_retry=(total_retries == 0),
                    )
                    total_retries += retries
        except (httpx.TimeoutException, TimeoutError) as error:
            logger.warning(
                "event=document_ai_timeout operation=%s provider=%s status=none provider_ms=0 total_ms=%d retry_count=%d failure_category=%s",
                operation_id, PROVIDER_NAME, int((monotonic() - started) * 1000), total_retries, timeout_category(error),
            )
            raise DocumentAIError(504, "Document processing timed out. Try a smaller file or fewer pages.") from None
        except httpx.RequestError:
            logger.warning(
                "event=document_ai_network_error operation=%s provider=%s status=none provider_ms=0 total_ms=%d retry_count=%d failure_category=network_error",
                operation_id, PROVIDER_NAME, int((monotonic() - started) * 1000), total_retries,
            )
            raise DocumentAIError(502, "Could not reach Document AI. Please try again later.") from None

        try:
            extracted_text, page_count = _extract_text_from_results(results_data)
            segments = _split_segments(extracted_text)
            if not segments:
                raise ValueError("Empty extracted text")
        except ValueError:
            logger.warning(
                "event=document_ai_empty_results operation=%s provider=%s status=%d provider_ms=%d total_ms=%d retry_count=%d failure_category=empty_extraction",
                operation_id, PROVIDER_NAME, status_code, provider_ms, int((monotonic() - started) * 1000), total_retries,
            )
            raise DocumentAIError(422, "No readable English text was found in this document.") from None

        total_ms = int((monotonic() - started) * 1000)
        logger.info(
            "event=document_ai_succeeded operation=%s provider=%s status=%d page_count=%d provider_ms=%d total_ms=%d retry_count=%d failure_category=none",
            operation_id, PROVIDER_NAME, status_code, page_count, provider_ms, total_ms, total_retries,
        )
        return DocumentParseResponse(
            job_id=seal_job_handle(job_id, self._api_key),
            status="partially_completed" if status_value == "partially_completed" else "completed",
            page_count=page_count,
            extracted_text=extracted_text,
            segments=segments,
        )

    async def get_job_status(self, job_handle: str) -> DocumentJobStatusResponse:
        raw_job_id = unseal_job_handle(job_handle, self._api_key)
        started = monotonic()
        operation_id = current_operation_id()
        if self._api_key is None or not self._api_key.get_secret_value().strip():
            raise DocumentAIError(503, "Document AI is not configured. Set SARVAM_API_KEY in the backend .env file.")

        client_cm, use_shared = self._client_context()
        total_retries = 0
        try:
            async with asyncio.timeout(self._timeout_seconds):
                async with client_cm as client:
                    status_data, _, _, retries = await self._call(
                        client,
                        "GET",
                        f"{DOC_AI_BASE_URL}/{raw_job_id}/status",
                        operation_id=operation_id,
                        started=started,
                        use_shared=use_shared,
                    )
                    total_retries += retries
                    status_value = str(status_data.get("status", "")).lower()
                    if status_value not in {"pending", "running", *TERMINAL_JOB_STATUSES}:
                        raise DocumentAIError(502, "Document AI returned an unknown job status.")

                    if status_value in {"completed", "partially_completed"}:
                        results_data, _, _, retries = await self._call(
                            client,
                            "GET",
                            f"{DOC_AI_BASE_URL}/{raw_job_id}/results",
                            operation_id=operation_id,
                            started=started,
                            use_shared=use_shared,
                            can_retry=(total_retries == 0),
                        )
                        extracted_text, page_count = _extract_text_from_results(results_data)
                        return DocumentJobStatusResponse(
                            job_id=job_handle,
                            status=status_value,  # type: ignore[arg-type]
                            page_count=page_count,
                            extracted_text=extracted_text,
                            segments=_split_segments(extracted_text),
                        )
                    return DocumentJobStatusResponse(job_id=job_handle, status=status_value)  # type: ignore[arg-type]
        except (httpx.TimeoutException, TimeoutError):
            raise DocumentAIError(504, "Document status check timed out. Please try again.") from None
        except httpx.RequestError:
            raise DocumentAIError(502, "Could not reach Document AI. Please try again later.") from None
