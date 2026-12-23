"use client";

import { useMemo, useState } from "react";
import { useBuzzFlowData } from "@/components/providers/buzzflow-data-provider";
import { formatDate } from "@/lib/formatters";
import { dashboardService } from "../services";
import type { ChartRange, DashboardReminder } from "../types";

export function useDashboard() {
  const { customers, invoices, payments, meetings, tasks, updateTaskStatus } =
    useBuzzFlowData();
  const [range, setRange] = useState<ChartRange>("7d");

  const chart = dashboardService.getChartSeries(range);

  const metrics = useMemo(() => {
    const paymentsReceived = payments
      .filter((pay) => pay.status === "Paid")
      .reduce((sum, pay) => sum + pay.amount, 0);

    const unpaidInvoices = invoices.filter((inv) => inv.status !== "Paid");
    const pendingPayments = unpaidInvoices.reduce((sum, inv) => sum + inv.amount, 0);

    return {
      totalCustomers: customers.length,
      activeCustomers: customers.filter((c) => c.status === "Active").length,
      totalInvoices: invoices.length,
      paidInvoiceCount: invoices.filter((inv) => inv.status === "Paid").length,
      paymentsReceived,
      pendingPayments,
      unpaidInvoiceCount: unpaidInvoices.length,
    };
  }, [customers, invoices, payments]);

  const reminders = useMemo<DashboardReminder[]>(() => {
    const items: DashboardReminder[] = [];

    const urgentInvoice =
      invoices.find((inv) => inv.status === "Overdue") ??
      invoices.find((inv) => inv.status === "Pending");

    if (urgentInvoice) {
      items.push({
        id: `inv-${urgentInvoice.id}`,
        title:
          urgentInvoice.status === "Overdue"
            ? "Overdue invoice follow-up"
            : "Invoice payment due",
        detail: `${urgentInvoice.customer} (${urgentInvoice.invoiceNo})`,
        time: formatDate(urgentInvoice.dueDate, { day: "numeric", month: "short" }),
        href: "/invoices",
        iconClass:
          urgentInvoice.status === "Overdue"
            ? "bg-danger-bg text-danger-fg"
            : "bg-warning-bg text-warning-fg",
      });
    }

    const nextMeeting = meetings.find((mtg) => mtg.status === "Upcoming");
    if (nextMeeting) {
      items.push({
        id: `mtg-${nextMeeting.id}`,
        title: nextMeeting.title,
        detail: nextMeeting.customer,
        time: formatDate(nextMeeting.date, { day: "numeric", month: "short" }),
        href: "/meetings",
        iconClass: "bg-info-bg text-info-fg",
      });
    }

    const openTask = tasks.find((task) => task.status !== "Completed");
    if (openTask) {
      items.push({
        id: `tsk-${openTask.id}`,
        title: openTask.title,
        detail: openTask.customer || openTask.assignee,
        time: openTask.dueDate
          ? formatDate(openTask.dueDate, { day: "numeric", month: "short" })
          : "Open",
        href: "/tasks",
        iconClass: "bg-accent-soft text-accent",
      });
    }

    return items;
  }, [invoices, meetings, tasks]);

  const toggleTask = (id: number | string, currentlyCompleted: boolean) => {
    updateTaskStatus(id, currentlyCompleted ? "To Do" : "Completed");
  };

  return {
    range,
    setRange,
    chart,
    metrics,
    reminders,
    recentInvoices: invoices.slice(0, 4),
    dashboardTasks: tasks.slice(0, 4),
    toggleTask,
  };
}
