"use client";

import { EmptyState } from "@/components/shared/empty-state";
import {
  ArrowUpRightIcon,
  CheckIcon,
  ClockIcon,
  SettingsIcon,
  SparklesIcon,
  ZapIcon,
} from "@/components/shared/icons";
import { Modal } from "@/components/shared/modal";
import { PageHeader } from "@/components/shared/page-header";
import { StatCard } from "@/components/shared/stat-card";
import { StatusBadge } from "@/components/shared/status-badge";
import { cn } from "@/lib/formatters";
import { useAutomation } from "../hooks/use-automation";
import { AUTOMATION_CATEGORIES } from "../services";
import type {
  Automation,
  AutomationActivity,
  AutomationCategoryFilter,
  AutomationSettings,
  AutomationTab,
} from "../types";

const AUTOMATION_TABS: AutomationTab[] = [
  "Overview",
  "My Automations",
  "Settings",
  "Activity",
];

const NOTIFICATION_SETTINGS: Array<{
  key: keyof AutomationSettings;
  title: string;
  description: string;
}> = [
  {
    key: "emailNotifications",
    title: "Email Notifications",
    description: "Receive automation updates through email.",
  },
  {
    key: "failureAlerts",
    title: "Automation Failure Alerts",
    description: "Get notified when an automation fails.",
  },
  {
    key: "weeklySummary",
    title: "Weekly Business Summary",
    description: "Receive your weekly business report.",
  },
  {
    key: "executionNotifications",
    title: "Execution Notifications",
    description: "Receive a notification after every automation.",
  },
];

