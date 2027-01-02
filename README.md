# BuzzFlow

BuzzFlow is a multi-workspace AI business productivity and workflow automation platform built with **Next.js 16**, **React 19**, **TypeScript**, **Tailwind CSS v4**, **FastAPI**, **SQLAlchemy 2.0**, **Alembic**, **Redis**, **Celery**, **ActivePieces**, and the **Anthropic Claude API**.

---

## Core Modules

- **Dashboard & Analytics** — workspace-scoped revenue, collected cash, outstanding/overdue balances, trends, and period comparisons (`7d`, `30d`, `90d`, `6m`, `12m`).
- **Customers** — CRUD, search, status filtering, duplicate email protection, and safe deletion checks.
- **Invoices** — line items, Decimal-safe server-calculated subtotal/tax/discount/total, status tracking, and overpayment guards.
- **Payments** — partial/full payments, automatic invoice balance reconciliation, and payment history.
- **Meetings** — scheduling, time-range validation, customer links, rescheduling, and cancellation.
- **Tasks** — priorities, statuses, due dates, completion timestamps, and filtering.
- **Notifications & Events** — workspace- and recipient-scoped in-app notifications backed by a validated `InternalEvent` contract.
- **Background Jobs** — Celery task lifecycle tracking (`PENDING` → `STARTED` → `RETRY` → `SUCCESS` / `FAILURE`) with safe read-only visibility at `/automation` → **Background Jobs**.
- **Automation Center** — event-driven workflow registry, ActivePieces webhook adapter, 6 timezone-aware reminder rules, HMAC-SHA256 inbound webhooks, and execution history.
- **AI Assistant** (`/ai-assistant`) — advisory-only Anthropic Claude workflows (business assistant, invoice follow-ups, customer drafts, meeting summaries, task prioritization, business insights, revenue analysis, and recommendations) with workspace/user-scoped history.

---

## Prerequisites

- **Node.js 20+** and **npm**
- **Python 3.12+**
- **Optional (for live infrastructure verification):**
  - **Docker Desktop** (for local Redis, PostgreSQL, and containerized API + Celery worker)
  - **SMTP credentials** (for live OTP / password-reset emails)
  - **ActivePieces instance** (for live workflow webhook execution)
  - **Anthropic API key** (for live Claude AI generation)

---

## Setup & Installation (Windows PowerShell)

```powershell
# 1. Install frontend dependencies
npm install

# 2. Install backend dependencies
python -m pip install -r backend\requirements.txt

# 3. Copy environment template (never commit .env.local!)
Copy-Item .env.example .env.local
```

Edit `.env.local` with your desired mode:
- **Mock preview mode (no backend needed):** `NEXT_PUBLIC_USE_MOCK_DATA=true`
- **Live API mode (local SQLite dev):**
  ```env
  NEXT_PUBLIC_API_URL=http://localhost:8000
  NEXT_PUBLIC_USE_MOCK_DATA=false
  NEXT_PUBLIC_AUTH_ENABLED=true
  ```

---

## Database Migrations (Alembic)

BuzzFlow maintains a linear migration chain (`0001` → `0006`):

1. `0001_initial_auth` — users, workspaces, workspace members, sessions, OTPs, password reset tokens
2. `0002_core_business_tables` — customers, invoices, invoice line items, payments, meetings, tasks
3. `0003_background_jobs_table` — Celery background jobs lifecycle table
4. `0004_notifications_table` — workspace- and recipient-scoped notifications
5. `0005_automation_tables` — automation workflows and executions
6. `0006_ai_interactions_table` — workspace- and user-scoped AI interaction history

Run migrations against PostgreSQL (or any SQLAlchemy `DATABASE_URL`):

```powershell
cd backend
$env:DATABASE_URL = "postgresql+psycopg://USER:PASS@127.0.0.1:5432/buzzflow"
python -m alembic -c alembic.ini upgrade head
python -m alembic -c alembic.ini heads
```

*(When `DATABASE_URL` is unset, FastAPI automatically uses the local SQLite file at `AUTH_SQLITE_PATH`, defaulting to `backend/buzzflow_auth.db`.)*

---

## Running Locally (Windows PowerShell)

```powershell
# Terminal 1 — FastAPI backend (http://localhost:8000)
cd backend
python -m uvicorn app.main:app --reload --port 8000

# Terminal 2 — Next.js frontend (http://localhost:3000)
npm run dev
```

*(Keep both frontend and backend on `localhost` — do not mix `localhost` and `127.0.0.1` — so `SameSite=Lax` session cookies work properly.)*

---

## Optional Infrastructure

### Redis & Celery Worker (Docker)

```powershell
# Start Redis only (loopback-bound to 127.0.0.1:6379)
docker compose -f docker-compose.redis.yml up -d redis

# Or start Redis + API + Celery worker together
docker compose -f docker-compose.redis.yml up -d --build

# Or run a standalone Celery worker locally on Windows (--pool=solo)
cd backend
$env:REDIS_URL = "redis://127.0.0.1:6379/0"
python -m celery -A app.core.celery_app.celery_app worker --loglevel=info --pool=solo -Q buzzflow
```

### Optional ActivePieces & Anthropic Claude

Set these server-side variables in `.env.local` (never expose API keys via `NEXT_PUBLIC_*`):

```env
# ActivePieces (Step 13)
ACTIVEPIECES_BASE_URL=
ACTIVEPIECES_WEBHOOK_BASE_URL=
ACTIVEPIECES_API_KEY=
AUTOMATION_WEBHOOK_SECRET=

# Anthropic Claude API (Step 14)
AI_ENABLED=true
ANTHROPIC_API_KEY=
ANTHROPIC_MODEL=claude-3-5-sonnet-20241022
```

---

## Running Verification Tests

```powershell
# Backend test suite (auth, SQLAlchemy, business CRUD, analytics, Redis, Celery, notifications, automation, AI)
python -m pytest backend/tests -v

# Frontend checks
npx tsc --noEmit
npm run lint
npm run build
```

Live Redis/Celery tests skip automatically when Docker/Redis is unavailable.

---

## Documentation Index

- [docs/AUTH.md](docs/AUTH.md) — Authentication, cookies, CSRF, OTP, password reset, and security validation
- [docs/ANALYTICS.md](docs/ANALYTICS.md) — `/analytics/summary` contract and financial calculations
- [docs/REDIS.md](docs/REDIS.md) — Redis connection pooling, Lua rate limiting, fail-closed policy, and health checks
- [docs/CELERY.md](docs/CELERY.md) — Background job lifecycle, retry policy, and `/api/v1/jobs`
- [docs/NOTIFICATIONS.md](docs/NOTIFICATIONS.md) — Notification API, `InternalEvent` contract, and Developer 2 handoff
- [docs/AUTOMATION.md](docs/AUTOMATION.md) — Workflow engine, ActivePieces adapter, reminders, and HMAC webhooks
- [docs/AI.md](docs/AI.md) — Anthropic Claude integration, advisory-only rules, and `/api/v1/ai`
