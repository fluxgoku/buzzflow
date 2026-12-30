# BuzzFlow Authentication & User Management (Step 6)

This document describes the authentication architecture implemented across the Next.js 16 frontend and the FastAPI authentication backend (`backend/`).

## 1. Architecture Overview

- **Session strategy:** Server-managed opaque sessions (`256-bit` random token via `secrets.token_urlsafe(32)`). Only the **SHA-256 hash** is stored in `auth_sessions`. Delivered in an **`HttpOnly`, `SameSite=Lax`, `Secure` (prod)** cookie (`buzzflow_session`).
- **No tokens in browser storage:** Neither `localStorage` nor `sessionStorage` ever stores session tokens, passwords, or OTP secrets.
- **CSRF defense:** `SameSite=Lax` cookie + backend `Origin` validation (with `Referer` origin fallback when `Origin` is absent) against `ALLOWED_ORIGINS` on state-changing requests (`POST`, `PUT`, `PATCH`, `DELETE`). When neither `Origin` nor `Referer` is sent on a cookie-authenticated mutation, the backend requires the custom `X-Requested-With` header (`features/auth/services/auth-service.ts` sends `X-Requested-With: BuzzFlow`).
- **Password hashing:** **Argon2id** (`argon2-cffi`, `memory_cost=65536`, `time_cost=2`, `parallelism=2`). Unknown-email login attempts execute a dummy Argon2id check to reduce timing differences.
- **Production secret enforcement:** `AUTH_SECRET_KEY` must be set to at least 16 characters when `APP_ENV=production` (startup raises `ValueError` otherwise). `SESSION_COOKIE_SECURE` automatically defaults to `true` when `APP_ENV=production`.
- **Single HTTP client:** Frontend auth calls reuse `createApiClient({ credentials: "include" })` from `services/api-client.ts`.
- **Route protection:**
  - `proxy.ts` (Next.js 16 convention) performs optimistic cookie-presence redirects on protected routes (`/`, `/customers`, `/invoices`, `/payments`, `/meetings`, `/tasks`, `/analytics`, `/automation`, and detail routes) when `NEXT_PUBLIC_API_URL` is configured or `AUTH_ENFORCE_PROXY=true`.
  - `AuthGuard` verifies every protected dashboard load against `GET /auth/me` and clears/redirects on `401`/`403` (so a stale or revoked cookie never grants access or causes redirect loops).
  - `/login` and `/register` redirect authenticated users back to `/` only after `/auth/me` confirms the session is active.

## 2. Backend Endpoints

| Method | Path | Auth | Purpose |
|---|---|---|---|
| `GET` | `/health` | Public | Liveness & active DB mode |
| `POST` | `/auth/register` | Public (rate-limited) | Creates user + default owner workspace + issues hashed 6-digit OTP |
| `POST` | `/auth/verify-email` | Public (rate-limited) | Verifies single-use 6-digit OTP (10m TTL, max 5 attempts) |
| `POST` | `/auth/resend-otp` | Public (rate-limited) | Invalidates prior OTPs and re-issues after 60s cooldown |
| `POST` | `/auth/login` | Public (rate-limited) | Verifies Argon2id hash + email verification; sets HttpOnly session cookie |
| `POST` | `/auth/logout` | Cookie / CSRF | Revokes session hash in DB and clears cookie |
| `GET` | `/auth/me` | Session required | Returns sanitized user profile + authorized workspace memberships |
| `POST` | `/auth/forgot-password` | Public (rate-limited) | Enumeration-safe generic response; stores hashed single-use reset token (30m TTL) |
| `POST` | `/auth/reset-password` | Public (rate-limited) | Validates reset token, updates password hash, revokes **all** active sessions |
| `GET` | `/workspaces` | Session required | Lists only workspaces the user belongs to |
| `GET` | `/workspaces/active` | Session + `X-Workspace-Id` | Verifies server-side `workspace_members` access (returns `403` otherwise) |

