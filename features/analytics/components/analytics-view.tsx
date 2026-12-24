"use client";

import Link from "next/link";
import { BarChart } from "@/components/shared/bar-chart";
import { DateRangeControl } from "@/components/shared/date-range-control";
import { EmptyState } from "@/components/shared/empty-state";
import {
  AlertTriangleIcon,
  ArrowUpRightIcon,
  CalendarIcon,
  CheckSquareIcon,
  ClockIcon,
  FileTextIcon,
  UsersIcon,
} from "@/components/shared/icons";
import { PageHeader } from "@/components/shared/page-header";
import { StatCard } from "@/components/shared/stat-card";
import { StatusBadge } from "@/components/shared/status-badge";
import { cn, formatCurrency, formatDate } from "@/lib/formatters";
import type { InvoiceStatus } from "@/types";
import { useAnalytics } from "../hooks/use-analytics";

const STATUS_ROWS: Array<{
  key: InvoiceStatus;
  tone: "success" | "info" | "warning" | "danger" | "neutral";
  barClass: string;
}> = [
  { key: "Paid", tone: "success", barClass: "bg-success-fg" },
  { key: "Partially Paid", tone: "info", barClass: "bg-info-fg" },
  { key: "Pending", tone: "warning", barClass: "bg-warning-fg" },
  { key: "Overdue", tone: "danger", barClass: "bg-danger-fg" },
  { key: "Draft", tone: "neutral", barClass: "bg-muted-subtle" },
];

