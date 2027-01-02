# BuzzFlow Redis Integration & Backend Hardening (Step 9)

## 1. Why Redis Is Used

Redis provides a shared, atomic, low-latency backing store across multiple FastAPI worker processes for:

- **Distributed rate limiting** on authentication and core business API endpoints.
- **Dependency health reporting** via `GET /health` without exposing credentials or DSNs.

(Background job queues such as Celery belong to Developer 2's automation milestone and are not implemented here.)

## 2. Local Redis Setup

BuzzFlow includes a minimal, Redis-only Compose file ([docker-compose.redis.yml](file:///c:/Users/arnav/OneDrive/Desktop/projects/buzzflow/docker-compose.redis.yml)) using `redis:7-alpine`, bound strictly to `127.0.0.1:6379`, with:

- Append-only persistence (`--appendonly yes`) backed by the `buzzflow_redis_data` volume.
- Memory cap (`--maxmemory 128mb`) and eviction policy (`--maxmemory-policy volatile-ttl`).
- Built-in health check (`redis-cli ping`) and `restart: unless-stopped`.

## 3. Dependency Installation

Activate your backend Python environment (if using a virtualenv), then install from `backend/requirements.txt`:

```powershell
python -m pip install "redis>=5.0.0"
python -c "import redis; print(redis.__version__)"
```

`backend/requirements.txt` pins `redis==8.2.1` (verified locally).

## 4. Environment Variables

Safe placeholders are documented in `.env.example` (now tracked in Git via `!.env.example` in `.gitignore`, while `.env`, `.env.local`, and secret files remain ignored).

| Variable | Default | Purpose |
|---|---|---|
| `REDIS_URL` | `""` | Redis connection URL (e.g. `redis://127.0.0.1:6379/0`). Leave empty for local bounded in-memory limiting. |
| `REDIS_SOCKET_TIMEOUT_SECONDS` | `2.0` | Per-command socket timeout. |
| `REDIS_CONNECT_TIMEOUT_SECONDS` | `2.0` | Connection establishment timeout. |
| `REDIS_MAX_CONNECTIONS` | `20` | Connection-pool cap per FastAPI worker. |
| `REDIS_HEALTH_CACHE_SECONDS` | `5.0` | TTL cache for `PING` probes during `/health` requests. |
| `REDIS_KEY_PREFIX` | `buzzflow` | Namespace prefix for rate-limit keys. |
| `REDIS_FAIL_CLOSED` | `true` | Return HTTP `503` on rate-limited endpoints when configured Redis is unavailable. |
| `RATE_LIMIT_MEMORY_MAX_KEYS` | `10000` | LRU cap for the in-memory limiter (used only when `REDIS_URL` is empty). |

Auth and API threshold variables (`RL_LOGIN_*`, `RL_REGISTER_*`, `RL_VERIFY_*`, `RL_RESEND_*`, `RL_FORGOT_*`, `RL_RESET_*`, `RL_API_*`) are also listed in `.env.example`.

## 5. Starting and Stopping Redis (Windows PowerShell)

Ensure Docker Desktop is running, then:

```powershell
# Start Redis
docker compose -f docker-compose.redis.yml up -d

# Check container status and logs
docker compose -f docker-compose.redis.yml ps
docker compose -f docker-compose.redis.yml logs --tail 50

# Confirm PING responds
docker exec buzzflow-redis redis-cli ping

# Stop Redis (preserving volume data)
docker compose -f docker-compose.redis.yml down
```

Then set in `.env.local` (never commit `.env.local`):

```env
REDIS_URL=redis://127.0.0.1:6379/0
REDIS_FAIL_CLOSED=true
```

## 6. Health Checks (`GET /health`)

`GET /health` verifies the application, database (`SELECT 1`), and Redis (`PING`, cached for `REDIS_HEALTH_CACHE_SECONDS`). It never returns DSNs, passwords, credentials, or stack traces.

| Scenario | HTTP Status | `status` | `redis.status` |
|---|---:|---|---|
| DB healthy, Redis healthy | `200` | `ok` | `healthy` |
| DB healthy, `REDIS_URL` unset | `200` | `ok` | `unconfigured` |
| DB healthy, Redis configured & unreachable | `503` | `degraded` | `unavailable` |
| DB unreachable | `503` | `unavailable` | `healthy` / `unavailable` / `unconfigured` |

## 7. Distributed Rate Limiting Architecture

- **Connection manager:** `backend/app/core/redis_client.py` (`RedisManager`) pools connections per FastAPI worker (`health_check_interval=30`) and shuts down cleanly inside FastAPI's `lifespan` hook.
- **Rate limiter:** `backend/app/core/rate_limit.py` (`DistributedRateLimiter`) protects auth routes via dual IP + account/IP+account controls (`check_pair`) and core business routes via middleware.
- **CORS headers:** `Retry-After`, `X-RateLimit-Limit`, `X-RateLimit-Remaining`, and `X-RateLimit-Reset` are exposed via `CORSMiddleware`.

| Endpoint / Prefix | IP / Actor Limit | Account / Scoped Limit | Window |
|---|---:|---:|---:|
| `POST /auth/login` | `20` | `10` (`ip\|email`, avoids cross-IP DoS lockout) | `900s` |
| `POST /auth/register` | `10` | `5` (`email`) | `3600s` |
| `POST /auth/verify-email` | `20` | `10` (`ip\|email`) | `900s` |
| `POST /auth/resend-otp` | `10` | `5` (`email`) | `900s` |
| `POST /auth/forgot-password` | `10` | `5` (`email`) | `900s` |
| `POST /auth/reset-password` | `10` | — | `900s` |
| `/customers`, `/invoices`, `/payments`, `/meetings`, `/tasks`, `/analytics`, `/workspaces` | `120` per hashed session actor / IP | — | `60s` |

## 8. Lua Atomicity

Every distributed check executes a single-round-trip Lua script (`_ATOMIC_RATE_LIMIT_LUA`) via `eval`:

1. `INCR` creates or increments the counter atomically.
2. `PEXPIRE` sets the millisecond window **only when `current == 1`** (subsequent hits do not reset the expiry).
3. `PTTL` returns the remaining TTL (and defensively restores `PEXPIRE` if a key ever lacks a TTL).

## 9. HMAC-Based Key Privacy

`hash_rate_limit_identifier` normalizes (`strip().lower()`) and hashes every IP, email, and session token with **HMAC-SHA256** keyed by `AUTH_SECRET_KEY`, truncating to 24 hex characters:

```text
<REDIS_KEY_PREFIX>:rl:<category>:<scope>:<hmac_sha256_24>
```

Plaintext emails, IPs, passwords, OTPs, reset tokens, and raw session cookies are **never** stored in Redis keys or written to logs.

## 10. Fail-Closed Behavior

When `REDIS_URL` is configured and Redis is unreachable, times out, or returns a command error:

- With `REDIS_FAIL_CLOSED=true` (default), rate-limited endpoints return **HTTP `503 Service Unavailable`**.
- The backend **never** silently falls back to an unbounded in-memory limiter.
- Error logs record only the exception class name (e.g. `ConnectionError`, `TimeoutError`), never Redis URLs or passwords.

When `REDIS_URL` is empty (local SQLite dev / tests without Redis), `BoundedMemoryRateLimiter` enforces an LRU-bounded in-memory window capped at `RATE_LIMIT_MEMORY_MAX_KEYS` (`10000`).

## 11. Redis Failure and Recovery

`redis.ConnectionPool.from_url` initializes lazily, so `RedisManager` retains its pooled client even if Redis is briefly unavailable during startup or disconnects mid-traffic. As soon as Redis responds again to a `PING` or rate-limit `eval`:

1. `mark_healthy()` clears `_last_error`, updates the cached health status to `"healthy"`, and logs `"Redis connection recovered."` (or `"Redis command succeeded; connection recovered."`).
2. Rate limiting and `GET /health` resume automatically without restarting FastAPI.

## 12. Testing Commands

```powershell
# Full backend suite (unit, mocked Redis, real redis-py policy tests, auth, business CRUD, analytics)
python -m pytest -q

# Redis unit tests (InMemoryRedisDouble)
python -m pytest backend/tests/test_redis_rate_limit.py -v

# Real redis-py policy + live Redis server integration tests
# (LiveRedisIntegrationTestCase runs automatically when Redis is reachable at TEST_REDIS_URL)
$env:TEST_REDIS_URL = "redis://127.0.0.1:6379/0"
python -m pytest backend/tests/test_redis_integration.py -v
```

## 13. Troubleshooting

- **`failed to connect to the docker API at npipe:////./pipe/dockerDesktopLinuxEngine`**: Start Docker Desktop, wait until the engine is ready, then re-run `docker compose -f docker-compose.redis.yml up -d`.
- **HTTP `503` on `/auth/*` or `/customers` with `REDIS_URL` set**: Redis is unreachable and `REDIS_FAIL_CLOSED=true` is doing its job. Check `docker compose -f docker-compose.redis.yml ps` and `GET /health`.
- **`X-RateLimit-*` headers missing in browser JS**: Ensure the frontend runs against an origin in `ALLOWED_ORIGINS` (`http://localhost:3000` by default) and do not mix `localhost` with `127.0.0.1`.
- **Rate-limit counters reset after restart in local dev**: Either `REDIS_URL` is unset (in-memory mode) or the Docker volume `buzzflow_redis_data` was removed (`docker compose down -v`).

## Current Verification Status

- **`redis` Python client:** Installed and verified (`redis==8.2.1`), pinned in `backend/requirements.txt`.
- **Redis unit & mocked tests (`test_redis_rate_limit.py`):** Verified locally.
- **Real `redis-py` policy tests (`RealRedisClientPolicyTestCase`):** Verified locally (HMAC determinism, Scenario D unconfigured memory fallback, Scenario B unreachable-port fail-closed `503` with zero secret leak).
- **Live Redis server integration (`LiveRedisIntegrationTestCase`):** **BLOCKED** — Docker Desktop daemon is not running locally and `redis-server` is not installed. Run the command in Section 12 once Docker Desktop is started.
