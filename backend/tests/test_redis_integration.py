from __future__ import annotations

import logging
import os
import sys
import threading
import time
import unittest
import uuid
from concurrent.futures import ThreadPoolExecutor
from io import StringIO
from pathlib import Path

BACKEND_ROOT = Path(__file__).resolve().parents[1]
if str(BACKEND_ROOT) not in sys.path:
    sys.path.insert(0, str(BACKEND_ROOT))

import redis  # noqa: E402
from fastapi.testclient import TestClient  # noqa: E402

from app.core.config import Settings  # noqa: E402
from app.core.rate_limit import DistributedRateLimiter, hash_rate_limit_identifier  # noqa: E402
from app.core.redis_client import RedisManager  # noqa: E402
from app.main import create_app  # noqa: E402

LIVE_REDIS_URL = os.getenv("TEST_REDIS_URL", "redis://127.0.0.1:6379/0")


def _can_reach_redis(url: str) -> bool:
    client = None
    try:
        client = redis.Redis.from_url(url, socket_timeout=0.5, socket_connect_timeout=0.5)
        return bool(client.ping())
    except Exception:
        return False
    finally:
        if client is not None:
            try:
                client.close()
            except Exception:
                pass


_LIVE_REDIS_AVAILABLE = _can_reach_redis(LIVE_REDIS_URL)


class RealRedisClientPolicyTestCase(unittest.TestCase):
    """
    Tests that exercise the real `redis-py` package without requiring a running
    Redis daemon (pool initialization, fail-closed on unreachable port, safe
    logging, unconfigured memory fallback, and HMAC determinism).
    """

    def test_hmac_key_privacy_and_determinism(self) -> None:
        secret = "step9-hmac-secret-key"
        d1 = hash_rate_limit_identifier("Alice@Example.COM", secret)
        d2 = hash_rate_limit_identifier("  alice@example.com  ", secret)
        d3 = hash_rate_limit_identifier("bob@example.com", secret)
        self.assertEqual(d1, d2)
        self.assertNotEqual(d1, d3)
        self.assertEqual(len(d1), 24)
        self.assertNotIn("alice", d1.lower())

    def test_scenario_d_unconfigured_redis_uses_bounded_memory(self) -> None:
        settings = Settings(
            environment="testing",
            database_path=":memory:",
            auth_secret_key="unconfigured-redis-test-key-32b!",
            allowed_origins=["http://localhost:3000"],
            session_cookie_secure=False,
            redis_url="",
            rl_api_limit=2,
            rl_api_window_seconds=60,
        )
        app = create_app(settings)
        with TestClient(app) as client:
            health = client.get("/health")
            self.assertEqual(health.status_code, 200)
            self.assertEqual(health.json()["status"], "ok")
            self.assertEqual(health.json()["redis"]["status"], "unconfigured")
            self.assertIsNone(app.state.redis_manager.client)

            self.assertEqual(client.get("/customers").status_code, 401)
            self.assertEqual(client.get("/customers").status_code, 401)
            throttled = client.get("/customers")
            self.assertEqual(throttled.status_code, 429)
            self.assertIn("retry-after", {k.lower() for k in throttled.headers})

    def test_scenario_b_real_redis_unreachable_fails_closed_without_secret_leak(self) -> None:
        # Port 6399 is closed locally; exercises real redis-py ConnectionPool + timeout.
        settings = Settings(
            environment="testing",
            database_path=":memory:",
            auth_secret_key="unreachable-redis-test-key-32b!",
            allowed_origins=["http://localhost:3000"],
            session_cookie_secure=False,
            redis_url="redis://:topsecretpw@127.0.0.1:6399/0",
            redis_socket_timeout_seconds=0.25,
            redis_connect_timeout_seconds=0.25,
            redis_max_connections=5,
            redis_health_cache_seconds=5.0,
            redis_fail_closed=True,
        )
        app = create_app(settings)

        buf = StringIO()
        handler = logging.StreamHandler(buf)
        log = logging.getLogger("buzzflow.redis")
        log.addHandler(handler)
        log.setLevel(logging.INFO)
        try:
            with TestClient(
                app,
                headers={"Origin": "http://localhost:3000", "X-Requested-With": "BuzzFlow"},
            ) as client:
                self.assertIsNotNone(app.state.redis_manager.client)

                health = client.get("/health")
                self.assertEqual(health.status_code, 503)
                self.assertEqual(health.json()["status"], "degraded")
                self.assertEqual(health.json()["database"]["status"], "healthy")
                self.assertEqual(health.json()["redis"]["status"], "unavailable")
                self.assertNotIn("topsecretpw", health.text)
                self.assertNotIn("redis://", health.text)

                auth_res = client.post(
                    "/auth/login",
                    json={"email": "nobody@buzzflow.test", "password": "WrongPassword!1"},
                )
                self.assertEqual(auth_res.status_code, 503)

                api_res = client.get("/customers")
                self.assertEqual(api_res.status_code, 503)
        finally:
            log.removeHandler(handler)

        logged = buf.getvalue()
        self.assertNotIn("topsecretpw", logged)
        self.assertNotIn("redis://", logged)
        self.assertNotIn("nobody@buzzflow.test", logged)


