import { createApiClient } from "./api-client";

/**
 * Shared business API client reusing the repository's single `createApiClient` factory.
 * Sends HttpOnly session cookies (`credentials: "include"`) and CSRF header.
 * Never reads or writes authentication tokens in browser storage.
 */
export const businessApiClient = createApiClient({
  credentials: "include",
});

export function buildWorkspaceHeaders(workspaceId: string | null | undefined): HeadersInit {
  const headers: Record<string, string> = {
    "X-Requested-With": "BuzzFlow",
  };
  if (workspaceId) {
    headers["X-Workspace-Id"] = workspaceId;
  }
  return headers;
}

export interface ApiPaginatedResponse<T> {
  items: T[];
  total: number;
  page: number;
  page_size: number;
}
