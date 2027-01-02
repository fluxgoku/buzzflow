from __future__ import annotations

from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware

from app.api.routes import analytics, auth, customers, invoices, meetings, payments, tasks, workspaces
from app.core.config import Settings, get_settings
from app.core.rate_limit import SlidingWindowRateLimiter
from app.db.business_db import BusinessDatabase
from app.db.connection import Database
from app.services.analytics_service import AnalyticsService
from app.services.auth_service import AuthService
from app.services.business_service import BusinessService
from app.services.email_service import EmailService


def create_app(settings: Settings | None = None) -> FastAPI:
    resolved_settings = settings or get_settings()
    app = FastAPI(title=resolved_settings.app_name, version="0.1.0")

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

    app.state.settings = resolved_settings
    app.state.db = db
    app.state.business_db = business_db
    app.state.business_service = BusinessService(business_db)
    app.state.analytics_service = AnalyticsService(business_db)
    app.state.rate_limiter = SlidingWindowRateLimiter()
    app.state.auth_service = auth_service

    app.add_middleware(
        CORSMiddleware,
        allow_origins=resolved_settings.allowed_origins,
        allow_credentials=True,
        allow_methods=["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
        allow_headers=["Content-Type", "X-Workspace-Id", "X-Requested-With"],
    )

    @app.middleware("http")
    async def security_headers(request: Request, call_next):
        response = await call_next(request)
        response.headers.setdefault("X-Content-Type-Options", "nosniff")
        response.headers.setdefault("X-Frame-Options", "DENY")
        response.headers.setdefault("Referrer-Policy", "no-referrer")
        return response

    @app.get("/health", tags=["Health"])
    def health():
        return {"status": "ok", "database": db_mode}

    app.include_router(auth.router)
    app.include_router(workspaces.router)
    app.include_router(analytics.router)
    app.include_router(customers.router)
    app.include_router(invoices.router)
    app.include_router(payments.router)
    app.include_router(meetings.router)
    app.include_router(tasks.router)
    return app


app = create_app()
