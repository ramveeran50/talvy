"""Shared HTTPX client lifecycle, request ID propagation, and bounded transient retry."""

import asyncio
import logging
from contextvars import ContextVar
from time import monotonic
from typing import Any
from uuid import uuid4

import httpx

TRANSIENT_HTTP_STATUSES = frozenset({502, 503, 504})
TRANSIENT_BACKOFF_SECONDS = 0.25
_REAL_ASYNC_CLIENT = httpx.AsyncClient
request_id_var: ContextVar[str | None] = ContextVar("talvy_request_id", default=None)


def current_operation_id() -> str:
    return request_id_var.get() or uuid4().hex


def create_shared_client() -> httpx.AsyncClient:
    return httpx.AsyncClient(
        timeout=httpx.Timeout(45.0, connect=5.0),
        follow_redirects=False,
        limits=httpx.Limits(max_connections=50, max_keepalive_connections=20),
    )


def timeout_category(error: BaseException) -> str:
    for cls, label in (
        (httpx.ConnectTimeout, "connect_timeout"),
        (httpx.ReadTimeout, "read_timeout"),
        (httpx.WriteTimeout, "write_timeout"),
        (httpx.PoolTimeout, "pool_timeout"),
    ):
        if isinstance(error, cls):
            return label
    return "total_timeout"


def status_category(status_code: int) -> str:
    if status_code == 429:
        return "rate_limit"
    if status_code in {401, 403}:
        return "auth_error"
    if status_code in TRANSIENT_HTTP_STATUSES:
        return "provider_5xx"
    if 500 <= status_code < 600:
        return "provider_5xx"
    return "provider_4xx"


async def request_with_transient_retry(
    client: httpx.AsyncClient,
    method: str,
    url: str,
    *,
    provider: str,
    operation_id: str,
    logger: logging.Logger,
    started: float,
    can_retry: bool = True,
    backoff_seconds: float | None = None,
    **kwargs: Any,
) -> tuple[httpx.Response, int, int]:
    """Execute one HTTP request with at most ONE retry for ConnectTimeout, ConnectError, or HTTP 502/503/504."""
    retry_count = 0
    delay = TRANSIENT_BACKOFF_SECONDS if backoff_seconds is None else backoff_seconds
    while True:
        call_started = monotonic()
        try:
            if method == "POST":
                response = await client.post(url, **kwargs)
            elif method == "GET":
                response = await client.get(url, **kwargs)
            else:
                response = await client.request(method, url, **kwargs)
            provider_ms = int((monotonic() - call_started) * 1000)
        except (httpx.ConnectTimeout, httpx.ConnectError) as error:
            provider_ms = int((monotonic() - call_started) * 1000)
            if not can_retry or retry_count >= 1:
                setattr(error, "_retry_count", retry_count)
                raise
            retry_count += 1
            failure_category = "connect_timeout" if isinstance(error, httpx.ConnectTimeout) else "connect_error"
            logger.warning(
                "event=provider_transient_retry operation=%s provider=%s status=none provider_ms=%d total_ms=%d retry_count=%d failure_category=%s",
                operation_id, provider, provider_ms, int((monotonic() - started) * 1000), retry_count, failure_category,
            )
            await asyncio.sleep(delay)
            continue

        if response.status_code in TRANSIENT_HTTP_STATUSES and can_retry and retry_count < 1:
            retry_count += 1
            logger.warning(
                "event=provider_transient_retry operation=%s provider=%s status=%d provider_ms=%d total_ms=%d retry_count=%d failure_category=provider_5xx",
                operation_id, provider, response.status_code, provider_ms, int((monotonic() - started) * 1000), retry_count,
            )
            await asyncio.sleep(delay)
            continue

        return response, provider_ms, retry_count


async def post_with_transient_retry(
    client: httpx.AsyncClient,
    url: str,
    *,
    provider: str,
    operation_id: str,
    logger: logging.Logger,
    started: float,
    can_retry: bool = True,
    backoff_seconds: float | None = None,
    **kwargs: Any,
) -> tuple[httpx.Response, int, int]:
    """Execute one POST with at most ONE retry for ConnectTimeout, ConnectError, or HTTP 502/503/504."""
    return await request_with_transient_retry(
        client,
        "POST",
        url,
        provider=provider,
        operation_id=operation_id,
        logger=logger,
        started=started,
        can_retry=can_retry,
        backoff_seconds=backoff_seconds,
        **kwargs,
    )
