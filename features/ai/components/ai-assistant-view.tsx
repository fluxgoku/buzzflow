"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import { useBuzzFlowData } from "@/components/providers/buzzflow-data-provider";
import { EmptyState } from "@/components/shared/empty-state";
import {
  CheckIcon,
  RefreshCwIcon,
  ShieldCheckIcon,
  SparklesIcon,
  XIcon,
} from "@/components/shared/icons";
import { PageHeader } from "@/components/shared/page-header";
import { StatusBadge } from "@/components/shared/status-badge";
import { useAuth } from "@/features/auth/hooks/use-auth";
import { appConfig } from "@/lib/config";
import { cn } from "@/lib/formatters";
import {
  aiApi,
  buildMockAiPreview,
  type AiFeature,
  type AiInteractionItem,
  type AiPeriod,
  type AiTone,
} from "@/services/ai-api";
import { ApiError } from "@/services/api-error";

const AI_FEATURES: Array<{ key: AiFeature; label: string; description: string }> = [
  { key: "assistant", label: "Business Assistant", description: "Ask questions grounded in workspace analytics." },
  { key: "invoice_followup", label: "Invoice Follow-up", description: "Draft a reminder message for human review." },
  { key: "customer_draft", label: "Customer Draft", description: "Compose tailored client communication." },
  { key: "meeting_summary", label: "Meeting Summary", description: "Summarize notes & suggest follow-up tasks." },
  { key: "task_prioritization", label: "Task Prioritization", description: "Rank open tasks by urgency and impact." },
  { key: "business_insights", label: "Business Insights", description: "Executive performance highlights." },
  { key: "revenue_analysis", label: "Revenue Analysis", description: "Billed vs collected & overdue analysis." },
  { key: "recommendations", label: "Recommendations", description: "Context-aware operational next steps." },
];

const TONES: AiTone[] = ["Friendly", "Professional", "Firm"];
const PERIODS: AiPeriod[] = ["7d", "30d", "90d", "6m", "12m"];

