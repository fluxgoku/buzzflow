"use client";

import { useMemo, useState, useSyncExternalStore } from "react";
import { useBuzzFlowData } from "@/components/providers/buzzflow-data-provider";
import { getTodayIsoLocal } from "@/lib/formatters";
import { computeAnalyticsSnapshot } from "../services";
import type { DateRangeKey } from "../types";

const noopSubscribe = () => () => {};
const getServerToday = () => "";

export function useAnalytics() {
  const { customers, invoices, payments, meetings, tasks } = useBuzzFlowData();
  const [range, setRange] = useState<DateRangeKey>("30d");

  const todayIso = useSyncExternalStore(noopSubscribe, getTodayIsoLocal, getServerToday);
  const referenceDateIso = todayIso || "2026-12-23";

  const snapshot = useMemo(
    () =>
      computeAnalyticsSnapshot({
        customers,
        invoices,
        payments,
        meetings,
        tasks,
        rangeKey: range,
        referenceDateIso,
      }),
    [customers, invoices, payments, meetings, tasks, range, referenceDateIso]
  );

  const overdueInvoices = useMemo(
    () =>
      snapshot.invoices.perInvoice
        .filter((inv) => inv.effectiveStatus === "Overdue")
        .sort((a, b) => a.dueDate.localeCompare(b.dueDate)),
    [snapshot.invoices.perInvoice]
  );

  return {
    range,
    setRange,
    snapshot,
    overdueInvoices,
    referenceDateIso,
  };
}
