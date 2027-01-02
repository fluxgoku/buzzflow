"use client";

import { useCallback, useEffect, useMemo, useState, useSyncExternalStore } from "react";
import { useBuzzFlowData } from "@/components/providers/buzzflow-data-provider";
import {
  analyticsApiService,
  type DashboardSummaryData,
} from "@/features/analytics/services/analytics-api";
import { useAuth } from "@/features/auth/hooks/use-auth";
import { appConfig } from "@/lib/config";
import { getTodayIsoLocal } from "@/lib/formatters";
import { ApiError } from "@/services/api-error";
import { computeAnalyticsSnapshot, computeRecentActivity } from "../services";
import type { DateRangeKey } from "../types";

const noopSubscribe = () => () => {};
const getServerToday = () => "";

function buildEmptySnapshot(range: DateRangeKey, referenceDateIso: string) {
  return computeAnalyticsSnapshot({
    customers: [],
    invoices: [],
    payments: [],
    meetings: [],
    tasks: [],
    rangeKey: range,
    referenceDateIso,
  });
}

export function useDashboard() {
  const useMock = appConfig.useMockData;
  const { activeWorkspaceId, status: authStatus, refreshSession } = useAuth();
  const {
    customers,
    invoices,
    payments,
    meetings,
    tasks,
    activityEvents,
    updateTaskStatus,
  } = useBuzzFlowData();

  const [range, setRange] = useState<DateRangeKey>("30d");
  const [refreshCount, setRefreshCount] = useState(0);
  const [lastRefreshedLabel, setLastRefreshedLabel] = useState<string | null>(null);
  const [apiState, setApiState] = useState<{
    key: string;
    data: DashboardSummaryData | null;
    error: string | null;
  }>({ key: "", data: null, error: null });

  const todayIso = useSyncExternalStore(noopSubscribe, getTodayIsoLocal, getServerToday);
  const referenceDateIso = todayIso || "2026-12-23";

  const requestKey = useMemo(
    () => `${activeWorkspaceId ?? ""}|${range}|${refreshCount}`,
    [activeWorkspaceId, range, refreshCount]
  );

  useEffect(() => {
    if (useMock) return;
    if (authStatus !== "authenticated" || !activeWorkspaceId) return;
    let active = true;

    analyticsApiService
      .getSummary(activeWorkspaceId, { period: range, comparePrevious: true })
      .then((data) => {
        if (!active) return;
        setApiState({ key: requestKey, data, error: null });
      })
      .catch((err: unknown) => {
        if (!active) return;
        if (err instanceof ApiError && err.status === 401) {
          void refreshSession();
        }
        const message =
          err instanceof ApiError
            ? err.message
            : err instanceof Error
              ? err.message
              : "Failed to load dashboard analytics from the server.";
        setApiState({ key: requestKey, data: null, error: message });
      });

    return () => {
      active = false;
    };
  }, [useMock, authStatus, activeWorkspaceId, range, requestKey, refreshSession]);

  const mockSnapshot = useMemo(() => {
    if (!useMock) return null;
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
  }, [useMock, customers, invoices, payments, meetings, tasks, range, referenceDateIso, refreshCount]);

  const apiMatch = !useMock && apiState.key === requestKey ? apiState : null;
  const isLoading =
    !useMock && authStatus === "loading"
      ? true
      : !useMock && Boolean(activeWorkspaceId) && apiMatch === null;
  const error = !useMock ? (apiMatch?.error ?? null) : null;

  const snapshot = useMemo(() => {
    if (useMock && mockSnapshot) return mockSnapshot;
    if (apiMatch?.data) return apiMatch.data.snapshot;
    return buildEmptySnapshot(range, referenceDateIso);
  }, [useMock, mockSnapshot, apiMatch, range, referenceDateIso]);

  const recentActivity = useMemo(() => {
    if (!useMock) return apiMatch?.data?.recentActivity ?? [];
    return computeRecentActivity(invoices, payments, meetings, tasks, activityEvents, 6);
  }, [useMock, apiMatch, invoices, payments, meetings, tasks, activityEvents]);

  const upcomingMeetings = useMemo(() => {
    if (!useMock) return apiMatch?.data?.upcomingMeetings ?? [];
    return meetings
      .filter((meeting) => meeting.status === "Upcoming")
      .sort((a, b) => `${a.date}T${a.time}`.localeCompare(`${b.date}T${b.time}`))
      .slice(0, 3);
  }, [useMock, apiMatch, meetings]);

  const pendingTasks = useMemo(() => {
    if (!useMock) return apiMatch?.data?.pendingTasks ?? [];
    return tasks
      .filter((task) => task.status !== "Completed")
      .sort((a, b) => {
        const dateA = a.dueDate || "9999-12-31";
        const dateB = b.dueDate || "9999-12-31";
        return dateA.localeCompare(dateB);
      })
      .slice(0, 4);
  }, [useMock, apiMatch, tasks]);

  const recentInvoices = useMemo(() => {
    if (!useMock) return apiMatch?.data?.recentInvoices ?? [];
    return snapshot.invoices.perInvoice.slice(0, 4);
  }, [useMock, apiMatch, snapshot.invoices.perInvoice]);

  const handleRefresh = useCallback(() => {
    setRefreshCount((prev) => prev + 1);
    setLastRefreshedLabel(
      new Date().toLocaleTimeString("en-IN", {
        hour: "2-digit",
        minute: "2-digit",
        second: "2-digit",
      })
    );
  }, []);

  const toggleTask = useCallback(
    async (id: number | string, currentlyCompleted: boolean) => {
      const result = await updateTaskStatus(id, currentlyCompleted ? "To Do" : "Completed");
      if (result.ok && !useMock) {
        setRefreshCount((prev) => prev + 1);
      }
    },
    [updateTaskStatus, useMock]
  );

  return {
    dataMode: useMock ? ("mock" as const) : ("api" as const),
    isLoading,
    error,
    range,
    setRange,
    snapshot,
    recentActivity,
    upcomingMeetings,
    pendingTasks,
    recentInvoices,
    lastRefreshedLabel,
    handleRefresh,
    toggleTask,
  };
}
