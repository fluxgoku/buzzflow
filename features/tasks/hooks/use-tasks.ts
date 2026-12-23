"use client";

import { useMemo, useState, useSyncExternalStore } from "react";
import { useBuzzFlowData } from "@/components/providers/buzzflow-data-provider";
import { formatDate, getTodayIsoLocal } from "@/lib/formatters";
import type { EntityId, Task, TaskPriority, TaskSource, TaskStatus } from "../types";

const noopSubscribe = () => () => {};
const getServerToday = () => "";

export const TASK_COLUMNS: TaskStatus[] = ["To Do", "In Progress", "Completed"];

export const EMPTY_TASK_FORM = {
  title: "",
  description: "",
  customerId: "",
  customer: "",
  assignee: "You",
  dueDate: "",
  priority: "Medium" as TaskPriority,
  status: "To Do" as TaskStatus,
  source: "Manual" as TaskSource,
};

export function useTasks() {
  const { customers, tasks, addTask, updateTask, updateTaskStatus, deleteTask } =
    useBuzzFlowData();

  const [search, setSearch] = useState("");
  const [priorityFilter, setPriorityFilter] = useState("All");
  const [showForm, setShowForm] = useState(false);
  const [editingId, setEditingId] = useState<EntityId | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<Task | null>(null);
  const [form, setForm] = useState(EMPTY_TASK_FORM);

  const today = useSyncExternalStore(noopSubscribe, getTodayIsoLocal, getServerToday);

  const filteredTasks = useMemo(() => {
    const query = search.toLowerCase();
    return tasks.filter((task) => {
      const matchesSearch =
        `${task.title} ${task.customer} ${task.description} ${task.assignee}`
          .toLowerCase()
          .includes(query);
      const matchesPriority =
        priorityFilter === "All" || task.priority === priorityFilter;
      return matchesSearch && matchesPriority;
    });
  }, [tasks, search, priorityFilter]);

  const completed = useMemo(
    () => tasks.filter((task) => task.status === "Completed").length,
    [tasks]
  );

  const overdue = useMemo(() => {
    if (!today) return 0;
    return tasks.filter(
      (task) => task.status !== "Completed" && task.dueDate && task.dueDate < today
    ).length;
  }, [tasks, today]);

  const completionRate =
    tasks.length === 0 ? 0 : Math.round((completed / tasks.length) * 100);

  const openAddForm = (initialStatus: TaskStatus = "To Do") => {
    setEditingId(null);
    setForm({ ...EMPTY_TASK_FORM, status: initialStatus });
    setShowForm(true);
  };

  const openEditForm = (task: Task) => {
    setEditingId(task.id);
    const matched =
      customers.find((c) => c.id === task.customerId) ??
      customers.find((c) => c.name === task.customer);
    setForm({
      title: task.title,
      description: task.description,
      customerId: matched ? String(matched.id) : "",
      customer: task.customer,
      assignee: task.assignee,
      dueDate: task.dueDate,
      priority: task.priority,
      status: task.status,
      source: task.source,
    });
    setShowForm(true);
  };

  const selectCustomer = (customerId: string) => {
    const matched = customers.find((c) => String(c.id) === customerId);
    setForm((prev) => ({
      ...prev,
      customerId,
      customer: matched ? matched.name : "",
    }));
  };

  const submitForm = () => {
    const matched = customers.find((c) => String(c.id) === form.customerId);
    const payload = {
      title: form.title,
      description: form.description,
      customerId: matched?.id,
      customer: matched ? matched.name : form.customer,
      assignee: form.assignee,
      dueDate: form.dueDate,
      priority: form.priority,
      status: form.status,
      source: form.source,
    };

    if (editingId !== null) {
      updateTask(editingId, payload);
    } else {
      addTask(payload);
    }

    setShowForm(false);
    setEditingId(null);
    setForm(EMPTY_TASK_FORM);
  };

  const getDeadline = (task: Task) => {
    if (task.status === "Completed") return "Completed";
    if (!task.dueDate) return "No deadline";
    if (today && task.dueDate < today) return "Overdue";
    if (today && task.dueDate === today) return "Due today";
    return formatDate(task.dueDate, { day: "numeric", month: "short" });
  };

  return {
    customers,
    tasks,
    filteredTasks,
    completed,
    overdue,
    completionRate,
    search,
    setSearch,
    priorityFilter,
    setPriorityFilter,
    showForm,
    setShowForm,
    editingId,
    form,
    setForm,
    openAddForm,
    openEditForm,
    selectCustomer,
    submitForm,
    updateTaskStatus,
    getDeadline,
    deleteTarget,
    setDeleteTarget,
    confirmDelete: () => {
      if (deleteTarget) deleteTask(deleteTarget.id);
    },
  };
}
