"use client";

import { useCallback, useEffect, useMemo, useState, type FormEvent } from "react";
import { EmptyState } from "@/components/shared/empty-state";
import {
  CheckIcon,
  ClockIcon,
  PlusIcon,
  RefreshCwIcon,
  ZapIcon,
} from "@/components/shared/icons";
import { Modal } from "@/components/shared/modal";
import { StatusBadge } from "@/components/shared/status-badge";
import { useAuth } from "@/features/auth/hooks/use-auth";
import { appConfig } from "@/lib/config";
import { cn } from "@/lib/formatters";
import { ApiError } from "@/services/api-error";
import {
  AUTOMATION_TRIGGER_TYPES,
  automationsApi,
  MOCK_PREVIEW_WORKFLOWS,
  type BackendExecutionItem,
  type BackendWorkflowItem,
  type ReminderRunResult,
} from "@/services/automations-api";

function statusTone(status: string | null) {
  switch (status) {
    case "SUCCESS":
      return "success";
    case "FAILURE":
      return "danger";
    case "RETRY":
    case "SKIPPED":
      return "warning";
    case "STARTED":
      return "info";
    default:
      return "neutral";
  }
}

function formatTs(iso: string | null): string {
  if (!iso) return "Never";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "—";
  return d.toLocaleString("en-IN", {
    day: "2-digit",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export function BackendWorkflowsPanel() {
  const useMock = appConfig.useMockData;
  const { activeWorkspaceId, status: authStatus, refreshSession } = useAuth();
  const liveEnabled =
    !useMock &&
    Boolean(appConfig.apiBaseUrl) &&
    authStatus === "authenticated" &&
    Boolean(activeWorkspaceId);

  const [refreshToken, setRefreshToken] = useState(0);
  const requestKey = `${activeWorkspaceId ?? ""}|${refreshToken}`;

  const [apiState, setApiState] = useState<{
    key: string;
    workflows: BackendWorkflowItem[];
    executions: BackendExecutionItem[];
    apConfigured: boolean;
    error: string | null;
  }>({ key: "", workflows: [], executions: [], apConfigured: false, error: null });

  const [actionError, setActionError] = useState<string | null>(null);
  const [reminderBanner, setReminderBanner] = useState<ReminderRunResult | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [createOpen, setCreateOpen] = useState(false);

  const [formName, setFormName] = useState("");
  const [formDescription, setFormDescription] = useState("");
  const [formTrigger, setFormTrigger] = useState<string>("payment.received");
  const [formFlowId, setFormFlowId] = useState("");
  const [creating, setCreating] = useState(false);

  const handleApiError = useCallback(
    (err: unknown, fallback: string): string => {
      if (err instanceof ApiError && err.status === 401) {
        void refreshSession();
      }
      return err instanceof ApiError
        ? err.message
        : err instanceof Error
          ? err.message
          : fallback;
    },
    [refreshSession]
  );

  useEffect(() => {
    if (!liveEnabled || !activeWorkspaceId) return;
    const controller = new AbortController();

    Promise.all([
      automationsApi.listWorkflows(activeWorkspaceId, controller.signal),
      automationsApi.listExecutions(activeWorkspaceId, { limit: 15, offset: 0 }, controller.signal),
    ])
      .then(([wfRes, execRes]) => {
        if (controller.signal.aborted) return;
        setApiState({
          key: requestKey,
          workflows: wfRes.items,
          executions: execRes.items,
          apConfigured: wfRes.activepieces_configured,
          error: null,
        });
      })
      .catch((err: unknown) => {
        if (controller.signal.aborted) return;
        setApiState({
          key: requestKey,
          workflows: [],
          executions: [],
          apConfigured: false,
          error: handleApiError(err, "Failed to load workflows from backend."),
        });
      });

    return () => controller.abort();
  }, [liveEnabled, activeWorkspaceId, requestKey, handleApiError]);

  const currentMatch = liveEnabled && apiState.key === requestKey ? apiState : null;
  const isLoading = liveEnabled && currentMatch === null;
  const loadError = liveEnabled ? (currentMatch?.error ?? null) : null;

  const workflows = useMemo(
    () => (useMock ? MOCK_PREVIEW_WORKFLOWS : (currentMatch?.workflows ?? [])),
    [useMock, currentMatch]
  );
  const executions = useMemo(
    () => (useMock ? [] : (currentMatch?.executions ?? [])),
    [useMock, currentMatch]
  );
  const apConfigured = useMock ? false : (currentMatch?.apConfigured ?? false);

  const handleToggle = async (wf: BackendWorkflowItem) => {
    if (!liveEnabled || !activeWorkspaceId) return;
    setBusyId(wf.id);
    setActionError(null);
    try {
      await automationsApi.updateWorkflow(activeWorkspaceId, wf.id, { enabled: !wf.enabled });
      setRefreshToken((n) => n + 1);
    } catch (err) {
      setActionError(handleApiError(err, "Could not update workflow status."));
    } finally {
      setBusyId(null);
    }
  };

  const handleManualTrigger = async (wf: BackendWorkflowItem) => {
    if (!liveEnabled || !activeWorkspaceId) return;
    setBusyId(wf.id);
    setActionError(null);
    try {
      await automationsApi.triggerWorkflow(activeWorkspaceId, wf.id);
      setRefreshToken((n) => n + 1);
    } catch (err) {
      setActionError(handleApiError(err, "Could not trigger workflow."));
    } finally {
      setBusyId(null);
    }
  };

  const handleDelete = async (wf: BackendWorkflowItem) => {
    if (!liveEnabled || !activeWorkspaceId) return;
    setBusyId(wf.id);
    setActionError(null);
    try {
      await automationsApi.deleteWorkflow(activeWorkspaceId, wf.id);
      setRefreshToken((n) => n + 1);
    } catch (err) {
      setActionError(handleApiError(err, "Could not delete workflow."));
    } finally {
      setBusyId(null);
    }
  };

  const handleRunReminders = async () => {
    if (!liveEnabled || !activeWorkspaceId) return;
    setBusyId("reminders");
    setActionError(null);
    try {
      const res = await automationsApi.runReminders(activeWorkspaceId);
      setReminderBanner(res);
      setRefreshToken((n) => n + 1);
    } catch (err) {
      setActionError(handleApiError(err, "Could not run reminder scan."));
    } finally {
      setBusyId(null);
    }
  };

  const handleCreate = async (event: FormEvent) => {
    event.preventDefault();
    if (!liveEnabled || !activeWorkspaceId || !formName.trim()) return;
    setCreating(true);
    setActionError(null);
    try {
      await automationsApi.createWorkflow(activeWorkspaceId, {
        name: formName.trim(),
        description: formDescription.trim(),
        trigger_type: formTrigger,
        activepieces_flow_id: formFlowId.trim() || null,
        enabled: true,
      });
      setFormName("");
      setFormDescription("");
      setFormFlowId("");
      setCreateOpen(false);
      setRefreshToken((n) => n + 1);
    } catch (err) {
      setActionError(handleApiError(err, "Could not create workflow."));
    } finally {
      setCreating(false);
    }
  };

  return (
    <section className="space-y-6">
      <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
        <div>
          <h2 className="text-2xl font-bold">Workflows &amp; Executions</h2>
          <p className="mt-1 text-sm text-muted">
            Manage server-backed event workflows, scheduled reminders, and ActivePieces triggers.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <StatusBadge
            label={apConfigured ? "ActivePieces Connected" : "ActivePieces Unconfigured"}
            tone={apConfigured ? "success" : "neutral"}
            bordered
          />
          <button
            type="button"
            disabled={!liveEnabled || busyId === "reminders"}
            onClick={() => void handleRunReminders()}
            className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-border bg-surface px-3 text-xs font-semibold text-foreground transition hover:bg-surface-muted disabled:cursor-not-allowed disabled:opacity-50"
          >
            <ClockIcon className="h-3.5 w-3.5 text-muted" />
            <span>{busyId === "reminders" ? "Scanning…" : "Run Reminders"}</span>
          </button>
          <button
            type="button"
            disabled={!liveEnabled}
            onClick={() => setCreateOpen(true)}
            className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-accent px-3.5 text-xs font-semibold text-accent-foreground transition hover:bg-accent-hover disabled:cursor-not-allowed disabled:opacity-50"
          >
            <PlusIcon className="h-3.5 w-3.5" />
            <span>Register Workflow</span>
          </button>
          <button
            type="button"
            disabled={isLoading || useMock}
            onClick={() => setRefreshToken((n) => n + 1)}
            aria-label="Refresh workflows"
            className="flex h-9 w-9 items-center justify-center rounded-xl border border-border bg-surface text-muted transition hover:bg-surface-muted hover:text-foreground disabled:opacity-50"
          >
            <RefreshCwIcon className={cn("h-3.5 w-3.5", isLoading && "animate-spin")} />
          </button>
        </div>
      </div>

      {useMock && (
        <div className="rounded-xl border border-border bg-surface-subtle px-4 py-3 text-xs text-muted">
          Preview mode active (`NEXT_PUBLIC_USE_MOCK_DATA=true`). Connect the FastAPI backend to register, trigger, and inspect real workflows.
        </div>
      )}

      {(loadError || actionError) && (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-danger-border bg-danger-bg px-4 py-3 text-xs font-medium text-danger-fg"
        >
          <span>{actionError ?? loadError}</span>
          <button
            type="button"
            onClick={() => {
              setActionError(null);
              setRefreshToken((n) => n + 1);
            }}
            className="rounded-lg border border-danger-border bg-surface px-3 py-1 font-semibold text-foreground"
          >
            Retry
          </button>
        </div>
      )}

      {reminderBanner && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-accent-soft-border bg-accent-soft px-4 py-3 text-xs text-foreground">
          <span>
            {reminderBanner.skipped
              ? `Reminders skipped: ${reminderBanner.reason ?? "disabled"}`
              : `Reminder scan complete: ${reminderBanner.created} new reminder(s), ${reminderBanner.duplicates_skipped} duplicate(s) skipped (in-app only; emails not sent).`}
          </span>
          <button
            type="button"
            onClick={() => setReminderBanner(null)}
            className="font-semibold text-accent hover:underline"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* Workflows List */}
      <div className="overflow-hidden rounded-2xl border border-border bg-surface">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[700px] text-left">
            <thead>
              <tr className="border-b border-border bg-surface-subtle text-[11px] font-semibold uppercase tracking-wider text-muted">
                <th className="px-5 py-3.5">Workflow</th>
                <th className="px-5 py-3.5">Trigger</th>
                <th className="px-5 py-3.5">Runs</th>
                <th className="px-5 py-3.5">Last Run</th>
                <th className="px-5 py-3.5">Status</th>
                <th className="px-5 py-3.5 text-right">Actions</th>
              </tr>
            </thead>
            <tbody>
              {isLoading ? (
                <tr>
                  <td colSpan={6} className="px-5 py-6 text-center text-xs text-muted">
                    Loading workflows…
                  </td>
                </tr>
              ) : (
                workflows.map((wf) => (
                  <tr key={wf.id} className="border-b border-border/70 last:border-0 hover:bg-surface-subtle/60">
                    <td className="px-5 py-4">
                      <p className="text-sm font-semibold text-foreground">{wf.name}</p>
                      {wf.description && (
                        <p className="mt-0.5 line-clamp-1 text-xs text-muted">{wf.description}</p>
                      )}
                      {wf.activepieces_flow_id && (
                        <p className="mt-0.5 font-mono text-[10px] text-accent">
                          AP flow: {wf.activepieces_flow_id}
                        </p>
                      )}
                    </td>
                    <td className="px-5 py-4 font-mono text-xs text-muted">{wf.trigger_type}</td>
                    <td className="px-5 py-4 text-xs text-muted">{wf.execution_count}</td>
                    <td className="whitespace-nowrap px-5 py-4 text-xs text-muted">
                      <p>{formatTs(wf.last_run_at)}</p>
                      {wf.last_status && (
                        <div className="mt-1">
                          <StatusBadge label={wf.last_status} tone={statusTone(wf.last_status)} bordered />
                        </div>
                      )}
                    </td>
                    <td className="px-5 py-4">
                      <StatusBadge
                        label={wf.enabled ? "Enabled" : "Paused"}
                        tone={wf.enabled ? "success" : "neutral"}
                        bordered
                      />
                    </td>
                    <td className="px-5 py-4 text-right">
                      <div className="flex items-center justify-end gap-1.5">
                        <button
                          type="button"
                          disabled={!liveEnabled || busyId === wf.id}
                          onClick={() => void handleToggle(wf)}
                          className="rounded-lg border border-border px-2.5 py-1 text-xs font-semibold transition hover:bg-surface-muted disabled:opacity-50"
                        >
                          {wf.enabled ? "Pause" : "Enable"}
                        </button>
                        <button
                          type="button"
                          disabled={!liveEnabled || busyId === wf.id}
                          onClick={() => void handleManualTrigger(wf)}
                          className="inline-flex items-center gap-1 rounded-lg border border-accent-soft-border bg-accent-soft px-2.5 py-1 text-xs font-semibold text-accent transition hover:opacity-90 disabled:opacity-50"
                        >
                          <ZapIcon className="h-3 w-3" />
                          <span>Test</span>
                        </button>
                        <button
                          type="button"
                          disabled={!liveEnabled || busyId === wf.id}
                          onClick={() => void handleDelete(wf)}
                          className="rounded-lg border border-border px-2.5 py-1 text-xs font-semibold text-danger-fg transition hover:bg-danger-bg disabled:opacity-50"
                        >
                          Delete
                        </button>
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
          {!isLoading && !loadError && workflows.length === 0 && (
            <EmptyState message="No workflows registered yet. Register a workflow to automate workspace events." />
          )}
        </div>
      </div>

      {/* Execution History */}
      <div className="space-y-3">
        <h3 className="text-lg font-bold">Execution History</h3>
        <div className="overflow-hidden rounded-2xl border border-border bg-surface">
          <div className="overflow-x-auto">
            <table className="w-full min-w-[640px] text-left">
              <thead>
                <tr className="border-b border-border bg-surface-subtle text-[11px] font-semibold uppercase tracking-wider text-muted">
                  <th className="px-5 py-3">Workflow / Trigger</th>
                  <th className="px-5 py-3">Status</th>
                  <th className="px-5 py-3">Attempts</th>
                  <th className="px-5 py-3">Completed</th>
                </tr>
              </thead>
              <tbody>
                {executions.map((ex) => (
                  <tr key={ex.id} className="border-b border-border/70 last:border-0">
                    <td className="px-5 py-3.5">
                      <p className="text-xs font-semibold text-foreground">
                        {ex.workflow_name ?? ex.trigger_type}
                      </p>
                      <p className="font-mono text-[11px] text-muted">{ex.trigger_type}</p>
                      {ex.error_message && (
                        <p className="mt-0.5 text-xs text-danger-fg">{ex.error_message}</p>
                      )}
                    </td>
                    <td className="px-5 py-3.5">
                      <StatusBadge label={ex.status} tone={statusTone(ex.status)} bordered />
                    </td>
                    <td className="px-5 py-3.5 text-xs text-muted">{ex.attempts}</td>
                    <td className="whitespace-nowrap px-5 py-3.5 text-xs text-muted">
                      {formatTs(ex.completed_at ?? ex.created_at)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            {!isLoading && executions.length === 0 && (
              <EmptyState message="No workflow execution records yet." />
            )}
          </div>
        </div>
      </div>

      {/* Create Workflow Modal */}
      <Modal
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        eyebrow="Automation Registry"
        title="Register Workflow"
        subtitle="Connect a BuzzFlow event or schedule to an optional ActivePieces flow ID."
      >
        <form onSubmit={(e) => void handleCreate(e)} className="space-y-4">
          <div>
            <label htmlFor="wf-name" className="mb-1 block text-xs font-semibold">
              Workflow name
            </label>
            <input
              id="wf-name"
              required
              value={formName}
              onChange={(e) => setFormName(e.target.value)}
              placeholder="e.g. Payment Confirmation Flow"
              className="w-full rounded-xl border border-border bg-surface px-3.5 py-2.5 text-sm outline-none focus:border-accent"
            />
          </div>
          <div>
            <label htmlFor="wf-trigger" className="mb-1 block text-xs font-semibold">
              Trigger type
            </label>
            <select
              id="wf-trigger"
              value={formTrigger}
              onChange={(e) => setFormTrigger(e.target.value)}
              className="w-full rounded-xl border border-border bg-surface px-3.5 py-2.5 text-sm outline-none focus:border-accent"
            >
              {AUTOMATION_TRIGGER_TYPES.map((t) => (
                <option key={t} value={t}>
                  {t}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor="wf-desc" className="mb-1 block text-xs font-semibold">
              Description (optional)
            </label>
            <input
              id="wf-desc"
              value={formDescription}
              onChange={(e) => setFormDescription(e.target.value)}
              placeholder="Short summary of what this workflow does"
              className="w-full rounded-xl border border-border bg-surface px-3.5 py-2.5 text-sm outline-none focus:border-accent"
            />
          </div>
          <div>
            <label htmlFor="wf-ap-flow" className="mb-1 block text-xs font-semibold">
              ActivePieces Flow ID (optional)
            </label>
            <input
              id="wf-ap-flow"
              value={formFlowId}
              onChange={(e) => setFormFlowId(e.target.value)}
              placeholder="Leave blank for internal-only execution"
              className="w-full rounded-xl border border-border bg-surface px-3.5 py-2.5 font-mono text-xs outline-none focus:border-accent"
            />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setCreateOpen(false)}
              className="rounded-xl border border-border px-4 py-2 text-xs font-semibold hover:bg-surface-muted"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={creating}
              className="inline-flex items-center gap-1.5 rounded-xl bg-accent px-4 py-2 text-xs font-semibold text-accent-foreground hover:bg-accent-hover disabled:opacity-50"
            >
              <CheckIcon className="h-3.5 w-3.5" />
              <span>{creating ? "Saving…" : "Save Workflow"}</span>
            </button>
          </div>
        </form>
      </Modal>
    </section>
  );
}
