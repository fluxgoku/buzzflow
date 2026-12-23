"use client";

import Link from "next/link";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import {
  ArrowUpRightIcon,
  ChevronDownIcon,
  ClockIcon,
  FileTextIcon,
  PlusIcon,
  SparklesIcon,
  UsersIcon,
} from "@/components/shared/icons";
import { StatCard } from "@/components/shared/stat-card";
import { StatusBadge } from "@/components/shared/status-badge";
import { cn, formatCurrency } from "@/lib/formatters";
import { useDashboard } from "../hooks/use-dashboard";
import type { ChartRange } from "../types";

const QUICK_CREATE_LINKS = [
  { label: "New Customer", href: "/customers" },
  { label: "Create Invoice", href: "/invoices" },
  { label: "Record Payment", href: "/payments" },
  { label: "Schedule Meeting", href: "/meetings" },
  { label: "Create Task", href: "/tasks" },
];

export function DashboardView() {
  const {
    range,
    setRange,
    chart,
    metrics,
    reminders,
    recentInvoices,
    dashboardTasks,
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

  return (
    <div className="mx-auto max-w-[1500px] p-5 md:p-9">
      {/* Greeting & Quick Create */}
      <div className="mb-8 flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div>
          <h1 className="text-2xl font-bold tracking-tight md:text-[28px]">
            Good afternoon, Admin
          </h1>
          <p className="mt-1.5 text-sm text-muted">
            Here&apos;s what&apos;s happening with your business today.
          </p>
        </div>

        <div ref={createMenuRef} className="relative self-start sm:self-auto">
          <button
            type="button"
            onClick={() => setCreateMenuOpen((open) => !open)}
            aria-expanded={createMenuOpen}
            aria-haspopup="menu"
            className="inline-flex items-center gap-2 rounded-xl bg-accent px-5 py-3 text-sm font-semibold text-accent-foreground shadow-sm transition hover:bg-accent-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <PlusIcon className="h-4 w-4" />
            <span>Create new</span>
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
              {QUICK_CREATE_LINKS.map((item) => (
                <Link
                  key={item.href}
                  href={item.href}
                  role="menuitem"
                  onClick={() => setCreateMenuOpen(false)}
                  className="block rounded-xl px-3 py-2.5 text-sm font-medium text-foreground transition hover:bg-surface-muted hover:text-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  {item.label}
                </Link>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Live Workspace Statistics */}
      <div className="mb-7 grid grid-cols-1 gap-5 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard
          label="Total Customers"
          value={metrics.totalCustomers}
          helper={`${metrics.activeCustomers} active`}
          helperTone="success"
          icon={UsersIcon}
          iconTone="info"
        />
        <StatCard
          label="Total Invoices"
          value={metrics.totalInvoices}
          helper={`${metrics.paidInvoiceCount} paid`}
          helperTone="success"
          icon={FileTextIcon}
          iconTone="accent"
        />
        <StatCard
          label="Payments Received"
          value={formatCurrency(metrics.paymentsReceived)}
          helper="Confirmed collections"
          helperTone="success"
          icon={ArrowUpRightIcon}
          iconTone="success"
        />
        <StatCard
          label="Pending & Overdue"
          value={formatCurrency(metrics.pendingPayments)}
          helper={`${metrics.unpaidInvoiceCount} unpaid invoice${metrics.unpaidInvoiceCount === 1 ? "" : "s"}`}
          helperTone="warning"
          icon={ClockIcon}
          iconTone="warning"
        />
      </div>

      {/* Middle section */}
      <div className="mb-7 grid grid-cols-1 gap-5 xl:grid-cols-3">
        {/* Revenue chart */}
        <div className="rounded-2xl border border-border bg-surface p-6 xl:col-span-2">
          <div className="mb-7 flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="text-base font-bold">Business Overview</h3>
              <p className="mt-1 text-xs text-muted">
                Payment collection overview ({chart.label})
              </p>
            </div>

            <label className="sr-only" htmlFor="dashboard-chart-range">
              Select chart timeframe
            </label>
            <select
              id="dashboard-chart-range"
              value={range}
              onChange={(event) => setRange(event.target.value as ChartRange)}
              className="rounded-xl border border-border bg-surface px-3 py-2 text-xs text-foreground outline-none transition focus:border-accent"
            >
              <option value="7d">Last 7 days</option>
              <option value="30d">Last 30 days</option>
              <option value="12m">Last 12 months</option>
            </select>
          </div>

          <div
            role="img"
            aria-label={`Payment collection bar chart for ${chart.label}`}
            className="flex h-[196px] items-end justify-between gap-2 px-1 sm:gap-3"
          >
            {chart.values.map((value, index) => (
              <div
                key={`${range}-${chart.labels[index]}`}
                className="flex h-full flex-1 flex-col items-center justify-end gap-2"
              >
                <div
                  title={`${chart.labels[index]}: ${value}%`}
                  className="w-full max-w-[48px] rounded-t-lg bg-chart-bar transition-all duration-300 hover:bg-chart-bar-hover"
                  style={{ height: `${value}%` }}
                />
                <span className="text-[11px] text-muted">{chart.labels[index]}</span>
              </div>
            ))}
          </div>
        </div>

        {/* Upcoming Reminders (synced with live records) */}
        <div className="rounded-2xl border border-border bg-surface p-6">
          <h3 className="font-bold">Upcoming Reminders</h3>
          <p className="mb-6 mt-1 text-xs text-muted">Derived from your workspace data</p>

          <div className="space-y-4">
            {reminders.length > 0 ? (
              reminders.map((item) => (
                <Link
                  key={item.id}
                  href={item.href}
                  className="-mx-2 flex items-center gap-3 rounded-xl p-2 transition hover:bg-surface-muted"
                >
                  <div
                    className={cn(
                      "flex h-9 w-9 shrink-0 items-center justify-center rounded-xl",
                      item.iconClass
                    )}
                  >
                    <ClockIcon className="h-4 w-4" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-semibold">{item.title}</p>
                    <p className="mt-0.5 truncate text-xs text-muted">{item.detail}</p>
                  </div>
                  <span className="whitespace-nowrap text-[11px] text-muted">
                    {item.time}
                  </span>
                </Link>
              ))
            ) : (
              <p className="py-6 text-center text-xs text-muted">
                No urgent reminders right now.
              </p>
            )}
          </div>
        </div>
      </div>

      {/* Bottom section */}
      <div className="grid grid-cols-1 gap-5 xl:grid-cols-2">
        {/* Recent invoices (synced with /invoices) */}
        <div className="rounded-2xl border border-border bg-surface p-6">
          <div className="mb-6 flex items-center justify-between">
            <div>
              <h3 className="font-bold">Recent Invoices</h3>
              <p className="mt-1 text-xs text-muted">Latest billing activity</p>
            </div>
            <Link
              href="/invoices"
              className="text-xs font-semibold text-accent hover:underline"
            >
              View all →
            </Link>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left">
              <thead>
                <tr className="border-b border-border text-[11px] text-muted">
                  <th className="pb-3 font-medium">CUSTOMER</th>
                  <th className="pb-3 font-medium">AMOUNT</th>
                  <th className="pb-3 font-medium">STATUS</th>
                </tr>
              </thead>
              <tbody className="text-sm">
                {recentInvoices.map((invoice) => (
                  <tr
                    key={invoice.id}
                    className="border-b border-border/60 last:border-b-0"
                  >
                    <td className="whitespace-nowrap py-4 font-medium">
                      {invoice.customer}
                      <span className="ml-2 text-xs font-normal text-muted">
                        {invoice.invoiceNo}
                      </span>
                    </td>
                    <td className="py-4 text-muted">{formatCurrency(invoice.amount)}</td>
                    <td className="py-4">
                      <StatusBadge
                        label={invoice.status}
                        tone={
                          invoice.status === "Paid"
                            ? "success"
                            : invoice.status === "Pending"
                            ? "warning"
                            : "danger"
                        }
                      />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        {/* My Tasks (synced with /tasks) */}
        <div className="rounded-2xl border border-border bg-surface p-6">
          <div className="mb-6 flex items-center justify-between">
            <div>
              <h3 className="font-bold">My Tasks</h3>
              <p className="mt-1 text-xs text-muted">Synced with your task board</p>
            </div>
            <Link
              href="/tasks"
              className="text-xs font-semibold text-accent hover:underline"
            >
              View all →
            </Link>
          </div>

          <div>
            {dashboardTasks.map((task) => {
              const done = task.status === "Completed";
              return (
                <label
                  key={task.id}
                  className="flex cursor-pointer items-center gap-3 border-b border-border/60 py-3.5 last:border-b-0"
                >
                  <input
                    type="checkbox"
                    checked={done}
                    onChange={() => toggleTask(task.id, done)}
                    className="h-4 w-4 rounded accent-[var(--accent)]"
                  />
                  <span
                    className={cn(
                      "text-sm transition",
                      done ? "text-muted line-through" : "text-foreground"
                    )}
                  >
                    {task.title}
                  </span>
                </label>
              );
            })}
          </div>

          <div className="mt-5 flex items-center gap-3 rounded-xl border border-accent-soft-border bg-accent-soft p-4">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-surface text-accent shadow-xs">
              <SparklesIcon className="h-5 w-5" />
            </div>
            <div>
              <p className="text-sm font-semibold">BuzzFlow AI</p>
              <p className="mt-0.5 text-xs text-muted">
                Your business assistant is coming soon.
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
