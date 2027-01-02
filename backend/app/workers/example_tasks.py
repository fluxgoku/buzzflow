from __future__ import annotations

from datetime import datetime, timezone
from typing import Any

from app.core.celery_app import celery_app
from app.core.task_config import (
    NonRetryableTaskError,
    RetryableTaskError,
    sanitize_result_metadata,
)


@celery_app.task(name="buzzflow.example.noop", bind=True)
def noop_task(
    self,
    *,
    workspace_id: str | None = None,
    label: str = "infrastructure-check",
    job_task_id: str | None = None,
) -> dict[str, Any]:
    """
    Minimal infrastructure example task. Returns safe result metadata only.
    Does not implement any automation, AI, reminder, or webhook business logic.
    """
    clean_label = str(label or "infrastructure-check").strip()[:80]
    return sanitize_result_metadata(
        {
            "ok": True,
            "label": clean_label,
            "workspace_scoped": bool(workspace_id),
            "completed_at": datetime.now(timezone.utc).isoformat(),
        }
    ) or {"ok": True}


@celery_app.task(name="buzzflow.example.echo_safe", bind=True)
def echo_safe_task(
    self,
    *,
    payload: dict[str, Any] | None = None,
    job_task_id: str | None = None,
) -> dict[str, Any]:
    """
    Demonstrates strict input validation (NonRetryableTaskError on invalid input)
    and automatic metadata sanitization before storing results.
    """
    if not isinstance(payload, dict):
        raise NonRetryableTaskError(
            "Payload must be a JSON object.", error_code="InvalidPayload"
        )
    if not payload.get("message"):
        raise NonRetryableTaskError(
            "Payload field 'message' is required.", error_code="MissingMessage"
        )
    return sanitize_result_metadata(
        {
            "echo": str(payload["message"])[:200],
            "keys_received": len(payload),
        }
    ) or {}


@celery_app.task(name="buzzflow.example.flaky_check", bind=True)
def flaky_check_task(
    self,
    *,
    fail_attempts: int = 0,
    permanent: bool = False,
    job_task_id: str | None = None,
) -> dict[str, Any]:
    """
    Infrastructure test/smoke task demonstrating bounded retry with exponential
    backoff versus immediate non-retryable failure.
    """
    if permanent:
        self.retry_or_fail(
            NonRetryableTaskError(
                "Permanent validation error simulated.",
                error_code="PermanentValidationError",
            )
        )

    retries_done = int(getattr(self.request, "retries", 0))
    if retries_done < max(0, int(fail_attempts)):
        self.retry_or_fail(
            RetryableTaskError(
                f"Transient failure simulated on attempt {retries_done + 1}.",
                error_code="TransientError",
            )
        )

    return {
        "ok": True,
        "attempts": retries_done + 1,
        "completed_at": datetime.now(timezone.utc).isoformat(),
    }
