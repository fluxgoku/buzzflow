"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { EmptyState } from "@/components/shared/empty-state";
import {
  AlertTriangleIcon,
  CheckIcon,
  ClockIcon,
  RefreshCwIcon,
  ZapIcon,
} from "@/components/shared/icons";
import { Modal } from "@/components/shared/modal";
import { StatCard } from "@/components/shared/stat-card";
import { StatusBadge } from "@/components/shared/status-badge";
import { useAuth } from "@/features/auth/hooks/use-auth";
import { appConfig } from "@/lib/config";
import { cn } from "@/lib/formatters";
import { ApiError } from "@/services/api-error";
import {
  jobsApi,
  MOCK_PREVIEW_JOBS,
  type BackgroundJobItem,
  type BackgroundJobStatus,
} from "@/services/jobs-api";

const STATUS_OPTIONS: Array<"All" | BackgroundJobStatus> = [
  "All",
  "PENDING",
  "STARTED",
  "RETRY",
  "SUCCESS",
  "FAILURE",
];

const PAGE_SIZE = 10;

function statusTone(status: BackgroundJobStatus) {
  switch (status) {
    case "SUCCESS":
      return "success";
    case "FAILURE":
      return "danger";
    case "RETRY":
      return "warning";
    case "STARTED":
      return "info";
    default:
      return "neutral";
  }
}

function formatTimestamp(iso: string | null): string {
  if (!iso) return "—";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "—";
  return date.toLocaleString("en-IN", {
    day: "2-digit",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  });
}

function isActiveStatus(status: BackgroundJobStatus): boolean {
  return status === "PENDING" || status === "STARTED" || status === "RETRY";
}

