# BuzzFlow Analytics API (Step 8)

Workspace-scoped aggregation endpoint powering both the **Dashboard** (`/`) and **Analytics** (`/analytics`) views in API mode (`NEXT_PUBLIC_USE_MOCK_DATA=false`).

## Endpoint

```
GET /analytics/summary
```

- **Authentication:** Requires valid `buzzflow_session` HttpOnly cookie (`401` otherwise).
- **Authorization:** Requires `X-Workspace-Id` header verified server-side against `workspace_members` (`403` otherwise). Every SQL query filters strictly by the verified `workspace_id`.

## Query Parameters

| Parameter | Type | Default | Description |
|---|---|---|---|
| `period` | `7d` \| `30d` \| `90d` \| `6m` \| `12m` \| `custom` | `30d` | Preset lookback window (day buckets for `7d`/`30d`/`90d`, month buckets for `6m`/`12m`). |
| `start_date` | `YYYY-MM-DD` (optional) | `null` | Inclusive custom range start date. Requires `end_date`. |
| `end_date` | `YYYY-MM-DD` (optional) | `null` | Inclusive custom range end date. Requires `start_date`. Max span: `731` days. |
| `compare_previous` | `boolean` | `true` | Include equivalent preceding window revenue and safe growth percentage. |

Invalid combinations (only one of `start_date`/`end_date`, `start_date > end_date`, invalid calendar date, or span > `731` days) return `400`. Unknown `period` values return `422`.

## Revenue & Financial Definitions

- **`overview.total_revenue`:** All-time sum of `invoices.total` excluding `Draft` invoices (billed/invoiced revenue).
- **`overview.total_paid` / `payments.total_received`:** All-time sum of `payments.amount` where `status = 'Paid'` (money actually received; `Pending` payments are excluded).
- **`revenue.current_period`:** Sum of `Paid` payments grouped by `payment_date` inside the active range.
- **`revenue.previous_period`:** Sum of `Paid` payments in the immediately preceding window of identical day count.
- **`revenue.growth_percentage`:**
  - `0.0` when both `previous_period` and `current_period` are `0`.
  - `null` when `previous_period == 0` and `current_period > 0` (avoids division by zero / misleading infinity).
  - Rounded to 1 decimal place (`Decimal` `ROUND_HALF_UP`) otherwise.
- **No double counting:** Linked `Paid` payments are aggregated once in a `GROUP BY invoice_id` SQL subquery before joining `invoices`. Applied paid amount is capped at `invoice.total` when computing outstanding balances.
- **Effective invoice status:** Computed directly in SQL matching `lib/business-rules.ts` (`Draft`, `Paid`, `Partially Paid`, `Overdue`, `Pending`).

## Response Schema Summary

- `as_of_date`: UTC calendar reference date (`YYYY-MM-DD`).
- `range`: `{ key, label, start_date, end_date, previous_start_date, previous_end_date, granularity }`
- `overview`: `{ total_customers, total_invoices, total_revenue, total_paid, total_outstanding, overdue_amount, overdue_count, pending_tasks, upcoming_meetings }`
- `revenue`: `{ current_period, previous_period, growth_percentage, collected_count_in_range, average_payment, monthly[], invoice_series[] }`
- `invoices`: `{ total, active_count, draft_count, draft_amount, paid, partially_paid, pending, unpaid, overdue, paid_amount_applied, outstanding_balance, overdue_balance, average_invoice_value, in_range_count, overdue_invoices[], recent_invoices[] }`
- `payments`: `{ total_received, paid_count, current_period_received, monthly[] }`
- `customers`: `{ total, active, inactive, new_this_month, new_in_range, with_created_at, top_customers[] }`
- `tasks`: `{ total, completed, pending, overdue, completion_rate, priority_counts, pending_items[] }`
- `meetings`: `{ total, upcoming, completed, cancelled, next_upcoming[] }`
- `recent_activity`: Up to 6 real record-derived events ordered by date descending.

## Dual-Mode Frontend Behavior

- **Mock mode (`NEXT_PUBLIC_USE_MOCK_DATA=true`):** Uses existing `computeAnalyticsSnapshot(...)` over `SEED_*` datasets.
- **API mode (`NEXT_PUBLIC_USE_MOCK_DATA=false`):** `useDashboard()` and `useAnalytics()` fetch `GET /analytics/summary` directly via `features/analytics/services/analytics-api.ts` (reusing `businessApiClient`), with explicit loading, error, and retry states and zero fallback to mock data.

## Testing

```powershell
# Backend analytics + auth + CRUD suite
python -m pytest backend/tests -v

# Frontend checks
npx tsc --noEmit
npm run lint
npm run build
```

## Verification Summary (2027-01-02)

- **Backend `pytest backend/tests -v`:** **25/25 PASS** (includes `test_no_n_plus_one_queries` confirming constant SQL query count regardless of record volume).
- **Live HTTP E2E (`localhost:8000` + `localhost:3000`):** **15/15 PASS** (unauth `401`, empty summary, exact reconciliation with `/invoices` and `/payments`, `+50.0%` period comparison, `7d`/`30d`/`90d`/`6m`/`12m`/`custom`, invalid reversed range `400`, cross-workspace isolation `403`, Next.js `/` and `/analytics` `200` with cookie & redirect without).
- **Frontend checks:** `npx tsc --noEmit` **PASS**, `npm run lint` **PASS** (0 errors, 0 warnings), **both** API-mode and Mock-mode `next build` **PASS** (`18/18` routes + Proxy).

## Limitations

- PostgreSQL execution of `GET /analytics/summary` SQL aggregations has been written using dialect-neutral SQLAlchemy expressions (`func.substr`, `func.coalesce`, `func.sum`, `case`) but has **not yet been executed against a live PostgreSQL instance** (Docker Desktop not running; verified on SQLite).
- Frontend interactive browser E2E click-through is **BLOCKED** (Chrome remote debugging `DevToolsActivePort` not available), and no Jest/Vitest/Playwright runner is installed in `package.json`.
- Uses existing `components/shared/bar-chart.tsx` rather than adding Recharts (no new npm dependencies installed).
