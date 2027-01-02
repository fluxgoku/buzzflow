from __future__ import annotations

import logging
from contextlib import asynccontextmanager
from typing import Any

from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from sqlalchemy import text

from app.api.routes import (
    ai,
    analytics,
    auth,
    automations,
    customers,
    invoices,
    jobs,
    meetings,
    notifications,
    payments,
    tasks,
    workspaces,
)
from app.core.celery_app import (
    bind_ai_service,
    bind_automation_service,
    bind_job_service,
    bind_notification_service,
    bind_reminder_service,
    create_celery_app,
)
from app.core.config import Settings, get_settings
from app.core.rate_limit import DistributedRateLimiter
from app.core.redis_client import RedisManager, RedisUnavailableError
from app.db.business_db import BusinessDatabase
from app.db.connection import Database
from app.services.activepieces_adapter import ActivePiecesAdapter
from app.services.ai_service import AiService
from app.services.analytics_service import AnalyticsService
from app.services.anthropic_client import AnthropicClient
from app.services.auth_service import AuthService
from app.services.automation_service import AutomationService
from app.services.business_service import BusinessService
from app.services.email_service import EmailService
from app.services.event_dispatcher import EventDispatcher
from app.services.job_service import JobService
from app.services.notification_service import NotificationService
from app.services.reminder_service import ReminderService

logger = logging.getLogger("buzzflow.app")

_API_RATE_LIMIT_PREFIXES = (
    "/customers",
    "/invoices",
    "/payments",
    "/meetings",
    "/tasks",
    "/analytics",
    "/workspaces",
    "/api/v1/jobs",
    "/api/v1/notifications",
    "/api/v1/automations",
    "/api/v1/webhooks",
    "/api/v1/ai",
)


def _check_database_health(business_db: BusinessDatabase) -> str:
    try:
        with business_db.engine.connect() as conn:
            conn.execute(text("SELECT 1"))
        return "healthy"
    except Exception as exc:
        logger.error("Database health check failed (%s).", type(exc).__name__)
        return "unavailable"


