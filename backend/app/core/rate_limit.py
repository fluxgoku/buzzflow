from __future__ import annotations

import hashlib
import hmac
import math
import threading
import time
from collections import OrderedDict, deque
from dataclasses import dataclass

from app.core.redis_client import RedisManager, RedisUnavailableError

# Atomic fixed-window counter with exact millisecond TTL via Redis Lua script.
# Guarantees INCR and PEXPIRE execute atomically across multiple FastAPI workers.
_ATOMIC_RATE_LIMIT_LUA = """
local current = redis.call('INCR', KEYS[1])
if current == 1 then
    redis.call('PEXPIRE', KEYS[1], ARGV[1])
end
local ttl = redis.call('PTTL', KEYS[1])
if ttl < 0 then
    redis.call('PEXPIRE', KEYS[1], ARGV[1])
    ttl = tonumber(ARGV[1])
end
return {current, ttl}
"""


@dataclass(frozen=True)
class RateLimitResult:
    allowed: bool
    limit: int
    remaining: int
    retry_after: int
    reset_at: int
    backend: str

    def to_headers(self) -> dict[str, str]:
        headers = {
            "X-RateLimit-Limit": str(self.limit),
            "X-RateLimit-Remaining": str(max(0, self.remaining)),
            "X-RateLimit-Reset": str(self.reset_at),
        }
        if not self.allowed:
            headers["Retry-After"] = str(max(1, self.retry_after))
        return headers


def hash_rate_limit_identifier(value: str, secret_key: str) -> str:
    """
    HMAC-SHA256 hash an identifier (IP, email, or user_id) so zero PII or raw
    credentials ever appear in Redis keys or operational logs.
    """
    normalized = value.strip().lower().encode("utf-8")
    digest = hmac.new(secret_key.encode("utf-8"), normalized, hashlib.sha256).hexdigest()
    return digest[:24]


class BoundedMemoryRateLimiter:
    """
    Bounded in-memory sliding-window rate limiter strictly for local dev/tests
    when `REDIS_URL` is NOT configured. Evicts oldest keys at `max_keys` so
    memory usage is strictly bounded.
    """

    def __init__(self, max_keys: int = 10_000) -> None:
        self._max_keys = max(100, max_keys)
        self._events: OrderedDict[str, deque[float]] = OrderedDict()
        self._lock = threading.Lock()

    def check(self, key: str, *, limit: int, window_seconds: int) -> RateLimitResult:
        now = time.monotonic()
        wall_now = time.time()
        cutoff = now - window_seconds
        with self._lock:
            bucket = self._events.get(key)
            if bucket is None:
                if len(self._events) >= self._max_keys:
                    self._events.popitem(last=False)
                bucket = deque()
                self._events[key] = bucket
            else:
                self._events.move_to_end(key)

            while bucket and bucket[0] <= cutoff:
                bucket.popleft()

            if len(bucket) >= limit:
                retry_after = max(1, math.ceil(bucket[0] + window_seconds - now))
                return RateLimitResult(
                    allowed=False,
                    limit=limit,
                    remaining=0,
                    retry_after=retry_after,
                    reset_at=int(wall_now + retry_after),
                    backend="memory",
                )

            bucket.append(now)
            reset_in = max(1, math.ceil(bucket[0] + window_seconds - now))
            return RateLimitResult(
                allowed=True,
                limit=limit,
                remaining=max(0, limit - len(bucket)),
                retry_after=0,
                reset_at=int(wall_now + reset_in),
                backend="memory",
            )

    def allow(self, key: str, *, limit: int, window_seconds: int) -> tuple[bool, int]:
        res = self.check(key, limit=limit, window_seconds=window_seconds)
        return res.allowed, res.retry_after

    def reset(self) -> None:
        with self._lock:
            self._events.clear()


# Backwards-compatible alias for any callers importing the previous class name.
SlidingWindowRateLimiter = BoundedMemoryRateLimiter


class DistributedRateLimiter:
    """
    Redis-backed distributed rate limiter shared across multiple FastAPI workers.

    - When `REDIS_URL` is configured: executes an atomic Lua script (`INCR` + `PEXPIRE`
      + `PTTL`). Fails closed (`RedisUnavailableError` -> HTTP 503) if Redis is
      unreachable/times out when `fail_closed=True`. NEVER silently switches to an
      unbounded in-memory limiter.
    - When `REDIS_URL` is NOT configured (local dev/tests): uses the bounded
      `BoundedMemoryRateLimiter`.
    """

    def __init__(
        self,
        *,
        redis_manager: RedisManager,
        secret_key: str,
        key_prefix: str = "buzzflow",
        fail_closed: bool = True,
        memory_max_keys: int = 10_000,
    ) -> None:
        self._redis = redis_manager
        self._secret_key = secret_key
        self._prefix = key_prefix
        self._fail_closed = fail_closed
        self._memory = BoundedMemoryRateLimiter(max_keys=memory_max_keys)

    def build_key(self, category: str, scope: str, raw_identifier: str) -> str:
        hashed = hash_rate_limit_identifier(raw_identifier, self._secret_key)
        return f"{self._prefix}:rl:{category}:{scope}:{hashed}"

    def check_key(self, key: str, *, limit: int, window_seconds: int) -> RateLimitResult:
        if not self._redis.is_configured:
            return self._memory.check(key, limit=limit, window_seconds=window_seconds)

        client = self._redis.client
        if client is None:
            if self._fail_closed:
                raise RedisUnavailableError("Rate limiting service is unavailable.")
            return self._memory.check(key, limit=limit, window_seconds=window_seconds)

        window_ms = max(1, int(window_seconds * 1000))
        try:
            raw_count, raw_ttl_ms = client.eval(_ATOMIC_RATE_LIMIT_LUA, 1, key, window_ms)
            count = int(raw_count)
            ttl_ms = max(1, int(raw_ttl_ms))
            retry_after = max(1, math.ceil(ttl_ms / 1000))
            self._redis.mark_healthy()
            allowed = count <= limit
            return RateLimitResult(
                allowed=allowed,
                limit=limit,
                remaining=max(0, limit - count),
                retry_after=0 if allowed else retry_after,
                reset_at=int(time.time() + retry_after),
                backend="redis",
            )
        except Exception as exc:
            self._redis.mark_error(exc)
            if self._fail_closed:
                raise RedisUnavailableError("Rate limiting service is unavailable.") from exc
            return self._memory.check(key, limit=limit, window_seconds=window_seconds)

    def check_pair(
        self,
        *,
        category: str,
        ip: str,
        account: str | None = None,
        ip_limit: int,
        account_limit: int | None = None,
        window_seconds: int,
        account_scope: str = "acct",
    ) -> RateLimitResult:
        """
        Enforce BOTH IP-based and account-based limits (when provided) so callers
        cannot bypass throttling by rotating only one identifier.
        """
        ip_key = self.build_key(category, "ip", ip)
        ip_res = self.check_key(ip_key, limit=ip_limit, window_seconds=window_seconds)
        if not ip_res.allowed:
            return ip_res

        if account and account_limit is not None:
            acct_key = self.build_key(category, account_scope, account)
            acct_res = self.check_key(acct_key, limit=account_limit, window_seconds=window_seconds)
            if not acct_res.allowed:
                return acct_res
            return acct_res if acct_res.remaining < ip_res.remaining else ip_res

        return ip_res

    def allow(self, key: str, *, limit: int, window_seconds: int) -> tuple[bool, int]:
        res = self.check_key(key, limit=limit, window_seconds=window_seconds)
        return res.allowed, res.retry_after

    def reset(self) -> None:
        self._memory.reset()
