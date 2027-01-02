import { businessApiClient, buildWorkspaceHeaders } from "./business-api";

export type AutomationExecutionStatus =
  | "PENDING"
  | "STARTED"
  | "RETRY"
  | "SUCCESS"
  | "FAILURE"
  | "SKIPPED";

export const AUTOMATION_TRIGGER_TYPES = [
  "customer.created",
  "customer.updated",
  "invoice.created",
  "invoice.updated",
  "invoice.paid",
  "payment.received",
  "meeting.created",
  "meeting.updated",
  "task.created",
  "task.completed",
  "schedule.reminders",
  "webhook.inbound",
] as const;

export type AutomationTriggerType = (typeof AUTOMATION_TRIGGER_TYPES)[number];

export interface BackendWorkflowItem {
  id: string;
  name: string;
  description: string;
  trigger_type: string;
  category: string;
  enabled: boolean;
  activepieces_flow_id: string | null;
  config: Record<string, unknown>;
  execution_count: number;
  last_status: string | null;
  last_run_at: string | null;
  created_at: string | null;
  updated_at: string | null;
}

export interface BackendExecutionItem {
  id: string;
  workflow_id: string | null;
  workflow_name: string | null;
  job_task_id: string | null;
  event_id: string | null;
  trigger_type: string;
  status: AutomationExecutionStatus;
  attempts: number;
  error_code: string | null;
  error_message: string | null;
  metadata: Record<string, unknown>;
  started_at: string | null;
  completed_at: string | null;
  created_at: string | null;
  updated_at: string | null;
}

export interface ReminderRunResult {
  skipped: boolean;
  reason: string | null;
  created: number;
  duplicates_skipped: number;
  as_of_date: string | null;
  email_delivery: string;
  breakdown: Record<string, number>;
}

export const automationsApi = {
  listWorkflows(workspaceId: string, signal?: AbortSignal) {
    return businessApiClient.get<{
      items: BackendWorkflowItem[];
      activepieces_configured: boolean;
    }>("/api/v1/automations", {
      headers: buildWorkspaceHeaders(workspaceId),
      signal,
    });
  },

  createWorkflow(
    workspaceId: string,
    payload: {
      name: string;
      description?: string;
      trigger_type: string;
      category?: string;
      enabled?: boolean;
      activepieces_flow_id?: string | null;
    }
  ) {
    return businessApiClient.post<BackendWorkflowItem>("/api/v1/automations", payload, {
      headers: buildWorkspaceHeaders(workspaceId),
    });
  },

  updateWorkflow(
    workspaceId: string,
    workflowId: string,
    payload: Partial<{
      name: string;
      description: string;
      trigger_type: string;
      enabled: boolean;
      activepieces_flow_id: string | null;
    }>
  ) {
    return businessApiClient.patch<BackendWorkflowItem>(
      `/api/v1/automations/${encodeURIComponent(workflowId)}`,
      payload,
      { headers: buildWorkspaceHeaders(workspaceId) }
    );
  },

  deleteWorkflow(workspaceId: string, workflowId: string) {
    return businessApiClient.delete<void>(
      `/api/v1/automations/${encodeURIComponent(workflowId)}`,
      { headers: buildWorkspaceHeaders(workspaceId) }
    );
  },

  triggerWorkflow(workspaceId: string, workflowId: string) {
    return businessApiClient.post<BackendExecutionItem>(
      `/api/v1/automations/${encodeURIComponent(workflowId)}/trigger`,
      undefined,
      { headers: buildWorkspaceHeaders(workspaceId) }
    );
  },

  listExecutions(
    workspaceId: string,
    params?: { workflow_id?: string; status?: AutomationExecutionStatus; limit?: number; offset?: number },
    signal?: AbortSignal
  ) {
    return businessApiClient.get<{
      items: BackendExecutionItem[];
      total: number;
      limit: number;
      offset: number;
    }>("/api/v1/automations/executions", {
      headers: buildWorkspaceHeaders(workspaceId),
      params: {
        workflow_id: params?.workflow_id,
        status: params?.status,
        limit: params?.limit ?? 10,
        offset: params?.offset ?? 0,
      },
      signal,
    });
  },

  runReminders(workspaceId: string) {
    return businessApiClient.post<ReminderRunResult>(
      "/api/v1/automations/reminders/run",
      undefined,
      { headers: buildWorkspaceHeaders(workspaceId) }
    );
  },
};

/**
 * Preview-only workflows used strictly when `NEXT_PUBLIC_USE_MOCK_DATA=true`.
 * Never substituted when API-mode requests fail.
 */
export const MOCK_PREVIEW_WORKFLOWS: BackendWorkflowItem[] = [
  {
    id: "preview-wf-001",
    name: "Payment Received Handler",
    description: "Logs payment confirmations and triggers optional ActivePieces receipt flow.",
    trigger_type: "payment.received",
    category: "payments",
    enabled: true,
    activepieces_flow_id: null,
    config: {},
    execution_count: 14,
    last_status: "SUCCESS",
    last_run_at: "2027-01-02T10:05:00+00:00",
    created_at: "2027-01-01T08:00:00+00:00",
    updated_at: "2027-01-02T10:05:00+00:00",
  },
  {
    id: "preview-wf-002",
    name: "Daily Workspace Reminders",
    description: "Scans overdue/upcoming invoices, meetings, and tasks (in-app notifications).",
    trigger_type: "schedule.reminders",
    category: "reports",
    enabled: true,
    activepieces_flow_id: null,
    config: {},
    execution_count: 5,
    last_status: "SUCCESS",
    last_run_at: "2027-01-02T09:00:00+00:00",
    created_at: "2027-01-01T08:00:00+00:00",
    updated_at: "2027-01-02T09:00:00+00:00",
  },
];
