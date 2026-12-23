import type { Customer, Invoice, Meeting, Payment, Task } from "@/types";

export const SEED_CUSTOMERS: Customer[] = [
  {
    id: 1,
    name: "Rahul Sharma",
    email: "rahul@rahulenterprises.in",
    phone: "+91 9876543210",
    company: "Rahul Enterprises",
    status: "Active",
  },
  {
    id: 2,
    name: "Priya Verma",
    email: "priya@brightstudio.in",
    phone: "+91 9876543211",
    company: "Bright Studio",
    status: "Active",
  },
  {
    id: 3,
    name: "Aman Gupta",
    email: "aman@techworks.in",
    phone: "+91 9876543212",
    company: "TechWorks",
    status: "Inactive",
  },
  {
    id: 4,
    name: "Neha Kapoor",
    email: "neha@digitalsolutions.in",
    phone: "+91 9876543213",
    company: "Digital Solutions",
    status: "Active",
  },
];

/**
 * Relational invariants verified:
 * - INV-001 (₹15,000 Paid) ↔ PAY-001 (₹15,000 Paid)
 * - INV-002 (₹8,500 Pending) ↔ PAY-002 (₹8,500 Pending)
 * - INV-003 (₹12,000 Overdue) ↔ no Paid payment
 * - INV-004 (₹18,000 Paid) ↔ PAY-003 (₹18,000 Paid)
 * Totals: Paid Invoices = Paid Payments = ₹33,000; Unpaid (Pending + Overdue) = ₹20,500.
 */
export const SEED_INVOICES: Invoice[] = [
  {
    id: 1,
    invoiceNo: "INV-001",
    customerId: 1,
    customer: "Rahul Sharma",
    amount: 15000,
    issueDate: "2026-12-01",
    dueDate: "2026-12-10",
    status: "Paid",
  },
  {
    id: 2,
    invoiceNo: "INV-002",
    customerId: 2,
    customer: "Priya Verma",
    amount: 8500,
    issueDate: "2026-12-05",
    dueDate: "2026-12-25",
    status: "Pending",
  },
  {
    id: 3,
    invoiceNo: "INV-003",
    customerId: 3,
    customer: "Aman Gupta",
    amount: 12000,
    issueDate: "2026-11-10",
    dueDate: "2026-11-20",
    status: "Overdue",
  },
  {
    id: 4,
    invoiceNo: "INV-004",
    customerId: 4,
    customer: "Neha Kapoor",
    amount: 18000,
    issueDate: "2026-12-06",
    dueDate: "2026-12-16",
    status: "Paid",
  },
];

export const SEED_PAYMENTS: Payment[] = [
  {
    id: 1,
    paymentId: "PAY-001",
    customerId: 1,
    customer: "Rahul Sharma",
    invoiceId: 1,
    invoice: "INV-001",
    amount: 15000,
    date: "2026-12-02",
    method: "UPI",
    status: "Paid",
  },
  {
    id: 2,
    paymentId: "PAY-002",
    customerId: 2,
    customer: "Priya Verma",
    invoiceId: 2,
    invoice: "INV-002",
    amount: 8500,
    date: "2026-12-05",
    method: "Bank Transfer",
    status: "Pending",
  },
  {
    id: 3,
    paymentId: "PAY-003",
    customerId: 4,
    customer: "Neha Kapoor",
    invoiceId: 4,
    invoice: "INV-004",
    amount: 18000,
    date: "2026-12-08",
    method: "Card",
    status: "Paid",
  },
];

export const SEED_MEETINGS: Meeting[] = [
  {
    id: 1,
    title: "Project Discussion",
    customerId: 1,
    customer: "Rahul Sharma",
    date: "2026-12-23",
    time: "10:00",
    location: "Online",
    platform: "Google Meet",
    meetingLink: "",
    status: "Upcoming",
  },
  {
    id: 2,
    title: "Business Strategy",
    customerId: 2,
    customer: "Priya Verma",
    date: "2026-12-24",
    time: "14:30",
    location: "Office",
    platform: "In Person",
    meetingLink: "",
    status: "Upcoming",
  },
  {
    id: 3,
    title: "Website Review",
    customerId: 3,
    customer: "Aman Gupta",
    date: "2026-12-18",
    time: "11:00",
    location: "Online",
    platform: "Zoom",
    meetingLink: "",
    status: "Completed",
  },
];

export const SEED_TASKS: Task[] = [
  {
    id: 1,
    title: "Prepare project proposal",
    description: "Finalize the proposal and share it with the client.",
    customerId: 1,
    customer: "Rahul Sharma",
    assignee: "You",
    dueDate: "2026-12-23",
    priority: "Urgent",
    status: "In Progress",
    source: "Manual",
  },
  {
    id: 2,
    title: "Send invoice reminder",
    description: "Follow up on pending invoice INV-002.",
    customerId: 2,
    customer: "Priya Verma",
    assignee: "You",
    dueDate: "2026-12-24",
    priority: "High",
    status: "To Do",
    source: "Automated",
  },
  {
    id: 3,
    title: "Follow up on overdue invoice",
    description: "Check payment timeline for overdue invoice INV-003.",
    customerId: 3,
    customer: "Aman Gupta",
    assignee: "You",
    dueDate: "2026-12-26",
    priority: "Medium",
    status: "To Do",
    source: "Manual",
  },
  {
    id: 4,
    title: "Complete client onboarding",
    description: "Finish the onboarding documentation.",
    customerId: 4,
    customer: "Neha Kapoor",
    assignee: "You",
    dueDate: "2026-12-20",
    priority: "Low",
    status: "Completed",
    source: "Manual",
  },
];

export const DASHBOARD_CHART_SERIES = {
  "7d": {
    label: "Last 7 days",
    values: [40, 65, 48, 85, 58, 95, 72],
    labels: ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"],
  },
  "30d": {
    label: "Last 30 days",
    values: [52, 61, 45, 78, 69, 88, 76],
    labels: ["W1", "W2", "W3", "W4", "W5", "W6", "Now"],
  },
  "12m": {
    label: "Last 12 months",
    values: [38, 44, 51, 60, 56, 72, 68, 80, 74, 88, 84, 94],
    labels: ["J", "F", "M", "A", "M", "J", "J", "A", "S", "O", "N", "D"],
  },
} as const;
