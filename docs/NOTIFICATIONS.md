# BuzzFlow Notifications & Event Infrastructure (Step 11)

This milestone adds workspace- and recipient-scoped in-app notifications plus a lightweight, JSON-serializable internal event contract built on the existing FastAPI, SQLAlchemy, Alembic, Redis, and Celery stack.

Actual automation execution, ActivePieces workflows, Claude AI tasks, reminder scheduling, and webhook delivery belong to Developer 2 and consume this contract without modifying Developer 1's core platform.

## 1. Notification Architecture

- **Database model:** `Notification` (`notifications` table) in [sqlalchemy_models.py](file:///c:/Users/arnav/OneDrive/Desktop/projects/buzzflow/backend/app/models/sqlalchemy_models.py).
- **Migration:** [0004_notifications_table.py](file:///c:/Users/arnav/OneDrive/Desktop/projects/buzzflow/backend/alembic/versions/0004_notifications_table.py) (`down_revision = "0003_background_jobs_table"`).
- **Service:** [notification_service.py](file:///c:/Users/arnav/OneDrive/Desktop/projects/buzzflow/backend/app/services/notification_service.py) (`NotificationService`, reuses `BusinessDatabase`).
- **API routes:** [notifications.py](file:///c:/Users/arnav/OneDrive/Desktop/projects/buzzflow/backend/app/api/routes/notifications.py) (`/api/v1/notifications`).
- **Frontend UI:** Extended the existing notification bell and dropdown in [topbar.tsx](file:///c:/Users/arnav/OneDrive/Desktop/projects/buzzflow/components/layout/topbar.tsx) using [notifications-api.ts](file:///c:/Users/arnav/OneDrive/Desktop/projects/buzzflow/services/notifications-api.ts). Mock mode continues to work unchanged.

## 2. Database Schema (`notifications`)

| Column | Type | Notes |
|---|---|---|
| `id` | `VARCHAR(36)` PK | UUID |
| `workspace_id` | `VARCHAR(36)` FK | `workspaces.id` (`ON DELETE CASCADE`), indexed |
| `recipient_user_id` | `VARCHAR(36)` FK | `users.id` (`ON DELETE CASCADE`), indexed |
| `title` | `VARCHAR(160)` | Required short heading |
| `message` | `VARCHAR(500)` | Required summary text |
| `notification_type` | `VARCHAR(32)` | `info`, `success`, `warning`, `error` |
| `category` | `VARCHAR(40)` | `customer`, `invoice`, `payment`, `meeting`, `task`, `system` |
| `priority` | `VARCHAR(20)` | `low`, `normal`, `high`, `urgent` |
| `is_read` | `BOOLEAN` | Default `false` |
| `read_at` | `TIMESTAMPTZ` | Nullable UTC timestamp |
| `dedupe_key` | `VARCHAR(160)` | Nullable idempotency key |
| `metadata_json` | `TEXT` | Sanitized JSON object capped at **2 KB** |
| `created_at` / `updated_at` | `TIMESTAMPTZ` | UTC timestamps |

Indexes & constraints:
- `uq_notifications_ws_recipient_dedupe` on `(workspace_id, recipient_user_id, dedupe_key)`
- `idx_notifications_ws_recipient_read` on `(workspace_id, recipient_user_id, is_read)`
- `idx_notifications_ws_recipient_created` on `(workspace_id, recipient_user_id, created_at)`

## 3. Notification API Endpoints

All endpoints require an authenticated session cookie, a valid `X-Workspace-Id` header verified by `require_workspace_access`, and are protected by Step 9's distributed Redis rate limiter (`120/60s`). State-changing endpoints also require CSRF verification (`verify_csrf_origin`).

| Method | Path | Purpose |
|---|---|---|
| `GET` | `/api/v1/notifications` | Paginated list (`page`, `page_size`, `is_read`, `category`) |
| `GET` | `/api/v1/notifications/unread-count` | `{ "unread_count": N }` |
| `GET` | `/api/v1/notifications/{notification_id}` | Single notification |
| `PATCH` | `/api/v1/notifications/{notification_id}/read` | Mark one notification as read |
| `PATCH` | `/api/v1/notifications/read-all` | Mark all unread notifications for caller as read |
| `DELETE` | `/api/v1/notifications/{notification_id}` | Delete one notification (`204`) |

## 4. Event Schema (`InternalEvent`)

Defined in [events.py](file:///c:/Users/arnav/OneDrive/Desktop/projects/buzzflow/backend/app/core/events.py) (`schema_version = "1.0"`):

```json
{
  "event_id": "uuid",
  "event_type": "payment.received",
  "workspace_id": "ws-uuid",
  "actor_user_id": "user-uuid",
  "occurred_at": "2027-01-02T07:30:00+00:00",
  "payload": {
    "entity_id": "pay-uuid",
    "label": "INV-0001",
    "secondary": "Acme Corp",
    "amount": 1500.0
  },
  "schema_version": "1.0"
}
```

Supported event types:
`customer.created`, `customer.updated`, `invoice.created`, `invoice.updated`, `invoice.paid`, `payment.received`, `meeting.created`, `meeting.updated`, `task.created`, `task.completed`.

Default in-app notifications are generated for:
`customer.created`, `invoice.created`, `invoice.paid`, `payment.received`, `meeting.created`, `task.completed`.

Payloads are strictly sanitized (sensitive keys dropped, URLs/secrets redacted) and capped at **4 KB**. Raw internal event payloads are never exposed directly to browser clients.

## 5. Event Dispatch & Celery Integration

- **Dispatcher:** [event_dispatcher.py](file:///c:/Users/arnav/OneDrive/Desktop/projects/buzzflow/backend/app/services/event_dispatcher.py) (`EventDispatcher`).
- **Celery task:** [events.py (worker)](file:///c:/Users/arnav/OneDrive/Desktop/projects/buzzflow/backend/app/workers/events.py) (`buzzflow.events.process`).
- When a Celery broker is configured (or `CELERY_TASK_ALWAYS_EAGER=true`), `EventDispatcher.emit()` dispatches `buzzflow.events.process` asynchronously using JSON-only arguments.
- When no broker is configured (local SQLite dev without Redis), `EventDispatcher.emit()` runs `process_event_sync()` safely in-process so API-mode notifications work out-of-the-box.
- All business events emit strictly **after** `session.commit()` succeeds. Dispatch errors are logged safely and never roll back or fail business CRUD responses.
- Duplicate events are deduplicated via `dedupe_key` (`UniqueConstraint` + `IntegrityError` recovery).

## 6. Authorization & Recipient Model

- Every notification query filters by **both** `workspace_id` (server-verified membership) and `recipient_user_id` (authenticated `session["user"]["id"]`).
- Client-supplied user or workspace IDs are never trusted.
- Invalid `notification_id` format returns `400`.
- Missing, cross-workspace, or another recipient's `notification_id` returns `404` (no existence leakage).
- Default recipient policy notifies only `actor_user_id` when present — never broadcasts blindly to unrelated workspace members.

## 7. Error Handling

- Validation errors (bad ID, bad category, oversized metadata) → `400`.
- Unauthenticated → `401`.
- Cross-workspace `X-Workspace-Id` or CSRF failure → `403`.
- Missing / non-owned notification → `404`.
- Rate limit exceeded → `429` with `Retry-After`.
- Redis unavailable (with `REDIS_FAIL_CLOSED=true`) → `503`.
- Invalid event schemas inside Celery fail immediately via `NonRetryableTaskError`; transient DB errors retry with bounded exponential backoff.

## 8. Integration Contract for Developer 2

Developer 2 can plug automation workflows, ActivePieces triggers, reminders, and Claude AI summaries into:

1. **Event contract:** consume validated `InternalEvent` dictionaries (`event_id`, `event_type`, `workspace_id`, `actor_user_id`, `occurred_at`, `payload`, `schema_version`).
2. **Celery worker:** enqueue downstream tasks from `buzzflow.events.process` (or a dedicated consumer) using existing `BuzzFlowBaseTask` and `retry_or_fail`.
3. **Notification creation:** call `NotificationService.create_notification(...)` with a deterministic `dedupe_key` (e.g. `automation:<run_id>:<step>`) to deliver results back to the in-app bell safely without duplicating entries.

## 9. Testing

```powershell
# Notification & event suite
python -m pytest backend/tests/test_notifications_events.py -v

# Full backend regression suite
python -m pytest backend/tests -v

# Frontend verification
npx tsc --noEmit
npm run lint
npm run build
```

Live Redis/Celery worker broker tests remain skipped automatically when Docker Desktop / Redis is not running locally.
