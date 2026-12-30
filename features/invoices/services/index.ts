import { appConfig } from "@/lib/config";
import { SEED_INVOICES } from "@/data/mock";
import {
  buildWorkspaceHeaders,
  businessApiClient,
  type ApiPaginatedResponse,
} from "@/services/business-api";
import type { QueryParams } from "@/types";
import type { EntityId, Invoice, InvoiceStatus } from "../types";

export interface ApiInvoiceLineItemDto {
  id: string;
  description: string;
  quantity: number;
  unit_price: number;
  line_total: number;
}

export interface ApiInvoiceDto {
  id: string;
  workspace_id: string;
  customer_id: string;
  customer_name: string;
  invoice_number: string;
  issue_date: string;
  due_date: string;
  status: InvoiceStatus;
  subtotal: number;
  tax_rate: number;
  tax: number;
  discount: number;
  total: number;
  paid_amount: number;
  outstanding_balance: number;
  notes: string;
  line_items: ApiInvoiceLineItemDto[];
  created_at: string;
  updated_at: string;
}

export type InvoicePayload = Omit<
  Invoice,
  "id" | "invoiceNo" | "createdAt" | "updatedAt" | "workspaceId"
>;

function mapInvoiceFromApi(dto: ApiInvoiceDto): Invoice {
  return {
    id: dto.id,
    workspaceId: dto.workspace_id,
    invoiceNo: dto.invoice_number,
    customerId: dto.customer_id,
    customer: dto.customer_name,
    amount: dto.total,
    issueDate: dto.issue_date,
    dueDate: dto.due_date,
    status: dto.status,
    lineItems: dto.line_items.map((item) => ({
      id: item.id,
      description: item.description,
      quantity: item.quantity,
      unitPrice: item.unit_price,
    })),
    taxRate: dto.tax_rate,
    discountAmount: dto.discount,
    notes: dto.notes,
    createdAt: dto.created_at,
    updatedAt: dto.updated_at,
  };
}

function mapInvoiceToApi(input: InvoicePayload) {
  return {
    customer_id: String(input.customerId ?? ""),
    issue_date: input.issueDate,
    due_date: input.dueDate,
    status: input.status,
    tax_rate: input.taxRate ?? 0,
    discount: input.discountAmount ?? 0,
    notes: input.notes ?? "",
    line_items: (input.lineItems ?? []).map((item) => ({
      description: item.description,
      quantity: item.quantity,
      unit_price: item.unitPrice,
    })),
  };
}

export const invoicesService = {
  async list(workspaceId?: string | null, params?: QueryParams): Promise<Invoice[]> {
    if (appConfig.useMockData) {
      return [...SEED_INVOICES];
    }
    const res = await businessApiClient.get<ApiPaginatedResponse<ApiInvoiceDto>>(
      "/invoices",
      {
        headers: buildWorkspaceHeaders(workspaceId),
        params: { page_size: 200, ...params },
      }
    );
    return res.items.map(mapInvoiceFromApi);
  },

  async getById(workspaceId: string | null | undefined, id: EntityId): Promise<Invoice> {
    const dto = await businessApiClient.get<ApiInvoiceDto>(`/invoices/${id}`, {
      headers: buildWorkspaceHeaders(workspaceId),
    });
    return mapInvoiceFromApi(dto);
  },

  async create(
    workspaceId: string | null | undefined,
    input: InvoicePayload
  ): Promise<Invoice> {
    const dto = await businessApiClient.post<ApiInvoiceDto>(
      "/invoices",
      {
        ...mapInvoiceToApi(input),
        status: input.status === "Draft" ? "Draft" : "Pending",
      },
      { headers: buildWorkspaceHeaders(workspaceId) }
    );
    return mapInvoiceFromApi(dto);
  },

  async update(
    workspaceId: string | null | undefined,
    id: EntityId,
    input: InvoicePayload
  ): Promise<Invoice> {
    const dto = await businessApiClient.patch<ApiInvoiceDto>(
      `/invoices/${id}`,
      mapInvoiceToApi(input),
      { headers: buildWorkspaceHeaders(workspaceId) }
    );
    return mapInvoiceFromApi(dto);
  },

  async remove(workspaceId: string | null | undefined, id: EntityId): Promise<void> {
    await businessApiClient.delete(`/invoices/${id}`, {
      headers: buildWorkspaceHeaders(workspaceId),
    });
  },
};
