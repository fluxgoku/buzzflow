import { appConfig } from "@/lib/config";
import type { ApiErrorBody, QueryParams } from "@/types";
import { ApiError } from "./api-error";

export interface ApiClientConfig {
  baseUrl?: string;
  credentials?: RequestCredentials;
  timeoutMs?: number;
  getAuthToken?: () => string | null | undefined | Promise<string | null | undefined>;
  getWorkspaceId?: () => string | null | undefined;
}

export interface RequestOptions extends Omit<RequestInit, "body"> {
  params?: QueryParams;
  body?: unknown;
  timeoutMs?: number;
}

function buildUrl(baseUrl: string, path: string, params?: QueryParams): string {
  const normalizedBase = baseUrl.replace(/\/+$/, "");
  const normalizedPath = path.startsWith("/") ? path : `/${path}`;
  const url = `${normalizedBase}${normalizedPath}`;

  if (!params) return url;

  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined && value !== null && value !== "") {
      search.set(key, String(value));
    }
  }

  const query = search.toString();
  return query ? `${url}?${query}` : url;
}

/**
 * Contract-agnostic fetch wrapper ready for FastAPI integration.
 * Auth strategy (cookie vs bearer token) and workspace header remain pluggable
 * until backend conventions are finalized.
 */
export function createApiClient(config: ApiClientConfig = {}) {
  const resolveBaseUrl = () => config.baseUrl ?? appConfig.apiBaseUrl;
  const defaultTimeout = config.timeoutMs ?? 15000;

  async function request<T>(path: string, options: RequestOptions = {}): Promise<T> {
    const baseUrl = resolveBaseUrl();
    if (!baseUrl) {
      throw new ApiError(
        "API base URL is not configured. Set NEXT_PUBLIC_API_URL to enable live requests.",
        0
      );
    }

    const { params, body, headers: customHeaders, timeoutMs, signal, ...init } = options;
    const headers = new Headers(customHeaders);

    if (body !== undefined && !(body instanceof FormData) && !headers.has("Content-Type")) {
      headers.set("Content-Type", "application/json");
    }

    if (config.getAuthToken) {
      const token = await config.getAuthToken();
      if (token && !headers.has("Authorization")) {
        headers.set("Authorization", `Bearer ${token}`);
      }
    }

    if (config.getWorkspaceId) {
      const workspaceId = config.getWorkspaceId();
      if (workspaceId && !headers.has("X-Workspace-Id")) {
        headers.set("X-Workspace-Id", workspaceId);
      }
    }

    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), timeoutMs ?? defaultTimeout);

    if (signal) {
      if (signal.aborted) {
        controller.abort(signal.reason);
      } else {
        signal.addEventListener("abort", () => controller.abort(signal.reason), {
          once: true,
        });
      }
    }

    try {
      const response = await fetch(buildUrl(baseUrl, path, params), {
        ...init,
        headers,
        credentials: config.credentials ?? init.credentials,
        body:
          body === undefined
            ? undefined
            : body instanceof FormData
            ? body
            : JSON.stringify(body),
        signal: controller.signal,
      });

      if (response.status === 204) {
        return undefined as T;
      }

      const contentType = response.headers.get("content-type") ?? "";
      const isJson = contentType.includes("application/json");
      const payload = isJson ? await response.json().catch(() => null) : null;

      if (!response.ok) {
        throw ApiError.fromResponseBody(response.status, payload as ApiErrorBody | null);
      }

      return payload as T;
    } catch (error) {
      if (error instanceof ApiError) throw error;
      if (error instanceof DOMException && error.name === "AbortError") {
        throw new ApiError("Request timed out or was cancelled.", 408);
      }
      throw new ApiError(
        error instanceof Error ? error.message : "Network request failed.",
        0
      );
    } finally {
      clearTimeout(timeoutId);
    }
  }

  return {
    request,
    get: <T>(path: string, options?: RequestOptions) =>
      request<T>(path, { ...options, method: "GET" }),
    post: <T>(path: string, body?: unknown, options?: RequestOptions) =>
      request<T>(path, { ...options, method: "POST", body }),
    put: <T>(path: string, body?: unknown, options?: RequestOptions) =>
      request<T>(path, { ...options, method: "PUT", body }),
    patch: <T>(path: string, body?: unknown, options?: RequestOptions) =>
      request<T>(path, { ...options, method: "PATCH", body }),
    delete: <T>(path: string, options?: RequestOptions) =>
      request<T>(path, { ...options, method: "DELETE" }),
  };
}

export const apiClient = createApiClient();
