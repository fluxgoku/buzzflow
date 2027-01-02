import { businessApiClient, buildWorkspaceHeaders } from "./business-api";

export type AiFeature =
  | "assistant"
  | "invoice_followup"
  | "customer_draft"
  | "meeting_summary"
  | "task_prioritization"
  | "business_insights"
  | "revenue_analysis"
  | "recommendations";

export type AiTone = "Friendly" | "Professional" | "Firm";
export type AiPeriod = "7d" | "30d" | "90d" | "6m" | "12m";

export interface AiStatusResponse {
  enabled: boolean;
  configured: boolean;
  model: string;
  advisory_only: boolean;
}

export interface AiInteractionItem {
  id: string;
  feature: AiFeature;
  prompt_summary: string;
  response_text: string;
  provider: string;
  model: string;
  status: "SUCCESS" | "FAILURE" | "SKIPPED";
  input_tokens: number;
  output_tokens: number;
  error_code: string | null;
  error_message: string | null;
  metadata: Record<string, unknown>;
  advisory_only: boolean;
  created_at: string | null;
}

export const aiApi = {
  status(workspaceId: string, signal?: AbortSignal) {
    return businessApiClient.get<AiStatusResponse>("/api/v1/ai/status", {
      headers: buildWorkspaceHeaders(workspaceId),
      signal,
    });
  },

  assistant(workspaceId: string, prompt: string) {
    return businessApiClient.post<AiInteractionItem>(
      "/api/v1/ai/assistant",
      { prompt },
      { headers: buildWorkspaceHeaders(workspaceId) }
    );
  },

  invoiceFollowup(
    workspaceId: string,
    payload: { invoice_id: string; tone: AiTone; extra_context?: string }
  ) {
    return businessApiClient.post<AiInteractionItem>("/api/v1/ai/invoice-followup", payload, {
      headers: buildWorkspaceHeaders(workspaceId),
    });
  },

  customerDraft(
    workspaceId: string,
    payload: { customer_id: string; purpose: string; tone: AiTone }
  ) {
    return businessApiClient.post<AiInteractionItem>("/api/v1/ai/customer-draft", payload, {
      headers: buildWorkspaceHeaders(workspaceId),
    });
  },

  meetingSummary(
    workspaceId: string,
    payload: { meeting_id?: string | null; notes?: string }
  ) {
    return businessApiClient.post<AiInteractionItem>("/api/v1/ai/meeting-summary", payload, {
      headers: buildWorkspaceHeaders(workspaceId),
    });
  },

  taskPrioritization(workspaceId: string, focus?: string) {
    return businessApiClient.post<AiInteractionItem>(
      "/api/v1/ai/task-prioritization",
      { focus: focus ?? "" },
      { headers: buildWorkspaceHeaders(workspaceId) }
    );
  },

  businessInsights(workspaceId: string, payload: { period: AiPeriod; focus?: string }) {
    return businessApiClient.post<AiInteractionItem>("/api/v1/ai/business-insights", payload, {
      headers: buildWorkspaceHeaders(workspaceId),
    });
  },

  revenueAnalysis(workspaceId: string, payload: { period: AiPeriod; focus?: string }) {
    return businessApiClient.post<AiInteractionItem>("/api/v1/ai/revenue-analysis", payload, {
      headers: buildWorkspaceHeaders(workspaceId),
    });
  },

  recommendations(workspaceId: string, payload: { period: AiPeriod; focus?: string }) {
    return businessApiClient.post<AiInteractionItem>("/api/v1/ai/recommendations", payload, {
      headers: buildWorkspaceHeaders(workspaceId),
    });
  },

  listHistory(
    workspaceId: string,
    params?: { feature?: AiFeature; limit?: number; offset?: number },
    signal?: AbortSignal
  ) {
    return businessApiClient.get<{
      items: AiInteractionItem[];
      total: number;
      limit: number;
      offset: number;
    }>("/api/v1/ai/history", {
      headers: buildWorkspaceHeaders(workspaceId),
      params: {
        feature: params?.feature,
        limit: params?.limit ?? 15,
        offset: params?.offset ?? 0,
      },
      signal,
    });
  },

  deleteHistoryItem(workspaceId: string, interactionId: string) {
    return businessApiClient.delete<void>(
      `/api/v1/ai/history/${encodeURIComponent(interactionId)}`,
      { headers: buildWorkspaceHeaders(workspaceId) }
    );
  },
};

/**
 * Preview-only sample response used strictly when `NEXT_PUBLIC_USE_MOCK_DATA=true`.
 * Never returned when API-mode requests fail.
 */
export function buildMockAiPreview(feature: AiFeature, summary: string): AiInteractionItem {
  return {
    id: `preview-${Date.now()}`,
    feature,
    prompt_summary: summary,
    response_text:
      `[Preview Mode — no Claude API call was made]\n\n` +
      `When ANTHROPIC_API_KEY is configured on the FastAPI backend, BuzzFlow generates ` +
      `advisory ${feature.replace(/_/g, " ")} output grounded strictly in your authorized workspace records.`,
    provider: "anthropic-preview",
    model: "preview-mode",
    status: "SUCCESS",
    input_tokens: 0,
    output_tokens: 0,
    error_code: null,
    error_message: null,
    metadata: { preview: true },
    advisory_only: true,
    created_at: new Date().toISOString(),
  };
}
