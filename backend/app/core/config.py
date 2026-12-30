from __future__ import annotations

import os
import secrets
from dataclasses import dataclass, field
from pathlib import Path

try:
    from dotenv import load_dotenv

    _REPO_ROOT = Path(__file__).resolve().parents[3]
    load_dotenv(_REPO_ROOT / ".env.local", override=False)
    load_dotenv(_REPO_ROOT / ".env", override=False)
except ImportError:
    pass


def _parse_bool(value: str | None, default: bool = False) -> bool:
    if value is None:
        return default
    return value.strip().lower() in {"1", "true", "yes", "on"}


def _parse_csv(value: str | None, default: list[str]) -> list[str]:
    if not value:
        return list(default)
    return [item.strip() for item in value.split(",") if item.strip()]


@dataclass(frozen=True)
class Settings:
    """Environment-driven settings for BuzzFlow Auth API."""

    app_name: str = field(default_factory=lambda: os.getenv("APP_NAME", "BuzzFlow Auth API"))
    environment: str = field(default_factory=lambda: os.getenv("APP_ENV", "development"))
    frontend_url: str = field(
        default_factory=lambda: os.getenv("FRONTEND_URL", "http://localhost:3000").rstrip("/")
    )
    allowed_origins: list[str] = field(
        default_factory=lambda: _parse_csv(
            os.getenv("ALLOWED_ORIGINS"),
            ["http://localhost:3000", "http://127.0.0.1:3000"],
        )
    )
    database_path: str = field(
        default_factory=lambda: os.getenv("AUTH_SQLITE_PATH", "backend/buzzflow_auth.db")
    )
    # PostgreSQL DSN reserved for SQLAlchemy/Alembic runtime once installed.
    database_url: str = field(default_factory=lambda: os.getenv("DATABASE_URL", ""))

    # Secret pepper used for HMAC-SHA256 hashing of OTP codes.
    # Ephemeral fallback is ONLY for local development/tests; production must set AUTH_SECRET_KEY.
    auth_secret_key: str = field(default_factory=lambda: os.getenv("AUTH_SECRET_KEY", ""))

    def __post_init__(self) -> None:
        if self.session_cookie_secure is None:
            object.__setattr__(self, "session_cookie_secure", self.environment == "production")
        if self.environment == "production":
            if len(self.auth_secret_key) < 16:
                raise ValueError(
                    "AUTH_SECRET_KEY must be set to at least 16 characters in production."
                )
        elif not self.auth_secret_key:
            object.__setattr__(self, "auth_secret_key", secrets.token_urlsafe(32))

    session_cookie_name: str = field(
        default_factory=lambda: os.getenv("SESSION_COOKIE_NAME", "buzzflow_session")
    )
    session_cookie_secure: bool | None = field(
        default_factory=lambda: (
            _parse_bool(os.getenv("SESSION_COOKIE_SECURE"))
            if os.getenv("SESSION_COOKIE_SECURE") is not None
            else None
        )
    )
    session_cookie_samesite: str = field(
        default_factory=lambda: os.getenv("SESSION_COOKIE_SAMESITE", "lax")
    )
    session_ttl_hours: int = field(
        default_factory=lambda: int(os.getenv("SESSION_TTL_HOURS", "24"))
    )
    session_remember_ttl_days: int = field(
        default_factory=lambda: int(os.getenv("SESSION_REMEMBER_TTL_DAYS", "30"))
    )

    otp_ttl_minutes: int = field(
        default_factory=lambda: int(os.getenv("OTP_TTL_MINUTES", "10"))
    )
    otp_resend_cooldown_seconds: int = field(
        default_factory=lambda: int(os.getenv("OTP_RESEND_COOLDOWN_SECONDS", "60"))
    )
    otp_max_attempts: int = field(
        default_factory=lambda: int(os.getenv("OTP_MAX_ATTEMPTS", "5"))
    )

    reset_token_ttl_minutes: int = field(
        default_factory=lambda: int(os.getenv("RESET_TOKEN_TTL_MINUTES", "30"))
    )

    # SMTP email configuration (optional in local dev)
    smtp_host: str = field(default_factory=lambda: os.getenv("SMTP_HOST", ""))
    smtp_port: int = field(default_factory=lambda: int(os.getenv("SMTP_PORT", "587")))
    smtp_user: str = field(default_factory=lambda: os.getenv("SMTP_USER", ""))
    smtp_password: str = field(default_factory=lambda: os.getenv("SMTP_PASSWORD", ""))
    smtp_use_tls: bool = field(
        default_factory=lambda: _parse_bool(os.getenv("SMTP_USE_TLS"), default=True)
    )
    email_from: str = field(
        default_factory=lambda: os.getenv("EMAIL_FROM", "no-reply@buzzflow.local")
    )
    # Dev-only console output when SMTP is not configured. Never returns codes over HTTP.
    dev_log_codes: bool = field(
        default_factory=lambda: _parse_bool(os.getenv("AUTH_DEV_LOG_CODES"), default=False)
    )


def get_settings() -> Settings:
    return Settings()
