"use client";

import { useCallback, useEffect, useMemo, useState, useSyncExternalStore } from "react";
import { useBuzzFlowData } from "@/components/providers/buzzflow-data-provider";
import { useAuth } from "@/features/auth/hooks/use-auth";
import { appConfig } from "@/lib/config";
import { getTodayIsoLocal } from "@/lib/formatters";
import { ApiError } from "@/services/api-error";
import { analyticsApiService, computeAnalyticsSnapshot, type DashboardSummaryData } from "../services";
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

export function useAnalytics() {
  const useMock = appConfig.useMockData;
  const { activeWorkspaceId, status: authStatus, refreshSession } = useAuth();
  const { customers, invoices, payments, meetings, tasks } = useBuzzFlowData();

  const [range, setRange] = useState<DateRangeKey>("30d");
  const [reloadToken, setReloadToken] = useState(0);
  const [apiState, setApiState] = useState<{
    key: string;
    data: DashboardSummaryData | null;
    error: string | null;
  }>({ key: "", data: null, error: null });

  const todayIso = useSyncExternalStore(noopSubscribe, getTodayIsoLocal, getServerToday);
  const referenceDateIso = todayIso || "2026-12-23";

  const requestKey = useMemo(
    () => `${activeWorkspaceId ?? ""}|${range}|${reloadToken}`,
    [activeWorkspaceId, range, reloadToken]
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
              : "Failed to load analytics from the server.";
        setApiState({ key: requestKey, data: null, error: message });
      });

    return () => {
      active = false;
    };
  }, [useMock, authStatus, activeWorkspaceId, range, requestKey, refreshSession]);

  const mockSnapshot = useMemo(
    () =>
      useMock
        ? computeAnalyticsSnapshot({
            customers,
            invoices,
            payments,
            meetings,
            tasks,
            rangeKey: range,
            referenceDateIso,
          })
        : null,
    [useMock, customers, invoices, payments, meetings, tasks, range, referenceDateIso]
  );

  const apiMatch = !useMock && apiState.key === requestKey ? apiState : null;
  const isLoading = !useMock && authStatus === "loading" ? true : !useMock && Boolean(activeWorkspaceId) && apiMatch === null;
  const error = !useMock ? (apiMatch?.error ?? null) : null;

  const snapshot = useMemo(() => {
    if (useMock && mockSnapshot) return mockSnapshot;
    if (apiMatch?.data) return apiMatch.data.snapshot;
    return buildEmptySnapshot(range, referenceDateIso);
  }, [useMock, mockSnapshot, apiMatch, range, referenceDateIso]);

  const overdueInvoices = useMemo(() => {
    if (!useMock) return apiMatch?.data?.overdueInvoices ?? [];
    return snapshot.invoices.perInvoice
      .filter((inv) => inv.effectiveStatus === "Overdue")
      .sort((a, b) => a.dueDate.localeCompare(b.dueDate));
  }, [useMock, apiMatch, snapshot.invoices.perInvoice]);

  const retry = useCallback(() => {
    setReloadToken((n) => n + 1);
  }, []);

  return {
    dataMode: useMock ? ("mock" as const) : ("api" as const),
    isLoading,
    error,
    retry,
    range,
    setRange,
    snapshot,
    overdueInvoices,
    referenceDateIso: apiMatch?.data?.asOfDate ?? referenceDateIso,
  };
}
