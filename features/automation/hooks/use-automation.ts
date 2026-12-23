"use client";

import { useMemo, useState } from "react";
import {
  INITIAL_AUTOMATION_ACTIVITY,
  INITIAL_AUTOMATION_SETTINGS,
  INITIAL_AUTOMATIONS,
} from "../services";
import type {
  Automation,
  AutomationCategoryFilter,
  AutomationSettings,
  AutomationTab,
} from "../types";

export function useAutomation() {
  const [automations, setAutomations] =
    useState<Automation[]>(INITIAL_AUTOMATIONS);
  const [activeTab, setActiveTab] = useState<AutomationTab>("Overview");
  const [activeCategory, setActiveCategory] =
    useState<AutomationCategoryFilter>("All");
  const [search, setSearch] = useState("");
  const [selectedAutomation, setSelectedAutomation] =
    useState<Automation | null>(null);
  const [settings, setSettings] = useState<AutomationSettings>(
    INITIAL_AUTOMATION_SETTINGS
  );

  const enabledCount = useMemo(
    () => automations.filter((automation) => automation.enabled).length,
    [automations]
  );

  const disabledCount = automations.length - enabledCount;

  const totalExecutions = useMemo(
    () =>
      automations.reduce(
        (sum, automation) => sum + automation.executions,
        0
      ),
    [automations]
  );

  const filteredAutomations = useMemo(() => {
    const query = search.trim().toLowerCase();
    return automations.filter((automation) => {
      const matchesCategory =
        activeCategory === "All" || automation.category === activeCategory;
      const matchesSearch =
        query === "" ||
        automation.name.toLowerCase().includes(query) ||
        automation.description.toLowerCase().includes(query);
      return matchesCategory && matchesSearch;
    });
  }, [automations, activeCategory, search]);

  const toggleAutomation = (id: number) => {
    setAutomations((previous) =>
      previous.map((automation) =>
        automation.id === id
          ? { ...automation, enabled: !automation.enabled }
          : automation
      )
    );
    setSelectedAutomation((previous) =>
      previous && previous.id === id
        ? { ...previous, enabled: !previous.enabled }
        : previous
    );
  };

  const toggleSetting = (key: keyof AutomationSettings) => {
    setSettings((previous) => ({
      ...previous,
      [key]: !previous[key],
    }));
  };

  const openAutomation = (automation: Automation) => {
    setSelectedAutomation(automation);
  };

  const closeAutomation = () => {
    setSelectedAutomation(null);
  };

  return {
    automations,
    activity: INITIAL_AUTOMATION_ACTIVITY,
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
  };
}
