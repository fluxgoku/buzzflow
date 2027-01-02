from __future__ import annotations

import logging
from typing import Any

import httpx

from app.core.config import Settings
from app.core.task_config import (
    NonRetryableTaskError,
    RetryableTaskError,
    sanitize_error_message,
)

logger = logging.getLogger("buzzflow.anthropic")


class AiUnavailableError(RuntimeError):
    """Raised when AI is disabled or ANTHROPIC_API_KEY is not configured."""


class AnthropicClient:
    """
    Minimal server-side Anthropic Claude Messages API client reusing `httpx`.

    - Never exposes ANTHROPIC_API_KEY to browsers or logs.
    - Enforces explicit timeouts and disables redirects.
    - Classifies 401/403/4xx as non-retryable and 429/5xx/timeouts as retryable.
    - Injectable `httpx.Client` supports deterministic unit testing.
    """

    def __init__(
        self,
        settings: Settings,
        *,
        client: httpx.Client | None = None,
    ) -> None:
        self._enabled = bool(settings.ai_enabled)
        self._api_key = settings.anthropic_api_key
        self._base_url = settings.anthropic_base_url.rstrip("/")
        self._model = settings.anthropic_model
        self._version = settings.anthropic_api_version
        self._max_tokens = max(128, min(4096, int(settings.anthropic_max_tokens)))
        self._timeout_seconds = max(3.0, min(90.0, float(settings.anthropic_timeout_seconds)))
        self._client = client

    @property
    def is_enabled(self) -> bool:
        return self._enabled

    @property
    def is_configured(self) -> bool:
        return bool(self._enabled and self._api_key)

    @property
    def model(self) -> str:
        return self._model

    def generate_message(
        self,
        *,
        system_prompt: str,
        user_prompt: str,
        max_tokens: int | None = None,
    ) -> dict[str, Any]:
        if not self._enabled:
            raise AiUnavailableError("AI features are disabled on this server.")
        if not self._api_key:
            raise AiUnavailableError(
                "Anthropic Claude API key is not configured on this server."
            )

        url = f"{self._base_url}/v1/messages"
        payload = {
            "model": self._model,
            "max_tokens": max(128, min(4096, int(max_tokens or self._max_tokens))),
            "system": system_prompt,
            "messages": [{"role": "user", "content": user_prompt}],
        }
        headers = {
            "x-api-key": self._api_key,
            "anthropic-version": self._version,
            "content-type": "application/json",
            "accept": "application/json",
        }
        timeout = httpx.Timeout(
            connect=min(10.0, self._timeout_seconds),
            read=self._timeout_seconds,
            write=self._timeout_seconds,
            pool=min(5.0, self._timeout_seconds),
        )

        owns_client = self._client is None
        client = self._client or httpx.Client(timeout=timeout, follow_redirects=False)
        try:
            response = client.post(url, json=payload, headers=headers, timeout=timeout)
        except (httpx.TimeoutException, httpx.ConnectError, httpx.NetworkError) as exc:
            logger.warning("Anthropic API request failed (%s).", type(exc).__name__)
            raise RetryableTaskError(
                f"AI provider timed out or failed to connect ({type(exc).__name__}).",
                error_code="AnthropicNetworkError",
            ) from exc
        except httpx.HTTPError as exc:
            logger.warning("Anthropic HTTP error (%s).", type(exc).__name__)
            raise NonRetryableTaskError(
                sanitize_error_message(exc),
                error_code="AnthropicClientError",
            ) from exc
        finally:
            if owns_client:
                client.close()

        status = response.status_code
        if 200 <= status < 300:
            try:
                data = response.json()
            except Exception as exc:
                raise NonRetryableTaskError(
                    "AI provider returned malformed JSON.",
                    error_code="AnthropicMalformedResponse",
                ) from exc

            blocks = data.get("content") or []
            text_parts = [
                str(b.get("text", ""))
                for b in blocks
                if isinstance(b, dict) and b.get("type") == "text"
            ]
            output_text = "\n".join(part for part in text_parts if part).strip()
            if not output_text:
                raise NonRetryableTaskError(
                    "AI provider returned an empty response.",
                    error_code="AnthropicEmptyResponse",
                )

            usage = data.get("usage") if isinstance(data.get("usage"), dict) else {}
            return {
                "text": output_text,
                "model": str(data.get("model") or self._model),
                "input_tokens": max(0, int(usage.get("input_tokens") or 0)),
                "output_tokens": max(0, int(usage.get("output_tokens") or 0)),
            }

        if status in {401, 403}:
            logger.error("Anthropic authentication failed (status=%s).", status)
            raise NonRetryableTaskError(
                f"AI provider rejected API credentials (HTTP {status}).",
                error_code="AnthropicAuthError",
            )
        if status == 429 or status >= 500:
            logger.warning("Anthropic transient error (status=%s).", status)
            raise RetryableTaskError(
                f"AI provider returned transient HTTP {status}.",
                error_code=f"AnthropicHTTP{status}",
            )
        raise NonRetryableTaskError(
            f"AI provider rejected request (HTTP {status}).",
            error_code=f"AnthropicHTTP{status}",
        )
