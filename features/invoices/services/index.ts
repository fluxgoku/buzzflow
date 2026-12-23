import { appConfig } from "@/lib/config";
import { SEED_INVOICES } from "@/data/mock";
import type { Invoice } from "../types";

export const invoicesService = {
  async list(): Promise<Invoice[]> {
    if (appConfig.useMockData) {
      return [...SEED_INVOICES];
    }
    throw new Error("Live invoices endpoint is not configured yet.");
  },
};