## 3. Database Schema & Migrations

Tables: `users`, `workspaces`, `workspace_members`, `auth_sessions`, `email_otps`, `password_reset_tokens`.

- **Local zero-install dev DB:** `backend/app/db/connection.py` uses Python stdlib `sqlite3` with foreign keys enabled so the FastAPI service and tests run immediately without extra pip installs.
- **PostgreSQL + SQLAlchemy + Alembic:** Production-equivalent models, Alembic config, and SQLAlchemy 2.0 runtime service are implemented in:
  - `backend/app/models/sqlalchemy_models.py`
  - `backend/app/services/sqlalchemy_auth_service.py` (selected automatically in `main.py` when `DATABASE_URL` is set; SQLite stays the fallback when unset)
  - `backend/alembic.ini`, `backend/alembic/env.py`, `backend/alembic/script.py.mako`
  - `backend/alembic/versions/0001_initial_auth_and_workspaces.py` (redundant unique indexes removed)
  - **Installed & smoke-tested (SQLite):** `sqlalchemy==2.1.10`, `alembic==1.20.1`, `psycopg[binary]==3.3.11`, `pydantic-settings==2.16.4`, `python-dotenv==1.2.5`, `pytest==9.2.0`. Alembic `upgrade head → downgrade base → upgrade head` and `test_sqlalchemy_auth.py` pass via SQLite.
  - **Status (Step 6.1):** **BLOCKED on live PostgreSQL execution** — Docker Desktop / PostgreSQL server is not yet running locally, so migrations and ORM tests have **not** yet executed against PostgreSQL.

### Running Migrations Against PostgreSQL (Once Docker/Postgres Is Running)

```powershell
# 1. Start PostgreSQL (e.g. Docker container) and set DATABASE_URL in .env.local:
#    DATABASE_URL=postgresql+psycopg://buzzflow:buzzflow_dev@localhost:5432/buzzflow

# 2. Run Alembic migration from backend/
Push-Location backend
python -m alembic -c alembic.ini upgrade head
Pop-Location
```

## 4. Email Delivery & SMTP Setup

`backend/app/services/email_service.py` supports real SMTP with STARTTLS (port `587` or any non-`465` port when `SMTP_USE_TLS=true`) and implicit SSL/SMTPS (port `465` via `smtplib.SMTP_SSL`).

- When `SMTP_HOST` is empty, **no email is sent** and `register()` reports `email_delivery: "unconfigured"`.
- `forgot_password()` and `resend_otp()` intentionally omit `email_delivery` from API responses to prevent account enumeration.
- On SMTP transport/authentication errors (`SMTPException`, `OSError`), `_dispatch()` catches the error, logs only the subject, host, port, and exception class name (never OTPs, reset links, or credentials), and returns `"failed"`.
- For local testing only, set `AUTH_DEV_LOG_CODES=true` (suppressed automatically when `APP_ENV=production`) to print OTP codes / reset links to the backend console.
- **Status (Step 6.1):** **BLOCKED** for live provider delivery — no `SMTP_HOST`/credentials are configured in this environment.
- **Developer 2 integration contract:** Replace `_dispatch()` with a Celery/ActivePieces notification queue handoff once Developer 2's background worker is wired.

### SMTP Environment Variables

```env
SMTP_HOST=smtp.example.com
SMTP_PORT=587
SMTP_USER=your-smtp-user
SMTP_PASSWORD=your-smtp-password
SMTP_USE_TLS=true
EMAIL_FROM=no-reply@yourdomain.com
AUTH_DEV_LOG_CODES=false
```

## 5. Running Locally

### Frontend (existing mock preview or live auth)
```powershell
npm run dev
```
Auth UI routes are immediately accessible at `/login`, `/register`, `/verify-email`, `/forgot-password`, `/reset-password`.

