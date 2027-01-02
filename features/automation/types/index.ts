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
  | "Workflows"
  | "My Automations"
  | "Templates"
  | "Approvals"
  | "Settings"
  | "Activity"
  | "Background Jobs";

export type AutomationActivityStatus = "Success" | "Pending" | "Skipped";
export type AutomationActivityFilter = "All" | AutomationActivityStatus;

export type ReminderTone = "Friendly" | "Professional" | "Firm";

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
  condition?: string;
  action?: string;
  isCustom?: boolean;
  minutesSavedPerRun?: number;
}

export interface AutomationActivity {
  id: number;
  name: string;
  detail: string;
  time: string;
  status: AutomationActivityStatus;
  icon: string;
  isLive?: boolean;
}

export interface AutomationSettings {
  emailNotifications: boolean;
  failureAlerts: boolean;
  weeklySummary: boolean;
  executionNotifications: boolean;
  quietHoursEnabled: boolean;
  quietHoursStart: string;
  quietHoursEnd: string;
  reminderTone: ReminderTone;
}

export interface AutomationTemplatePack {
  id: string;
  name: string;
  tagline: string;
  description: string;
  badge: string;
  automationIds: number[];
  estimatedMinutesPerWeek: number;
}

export interface AutomationApprovalItem {
  id: string;
  title: string;
  automationName: string;
  category: AutomationCategory;
  detail: string;
  previewMessage: string;
  suggestedTaskTitle: string;
  customerName: string;
  icon: string;
}

export interface RecipeDraft {
  name: string;
  category: AutomationCategory;
  trigger: string;
  condition: string;
  action: string;
}

export interface AutomationLiveImpact {
  count: number;
  summary: string;
}
