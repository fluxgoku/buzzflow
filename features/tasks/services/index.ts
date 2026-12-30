import { appConfig } from "@/lib/config";
import { SEED_TASKS } from "@/data/mock";
import {
  buildWorkspaceHeaders,
  businessApiClient,
  type ApiPaginatedResponse,
} from "@/services/business-api";
import type { QueryParams } from "@/types";
import type { EntityId, Task, TaskPriority, TaskSource, TaskStatus } from "../types";

export interface ApiTaskDto {
  id: string;
  workspace_id: string;
  customer_id: string | null;
  customer_name: string;
  title: string;
  description: string;
  assignee: string;
  due_date: string;
  priority: TaskPriority;
  status: TaskStatus;
  source: TaskSource;
  completed_at: string | null;
  created_at: string;
  updated_at: string;
}

export type TaskPayload = Omit<Task, "id" | "createdAt" | "updatedAt" | "workspaceId">;

function mapTaskFromApi(dto: ApiTaskDto): Task {
  return {
    id: dto.id,
    workspaceId: dto.workspace_id,
    customerId: dto.customer_id ?? undefined,
    customer: dto.customer_name,
    title: dto.title,
    description: dto.description,
    assignee: dto.assignee,
    dueDate: dto.due_date,
    priority: dto.priority,
    status: dto.status,
    source: dto.source,
    createdAt: dto.created_at,
    updatedAt: dto.updated_at,
  };
}

function mapTaskToApi(input: TaskPayload) {
  return {
    customer_id: input.customerId ? String(input.customerId) : null,
    title: input.title,
    description: input.description ?? "",
    assignee: input.assignee || "You",
    due_date: input.dueDate ?? "",
    priority: input.priority,
    status: input.status,
    source: input.source,
  };
}

export const tasksService = {
  async list(workspaceId?: string | null, params?: QueryParams): Promise<Task[]> {
    if (appConfig.useMockData) {
      return [...SEED_TASKS];
    }
    const res = await businessApiClient.get<ApiPaginatedResponse<ApiTaskDto>>(
      "/tasks",
      {
        headers: buildWorkspaceHeaders(workspaceId),
        params: { page_size: 200, ...params },
      }
    );
    return res.items.map(mapTaskFromApi);
  },

  async create(
    workspaceId: string | null | undefined,
    input: TaskPayload
  ): Promise<Task> {
    const dto = await businessApiClient.post<ApiTaskDto>(
      "/tasks",
      mapTaskToApi(input),
      { headers: buildWorkspaceHeaders(workspaceId) }
    );
    return mapTaskFromApi(dto);
  },

  async update(
    workspaceId: string | null | undefined,
    id: EntityId,
    input: TaskPayload
  ): Promise<Task> {
    const dto = await businessApiClient.patch<ApiTaskDto>(
      `/tasks/${id}`,
      mapTaskToApi(input),
      { headers: buildWorkspaceHeaders(workspaceId) }
    );
    return mapTaskFromApi(dto);
  },

  async updateStatus(
    workspaceId: string | null | undefined,
    id: EntityId,
    status: TaskStatus
  ): Promise<Task> {
    const dto = await businessApiClient.patch<ApiTaskDto>(
      `/tasks/${id}`,
      { status },
      { headers: buildWorkspaceHeaders(workspaceId) }
    );
    return mapTaskFromApi(dto);
  },

  async remove(workspaceId: string | null | undefined, id: EntityId): Promise<void> {
    await businessApiClient.delete(`/tasks/${id}`, {
      headers: buildWorkspaceHeaders(workspaceId),
    });
  },
};
