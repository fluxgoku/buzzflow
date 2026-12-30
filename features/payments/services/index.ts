import { appConfig } from "@/lib/config";
import { SEED_PAYMENTS } from "@/data/mock";
import {
  buildWorkspaceHeaders,
  businessApiClient,
  type ApiPaginatedResponse,
} from "@/services/business-api";
import type { QueryParams } from "@/types";
import type { EntityId, Payment, PaymentMethod, PaymentStatus } from "../types";

export interface ApiPaymentDto {
  id: string;
  workspace_id: string;
  invoice_id: string;
  invoice_number: string;
  customer_id: string;
  customer_name: string;
  payment_number: string;
  amount: number;
  payment_date: string;
  payment_method: PaymentMethod;
  status: PaymentStatus;
  reference: string;
  notes: string;
  created_at: string;
  updated_at: string;
}

export type PaymentPayload = Omit<
  Payment,
  "id" | "paymentId" | "createdAt" | "updatedAt" | "workspaceId"
>;

function mapPaymentFromApi(dto: ApiPaymentDto): Payment {
  return {
    id: dto.id,
    workspaceId: dto.workspace_id,
    paymentId: dto.payment_number,
    customerId: dto.customer_id,
    customer: dto.customer_name,
    invoiceId: dto.invoice_id,
    invoice: dto.invoice_number,
    amount: dto.amount,
    date: dto.payment_date,
    method: dto.payment_method,
    status: dto.status,
    reference: dto.reference,
    notes: dto.notes,
    createdAt: dto.created_at,
    updatedAt: dto.updated_at,
  };
}

function mapPaymentToApi(input: PaymentPayload) {
  return {
    invoice_id: String(input.invoiceId ?? ""),
    amount: input.amount,
    payment_date: input.date,
    payment_method: input.method,
    status: input.status,
    reference: input.reference ?? "",
    notes: input.notes ?? "",
  };
}

export const paymentsService = {
  async list(workspaceId?: string | null, params?: QueryParams): Promise<Payment[]> {
    if (appConfig.useMockData) {
      return [...SEED_PAYMENTS];
    }
    const res = await businessApiClient.get<ApiPaginatedResponse<ApiPaymentDto>>(
      "/payments",
      {
        headers: buildWorkspaceHeaders(workspaceId),
        params: { page_size: 200, ...params },
      }
    );
    return res.items.map(mapPaymentFromApi);
  },

  async create(
    workspaceId: string | null | undefined,
    input: PaymentPayload
  ): Promise<Payment> {
    const dto = await businessApiClient.post<ApiPaymentDto>(
      "/payments",
      mapPaymentToApi(input),
      { headers: buildWorkspaceHeaders(workspaceId) }
    );
    return mapPaymentFromApi(dto);
  },

  async update(
    workspaceId: string | null | undefined,
    id: EntityId,
    input: PaymentPayload
  ): Promise<Payment> {
    const dto = await businessApiClient.patch<ApiPaymentDto>(
      `/payments/${id}`,
      mapPaymentToApi(input),
      { headers: buildWorkspaceHeaders(workspaceId) }
    );
    return mapPaymentFromApi(dto);
  },

  async remove(workspaceId: string | null | undefined, id: EntityId): Promise<void> {
    await businessApiClient.delete(`/payments/${id}`, {
      headers: buildWorkspaceHeaders(workspaceId),
    });
  },
};
