import type {
  Automation,
  AutomationActivity,
  AutomationCategoryFilter,
  AutomationSettings,
} from "../types";

export const AUTOMATION_CATEGORIES: AutomationCategoryFilter[] = [
  "All",
  "Customers",
  "Invoices",
  "Meetings",
  "Tasks",
  "Payments",
  "Reports",
];

export const INITIAL_AUTOMATIONS: Automation[] = [
  {
    id: 1,
    name: "Customer Welcome",
    description:
      "Automatically welcome new customers and create their onboarding tasks.",
    category: "Customers",
    icon: "👥",
    color: "from-violet-500 to-purple-600",
    enabled: true,
    executions: 128,
    lastRun: "Today, 10:42 AM",
    trigger: "When a new customer is added",
  },
  {
    id: 2,
    name: "Invoice Reminders",
    description:
      "Send automatic payment reminders before and after invoice due dates.",
    category: "Invoices",
    icon: "🧾",
    color: "from-blue-500 to-cyan-500",
    enabled: true,
    executions: 246,
    lastRun: "Today, 09:30 AM",
    trigger: "When an invoice is approaching its due date",
  },
  {
    id: 3,
    name: "Meeting Reminders",
    description:
      "Keep everyone informed with automatic upcoming meeting reminders.",
    category: "Meetings",
    icon: "📅",
    color: "from-pink-500 to-rose-500",
    enabled: true,
    executions: 84,
    lastRun: "Today, 08:15 AM",
    trigger: "Before a scheduled meeting",
  },
  {
    id: 4,
    name: "Automatic Task Creation",
    description:
      "Generate predefined tasks when a new customer or project is created.",
    category: "Tasks",
    icon: "✅",
    color: "from-emerald-500 to-teal-500",
    enabled: true,
    executions: 96,
    lastRun: "Yesterday, 04:20 PM",
    trigger: "When a new project is created",
  },
  {
    id: 5,
    name: "Payment Confirmation",
    description:
      "Update invoice balances and notify your team when payments arrive.",
    category: "Payments",
    icon: "💳",
    color: "from-amber-500 to-orange-500",
    enabled: true,
    executions: 173,
    lastRun: "Today, 11:05 AM",
    trigger: "When a payment is confirmed",
  },
  {
    id: 6,
    name: "Overdue Task Alerts",
    description:
      "Notify responsible team members when tasks pass their deadlines.",
    category: "Tasks",
    icon: "🔔",
    color: "from-red-500 to-orange-500",
    enabled: false,
    executions: 42,
    lastRun: "Dec 21, 2026",
    trigger: "When an incomplete task becomes overdue",
  },
  {
    id: 7,
    name: "Weekly Business Report",
    description:
      "Get a weekly summary of revenue, invoices, tasks and meetings.",
    category: "Reports",
    icon: "📊",
    color: "from-indigo-500 to-blue-600",
    enabled: true,
    executions: 18,
    lastRun: "Monday, 09:00 AM",
    trigger: "Every Monday morning",
  },
];

export const INITIAL_AUTOMATION_ACTIVITY: AutomationActivity[] = [
  {
    id: 1,
    name: "Payment Confirmation",
    detail: "Payment received and invoice updated",
    time: "11:05 AM",
    status: "Success",
    icon: "💳",
  },
  {
    id: 2,
    name: "Customer Welcome",
    detail: "Welcome notification prepared",
    time: "10:42 AM",
    status: "Success",
    icon: "👥",
  },
  {
    id: 3,
    name: "Invoice Reminders",
    detail: "Payment reminder processed",
    time: "09:30 AM",
    status: "Success",
    icon: "🧾",
  },
  {
    id: 4,
    name: "Meeting Reminders",
    detail: "Upcoming meeting reminder processed",
    time: "08:15 AM",
    status: "Success",
    icon: "📅",
  },
  {
    id: 5,
    name: "Weekly Business Report",
    detail: "Weekly report scheduled",
    time: "Yesterday",
    status: "Pending",
    icon: "📊",
  },
];

export const INITIAL_AUTOMATION_SETTINGS: AutomationSettings = {
  emailNotifications: true,
  failureAlerts: true,
  weeklySummary: true,
  executionNotifications: false,
};