To enable live authentication against the FastAPI server, copy `.env.example` to `.env.local` and set:
```env
NEXT_PUBLIC_API_URL=http://localhost:8000
NEXT_PUBLIC_AUTH_ENABLED=true
AUTH_ENFORCE_PROXY=true
```

### Backend (FastAPI + SQLite dev DB)
Use `localhost` (matching `http://localhost:3000`) so `SameSite=Lax` session cookies are sent on same-site requests (`localhost` to `127.0.0.1` is treated as cross-site by browsers).

```powershell
$env:AUTH_DEV_LOG_CODES="true"
$env:AUTH_SECRET_KEY="replace-with-a-random-local-secret"
$env:FRONTEND_URL="http://localhost:3000"
$env:ALLOWED_ORIGINS="http://localhost:3000,http://127.0.0.1:3000"
python -m uvicorn app.main:app --app-dir backend --reload --host localhost --port 8000
```

## 6. Testing & Step 6.1 Validation Results (2026-12-29)

```powershell
# Backend unit & integration tests (uses in-memory SQLite + FastAPI TestClient)
python -m unittest discover -s backend/tests -v

# Frontend checks
npx tsc --noEmit
npm run lint
npm run build
```

| Check | Result | Notes |
|---|---|---|
| Backend pytest suite (`test_auth.py` + `test_sqlalchemy_auth.py`) | **PASS (12/12)** | Covers both SQLite stdlib adapter and SQLAlchemy 2.0 ORM (`Base.metadata`, unique email, FK cascade delete, CSRF, enumeration safety, SMTP failure handling, prod secret check) |
| Alembic migration smoke test (SQLite) | **PASS** | `upgrade head → current → downgrade base → upgrade head` clean |
| Live HTTP integration (`localhost:3000` + `localhost:8000`) | **PASS (49/49)** | Unauth redirects (8 routes), auth pages (5 routes), open-redirect param check, CORS preflight, register, unverified login 403, invalid creds 401, OTP resend 429, OTP verify & reuse, cookie persistence, authorized/unauthorized workspace checks, CSRF rejections, logout invalidation, forgot/reset password & session revocation |
| Open-redirect vector test (`sanitizeRedirectPath`) | **PASS (13/13)** | Blocks external URLs, `//`, `\`, control chars (`\t`, `\r`, `\n`), `%2f%2f`, and `/foo/../login` traversal |
| Frontend `tsc --noEmit` / `eslint` / `next build` | **PASS** | Next.js 16.5.3 Turbopack compiled 18/18 routes + Proxy (`tsc` + `eslint` also re-verified after collapsible desktop sidebar changes) |
| Interactive Chrome browser UI E2E | **BLOCKED** | Chrome remote debugging (`DevToolsActivePort`) not available in this environment |
| Live PostgreSQL migration & test execution | **BLOCKED** | Docker Desktop / PostgreSQL server not running locally |
| Live SMTP delivery | **BLOCKED** | No `SMTP_HOST` or SMTP credentials configured in `.env.local` |

## 7. Known Limitations

- **Not yet production-ready** until PostgreSQL execution, live SMTP/worker delivery, Redis rate limiting, and interactive browser E2E testing are completed.
- Business data pages (`/customers`, `/invoices`, `/payments`, `/meetings`, `/tasks`, `/analytics`, `/automation`) still use client-side mock data until their FastAPI CRUD endpoints are built.
- PostgreSQL migration & ORM tests have only been smoke-tested on SQLite so far; live PostgreSQL execution is pending Docker/Postgres startup.
- Rate limiting uses a single-process in-memory sliding window (`backend/app/core/rate_limit.py`); replace with Redis when deploying multi-worker production.
- SMTP email delivery has not been tested against a live email provider.
- Duplicate-email responses on `POST /auth/register` (`409`) and already-verified responses on `POST /auth/verify-email` (`200`) remain intentional UX tradeoffs that reveal account existence to callers.
