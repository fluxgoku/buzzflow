import type { ApiErrorBody, FastApiValidationIssue } from "@/types";

export class ApiError extends Error {
  readonly status: number;
  readonly fieldErrors: Record<string, string>;
  readonly rawBody?: ApiErrorBody;

  constructor(
    message: string,
    status: number,
    options?: { fieldErrors?: Record<string, string>; rawBody?: ApiErrorBody }
  ) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.fieldErrors = options?.fieldErrors ?? {};
    this.rawBody = options?.rawBody;
  }

  static fromResponseBody(status: number, body: ApiErrorBody | null): ApiError {
    if (body && Array.isArray(body.detail)) {
      const fieldErrors: Record<string, string> = {};
      const issues = body.detail as FastApiValidationIssue[];
      for (const issue of issues) {
        const key = String(issue.loc[issue.loc.length - 1] ?? "form");
        if (!fieldErrors[key]) {
          fieldErrors[key] = issue.msg;
        }
      }
      const firstMessage = issues[0]?.msg ?? `Validation failed (${status})`;
      return new ApiError(firstMessage, status, { fieldErrors, rawBody: body });
    }

    const message =
      (typeof body?.detail === "string" && body.detail) ||
      body?.message ||
      `Request failed with status ${status}`;

    return new ApiError(message, status, { rawBody: body ?? undefined });
  }
}
