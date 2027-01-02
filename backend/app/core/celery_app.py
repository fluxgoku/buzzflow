from __future__ import annotations

import logging
from typing import Any

from celery import Celery, Task
from celery.signals import worker_process_init, worker_process_shutdown

from app.core.config import Settings, get_settings
from app.core.task_config import (
    NonRetryableTaskError,
    build_celery_config,
    compute_backoff_delay,
    is_retryable_exception,
    sanitize_error_code,
    sanitize_error_message,
    sanitize_result_metadata,
)

logger = logging.getLogger("buzzflow.celery")

# Optional runtime hooks bound by FastAPI / worker bootstrap so tasks persist
# lifecycle transitions and notifications without circular imports.
_JOB_LIFECYCLE_SERVICE: Any | None = None
_NOTIFICATION_SERVICE: Any | None = None
_AUTOMATION_SERVICE: Any | None = None
_REMINDER_SERVICE: Any | None = None
_AI_SERVICE: Any | None = None


def bind_job_service(service: Any | None) -> None:
    """Bind or clear the JobService instance used by BuzzFlowBaseTask hooks."""
    global _JOB_LIFECYCLE_SERVICE
    _JOB_LIFECYCLE_SERVICE = service


def get_bound_job_service() -> Any | None:
    return _JOB_LIFECYCLE_SERVICE


def bind_notification_service(service: Any | None) -> None:
    """Bind or clear the NotificationService instance used by event tasks."""
    global _NOTIFICATION_SERVICE
    _NOTIFICATION_SERVICE = service


def get_bound_notification_service() -> Any | None:
    return _NOTIFICATION_SERVICE


def bind_automation_service(service: Any | None) -> None:
    """Bind or clear the AutomationService instance used by event/automation tasks."""
    global _AUTOMATION_SERVICE
    _AUTOMATION_SERVICE = service


def get_bound_automation_service() -> Any | None:
    return _AUTOMATION_SERVICE


def bind_reminder_service(service: Any | None) -> None:
    """Bind or clear the ReminderService instance used by scheduled reminder tasks."""
    global _REMINDER_SERVICE
    _REMINDER_SERVICE = service


def get_bound_reminder_service() -> Any | None:
    return _REMINDER_SERVICE


def bind_ai_service(service: Any | None) -> None:
    """Bind or clear the AiService instance used by async AI tasks."""
    global _AI_SERVICE
    _AI_SERVICE = service


def get_bound_ai_service() -> Any | None:
    return _AI_SERVICE


class BuzzFlowBaseTask(Task):
    """
    Reusable Celery base task enforcing:
    - Safe failure logging (never logs kwargs, secrets, URLs, or raw tracebacks).
    - Bounded exponential backoff retry helper (`retry_or_fail`).
    - Lifecycle persistence hooks (`PENDING -> STARTED -> RETRY -> SUCCESS / FAILURE`)
      when a JobService is bound. DB logging errors never crash the worker.
    """

    abstract = True
    max_retries = 3
    retry_backoff_base_seconds = 2
    retry_backoff_max_seconds = 60

    def _safe_service_call(self, method_name: str, *args: Any, **kwargs: Any) -> None:
        service = get_bound_job_service()
        if service is None:
            return
        try:
            getattr(service, method_name)(*args, **kwargs)
        except Exception as exc:
            logger.warning(
                "Job lifecycle update '%s' failed (%s).", method_name, type(exc).__name__
            )

    def _extract_job_task_id(self, task_id: str | None, kwargs: dict[str, Any] | None) -> str | None:
        if kwargs and isinstance(kwargs.get("job_task_id"), str):
            return kwargs["job_task_id"]
        return task_id

    def before_start(self, task_id: str, args: tuple[Any, ...], kwargs: dict[str, Any]) -> None:
        tracked_id = self._extract_job_task_id(task_id, kwargs)
        if tracked_id:
            self._safe_service_call("mark_started", tracked_id)

    def on_success(self, retval: Any, task_id: str, args: tuple[Any, ...], kwargs: dict[str, Any]) -> None:
        tracked_id = self._extract_job_task_id(task_id, kwargs)
        if tracked_id:
            meta = retval if isinstance(retval, dict) else {"value": retval}
            self._safe_service_call("mark_success", tracked_id, sanitize_result_metadata(meta))

    def on_retry(
        self,
        exc: BaseException,
        task_id: str,
        args: tuple[Any, ...],
        kwargs: dict[str, Any],
        einfo: Any,
    ) -> None:
        tracked_id = self._extract_job_task_id(task_id, kwargs)
        safe_msg = sanitize_error_message(exc)
        safe_code = sanitize_error_code(exc)
        retries_done = int(getattr(self.request, "retries", 0))
        logger.warning(
            "Task %s (id=%s) scheduled retry #%s (%s): %s",
            self.name,
            tracked_id or task_id,
            retries_done + 1,
            safe_code,
            safe_msg,
        )
        if tracked_id:
            self._safe_service_call(
                "mark_retry",
                tracked_id,
                exc,
                attempts=retries_done + 1,
                error_code=safe_code,
            )

    def on_failure(
        self,
        exc: BaseException,
        task_id: str,
        args: tuple[Any, ...],
        kwargs: dict[str, Any],
        einfo: Any,
    ) -> None:
        tracked_id = self._extract_job_task_id(task_id, kwargs)
        safe_msg = sanitize_error_message(exc)
        safe_code = sanitize_error_code(exc)
        logger.error(
            "Task %s (id=%s) failed permanently (%s): %s",
            self.name,
            tracked_id or task_id,
            safe_code,
            safe_msg,
        )
        if tracked_id:
            self._safe_service_call("mark_failure", tracked_id, exc, error_code=safe_code)

    def retry_or_fail(
        self,
        exc: BaseException,
        *,
        max_retries: int | None = None,
        base_seconds: int | None = None,
        max_seconds: int | None = None,
    ) -> Any:
        """
        Retry only retryable failures with exponential backoff up to `max_retries`.
        Permanent validation/authorization errors fail immediately without retry.
        """
        if not is_retryable_exception(exc):
            if isinstance(exc, NonRetryableTaskError):
                raise exc
            raise NonRetryableTaskError(
                sanitize_error_message(exc),
                error_code=type(exc).__name__,
            ) from exc

        effective_max = self.max_retries if max_retries is None else max(0, int(max_retries))
        retries_done = int(getattr(self.request, "retries", 0))
        if retries_done >= effective_max:
            raise exc

        delay = compute_backoff_delay(
            retries_done,
            base_seconds=self.retry_backoff_base_seconds if base_seconds is None else base_seconds,
            max_seconds=self.retry_backoff_max_seconds if max_seconds is None else max_seconds,
        )
        raise self.retry(exc=exc, countdown=delay, max_retries=effective_max)