def create_app(settings: Settings | None = None, *, redis_client: Any | None = None) -> FastAPI:
    resolved_settings = settings or get_settings()

    @asynccontextmanager
    async def lifespan(application: FastAPI):
        if application.state.redis_manager.is_configured:
            status = application.state.redis_manager.connect()
            if status != "healthy":
                logger.warning("Redis started in unavailable state; fail-closed policy=%s.", resolved_settings.redis_fail_closed)
        try:
            yield
        finally:
            bind_job_service(None)
            bind_notification_service(None)
            bind_automation_service(None)
            bind_reminder_service(None)
            bind_ai_service(None)
            application.state.redis_manager.close()
            application.state.business_db.dispose()

    app = FastAPI(title=resolved_settings.app_name, version="0.1.0", lifespan=lifespan)

    email_service = EmailService(resolved_settings)
    if resolved_settings.database_url:
        from app.services.sqlalchemy_auth_service import (
            PostgresDatabase,
            SqlAlchemyAuthService,
        )

        db = PostgresDatabase(resolved_settings.database_url)
        auth_service = SqlAlchemyAuthService(db, resolved_settings, email_service)
        business_db = BusinessDatabase(resolved_settings, existing_engine=db.engine)
        db_mode = "postgresql" if resolved_settings.database_url.startswith("postgres") else "sqlalchemy"
    else:
        db = Database(resolved_settings.database_path)
        auth_service = AuthService(db, resolved_settings, email_service)
        business_db = BusinessDatabase(resolved_settings)
        db_mode = "sqlite"

    redis_manager = RedisManager(resolved_settings, client=redis_client)
    rate_limiter = DistributedRateLimiter(
        redis_manager=redis_manager,
        secret_key=resolved_settings.auth_secret_key,
        key_prefix=resolved_settings.redis_key_prefix,
        fail_closed=resolved_settings.redis_fail_closed,
        memory_max_keys=resolved_settings.rate_limit_memory_max_keys,
    )

    app.state.settings = resolved_settings
    app.state.db = db
    app.state.business_db = business_db
    job_service = JobService(business_db)
    notification_service = NotificationService(business_db)
    activepieces_adapter = ActivePiecesAdapter(resolved_settings)
    automation_service = AutomationService(business_db, notification_service, activepieces_adapter)
    reminder_service = ReminderService(business_db, notification_service, resolved_settings)
    celery_instance = create_celery_app(resolved_settings)
    event_dispatcher = EventDispatcher(
        celery_app=celery_instance,
        notification_service=notification_service,
        automation_service=automation_service,
    )
    analytics_service = AnalyticsService(business_db)
    anthropic_client = AnthropicClient(resolved_settings)
    ai_service = AiService(business_db, analytics_service, anthropic_client, notification_service)
    bind_job_service(job_service)
    bind_notification_service(notification_service)
    bind_automation_service(automation_service)
    bind_reminder_service(reminder_service)
    bind_ai_service(ai_service)
    app.state.business_service = BusinessService(business_db, event_dispatcher=event_dispatcher)
    app.state.analytics_service = analytics_service
    app.state.ai_service = ai_service
    app.state.anthropic_client = anthropic_client
    app.state.job_service = job_service
    app.state.notification_service = notification_service
    app.state.automation_service = automation_service
    app.state.reminder_service = reminder_service
    app.state.activepieces_adapter = activepieces_adapter
    app.state.event_dispatcher = event_dispatcher
    app.state.celery_app = celery_instance
    app.state.redis_manager = redis_manager
    app.state.rate_limiter = rate_limiter
    app.state.auth_service = auth_service

    app.add_middleware(
        CORSMiddleware,
        allow_origins=resolved_settings.allowed_origins,
        allow_credentials=True,
        allow_methods=["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
        allow_headers=["Content-Type", "X-Workspace-Id", "X-Requested-With"],
        expose_headers=[
            "Retry-After",
            "X-RateLimit-Limit",
            "X-RateLimit-Remaining",
            "X-RateLimit-Reset",
        ],
    )

    @app.middleware("http")
    async def api_rate_limit_and_security_headers(request: Request, call_next):
        path = request.url.path
        rl_headers: dict[str, str] = {}

        if request.method != "OPTIONS" and any(
            path == prefix or path.startswith(f"{prefix}/")
            for prefix in _API_RATE_LIMIT_PREFIXES
        ):
            ip = request.client.host if request.client else "unknown"
            session_cookie = request.cookies.get(resolved_settings.session_cookie_name)
            # Hash either session token (never stored plaintext!) or IP for general API bucket.
            identifier = f"s:{session_cookie}" if session_cookie else f"ip:{ip}"
            key = app.state.rate_limiter.build_key("api", "actor", identifier)
            try:
                rl = app.state.rate_limiter.check_key(
                    key,
                    limit=resolved_settings.rl_api_limit,
                    window_seconds=resolved_settings.rl_api_window_seconds,
                )
            except RedisUnavailableError:
                resp = JSONResponse(
                    status_code=503,
                    content={
                        "detail": "Rate limiting service is temporarily unavailable. Please try again shortly."
                    },
                )
                resp.headers["X-Content-Type-Options"] = "nosniff"
                resp.headers["X-Frame-Options"] = "DENY"
                resp.headers["Referrer-Policy"] = "no-referrer"
                return resp

            rl_headers = rl.to_headers()
            if not rl.allowed:
                resp = JSONResponse(
                    status_code=429,
                    content={
                        "detail": f"Too many requests. Please try again in {rl.retry_after} seconds."
                    },
                    headers=rl_headers,
                )
                resp.headers["X-Content-Type-Options"] = "nosniff"
                resp.headers["X-Frame-Options"] = "DENY"
                resp.headers["Referrer-Policy"] = "no-referrer"
                return resp

        response = await call_next(request)
        state_rl_headers = getattr(request.state, "rate_limit_headers", None)
        if isinstance(state_rl_headers, dict):
            for key, value in state_rl_headers.items():
                response.headers.setdefault(key, value)
        for key, value in rl_headers.items():
            response.headers.setdefault(key, value)
        response.headers.setdefault("X-Content-Type-Options", "nosniff")
        response.headers.setdefault("X-Frame-Options", "DENY")
        response.headers.setdefault("Referrer-Policy", "no-referrer")
        return response

    @app.get("/health", tags=["Health"])
    def health():
        db_status = _check_database_health(business_db)
        redis_status = redis_manager.health_check()

        if db_status != "healthy":
            overall = "unavailable"
            http_status = 503
        elif redis_status == "unavailable":
            overall = "degraded"
            http_status = 503
        else:
            overall = "ok"
            http_status = 200

        return JSONResponse(
            status_code=http_status,
            content={
                "status": overall,
                "database": {"status": db_status, "engine": db_mode},
                "redis": {"status": redis_status},
            },
        )

    app.include_router(auth.router)
    app.include_router(workspaces.router)
    app.include_router(analytics.router)
    app.include_router(customers.router)
    app.include_router(invoices.router)
    app.include_router(payments.router)
    app.include_router(meetings.router)
    app.include_router(tasks.router)
    app.include_router(jobs.router)
    app.include_router(notifications.router)
    app.include_router(automations.router)
    app.include_router(automations.webhook_router)
    app.include_router(ai.router)
    return app


app = create_app()
