import { appConfig } from "@/lib/config";
import { SEED_TASKS } from "@/data/mock";
import type { Task } from "../types";

export const tasksService = {
  async list(): Promise<Task[]> {
    if (appConfig.useMockData) {
      return [...SEED_TASKS];
    }
    throw new Error("Live tasks endpoint is not configured yet.");
  },
};
