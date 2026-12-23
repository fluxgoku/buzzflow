"use client";

import { useMemo, useState, useSyncExternalStore } from "react";
import { useBuzzFlowData } from "@/components/providers/buzzflow-data-provider";
import { getTodayIsoLocal } from "@/lib/formatters";
import { computeAnalyticsSnapshot, computeRecentActivity } from "../services";
import type { DateRangeKey } from "../types";

const noopSubscribe = () => () => {};
const getServerToday = () => "";

export function useDashboard() {
  const {
    customers,
    invoices,
    payments,
    meetings,
    tasks,
    activityEvents,
    updateTaskStatus,
  } = useBuzzFlowData();

  // Default to "30d" so recent Dec 2026 payments display meaningfully on initial load.
  const [range, setRange] = useState<DateRangeKey>("30d");
  const [refreshCount, setRefreshCount] = useState(0);
  const [lastRefreshedLabel, setLastRefreshedLabel] = useState<string | null>(null);

  const todayIso = useSyncExternalStore(noopSubscribe, getTodayIsoLocal, getServerToday);
  const referenceDateIso = todayIso || "2026-12-23";

  const snapshot = useMemo(() => {
    void refreshCount;
    return computeAnalyticsSnapshot({
      customers,
      invoices,
      payments,
      meetings,
      tasks,
      rangeKey: range,
      referenceDateIso,
    });
  }, [customers, invoices, payments, meetings, tasks, range, referenceDateIso, refreshCount]);

  const recentActivity = useMemo(
    () =>
      computeRecentActivity(
        invoices,
        payments,
        meetings,
        tasks,
        activityEvents,
        6
      ),
    [invoices, payments, meetings, tasks, activityEvents]
  );

  const upcomingMeetings = useMemo(
    () =>
      meetings
        .filter((meeting) => meeting.status === "Upcoming")
        .sort((a, b) => `${a.date}T${a.time}`.localeCompare(`${b.date}T${b.time}`))
        .slice(0, 3),
    [meetings]
  );

  const pendingTasks = useMemo(
    () =>
      tasks
        .filter((task) => task.status !== "Completed")
        .sort((a, b) => {
          const dateA = a.dueDate || "9999-12-31";
          const dateB = b.dueDate || "9999-12-31";
          return dateA.localeCompare(dateB);
        })
        .slice(0, 4),
    [tasks]
  );

  const handleRefresh = () => {
    setRefreshCount((prev) => prev + 1);
    setLastRefreshedLabel(
      new Date().toLocaleTimeString("en-IN", {
        hour: "2-digit",
        minute: "2-digit",
        second: "2-digit",
      })
    );
  };

  const toggleTask = (id: number | string, currentlyCompleted: boolean) => {
    updateTaskStatus(id, currentlyCompleted ? "To Do" : "Completed");
  };

  return {
    range,
    setRange,
    snapshot,
    recentActivity,
    upcomingMeetings,
    pendingTasks,
    recentInvoices: snapshot.invoices.perInvoice.slice(0, 4),
    lastRefreshedLabel,
    handleRefresh,
    toggleTask,
  };
}
