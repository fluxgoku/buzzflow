import { appConfig } from "@/lib/config";
import { SEED_MEETINGS } from "@/data/mock";
import type { Meeting } from "../types";

export const meetingsService = {
  async list(): Promise<Meeting[]> {
    if (appConfig.useMockData) {
      return [...SEED_MEETINGS];
    }
    throw new Error("Live meetings endpoint is not configured yet.");
  },
};
