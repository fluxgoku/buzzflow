import { appConfig } from "@/lib/config";
import { SEED_CUSTOMERS } from "@/data/mock";
import type { Customer } from "../types";

export const customersService = {
  async list(): Promise<Customer[]> {
    if (appConfig.useMockData) {
      return [...SEED_CUSTOMERS];
    }
    throw new Error("Live customers endpoint is not configured yet.");
  },
};
