from __future__ import annotations

import logging
import sys
import threading
import time
import unittest
from io import StringIO
from pathlib import Path

BACKEND_ROOT = Path(__file__).resolve().parents[1]
if str(BACKEND_ROOT) not in sys.path:
    sys.path.insert(0, str(BACKEND_ROOT))

from fastapi.testclient import TestClient  # noqa: E402

from app.core.config import Settings  # noqa: E402
from app.core.rate_limit import BoundedMemoryRateLimiter, DistributedRateLimiter  # noqa: E402
from app.core.redis_client import RedisManager  # noqa: E402
from app.main import create_app  # noqa: E402


class InMemoryRedisDouble:
    """
    Thread-safe unit-test double implementing the subset of `redis.Redis` used by
    BuzzFlow (`ping`, `eval` atomic INCR+PEXPIRE+PTTL, `close`).
    NOTE: This validates logic & concurrency across simulated workers, NOT a real Redis server.
    """

    def __init__(self) -> None:
        self._lock = threading.Lock()
        self._store: dict[str, tuple[int, float]] = {}
        self.fail_with: Exception | None = None
        self.ping_count = 0
        self.closed = False

    def ping(self) -> bool:
        self.ping_count += 1
        if self.fail_with is not None:
            raise self.fail_with
        return True

    def eval(self, _script: str, _numkeys: int, key: str, window_ms: int):
        if self.fail_with is not None:
            raise self.fail_with
        now = time.monotonic()
        with self._lock:
            entry = self._store.get(key)
            if entry is None or now >= entry[1]:
                expires_at = now + (int(window_ms) / 1000.0)
                self._store[key] = (1, expires_at)
                return [1, int(window_ms)]
            count, expires_at = entry
            count += 1
            self._store[key] = (count, expires_at)
            ttl_ms = max(1, int((expires_at - now) * 1000))
            return [count, ttl_ms]

    def keys(self) -> list[str]:
        with self._lock:
            return list(self._store.keys())

    def close(self) -> None:
        self.closed = True


