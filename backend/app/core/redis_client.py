from __future__ import annotations

import logging
import threading
import time
from typing import Any

from app.core.config import Settings

logger = logging.getLogger("buzzflow.redis")

try:
    import redis as redis_pkg  # type: ignore[import-not-found]
except ImportError:
    redis_pkg = None


class RedisUnavailableError(RuntimeError):
    """Raised when Redis is required but unreachable or timed out."""


class RedisManager:
    """
    Centralized Redis connection-pool and lifecycle manager.

    - Reuses a single pooled client across the FastAPI process.
    - Never logs Redis URLs, passwords, or connection credentials.
    - Caches health-check pings briefly (`redis_health_cache_seconds`) to avoid
      excess PING load on frequent readiness probes.
    - Allows injecting a compatible client (e.g. unit-test double) cleanly.
    """

    def __init__(self, settings: Settings, client: Any | None = None) -> None:
        self.settings = settings
        self._pool: Any | None = None
        self._client: Any | None = client
        self._configured: bool = bool(settings.redis_url) or client is not None
        self._last_error: str | None = None
        self._health_lock = threading.Lock()
        self._health_cached_at: float = 0.0
        self._health_cached_status: str = "unconfigured" if not self._configured else "unknown"

    @property
    def is_configured(self) -> bool:
        return self._configured

    @property
    def client(self) -> Any | None:
        return self._client

    def connect(self) -> str:
        """Initialize the pooled Redis client (called on app startup)."""
        if not self._configured:
            return "unconfigured"

        if self._client is None:
            if redis_pkg is None:
                self._last_error = "redis_package_missing"
                logger.warning(
                    "REDIS_URL is configured but the 'redis' Python package is not installed."
                )
                return self._set_cached_status("unavailable")

            try:
                self._pool = redis_pkg.ConnectionPool.from_url(
                    self.settings.redis_url,
                    max_connections=self.settings.redis_max_connections,
                    socket_timeout=self.settings.redis_socket_timeout_seconds,
                    socket_connect_timeout=self.settings.redis_connect_timeout_seconds,
                    health_check_interval=30,
                    decode_responses=True,
                )
                self._client = redis_pkg.Redis(connection_pool=self._pool)
            except Exception as exc:
                self._last_error = type(exc).__name__
                logger.error("Failed to initialize Redis connection pool (%s).", type(exc).__name__)
                return self._set_cached_status("unavailable")

        return self.health_check(force=True)

    def _set_cached_status(self, status: str) -> str:
        with self._health_lock:
            self._health_cached_status = status
            self._health_cached_at = time.monotonic()
        return status

    def health_check(self, *, force: bool = False) -> str:
        """
        Return one of: 'healthy', 'unavailable', 'unconfigured'.
        Uses a short TTL cache so high-frequency /health checks don't spam Redis.
        """
        if not self._configured:
            return "unconfigured"

        now = time.monotonic()
        with self._health_lock:
            if (
                not force
                and self._health_cached_status in {"healthy", "unavailable"}
                and (now - self._health_cached_at) < self.settings.redis_health_cache_seconds
            ):
                return self._health_cached_status

        if self._client is None:
            return self._set_cached_status("unavailable")

        try:
            pong = self._client.ping()
            if pong:
                if self._last_error is not None:
                    logger.info("Redis connection recovered.")
                    self._last_error = None
                return self._set_cached_status("healthy")
            self._last_error = "ping_false"
            return self._set_cached_status("unavailable")
        except Exception as exc:
            err_name = type(exc).__name__
            if self._last_error != err_name:
                logger.error("Redis health check failed (%s).", err_name)
                self._last_error = err_name
            return self._set_cached_status("unavailable")

    def mark_error(self, exc: Exception) -> None:
        err_name = type(exc).__name__
        if self._last_error != err_name:
            logger.error("Redis command failed (%s).", err_name)
            self._last_error = err_name
        self._set_cached_status("unavailable")

    def mark_healthy(self) -> None:
        if self._last_error is not None:
            logger.info("Redis command succeeded; connection recovered.")
            self._last_error = None
        self._set_cached_status("healthy")

    def close(self) -> None:
        """Gracefully close Redis client and connection pool on app shutdown."""
        try:
            if self._client is not None and hasattr(self._client, "close"):
                self._client.close()
        except Exception as exc:
            logger.warning("Error closing Redis client (%s).", type(exc).__name__)
        try:
            if self._pool is not None and hasattr(self._pool, "disconnect"):
                self._pool.disconnect()
        except Exception as exc:
            logger.warning("Error disconnecting Redis pool (%s).", type(exc).__name__)
        self._pool = None
