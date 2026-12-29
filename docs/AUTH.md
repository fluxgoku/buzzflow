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
- **PostgreSQL + SQLAlchemy + Alembic:** Production-equivalent models and migration are authored in:
  - `backend/app/models/sqlalchemy_models.py`
  - `backend/alembic/versions/0001_initial_auth_and_workspaces.py`
  - **Status (Step 6.1):** **BLOCKED / Not yet executed.** Locally, `psycopg2==2.9.11` is installed, but `sqlalchemy`, `alembic`, `psycopg` (v3), `pydantic-settings`, `python-dotenv`, and `pytest` are **not installed** (and packages were not installed without approval). `alembic.ini`, `backend/alembic/env.py`, and `backend/alembic/script.py.mako` are not yet present, `DATABASE_URL` is not yet wired into a SQLAlchemy runtime repository, and no PostgreSQL server or running Docker daemon was available locally.
  - **Note on migration cleanliness:** `0001_initial_auth_and_workspaces.py` declares both `unique=True` and explicit `create_index(..., unique=True)` on `users.email`, `auth_sessions.token_hash`, and `password_reset_tokens.token_hash` — clean up redundant unique indexes before running against PostgreSQL.

### Preparing PostgreSQL & Running Migrations (Once Approved & Provisioned)

```powershell
# 1. Install PostgreSQL / Alembic dependencies in your venv
pip install "sqlalchemy>=2.0.30" "alembic>=1.13.0" "psycopg[binary]>=3.2.0" "pydantic-settings>=2.4.0" "python-dotenv>=1.0.1" "pytest>=8.2.0"

# 2. Initialize Alembic config (env.py pointing to app.models.sqlalchemy_models.Base.metadata)
#    and add alembic.ini + wire DATABASE_URL in backend/app/db/connection.py.

# 3. Set DATABASE_URL and run migration
$env:DATABASE_URL="postgresql+psycopg://USER:PASSWORD@HOST:5432/buzzflow"
alembic upgrade head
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
| Backend unit & security suite (`backend/tests/test_auth.py`) | **PASS (11/11)** | Includes Argon2id, OTP expiry/lockout/cooldown, cookie flags, logout/reset invalidation, workspace isolation, CSRF (`Origin`, `Referer`, missing-header), enumeration safety, SMTP failure handling, and prod secret enforcement |
| Live HTTP integration (`localhost:3000` + `localhost:8000`) | **PASS (49/49)** | Unauth redirects (8 routes), auth pages (5 routes), open-redirect param check, CORS preflight, register, unverified login 403, invalid creds 401, OTP resend 429, OTP verify & reuse, cookie persistence, authorized/unauthorized workspace checks, CSRF rejections, logout invalidation, forgot/reset password & session revocation |
| Open-redirect vector test (`sanitizeRedirectPath`) | **PASS (13/13)** | Blocks external URLs, `//`, `\`, control chars (`\t`, `\r`, `\n`), `%2f%2f`, and `/foo/../login` traversal |
| Frontend `tsc --noEmit` / `eslint` / `next build` | **PASS** | Next.js 16.5.3 Turbopack compiled 18/18 routes + Proxy (`build` requires network access for Google Fonts `Geist`) |
| Interactive Chrome browser UI E2E | **BLOCKED** | Chrome remote debugging (`DevToolsActivePort`) not available in this environment |
| PostgreSQL + Alembic migration | **BLOCKED** | No Postgres server / Docker daemon running; `sqlalchemy`/`alembic`/`psycopg` not installed; `alembic.ini` & `env.py` missing; runtime DB still SQLite |
| Live SMTP delivery | **BLOCKED** | No `SMTP_HOST` or SMTP credentials configured |

## 7. Known Limitations

- **Not yet production-ready** until PostgreSQL runtime + Alembic execution, live SMTP/worker delivery, Redis rate limiting, and interactive browser E2E testing are completed.
- Business data pages (`/customers`, `/invoices`, `/payments`, `/meetings`, `/tasks`, `/analytics`, `/automation`) still use client-side mock data until their FastAPI CRUD endpoints are built.
- PostgreSQL/Alembic migration has not been executed yet (`sqlalchemy`, `alembic`, `psycopg`, `pydantic-settings`, `python-dotenv`, `pytest` are not installed; runtime adapter is SQLite-only).
- Rate limiting uses a single-process in-memory sliding window (`backend/app/core/rate_limit.py`); replace with Redis when deploying multi-worker production.
- SMTP email delivery has not been tested against a live email provider.
- Duplicate-email responses on `POST /auth/register` (`409`) and already-verified responses on `POST /auth/verify-email` (`200`) remain intentional UX tradeoffs that reveal account existence to callers.
