/**
 * Kept flexible until backend database ID convention (UUID string vs integer)
 * is finalized for FastAPI/PostgreSQL.
 */
export type EntityId = string | number;

export interface Timestamps {
  createdAt?: string;
  updatedAt?: string;
}

export interface PaginatedResponse<T> {
  items: T[];
  total: number;
  page?: number;
  pageSize?: number;
}

export type QueryParams = Record<string, string | number | boolean | null | undefined>;

export interface FastApiValidationIssue {
  loc: Array<string | number>;
  msg: string;
  type: string;
}

export interface ApiErrorBody {
  detail?: string | FastApiValidationIssue[];
  message?: string;
}
