import type { Customer, Invoice, Meeting, Payment, Task } from "@/types";
import { formatCurrency } from "@/lib/formatters";
import type {
  Automation,
  AutomationActivity,
  AutomationApprovalItem,
  AutomationCategory,
  AutomationCategoryFilter,
  AutomationLiveImpact,
  AutomationSettings,
  AutomationTemplatePack,
  ReminderTone,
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
    minutesSavedPerRun: 4,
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
    minutesSavedPerRun: 3,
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
    minutesSavedPerRun: 2,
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
    minutesSavedPerRun: 4,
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
    minutesSavedPerRun: 3,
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
    minutesSavedPerRun: 3,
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
    minutesSavedPerRun: 15,
  },
  {
    id: 8,
    name: "Auto Payment Chaser",
    description:
      "Send escalating reminders (3 days before, on due date, and 7 days overdue) with your chosen tone.",
    category: "Invoices",
    icon: "📨",
    color: "from-rose-500 to-orange-500",
    enabled: false,
    executions: 0,
    lastRun: "Not run yet",
    trigger: "3 days before due → due date → 7 days overdue",
    condition: "Invoice balance > ₹0",
    action: "Queue escalating reminder for approval",
    minutesSavedPerRun: 6,
  },
  {
    id: 9,
    name: "Instant Receipt Generator",
    description:
      "Prepare a thank-you receipt message automatically whenever a payment is marked Paid.",
    category: "Payments",
    icon: "🧾",
    color: "from-emerald-500 to-cyan-500",
    enabled: false,
    executions: 0,
    lastRun: "Not run yet",
    trigger: "When a payment status becomes Paid",
    condition: "Payment linked to a customer",
    action: "Draft downloadable receipt & thank-you note",
    minutesSavedPerRun: 5,
  },
  {
    id: 10,
    name: "Pre-Meeting Brief",
    description:
      "Compile each client's unpaid invoices and open tasks before an upcoming meeting starts.",
    category: "Meetings",
    icon: "🗂️",
    color: "from-purple-500 to-indigo-600",
    enabled: false,
    executions: 0,
    lastRun: "Not run yet",
    trigger: "1 hour before an upcoming meeting",
    condition: "Meeting linked to a customer",
    action: "Generate client brief summary card",
    minutesSavedPerRun: 8,
  },
  {
    id: 11,
    name: "Post-Meeting Follow-Up",
    description:
      "Draft a follow-up summary and create next-step tasks when a meeting is completed.",
    category: "Meetings",
    icon: "✉️",
    color: "from-sky-500 to-indigo-500",
    enabled: false,
    executions: 0,
    lastRun: "Not run yet",
    trigger: "When a meeting is marked Completed",
    condition: "Always",
    action: "Create follow-up task & thank-you draft",
    minutesSavedPerRun: 6,
  },
  {
    id: 12,
    name: "Recurring Retainer Invoices",
    description:
      "Prepare monthly draft invoices for active retainer customers on the 1st of every month.",
    category: "Invoices",
    icon: "🔁",
    color: "from-fuchsia-500 to-purple-600",
    enabled: false,
    executions: 0,
    lastRun: "Not run yet",
    trigger: "1st day of every month at 09:00 AM",
    condition: "Customer status is Active",
    action: "Create Draft invoice for approval",
    minutesSavedPerRun: 10,
  },
];

