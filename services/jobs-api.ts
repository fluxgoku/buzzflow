import { businessApiClient, buildWorkspaceHeaders } from "./business-api";

export type BackgroundJobStatus =
  | "PENDING"
  | "STARTED"
  | "RETRY"
  | "SUCCESS"
  | "FAILURE";

export interface BackgroundJobItem {
  task_id: string;
  task_name: string;
  status: BackgroundJobStatus;
  attempts: number;
  max_retries: number;
  result_meta: Record<string, unknown> | null;
  error_code: string | null;
  error_message: string | null;
  created_at: string | null;
  started_at: string | null;
  completed_at: string | null;
  updated_at: string | null;
}

export interface BackgroundJobListResponse {
  items: BackgroundJobItem[];
  total: number;
  limit: number;
  offset: number;
}

export const jobsApi = {
  list(
    workspaceId: string,
    params?: {
      status?: BackgroundJobStatus;
      task_name?: string;
      limit?: number;
      offset?: number;
    },
    signal?: AbortSignal
  ) {
    return businessApiClient.get<BackgroundJobListResponse>("/api/v1/jobs", {
      headers: buildWorkspaceHeaders(workspaceId),
      params: {
        status: params?.status,
        task_name: params?.task_name,
        limit: params?.limit ?? 10,
        offset: params?.offset ?? 0,
      },
      signal,
    });
  },

  getById(workspaceId: string, taskId: string, signal?: AbortSignal) {
    return businessApiClient.get<BackgroundJobItem>(
      `/api/v1/jobs/${encodeURIComponent(taskId)}`,
      {
        headers: buildWorkspaceHeaders(workspaceId),
        signal,
      }
    );
  },
};

/**
 * Preview-only sample jobs used strictly when `NEXT_PUBLIC_USE_MOCK_DATA=true`.
 * Never used as a fallback when API mode requests fail.
 */
export const MOCK_PREVIEW_JOBS: BackgroundJobItem[] = [
  {
    task_id: "preview-job-0001-noop",
    task_name: "buzzflow.example.noop",
    status: "SUCCESS",
    attempts: 1,
    max_retries: 3,
    result_meta: { ok: true, label: "preview-smoke-check" },
    error_code: null,
    error_message: null,
    created_at: "2027-01-02T09:10:00+00:00",
    started_at: "2027-01-02T09:10:01+00:00",
    completed_at: "2027-01-02T09:10:01+00:00",
    updated_at: "2027-01-02T09:10:01+00:00",
  },
  {
    task_id: "preview-job-0002-evt",
    task_name: "buzzflow.events.process",
    status: "PENDING",
    attempts: 0,
    max_retries: 3,
    result_meta: null,
    error_code: null,
    error_message: null,
    created_at: "2027-01-02T09:15:00+00:00",
    started_at: null,
    completed_at: null,
    updated_at: "2027-01-02T09:15:00+00:00",
  },
  {
    task_id: "preview-job-0003-fail",
    task_name: "buzzflow.example.flaky_check",
    status: "FAILURE",
    attempts: 3,
    max_retries: 3,
    result_meta: null,
    error_code: "TransientError",
    error_message: "Preview failure: max retries reached (no backend connected).",
    created_at: "2027-01-02T08:45:00+00:00",
    started_at: "2027-01-02T08:45:02+00:00",
    completed_at: "2027-01-02T08:45:16+00:00",
    updated_at: "2027-01-02T08:45:16+00:00",
  },
];
