"use client";

import { useMemo, useState, useSyncExternalStore } from "react";
import { useBuzzFlowData } from "@/components/providers/buzzflow-data-provider";
import { getTodayIsoLocal } from "@/lib/formatters";
import {
  AUTOMATION_TEMPLATE_PACKS,
  CATEGORY_GRADIENTS,
  INITIAL_AUTOMATION_ACTIVITY,
  INITIAL_AUTOMATION_SETTINGS,
  INITIAL_AUTOMATIONS,
  RECIPE_TRIGGERS,
  buildApprovalQueue,
  computeAutomationLiveImpact,
} from "../services";
import type {
  Automation,
  AutomationActivity,
  AutomationActivityFilter,
  AutomationApprovalItem,
  AutomationCategoryFilter,
  AutomationLiveImpact,
  AutomationSettings,
  AutomationTab,
  RecipeDraft,
  ReminderTone,
} from "../types";

const noopSubscribe = () => () => {};
const getServerToday = () => "";

function formatNowTime(): string {
  return new Date().toLocaleTimeString("en-IN", {
    hour: "2-digit",
    minute: "2-digit",
  });
}

export function useAutomation() {
  const { customers, invoices, payments, meetings, tasks, addTask } =
    useBuzzFlowData();

  const todayIso = useSyncExternalStore(
    noopSubscribe,
    getTodayIsoLocal,
    getServerToday
  );
  const referenceDateIso = todayIso || "2026-12-23";

  const [automations, setAutomations] =
    useState<Automation[]>(INITIAL_AUTOMATIONS);
  const [activity, setActivity] = useState<AutomationActivity[]>(
    INITIAL_AUTOMATION_ACTIVITY
  );
  const [activeTab, setActiveTab] = useState<AutomationTab>("Overview");
  const [activeCategory, setActiveCategory] =
    useState<AutomationCategoryFilter>("All");
  const [search, setSearch] = useState("");
  const [activitySearch, setActivitySearch] = useState("");
  const [activityFilter, setActivityFilter] =
    useState<AutomationActivityFilter>("All");
  const [selectedAutomation, setSelectedAutomation] =
    useState<Automation | null>(null);
  const [builderOpen, setBuilderOpen] = useState(false);
  const [dismissedApprovalIds, setDismissedApprovalIds] = useState<string[]>([]);
  const [settings, setSettings] = useState<AutomationSettings>(
    INITIAL_AUTOMATION_SETTINGS
  );

  const liveData = useMemo(
    () => ({ customers, invoices, payments, meetings, tasks }),
    [customers, invoices, payments, meetings, tasks]
  );

  const impactById = useMemo(() => {
    const map = new Map<number, AutomationLiveImpact>();
    for (const automation of automations) {
      map.set(
        automation.id,
        computeAutomationLiveImpact(automation, liveData, referenceDateIso)
      );
    }
    return map;
  }, [automations, liveData, referenceDateIso]);

  const enabledCount = useMemo(
    () => automations.filter((automation) => automation.enabled).length,
    [automations]
  );
  const disabledCount = automations.length - enabledCount;

  const totalExecutions = useMemo(
    () => automations.reduce((sum, automation) => sum + automation.executions, 0),
    [automations]
  );

  const estimatedHoursSaved = useMemo(() => {
    const totalMinutes = automations
      .filter((a) => a.enabled)
      .reduce((sum, a) => sum + a.executions * (a.minutesSavedPerRun ?? 3), 0);
    return Math.round((totalMinutes / 60) * 10) / 10;
  }, [automations]);

  const filteredAutomations = useMemo(() => {
    const query = search.trim().toLowerCase();
    return automations.filter((automation) => {
      const matchesCategory =
        activeCategory === "All" || automation.category === activeCategory;
      const matchesSearch =
        query === "" ||
        automation.name.toLowerCase().includes(query) ||
        automation.description.toLowerCase().includes(query) ||
        automation.trigger.toLowerCase().includes(query);
      return matchesCategory && matchesSearch;
    });
  }, [automations, activeCategory, search]);

  const filteredActivity = useMemo(() => {
    const query = activitySearch.trim().toLowerCase();
    return activity.filter((item) => {
      const matchesStatus =
        activityFilter === "All" || item.status === activityFilter;
      const matchesSearch =
        query === "" ||
        item.name.toLowerCase().includes(query) ||
        item.detail.toLowerCase().includes(query);
      return matchesStatus && matchesSearch;
    });
  }, [activity, activityFilter, activitySearch]);

  const approvals = useMemo(() => {
    const all = buildApprovalQueue(
      { invoices, meetings, tasks },
      settings.reminderTone,
      referenceDateIso
    );
    return all.filter((item) => !dismissedApprovalIds.includes(item.id));
  }, [invoices, meetings, tasks, settings.reminderTone, referenceDateIso, dismissedApprovalIds]);

  const logActivity = (
    name: string,
    detail: string,
    status: AutomationActivity["status"],
    icon: string
  ) => {
    setActivity((prev) => [
      {
        id: Date.now() + prev.length,
        name,
        detail,
        time: formatNowTime(),
        status,
        icon,
        isLive: true,
      },
      ...prev,
    ]);
  };

  const toggleAutomation = (id: number) => {
    const target = automations.find((a) => a.id === id);
    const nextEnabled = target ? !target.enabled : true;

    setAutomations((previous) =>
      previous.map((automation) =>
        automation.id === id
          ? { ...automation, enabled: nextEnabled }
          : automation
      )
    );
    setSelectedAutomation((previous) =>
      previous && previous.id === id
        ? { ...previous, enabled: nextEnabled }
        : previous
    );
    if (target) {
      logActivity(
        target.name,
        nextEnabled ? "Automation enabled" : "Automation paused",
        "Success",
        target.icon
      );
    }
  };

  const runTestAutomation = (automation: Automation) => {
    const impact = impactById.get(automation.id);
    const nowLabel = `Today, ${formatNowTime()}`;
    setAutomations((prev) =>
      prev.map((a) =>
        a.id === automation.id
          ? { ...a, executions: a.executions + 1, lastRun: nowLabel }
          : a
      )
    );
    setSelectedAutomation((prev) =>
      prev && prev.id === automation.id
        ? { ...prev, executions: prev.executions + 1, lastRun: nowLabel }
        : prev
    );
    logActivity(
      automation.name,
      `Test run simulated · ${impact?.summary ?? "0 records matched"}`,
      "Success",
      automation.icon
    );
  };

  const enableTemplatePack = (packId: string) => {
    const pack = AUTOMATION_TEMPLATE_PACKS.find((p) => p.id === packId);
    if (!pack) return;
    setAutomations((prev) =>
      prev.map((a) =>
        pack.automationIds.includes(a.id) ? { ...a, enabled: true } : a
      )
    );
    logActivity(
      pack.name,
      `Activated ${pack.automationIds.length} rules in template pack`,
      "Success",
      "✨"
    );
  };

  const createCustomRule = (draft: RecipeDraft) => {
    const triggerMeta =
      RECIPE_TRIGGERS.find((t) => t.label === draft.trigger) ?? RECIPE_TRIGGERS[0];
    const created: Automation = {
      id: Date.now(),
      name: draft.name.trim(),
      description: `${draft.trigger} (if ${draft.condition}) → ${draft.action}.`,
      category: draft.category,
      icon: triggerMeta.icon,
      color: CATEGORY_GRADIENTS[draft.category],
      enabled: true,
      executions: 0,
      lastRun: "Not run yet",
      trigger: draft.trigger,
      condition: draft.condition,
      action: draft.action,
      isCustom: true,
      minutesSavedPerRun: 5,
    };
    setAutomations((prev) => [created, ...prev]);
    logActivity(
      created.name,
      `Custom rule created (${draft.category})`,
      "Success",
      created.icon
    );
    setBuilderOpen(false);
    setActiveTab("My Automations");
  };

  const approveItem = (item: AutomationApprovalItem, createTask: boolean) => {
    if (createTask) {
      const matchedCustomer = customers.find((c) => c.name === item.customerName);
      void addTask({
        title: item.suggestedTaskTitle,
        description: item.previewMessage,
        customerId: matchedCustomer?.id,
        customer: item.customerName,
        assignee: "You",
        dueDate: referenceDateIso,
        priority: item.category === "Invoices" ? "High" : "Medium",
        status: "To Do",
        source: "Automated",
      });
    }
    setDismissedApprovalIds((prev) => [...prev, item.id]);
    logActivity(
      item.automationName,
      createTask
        ? `Approved & created task: ${item.suggestedTaskTitle}`
        : `Approved: ${item.title}`,
      "Success",
      item.icon
    );
  };

  const skipApprovalItem = (item: AutomationApprovalItem) => {
    setDismissedApprovalIds((prev) => [...prev, item.id]);
    logActivity(item.automationName, `Skipped: ${item.title}`, "Skipped", item.icon);
  };

  const toggleSetting = (
    key: "emailNotifications" | "failureAlerts" | "weeklySummary" | "executionNotifications" | "quietHoursEnabled"
  ) => {
    setSettings((previous) => ({
      ...previous,
      [key]: !previous[key],
    }));
  };

  const updateSettingValue = <K extends keyof AutomationSettings>(
    key: K,
    value: AutomationSettings[K]
  ) => {
    setSettings((prev) => ({ ...prev, [key]: value }));
  };

  const setReminderTone = (tone: ReminderTone) => {
    updateSettingValue("reminderTone", tone);
  };

  return {
    automations,
    templatePacks: AUTOMATION_TEMPLATE_PACKS,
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
    openAutomation: (automation: Automation) => setSelectedAutomation(automation),
    closeAutomation: () => setSelectedAutomation(null),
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
    sampleInvoicePreview: invoices.find((i) => i.status === "Overdue") ?? invoices[0],
  };
}