export const AUTOMATION_TEMPLATE_PACKS: AutomationTemplatePack[] = [
  {
    id: "freelancer-starter",
    name: "Freelancer Starter Pack",
    tagline: "Essential follow-ups without manual chasing",
    description:
      "Enables customer welcome, invoice reminders, meeting reminders, and post-meeting follow-ups in one click.",
    badge: "Most Popular",
    automationIds: [1, 2, 3, 11],
    estimatedMinutesPerWeek: 75,
  },
  {
    id: "cash-flow-guard",
    name: "Cash-Flow Guard Pack",
    tagline: "Collect invoices faster & keep receipts tidy",
    description:
      "Turns on invoice reminders, escalating payment chaser, payment confirmation, instant receipts, and recurring retainers.",
    badge: "Finance",
    automationIds: [2, 5, 8, 9, 12],
    estimatedMinutesPerWeek: 120,
  },
  {
    id: "client-experience",
    name: "Client Experience Pack",
    tagline: "Walk into every call fully prepared",
    description:
      "Activates customer welcome, pre-meeting briefs, post-meeting follow-ups, overdue task alerts, and weekly reports.",
    badge: "Growth",
    automationIds: [1, 6, 7, 10, 11],
    estimatedMinutesPerWeek: 95,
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
  quietHoursEnabled: true,
  quietHoursStart: "21:00",
  quietHoursEnd: "08:00",
  reminderTone: "Professional",
};

export const RECIPE_TRIGGERS: Array<{ label: string; category: AutomationCategory; icon: string }> = [
  { label: "When a new customer is added", category: "Customers", icon: "👥" },
  { label: "When an invoice becomes overdue", category: "Invoices", icon: "🧾" },
  { label: "When a payment is marked Paid", category: "Payments", icon: "💳" },
  { label: "Before an upcoming meeting", category: "Meetings", icon: "📅" },
  { label: "When an incomplete task is overdue", category: "Tasks", icon: "🔔" },
  { label: "Every Monday morning (schedule)", category: "Reports", icon: "📊" },
];

export const RECIPE_CONDITIONS = [
  "Always",
  "Invoice balance > ₹10,000",
  "Overdue by more than 7 days",
  "Task priority is Urgent or High",
  "Customer status is Active",
];

export const RECIPE_ACTIONS = [
  "Create a follow-up task on /tasks",
  "Queue action in Approval Inbox",
  "Draft reminder message with tone template",
  "Prepare receipt / summary notification",
];

export const CATEGORY_GRADIENTS: Record<AutomationCategory, string> = {
  Customers: "from-violet-500 to-purple-600",
  Invoices: "from-blue-500 to-cyan-500",
  Meetings: "from-pink-500 to-rose-500",
  Tasks: "from-emerald-500 to-teal-500",
  Payments: "from-amber-500 to-orange-500",
  Reports: "from-indigo-500 to-blue-600",
};

export function renderReminderPreview(
  tone: ReminderTone,
  sample: { customer: string; invoiceNo: string; amount: string; dueDate: string }
): string {
  if (tone === "Friendly") {
    return `Hi ${sample.customer}! Just a gentle reminder about invoice ${sample.invoiceNo} for ${sample.amount} (due ${sample.dueDate}). Let us know if you need anything!`;
  }
  if (tone === "Firm") {
    return `Action required: Invoice ${sample.invoiceNo} (${sample.amount}) is overdue from ${sample.dueDate}. Please arrange settlement promptly to avoid service delays.`;
  }
  return `Dear ${sample.customer}, this is a courtesy reminder that invoice ${sample.invoiceNo} for ${sample.amount} had a due date of ${sample.dueDate}. Please share an update on payment.`;
}

export function computeAutomationLiveImpact(
  automation: Automation,
  data: {
    customers: Customer[];
    invoices: Invoice[];
    payments: Payment[];
    meetings: Meeting[];
    tasks: Task[];
  },
  todayIso: string
): AutomationLiveImpact {
  const activeCustomers = data.customers.filter((c) => c.status === "Active");
  const overdueInvoices = data.invoices.filter(
    (inv) => inv.status === "Overdue" || (inv.status !== "Paid" && inv.status !== "Draft" && inv.dueDate < todayIso)
  );
  const unpaidInvoices = data.invoices.filter(
    (inv) => inv.status !== "Paid" && inv.status !== "Draft"
  );
  const paidPayments = data.payments.filter((p) => p.status === "Paid");
  const upcomingMeetings = data.meetings.filter((m) => m.status === "Upcoming");
  const completedMeetings = data.meetings.filter((m) => m.status === "Completed");
  const overdueTasks = data.tasks.filter(
    (t) => t.status !== "Completed" && Boolean(t.dueDate) && t.dueDate < todayIso
  );
  const openTasks = data.tasks.filter((t) => t.status !== "Completed");

  if (automation.id === 8 || automation.trigger.toLowerCase().includes("overdue") && automation.category === "Invoices") {
    const overdueTotal = overdueInvoices.reduce((s, i) => s + i.amount, 0);
    return {
      count: overdueInvoices.length,
      summary:
        overdueInvoices.length > 0
          ? `${overdueInvoices.length} overdue invoice${overdueInvoices.length === 1 ? "" : "s"} (${formatCurrency(overdueTotal)})`
          : "0 overdue invoices right now",
    };
  }

  if (automation.category === "Customers") {
    return {
      count: activeCustomers.length,
      summary: `${activeCustomers.length} active customer${activeCustomers.length === 1 ? "" : "s"} eligible`,
    };
  }

  if (automation.id === 12) {
    return {
      count: activeCustomers.length,
      summary: `${activeCustomers.length} active retainer candidate${activeCustomers.length === 1 ? "" : "s"}`,
    };
  }

  if (automation.category === "Invoices") {
    const unpaidTotal = unpaidInvoices.reduce((s, i) => s + i.amount, 0);
    return {
      count: unpaidInvoices.length,
      summary: `${unpaidInvoices.length} unpaid invoice${unpaidInvoices.length === 1 ? "" : "s"} (${formatCurrency(unpaidTotal)})`,
    };
  }

  if (automation.category === "Payments") {
    const paidTotal = paidPayments.reduce((s, p) => s + p.amount, 0);
    return {
      count: paidPayments.length,
      summary: `${paidPayments.length} paid receipt${paidPayments.length === 1 ? "" : "s"} (${formatCurrency(paidTotal)})`,
    };
  }

  if (automation.id === 11) {
    return {
      count: completedMeetings.length,
      summary: `${completedMeetings.length} completed meeting${completedMeetings.length === 1 ? "" : "s"} ready for follow-up`,
    };
  }

  if (automation.category === "Meetings") {
    return {
      count: upcomingMeetings.length,
      summary: `${upcomingMeetings.length} upcoming meeting${upcomingMeetings.length === 1 ? "" : "s"}`,
    };
  }

  if (automation.id === 6 || automation.trigger.toLowerCase().includes("overdue")) {
    return {
      count: overdueTasks.length,
      summary: `${overdueTasks.length} overdue task${overdueTasks.length === 1 ? "" : "s"}`,
    };
  }

  if (automation.category === "Tasks") {
    return {
      count: openTasks.length,
      summary: `${openTasks.length} open task${openTasks.length === 1 ? "" : "s"}`,
    };
  }

  return {
    count: unpaidInvoices.length + upcomingMeetings.length + openTasks.length,
    summary: `${data.customers.length} customers · ${data.invoices.length} invoices summarized`,
  };
}

export function buildApprovalQueue(
  data: {
    invoices: Invoice[];
    meetings: Meeting[];
    tasks: Task[];
  },
  tone: ReminderTone,
  todayIso: string
): AutomationApprovalItem[] {
  const items: AutomationApprovalItem[] = [];

  for (const inv of data.invoices) {
    const isOverdue =
      inv.status === "Overdue" ||
      (inv.status !== "Paid" && inv.status !== "Draft" && inv.dueDate < todayIso);
    if (!isOverdue) continue;

    items.push({
      id: `approval-inv-${inv.id}`,
      title: `Send escalated reminder for ${inv.invoiceNo}`,
      automationName: "Auto Payment Chaser",
      category: "Invoices",
      detail: `${inv.customer} · ${formatCurrency(inv.amount)} · Due ${inv.dueDate}`,
      previewMessage: renderReminderPreview(tone, {
        customer: inv.customer,
        invoiceNo: inv.invoiceNo,
        amount: formatCurrency(inv.amount),
        dueDate: inv.dueDate,
      }),
      suggestedTaskTitle: `Follow up on overdue ${inv.invoiceNo} (${inv.customer})`,
      customerName: inv.customer,
      icon: "📨",
    });
  }

  const nextMeeting = data.meetings.find((m) => m.status === "Upcoming");
  if (nextMeeting) {
    const clientUnpaid = data.invoices.filter(
      (i) => i.customer === nextMeeting.customer && i.status !== "Paid" && i.status !== "Draft"
    );
    const unpaidSum = clientUnpaid.reduce((s, i) => s + i.amount, 0);
    items.push({
      id: `approval-mtg-${nextMeeting.id}`,
      title: `Generate pre-meeting brief: ${nextMeeting.title}`,
      automationName: "Pre-Meeting Brief",
      category: "Meetings",
      detail: `${nextMeeting.customer} · ${nextMeeting.date} at ${nextMeeting.time}`,
      previewMessage: `Brief for ${nextMeeting.customer}: ${clientUnpaid.length} unpaid invoice${clientUnpaid.length === 1 ? "" : "s"} (${formatCurrency(unpaidSum)}) ahead of ${nextMeeting.title}.`,
      suggestedTaskTitle: `Review brief before ${nextMeeting.title}`,
      customerName: nextMeeting.customer,
      icon: "🗂️",
    });
  }

  const overdueTask = data.tasks.find(
    (t) => t.status !== "Completed" && Boolean(t.dueDate) && t.dueDate < todayIso
  );
  if (overdueTask) {
    items.push({
      id: `approval-tsk-${overdueTask.id}`,
      title: `Escalate overdue task: ${overdueTask.title}`,
      automationName: "Overdue Task Alerts",
      category: "Tasks",
      detail: `${overdueTask.customer || overdueTask.assignee} · Due ${overdueTask.dueDate}`,
      previewMessage: `Reminder: "${overdueTask.title}" passed its due date (${overdueTask.dueDate}). Send escalation nudge to ${overdueTask.assignee}.`,
      suggestedTaskTitle: `Escalate: ${overdueTask.title}`,
      customerName: overdueTask.customer,
      icon: "🔔",
    });
  }

  return items;
}