export function BackgroundJobsPanel() {
  const useMock = appConfig.useMockData;
  const { activeWorkspaceId, status: authStatus, refreshSession } = useAuth();

  const liveEnabled =
    !useMock &&
    Boolean(appConfig.apiBaseUrl) &&
    authStatus === "authenticated" &&
    Boolean(activeWorkspaceId);

  const [statusFilter, setStatusFilter] = useState<"All" | BackgroundJobStatus>("All");
  const [page, setPage] = useState(0);
  const [refreshToken, setRefreshToken] = useState(0);

  const requestKey = useMemo(
    () => `${activeWorkspaceId ?? ""}|${statusFilter}|${page}|${refreshToken}`,
    [activeWorkspaceId, statusFilter, page, refreshToken]
  );

  const [apiState, setApiState] = useState<{
    key: string;
    items: BackgroundJobItem[];
    total: number;
    error: string | null;
  }>({ key: "", items: [], total: 0, error: null });

  const [selectedTaskId, setSelectedTaskId] = useState<string | null>(null);
  const [detailState, setDetailState] = useState<{
    taskId: string;
    item: BackgroundJobItem | null;
    error: string | null;
  } | null>(null);

  useEffect(() => {
    if (!liveEnabled || !activeWorkspaceId) return;
    const controller = new AbortController();

    jobsApi
      .list(
        activeWorkspaceId,
        {
          status: statusFilter === "All" ? undefined : statusFilter,
          limit: PAGE_SIZE,
          offset: page * PAGE_SIZE,
        },
        controller.signal
      )
      .then((res) => {
        if (controller.signal.aborted) return;
        setApiState({
          key: requestKey,
          items: res.items,
          total: res.total,
          error: null,
        });
      })
      .catch((err: unknown) => {
        if (controller.signal.aborted) return;
        if (err instanceof ApiError && err.status === 401) {
          void refreshSession();
        }
        const message =
          err instanceof ApiError
            ? err.message
            : err instanceof Error
              ? err.message
              : "Failed to load background jobs.";
        setApiState({
          key: requestKey,
          items: [],
          total: 0,
          error: message,
        });
      });

    return () => controller.abort();
  }, [liveEnabled, activeWorkspaceId, statusFilter, page, requestKey, refreshSession]);

  const currentApiMatch = liveEnabled && apiState.key === requestKey ? apiState : null;
  const isLoading = liveEnabled && currentApiMatch === null;
  const loadError = liveEnabled ? (currentApiMatch?.error ?? null) : null;

  const mockFiltered = useMemo(() => {
    if (!useMock) return [];
    return statusFilter === "All"
      ? MOCK_PREVIEW_JOBS
      : MOCK_PREVIEW_JOBS.filter((job) => job.status === statusFilter);
  }, [useMock, statusFilter]);

  const items = useMemo(
    () =>
      useMock
        ? mockFiltered.slice(page * PAGE_SIZE, (page + 1) * PAGE_SIZE)
        : (currentApiMatch?.items ?? []),
    [useMock, mockFiltered, page, currentApiMatch]
  );
  const total = useMock ? mockFiltered.length : (currentApiMatch?.total ?? 0);
  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));

  const hasActiveJobs = items.some((job) => isActiveStatus(job.status));

  // Only poll gently while active jobs are visible on screen.
  useEffect(() => {
    if (!liveEnabled || !hasActiveJobs) return;
    const timer = window.setInterval(() => {
      if (document.visibilityState === "visible") {
        setRefreshToken((n) => n + 1);
      }
    }, 15_000);
    return () => window.clearInterval(timer);
  }, [liveEnabled, hasActiveJobs]);

  // Fetch single job detail live from GET /api/v1/jobs/{task_id} when modal opens.
  useEffect(() => {
    if (!selectedTaskId || !liveEnabled || !activeWorkspaceId) return;
    const controller = new AbortController();

    jobsApi
      .getById(activeWorkspaceId, selectedTaskId, controller.signal)
      .then((item) => {
        if (controller.signal.aborted) return;
        setDetailState({ taskId: selectedTaskId, item, error: null });
      })
      .catch((err: unknown) => {
        if (controller.signal.aborted) return;
        if (err instanceof ApiError && err.status === 401) {
          void refreshSession();
        }
        setDetailState({
          taskId: selectedTaskId,
          item: null,
          error:
            err instanceof ApiError
              ? err.message
              : err instanceof Error
                ? err.message
                : "Could not load job details.",
        });
      });

    return () => controller.abort();
  }, [selectedTaskId, liveEnabled, activeWorkspaceId, refreshSession]);

  const handleRefresh = useCallback(() => {
    setRefreshToken((n) => n + 1);
  }, []);

  const stats = useMemo(() => {
    const succeeded = items.filter((j) => j.status === "SUCCESS").length;
    const active = items.filter((j) => isActiveStatus(j.status)).length;
    const failed = items.filter((j) => j.status === "FAILURE").length;
    return { succeeded, active, failed };
  }, [items]);

  const selectedListFallback = selectedTaskId
    ? items.find((j) => j.task_id === selectedTaskId) ?? null
    : null;
  const activeDetailMatch =
    selectedTaskId && detailState?.taskId === selectedTaskId ? detailState : null;
  const detailLoading = Boolean(selectedTaskId && liveEnabled && activeDetailMatch === null);
  const selectedJob = useMock
    ? selectedListFallback
    : (activeDetailMatch?.item ?? selectedListFallback);

  return (
    <section className="space-y-5">
      <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
        <div>
          <h2 className="text-2xl font-bold">Background Jobs</h2>
          <p className="mt-1.5 text-sm text-muted">
            Monitor workspace-scoped Celery task executions, lifecycle states, and safe error summaries.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <span
            className={cn(
              "rounded-full border px-2.5 py-1 text-[11px] font-semibold",
              useMock
                ? "border-border bg-surface-subtle text-muted"
                : "border-accent-soft-border bg-accent-soft text-accent"
            )}
          >
            {useMock ? "Preview Mode" : "Live API"}
          </span>
          <button
            type="button"
            onClick={handleRefresh}
            disabled={isLoading || useMock}
            className="inline-flex h-10 items-center gap-2 rounded-xl border border-border bg-surface px-3.5 text-xs font-semibold text-foreground transition hover:bg-surface-muted disabled:cursor-not-allowed disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <RefreshCwIcon className={cn("h-3.5 w-3.5 text-muted", isLoading && "animate-spin")} />
            <span>Refresh</span>
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard label="Total Jobs" value={total} helper="Matching current filter" icon={ZapIcon} iconTone="accent" />
        <StatCard label="Succeeded" value={stats.succeeded} helper="On current page" icon={CheckIcon} iconTone="success" />
        <StatCard label="Active / Retrying" value={stats.active} helper={hasActiveJobs ? "Auto-refresh every 15s" : "No active queue items"} icon={ClockIcon} iconTone="info" />
        <StatCard label="Failed" value={stats.failed} helper="On current page" icon={AlertTriangleIcon} iconTone="danger" />
      </div>

      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex flex-wrap items-center gap-2">
          <label htmlFor="job-status-filter" className="text-xs font-semibold text-muted">
            Status
          </label>
          <select
            id="job-status-filter"
            value={statusFilter}
            onChange={(event) => {
              setStatusFilter(event.target.value as "All" | BackgroundJobStatus);
              setPage(0);
            }}
            className="rounded-xl border border-border bg-surface px-3.5 py-2 text-sm text-foreground outline-none transition focus:border-accent"
          >
            {STATUS_OPTIONS.map((opt) => (
              <option key={opt} value={opt}>
                {opt}
              </option>
            ))}
          </select>
        </div>

        <p className="text-xs text-muted">
          Showing {items.length} of {total} job{total === 1 ? "" : "s"}
        </p>
      </div>

      {loadError && (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-danger-border bg-danger-bg px-4 py-3 text-xs font-medium text-danger-fg"
        >
          <span>{loadError}</span>
          <button
            type="button"
            onClick={handleRefresh}
            className="rounded-lg border border-danger-border bg-surface px-3 py-1 font-semibold text-foreground transition hover:bg-surface-muted"
          >
            Retry
          </button>
        </div>
      )}

      <div className="overflow-hidden rounded-2xl border border-border bg-surface">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[720px] text-left">
            <thead>
              <tr className="border-b border-border bg-surface-subtle text-[11px] font-semibold uppercase tracking-wider text-muted">
                <th className="px-5 py-3.5">Task</th>
                <th className="px-5 py-3.5">Status</th>
                <th className="px-5 py-3.5">Attempts</th>
                <th className="px-5 py-3.5">Created</th>
                <th className="px-5 py-3.5">Completed</th>
                <th className="px-5 py-3.5 text-right">Details</th>
              </tr>
            </thead>
            <tbody>
              {isLoading ? (
                Array.from({ length: 3 }).map((_, idx) => (
                  <tr key={idx} className="border-b border-border/60 last:border-0">
                    <td className="px-5 py-4" colSpan={6}>
                      <div className="h-4 w-2/3 animate-pulse rounded bg-surface-muted" />
                    </td>
                  </tr>
                ))
              ) : (
                items.map((job) => (
                  <tr key={job.task_id} className="border-b border-border/70 last:border-0 hover:bg-surface-subtle/60">
                    <td className="px-5 py-4">
                      <p className="font-mono text-xs font-semibold text-foreground">{job.task_name}</p>
                      <p className="mt-0.5 truncate font-mono text-[11px] text-muted">{job.task_id}</p>
                      {job.status === "FAILURE" && job.error_message && (
                        <p className="mt-1 line-clamp-1 text-xs text-danger-fg">{job.error_message}</p>
                      )}
                    </td>
                    <td className="px-5 py-4">
                      <StatusBadge label={job.status} tone={statusTone(job.status)} bordered />
                    </td>
                    <td className="whitespace-nowrap px-5 py-4 text-xs text-muted">
                      {job.attempts} / {job.max_retries}
                    </td>
                    <td className="whitespace-nowrap px-5 py-4 text-xs text-muted">
                      {formatTimestamp(job.created_at)}
                    </td>
                    <td className="whitespace-nowrap px-5 py-4 text-xs text-muted">
                      {formatTimestamp(job.completed_at)}
                    </td>
                    <td className="px-5 py-4 text-right">
                      <button
                        type="button"
                        onClick={() => setSelectedTaskId(job.task_id)}
                        className="rounded-lg border border-border px-2.5 py-1.5 text-xs font-semibold text-foreground transition hover:bg-surface-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                      >
                        Inspect
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>

          {!isLoading && !loadError && items.length === 0 && (
            <EmptyState
              message={
                useMock
                  ? "No preview jobs match the selected status."
                  : "No background jobs recorded for this workspace yet."
              }
            />
          )}
        </div>
      </div>

      {totalPages > 1 && (
        <div className="flex items-center justify-between gap-3 text-xs text-muted">
          <span>
            Page {page + 1} of {totalPages}
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={page === 0 || isLoading}
              onClick={() => setPage((p) => Math.max(0, p - 1))}
              className="rounded-lg border border-border bg-surface px-3 py-1.5 font-semibold text-foreground transition hover:bg-surface-muted disabled:cursor-not-allowed disabled:opacity-50"
            >
              Previous
            </button>
            <button
              type="button"
              disabled={page + 1 >= totalPages || isLoading}
              onClick={() => setPage((p) => Math.min(totalPages - 1, p + 1))}
              className="rounded-lg border border-border bg-surface px-3 py-1.5 font-semibold text-foreground transition hover:bg-surface-muted disabled:cursor-not-allowed disabled:opacity-50"
            >
              Next
            </button>
          </div>
        </div>
      )}

      <p className="text-xs text-muted-subtle">
        Read-only visibility into backend Celery jobs (`GET /api/v1/jobs`). Manual job re-queueing is intentionally disabled until a backend retry endpoint exists.
      </p>

      <Modal
        open={selectedTaskId !== null}
        onClose={() => {
          setSelectedTaskId(null);
          setDetailState(null);
        }}
        eyebrow="Background Job"
        title={selectedJob?.task_name ?? "Job details"}
        subtitle={selectedTaskId ?? undefined}
      >
        {detailLoading && !selectedJob ? (
          <p className="py-6 text-center text-xs text-muted">Loading job status…</p>
        ) : activeDetailMatch?.error ? (
          <div
            role="alert"
            className="rounded-xl border border-danger-border bg-danger-bg px-4 py-3 text-xs font-medium text-danger-fg"
          >
            {activeDetailMatch.error}
          </div>
        ) : selectedJob ? (
          <div className="space-y-4 text-sm">
            <div className="flex flex-wrap items-center gap-2.5">
              <StatusBadge label={selectedJob.status} tone={statusTone(selectedJob.status)} bordered />
              <span className="text-xs text-muted">
                Attempts: {selectedJob.attempts} / {selectedJob.max_retries}
              </span>
            </div>

            <div className="grid grid-cols-1 gap-3 rounded-2xl border border-border bg-surface-subtle p-4 text-xs sm:grid-cols-2">
              <div>
                <p className="text-muted">Created</p>
                <p className="mt-0.5 font-medium text-foreground">{formatTimestamp(selectedJob.created_at)}</p>
              </div>
              <div>
                <p className="text-muted">Started</p>
                <p className="mt-0.5 font-medium text-foreground">{formatTimestamp(selectedJob.started_at)}</p>
              </div>
              <div>
                <p className="text-muted">Completed</p>
                <p className="mt-0.5 font-medium text-foreground">{formatTimestamp(selectedJob.completed_at)}</p>
              </div>
              <div>
                <p className="text-muted">Updated</p>
                <p className="mt-0.5 font-medium text-foreground">{formatTimestamp(selectedJob.updated_at)}</p>
              </div>
            </div>

            {selectedJob.error_message && (
              <div className="rounded-xl border border-danger-border bg-danger-bg px-4 py-3 text-xs">
                <p className="font-semibold text-danger-fg">
                  {selectedJob.error_code ?? "Execution Error"}
                </p>
                <p className="mt-1 text-danger-fg">{selectedJob.error_message}</p>
              </div>
            )}

            {selectedJob.result_meta && (
              <div>
                <p className="mb-1.5 text-xs font-semibold text-muted">Result metadata</p>
                <pre className="max-h-48 overflow-auto rounded-xl border border-border bg-surface-subtle p-3 font-mono text-[11px] text-foreground">
                  {JSON.stringify(selectedJob.result_meta, null, 2)}
                </pre>
              </div>
            )}
          </div>
        ) : null}
      </Modal>
    </section>
  );
}
