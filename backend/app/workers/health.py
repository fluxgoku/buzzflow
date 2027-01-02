from __future__ import annotations

import logging
from datetime import datetime, timezone
from typing import Any

from celery import Celery

from app.core.celery_app import celery_app, is_broker_configured

logger = logging.getLogger("buzzflow.workers.health")


@celery_app.task(name="buzzflow.health.ping", bind=True)
def worker_ping(self) -> dict[str, Any]:
    """Lightweight worker health-check task returning safe non-secret metadata."""
    return {
        "status": "ok",
        "task_id": self.request.id,
        "worker": "buzzflow",
        "timestamp": datetime.now(timezone.utc).isoformat(),
    }


def check_worker_health(
    app: Celery | None = None,
    *,
    timeout_seconds: float = 1.0,
) -> dict[str, Any]:
    """
    Safely check Celery broker configuration and live worker responsiveness.
    Never exposes broker URLs, credentials, or internal stack traces.
    """
    target = app or celery_app
    if not is_broker_configured(target):
        return {
            "status": "unconfigured",
            "broker_configured": False,
            "workers_online": 0,
        }

    try:
        inspector = target.control.inspect(timeout=max(0.2, float(timeout_seconds)))
        response = inspector.ping() if inspector is not None else None
        if isinstance(response, dict) and response:
            return {
                "status": "healthy",
                "broker_configured": True,
                "workers_online": len(response),
            }
        return {
            "status": "unavailable",
            "broker_configured": True,
            "workers_online": 0,
        }
    except Exception as exc:
        logger.warning("Celery worker health inspection failed (%s).", type(exc).__name__)
        return {
            "status": "unavailable",
            "broker_configured": True,
            "workers_online": 0,
        }