export function AutomationView() {
  const {
    automations,
    activity,
    activeTab,
    setActiveTab,
    activeCategory,
    setActiveCategory,
    search,
    setSearch,
    selectedAutomation,
    openAutomation,
    closeAutomation,
    settings,
    toggleSetting,
    enabledCount,
    disabledCount,
    totalExecutions,
    filteredAutomations,
    toggleAutomation,
  } = useAutomation();

  const healthPercent =
    automations.length === 0
      ? 0
      : Math.round((enabledCount / automations.length) * 100);

  return (
    <div className="mx-auto max-w-[1500px] space-y-7 p-5 md:p-9">
      <PageHeader
        eyebrow="Workflow Automation"
        title="Automation Center"
        subtitle="Manage ready-made automations for customers, invoices, meetings, payments and tasks."
        action={
          <div className="flex items-center gap-2.5">
            <span className="hidden items-center gap-2 rounded-full border border-success-border bg-success-bg px-3 py-1.5 text-xs font-semibold text-success-fg sm:inline-flex">
              <span
                className="h-2 w-2 rounded-full bg-success-fg"
                aria-hidden="true"
              />
              Automation Hub
            </span>
            <button
              type="button"
              onClick={() => setActiveTab("Settings")}
              aria-label="Automation settings"
              title="Automation settings"
              className="flex h-10 w-10 items-center justify-center rounded-xl border border-border bg-surface text-muted transition hover:border-border-strong hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <SettingsIcon className="h-[18px] w-[18px]" />
            </button>
          </div>
        }
      />

      {/* Hero Banner */}
      <section className="relative overflow-hidden rounded-3xl border border-accent-soft-border bg-gradient-to-br from-[#211747] via-[#151934] to-[#10203B] p-6 text-white md:p-9">
        <div
          className="pointer-events-none absolute -right-16 -top-24 h-72 w-72 rounded-full border border-white/10"
          aria-hidden="true"
        />
        <div
          className="pointer-events-none absolute -right-4 -top-12 h-52 w-52 rounded-full border border-white/10"
          aria-hidden="true"
        />
        <div
          className="pointer-events-none absolute bottom-0 right-32 h-36 w-36 rounded-full bg-blue-500/20 blur-3xl"
          aria-hidden="true"
        />

        <div className="relative z-10 max-w-2xl">
          <div className="mb-4 inline-flex items-center gap-2 rounded-full border border-violet-300/30 bg-violet-400/15 px-3 py-1.5 text-xs font-medium text-violet-200">
            <SparklesIcon className="h-3.5 w-3.5" />
            <span>SMART BUSINESS AUTOMATION</span>
          </div>

          <h2 className="text-3xl font-bold leading-tight tracking-tight md:text-4xl">
            Let BuzzFlow handle
            <br />
            the repetitive work.
          </h2>

          <p className="mt-4 max-w-xl text-sm leading-6 text-slate-300 md:text-base">
            Your business, running smarter. Manage ready-made automations for
            customers, invoices, meetings, payments and everyday operations from
            one place.
          </p>

          <button
            type="button"
            onClick={() => setActiveTab("My Automations")}
            className="mt-6 rounded-xl bg-white px-5 py-3 text-sm font-bold text-[#17132B] shadow-lg transition hover:-translate-y-0.5 hover:bg-violet-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/80"
          >
            Explore Automations →
          </button>
        </div>

        <div
          className="pointer-events-none absolute bottom-7 right-12 hidden text-[100px] leading-none text-white/15 lg:block"
          aria-hidden="true"
        >
          <ZapIcon className="h-28 w-28" />
        </div>
      </section>

      {/* Summary Stats */}
      <section className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard
          label="Available Automations"
          value={automations.length}
          helper="Ready-made features"
          icon={ZapIcon}
          iconTone="accent"
        />
        <StatCard
          label="Enabled Automations"
          value={enabledCount}
          helper="Currently switched on"
          helperTone="success"
          icon={CheckIcon}
          iconTone="success"
        />
        <StatCard
          label="Recorded Executions"
          value={totalExecutions.toLocaleString("en-IN")}
          helper="Illustrative sample data"
          helperTone="info"
          icon={ArrowUpRightIcon}
          iconTone="info"
        />
        <StatCard
          label="Disabled Automations"
          value={disabledCount}
          helper="Currently switched off"
          helperTone="warning"
          icon={ClockIcon}
          iconTone="warning"
        />
      </section>

      {/* Tabs */}
      <div
        role="tablist"
        aria-label="Automation Center sections"
        className="flex gap-2 overflow-x-auto border-b border-border pb-3"
      >
        {AUTOMATION_TABS.map((tab) => {
          const isActive = activeTab === tab;
          return (
            <button
              key={tab}
              type="button"
              role="tab"
              aria-selected={isActive}
              onClick={() => setActiveTab(tab)}
              className={cn(
                "whitespace-nowrap rounded-xl px-4 py-2.5 text-sm font-medium transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                isActive
                  ? "border border-accent-soft-border bg-accent-soft text-accent"
                  : "border border-transparent text-muted hover:bg-surface-muted hover:text-foreground"
              )}
            >
              {tab}
            </button>
          );
        })}
      </div>

      {/* Overview Tab */}
      {activeTab === "Overview" && (
        <div className="space-y-7">
          <section>
            <div className="mb-4 flex items-center justify-between gap-4">
              <div>
                <h2 className="text-xl font-bold">Your Automations</h2>
                <p className="mt-1 text-sm text-muted">
                  Ready-made features designed to simplify your work.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setActiveTab("My Automations")}
                className="shrink-0 text-sm font-semibold text-accent hover:underline"
              >
                View all →
              </button>
            </div>

            <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
              {automations.slice(0, 6).map((automation) => (
                <AutomationCard
                  key={automation.id}
                  automation={automation}
                  onToggle={toggleAutomation}
                  onOpen={openAutomation}
                />
              ))}
            </div>
          </section>

          <div className="grid gap-5 xl:grid-cols-3">
            <section className="rounded-2xl border border-border bg-surface p-5 xl:col-span-2">
              <div className="mb-5 flex items-center justify-between gap-4">
                <div>
                  <h2 className="font-bold">Recent Activity</h2>
                  <p className="mt-1 text-xs text-muted">
                    Latest automation events
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setActiveTab("Activity")}
                  className="text-xs font-semibold text-accent hover:underline"
                >
                  View history →
                </button>
              </div>

              <ActivityPreviewList activity={activity.slice(0, 4)} />
            </section>

            <section className="rounded-2xl border border-border bg-surface p-5">
              <h2 className="font-bold">Automation Health</h2>
              <p className="mt-1 text-xs text-muted">
                Your automation configuration
              </p>

              <div className="my-7 flex items-center justify-center">
                <div className="flex h-36 w-36 flex-col items-center justify-center rounded-full border-[10px] border-accent-soft-border bg-accent-soft">
                  <span className="text-3xl font-bold text-foreground">
                    {enabledCount}/{automations.length}
                  </span>
                  <span className="mt-1 text-xs text-muted">Enabled</span>
                </div>
              </div>

              <div className="space-y-4">
                <div>
                  <div className="mb-2 flex justify-between text-xs">
                    <span className="text-muted">Enabled</span>
                    <span className="font-semibold text-success-fg">
                      {enabledCount}
                    </span>
                  </div>
                  <div className="h-2 overflow-hidden rounded-full bg-surface-muted">
                    <div
                      className="h-full rounded-full bg-accent transition-all duration-300"
                      style={{ width: `${healthPercent}%` }}
                    />
                  </div>
                </div>

                <div className="flex justify-between text-xs">
                  <span className="text-muted">Disabled</span>
                  <span className="font-semibold text-foreground">
                    {disabledCount}
                  </span>
                </div>
              </div>

              <button
                type="button"
                onClick={() => setActiveTab("Settings")}
                className="mt-6 w-full rounded-xl border border-border py-2.5 text-sm font-medium text-foreground transition hover:bg-surface-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                Manage Preferences
              </button>
            </section>
          </div>
        </div>
      )}

      {/* My Automations Tab */}
      {activeTab === "My Automations" && (
        <section className="space-y-5">
          <div>
            <h2 className="text-2xl font-bold">My Automations</h2>
            <p className="mt-1.5 text-sm text-muted">
              Control the smart features available in your workspace.
            </p>
          </div>

          <div className="flex flex-col gap-3 lg:flex-row">
            <input
              type="search"
              aria-label="Search automations"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder="Search automations..."
              className="flex-1 rounded-xl border border-border bg-surface px-4 py-3 text-sm text-foreground outline-none transition placeholder:text-muted-subtle focus:border-accent"
            />

            <select
              aria-label="Filter automations by category"
              value={activeCategory}
              onChange={(event) =>
                setActiveCategory(event.target.value as AutomationCategoryFilter)
              }
              className="rounded-xl border border-border bg-surface px-4 py-3 text-sm text-foreground outline-none transition focus:border-accent"
            >
              {AUTOMATION_CATEGORIES.map((category) => (
                <option key={category} value={category}>
                  {category}
                </option>
              ))}
            </select>
          </div>

          {filteredAutomations.length > 0 ? (
            <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
              {filteredAutomations.map((automation) => (
                <AutomationCard
                  key={automation.id}
                  automation={automation}
                  onToggle={toggleAutomation}
                  onOpen={openAutomation}
                />
              ))}
            </div>
          ) : (
            <EmptyState
              message="No automations found. Try another search or category."
              bordered
            />
          )}
        </section>
      )}

      {/* Settings Tab */}
      {activeTab === "Settings" && (
        <section className="max-w-3xl space-y-5">
          <div>
            <h2 className="text-2xl font-bold">Automation Preferences</h2>
            <p className="mt-1.5 text-sm text-muted">
              Choose how BuzzFlow should keep you informed.
            </p>
          </div>

          <div className="rounded-2xl border border-border bg-surface p-5">
            <h3 className="font-semibold">Notification Preferences</h3>
            <p className="mt-1 text-xs text-muted">
              Manage the notifications you want to receive.
            </p>

            <div className="mt-5 space-y-5">
              {NOTIFICATION_SETTINGS.map((setting) => {
                const checked = settings[setting.key];
                return (
                  <div
                    key={setting.key}
                    className="flex items-center justify-between gap-4 border-b border-border pb-5 last:border-0 last:pb-0"
                  >
                    <div>
                      <p className="text-sm font-medium">{setting.title}</p>
                      <p className="mt-1 text-xs text-muted">
                        {setting.description}
                      </p>
                    </div>

                    <Switch
                      checked={checked}
                      label={setting.title}
                      onToggle={() => toggleSetting(setting.key)}
                    />
                  </div>
                );
              })}
            </div>
          </div>

          <div className="rounded-2xl border border-accent-soft-border bg-accent-soft p-5">
            <div className="flex items-center gap-3">
              <span className="text-2xl" aria-hidden="true">
                🔐
              </span>
              <div>
                <h3 className="font-semibold text-foreground">
                  Workspace Protection
                </h3>
                <p className="mt-1 text-xs text-muted">
                  Automation settings will be saved separately for each business
                  workspace when backend integration is added.
                </p>
              </div>
            </div>
          </div>
        </section>
      )}

      {/* Activity Tab */}
      {activeTab === "Activity" && (
        <section className="space-y-5">
          <div>
            <h2 className="text-2xl font-bold">Automation Activity</h2>
            <p className="mt-1.5 text-sm text-muted">
              Review recent automation events and their results.
            </p>
          </div>

          <div className="overflow-hidden rounded-2xl border border-border bg-surface">
            <div className="overflow-x-auto">
              <table className="w-full min-w-[540px] text-left">
                <thead>
                  <tr className="border-b border-border bg-surface-subtle text-[11px] font-semibold uppercase tracking-wider text-muted">
                    <th className="px-5 py-4">Automation</th>
                    <th className="px-5 py-4">Time</th>
                    <th className="px-5 py-4">Status</th>
                  </tr>
                </thead>
                <tbody>
                  {activity.map((item) => (
                    <tr
                      key={item.id}
                      className="border-b border-border/70 last:border-0"
                    >
                      <td className="px-5 py-4">
                        <div className="flex items-center gap-3">
                          <span
                            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-surface-muted text-lg"
                            aria-hidden="true"
                          >
                            {item.icon}
                          </span>
                          <div className="min-w-0">
                            <p className="truncate text-sm font-medium">
                              {item.name}
                            </p>
                            <p className="mt-0.5 truncate text-xs text-muted">
                              {item.detail}
                            </p>
                          </div>
                        </div>
                      </td>
                      <td className="whitespace-nowrap px-5 py-4 text-xs text-muted">
                        {item.time}
                      </td>
                      <td className="px-5 py-4">
                        <StatusBadge
                          label={item.status}
                          tone={item.status === "Success" ? "success" : "warning"}
                          bordered
                        />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          <p className="text-xs text-muted-subtle">
            Sample activity shown for interface preview. Live execution history
            will be connected to the backend.
          </p>
        </section>
      )}

      {/* Automation Details Modal */}
      <Modal
        open={selectedAutomation !== null}
        onClose={closeAutomation}
        eyebrow={selectedAutomation?.category}
        title={selectedAutomation?.name ?? "Automation details"}
        subtitle={selectedAutomation?.description}
      >
        {selectedAutomation && (
          <div className="space-y-5">
            <div className="flex items-center gap-3">
              <div
                className={cn(
                  "flex h-12 w-12 items-center justify-center rounded-2xl bg-gradient-to-br text-xl text-white shadow-sm",
                  selectedAutomation.color
                )}
                aria-hidden="true"
              >
                {selectedAutomation.icon}
              </div>
              <StatusBadge
                label={selectedAutomation.enabled ? "Enabled" : "Disabled"}
                tone={selectedAutomation.enabled ? "success" : "neutral"}
                bordered
              />
            </div>

            <div className="space-y-3 rounded-2xl border border-border bg-surface-subtle p-4 text-sm">
              <div>
                <p className="text-xs text-muted">Automation trigger</p>
                <p className="mt-1 font-medium">{selectedAutomation.trigger}</p>
              </div>
              <div className="border-t border-border pt-3">
                <p className="text-xs text-muted">Category</p>
                <p className="mt-1 font-medium">
                  {selectedAutomation.category}
                </p>
              </div>
              <div className="border-t border-border pt-3">
                <p className="text-xs text-muted">Recorded executions</p>
                <p className="mt-1 font-medium">
                  {selectedAutomation.executions.toLocaleString("en-IN")}
                </p>
              </div>
              <div className="border-t border-border pt-3">
                <p className="text-xs text-muted">Last recorded run</p>
                <p className="mt-1 font-medium">{selectedAutomation.lastRun}</p>
              </div>
            </div>

            <div className="flex items-center justify-end gap-3">
              <button
                type="button"
                onClick={closeAutomation}
                className="rounded-xl border border-border px-4 py-2.5 text-sm font-semibold text-foreground transition hover:bg-surface-muted"
              >
                Close
              </button>
              <button
                type="button"
                onClick={() => toggleAutomation(selectedAutomation.id)}
                className="rounded-xl bg-accent px-5 py-2.5 text-sm font-semibold text-accent-foreground transition hover:bg-accent-hover"
              >
                {selectedAutomation.enabled
                  ? "Disable Automation"
                  : "Enable Automation"}
              </button>
            </div>

            <p className="text-xs text-muted-subtle">
              These controls currently preview the interface. Actual workflow
              activation will be connected to the backend and Activepieces.
            </p>
          </div>
        )}
      </Modal>
    </div>
  );
}

function Switch({
  checked,
  label,
  onToggle,
}: {
  checked: boolean;
  label: string;
  onToggle: () => void;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-label={label}
      aria-checked={checked}
      onClick={onToggle}
      className={cn(
        "relative h-7 w-12 shrink-0 rounded-full transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
        checked ? "bg-accent" : "bg-border-strong"
      )}
    >
      <span
        className={cn(
          "absolute top-1 h-5 w-5 rounded-full bg-white shadow-sm transition-all",
          checked ? "left-6" : "left-1"
        )}
      />
    </button>
  );
}

function AutomationCard({
  automation,
  onToggle,
  onOpen,
}: {
  automation: Automation;
  onToggle: (id: number) => void;
  onOpen: (automation: Automation) => void;
}) {
  return (
    <div className="group rounded-2xl border border-border bg-surface p-5 transition duration-200 hover:-translate-y-0.5 hover:border-accent/40 hover:shadow-sm">
      <div className="flex items-start justify-between gap-3">
        <div
          className={cn(
            "flex h-12 w-12 items-center justify-center rounded-2xl bg-gradient-to-br text-xl text-white shadow-sm",
            automation.color
          )}
          aria-hidden="true"
        >
          {automation.icon}
        </div>

        <Switch
          checked={automation.enabled}
          label={`Toggle ${automation.name}`}
          onToggle={() => onToggle(automation.id)}
        />
      </div>

      <div className="mt-5 flex items-center gap-2">
        <span className="text-[10px] font-bold uppercase tracking-wider text-accent">
          {automation.category}
        </span>
        <span className="h-1 w-1 rounded-full bg-muted-subtle" aria-hidden="true" />
        <span
          className={cn(
            "text-[10px] font-bold uppercase tracking-wider",
            automation.enabled ? "text-success-fg" : "text-muted"
          )}
        >
          {automation.enabled ? "Enabled" : "Disabled"}
        </span>
      </div>

      <h3 className="mt-2 text-lg font-bold transition group-hover:text-accent">
        {automation.name}
      </h3>

      <p className="mt-2 min-h-[48px] text-sm leading-6 text-muted">
        {automation.description}
      </p>

      <div className="mt-5 flex items-center justify-between border-t border-border pt-4">
        <div>
          <p className="text-[10px] text-muted-subtle">Recorded runs</p>
          <p className="mt-0.5 text-sm font-semibold">
            {automation.executions.toLocaleString("en-IN")}
          </p>
        </div>

        <button
          type="button"
          onClick={() => onOpen(automation)}
          className="rounded-lg border border-border px-3 py-2 text-xs font-semibold text-foreground transition hover:border-accent/40 hover:bg-accent-soft hover:text-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          View Details →
        </button>
      </div>
    </div>
  );
}

function ActivityPreviewList({
  activity,
}: {
  activity: AutomationActivity[];
}) {
  return (
    <div className="space-y-4">
      {activity.map((item) => (
        <div key={item.id} className="flex items-center gap-3">
          <div
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-surface-muted text-lg"
            aria-hidden="true"
          >
            {item.icon}
          </div>

          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-medium">{item.name}</p>
            <p className="mt-0.5 truncate text-xs text-muted">{item.detail}</p>
          </div>

          <div className="shrink-0 text-right">
            <span
              className={cn(
                "text-[10px] font-semibold",
                item.status === "Success" ? "text-success-fg" : "text-warning-fg"
              )}
            >
              ● {item.status}
            </span>
            <p className="mt-1 text-[10px] text-muted-subtle">{item.time}</p>
          </div>
        </div>
      ))}
    </div>
  );
}