function formatTime(iso: string | null): string {
  if (!iso) return "—";
  const d = new Date(iso);
  return Number.isNaN(d.getTime())
    ? "—"
    : d.toLocaleString("en-IN", { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" });
}

export function AiAssistantView() {
  const useMock = appConfig.useMockData;
  const { activeWorkspaceId, status: authStatus, refreshSession } = useAuth();
  const { customers, invoices, meetings } = useBuzzFlowData();

  const liveEnabled =
    !useMock &&
    Boolean(appConfig.apiBaseUrl) &&
    authStatus === "authenticated" &&
    Boolean(activeWorkspaceId);

  const [feature, setFeature] = useState<AiFeature>("assistant");
  const [prompt, setPrompt] = useState("");
  const [selectedInvoiceId, setSelectedInvoiceId] = useState("");
  const [selectedCustomerId, setSelectedCustomerId] = useState("");
  const [selectedMeetingId, setSelectedMeetingId] = useState("");
  const [notes, setNotes] = useState("");
  const [tone, setTone] = useState<AiTone>("Professional");
  const [period, setPeriod] = useState<AiPeriod>("30d");

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [latestResult, setLatestResult] = useState<AiInteractionItem | null>(null);
  const [copied, setCopied] = useState(false);
  const [refreshToken, setRefreshToken] = useState(0);

  const requestKey = `${activeWorkspaceId ?? ""}|${refreshToken}`;
  const [apiState, setApiState] = useState<{
    key: string;
    configured: boolean;
    model: string;
    history: AiInteractionItem[];
  }>({ key: "", configured: false, model: "", history: [] });
  const [mockHistory, setMockHistory] = useState<AiInteractionItem[]>([]);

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
      aiApi.status(activeWorkspaceId, controller.signal),
      aiApi.listHistory(activeWorkspaceId, { limit: 15, offset: 0 }, controller.signal),
    ])
      .then(([statusRes, histRes]) => {
        if (controller.signal.aborted) return;
        setApiState({
          key: requestKey,
          configured: statusRes.configured,
          model: statusRes.model,
          history: histRes.items,
        });
      })
      .catch((err: unknown) => {
        if (controller.signal.aborted) return;
        setError(handleApiError(err, "Failed to load AI status."));
      });

    return () => controller.abort();
  }, [liveEnabled, activeWorkspaceId, requestKey, handleApiError]);

  const currentMatch = liveEnabled && apiState.key === requestKey ? apiState : null;
  const aiConfigured = useMock ? false : (currentMatch?.configured ?? false);
  const aiModel = useMock ? "preview-mode" : (currentMatch?.model ?? "");
  const history = useMock ? mockHistory : (currentMatch?.history ?? []);

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    setError(null);
    setCopied(false);

    if (useMock) {
      const preview = buildMockAiPreview(
        feature,
        prompt.trim() || `${feature.replace(/_/g, " ")} preview`
      );
      setLatestResult(preview);
      setMockHistory((prev) => [preview, ...prev].slice(0, 15));
      return;
    }

    if (!liveEnabled || !activeWorkspaceId) {
      setError("Please sign in to an authorized workspace to use AI Assistant.");
      return;
    }

    setSubmitting(true);
    try {
      let res: AiInteractionItem;
      if (feature === "assistant") {
        res = await aiApi.assistant(activeWorkspaceId, prompt.trim());
      } else if (feature === "invoice_followup") {
        const invId = selectedInvoiceId || String(invoices[0]?.id ?? "");
        if (!invId) throw new Error("Select an invoice first.");
        res = await aiApi.invoiceFollowup(activeWorkspaceId, {
          invoice_id: invId,
          tone,
          extra_context: prompt.trim(),
        });
      } else if (feature === "customer_draft") {
        const custId = selectedCustomerId || String(customers[0]?.id ?? "");
        if (!custId) throw new Error("Select a customer first.");
        res = await aiApi.customerDraft(activeWorkspaceId, {
          customer_id: custId,
          purpose: prompt.trim() || "Friendly check-in",
          tone,
        });
      } else if (feature === "meeting_summary") {
        res = await aiApi.meetingSummary(activeWorkspaceId, {
          meeting_id: selectedMeetingId || null,
          notes: notes.trim(),
        });
      } else if (feature === "task_prioritization") {
        res = await aiApi.taskPrioritization(activeWorkspaceId, prompt.trim());
      } else if (feature === "business_insights") {
        res = await aiApi.businessInsights(activeWorkspaceId, {
          period,
          focus: prompt.trim(),
        });
      } else if (feature === "revenue_analysis") {
        res = await aiApi.revenueAnalysis(activeWorkspaceId, {
          period,
          focus: prompt.trim(),
        });
      } else {
        res = await aiApi.recommendations(activeWorkspaceId, {
          period,
          focus: prompt.trim(),
        });
      }
      setLatestResult(res);
      setRefreshToken((n) => n + 1);
    } catch (err) {
      setError(handleApiError(err, "AI request failed."));
    } finally {
      setSubmitting(false);
    }
  };

  const handleDeleteHistory = async (id: string) => {
    if (useMock) {
      setMockHistory((prev) => prev.filter((item) => item.id !== id));
      return;
    }
    if (!activeWorkspaceId) return;
    try {
      await aiApi.deleteHistoryItem(activeWorkspaceId, id);
      setRefreshToken((n) => n + 1);
    } catch (err) {
      setError(handleApiError(err, "Could not delete interaction."));
    }
  };

  const handleCopy = async () => {
    if (!latestResult?.response_text) return;
    try {
      await navigator.clipboard.writeText(latestResult.response_text);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      setError("Could not copy to clipboard.");
    }
  };

  const activeFeatureMeta = AI_FEATURES.find((f) => f.key === feature) ?? AI_FEATURES[0];

  return (
    <div className="mx-auto max-w-[1500px] space-y-6 p-5 md:p-9">
      <PageHeader
        eyebrow="Anthropic Claude"
        title="AI Business Assistant"
        subtitle="Generate advisory drafts, meeting summaries, task rankings, and revenue insights from your workspace data."
        action={
          <StatusBadge
            label={
              useMock
                ? "Preview Mode"
                : aiConfigured
                  ? `Connected · ${aiModel}`
                  : "API Key Not Configured"
            }
            tone={useMock ? "neutral" : aiConfigured ? "success" : "warning"}
            bordered
          />
        }
      />

      {/* Advisory Safety Banner */}
      <div className="flex items-start gap-3 rounded-2xl border border-accent-soft-border bg-accent-soft px-4 py-3 text-xs text-foreground">
        <ShieldCheckIcon className="mt-0.5 h-4 w-4 shrink-0 text-accent" />
        <p>
          <strong>Advisory only:</strong> AI outputs are drafts and recommendations for human review. BuzzFlow never automatically sends messages or alters financial records from AI responses.
        </p>
      </div>

      {/* Capability Selector */}
      <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
        {AI_FEATURES.map((item) => {
          const active = item.key === feature;
          return (
            <button
              key={item.key}
              type="button"
              onClick={() => {
                setFeature(item.key);
                setError(null);
              }}
              className={cn(
                "rounded-2xl border p-3.5 text-left transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                active
                  ? "border-accent-soft-border bg-accent-soft text-foreground"
                  : "border-border bg-surface text-muted hover:border-border-strong hover:text-foreground"
              )}
            >
              <p className="text-xs font-bold">{item.label}</p>
              <p className="mt-1 line-clamp-2 text-[11px] text-muted">{item.description}</p>
            </button>
          );
        })}
      </div>

      <div className="grid gap-6 xl:grid-cols-3">
        {/* Composer + Latest Output */}
        <div className="space-y-5 xl:col-span-2">
          <form
            onSubmit={(e) => void handleSubmit(e)}
            className="space-y-4 rounded-2xl border border-border bg-surface p-5"
          >
            <div>
              <h2 className="text-base font-bold">{activeFeatureMeta.label}</h2>
              <p className="mt-0.5 text-xs text-muted">{activeFeatureMeta.description}</p>
            </div>

            {feature === "invoice_followup" && (
              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label htmlFor="ai-invoice" className="mb-1 block text-xs font-semibold">
                    Invoice
                  </label>
                  <select
                    id="ai-invoice"
                    value={selectedInvoiceId || String(invoices[0]?.id ?? "")}
                    onChange={(e) => setSelectedInvoiceId(e.target.value)}
                    className="w-full rounded-xl border border-border bg-surface px-3 py-2.5 text-sm outline-none focus:border-accent"
                  >
                    {invoices.length === 0 && <option value="">No invoices available</option>}
                    {invoices.map((inv) => (
                      <option key={inv.id} value={String(inv.id)}>
                        {inv.invoiceNo} · {inv.customer} ({inv.status})
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label htmlFor="ai-tone" className="mb-1 block text-xs font-semibold">
                    Tone
                  </label>
                  <select
                    id="ai-tone"
                    value={tone}
                    onChange={(e) => setTone(e.target.value as AiTone)}
                    className="w-full rounded-xl border border-border bg-surface px-3 py-2.5 text-sm outline-none focus:border-accent"
                  >
                    {TONES.map((t) => (
                      <option key={t} value={t}>
                        {t}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
            )}

            {feature === "customer_draft" && (
              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label htmlFor="ai-customer" className="mb-1 block text-xs font-semibold">
                    Customer
                  </label>
                  <select
                    id="ai-customer"
                    value={selectedCustomerId || String(customers[0]?.id ?? "")}
                    onChange={(e) => setSelectedCustomerId(e.target.value)}
                    className="w-full rounded-xl border border-border bg-surface px-3 py-2.5 text-sm outline-none focus:border-accent"
                  >
                    {customers.length === 0 && <option value="">No customers available</option>}
                    {customers.map((c) => (
                      <option key={c.id} value={String(c.id)}>
                        {c.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label htmlFor="ai-cust-tone" className="mb-1 block text-xs font-semibold">
                    Tone
                  </label>
                  <select
                    id="ai-cust-tone"
                    value={tone}
                    onChange={(e) => setTone(e.target.value as AiTone)}
                    className="w-full rounded-xl border border-border bg-surface px-3 py-2.5 text-sm outline-none focus:border-accent"
                  >
                    {TONES.map((t) => (
                      <option key={t} value={t}>
                        {t}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
            )}

            {feature === "meeting_summary" && (
              <div className="space-y-3">
                <div>
                  <label htmlFor="ai-meeting" className="mb-1 block text-xs font-semibold">
                    Linked meeting (optional)
                  </label>
                  <select
                    id="ai-meeting"
                    value={selectedMeetingId}
                    onChange={(e) => setSelectedMeetingId(e.target.value)}
                    className="w-full rounded-xl border border-border bg-surface px-3 py-2.5 text-sm outline-none focus:border-accent"
                  >
                    <option value="">None (use pasted notes below)</option>
                    {meetings.map((m) => (
                      <option key={m.id} value={String(m.id)}>
                        {m.title} ({m.date})
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label htmlFor="ai-notes" className="mb-1 block text-xs font-semibold">
                    Meeting notes
                  </label>
                  <textarea
                    id="ai-notes"
                    rows={4}
                    value={notes}
                    onChange={(e) => setNotes(e.target.value)}
                    placeholder="Paste discussion points, decisions, or raw notes..."
                    className="w-full rounded-xl border border-border bg-surface px-3.5 py-2.5 text-sm outline-none focus:border-accent"
                  />
                </div>
              </div>
            )}

            {(feature === "business_insights" ||
              feature === "revenue_analysis" ||
              feature === "recommendations") && (
              <div>
                <label htmlFor="ai-period" className="mb-1 block text-xs font-semibold">
                  Analysis period
                </label>
                <select
                  id="ai-period"
                  value={period}
                  onChange={(e) => setPeriod(e.target.value as AiPeriod)}
                  className="w-40 rounded-xl border border-border bg-surface px-3 py-2 text-sm outline-none focus:border-accent"
                >
                  {PERIODS.map((p) => (
                    <option key={p} value={p}>
                      {p}
                    </option>
                  ))}
                </select>
              </div>
            )}

            {feature !== "meeting_summary" && (
              <div>
                <label htmlFor="ai-prompt" className="mb-1 block text-xs font-semibold">
                  {feature === "assistant"
                    ? "Your question"
                    : feature === "customer_draft"
                      ? "Message purpose"
                      : "Focus / extra context (optional)"}
                </label>
                <textarea
                  id="ai-prompt"
                  rows={3}
                  required={feature === "assistant" || feature === "customer_draft"}
                  value={prompt}
                  onChange={(e) => setPrompt(e.target.value)}
                  placeholder={
                    feature === "assistant"
                      ? "e.g. Which overdue invoices should I prioritize this week?"
                      : "Optional guidance for Claude..."
                  }
                  className="w-full rounded-xl border border-border bg-surface px-3.5 py-2.5 text-sm outline-none focus:border-accent"
                />
              </div>
            )}

            {error && (
              <div
                role="alert"
                className="rounded-xl border border-danger-border bg-danger-bg px-4 py-2.5 text-xs font-medium text-danger-fg"
              >
                {error}
              </div>
            )}

            <div className="flex justify-end">
              <button
                type="submit"
                disabled={submitting}
                className="inline-flex h-10 items-center gap-2 rounded-xl bg-accent px-5 text-sm font-semibold text-accent-foreground transition hover:bg-accent-hover disabled:cursor-not-allowed disabled:opacity-60"
              >
                <SparklesIcon className="h-4 w-4" />
                <span>{submitting ? "Generating…" : useMock ? "Preview Output" : "Generate with Claude"}</span>
              </button>
            </div>
          </form>

          {latestResult && (
            <div className="space-y-3 rounded-2xl border border-border bg-surface p-5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <StatusBadge label={latestResult.status} tone="success" bordered />
                  <span className="text-xs text-muted">
                    {latestResult.model} · {latestResult.input_tokens + latestResult.output_tokens} tokens
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => void handleCopy()}
                  className="inline-flex items-center gap-1 rounded-lg border border-border px-2.5 py-1 text-xs font-semibold hover:bg-surface-muted"
                >
                  <CheckIcon className="h-3.5 w-3.5" />
                  <span>{copied ? "Copied" : "Copy"}</span>
                </button>
              </div>
              <pre className="whitespace-pre-wrap font-sans text-sm leading-6 text-foreground">
                {latestResult.response_text}
              </pre>
            </div>
          )}
        </div>

        {/* Interaction History */}
        <aside className="rounded-2xl border border-border bg-surface p-5">
          <div className="mb-4 flex items-center justify-between">
            <div>
              <h2 className="text-base font-bold">Interaction History</h2>
              <p className="text-xs text-muted">Scoped to your workspace &amp; account</p>
            </div>
            {!useMock && (
              <button
                type="button"
                onClick={() => setRefreshToken((n) => n + 1)}
                aria-label="Refresh AI history"
                className="rounded-lg p-1.5 text-muted hover:bg-surface-muted hover:text-foreground"
              >
                <RefreshCwIcon className="h-3.5 w-3.5" />
              </button>
            )}
          </div>

          <div className="max-h-[520px] space-y-2.5 overflow-y-auto">
            {history.length === 0 ? (
              <EmptyState message="No AI interactions yet." />
            ) : (
              history.map((item) => (
                <div
                  key={item.id}
                  className="rounded-xl border border-border bg-surface-subtle p-3 text-xs"
                >
                  <div className="flex items-start justify-between gap-2">
                    <button
                      type="button"
                      onClick={() => setLatestResult(item)}
                      className="min-w-0 flex-1 text-left"
                    >
                      <p className="font-semibold text-foreground">{item.feature.replace(/_/g, " ")}</p>
                      <p className="mt-0.5 line-clamp-2 text-muted">{item.prompt_summary}</p>
                      <p className="mt-1 text-[10px] text-muted-subtle">{formatTime(item.created_at)}</p>
                    </button>
                    <button
                      type="button"
                      aria-label="Delete interaction"
                      onClick={() => void handleDeleteHistory(item.id)}
                      className="rounded p-1 text-muted hover:bg-surface-muted hover:text-danger-fg"
                    >
                      <XIcon className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>
        </aside>
      </div>
    </div>
  );
}