class RedisAndRateLimitTestCase(unittest.TestCase):
    def _make_settings(self, **overrides) -> Settings:
        base = dict(
            environment="testing",
            database_path=":memory:",
            auth_secret_key="redis-test-secret-key-32bytes-ok!",
            allowed_origins=["http://localhost:3000"],
            session_cookie_secure=False,
            redis_url="redis://test-secret:supersecretpw@localhost:6379/0",
            redis_health_cache_seconds=5.0,
            redis_fail_closed=True,
            rl_login_ip_limit=4,
            rl_login_account_limit=2,
            rl_login_window_seconds=60,
            rl_register_ip_limit=3,
            rl_register_account_limit=2,
            rl_register_window_seconds=60,
            rl_verify_ip_limit=3,
            rl_verify_account_limit=2,
            rl_verify_window_seconds=60,
            rl_resend_ip_limit=3,
            rl_resend_account_limit=2,
            rl_resend_window_seconds=60,
            rl_forgot_ip_limit=3,
            rl_forgot_account_limit=2,
            rl_forgot_window_seconds=60,
            rl_reset_ip_limit=2,
            rl_reset_window_seconds=60,
            rl_api_limit=3,
            rl_api_window_seconds=60,
        )
        base.update(overrides)
        return Settings(**base)

    def test_redis_lifecycle_health_caching_and_no_secret_leak(self) -> None:
        double = InMemoryRedisDouble()
        settings = self._make_settings()
        app = create_app(settings, redis_client=double)

        with TestClient(app) as client:
            h1 = client.get("/health")
            h2 = client.get("/health")
            self.assertEqual(h1.status_code, 200)
            self.assertEqual(h1.json()["status"], "ok")
            self.assertEqual(h1.json()["database"]["status"], "healthy")
            self.assertEqual(h1.json()["redis"]["status"], "healthy")
            # Never expose DSN or password
            body_text = h1.text
            self.assertNotIn("supersecretpw", body_text)
            self.assertNotIn("redis://", body_text)
            # Startup ping (1) + cached /health (0 extra pings on h1/h2!)
            self.assertEqual(double.ping_count, 1)
            self.assertEqual(h2.status_code, 200)

        # Graceful close called on shutdown
        self.assertTrue(double.closed)

    def test_redis_failure_recovery_and_safe_logging(self) -> None:
        double = InMemoryRedisDouble()
        settings = self._make_settings(redis_health_cache_seconds=0.0)
        mgr = RedisManager(settings, client=double)

        buf = StringIO()
        handler = logging.StreamHandler(buf)
        log = logging.getLogger("buzzflow.redis")
        log.addHandler(handler)
        log.setLevel(logging.INFO)
        try:
            self.assertEqual(mgr.connect(), "healthy")
            double.fail_with = TimeoutError("redis timeout")
            self.assertEqual(mgr.health_check(force=True), "unavailable")
            double.fail_with = None
            self.assertEqual(mgr.health_check(force=True), "healthy")
        finally:
            log.removeHandler(handler)

        logged = buf.getvalue()
        self.assertNotIn("supersecretpw", logged)
        self.assertNotIn("redis://", logged)
        self.assertIn("recovered", logged.lower())

    def test_shared_counters_across_multiple_workers_and_expiration(self) -> None:
        shared_redis = InMemoryRedisDouble()
        settings = self._make_settings(rl_login_ip_limit=3, rl_login_account_limit=3, rl_login_window_seconds=1)
        mgr1 = RedisManager(settings, client=shared_redis)
        mgr2 = RedisManager(settings, client=shared_redis)
        worker1 = DistributedRateLimiter(redis_manager=mgr1, secret_key=settings.auth_secret_key)
        worker2 = DistributedRateLimiter(redis_manager=mgr2, secret_key=settings.auth_secret_key)

        r1 = worker1.check_pair(category="login", ip="10.0.0.1", account="user@x.test", ip_limit=3, account_limit=3, window_seconds=1)
        r2 = worker2.check_pair(category="login", ip="10.0.0.1", account="user@x.test", ip_limit=3, account_limit=3, window_seconds=1)
        r3 = worker1.check_pair(category="login", ip="10.0.0.1", account="user@x.test", ip_limit=3, account_limit=3, window_seconds=1)
        r4 = worker2.check_pair(category="login", ip="10.0.0.1", account="user@x.test", ip_limit=3, account_limit=3, window_seconds=1)

        self.assertTrue(r1.allowed and r2.allowed and r3.allowed)
        self.assertFalse(r4.allowed)
        self.assertGreaterEqual(r4.retry_after, 1)

        # Privacy: zero plaintext email or raw IP in Redis keys
        for k in shared_redis.keys():
            self.assertNotIn("user@x.test", k)
            self.assertNotIn("10.0.0.1", k)

        # Expiration resets counter after window
        time.sleep(1.05)
        after_exp = worker2.check_pair(category="login", ip="10.0.0.1", account="user@x.test", ip_limit=3, account_limit=3, window_seconds=1)
        self.assertTrue(after_exp.allowed)

    def test_auth_endpoints_rate_limited_and_fail_closed(self) -> None:
        double = InMemoryRedisDouble()
        settings = self._make_settings()
        app = create_app(settings, redis_client=double)
        client = TestClient(app, headers={"Origin": "http://localhost:3000", "X-Requested-With": "BuzzFlow"})

        # Login: account limit=2, returns 429 with Retry-After + X-RateLimit-* headers
        for _ in range(2):
            res = client.post("/auth/login", json={"email": "victim@buzzflow.test", "password": "WrongPassword!1"})
            self.assertEqual(res.status_code, 401)
            self.assertIn("x-ratelimit-limit", {k.lower() for k in res.headers})

        throttled = client.post("/auth/login", json={"email": "victim@buzzflow.test", "password": "WrongPassword!1"})
        self.assertEqual(throttled.status_code, 429)
        self.assertIn("retry-after", {k.lower() for k in throttled.headers})

        # Independent categories: register still works even though login is throttled
        reg = client.post(
            "/auth/register",
            json={
                "full_name": "Fresh User",
                "email": "fresh@buzzflow.test",
                "password": "StrongPass!2026",
                "confirm_password": "StrongPass!2026",
            },
        )
        self.assertEqual(reg.status_code, 201)

        # Account limit on forgot-password (2/window)
        self.assertEqual(client.post("/auth/forgot-password", json={"email": "a@b.test"}).status_code, 200)
        self.assertEqual(client.post("/auth/forgot-password", json={"email": "a@b.test"}).status_code, 200)
        self.assertEqual(client.post("/auth/forgot-password", json={"email": "a@b.test"}).status_code, 429)

        # IP limit on reset-password (2/window)
        self.assertEqual(
            client.post(
                "/auth/reset-password",
                json={"token": "x" * 24, "new_password": "StrongPass!2026", "confirm_password": "StrongPass!2026"},
            ).status_code,
            400,
        )
        self.assertEqual(
            client.post(
                "/auth/reset-password",
                json={"token": "y" * 24, "new_password": "StrongPass!2026", "confirm_password": "StrongPass!2026"},
            ).status_code,
            400,
        )
        self.assertEqual(
            client.post(
                "/auth/reset-password",
                json={"token": "z" * 24, "new_password": "StrongPass!2026", "confirm_password": "StrongPass!2026"},
            ).status_code,
            429,
        )

        # Fail closed (HTTP 503) when Redis fails during request — never silent fallback!
        double.fail_with = ConnectionError("redis down")
        down_res = client.post("/auth/login", json={"email": "other@buzzflow.test", "password": "WrongPassword!1"})
        self.assertEqual(down_res.status_code, 503)

        health_down = client.get("/health")
        self.assertEqual(health_down.status_code, 503)
        self.assertEqual(health_down.json()["status"], "degraded")
        self.assertEqual(health_down.json()["redis"]["status"], "unavailable")

        # Recovery works cleanly
        double.fail_with = None
        recovered = client.post("/auth/resend-otp", json={"email": "other2@buzzflow.test"})
        self.assertEqual(recovered.status_code, 200)

    def test_business_api_rate_limiting_and_headers(self) -> None:
        double = InMemoryRedisDouble()
        settings = self._make_settings(rl_api_limit=3, rl_api_window_seconds=60)
        app = create_app(settings, redis_client=double)
        client = TestClient(app)

        for _ in range(3):
            res = client.get("/customers")
            self.assertEqual(res.status_code, 401)
            self.assertIn("x-ratelimit-remaining", {k.lower() for k in res.headers})

        throttled = client.get("/customers")
        self.assertEqual(throttled.status_code, 429)
        self.assertIn("retry-after", {k.lower() for k in throttled.headers})

    def test_bounded_memory_limiter_evicts_oldest(self) -> None:
        limiter = BoundedMemoryRateLimiter(max_keys=100)
        for i in range(150):
            limiter.check(f"key-{i}", limit=5, window_seconds=60)
        self.assertLessEqual(len(limiter._events), 100)

    def test_verify_email_and_resend_rate_limits_and_no_sensitive_keys(self) -> None:
        double = InMemoryRedisDouble()
        settings = self._make_settings()
        app = create_app(settings, redis_client=double)
        client = TestClient(app, headers={"Origin": "http://localhost:3000", "X-Requested-With": "BuzzFlow"})

        # verify-email account limit=2
        for _ in range(2):
            self.assertEqual(
                client.post("/auth/verify-email", json={"email": "otp@secret.test", "code": "123456"}).status_code,
                400,
            )
        self.assertEqual(
            client.post("/auth/verify-email", json={"email": "otp@secret.test", "code": "654321"}).status_code,
            429,
        )

        # resend-otp account limit=2
        for _ in range(2):
            self.assertEqual(
                client.post("/auth/resend-otp", json={"email": "resend@secret.test"}).status_code,
                200,
            )
        self.assertEqual(
            client.post("/auth/resend-otp", json={"email": "resend@secret.test"}).status_code,
            429,
        )

        # Verify no plaintext email, OTP, or password anywhere in Redis keys
        all_keys = " ".join(double.keys())
        for forbidden in ("otp@secret.test", "resend@secret.test", "123456", "654321", "StrongPass!2026"):
            self.assertNotIn(forbidden, all_keys)


if __name__ == "__main__":
    unittest.main()
