from __future__ import annotations

import logging
import re
from typing import Any

import httpx

from app.core.config import Settings
from app.core.task_config import (
    NonRetryableTaskError,
    RetryableTaskError,
    sanitize_error_message,
    sanitize_result_metadata,
)

logger = logging.getLogger("buzzflow.activepieces")

_FLOW_ID_RE = re.compile(r"^[A-Za-z0-9][A-Za-z0-9_-]{2,119}$")


def is_valid_flow_id(flow_id: str | None) -> bool:
    return bool(flow_id and _FLOW_ID_RE.match(flow_id.strip()))


class ActivePiecesAdapter:
    """
    HTTP adapter for triggering configured ActivePieces flows via webhooks.

    - Environment-configured only (zero hardcoded URLs or API keys).
    - Strict timeouts and minimal sanitized JSON payloads.
    - Classifies 401/403/4xx as non-retryable and 429/5xx/timeouts as retryable.
    - Never logs API keys, authorization headers, or full credentialed URLs.
    """

    def __init__(
        self,
        settings: Settings,
        *,
        client: httpx.Client | None = None,
    ) -> None:
        self._base_url = settings.activepieces_base_url.rstrip("/")
        self._webhook_base_url = settings.activepieces_webhook_base_url.rstrip("/")
        self._api_key = settings.activepieces_api_key
        self._timeout_seconds = max(1.0, min(60.0, float(settings.activepieces_timeout_seconds)))
        self._client = client

    @property
    def is_configured(self) -> bool:
        return bool(self._webhook_base_url or self._base_url)

    def _build_trigger_url(self, flow_id: str) -> str:
        clean_id = flow_id.strip()
        if not is_valid_flow_id(clean_id):
            raise NonRetryableTaskError(
                "Invalid ActivePieces flow identifier format.",
                error_code="InvalidFlowId",
            )
        if self._webhook_base_url:
            return f"{self._webhook_base_url}/{clean_id}"
        if self._base_url:
            return f"{self._base_url}/api/v1/webhooks/{clean_id}"
        raise NonRetryableTaskError(
            "ActivePieces is not configured on this server.",
            error_code="ActivePiecesUnconfigured",
        )

    def trigger_flow(
        self,
        *,
        flow_id: str,
        workflow_id: str,
        event_id: str | None,
        event_type: str,
        occurred_at: str,
        payload: dict[str, Any] | None = None,
    ) -> dict[str, Any]:
        """
        Send a validated, minimal JSON payload to an ActivePieces flow webhook.
        Raises RetryableTaskError on transient failures and NonRetryableTaskError
        on permanent auth/validation/configuration errors.
        """
        url = self._build_trigger_url(flow_id)
        safe_payload = sanitize_result_metadata(payload) or {}
        body = {
            "source": "buzzflow",
            "workflow_id": workflow_id,
            "event_id": event_id,
            "event_type": event_type,
            "occurred_at": occurred_at,
            "payload": safe_payload,
        }
        headers = {
            "Content-Type": "application/json",
            "Accept": "application/json",
            "X-BuzzFlow-Event": event_type,
        }
        if event_id:
            headers["X-BuzzFlow-Event-Id"] = event_id
        if self._api_key:
            headers["Authorization"] = f"Bearer {self._api_key}"

        timeout = httpx.Timeout(
            connect=min(5.0, self._timeout_seconds),
            read=self._timeout_seconds,
            write=self._timeout_seconds,
            pool=min(5.0, self._timeout_seconds),
        )

        owns_client = self._client is None
        client = self._client or httpx.Client(timeout=timeout, follow_redirects=False)
        try:
            response = client.post(url, json=body, headers=headers, timeout=timeout)
        except (httpx.TimeoutException, httpx.ConnectError, httpx.NetworkError) as exc:
            logger.warning(
                "ActivePieces request failed for workflow=%s (%s).",
                workflow_id,
                type(exc).__name__,
            )
            raise RetryableTaskError(
                f"ActivePieces request timed out or failed to connect ({type(exc).__name__}).",
                error_code="ActivePiecesNetworkError",
            ) from exc
        except httpx.HTTPError as exc:
            logger.warning(
                "ActivePieces HTTP error for workflow=%s (%s).",
                workflow_id,
                type(exc).__name__,
            )
            raise NonRetryableTaskError(
                sanitize_error_message(exc),
                error_code="ActivePiecesClientError",
            ) from exc
        finally:
            if owns_client:
                client.close()

        status = response.status_code
        if 200 <= status < 300:
            parsed: dict[str, Any] = {}
            ctype = response.headers.get("content-type", "")
            if "application/json" in ctype.lower() and response.content:
                try:
                    raw_json = response.json()
                    if isinstance(raw_json, dict):
                        parsed = sanitize_result_metadata(raw_json) or {}
                except Exception:
                    raise NonRetryableTaskError(
                        "ActivePieces returned malformed JSON response.",
                        error_code="InvalidWebhookResponse",
                    )
            logger.info(
                "ActivePieces flow triggered for workflow=%s (status=%s).",
                workflow_id,
                status,
            )
            return {
                "http_status": status,
                "flow_id": flow_id.strip(),
                "response_meta": parsed,
            }

        if status in {401, 403}:
            logger.error(
                "ActivePieces authentication failed for workflow=%s (status=%s).",
                workflow_id,
                status,
            )
            raise NonRetryableTaskError(
                f"ActivePieces rejected credentials (HTTP {status}).",
                error_code="ActivePiecesAuthError",
            )
        if status == 429 or status >= 500:
            logger.warning(
                "ActivePieces transient error for workflow=%s (status=%s).",
                workflow_id,
                status,
            )
            raise RetryableTaskError(
                f"ActivePieces returned transient HTTP {status}.",
                error_code=f"ActivePiecesHTTP{status}",
            )
        raise NonRetryableTaskError(
            f"ActivePieces rejected webhook request (HTTP {status}).",
            error_code=f"ActivePiecesHTTP{status}",
        )
