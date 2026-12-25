# BuzzFlow Authentication & User Management (Step 6)

This document describes the authentication architecture implemented across the Next.js 16 frontend and the FastAPI authentication backend (`backend/`).

## 1. Architecture Overview

- **Session strategy:** Server-managed opaque sessions (`256-bit` random token via `secrets.token_urlsafe(32)`). Only the **SHA-256 hash** is stored in `auth_sessions`. Delivered in an **`HttpOnly`, `SameSite=Lax`, `Secure` (prod)** cookie (`buzzflow_session`).
- **No tokens in browser storage:** Neither `localStorage` nor `sessionStorage` ever stores session tokens, passwords, or OTP secrets.
- **CSRF defense:** `SameSite=Lax` cookie + backend `Origin` validation against `ALLOWED_ORIGINS` on state-changing requests (`POST`, `PUT`, `PATCH`, `DELETE`) + `X-Requested-With: BuzzFlow` header sent by `features/auth/services/auth-service.ts`.
- **Password hashing:** **Argon2id** (`argon2-cffi`, `memory_cost=65536`, `time_cost=2`, `parallelism=2`). Unknown-email login attempts execute a dummy Argon2id check to reduce timing differences.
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
  - **Note:** `sqlalchemy`, `alembic`, `psycopg`, `pydantic-settings`, `python-dotenv`, and `pytest` are **not yet installed** in this environment; those files have been authored for PostgreSQL adoption once installed.

## 4. Email Delivery & Local Development Limitation

`backend/app/services/email_service.py` supports real SMTP (`SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASSWORD`, `SMTP_USE_TLS`, `EMAIL_FROM`).

- When `SMTP_HOST` is empty, **no email is sent** and API responses report `email_delivery: "unconfigured"`.
- For local testing only, set `AUTH_DEV_LOG_CODES=true` (never in production) to print OTP codes / reset links to the backend console.
- **Developer 2 integration contract:** Replace `_dispatch()` with a Celery/ActivePieces notification queue handoff once Developer 2's background worker is wired.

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
```powershell
$env:AUTH_DEV_LOG_CODES="true"
$env:AUTH_SECRET_KEY="replace-with-a-random-local-secret"
uvicorn app.main:app --app-dir backend --reload --host 127.0.0.1 --port 8000
```

## 6. Testing

```powershell
# Backend unit & integration tests (uses in-memory SQLite + FastAPI TestClient)
python -m unittest discover -s backend/tests -v

# Frontend checks
npx tsc --noEmit
npm run lint
npm run build
```

## 7. Known Limitations

- Business data pages (`/customers`, `/invoices`, `/payments`, `/meetings`, `/tasks`, `/analytics`, `/automation`) still use client-side mock data until their FastAPI CRUD endpoints are built.
- PostgreSQL/Alembic migration has not been executed yet because `sqlalchemy`/`alembic`/`psycopg` are not installed locally.
- Rate limiting uses a single-process in-memory sliding window (`backend/app/core/rate_limit.py`); replace with Redis when deploying multi-worker production.
- SMTP email delivery has not been tested against a live email provider.
