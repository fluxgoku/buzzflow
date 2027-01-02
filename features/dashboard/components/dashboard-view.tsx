"use client";

import Link from "next/link";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { BarChart } from "@/components/shared/bar-chart";
import { DateRangeControl } from "@/components/shared/date-range-control";
import {
  AlertTriangleIcon,
  ArrowUpRightIcon,
  BarChartIcon,
  CalendarIcon,
  CheckSquareIcon,
  ChevronDownIcon,
  ClockIcon,
  FileTextIcon,
  PlusIcon,
  RefreshCwIcon,
  SparklesIcon,
  UsersIcon,
} from "@/components/shared/icons";
import { StatCard } from "@/components/shared/stat-card";
import { StatusBadge } from "@/components/shared/status-badge";
import { cn, formatCurrency, formatDate } from "@/lib/formatters";
import type { InvoiceStatus } from "@/types";
import { useDashboard } from "../hooks/use-dashboard";

const QUICK_ACTIONS = [
  { label: "Create customer", href: "/customers", icon: UsersIcon },
  { label: "Create invoice", href: "/invoices", icon: FileTextIcon },
  { label: "Record payment", href: "/payments", icon: ArrowUpRightIcon },
  { label: "Create task", href: "/tasks", icon: CheckSquareIcon },
  { label: "Schedule meeting", href: "/meetings", icon: CalendarIcon },
];

const STATUS_ORDER: Array<{
  key: InvoiceStatus;
  barClass: string;
  tone: "success" | "info" | "warning" | "danger" | "neutral";
}> = [
  { key: "Paid", barClass: "bg-success-fg", tone: "success" },
  { key: "Partially Paid", barClass: "bg-info-fg", tone: "info" },
  { key: "Pending", barClass: "bg-warning-fg", tone: "warning" },
  { key: "Overdue", barClass: "bg-danger-fg", tone: "danger" },
  { key: "Draft", barClass: "bg-muted-subtle", tone: "neutral" },
];