export function AnalyticsView() {
  const { range, setRange, snapshot, overdueInvoices, referenceDateIso } =
    useAnalytics();

  const totalFinancial =
    snapshot.invoices.paidAmountApplied + snapshot.invoices.outstandingBalance;
  const paidShare =
    totalFinancial > 0
      ? Math.round((snapshot.invoices.paidAmountApplied / totalFinancial) * 100)
      : 0;
  const activeCustomerShare =
    snapshot.customers.totalCustomers > 0
      ? Math.round(
          (snapshot.customers.activeCustomers / snapshot.customers.totalCustomers) * 100
        )
      : 0;

  return (
    <div className="mx-auto max-w-[1500px] p-5 md:p-9">
      <PageHeader
        eyebrow="Business Intelligence"
        title="Analytics"
        subtitle={`Metrics computed directly from workspace records · ${snapshot.range.startIso} to ${snapshot.range.endIso} (as of ${referenceDateIso}).`}
        action={<DateRangeControl value={range} onChange={setRange} />}
      />

      {/* 1. Financial Analytics */}
      <section className="mb-8">
        <div className="mb-4 flex items-center justify-between">
          <h2 className="text-lg font-bold">Financial Analytics</h2>
          <Link href="/payments" className="text-xs font-semibold text-accent hover:underline">
            View payments →
          </Link>
        </div>

        <div className="mb-5 grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
          <StatCard
            label={`Collected (${snapshot.range.label})`}
            value={formatCurrency(snapshot.collectedInRange)}
            helper={`${formatCurrency(snapshot.allTimeCollected)} all-time collected`}
            helperTone="success"
            icon={ArrowUpRightIcon}
            iconTone="success"
            href="/payments"
          />
          <StatCard
            label="Outstanding Balance"
            value={formatCurrency(snapshot.invoices.outstandingBalance)}
            helper={`${snapshot.invoices.activeInvoicesCount} active invoice${snapshot.invoices.activeInvoicesCount === 1 ? "" : "s"}`}
            helperTone="warning"
            icon={ClockIcon}
            iconTone="warning"
            href="/invoices"
          />
          <StatCard
            label="Overdue Balance"
            value={formatCurrency(snapshot.invoices.overdueBalance)}
            helper={`${snapshot.invoices.overdueCount} overdue invoice${snapshot.invoices.overdueCount === 1 ? "" : "s"}`}
            helperTone="danger"
            icon={AlertTriangleIcon}
            iconTone="danger"
            href="/invoices"
          />
          <StatCard
            label="Avg. Invoice Value"
            value={formatCurrency(snapshot.invoices.averageInvoiceValue)}
            helper={`Avg. payment: ${formatCurrency(snapshot.averageCollectedPayment)}`}
            helperTone="accent"
            icon={FileTextIcon}
            iconTone="accent"
          />
        </div>

        <div className="grid grid-cols-1 gap-5 xl:grid-cols-2">
          <div className="min-w-0 rounded-2xl border border-border bg-surface p-6">
            <h3 className="text-base font-bold">Payment Collection Trend</h3>
            <p className="mb-5 mt-1 text-xs text-muted">
              Paid payments grouped by payment date ({snapshot.range.label})
            </p>
            <BarChart
              points={snapshot.revenueSeries.points}
              valueMode="currency"
              ariaLabel={`Payment collection trend for ${snapshot.range.label}`}
              emptyMessage={`No collected payments in the ${snapshot.range.label.toLowerCase()}.`}
            />
          </div>

          <div className="min-w-0 rounded-2xl border border-border bg-surface p-6">
            <h3 className="text-base font-bold">Invoice Creation Trend</h3>
            <p className="mb-5 mt-1 text-xs text-muted">
              Non-draft invoices grouped by issue date ({snapshot.range.label})
            </p>
            <BarChart
              points={snapshot.invoiceCreationSeries.points}
              valueMode="count"
              barClassName="bg-info-fg"
              barHoverClassName="hover:opacity-80"
              ariaLabel={`Invoice creation trend for ${snapshot.range.label}`}
              emptyMessage={`No invoices issued in the ${snapshot.range.label.toLowerCase()}.`}
            />
          </div>
        </div>
      </section>

      {/* 2. Invoice Analytics */}
      <section className="mb-8">
        <div className="mb-4 flex items-center justify-between">
          <h2 className="text-lg font-bold">Invoice Analytics</h2>
          <Link href="/invoices" className="text-xs font-semibold text-accent hover:underline">
            Manage invoices →
          </Link>
        </div>

        <div className="grid grid-cols-1 gap-5 xl:grid-cols-3">
          {/* Status counts */}
          <div className="rounded-2xl border border-border bg-surface p-6">
            <h3 className="text-base font-bold">Status Distribution</h3>
            <p className="mb-5 mt-1 text-xs text-muted">
              All {snapshot.invoices.totalInvoices} invoices reconciled with Paid records
            </p>
            <div className="space-y-4">
              {STATUS_ROWS.map((row) => {
                const count = snapshot.invoices.statusCounts[row.key];
                const pct =
                  snapshot.invoices.totalInvoices > 0
                    ? Math.round((count / snapshot.invoices.totalInvoices) * 100)
                    : 0;
                return (
                  <div key={row.key}>
                    <div className="mb-1.5 flex items-center justify-between text-xs">
                      <StatusBadge label={row.key} tone={row.tone} />
                      <span className="font-semibold">
                        {count} <span className="font-normal text-muted">({pct}%)</span>
                      </span>
                    </div>
                    <div className="h-2 overflow-hidden rounded-full bg-surface-muted">
                      <div
                        className={cn("h-full rounded-full", row.barClass)}
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Paid vs Unpaid + Overdue Table */}
          <div className="space-y-5 xl:col-span-2">
            <div className="rounded-2xl border border-border bg-surface p-6">
              <h3 className="text-base font-bold">Paid vs. Unpaid Balance</h3>
              <p className="mb-4 mt-1 text-xs text-muted">
                Active (non-draft) billed total: {formatCurrency(totalFinancial)}
              </p>
              <div className="flex h-4 overflow-hidden rounded-full bg-surface-muted">
                <div
                  className="bg-success-fg transition-all"
                  style={{ width: `${paidShare}%` }}
                  title={`Paid: ${formatCurrency(snapshot.invoices.paidAmountApplied)}`}
                />
                <div
                  className="bg-warning-fg transition-all"
                  style={{ width: `${totalFinancial > 0 ? 100 - paidShare : 0}%` }}
                  title={`Unpaid: ${formatCurrency(snapshot.invoices.outstandingBalance)}`}
                />
              </div>
              <div className="mt-4 grid grid-cols-1 gap-4 text-sm sm:grid-cols-2">
                <div className="rounded-xl bg-success-bg/70 p-3.5">
                  <p className="text-xs font-medium text-success-fg">Applied Paid</p>
                  <p className="mt-1 text-lg font-bold text-foreground">
                    {formatCurrency(snapshot.invoices.paidAmountApplied)} ({paidShare}%)
                  </p>
                </div>
                <div className="rounded-xl bg-warning-bg/70 p-3.5">
                  <p className="text-xs font-medium text-warning-fg">Outstanding Unpaid</p>
                  <p className="mt-1 text-lg font-bold text-foreground">
                    {formatCurrency(snapshot.invoices.outstandingBalance)} (
                    {totalFinancial > 0 ? 100 - paidShare : 0}%)
                  </p>
                </div>
              </div>
            </div>

            <div className="overflow-hidden rounded-2xl border border-border bg-surface">
              <div className="border-b border-border p-5">
                <h3 className="text-base font-bold">Overdue Invoice Analysis</h3>
                <p className="mt-0.5 text-xs text-muted">
                  Invoices past due date with remaining unpaid balance
                </p>
              </div>
              {overdueInvoices.length > 0 ? (
                <div className="overflow-x-auto">
                  <table className="w-full min-w-[520px] text-left text-sm">
                    <thead className="bg-surface-subtle text-[11px] text-muted">
                      <tr>
                        <th className="px-5 py-3 font-semibold">INVOICE</th>
                        <th className="px-5 py-3 font-semibold">CUSTOMER</th>
                        <th className="px-5 py-3 font-semibold">DUE DATE</th>
                        <th className="px-5 py-3 font-semibold">REMAINING</th>
                      </tr>
                    </thead>
                    <tbody>
                      {overdueInvoices.map((inv) => (
                        <tr key={inv.id} className="border-t border-border/60">
                          <td className="px-5 py-3.5 font-semibold text-danger-fg">
                            {inv.invoiceNo}
                          </td>
                          <td className="px-5 py-3.5 font-medium">{inv.customer}</td>
                          <td className="px-5 py-3.5 text-muted">
                            {formatDate(inv.dueDate)}
                          </td>
                          <td className="px-5 py-3.5 font-semibold">
                            {formatCurrency(inv.outstandingAmount)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : (
                <EmptyState message="No overdue invoices right now." />
              )}
            </div>
          </div>
        </div>
      </section>

      {/* 3. Customer Analytics */}
      <section className="mb-8">
        <div className="mb-4 flex items-center justify-between">
          <h2 className="text-lg font-bold">Customer Analytics</h2>
          <Link href="/customers" className="text-xs font-semibold text-accent hover:underline">
            View customers →
          </Link>
        </div>

        <div className="grid grid-cols-1 gap-5 xl:grid-cols-3">
          <div className="rounded-2xl border border-border bg-surface p-6">
            <div className="mb-4 flex items-center gap-3">
              <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-info-bg text-info-fg">
                <UsersIcon className="h-5 w-5" />
              </div>
              <div>
                <p className="text-xs text-muted">Total Customers</p>
                <p className="text-2xl font-bold">{snapshot.customers.totalCustomers}</p>
              </div>
            </div>

            <div className="mb-2 flex justify-between text-xs">
              <span className="text-success-fg font-medium">
                Active: {snapshot.customers.activeCustomers} ({activeCustomerShare}%)
              </span>
              <span className="text-warning-fg font-medium">
                Inactive: {snapshot.customers.inactiveCustomers}
              </span>
            </div>
            <div className="flex h-3 overflow-hidden rounded-full bg-surface-muted">
              <div
                className="bg-success-fg transition-all"
                style={{ width: `${activeCustomerShare}%` }}
              />
              <div
                className="bg-warning-fg transition-all"
                style={{
                  width: `${
                    snapshot.customers.totalCustomers > 0
                      ? 100 - activeCustomerShare
                      : 0
                  }%`,
                }}
              />
            </div>

            <div className="mt-5 rounded-xl border border-border bg-surface-subtle p-3.5 text-xs">
              <p className="font-semibold text-foreground">
                New in {snapshot.range.label}: {snapshot.customers.newCustomersInRange}
              </p>
              <p className="mt-1 text-muted">
                {snapshot.customers.customersWithCreatedAt ===
                snapshot.customers.totalCustomers
                  ? "Based on customer creation timestamps."
                  : `${snapshot.customers.customersWithCreatedAt} of ${snapshot.customers.totalCustomers} records include creation dates.`}
              </p>
            </div>
          </div>

          <div className="overflow-hidden rounded-2xl border border-border bg-surface xl:col-span-2">
            <div className="border-b border-border p-5">
              <h3 className="text-base font-bold">Highest-Value Customers</h3>
              <p className="mt-0.5 text-xs text-muted">
                Ranked by recorded Paid payments (with invoiced &amp; outstanding totals)
              </p>
            </div>
            {snapshot.customers.topCustomers.length > 0 ? (
              <div className="overflow-x-auto">
                <table className="w-full min-w-[580px] text-left text-sm">
                  <thead className="bg-surface-subtle text-[11px] text-muted">
                    <tr>
                      <th className="px-5 py-3 font-semibold">CUSTOMER</th>
                      <th className="px-5 py-3 font-semibold">INVOICES</th>
                      <th className="px-5 py-3 font-semibold">INVOICED</th>
                      <th className="px-5 py-3 font-semibold">COLLECTED</th>
                      <th className="px-5 py-3 font-semibold">OUTSTANDING</th>
                    </tr>
                  </thead>
                  <tbody>
                    {snapshot.customers.topCustomers.map((customer) => (
                      <tr key={customer.customerId} className="border-t border-border/60">
                        <td className="px-5 py-3.5">
                          <p className="font-semibold">{customer.name}</p>
                          <p className="text-xs text-muted">{customer.company}</p>
                        </td>
                        <td className="px-5 py-3.5 text-muted">{customer.invoiceCount}</td>
                        <td className="px-5 py-3.5 text-muted">
                          {formatCurrency(customer.invoicedAmount)}
                        </td>
                        <td className="px-5 py-3.5 font-semibold text-success-fg">
                          {formatCurrency(customer.collectedAmount)}
                        </td>
                        <td className="px-5 py-3.5 font-medium">
                          {formatCurrency(customer.outstandingAmount)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <EmptyState message="No customer billing records available yet." />
            )}
          </div>
        </div>
      </section>

      {/* 4. Task & Meeting Analytics */}
      <section>
        <div className="mb-4 flex items-center justify-between">
          <h2 className="text-lg font-bold">Task &amp; Meeting Analytics</h2>
          <div className="flex gap-4 text-xs font-semibold">
            <Link href="/tasks" className="text-accent hover:underline">
              Tasks →
            </Link>
            <Link href="/meetings" className="text-accent hover:underline">
              Meetings →
            </Link>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
          <div className="rounded-2xl border border-border bg-surface p-6">
            <div className="mb-4 flex items-center justify-between">
              <div className="flex items-center gap-3">
                <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-accent-soft text-accent">
                  <CheckSquareIcon className="h-5 w-5" />
                </div>
                <div>
                  <h3 className="text-base font-bold">Task Execution</h3>
                  <p className="text-xs text-muted">
                    {snapshot.operations.completedTasks} completed ·{" "}
                    {snapshot.operations.pendingTasks} pending ·{" "}
                    {snapshot.operations.overdueTasks} overdue
                  </p>
                </div>
              </div>
              <span className="text-2xl font-bold text-accent">
                {snapshot.operations.completionRate}%
              </span>
            </div>

            <div className="mb-5 h-2.5 overflow-hidden rounded-full bg-surface-muted">
              <div
                className="h-full rounded-full bg-accent transition-all"
                style={{ width: `${snapshot.operations.completionRate}%` }}
              />
            </div>

            <p className="mb-2 text-xs font-semibold text-muted">
              Open Tasks by Priority
            </p>
            <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
              {(["Urgent", "High", "Medium", "Low"] as const).map((priority) => (
                <div
                  key={priority}
                  className="rounded-xl border border-border bg-surface-subtle p-3 text-center"
                >
                  <p className="text-[11px] text-muted">{priority}</p>
                  <p className="mt-1 text-xl font-bold">
                    {snapshot.operations.priorityCounts[priority]}
                  </p>
                </div>
              ))}
            </div>
          </div>

          <div className="rounded-2xl border border-border bg-surface p-6">
            <div className="mb-5 flex items-center gap-3">
              <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-info-bg text-info-fg">
                <CalendarIcon className="h-5 w-5" />
              </div>
              <div>
                <h3 className="text-base font-bold">Meeting Summary</h3>
                <p className="text-xs text-muted">
                  {snapshot.operations.totalMeetings} total recorded meetings
                </p>
              </div>
            </div>

            <div className="grid grid-cols-3 gap-3">
              <div className="rounded-xl bg-info-bg/70 p-4 text-center">
                <p className="text-xs font-medium text-info-fg">Upcoming</p>
                <p className="mt-1.5 text-2xl font-bold">
                  {snapshot.operations.upcomingMeetings}
                </p>
              </div>
              <div className="rounded-xl bg-success-bg/70 p-4 text-center">
                <p className="text-xs font-medium text-success-fg">Completed</p>
                <p className="mt-1.5 text-2xl font-bold">
                  {snapshot.operations.completedMeetings}
                </p>
              </div>
              <div className="rounded-xl bg-danger-bg/70 p-4 text-center">
                <p className="text-xs font-medium text-danger-fg">Cancelled</p>
                <p className="mt-1.5 text-2xl font-bold">
                  {snapshot.operations.cancelledMeetings}
                </p>
              </div>
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}
