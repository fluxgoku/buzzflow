from __future__ import annotations

import logging
from typing import Any

from app.core.celery_app import celery_app, get_bound_ai_service
from app.core.task_config import NonRetryableTaskError, RetryableTaskError

logger = logging.getLogger("buzzflow.workers.ai")


@celery_app.task(name="buzzflow.ai.generate_insight", bind=True)
def generate_ai_insight_task(
    self,
    *,
    workspace_id: str,
    user_id: str,
    period: str = "30d",
    focus: str = "",
    job_task_id: str | None = None,
) -> dict[str, Any]:
    """
    Optional async Celery task for generating an advisory AI business insight
    report and notifying the requester via NotificationService.
    """
    if not workspace_id or not user_id:
        self.retry_or_fail(
            NonRetryableTaskError(
                "workspace_id and user_id are required.", error_code="InvalidAiJobInput"
            )
        )
    ai_service = get_bound_ai_service()
    if ai_service is None:
        self.retry_or_fail(
            RetryableTaskError(
                "AiService is not bound in worker.", error_code="AiServiceUnavailable"
            )
        )
        raise  # pragma: no cover

    saved = ai_service.business_insights(
        workspace_id, user_id, period=period, focus=focus, notify=True
    )
    return {
        "interaction_id": saved["id"],
        "status": saved["status"],
        "model": saved["model"],
    }
