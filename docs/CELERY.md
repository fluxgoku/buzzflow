# BuzzFlow Celery Background Job Infrastructure (Step 10)

This milestone adds a reusable, Redis-backed **Celery** background job foundation for BuzzFlow. It is strictly infrastructure — actual automation workflows, ActivePieces triggers, Claude AI jobs, reminders, summaries, and webhook handlers belong to Developer 2.

## 1. Architecture Overview

- **Celery app factory:** [celery_app.py](file:///c:/Users/arnav/OneDrive/Desktop/projects/buzzflow/backend/app/core/celery_app.py) creates the `buzzflow` Celery app lazily without blocking FastAPI startup or eagerly connecting to Redis.
- **Task policy & config:** [task_config.py](file:///c:/Users/arnav/OneDrive/Desktop/projects/buzzflow/backend/app/core/task_config.py) centralizes JSON serialization, UTC settings, timeouts, retry classification, exponential backoff, error sanitization, and result metadata filtering.
- **Worker modules:** [health.py](file:///c:/Users/arnav/OneDrive/Desktop/projects/buzzflow/backend/app/workers/health.py) (`buzzflow.health.ping` + `check_worker_health`) and [example_tasks.py](file:///c:/Users/arnav/OneDrive/Desktop/projects/buzzflow/backend/app/workers/example_tasks.py) (`buzzflow.example.noop`, `buzzflow.example.echo_safe`, `buzzflow.example.flaky_check`).
- **Persistence:** `BackgroundJob` SQLAlchemy model (`background_jobs` table) in [sqlalchemy_models.py](file:///c:/Users/arnav/OneDrive/Desktop/projects/buzzflow/backend/app/models/sqlalchemy_models.py) and Alembic migration [0003_background_jobs_table.py](file:///c:/Users/arnav/OneDrive/Desktop/projects/buzzflow/backend/alembic/versions/0003_background_jobs_table.py).
- **Lifecycle service:** [job_service.py](file:///c:/Users/arnav/OneDrive/Desktop/projects/buzzflow/backend/app/services/job_service.py) (`JobService`) reuses `BusinessDatabase` (zero duplicate engines).
- **Status API:** [jobs.py](file:///c:/Users/arnav/OneDrive/Desktop/projects/buzzflow/backend/app/api/routes/jobs.py) (`GET /api/v1/jobs`, `GET /api/v1/jobs/{task_id}`), protected by `require_workspace_access` and Step 9's distributed rate limiter.

## 2. Task Lifecycle

```text
PENDING -> STARTED -> SUCCESS
                  \-> RETRY -> STARTED -> ... -> SUCCESS / FAILURE
                  \-> FAILURE
```

Tracked fields in `background_jobs`:
- `task_id` (unique, validated by `TASK_ID_PATTERN`)
- `task_name`
- `workspace_id` (FK to `workspaces.id`, `ON DELETE CASCADE`)
- `created_by_user_id` (FK to `users.id`, `ON DELETE SET NULL`)
- `status`, `attempts`, `max_retries`
- `result_meta` (sanitized JSON only; sensitive keys stripped)
- `error_code`, `error_message` (single-line sanitized; URLs/credentials/tracebacks stripped)
- `created_at`, `started_at`, `completed_at`, `updated_at` (UTC)

## 3. Retry & Failure Policy

- **Retryable failures (`RetryableTaskError`, `ConnectionError`, `TimeoutError`, `OSError`):** retried via `BuzzFlowBaseTask.retry_or_fail(...)` with deterministic exponential backoff `min(max_seconds, base_seconds * 2^attempt)`.
- **Non-retryable failures (`NonRetryableTaskError`, `ValueError`, `TypeError`, `KeyError`, `PermissionError`):** fail immediately without retrying.
- **Safety:** Task failures and DB persistence errors inside lifecycle hooks are logged safely and never crash the worker.

## 4. Environment Variables

Defaults are configured in `.env.example` (`CELERY_BROKER_URL` and `CELERY_RESULT_BACKEND` fall back to `REDIS_URL` when unset):

| Variable | Default | Purpose |
|---|---|---|
| `CELERY_BROKER_URL` | `REDIS_URL` | Redis broker URL |
| `CELERY_RESULT_BACKEND` | `CELERY_BROKER_URL` | Redis result backend URL |
| `CELERY_DEFAULT_QUEUE` | `buzzflow` | Default queue name |
| `CELERY_WORKER_PREFETCH_MULTIPLIER` | `1` | Fair task dispatch |
| `CELERY_TASK_ACKS_LATE` | `true` | Acknowledge after execution completes |
| `CELERY_TASK_REJECT_ON_WORKER_LOST` | `true` | Requeue if a worker process crashes |
| `CELERY_RESULT_EXPIRES_SECONDS` | `86400` | Result TTL (24h) |
| `CELERY_TASK_SOFT_TIME_LIMIT_SECONDS` | `60` | Soft execution timeout |
| `CELERY_TASK_TIME_LIMIT_SECONDS` | `120` | Hard execution timeout |
| `CELERY_BROKER_CONNECTION_TIMEOUT_SECONDS` | `5.0` | Broker connect timeout |
| `CELERY_BROKER_CONNECTION_RETRY_ON_STARTUP` | `true` | Retry broker on worker startup |
| `CELERY_BROKER_CONNECTION_MAX_RETRIES` | `5` | Broker reconnect cap |
| `CELERY_TASK_MAX_RETRIES` | `3` | Default task retry cap |
| `CELERY_RETRY_BACKOFF_BASE_SECONDS` | `2` | Exponential backoff base |
| `CELERY_RETRY_BACKOFF_MAX_SECONDS` | `60` | Exponential backoff cap |
| `CELERY_TASK_ALWAYS_EAGER` | `false` | Test-only synchronous execution |

## 5. Running Locally (Windows PowerShell)

```powershell
# Start Redis only
docker compose -f docker-compose.redis.yml up -d redis

# Or start Redis + API + Celery worker (single shared Redis service, loopback-only)
docker compose -f docker-compose.redis.yml up -d --build

# Run a standalone worker locally (use --pool=solo on Windows)
cd backend
$env:REDIS_URL = "redis://127.0.0.1:6379/0"
python -m celery -A app.core.celery_app.celery_app worker --loglevel=info --pool=solo -Q buzzflow
```

## 6. Job Status API

Both endpoints require authentication, a valid `X-Workspace-Id` header with verified membership (`require_workspace_access`), and are covered by Step 9's distributed rate limiter:

- `GET /api/v1/jobs?status=SUCCESS&task_name=...&limit=50&offset=0`
- `GET /api/v1/jobs/{task_id}`

Security guarantees:
- Invalid `task_id` format returns `400`.
- Missing or cross-workspace `task_id` returns `404` (no existence leak).
- Responses never expose broker URLs, Redis credentials, or raw stack traces.

## 7. Testing Commands

```powershell
python -m pytest backend/tests/test_celery_jobs.py -v
python -m pytest backend/tests -v
```

`LiveCeleryRedisIntegrationTestCase` runs automatically only when a live Redis server is reachable at `TEST_REDIS_URL` (default `redis://127.0.0.1:6379/0`).

## 8. Current Verification Status

- **Dependency:** `celery==5.7.0` installed locally and pinned in `backend/requirements.txt`.
- **Unit, eager-execution & API tests (`test_celery_jobs.py`):** Verified locally.
- **Live Redis broker / standalone Celery worker:** **BLOCKED** — Docker Desktop daemon is not running locally and `redis-server` is not installed. Run the commands in Sections 5 and 7 once Docker Desktop is started.