def create_celery_app(settings: Settings | None = None) -> Celery:
    """
    Create a configured Celery application using BuzzFlow environment settings.
    Does NOT connect to Redis eagerly, keeping FastAPI startup non-blocking.
    """
    resolved = settings or get_settings()
    broker_url = resolved.celery_broker_url or None
    result_backend = resolved.celery_result_backend or None

    app = Celery(
        "buzzflow",
        broker=broker_url,
        backend=result_backend,
        include=[
            "app.workers.health",
            "app.workers.example_tasks",
            "app.workers.events",
            "app.workers.automation",
            "app.workers.ai",
        ],
        task_cls=BuzzFlowBaseTask,
    )
    app.conf.update(build_celery_config(resolved))
    # Expose non-secret metadata flags for safe health/policy checks.
    app.conf.buzzflow_broker_configured = bool(broker_url)
    app.conf.buzzflow_max_retries = max(0, int(resolved.celery_task_max_retries))
    app.conf.buzzflow_backoff_base_seconds = max(1, int(resolved.celery_retry_backoff_base_seconds))
    app.conf.buzzflow_backoff_max_seconds = max(1, int(resolved.celery_retry_backoff_max_seconds))

    # Apply configured retry defaults to BuzzFlowBaseTask subclasses created for this app.
    app.Task.max_retries = max(0, int(resolved.celery_task_max_retries))
    app.Task.retry_backoff_base_seconds = max(1, int(resolved.celery_retry_backoff_base_seconds))
    app.Task.retry_backoff_max_seconds = max(1, int(resolved.celery_retry_backoff_max_seconds))
    return app


def is_broker_configured(celery_instance: Celery) -> bool:
    return bool(getattr(celery_instance.conf, "buzzflow_broker_configured", False))


celery_app = create_celery_app()


@worker_process_init.connect
def _init_worker_job_service(**_kwargs: Any) -> None:
    """Bind JobService lazily when a standalone Celery worker process starts."""
    if get_bound_job_service() is not None:
        return
    try:
        from app.db.business_db import BusinessDatabase
        from app.services.activepieces_adapter import ActivePiecesAdapter
        from app.services.ai_service import AiService
        from app.services.analytics_service import AnalyticsService
        from app.services.anthropic_client import AnthropicClient
        from app.services.automation_service import AutomationService
        from app.services.job_service import JobService
        from app.services.notification_service import NotificationService
        from app.services.reminder_service import ReminderService

        settings = get_settings()
        if settings.database_url:
            from app.services.sqlalchemy_auth_service import PostgresDatabase

            pg_db = PostgresDatabase(settings.database_url)
            business_db = BusinessDatabase(settings, existing_engine=pg_db.engine)
        else:
            business_db = BusinessDatabase(settings)
        notif_svc = NotificationService(business_db)
        adapter = ActivePiecesAdapter(settings)
        analytics_svc = AnalyticsService(business_db)
        anthropic_client = AnthropicClient(settings)
        bind_job_service(JobService(business_db))
        bind_notification_service(notif_svc)
        bind_automation_service(AutomationService(business_db, notif_svc, adapter))
        bind_reminder_service(ReminderService(business_db, notif_svc, settings))
        bind_ai_service(AiService(business_db, analytics_svc, anthropic_client, notif_svc))
        logger.info("Bound JobService, NotificationService, AutomationService, ReminderService, and AiService.")
    except Exception as exc:
        logger.warning(
            "Celery worker started without JobService persistence (%s).",
            type(exc).__name__,
        )


@worker_process_shutdown.connect
def _shutdown_worker_job_service(**_kwargs: Any) -> None:
    service = get_bound_job_service()
    bind_job_service(None)
    bind_notification_service(None)
    bind_automation_service(None)
    bind_reminder_service(None)
    bind_ai_service(None)
    if service is not None:
        business_db = getattr(service, "_db", None)
        if business_db is not None and hasattr(business_db, "dispose"):
            try:
                business_db.dispose()
            except Exception as exc:
                logger.warning("Error disposing worker database (%s).", type(exc).__name__)
