import { DASHBOARD_CHART_SERIES } from "@/data/mock";
import type { ChartRange } from "../types";

export const dashboardService = {
  getChartSeries(range: ChartRange) {
    return DASHBOARD_CHART_SERIES[range];
  },
};
