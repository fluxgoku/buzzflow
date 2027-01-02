"use client";

import { EmptyState } from "@/components/shared/empty-state";
import {
  ArrowUpRightIcon,
  CheckIcon,
  ClockIcon,
  PlusIcon,
  SettingsIcon,
  SparklesIcon,
  ZapIcon,
} from "@/components/shared/icons";
import { Modal } from "@/components/shared/modal";
import { PageHeader } from "@/components/shared/page-header";
import { StatCard } from "@/components/shared/stat-card";
import { StatusBadge } from "@/components/shared/status-badge";
import { cn, formatCurrency } from "@/lib/formatters";
import { useAutomation } from "../hooks/use-automation";
import { AUTOMATION_CATEGORIES, renderReminderPreview } from "../services";
import type {
  Automation,
  AutomationActivity,
  AutomationActivityFilter,
  AutomationCategoryFilter,
  AutomationLiveImpact,
  AutomationTab,
  ReminderTone,
} from "../types";
import { ApprovalsPanel } from "./approvals-panel";
import { BackendWorkflowsPanel } from "./backend-workflows-panel";
import { BackgroundJobsPanel } from "./background-jobs-panel";
import { RecipeBuilderModal } from "./recipe-builder-modal";
import { TemplatesPanel } from "./templates-panel";

const AUTOMATION_TABS: AutomationTab[] = [
  "Overview",
  "Workflows",
  "My Automations",
  "Templates",
  "Approvals",
  "Settings",
  "Activity",
  "Background Jobs",
];

const NOTIFICATION_SETTINGS = [
  {
    key: "emailNotifications" as const,
    title: "Email Notifications",
    description: "Receive automation updates through email.",
  },
  {
    key: "failureAlerts" as const,
    title: "Automation Failure Alerts",
    description: "Get notified when an automation fails.",
  },
  {
    key: "weeklySummary" as const,
    title: "Weekly Business Summary",
    description: "Receive your weekly business report.",
  },
  {
    key: "executionNotifications" as const,
    title: "Execution Notifications",
    description: "Receive a notification after every automation.",
  },
];

const TONE_OPTIONS: ReminderTone[] = ["Friendly", "Professional", "Firm"];

