"use client";

import Link from "next/link";
import { DateRangeControl } from "@/components/shared/date-range-control";
import { EmptyState } from "@/components/shared/empty-state";
import {
  AlertTriangleIcon,
  ArrowUpRightIcon,
  CalendarIcon,
  CheckSquareIcon,
  ClockIcon,
  DownloadIcon,
  FileTextIcon,
  RefreshCwIcon,
  TrendingUpIcon,
} from "@/components/shared/icons";
import { StatusBadge } from "@/components/shared/status-badge";
import { cn, formatCurrency, formatDate } from "@/lib/formatters";
import {
  DonutChart,
  FunnelStages,
  GroupedBarChart,
  RevenueAreaChart,
  Sparkline,
  type DonutSegment,
} from "./analytics-charts";
import { useAnalytics } from "../hooks/use-analytics";

function formatGrowthPill(growth: number | null | undefined, prev: number | null | undefined, cur: number) {
  if (growth !== undefined && growth !== null) {
    const positive = growth >= 0;
    return {
      text: `${positive ? "▲ +" : "▼ "}${growth}%`,
      tone: positive ? "text-success-fg bg-success-bg" : "text-danger-fg bg-danger-bg",
    };
  }
  if (prev === 0 && cur > 0) {
    return { text: "New", tone: "text-info-fg bg-info-bg" };
  }
  return null;
}

function downloadAnalyticsCsv(snapshot: ReturnType<typeof useAnalytics>["snapshot"], overdueCount: number) {
  const rows = [
    ["Metric", "Value", "Range"],
    ["Invoiced Revenue (Non-Draft)", snapshot.invoices.totalInvoiced, "All time"],
    ["Collected Payments", snapshot.collectedInRange, snapshot.range.label],
    ["All-Time Collected", snapshot.allTimeCollected, "All time"],
    ["Previous Period Collected", snapshot.previousPeriodCollected ?? "N/A", "Previous equivalent period"],
    ["Growth %", snapshot.growthPercentage ?? "N/A", "vs Previous period"],
    ["Outstanding Balance", snapshot.invoices.outstandingBalance, "All time"],
    ["Overdue Balance", snapshot.invoices.overdueBalance, "All time"],
    ["Overdue Invoice Count", overdueCount, "All time"],
    ["Average Invoice Value", snapshot.invoices.averageInvoiceValue, "All time"],
    ["Total Customers", snapshot.customers.totalCustomers, "All time"],
    ["Active Customers", snapshot.customers.activeCustomers, "All time"],
    ["Task Completion Rate %", snapshot.operations.completionRate, "All time"],
    ["Upcoming Meetings", snapshot.operations.upcomingMeetings, "All time"],
  ];

  const csv = rows
    .map((r) => r.map((cell) => `"${String(cell).replace(/"/g, '""')}"`).join(","))
    .join("\n");
  const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = `buzzflow-analytics-${snapshot.range.key}-${snapshot.range.endIso}.csv`;
  link.click();
  URL.revokeObjectURL(url);
}

