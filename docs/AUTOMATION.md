# BuzzFlow Automation Integration (Step 13)

Step 13 turns BuzzFlow's automation foundation into a functional, workspace-isolated workflow execution layer built on top of existing `InternalEvent`, `EventDispatcher`, `BuzzFlowBaseTask`, `NotificationService`, Redis rate limiting, and `BackgroundJob` infrastructure.

## 1. Architecture & Data Model

- **Migration:** [0005_automation_tables.py](file:///c:/Users/arnav/OneDrive/Desktop/projects/buzzflow/backend/alembic/versions/0005_automation_tables.py) (`down_revision = "0004_notifications_table"`).
- **`automation_workflows`:** Workspace-scoped workflow registry (`trigger_type`, `enabled`, optional `activepieces_flow_id`, sanitized `config_json` ≤ 4 KB, `execution_count`, `last_status`, `last_run_at`).
- **`automation_executions`:** Workspace-scoped execution log optionally linked to `background_jobs.task_id`, enforcing idempotency via unique `(workspace_id, dedupe_key)`.
- **Zero duplicate frameworks:** Reuses the existing Celery app, `EventDispatcher`, `NotificationService`, and `httpx==0.27.0` (no new Python or npm dependencies).

## 2. ActivePieces Adapter

Implemented in [activepieces_adapter.py](file:///c:/Users/arnav/OneDrive/Desktop/projects/buzzflow/backend/app/services/activepieces_adapter.py):
- Configured strictly via environment variables (`ACTIVEPIECES_BASE_URL`, `ACTIVEPIECES_WEBHOOK_BASE_URL`, `ACTIVEPIECES_API_KEY`, `ACTIVEPIECES_TIMEOUT_SECONDS`).
- Sends minimal sanitized JSON payloads with explicit timeouts and `follow_redirects=False`.
- Classifies `401`/`403`/`4xx`/invalid JSON as `NonRetryableTaskError`; `429`/`5xx`/timeouts/network errors as `RetryableTaskError`.
- Never logs API keys, authorization headers, or credentialed URLs.

## 3. Event Triggers & Reminders

- **Event-driven triggers:** All 10 `InternalEvent` types (`customer.created`, `customer.updated`, `invoice.created`, `invoice.updated`, `invoice.paid`, `payment.received`, `meeting.created`, `meeting.updated`, `task.created`, `task.completed`) plus `schedule.reminders` and `webhook.inbound`.
- **Automated reminders** ([reminder_service.py](file:///c:/Users/arnav/OneDrive/Desktop/projects/buzzflow/backend/app/services/reminder_service.py)):
  - Upcoming invoice due dates, overdue invoices, unpaid invoice follow-ups (excludes `Paid` & `Draft`).
  - Upcoming meetings (excludes `Completed` & `Cancelled`).
  - Pending tasks approaching deadlines & overdue tasks (excludes `Completed`).
  - Date-bucketed `dedupe_key` prevents duplicate reminders.
  - Delivers **in-app notifications** via `NotificationService` (never fakes SMTP email delivery).

## 4. API & Webhook Endpoints

Authenticated workspace-scoped routes (`/api/v1/automations`, CSRF + Step 9 rate limiter):
- `GET /api/v1/automations`
- `POST /api/v1/automations`
- `PATCH /api/v1/automations/{workflow_id}`
- `DELETE /api/v1/automations/{workflow_id}`
- `POST /api/v1/automations/{workflow_id}/trigger`
- `GET /api/v1/automations/executions`
- `POST /api/v1/automations/reminders/run`

Inbound webhook (`/api/v1/webhooks/automation/{workflow_id}`):
- Fails closed (`503`) if `AUTOMATION_WEBHOOK_SECRET` is unset.
- Constant-time HMAC-SHA256 verification (`X-BuzzFlow-Signature` + `X-BuzzFlow-Timestamp`) over `<timestamp>.<raw_body>`.
- Replay-window check (`AUTOMATION_WEBHOOK_REPLAY_WINDOW_SECONDS`), size cap (`AUTOMATION_WEBHOOK_MAX_BYTES`), strict JSON & `event_id` validation, and idempotent replay handling (`200 DUPLICATE`).
- **Never** trusts external `workspace_id` or `user_id` — resolves workspace exclusively from the registered workflow record.

## 5. Testing

```powershell
python -m pytest backend/tests/test_automation.py -v
python -m pytest backend/tests -v
npx tsc --noEmit
npm run lint
npm run build
```

## 6. Live Integration Status

- **Mocked adapter, reminder rules, webhook security, API CRUD, and workspace isolation:** Verified locally.
- **Live ActivePieces instance, Redis broker, and standalone Celery worker:** **BLOCKED** — no ActivePieces instance URL/credentials are configured and Docker Desktop / Redis are not running locally.
