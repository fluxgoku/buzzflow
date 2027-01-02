from __future__ import annotations

import json
import re
from typing import Any

from app.core.config import Settings

VALID_JOB_STATUSES: tuple[str, ...] = ("PENDING", "STARTED", "RETRY", "SUCCESS", "FAILURE")

# Strict identifier validation for task IDs (UUIDs, Celery IDs, safe alphanumeric tokens).
TASK_ID_PATTERN = re.compile(r"^[A-Za-z0-9][A-Za-z0-9_-]{7,63}$")

_SENSITIVE_KEY_FRAGMENTS = (
    "password",
    "passwd",
    "secret",
    "token",
    "otp",
    "api_key",
    "apikey",
    "authorization",
    "cookie",
    "credential",
    "private_key",
    "dsn",
    "redis_url",
    "broker_url",
)

_URL_WITH_CREDENTIALS_RE = re.compile(r"[a-zA-Z][a-zA-Z0-9+.-]*://[^\s]+")
_KV_SECRET_RE = re.compile(
    r"(?i)\b(password|passwd|secret|token|otp|api_key|apikey|authorization)\s*[=:]\s*[^\s,;]+"
)


class NonRetryableTaskError(Exception):
    """Permanent task failure (validation, authorization, bad payload) — never retry."""

    def __init__(self, message: str, *, error_code: str = "NonRetryableError") -> None:
        super().__init__(message)
        self.error_code = error_code


class RetryableTaskError(Exception):
    """Transient task failure eligible for bounded exponential backoff retry."""

    def __init__(self, message: str, *, error_code: str = "RetryableError") -> None:
        super().__init__(message)
        self.error_code = error_code


class BrokerUnavailableError(RuntimeError):
    """Raised when the Celery broker is unconfigured or unreachable."""


NON_RETRYABLE_EXCEPTIONS: tuple[type[BaseException], ...] = (
    NonRetryableTaskError,
    ValueError,
    TypeError,
    KeyError,
    PermissionError,
)

RETRYABLE_EXCEPTIONS: tuple[type[BaseException], ...] = (
    RetryableTaskError,
    ConnectionError,
    TimeoutError,
    OSError,
)


def is_valid_task_id(task_id: str) -> bool:
    return bool(task_id and TASK_ID_PATTERN.match(task_id))


def compute_backoff_delay(
    attempt: int,
    *,
    base_seconds: int = 2,
    max_seconds: int = 60,
) -> int:
    """
    Deterministic exponential backoff delay (seconds):
    attempt 0 -> base, attempt 1 -> 2*base, attempt 2 -> 4*base, capped at max_seconds.
    """
    safe_attempt = max(0, int(attempt))
    safe_base = max(1, int(base_seconds))
    safe_max = max(safe_base, int(max_seconds))
    delay = safe_base * (2 ** min(safe_attempt, 16))
    return min(safe_max, delay)


def is_retryable_exception(exc: BaseException) -> bool:
    """Classify permanent validation/auth errors as non-retryable."""
    if isinstance(exc, NON_RETRYABLE_EXCEPTIONS):
        return False
    if isinstance(exc, RETRYABLE_EXCEPTIONS):
        return True
    return False


def sanitize_error_message(exc_or_msg: BaseException | str, *, max_length: int = 400) -> str:
    """
    Convert an exception or string into a safe single-line message:
    - Never includes stack traces (takes first line only).
    - Redacts URLs (which could embed Redis/DB credentials) and secret key/value pairs.
    """
    raw = str(exc_or_msg).strip() if exc_or_msg else type(exc_or_msg).__name__
    first_line = raw.splitlines()[0] if raw else "Task execution failed."
    redacted = _URL_WITH_CREDENTIALS_RE.sub("[redacted-url]", first_line)
    redacted = _KV_SECRET_RE.sub(r"\1=[redacted]", redacted)
    redacted = redacted.strip() or "Task execution failed."
    return redacted[:max_length]


