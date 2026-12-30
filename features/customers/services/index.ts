import { appConfig } from "@/lib/config";
import { SEED_CUSTOMERS } from "@/data/mock";
import {
  buildWorkspaceHeaders,
  businessApiClient,
  type ApiPaginatedResponse,
} from "@/services/business-api";
import type { QueryParams } from "@/types";
import type { Customer, CustomerStatus, EntityId } from "../types";

export interface ApiCustomerDto {
  id: string;
  workspace_id: string;
  name: string;
  email: string;
  phone: string;
  company: string;
  address: string;
  notes: string;
  status: CustomerStatus;
  created_at: string;
  updated_at: string;
}

export type CustomerPayload = Omit<Customer, "id" | "createdAt" | "updatedAt" | "workspaceId">;

function mapCustomerFromApi(dto: ApiCustomerDto): Customer {
  return {
    id: dto.id,
    workspaceId: dto.workspace_id,
    name: dto.name,
    email: dto.email,
    phone: dto.phone,
    company: dto.company,
    address: dto.address,
    notes: dto.notes,
    status: dto.status,
    createdAt: dto.created_at,
    updatedAt: dto.updated_at,
  };
}

function mapCustomerToApi(input: CustomerPayload) {
  return {
    name: input.name,
    email: input.email,
    phone: input.phone ?? "",
    company: input.company ?? "",
    address: input.address ?? "",
    notes: input.notes ?? "",
    status: input.status,
  };
}

export const customersService = {
  async list(workspaceId?: string | null, params?: QueryParams): Promise<Customer[]> {
    if (appConfig.useMockData) {
      return [...SEED_CUSTOMERS];
    }
    const res = await businessApiClient.get<ApiPaginatedResponse<ApiCustomerDto>>(
      "/customers",
      {
        headers: buildWorkspaceHeaders(workspaceId),
        params: { page_size: 200, ...params },
      }
    );
    return res.items.map(mapCustomerFromApi);
  },

  async getById(workspaceId: string | null | undefined, id: EntityId): Promise<Customer> {
    const dto = await businessApiClient.get<ApiCustomerDto>(`/customers/${id}`, {
      headers: buildWorkspaceHeaders(workspaceId),
    });
    return mapCustomerFromApi(dto);
  },

  async create(
    workspaceId: string | null | undefined,
    input: CustomerPayload
  ): Promise<Customer> {
    const dto = await businessApiClient.post<ApiCustomerDto>(
      "/customers",
      mapCustomerToApi(input),
      { headers: buildWorkspaceHeaders(workspaceId) }
    );
    return mapCustomerFromApi(dto);
  },

  async update(
    workspaceId: string | null | undefined,
    id: EntityId,
    input: CustomerPayload
  ): Promise<Customer> {
    const dto = await businessApiClient.patch<ApiCustomerDto>(
      `/customers/${id}`,
      mapCustomerToApi(input),
      { headers: buildWorkspaceHeaders(workspaceId) }
    );
    return mapCustomerFromApi(dto);
  },

  async remove(workspaceId: string | null | undefined, id: EntityId): Promise<void> {
    await businessApiClient.delete(`/customers/${id}`, {
      headers: buildWorkspaceHeaders(workspaceId),
    });
  },
};