export function AutomationView() {
  const {
    automations,
    templatePacks,
    activity,
    filteredActivity,
    activitySearch,
    setActivitySearch,
    activityFilter,
    setActivityFilter,
    approvals,
    approveItem,
    skipApprovalItem,
    impactById,
    estimatedHoursSaved,
    activeTab,
    setActiveTab,
    activeCategory,
    setActiveCategory,
    search,
    setSearch,
    selectedAutomation,
    openAutomation,
    closeAutomation,
    builderOpen,
    setBuilderOpen,
    createCustomRule,
    settings,
    toggleSetting,
    updateSettingValue,
    setReminderTone,
    enabledCount,
    disabledCount,
    totalExecutions,
    filteredAutomations,
    toggleAutomation,
    runTestAutomation,
    enableTemplatePack,
    sampleInvoicePreview,
  } = useAutomation();

  const healthPercent =
    automations.length === 0
      ? 0
      : Math.round((enabledCount / automations.length) * 100);

  const previewText = renderReminderPreview(settings.reminderTone, {
    customer: sampleInvoicePreview?.customer ?? "Rahul Sharma",
    invoiceNo: sampleInvoicePreview?.invoiceNo ?? "INV-003",
    amount: formatCurrency(sampleInvoicePreview?.amount ?? 12000),
    dueDate: sampleInvoicePreview?.dueDate ?? "2026-11-20",
  });

  return (
    <div className="mx-auto max-w-[1500px] space-y-7 p-5 md:p-9">
      <PageHeader
        eyebrow="Workflow Automation"
        title="Automation Center"
        subtitle="Manage ready-made automations, template packs, approval drafts, and custom WHEN → IF → THEN rules."
        action={
          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              onClick={() => setBuilderOpen(true)}
              className="inline-flex h-10 items-center gap-2 rounded-xl bg-accent px-4 text-sm font-semibold text-accent-foreground shadow-sm transition hover:bg-accent-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <PlusIcon className="h-4 w-4" />
              <span>Create Rule</span>
            </button>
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
          <div className="mb-4 flex flex-wrap items-center gap-2.5">
            <div className="inline-flex items-center gap-2 rounded-full border border-violet-300/30 bg-violet-400/15 px-3 py-1.5 text-xs font-medium text-violet-200">
              <SparklesIcon className="h-3.5 w-3.5" />
              <span>SMART BUSINESS AUTOMATION</span>
            </div>
            <div className="inline-flex items-center gap-1.5 rounded-full border border-emerald-300/30 bg-emerald-400/15 px-3 py-1.5 text-xs font-medium text-emerald-200">
              <ClockIcon className="h-3.5 w-3.5" />
              <span>~{estimatedHoursSaved} hrs saved (est.)</span>
            </div>
          </div>

          <h2 className="text-3xl font-bold leading-tight tracking-tight md:text-4xl">
            Let BuzzFlow handle
            <br />
            the repetitive work.
          </h2>

          <p className="mt-4 max-w-xl text-sm leading-6 text-slate-300 md:text-base">
            Activate one-click packs, preview live workspace impact before
            enabling rules, review drafts in your approval inbox, or build
            custom triggers without code.
          </p>

          <div className="mt-6 flex flex-wrap gap-3">
            <button
              type="button"
              onClick={() => setActiveTab("Templates")}
              className="rounded-xl bg-white px-5 py-3 text-sm font-bold text-[#17132B] shadow-lg transition hover:-translate-y-0.5 hover:bg-violet-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/80"
            >
              Browse Template Packs →
            </button>
            <button
              type="button"
              onClick={() => setActiveTab("Approvals")}
              className="rounded-xl border border-white/20 bg-white/10 px-5 py-3 text-sm font-semibold text-white transition hover:bg-white/20 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/80"
            >
              Approval Inbox ({approvals.length})
            </button>
          </div>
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
          helper="Built-in & custom rules"
          icon={ZapIcon}
          iconTone="accent"
        />
        <StatCard
          label="Enabled Automations"
          value={enabledCount}
          helper={`${disabledCount} currently paused`}
          helperTone="success"
          icon={CheckIcon}
          iconTone="success"
        />
        <StatCard
          label="Recorded Executions"
          value={totalExecutions.toLocaleString("en-IN")}
          helper="Includes test runs"
          helperTone="info"
          icon={ArrowUpRightIcon}
          iconTone="info"
        />
        <StatCard
          label="Awaiting Approval"
          value={approvals.length}
          helper="Live workspace drafts"
          helperTone={approvals.length > 0 ? "warning" : "success"}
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
                "inline-flex items-center gap-2 whitespace-nowrap rounded-xl px-4 py-2.5 text-sm font-medium transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                isActive
                  ? "border border-accent-soft-border bg-accent-soft text-accent"
                  : "border border-transparent text-muted hover:bg-surface-muted hover:text-foreground"
              )}
            >
              <span>{tab}</span>
              {tab === "Approvals" && approvals.length > 0 && (
                <span className="rounded-full bg-warning-bg px-2 py-0.5 text-[10px] font-bold text-warning-fg">
                  {approvals.length}
                </span>
              )}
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
                  Each card previews its live impact against your current workspace data.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setActiveTab("My Automations")}
                className="shrink-0 text-sm font-semibold text-accent hover:underline"
              >
                View all ({automations.length}) →
              </button>
            </div>

            <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
              {automations.slice(0, 6).map((automation) => (
                <AutomationCard
                  key={automation.id}
                  automation={automation}
                  impact={impactById.get(automation.id)}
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
                    Latest automation &amp; test-run events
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
                Your active rule coverage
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
                      {enabledCount} ({healthPercent}%)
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
                  <span className="text-muted">Quiet Hours</span>
                  <span className="font-semibold text-foreground">
                    {settings.quietHoursEnabled
                      ? `${settings.quietHoursStart}–${settings.quietHoursEnd}`
                      : "Off"}
                  </span>
                </div>
                <div className="flex justify-between text-xs">
                  <span className="text-muted">Reminder Tone</span>
                  <span className="font-semibold text-accent">
                    {settings.reminderTone}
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
          <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
            <div>
              <h2 className="text-2xl font-bold">My Automations</h2>
              <p className="mt-1.5 text-sm text-muted">
                Control built-in and custom rules with live workspace dry-run counts.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setBuilderOpen(true)}
              className="self-start rounded-xl bg-accent px-4 py-2.5 text-sm font-semibold text-accent-foreground transition hover:bg-accent-hover sm:self-auto"
            >
              + Create Rule
            </button>
          </div>

          <div className="flex flex-col gap-3 lg:flex-row">
            <input
              type="search"
              aria-label="Search automations"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder="Search automations or triggers..."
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
                  impact={impactById.get(automation.id)}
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

      {/* Templates Tab */}
      {activeTab === "Templates" && (
        <TemplatesPanel
          packs={templatePacks}
          automations={automations}
          onEnablePack={enableTemplatePack}
        />
      )}

      {/* Approvals Tab */}
      {activeTab === "Approvals" && (
        <ApprovalsPanel
          items={approvals}
          onApprove={approveItem}
          onSkip={skipApprovalItem}
        />
      )}

      {/* Settings Tab */}
      {activeTab === "Settings" && (
        <section className="max-w-3xl space-y-5">
          <div>
            <h2 className="text-2xl font-bold">Automation Preferences</h2>
            <p className="mt-1.5 text-sm text-muted">
              Choose how BuzzFlow communicates, when it stays quiet, and what tone reminders use.
            </p>
          </div>

          {/* Reminder Tone Switcher */}
          <div className="rounded-2xl border border-border bg-surface p-5">
            <h3 className="font-semibold">Smart Reminder Tone</h3>
            <p className="mt-1 text-xs text-muted">
              Applies to payment chaser previews and the approval inbox.
            </p>

            <div className="mt-4 inline-flex flex-wrap gap-2 rounded-xl border border-border bg-surface-subtle p-1">
              {TONE_OPTIONS.map((tone) => (
                <button
                  key={tone}
                  type="button"
                  aria-pressed={settings.reminderTone === tone}
                  onClick={() => setReminderTone(tone)}
                  className={cn(
                    "rounded-lg px-4 py-2 text-xs font-semibold transition",
                    settings.reminderTone === tone
                      ? "bg-accent text-accent-foreground shadow-xs"
                      : "text-muted hover:text-foreground"
                  )}
                >
                  {tone}
                </button>
              ))}
            </div>

            <div className="mt-4 rounded-xl border border-accent-soft-border bg-accent-soft p-4">
              <p className="text-[10px] font-bold uppercase tracking-wider text-accent">
                Live Message Preview
              </p>
              <p className="mt-1.5 text-sm leading-6 text-foreground">
                {previewText}
              </p>
            </div>
          </div>

          {/* Quiet Hours */}
          <div className="rounded-2xl border border-border bg-surface p-5">
            <div className="flex items-center justify-between gap-4">
              <div>
                <h3 className="font-semibold">Quiet Hours &amp; Throttling</h3>
                <p className="mt-1 text-xs text-muted">
                  Pause automated client reminders overnight so messages never fire at odd hours.
                </p>
              </div>
              <Switch
                checked={settings.quietHoursEnabled}
                label="Toggle Quiet Hours"
                onToggle={() => toggleSetting("quietHoursEnabled")}
              />
            </div>

            {settings.quietHoursEnabled && (
              <div className="mt-4 grid grid-cols-1 gap-4 border-t border-border pt-4 sm:grid-cols-2">
                <div>
                  <label htmlFor="quiet-start" className="mb-1.5 block text-xs font-semibold">
                    Pause Starting At
                  </label>
                  <input
                    id="quiet-start"
                    type="time"
                    value={settings.quietHoursStart}
                    onChange={(event) =>
                      updateSettingValue("quietHoursStart", event.target.value)
                    }
                    className="w-full rounded-xl border border-border bg-surface-muted/40 px-3 py-2.5 text-sm text-foreground outline-none focus:border-accent"
                  />
                </div>
                <div>
                  <label htmlFor="quiet-end" className="mb-1.5 block text-xs font-semibold">
                    Resume At
                  </label>
                  <input
                    id="quiet-end"
                    type="time"
                    value={settings.quietHoursEnd}
                    onChange={(event) =>
                      updateSettingValue("quietHoursEnd", event.target.value)
                    }
                    className="w-full rounded-xl border border-border bg-surface-muted/40 px-3 py-2.5 text-sm text-foreground outline-none focus:border-accent"
                  />
                </div>
              </div>
            )}
          </div>

          {/* Notifications */}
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
                  workspace when backend &amp; Activepieces integration is added.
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
              Filter live test runs, approvals, template activations, and sample preview events.
            </p>
          </div>

          <div className="flex flex-col gap-3 lg:flex-row">
            <input
              type="search"
              aria-label="Search automation activity"
              value={activitySearch}
              onChange={(event) => setActivitySearch(event.target.value)}
              placeholder="Search activity logs..."
              className="flex-1 rounded-xl border border-border bg-surface px-4 py-3 text-sm text-foreground outline-none transition placeholder:text-muted-subtle focus:border-accent"
            />

            <select
              aria-label="Filter activity by status"
              value={activityFilter}
              onChange={(event) =>
                setActivityFilter(event.target.value as AutomationActivityFilter)
              }
              className="rounded-xl border border-border bg-surface px-4 py-3 text-sm text-foreground outline-none transition focus:border-accent"
            >
              <option value="All">All Statuses</option>
              <option value="Success">Success</option>
              <option value="Pending">Pending</option>
              <option value="Skipped">Skipped</option>
            </select>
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
                  {filteredActivity.map((item) => (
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
                            <p className="flex items-center gap-2 truncate text-sm font-medium">
                              <span>{item.name}</span>
                              {item.isLive && (
                                <span className="rounded bg-accent-soft px-1.5 py-0.5 text-[10px] font-semibold text-accent">
                                  Live
                                </span>
                              )}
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
                          tone={
                            item.status === "Success"
                              ? "success"
                              : item.status === "Pending"
                              ? "warning"
                              : "neutral"
                          }
                          bordered
                        />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {filteredActivity.length === 0 && (
                <EmptyState message="No activity logs match your filter." />
              )}
            </div>
          </div>

          <p className="text-xs text-muted-subtle">
            Live session events are marked &ldquo;Live&rdquo;. Historical workflow execution will connect to FastAPI &amp; Activepieces.
          </p>
        </section>
      )}

      {/* Workflows Tab */}
      {activeTab === "Workflows" && <BackendWorkflowsPanel />}

      {/* Background Jobs Tab */}
      {activeTab === "Background Jobs" && <BackgroundJobsPanel />}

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
            <div className="flex flex-wrap items-center gap-3">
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
              {selectedAutomation.isCustom && (
                <StatusBadge label="Custom Rule" tone="accent" bordered />
              )}
            </div>

            <div className="rounded-xl border border-accent-soft-border bg-accent-soft p-3.5 text-xs">
              <p className="font-bold uppercase tracking-wider text-accent">
                Live Dry-Run Impact Preview
              </p>
              <p className="mt-1 text-sm font-medium text-foreground">
                {impactById.get(selectedAutomation.id)?.summary ??
                  "Ready to inspect workspace records"}
              </p>
            </div>

            <div className="space-y-3 rounded-2xl border border-border bg-surface-subtle p-4 text-sm">
              <div>
                <p className="text-xs text-muted">Automation trigger</p>
                <p className="mt-1 font-medium">{selectedAutomation.trigger}</p>
              </div>
              {selectedAutomation.condition && (
                <div className="border-t border-border pt-3">
                  <p className="text-xs text-muted">Condition</p>
                  <p className="mt-1 font-medium">{selectedAutomation.condition}</p>
                </div>
              )}
              {selectedAutomation.action && (
                <div className="border-t border-border pt-3">
                  <p className="text-xs text-muted">Action</p>
                  <p className="mt-1 font-medium">{selectedAutomation.action}</p>
                </div>
              )}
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

            <div className="flex flex-wrap items-center justify-end gap-2.5">
              <button
                type="button"
                onClick={closeAutomation}
                className="rounded-xl border border-border px-4 py-2.5 text-sm font-semibold text-foreground transition hover:bg-surface-muted"
              >
                Close
              </button>
              <button
                type="button"
                onClick={() => runTestAutomation(selectedAutomation)}
                className="rounded-xl border border-accent-soft-border bg-accent-soft px-4 py-2.5 text-sm font-semibold text-accent transition hover:bg-accent/20"
              >
                Test Run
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
              Test runs simulate execution locally and append to Activity. Live
              workflow activation connects to FastAPI and Activepieces later.
            </p>
          </div>
        )}
      </Modal>

      {/* Custom Recipe Builder Modal */}
      <RecipeBuilderModal
        open={builderOpen}
        onClose={() => setBuilderOpen(false)}
        onCreate={createCustomRule}
      />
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
  impact,
  onToggle,
  onOpen,
}: {
  automation: Automation;
  impact?: AutomationLiveImpact;
  onToggle: (id: number) => void;
  onOpen: (automation: Automation) => void;
}) {
  return (
    <div className="group flex flex-col justify-between rounded-2xl border border-border bg-surface p-5 transition duration-200 hover:-translate-y-0.5 hover:border-accent/40 hover:shadow-sm">
      <div>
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

        <div className="mt-5 flex flex-wrap items-center gap-2">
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
          {automation.isCustom && (
            <span className="rounded bg-accent-soft px-1.5 py-0.5 text-[9px] font-bold uppercase text-accent">
              Custom
            </span>
          )}
        </div>

        <h3 className="mt-2 text-lg font-bold transition group-hover:text-accent">
          {automation.name}
        </h3>

        <p className="mt-2 text-sm leading-6 text-muted">
          {automation.description}
        </p>

        {impact && (
          <div className="mt-3 rounded-lg border border-border bg-surface-subtle px-3 py-2 text-[11px] font-medium text-foreground">
            Impact preview: <span className="text-accent">{impact.summary}</span>
          </div>
        )}
      </div>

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
                item.status === "Success"
                  ? "text-success-fg"
                  : item.status === "Pending"
                  ? "text-warning-fg"
                  : "text-muted"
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
