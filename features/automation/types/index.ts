export type AutomationCategory =
  | "Customers"
  | "Invoices"
  | "Meetings"
  | "Tasks"
  | "Payments"
  | "Reports";

export type AutomationCategoryFilter = "All" | AutomationCategory;

export type AutomationTab =
  | "Overview"
  | "My Automations"
  | "Settings"
  | "Activity";

export type AutomationActivityStatus = "Success" | "Pending";

export interface Automation {
  id: number;
  name: string;
  description: string;
  category: AutomationCategory;
  icon: string;
  color: string;
  enabled: boolean;
  executions: number;
  lastRun: string;
  trigger: string;
}

export interface AutomationActivity {
  id: number;
  name: string;
  detail: string;
  time: string;
  status: AutomationActivityStatus;
  icon: string;
}

export interface AutomationSettings {
  emailNotifications: boolean;
  failureAlerts: boolean;
  weeklySummary: boolean;
  executionNotifications: boolean;
}