@unittest.skipUnless(
    _LIVE_REDIS_AVAILABLE,
    f"Live Redis server not reachable at {LIVE_REDIS_URL}. Start docker-compose.redis.yml to run.",
)
class LiveRedisIntegrationTestCase(unittest.TestCase):
    """Real Redis server verification (Lua atomicity, shared workers, concurrency, TTL, privacy)."""

    def setUp(self) -> None:
        self.prefix = f"buzzflow_it_{uuid.uuid4().hex[:8]}"
        self.cleanup_client = redis.Redis.from_url(LIVE_REDIS_URL, decode_responses=True)
        self.settings = Settings(
            environment="testing",
            database_path=":memory:",
            auth_secret_key="live-redis-integration-secret-32b!",
            allowed_origins=["http://localhost:3000"],
            session_cookie_secure=False,
            redis_url=LIVE_REDIS_URL,
            redis_key_prefix=self.prefix,
            redis_health_cache_seconds=0.0,
            redis_fail_closed=True,
            rl_login_ip_limit=5,
            rl_login_account_limit=3,
            rl_login_window_seconds=60,
            rl_register_ip_limit=4,
            rl_register_account_limit=2,
            rl_register_window_seconds=60,
            rl_verify_ip_limit=4,
            rl_verify_account_limit=2,
            rl_verify_window_seconds=60,
            rl_resend_ip_limit=4,
            rl_resend_account_limit=2,
            rl_resend_window_seconds=60,
            rl_forgot_ip_limit=4,
            rl_forgot_account_limit=2,
            rl_forgot_window_seconds=60,
            rl_reset_ip_limit=2,
            rl_reset_window_seconds=60,
            rl_api_limit=4,
            rl_api_window_seconds=60,
        )

    def tearDown(self) -> None:
        keys = list(self.cleanup_client.scan_iter(match=f"{self.prefix}:*"))
        if keys:
            self.cleanup_client.delete(*keys)
        self.cleanup_client.close()

    def test_lua_atomicity_ttl_not_reset_and_expiration(self) -> None:
        mgr = RedisManager(self.settings)
        try:
            self.assertEqual(mgr.connect(), "healthy")
            limiter = DistributedRateLimiter(
                redis_manager=mgr,
                secret_key=self.settings.auth_secret_key,
                key_prefix=self.prefix,
            )
            key = limiter.build_key("test", "ip", "203.0.113.10")
            r1 = limiter.check_key(key, limit=2, window_seconds=2)
            ttl1 = self.cleanup_client.pttl(key)
            self.assertTrue(r1.allowed)
            self.assertEqual(r1.backend, "redis")
            self.assertEqual(r1.remaining, 1)
            self.assertGreater(ttl1, 0)

            time.sleep(0.35)
            r2 = limiter.check_key(key, limit=2, window_seconds=2)
            ttl2 = self.cleanup_client.pttl(key)
            self.assertTrue(r2.allowed)
            self.assertEqual(r2.remaining, 0)
            # Subsequent hit must NOT reset TTL back up to 2000ms.
            self.assertLess(ttl2, ttl1)

            r3 = limiter.check_key(key, limit=2, window_seconds=2)
            self.assertFalse(r3.allowed)
            self.assertGreaterEqual(r3.retry_after, 1)

            time.sleep(2.05)
            r4 = limiter.check_key(key, limit=2, window_seconds=2)
            self.assertTrue(r4.allowed)
        finally:
            mgr.close()

    def test_shared_counters_across_independent_workers_and_key_privacy(self) -> None:
        mgr1 = RedisManager(self.settings)
        mgr2 = RedisManager(self.settings)
        try:
            self.assertEqual(mgr1.connect(), "healthy")
            self.assertEqual(mgr2.connect(), "healthy")
            w1 = DistributedRateLimiter(
                redis_manager=mgr1,
                secret_key=self.settings.auth_secret_key,
                key_prefix=self.prefix,
            )
            w2 = DistributedRateLimiter(
                redis_manager=mgr2,
                secret_key=self.settings.auth_secret_key,
                key_prefix=self.prefix,
            )
            email = "private.user@buzzflow.test"
            ip = "198.51.100.42"
            res = [
                w1.check_pair(category="login", ip=ip, account=email, ip_limit=3, account_limit=3, window_seconds=30),
                w2.check_pair(category="login", ip=ip, account=email, ip_limit=3, account_limit=3, window_seconds=30),
                w1.check_pair(category="login", ip=ip, account=email, ip_limit=3, account_limit=3, window_seconds=30),
                w2.check_pair(category="login", ip=ip, account=email, ip_limit=3, account_limit=3, window_seconds=30),
            ]
            self.assertEqual([r.allowed for r in res], [True, True, True, False])

            stored_keys = list(self.cleanup_client.scan_iter(match=f"{self.prefix}:*"))
            self.assertTrue(stored_keys)
            for key in stored_keys:
                self.assertNotIn(email, key)
                self.assertNotIn(ip, key)
        finally:
            mgr1.close()
            mgr2.close()

    def test_concurrent_requests_cannot_exceed_limit(self) -> None:
        mgr = RedisManager(self.settings)
        try:
            self.assertEqual(mgr.connect(), "healthy")
            limiter = DistributedRateLimiter(
                redis_manager=mgr,
                secret_key=self.settings.auth_secret_key,
                key_prefix=self.prefix,
            )
            key = limiter.build_key("conc", "ip", "192.0.2.55")
            limit = 5
            total = 20
            barrier = threading.Barrier(total)

            def hit(_idx: int) -> bool:
                barrier.wait()
                return limiter.check_key(key, limit=limit, window_seconds=30).allowed

            with ThreadPoolExecutor(max_workers=total) as pool:
                results = list(pool.map(hit, range(total)))

            self.assertEqual(results.count(True), limit)
            self.assertEqual(results.count(False), total - limit)
        finally:
            mgr.close()

    def test_live_app_auth_and_business_api_rate_limits(self) -> None:
        app = create_app(self.settings)
        with TestClient(
            app,
            headers={"Origin": "http://localhost:3000", "X-Requested-With": "BuzzFlow"},
        ) as client:
            health = client.get("/health")
            self.assertEqual(health.status_code, 200)
            self.assertEqual(health.json()["redis"]["status"], "healthy")

            for _ in range(3):
                r = client.post(
                    "/auth/login",
                    json={"email": "live@buzzflow.test", "password": "WrongPassword!1"},
                )
                self.assertEqual(r.status_code, 401)
            blocked = client.post(
                "/auth/login",
                json={"email": "live@buzzflow.test", "password": "WrongPassword!1"},
            )
            self.assertEqual(blocked.status_code, 429)
            self.assertIn("retry-after", {k.lower() for k in blocked.headers})

            for _ in range(4):
                self.assertEqual(client.get("/customers").status_code, 401)
            api_blocked = client.get("/customers")
            self.assertEqual(api_blocked.status_code, 429)

            raw_keys = " ".join(self.cleanup_client.scan_iter(match=f"{self.prefix}:*"))
            self.assertNotIn("live@buzzflow.test", raw_keys)
            self.assertNotIn("WrongPassword!1", raw_keys)


if __name__ == "__main__":
    unittest.main()
