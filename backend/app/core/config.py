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

    # Redis & distributed rate limiting (Step 9)
    redis_url: str = field(default_factory=lambda: os.getenv("REDIS_URL", "").strip())
    redis_socket_timeout_seconds: float = field(
        default_factory=lambda: float(os.getenv("REDIS_SOCKET_TIMEOUT_SECONDS", "2.0"))
    )
    redis_connect_timeout_seconds: float = field(
        default_factory=lambda: float(os.getenv("REDIS_CONNECT_TIMEOUT_SECONDS", "2.0"))
    )
    redis_max_connections: int = field(
        default_factory=lambda: int(os.getenv("REDIS_MAX_CONNECTIONS", "20"))
    )
    redis_health_cache_seconds: float = field(
        default_factory=lambda: float(os.getenv("REDIS_HEALTH_CACHE_SECONDS", "5.0"))
    )
    redis_key_prefix: str = field(
        default_factory=lambda: os.getenv("REDIS_KEY_PREFIX", "buzzflow").strip() or "buzzflow"
    )
    # Fail closed on security-sensitive endpoints when Redis is configured and unavailable.
    redis_fail_closed: bool = field(
        default_factory=lambda: _parse_bool(
            os.getenv("REDIS_FAIL_CLOSED"),
            default=True,
        )
    )
    # In-memory dev fallback max keys (only used when REDIS_URL is unset).
    rate_limit_memory_max_keys: int = field(
        default_factory=lambda: int(os.getenv("RATE_LIMIT_MEMORY_MAX_KEYS", "10000"))
    )

    # Rate-limit thresholds (requests / window_seconds)
    rl_login_ip_limit: int = field(default_factory=lambda: int(os.getenv("RL_LOGIN_IP_LIMIT", "20")))
    rl_login_account_limit: int = field(
        default_factory=lambda: int(os.getenv("RL_LOGIN_ACCOUNT_LIMIT", "10"))
    )
    rl_login_window_seconds: int = field(
        default_factory=lambda: int(os.getenv("RL_LOGIN_WINDOW_SECONDS", "900"))
    )
    rl_register_ip_limit: int = field(
        default_factory=lambda: int(os.getenv("RL_REGISTER_IP_LIMIT", "10"))
    )
    rl_register_account_limit: int = field(
        default_factory=lambda: int(os.getenv("RL_REGISTER_ACCOUNT_LIMIT", "5"))
    )
    rl_register_window_seconds: int = field(
        default_factory=lambda: int(os.getenv("RL_REGISTER_WINDOW_SECONDS", "3600"))
    )
    rl_verify_ip_limit: int = field(default_factory=lambda: int(os.getenv("RL_VERIFY_IP_LIMIT", "20")))
    rl_verify_account_limit: int = field(
        default_factory=lambda: int(os.getenv("RL_VERIFY_ACCOUNT_LIMIT", "10"))
    )
    rl_verify_window_seconds: int = field(
        default_factory=lambda: int(os.getenv("RL_VERIFY_WINDOW_SECONDS", "900"))
    )
    rl_resend_ip_limit: int = field(default_factory=lambda: int(os.getenv("RL_RESEND_IP_LIMIT", "10")))
    rl_resend_account_limit: int = field(
        default_factory=lambda: int(os.getenv("RL_RESEND_ACCOUNT_LIMIT", "5"))
    )
    rl_resend_window_seconds: int = field(
        default_factory=lambda: int(os.getenv("RL_RESEND_WINDOW_SECONDS", "900"))
    )
    rl_forgot_ip_limit: int = field(default_factory=lambda: int(os.getenv("RL_FORGOT_IP_LIMIT", "10")))
    rl_forgot_account_limit: int = field(
        default_factory=lambda: int(os.getenv("RL_FORGOT_ACCOUNT_LIMIT", "5"))
    )
    rl_forgot_window_seconds: int = field(
        default_factory=lambda: int(os.getenv("RL_FORGOT_WINDOW_SECONDS", "900"))
    )
    rl_reset_ip_limit: int = field(default_factory=lambda: int(os.getenv("RL_RESET_IP_LIMIT", "10")))
    rl_reset_window_seconds: int = field(
        default_factory=lambda: int(os.getenv("RL_RESET_WINDOW_SECONDS", "900"))
    )
    rl_api_limit: int = field(default_factory=lambda: int(os.getenv("RL_API_LIMIT", "120")))
    rl_api_window_seconds: int = field(
        default_factory=lambda: int(os.getenv("RL_API_WINDOW_SECONDS", "60"))
    )

    # Celery background job infrastructure (Step 10)
    celery_broker_url: str = field(
        default_factory=lambda: (
            os.getenv("CELERY_BROKER_URL", "").strip()
            or os.getenv("REDIS_URL", "").strip()
        )
    )
    celery_result_backend: str = field(
        default_factory=lambda: (
            os.getenv("CELERY_RESULT_BACKEND", "").strip()
            or os.getenv("CELERY_BROKER_URL", "").strip()
            or os.getenv("REDIS_URL", "").strip()
        )
    )
    celery_default_queue: str = field(
        default_factory=lambda: os.getenv("CELERY_DEFAULT_QUEUE", "buzzflow").strip() or "buzzflow"
    )
    celery_worker_prefetch_multiplier: int = field(
        default_factory=lambda: int(os.getenv("CELERY_WORKER_PREFETCH_MULTIPLIER", "1"))
    )
    celery_task_acks_late: bool = field(
        default_factory=lambda: _parse_bool(os.getenv("CELERY_TASK_ACKS_LATE"), default=True)
    )
    celery_task_reject_on_worker_lost: bool = field(
        default_factory=lambda: _parse_bool(
            os.getenv("CELERY_TASK_REJECT_ON_WORKER_LOST"), default=True
        )
    )
    celery_result_expires_seconds: int = field(
        default_factory=lambda: int(os.getenv("CELERY_RESULT_EXPIRES_SECONDS", "86400"))
    )
    celery_task_soft_time_limit_seconds: int = field(
        default_factory=lambda: int(os.getenv("CELERY_TASK_SOFT_TIME_LIMIT_SECONDS", "60"))
    )
    celery_task_time_limit_seconds: int = field(
        default_factory=lambda: int(os.getenv("CELERY_TASK_TIME_LIMIT_SECONDS", "120"))
    )
    celery_broker_connection_timeout_seconds: float = field(
        default_factory=lambda: float(
            os.getenv("CELERY_BROKER_CONNECTION_TIMEOUT_SECONDS", "5.0")
        )
    )
    celery_broker_connection_retry_on_startup: bool = field(
        default_factory=lambda: _parse_bool(
            os.getenv("CELERY_BROKER_CONNECTION_RETRY_ON_STARTUP"), default=True
        )
    )
    celery_broker_connection_max_retries: int = field(
        default_factory=lambda: int(os.getenv("CELERY_BROKER_CONNECTION_MAX_RETRIES", "5"))
    )
    celery_task_max_retries: int = field(
        default_factory=lambda: int(os.getenv("CELERY_TASK_MAX_RETRIES", "3"))
    )
    celery_retry_backoff_base_seconds: int = field(
        default_factory=lambda: int(os.getenv("CELERY_RETRY_BACKOFF_BASE_SECONDS", "2"))
    )
    celery_retry_backoff_max_seconds: int = field(
        default_factory=lambda: int(os.getenv("CELERY_RETRY_BACKOFF_MAX_SECONDS", "60"))
    )
    celery_task_always_eager: bool = field(
        default_factory=lambda: _parse_bool(os.getenv("CELERY_TASK_ALWAYS_EAGER"), default=False)
    )

    # Automation integration & ActivePieces (Step 13)
    activepieces_base_url: str = field(
        default_factory=lambda: os.getenv("ACTIVEPIECES_BASE_URL", "").strip().rstrip("/")
    )
    activepieces_webhook_base_url: str = field(
        default_factory=lambda: os.getenv("ACTIVEPIECES_WEBHOOK_BASE_URL", "").strip().rstrip("/")
    )
    activepieces_api_key: str = field(
        default_factory=lambda: os.getenv("ACTIVEPIECES_API_KEY", "").strip()
    )
    activepieces_timeout_seconds: float = field(
        default_factory=lambda: float(os.getenv("ACTIVEPIECES_TIMEOUT_SECONDS", "10.0"))
    )
    automation_webhook_secret: str = field(
        default_factory=lambda: os.getenv("AUTOMATION_WEBHOOK_SECRET", "").strip()
    )
    automation_webhook_max_bytes: int = field(
        default_factory=lambda: int(os.getenv("AUTOMATION_WEBHOOK_MAX_BYTES", "65536"))
    )
    automation_webhook_replay_window_seconds: int = field(
        default_factory=lambda: int(os.getenv("AUTOMATION_WEBHOOK_REPLAY_WINDOW_SECONDS", "300"))
    )
    automation_reminder_lead_days: int = field(
        default_factory=lambda: int(os.getenv("AUTOMATION_REMINDER_LEAD_DAYS", "3"))
    )
    automation_reminder_meeting_hours: int = field(
        default_factory=lambda: int(os.getenv("AUTOMATION_REMINDER_MEETING_HOURS", "24"))
    )

    # AI Integration — Anthropic Claude API (Step 14, strictly server-side)
    ai_enabled: bool = field(
        default_factory=lambda: _parse_bool(os.getenv("AI_ENABLED"), default=True)
    )
    anthropic_api_key: str = field(
        default_factory=lambda: os.getenv("ANTHROPIC_API_KEY", "").strip()
    )
    anthropic_base_url: str = field(
        default_factory=lambda: os.getenv("ANTHROPIC_BASE_URL", "https://api.anthropic.com").strip().rstrip("/")
    )
    anthropic_model: str = field(
        default_factory=lambda: os.getenv("ANTHROPIC_MODEL", "claude-3-5-sonnet-20241022").strip()
    )
    anthropic_api_version: str = field(
        default_factory=lambda: os.getenv("ANTHROPIC_API_VERSION", "2023-06-01").strip()
    )
    anthropic_max_tokens: int = field(
        default_factory=lambda: int(os.getenv("ANTHROPIC_MAX_TOKENS", "1024"))
    )
    anthropic_timeout_seconds: float = field(
        default_factory=lambda: float(os.getenv("ANTHROPIC_TIMEOUT_SECONDS", "30.0"))
    )


def get_settings() -> Settings:
    return Settings()