export function AnalyticsView() {
  const {
    dataMode,
    isLoading,
    error,
    retry,
    range,
    setRange,
    snapshot,
    overdueInvoices,
    referenceDateIso,
  } = useAnalytics();

  const totalFinancial =
    snapshot.invoices.paidAmountApplied + snapshot.invoices.outstandingBalance;
  const collectionRate =
    totalFinancial > 0
      ? Math.round((snapshot.invoices.paidAmountApplied / totalFinancial) * 1000) / 10
      : 0;

  const periodDiff =
    snapshot.previousPeriodCollected !== undefined &&
    snapshot.previousPeriodCollected !== null
      ? snapshot.collectedInRange - snapshot.previousPeriodCollected
      : null;

  const growthPill = formatGrowthPill(
    snapshot.growthPercentage,
    snapshot.previousPeriodCollected,
    snapshot.collectedInRange
  );

  const donutSegments: DonutSegment[] = [
    { label: "Paid", count: snapshot.invoices.statusCounts.Paid, color: "#10b981", dotClass: "bg-emerald-500" },
    { label: "Partially Paid", count: snapshot.invoices.statusCounts["Partially Paid"], color: "#22d3ee", dotClass: "bg-cyan-400" },
    { label: "Pending", count: snapshot.invoices.statusCounts.Pending, color: "#f59e0b", dotClass: "bg-amber-500" },
    { label: "Overdue", count: snapshot.invoices.statusCounts.Overdue, color: "#f43f5e", dotClass: "bg-rose-500" },
    { label: "Draft", count: snapshot.invoices.statusCounts.Draft, color: "#64748b", dotClass: "bg-slate-500" },
  ];

  const funnelStages = [
    { label: "Draft", count: snapshot.invoices.statusCounts.Draft, color: "linear-gradient(90deg,#64748b,#475569)" },
    { label: "Pending", count: snapshot.invoices.statusCounts.Pending, color: "linear-gradient(90deg,#3b82f6,#2563eb)" },
    { label: "Partially Paid", count: snapshot.invoices.statusCounts["Partially Paid"], color: "linear-gradient(90deg,#06b6d4,#0891b2)" },
    { label: "Overdue", count: snapshot.invoices.statusCounts.Overdue, color: "linear-gradient(90deg,#f59e0b,#e11d48)" },
    { label: "Paid", count: snapshot.invoices.statusCounts.Paid, color: "linear-gradient(90deg,#10b981,#059669)" },
  ];

  const maxCustomerCollected = Math.max(
    ...snapshot.customers.topCustomers.map((c) => Math.max(c.collectedAmount, c.invoicedAmount)),
    1
  );

  const outstandingTrend = snapshot.invoiceCreationSeries.points.reduce<number[]>((acc, p, idx) => {
    const paid = snapshot.revenueSeries.points[idx]?.amount ?? 0;
    const prev = acc.length > 0 ? acc[acc.length - 1] : 0;
    acc.push(Math.max(0, prev + p.amount - paid));
    return acc;
  }, []);

  const kpiCards = [
    {
      label: "Total Billed",
      value: formatCurrency(snapshot.invoices.totalInvoiced),
      sub: `${snapshot.invoices.activeInvoicesCount} active invoices`,
      icon: FileTextIcon,
      iconClass: "bg-accent-soft text-accent",
      stroke: "var(--accent)",
      spark: snapshot.invoiceCreationSeries.points.map((p) => p.amount),
      pill: null,
      href: "/invoices",
    },
    {
      label: "Collected",
      value: formatCurrency(snapshot.collectedInRange),
      sub: `${snapshot.range.label}`,
      icon: ArrowUpRightIcon,
      iconClass: "bg-success-bg text-success-fg",
      stroke: "var(--success-fg)",
      spark: snapshot.revenueSeries.points.map((p) => p.amount),
      pill: growthPill,
      href: "/payments",
    },
    {
      label: "Outstanding",
      value: formatCurrency(snapshot.invoices.outstandingBalance),
      sub: "Unpaid non-draft",
      icon: ClockIcon,
      iconClass: "bg-warning-bg text-warning-fg",
      stroke: "var(--warning-fg)",
      spark: outstandingTrend,
      pill: null,
      href: "/invoices",
    },
    {
      label: "Overdue",
      value: formatCurrency(snapshot.invoices.overdueBalance),
      sub: `${snapshot.invoices.overdueCount} invoice${snapshot.invoices.overdueCount === 1 ? "" : "s"} past due`,
      icon: AlertTriangleIcon,
      iconClass: "bg-danger-bg text-danger-fg",
      stroke: "var(--danger-fg)",
      spark: snapshot.invoiceCreationSeries.points.map((p) => p.count),
      pill: null,
      href: "/invoices",
    },
    {
      label: "Collection Rate",
      value: `${collectionRate}%`,
      sub: `${formatCurrency(snapshot.invoices.paidAmountApplied)} applied`,
      icon: TrendingUpIcon,
      iconClass: "bg-info-bg text-info-fg",
      stroke: "var(--info-fg)",
      spark: snapshot.revenueSeries.points.map((p) => p.count),
      pill: null,
      href: "/payments",
    },
    {
      label: "Avg. Invoice",
      value: formatCurrency(snapshot.invoices.averageInvoiceValue),
      sub: `Avg pay: ${formatCurrency(snapshot.averageCollectedPayment)}`,
      icon: CheckSquareIcon,
      iconClass: "bg-accent-soft text-accent",
      stroke: "var(--accent)",
      spark: snapshot.invoiceCreationSeries.points.map((p) => p.amount),
      pill: null,
      href: "/invoices",
    },
  ];

  return (
    <div className="mx-auto max-w-[1560px] p-4 sm:p-6 md:p-8">
      {/* Header & Controls Toolbar */}
      <div className="mb-6 flex flex-col gap-4 xl:flex-row xl:items-center xl:justify-between">
        <div>
          <div className="flex flex-wrap items-center gap-2.5">
            <h1 className="text-2xl font-bold tracking-tight md:text-[26px]">
              Reporting &amp; Analytics
            </h1>
            <span
              className={cn(
                "inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11px] font-semibold",
                dataMode === "api"
                  ? "border-success-border bg-success-bg text-success-fg"
                  : "border-warning-border bg-warning-bg text-warning-fg"
              )}
            >
              <span className="h-1.5 w-1.5 rounded-full bg-current" />
              {dataMode === "api" ? "Live API" : "Mock Preview"}
            </span>
          </div>
          <p className="mt-1 text-xs text-muted">
            Real-time workspace metrics · {snapshot.range.startIso} to {snapshot.range.endIso} (as of {referenceDateIso})
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="overflow-x-auto">
            <DateRangeControl value={range} onChange={setRange} />
          </div>

          <button
            type="button"
            onClick={retry}
            disabled={isLoading}
            title="Refresh analytics"
            aria-label="Refresh analytics"
            className="inline-flex h-10 items-center gap-1.5 rounded-xl border border-border bg-surface px-3 text-xs font-semibold text-foreground transition hover:bg-surface-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-60"
          >
            <RefreshCwIcon className={cn("h-3.5 w-3.5 text-muted", isLoading && "animate-spin")} />
            <span className="hidden sm:inline">Refresh</span>
          </button>

          <button
            type="button"
            onClick={() => downloadAnalyticsCsv(snapshot, overdueInvoices.length)}
            title="Export summary CSV"
            className="inline-flex h-10 items-center gap-1.5 rounded-xl bg-accent px-3.5 text-xs font-semibold text-accent-foreground shadow-sm transition hover:bg-accent-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <DownloadIcon className="h-3.5 w-3.5" />
            <span>Export CSV</span>
          </button>
        </div>
      </div>

      {/* Loading / Error Alerts */}
      {dataMode === "api" && error && !isLoading && (
        <div
          role="alert"
          className="mb-5 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-danger-border bg-danger-bg px-4 py-3 text-xs font-medium text-danger-fg"
        >
          <span>{error}</span>
          <button
            type="button"
            onClick={retry}
            className="rounded-lg border border-danger-border bg-surface px-3 py-1 font-semibold text-foreground transition hover:bg-surface-muted"
          >
            Retry
          </button>
        </div>
      )}

      <div
        aria-busy={dataMode === "api" && isLoading}
        className={cn("space-y-5 transition-opacity", dataMode === "api" && isLoading && "opacity-70")}
      >
        {/* Row 1: 6 Sparkline KPI Cards */}
        <section className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-6">
          {kpiCards.map((card) => {
            const Icon = card.icon;
            return (
              <Link
                key={card.label}
                href={card.href}
                className="group flex flex-col justify-between overflow-hidden rounded-2xl border border-border bg-surface p-4 transition hover:border-accent/40 hover:bg-surface-elevated"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="flex min-w-0 items-center gap-2.5">
                    <span
                      className={cn(
                        "flex h-8 w-8 shrink-0 items-center justify-center rounded-lg",
                        card.iconClass
                      )}
                    >
                      <Icon className="h-4 w-4" />
                    </span>
                    <span className="truncate text-xs font-medium text-muted">
                      {card.label}
                    </span>
                  </div>
                  {card.pill && (
                    <span
                      className={cn(
                        "shrink-0 rounded-full px-2 py-0.5 text-[10px] font-semibold tabular-nums",
                        card.pill.tone
                      )}
                    >
                      {card.pill.text}
                    </span>
                  )}
                </div>

                <div className="mt-3">
                  <p className="truncate text-xl font-bold tracking-tight text-foreground tabular-nums">
                    {card.value}
                  </p>
                  <p className="mt-0.5 truncate text-[11px] text-muted">{card.sub}</p>
                </div>

                <div className="mt-2.5 -mx-1 -mb-1">
                  <Sparkline values={card.spark} strokeColor={card.stroke} height={34} />
                </div>
              </Link>
            );
          })}
        </section>

        {/* Row 2: Hero Revenue Over Time (8 cols) + Invoice Breakdown Donut (4 cols) */}
        <section className="grid grid-cols-1 gap-5 xl:grid-cols-12">
          <div className="min-w-0 rounded-2xl border border-border bg-surface p-5 sm:p-6 xl:col-span-8">
            <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-base font-bold">Revenue Over Time</h2>
                <p className="mt-0.5 text-xs text-muted">
                  Hover points to inspect exact collected payments vs. billed invoices ({snapshot.range.label})
                </p>
              </div>
              <Link href="/payments" className="text-xs font-semibold text-accent hover:underline">
                View payments →
              </Link>
            </div>

            <div className="grid grid-cols-1 gap-5 lg:grid-cols-[1fr_210px] lg:items-center">
              <RevenueAreaChart
                collected={snapshot.revenueSeries.points}
                billed={snapshot.invoiceCreationSeries.points}
                emptyMessage={`No payments or invoices recorded in the ${snapshot.range.label.toLowerCase()}.`}
              />

              {/* Period Comparison Side Summary */}
              <div className="space-y-3 rounded-xl border border-border bg-surface-subtle p-4">
                <div>
                  <p className="text-[11px] font-medium text-muted">Collected ({snapshot.range.key})</p>
                  <p className="mt-1 text-lg font-bold tracking-tight text-foreground tabular-nums">
                    {formatCurrency(snapshot.collectedInRange)}
                  </p>
                  {growthPill && (
                    <span
                      className={cn(
                        "mt-1 inline-block rounded-full px-2 py-0.5 text-[10px] font-semibold",
                        growthPill.tone
                      )}
                    >
                      {growthPill.text} vs prev
                    </span>
                  )}
                </div>

                <div className="border-t border-border pt-3">
                  <p className="text-[11px] font-medium text-muted">Previous Period</p>
                  <p className="mt-0.5 text-sm font-semibold text-foreground tabular-nums">
                    {snapshot.previousPeriodCollected !== undefined &&
                    snapshot.previousPeriodCollected !== null
                      ? formatCurrency(snapshot.previousPeriodCollected)
                      : "—"}
                  </p>
                </div>

                <div className="border-t border-border pt-3">
                  <p className="text-[11px] font-medium text-muted">Difference</p>
                  <p
                    className={cn(
                      "mt-0.5 text-sm font-bold tabular-nums",
                      periodDiff === null
                        ? "text-muted"
                        : periodDiff >= 0
                          ? "text-success-fg"
                          : "text-danger-fg"
                    )}
                  >
                    {periodDiff === null
                      ? "—"
                      : `${periodDiff >= 0 ? "+" : ""}${formatCurrency(periodDiff)}`}
                  </p>
                </div>

                <div className="border-t border-border pt-3">
                  <p className="text-[11px] font-medium text-muted">All-Time Collected</p>
                  <p className="mt-0.5 text-sm font-semibold text-foreground tabular-nums">
                    {formatCurrency(snapshot.allTimeCollected)}
                  </p>
                </div>
              </div>
            </div>
          </div>

          {/* Right: Invoice Status Donut */}
          <div className="flex flex-col justify-between rounded-2xl border border-border bg-surface p-5 sm:p-6 xl:col-span-4">
            <div>
              <div className="mb-4 flex items-center justify-between">
                <div>
                  <h2 className="text-base font-bold">Invoice Breakdown</h2>
                  <p className="mt-0.5 text-xs text-muted">
                    {snapshot.invoices.totalInvoices} total invoices reconciled
                  </p>
                </div>
              </div>

              <DonutChart
                segments={donutSegments}
                centerValue={formatCurrency(totalFinancial)}
                centerLabel="Active billed"
              />
            </div>

            <Link
              href="/invoices"
              className="mt-5 flex items-center justify-between border-t border-border pt-3.5 text-xs font-semibold text-accent hover:underline"
            >
              <span>Manage invoices</span>
              <span aria-hidden="true">→</span>
            </Link>
          </div>
        </section>

        {/* Row 3: Pipeline Funnel + Activity Grouped Bars + Top Customers Leaderboard */}
        <section className="grid grid-cols-1 gap-5 lg:grid-cols-2 xl:grid-cols-12">
          {/* Funnel */}
          <div className="flex flex-col justify-between rounded-2xl border border-border bg-surface p-5 sm:p-6 xl:col-span-4">
            <div>
              <div className="mb-4">
                <h2 className="text-base font-bold">Invoice Stages</h2>
                <p className="mt-0.5 text-xs text-muted">
                  Status progression across your workspace
                </p>
              </div>
              <FunnelStages stages={funnelStages} />
            </div>

            <div className="mt-5 grid grid-cols-2 gap-2.5 border-t border-border pt-4 text-xs">
              <div className="rounded-lg bg-success-bg/70 px-3 py-2">
                <p className="text-[11px] font-medium text-success-fg">Applied Paid</p>
                <p className="mt-0.5 font-bold text-foreground tabular-nums">
                  {formatCurrency(snapshot.invoices.paidAmountApplied)}
                </p>
              </div>
              <div className="rounded-lg bg-warning-bg/70 px-3 py-2">
                <p className="text-[11px] font-medium text-warning-fg">Remaining Due</p>
                <p className="mt-0.5 font-bold text-foreground tabular-nums">
                  {formatCurrency(snapshot.invoices.outstandingBalance)}
                </p>
              </div>
            </div>
          </div>

          {/* Activity Grouped Bar Chart */}
          <div className="flex flex-col justify-between rounded-2xl border border-border bg-surface p-5 sm:p-6 xl:col-span-4">
            <div>
              <div className="mb-3">
                <h2 className="text-base font-bold">Workspace Activity</h2>
                <p className="mt-0.5 text-xs text-muted">
                  Collected vs. billed bars with live counts
                </p>
              </div>

              <div className="mb-4 grid grid-cols-4 gap-2 text-center">
                <div className="rounded-lg border border-border bg-surface-subtle p-2">
                  <p className="text-[10px] text-muted">Invoices</p>
                  <p className="mt-0.5 text-sm font-bold text-foreground tabular-nums">
                    {snapshot.invoicesInRangeCount}
                  </p>
                </div>
                <div className="rounded-lg border border-border bg-surface-subtle p-2">
                  <p className="text-[10px] text-muted">Payments</p>
                  <p className="mt-0.5 text-sm font-bold text-foreground tabular-nums">
                    {snapshot.collectedCountInRange}
                  </p>
                </div>
                <div className="rounded-lg border border-border bg-surface-subtle p-2">
                  <p className="text-[10px] text-muted">Open Tasks</p>
                  <p className="mt-0.5 text-sm font-bold text-foreground tabular-nums">
                    {snapshot.operations.pendingTasks}
                  </p>
                </div>
                <div className="rounded-lg border border-border bg-surface-subtle p-2">
                  <p className="text-[10px] text-muted">Meetings</p>
                  <p className="mt-0.5 text-sm font-bold text-foreground tabular-nums">
                    {snapshot.operations.upcomingMeetings}
                  </p>
                </div>
              </div>

              <GroupedBarChart
                collected={snapshot.revenueSeries.points}
                billed={snapshot.invoiceCreationSeries.points}
              />
            </div>
          </div>

          {/* Top Customers Leaderboard */}
          <div className="flex flex-col justify-between rounded-2xl border border-border bg-surface p-5 sm:p-6 lg:col-span-2 xl:col-span-4">
            <div>
              <div className="mb-4 flex items-center justify-between">
                <div>
                  <h2 className="text-base font-bold">Top Customers</h2>
                  <p className="mt-0.5 text-xs text-muted">
                    Ranked by collected payments
                  </p>
                </div>
                <Link href="/customers" className="text-xs font-semibold text-accent hover:underline">
                  All ({snapshot.customers.totalCustomers}) →
                </Link>
              </div>

              {snapshot.customers.topCustomers.length > 0 ? (
                <div className="space-y-3.5">
                  {snapshot.customers.topCustomers.map((customer) => {
                    const barPct = Math.max(
                      8,
                      (customer.collectedAmount / maxCustomerCollected) * 100
                    );
                    const initial = customer.name.trim().charAt(0).toUpperCase() || "C";
                    return (
                      <div key={customer.customerId} className="space-y-1.5">
                        <div className="flex items-center justify-between gap-2 text-xs">
                          <div className="flex min-w-0 items-center gap-2.5">
                            <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-accent-soft text-[11px] font-bold text-accent">
                              {initial}
                            </span>
                            <div className="min-w-0">
                              <p className="truncate font-semibold text-foreground">
                                {customer.name}
                              </p>
                              <p className="truncate text-[10px] text-muted">
                                {customer.company || `${customer.invoiceCount} invoices`}
                              </p>
                            </div>
                          </div>
                          <div className="shrink-0 text-right tabular-nums">
                            <p className="font-bold text-foreground">
                              {formatCurrency(customer.collectedAmount)}
                            </p>
                            <p className="text-[10px] text-muted">
                              {customer.invoiceCount} inv
                            </p>
                          </div>
                        </div>
                        <div className="h-1.5 overflow-hidden rounded-full bg-surface-muted">
                          <div
                            className="h-full rounded-full bg-gradient-to-r from-accent to-info-fg transition-all"
                            style={{ width: `${customer.collectedAmount > 0 ? barPct : 0}%` }}
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>
              ) : (
                <EmptyState message="No customer billing records available yet." />
              )}
            </div>

            <div className="mt-5 flex items-center justify-between border-t border-border pt-3.5 text-[11px] text-muted">
              <span>
                {snapshot.customers.activeCustomers} active · {snapshot.customers.inactiveCustomers} inactive
              </span>
              <span className="font-semibold text-foreground">
                +{snapshot.customers.newCustomersInRange} in range
              </span>
            </div>
          </div>
        </section>

        {/* Row 4: Overdue Action Queue + Tasks & Meetings Pulse */}
        <section className="grid grid-cols-1 gap-5 xl:grid-cols-12">
          <div className="overflow-hidden rounded-2xl border border-border bg-surface xl:col-span-7">
            <div className="flex items-center justify-between border-b border-border p-5">
              <div>
                <h2 className="text-base font-bold">Overdue Action Queue</h2>
                <p className="mt-0.5 text-xs text-muted">
                  Click any invoice to view details or record a payment
                </p>
              </div>
              <StatusBadge
                label={`${overdueInvoices.length} overdue`}
                tone={overdueInvoices.length > 0 ? "danger" : "success"}
              />
            </div>

            {overdueInvoices.length > 0 ? (
              <div className="overflow-x-auto">
                <table className="w-full min-w-[500px] text-left text-sm">
                  <thead className="bg-surface-subtle text-[11px] text-muted">
                    <tr>
                      <th className="px-5 py-3 font-semibold">INVOICE</th>
                      <th className="px-5 py-3 font-semibold">CUSTOMER</th>
                      <th className="px-5 py-3 font-semibold">DUE DATE</th>
                      <th className="px-5 py-3 text-right font-semibold">REMAINING</th>
                    </tr>
                  </thead>
                  <tbody>
                    {overdueInvoices.map((inv) => (
                      <tr
                        key={inv.id}
                        className="border-t border-border/60 transition hover:bg-surface-muted/50"
                      >
                        <td className="px-5 py-3.5 font-semibold text-danger-fg">
                          <Link href={`/invoices/${inv.id}`} className="hover:underline">
                            {inv.invoiceNo}
                          </Link>
                        </td>
                        <td className="px-5 py-3.5 font-medium">{inv.customer}</td>
                        <td className="px-5 py-3.5 text-muted">
                          {formatDate(inv.dueDate)}
                        </td>
                        <td className="px-5 py-3.5 text-right font-bold tabular-nums">
                          {formatCurrency(inv.outstandingAmount)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <EmptyState message="All clear — no overdue invoices right now." />
            )}
          </div>

          <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 xl:col-span-5 xl:grid-cols-1">
            {/* Task Pulse */}
            <div className="rounded-2xl border border-border bg-surface p-5">
              <div className="mb-3 flex items-center justify-between">
                <div className="flex items-center gap-2.5">
                  <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-accent-soft text-accent">
                    <CheckSquareIcon className="h-4 w-4" />
                  </span>
                  <div>
                    <h3 className="text-sm font-bold">Task Execution</h3>
                    <p className="text-[11px] text-muted">
                      {snapshot.operations.completedTasks} done · {snapshot.operations.pendingTasks} open · {snapshot.operations.overdueTasks} overdue
                    </p>
                  </div>
                </div>
                <span className="text-xl font-bold text-accent tabular-nums">
                  {snapshot.operations.completionRate}%
                </span>
              </div>

              <div className="mb-4 h-2 overflow-hidden rounded-full bg-surface-muted">
                <div
                  className="h-full rounded-full bg-accent transition-all"
                  style={{ width: `${snapshot.operations.completionRate}%` }}
                />
              </div>

              <div className="grid grid-cols-4 gap-2 text-center">
                {(["Urgent", "High", "Medium", "Low"] as const).map((priority) => (
                  <div key={priority} className="rounded-lg border border-border bg-surface-subtle p-2">
                    <p className="text-[10px] text-muted">{priority}</p>
                    <p className="mt-0.5 text-base font-bold tabular-nums">
                      {snapshot.operations.priorityCounts[priority]}
                    </p>
                  </div>
                ))}
              </div>
            </div>

            {/* Meeting Pulse */}
            <div className="rounded-2xl border border-border bg-surface p-5">
              <div className="mb-3 flex items-center justify-between">
                <div className="flex items-center gap-2.5">
                  <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-info-bg text-info-fg">
                    <CalendarIcon className="h-4 w-4" />
                  </span>
                  <div>
                    <h3 className="text-sm font-bold">Meeting Summary</h3>
                    <p className="text-[11px] text-muted">
                      {snapshot.operations.totalMeetings} total recorded meetings
                    </p>
                  </div>
                </div>
                <Link href="/meetings" className="text-xs font-semibold text-accent hover:underline">
                  View →
                </Link>
              </div>

              <div className="grid grid-cols-3 gap-2.5 text-center">
                <div className="rounded-xl bg-info-bg/70 p-3">
                  <p className="text-[11px] font-medium text-info-fg">Upcoming</p>
                  <p className="mt-1 text-xl font-bold tabular-nums">
                    {snapshot.operations.upcomingMeetings}
                  </p>
                </div>
                <div className="rounded-xl bg-success-bg/70 p-3">
                  <p className="text-[11px] font-medium text-success-fg">Completed</p>
                  <p className="mt-1 text-xl font-bold tabular-nums">
                    {snapshot.operations.completedMeetings}
                  </p>
                </div>
                <div className="rounded-xl bg-danger-bg/70 p-3">
                  <p className="text-[11px] font-medium text-danger-fg">Cancelled</p>
                  <p className="mt-1 text-xl font-bold tabular-nums">
                    {snapshot.operations.cancelledMeetings}
                  </p>
                </div>
              </div>
            </div>
          </div>
        </section>
      </div>
    </div>
  );
}
