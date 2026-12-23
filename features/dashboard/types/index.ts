export type ChartRange = "7d" | "30d" | "12m";

export interface DashboardReminder {
  id: string;
  title: string;
  detail: string;
  time: string;
  href: string;
  iconClass: string;
}