def sanitize_error_code(exc_or_msg: BaseException | str, override: str | None = None) -> str:
    if override:
        return re.sub(r"[^A-Za-z0-9_.-]", "", override)[:80] or "TaskError"
    if isinstance(exc_or_msg, NonRetryableTaskError):
        return exc_or_msg.error_code[:80]
    if isinstance(exc_or_msg, RetryableTaskError):
        return exc_or_msg.error_code[:80]
    if isinstance(exc_or_msg, BaseException):
        return type(exc_or_msg).__name__[:80]
    return "TaskError"


def _is_sensitive_key(key: str) -> bool:
    lowered = key.strip().lower()
    return any(fragment in lowered for fragment in _SENSITIVE_KEY_FRAGMENTS)


def _sanitize_value(value: Any, *, depth: int = 0) -> Any:
    if depth > 4:
        return "[truncated]"
    if value is None or isinstance(value, (bool, int, float)):
        return value
    if isinstance(value, str):
        cleaned = _URL_WITH_CREDENTIALS_RE.sub("[redacted-url]", value)
        cleaned = _KV_SECRET_RE.sub(r"\1=[redacted]", cleaned)
        return cleaned[:500]
    if isinstance(value, list):
        return [_sanitize_value(item, depth=depth + 1) for item in value[:50]]
    if isinstance(value, dict):
        result: dict[str, Any] = {}
        for k, v in list(value.items())[:50]:
            ks = str(k)
            if _is_sensitive_key(ks):
                continue
            result[ks[:80]] = _sanitize_value(v, depth=depth + 1)
        return result
    return str(value)[:200]


def sanitize_result_metadata(data: dict[str, Any] | None) -> dict[str, Any] | None:
    """Drop sensitive keys and coerce task result metadata to safe JSON."""
    if data is None:
        return None
    if not isinstance(data, dict):
        return {"value": _sanitize_value(data)}
    sanitized = _sanitize_value(data)
    # Guarantee strict JSON round-trip.
    return json.loads(json.dumps(sanitized))


def build_celery_config(settings: Settings) -> dict[str, Any]:
    """
    Build the hardened Celery configuration dictionary from BuzzFlow Settings.
    Uses JSON-only serialization, UTC timestamps, explicit timeouts, acks_late,
    and safe retry defaults.
    """
    socket_timeout = max(1.0, float(settings.redis_socket_timeout_seconds))
    connect_timeout = max(1.0, float(settings.celery_broker_connection_timeout_seconds))
    soft_limit = max(5, int(settings.celery_task_soft_time_limit_seconds))
    hard_limit = max(soft_limit + 5, int(settings.celery_task_time_limit_seconds))

    return {
        "task_serializer": "json",
        "result_serializer": "json",
        "accept_content": ["json"],
        "timezone": "UTC",
        "enable_utc": True,
        "task_track_started": True,
        "task_ignore_result": False,
        "task_default_queue": settings.celery_default_queue,
        "worker_prefetch_multiplier": max(1, int(settings.celery_worker_prefetch_multiplier)),
        "task_acks_late": bool(settings.celery_task_acks_late),
        "task_reject_on_worker_lost": bool(settings.celery_task_reject_on_worker_lost),
        "result_expires": max(60, int(settings.celery_result_expires_seconds)),
        "task_soft_time_limit": soft_limit,
        "task_time_limit": hard_limit,
        "broker_connection_retry": True,
        "broker_connection_retry_on_startup": bool(
            settings.celery_broker_connection_retry_on_startup
        ),
        "broker_connection_max_retries": max(0, int(settings.celery_broker_connection_max_retries)),
        "broker_transport_options": {
            "socket_timeout": socket_timeout,
            "socket_connect_timeout": connect_timeout,
            "visibility_timeout": max(hard_limit * 3, 300),
            "retry_on_timeout": True,
        },
        "result_backend_transport_options": {
            "socket_timeout": socket_timeout,
            "socket_connect_timeout": connect_timeout,
            "retry_on_timeout": True,
        },
        "worker_send_task_events": True,
        "task_send_sent_event": True,
        "worker_hijack_root_logger": False,
        "task_always_eager": bool(settings.celery_task_always_eager),
        "task_eager_propagates": False,
        "beat_schedule": {},
    }