export function DashboardView() {
  const {
    dataMode,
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
  } = useDashboard();

  const [createMenuOpen, setCreateMenuOpen] = useState(false);
  const createMenuRef = useRef<HTMLDivElement>(null);

  useLayoutEffect(() => {
    return () => setCreateMenuOpen(false);
  }, []);

  useEffect(() => {
    if (!createMenuOpen) return;
    const handlePointerDown = (event: MouseEvent) => {
      if (
        createMenuRef.current &&
        !createMenuRef.current.contains(event.target as Node)
      ) {
        setCreateMenuOpen(false);
      }
    };
    const handleEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") setCreateMenuOpen(false);
    };
    document.addEventListener("mousedown", handlePointerDown);
    window.addEventListener("keydown", handleEscape);
    return () => {
      document.removeEventListener("mousedown", handlePointerDown);
      window.removeEventListener("keydown", handleEscape);
    };
  }, [createMenuOpen]);

  const statusTone = (status: InvoiceStatus) => {
    if (status === "Paid") return "success";
    if (status === "Partially Paid") return "info";
    if (status === "Overdue") return "danger";
    if (status === "Draft") return "neutral";
    return "warning";
  };

  return (
    <div className="mx-auto max-w-[1500px] p-5 md:p-9">
      {/* A. Page Header */}
      <div className="mb-8 flex flex-col justify-between gap-4 lg:flex-row lg:items-center">
        <div>
          <h1 className="text-2xl font-bold tracking-tight md:text-[28px]">
            Business Overview
          </h1>
          <p className="mt-1.5 text-sm text-muted">
            Live metrics calculated from your BuzzFlow workspace records ({snapshot.range.label}).
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <DateRangeControl value={range} onChange={setRange} />

          <button
            type="button"
            onClick={handleRefresh}
            aria-label={
              dataMode === "api"
                ? "Refresh dashboard metrics from backend API"
                : "Recalculate dashboard metrics from local workspace data"
            }
            title={
              dataMode === "api"
                ? "Refresh metrics from backend API"
                : "Recalculate metrics from workspace state"
            }
            className="inline-flex h-10 items-center gap-2 rounded-xl border border-border bg-surface px-3.5 text-xs font-semibold text-foreground transition hover:bg-surface-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <RefreshCwIcon className={cn("h-3.5 w-3.5 text-muted", isLoading && "animate-spin")} />
            <span className="hidden sm:inline">{dataMode === "api" ? "Refresh" : "Recalculate"}</span>
          </button>

          <div ref={createMenuRef} className="relative">
            <button
              type="button"
              onClick={() => setCreateMenuOpen((open) => !open)}
              aria-expanded={createMenuOpen}
              aria-haspopup="menu"
              className="inline-flex h-10 items-center gap-2 rounded-xl bg-accent px-4 text-sm font-semibold text-accent-foreground shadow-sm transition hover:bg-accent-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <PlusIcon className="h-4 w-4" />
              <span>Quick action</span>
              <ChevronDownIcon
                className={cn(
                  "h-4 w-4 transition-transform",
                  createMenuOpen && "rotate-180"
                )}
              />
            </button>

            {createMenuOpen && (
              <div
                role="menu"
                className="absolute right-0 top-[calc(100%+8px)] z-30 w-52 rounded-2xl border border-border bg-surface-elevated p-1.5 shadow-2xl"
              >
                {QUICK_ACTIONS.map((item) => {
                  const Icon = item.icon;
                  return (
                    <Link
                      key={item.href}
                      href={item.href}
                      role="menuitem"
                      onClick={() => setCreateMenuOpen(false)}
                      className="flex items-center gap-2.5 rounded-xl px-3 py-2.5 text-sm font-medium text-foreground transition hover:bg-surface-muted hover:text-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    >
                      <Icon className="h-4 w-4 text-muted" />
                      <span>{item.label}</span>
                    </Link>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      </div>

      {lastRefreshedLabel && (
        <p className="-mt-5 mb-6 text-xs text-muted">
          {dataMode === "api" ? "Refreshed from backend API" : "Recalculated from local workspace state"} at {lastRefreshedLabel}.
        </p>
      )}

      {dataMode === "api" && isLoading && (
        <div
          role="status"
          className="mb-6 rounded-xl border border-border bg-surface-subtle px-4 py-3 text-xs font-medium text-muted"
        >
          Loading dashboard summary from backend...
        </div>
      )}

      {dataMode === "api" && error && !isLoading && (
        <div
          role="alert"
          className="mb-6 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-danger-border bg-danger-bg px-4 py-3 text-xs font-medium text-danger-fg"
        >
          <span>{error}</span>
          <button
            type="button"
            onClick={handleRefresh}
            className="rounded-lg border border-danger-border bg-surface px-3 py-1 font-semibold text-foreground transition hover:bg-surface-muted"
          >
            Retry
          </button>
        </div>
      )}

      {/* B. KPI Cards (6 clickable, zero fabricated growth percentages) */}
      <div
        aria-busy={dataMode === "api" && isLoading}
        className={cn(
          "mb-7 grid grid-cols-1 gap-4 transition-opacity sm:grid-cols-2 xl:grid-cols-3",
          dataMode === "api" && isLoading && "opacity-70"
        )}
      >
        <StatCard
          label="Total Customers"
          value={snapshot.customers.totalCustomers}
          helper={`${snapshot.customers.activeCustomers} active · ${snapshot.customers.inactiveCustomers} inactive`}
          helperTone="info"
          icon={UsersIcon}
          iconTone="info"
          href="/customers"
        />
        <StatCard
          label="Total Invoices"
          value={snapshot.invoices.totalInvoices}
          helper={`${formatCurrency(snapshot.invoices.totalInvoiced)} billed · ${snapshot.invoicesInRangeCount} in ${snapshot.range.label.toLowerCase()}`}
          helperTone="accent"
          icon={FileTextIcon}
          iconTone="accent"
          href="/invoices"
        />
        <StatCard
          label="Collected Payments"
          value={formatCurrency(snapshot.collectedInRange)}
          helper={`${snapshot.collectedCountInRange} paid in ${snapshot.range.label.toLowerCase()} · ${formatCurrency(snapshot.allTimeCollected)} total`}
          helperTone="success"
          icon={ArrowUpRightIcon}
          iconTone="success"
          href="/payments"
        />
        <StatCard
          label="Outstanding Balance"
          value={formatCurrency(snapshot.invoices.outstandingBalance)}
          helper={
            snapshot.invoices.draftCount > 0
              ? `Excludes ${snapshot.invoices.draftCount} draft invoice${snapshot.invoices.draftCount === 1 ? "" : "s"}`
              : "Unpaid non-draft invoices"
          }
          helperTone="warning"
          icon={ClockIcon}
          iconTone="warning"
          href="/invoices"
        />
        <StatCard
          label="Overdue Invoices"
          value={snapshot.invoices.overdueCount}
          helper={`${formatCurrency(snapshot.invoices.overdueBalance)} overdue balance`}
          helperTone="danger"
          icon={AlertTriangleIcon}
          iconTone="danger"
          href="/invoices"
        />
        <StatCard
          label="Pending Tasks"
          value={snapshot.operations.pendingTasks}
          helper={`${snapshot.operations.overdueTasks} overdue · ${snapshot.operations.completionRate}% complete`}
          helperTone={snapshot.operations.overdueTasks > 0 ? "danger" : "success"}
          icon={CheckSquareIcon}
          iconTone="accent"
          href="/tasks"
        />
      </div>

      {/* C. Revenue Overview & D. Invoice Overview */}
      <div className="mb-7 grid grid-cols-1 gap-5 xl:grid-cols-3">
        <div className="rounded-2xl border border-border bg-surface p-6 xl:col-span-2">
          <div className="mb-5 flex flex-wrap items-start justify-between gap-3">
            <div>
              <h2 className="text-base font-bold">Collected Revenue Overview</h2>
              <p className="mt-1 text-xs text-muted">
                Grouped strictly by Paid payment dates ({snapshot.range.startIso} to{" "}
                {snapshot.range.endIso})
              </p>
            </div>

            <div className="text-right">
              <p className="text-lg font-bold tracking-tight">
                {formatCurrency(snapshot.collectedInRange)}
              </p>
              {snapshot.growthPercentage !== undefined && snapshot.growthPercentage !== null && (
                <p
                  className={cn(
                    "text-[11px] font-semibold",
                    snapshot.growthPercentage >= 0 ? "text-success-fg" : "text-danger-fg"
                  )}
                >
                  {snapshot.growthPercentage >= 0 ? "+" : ""}
                  {snapshot.growthPercentage}% vs previous period
                </p>
              )}
              <Link
                href="/analytics"
                className="inline-flex items-center gap-1 text-xs font-semibold text-accent hover:underline"
              >
                <BarChartIcon className="h-3.5 w-3.5" />
                <span>Full analytics →</span>
              </Link>
            </div>
          </div>

          <BarChart
            points={snapshot.revenueSeries.points}
            valueMode="currency"
            ariaLabel={`Collected payments bar chart for ${snapshot.range.label}`}
            emptyMessage={`No collected payments recorded in the ${snapshot.range.label.toLowerCase()}.`}
          />
        </div>

        {/* D. Invoice Status Overview */}
        <div className="rounded-2xl border border-border bg-surface p-6">
          <div className="mb-5 flex items-center justify-between">
            <div>
              <h2 className="text-base font-bold">Invoice Overview</h2>
              <p className="mt-1 text-xs text-muted">
                Status breakdown (reconciled with payments)
              </p>
            </div>
            <Link
              href="/invoices"
              className="text-xs font-semibold text-accent hover:underline"
            >
              View →
            </Link>
          </div>

          <div className="space-y-4">
            {STATUS_ORDER.map((item) => {
              const count = snapshot.invoices.statusCounts[item.key];
              const pct =
                snapshot.invoices.totalInvoices > 0
                  ? Math.round((count / snapshot.invoices.totalInvoices) * 100)
                  : 0;
              return (
                <div key={item.key}>
                  <div className="mb-1.5 flex items-center justify-between text-xs">
                    <StatusBadge label={item.key} tone={item.tone} />
                    <span className="font-semibold text-foreground">
                      {count} <span className="font-normal text-muted">({pct}%)</span>
                    </span>
                  </div>
                  <div className="h-2 overflow-hidden rounded-full bg-surface-muted">
                    <div
                      className={cn("h-full rounded-full transition-all", item.barClass)}
                      style={{ width: `${pct}%` }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>

      {/* E. Recent Activity & F. Upcoming Tasks & Meetings */}
      <div className="mb-7 grid grid-cols-1 gap-5 xl:grid-cols-2">
        {/* Recent Activity */}
        <div className="rounded-2xl border border-border bg-surface p-6">
          <div className="mb-5 flex items-center justify-between">
            <div>
              <h2 className="text-base font-bold">Recent Activity</h2>
              <p className="mt-1 text-xs text-muted">
                Derived from actual record dates and live session actions
              </p>
            </div>
          </div>

          <div className="space-y-3">
            {recentActivity.length > 0 ? (
              recentActivity.map((event) => (
                <Link
                  key={event.id}
                  href={event.href}
                  className="-mx-2 flex items-start justify-between gap-3 rounded-xl px-2 py-2.5 transition hover:bg-surface-muted"
                >
                  <div className="min-w-0">
                    <p className="truncate text-sm font-semibold">{event.title}</p>
                    <p className="mt-0.5 truncate text-xs text-muted">{event.detail}</p>
                  </div>
                  <div className="shrink-0 text-right">
                    <span className="whitespace-nowrap text-[11px] text-muted">
                      {formatDate(event.date, { day: "numeric", month: "short" })}
                    </span>
                    <p className="text-[10px] font-medium text-accent">
                      {event.isLive ? "Live" : "Record"}
                    </p>
                  </div>
                </Link>
              ))
            ) : (
              <p className="py-8 text-center text-sm text-muted">
                No activity recorded yet.
              </p>
            )}
          </div>
        </div>

        {/* Upcoming Tasks & Meetings */}
        <div className="space-y-5">
          <div className="rounded-2xl border border-border bg-surface p-6">
            <div className="mb-4 flex items-center justify-between">
              <div>
                <h2 className="text-base font-bold">Upcoming Meetings</h2>
                <p className="mt-0.5 text-xs text-muted">Next scheduled sessions</p>
              </div>
              <Link
                href="/meetings"
                className="text-xs font-semibold text-accent hover:underline"
              >
                View all →
              </Link>
            </div>

            <div className="space-y-3">
              {upcomingMeetings.length > 0 ? (
                upcomingMeetings.map((meeting) => (
                  <Link
                    key={meeting.id}
                    href="/meetings"
                    className="-mx-2 flex items-center justify-between gap-3 rounded-xl px-2 py-2 transition hover:bg-surface-muted"
                  >
                    <div className="min-w-0">
                      <p className="truncate text-sm font-semibold">{meeting.title}</p>
                      <p className="mt-0.5 truncate text-xs text-muted">
                        {meeting.customer} · {meeting.platform}
                      </p>
                    </div>
                    <span className="whitespace-nowrap text-xs font-medium text-info-fg">
                      {formatDate(meeting.date, { day: "numeric", month: "short" })},{" "}
                      {meeting.time}
                    </span>
                  </Link>
                ))
              ) : (
                <p className="py-4 text-center text-xs text-muted">
                  No upcoming meetings scheduled.
                </p>
              )}
            </div>
          </div>

          <div className="rounded-2xl border border-border bg-surface p-6">
            <div className="mb-4 flex items-center justify-between">
              <div>
                <h2 className="text-base font-bold">Pending Tasks</h2>
                <p className="mt-0.5 text-xs text-muted">Check off items directly</p>
              </div>
              <Link
                href="/tasks"
                className="text-xs font-semibold text-accent hover:underline"
              >
                View all →
              </Link>
            </div>

            <div>
              {pendingTasks.length > 0 ? (
                pendingTasks.map((task) => {
                  const done = task.status === "Completed";
                  return (
                    <label
                      key={task.id}
                      className="flex cursor-pointer items-center justify-between gap-3 border-b border-border/60 py-3 last:border-b-0"
                    >
                      <span className="flex min-w-0 items-center gap-3">
                        <input
                          type="checkbox"
                          checked={done}
                          onChange={() => toggleTask(task.id, done)}
                          className="h-4 w-4 shrink-0 rounded accent-[var(--accent)]"
                        />
                        <span
                          className={cn(
                            "truncate text-sm",
                            done ? "text-muted line-through" : "text-foreground"
                          )}
                        >
                          {task.title}
                        </span>
                      </span>
                      <StatusBadge
                        label={task.priority}
                        tone={
                          task.priority === "Urgent"
                            ? "danger"
                            : task.priority === "High"
                            ? "warning"
                            : task.priority === "Medium"
                            ? "info"
                            : "neutral"
                        }
                      />
                    </label>
                  );
                })
              ) : (
                <p className="py-4 text-center text-xs text-muted">
                  All tasks are completed.
                </p>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Bottom: Recent Invoices + Quick Actions */}
      <div className="grid grid-cols-1 gap-5 xl:grid-cols-3">
        <div className="rounded-2xl border border-border bg-surface p-6 xl:col-span-2">
          <div className="mb-5 flex items-center justify-between">
            <div>
              <h2 className="text-base font-bold">Recent Invoices</h2>
              <p className="mt-1 text-xs text-muted">
                Including applied payments and remaining balance
              </p>
            </div>
            <Link
              href="/invoices"
              className="text-xs font-semibold text-accent hover:underline"
            >
              View all →
            </Link>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full min-w-[560px] text-left">
              <thead>
                <tr className="border-b border-border text-[11px] text-muted">
                  <th className="pb-3 font-medium">INVOICE</th>
                  <th className="pb-3 font-medium">CUSTOMER</th>
                  <th className="pb-3 font-medium">TOTAL</th>
                  <th className="pb-3 font-medium">BALANCE</th>
                  <th className="pb-3 font-medium">STATUS</th>
                </tr>
              </thead>
              <tbody className="text-sm">
                {recentInvoices.length > 0 ? (
                  recentInvoices.map((inv) => (
                    <tr
                      key={inv.id}
                      className="border-b border-border/60 last:border-b-0"
                    >
                      <td className="py-3.5 font-semibold text-accent">
                        {inv.invoiceNo}
                      </td>
                      <td className="whitespace-nowrap py-3.5 font-medium">
                        {inv.customer}
                      </td>
                      <td className="py-3.5 text-muted">
                        {formatCurrency(inv.totalAmount)}
                      </td>
                      <td className="py-3.5 font-medium">
                        {formatCurrency(inv.outstandingAmount)}
                      </td>
                      <td className="py-3.5">
                        <StatusBadge
                          label={inv.effectiveStatus}
                          tone={statusTone(inv.effectiveStatus)}
                        />
                      </td>
                    </tr>
                  ))
                ) : (
                  <tr>
                    <td colSpan={5} className="py-8 text-center text-sm text-muted">
                      No invoices recorded yet.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>

        {/* G. Quick Actions Card */}
        <div className="flex flex-col justify-between rounded-2xl border border-border bg-surface p-6">
          <div>
            <h2 className="text-base font-bold">Quick Actions</h2>
            <p className="mt-1 text-xs text-muted">
              Jump directly to create or record items
            </p>
            <div className="mt-5 grid grid-cols-1 gap-2.5">
              {QUICK_ACTIONS.map((action) => {
                const Icon = action.icon;
                return (
                  <Link
                    key={action.href}
                    href={action.href}
                    className="flex items-center justify-between rounded-xl border border-border bg-surface-subtle px-4 py-3 text-sm font-medium text-foreground transition hover:border-accent/40 hover:bg-accent-soft hover:text-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    <span className="flex items-center gap-3">
                      <Icon className="h-4 w-4 text-accent" />
                      <span>{action.label}</span>
                    </span>
                    <span aria-hidden="true" className="text-xs text-muted">
                      →
                    </span>
                  </Link>
                );
              })}
            </div>
          </div>

          <div className="mt-5 flex items-center gap-3 rounded-xl border border-accent-soft-border bg-accent-soft p-3.5">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-surface text-accent shadow-xs">
              <SparklesIcon className="h-4 w-4" />
            </div>
            <div>
              <p className="text-xs font-semibold">BuzzFlow AI</p>
              <p className="text-[11px] text-muted">
                Assistant workflow coming soon.
              </p>
            </div>
          </div>
        </div>
      </div>

      <p className="mt-9 pb-4 text-center text-xs text-muted-subtle">
        © 2026 BuzzFlow. Business management, made simpler.
      </p>
    </div>
  );
}
