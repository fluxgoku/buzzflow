import { appConfig } from "@/lib/config";
import { SEED_PAYMENTS } from "@/data/mock";
import type { Payment } from "../types";

export const paymentsService = {
  async list(): Promise<Payment[]> {
    if (appConfig.useMockData) {
      return [...SEED_PAYMENTS];
    }
    throw new Error("Live payments endpoint is not configured yet.");
  },
};
