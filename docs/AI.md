# BuzzFlow AI Integration — Anthropic Claude (Step 14)

Step 14 adds server-side, workspace-isolated, **strictly advisory** AI capabilities powered by the Anthropic Claude Messages API. No new Python or npm dependencies were added — the backend reuses `httpx==0.27.0`.

## 1. Security & Safety Principles

- **Server-side credentials only:** `ANTHROPIC_API_KEY` is never exposed to browsers, `NEXT_PUBLIC_*` variables, API responses, or logs.
- **Advisory only:** All system prompts instruct Claude never to claim emails were sent or financial records changed. Users review and copy drafts explicitly.
- **Workspace & user isolation:** Every prompt context query and interaction history record strictly filters by server-verified `workspace_id` and authenticated `user_id`.
- **Honest unconfigured behavior:** When `ANTHROPIC_API_KEY` is unset, `/api/v1/ai/*` returns HTTP `503` (never fakes Claude responses).
- **Rate limiting & CSRF:** Covered by Step 9's distributed Redis rate limiter (`/api/v1/ai`) and `verify_csrf_origin`.

## 2. Configuration (`.env.local` — never commit keys)

```env
AI_ENABLED=true
ANTHROPIC_API_KEY=your-server-side-key
ANTHROPIC_BASE_URL=https://api.anthropic.com
ANTHROPIC_MODEL=claude-3-5-sonnet-20241022
ANTHROPIC_API_VERSION=2023-06-01
ANTHROPIC_MAX_TOKENS=1024
ANTHROPIC_TIMEOUT_SECONDS=30.0
```

## 3. Database Migration

- Revision: [0006_ai_interactions_table.py](file:///c:/Users/arnav/OneDrive/Desktop/projects/buzzflow/backend/alembic/versions/0006_ai_interactions_table.py) (`down_revision = "0005_automation_tables"`).
- Stores `feature`, sanitized `prompt_summary`, `response_text`, `provider`, `model`, `status` (`SUCCESS`/`FAILURE`/`SKIPPED`), token counts, sanitized error details, and UTC timestamps.

## 4. API Endpoints (`/api/v1/ai`)

- `GET /api/v1/ai/status`
- `POST /api/v1/ai/assistant`
- `POST /api/v1/ai/invoice-followup`
- `POST /api/v1/ai/customer-draft`
- `POST /api/v1/ai/meeting-summary`
- `POST /api/v1/ai/task-prioritization`
- `POST /api/v1/ai/business-insights`
- `POST /api/v1/ai/revenue-analysis`
- `POST /api/v1/ai/recommendations`
- `GET /api/v1/ai/history`
- `DELETE /api/v1/ai/history/{interaction_id}`

Optional async Celery task: `buzzflow.ai.generate_insight` (registered on the existing `celery_app`), delivering completion notifications via `NotificationService`.

## 5. Frontend

- Route: `/ai-assistant` ([page.tsx](file:///c:/Users/arnav/OneDrive/Desktop/projects/buzzflow/app/(dashboard)/ai-assistant/page.tsx), [ai-assistant-view.tsx](file:///c:/Users/arnav/OneDrive/Desktop/projects/buzzflow/features/ai/components/ai-assistant-view.tsx)).
- Enabled in sidebar navigation ([constants.ts](file:///c:/Users/arnav/OneDrive/Desktop/projects/buzzflow/lib/constants.ts)).
- Supports both API mode (strictly server-backed, zero mock fallback) and mock preview mode (`NEXT_PUBLIC_USE_MOCK_DATA=true`).

## 6. Testing & Live Status

```powershell
python -m pytest backend/tests/test_ai.py -v
python -m pytest backend/tests -v
```

- **Mocked Anthropic client, all 8 endpoints, isolation, `503` unconfigured behavior, and async Celery task:** Verified locally.
- **Live Anthropic Claude API calls:** **NOT VERIFIED / BLOCKED** — `ANTHROPIC_API_KEY` is not configured in the local environment.
