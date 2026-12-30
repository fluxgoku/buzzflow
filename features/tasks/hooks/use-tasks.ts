"use client";

import { useMemo, useState, useSyncExternalStore } from "react";
import { useBuzzFlowData } from "@/components/providers/buzzflow-data-provider";
import { useToast } from "@/components/shared/toast-provider";
import { formatDate, getTodayIsoLocal } from "@/lib/formatters";
import type { EntityId, Task, TaskPriority, TaskSource, TaskStatus } from "../types";

export type TaskSort = "due-asc" | "due-desc" | "priority";

const PRIORITY_WEIGHT: Record<TaskPriority, number> = {
  Urgent: 0,
  High: 1,
  Medium: 2,
  Low: 3,
};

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
  const { customers, tasks, isMutating, addTask, updateTask, updateTaskStatus, deleteTask } =
    useBuzzFlowData();
  const { showToast } = useToast();

  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<"All" | TaskStatus>("All");
  const [priorityFilter, setPriorityFilter] = useState<"All" | TaskPriority>("All");
  const [sortBy, setSortBy] = useState<TaskSort>("due-asc");
  const [showForm, setShowForm] = useState(false);
  const [editingId, setEditingId] = useState<EntityId | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<Task | null>(null);
  const [form, setForm] = useState(EMPTY_TASK_FORM);
  const [formError, setFormError] = useState<string | null>(null);

  const today = useSyncExternalStore(noopSubscribe, getTodayIsoLocal, getServerToday);

  const filteredTasks = useMemo(() => {
    const query = search.trim().toLowerCase();
    const list = tasks.filter((task) => {
      const matchesSearch =
        query === "" ||
        `${task.title} ${task.customer} ${task.description} ${task.assignee}`
          .toLowerCase()
          .includes(query);
      const matchesStatus =
        statusFilter === "All" || task.status === statusFilter;
      const matchesPriority =
        priorityFilter === "All" || task.priority === priorityFilter;
      return matchesSearch && matchesStatus && matchesPriority;
    });

    return [...list].sort((a, b) => {
      if (sortBy === "priority") {
        return PRIORITY_WEIGHT[a.priority] - PRIORITY_WEIGHT[b.priority];
      }
      const dateA = a.dueDate || "9999-12-31";
      const dateB = b.dueDate || "9999-12-31";
      return sortBy === "due-desc"
        ? dateB.localeCompare(dateA)
        : dateA.localeCompare(dateB);
    });
  }, [tasks, search, statusFilter, priorityFilter, sortBy]);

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
    setFormError(null);
    setForm({ ...EMPTY_TASK_FORM, status: initialStatus });
    setShowForm(true);
  };

  const openEditForm = (task: Task) => {
    setEditingId(task.id);
    setFormError(null);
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

  const submitForm = async (): Promise<boolean> => {
    if (isMutating) return false;
    setFormError(null);
    if (!form.title.trim()) {
      setFormError("Task title is required.");
      return false;
    }

    const matched = customers.find((c) => String(c.id) === form.customerId);
    const payload = {
      title: form.title.trim(),
      description: form.description.trim(),
      customerId: matched?.id,
      customer: matched ? matched.name : form.customer,
      assignee: form.assignee.trim() || "You",
      dueDate: form.dueDate,
      priority: form.priority,
      status: form.status,
      source: form.source,
    };

    const result =
      editingId !== null
        ? await updateTask(editingId, payload)
        : await addTask(payload);

    if (!result.ok) {
      setFormError(result.error);
      showToast(result.error, "error");
      return false;
    }

    showToast(
      editingId !== null
        ? `Task "${payload.title}" updated.`
        : `Task "${payload.title}" created.`,
      "success"
    );

    setShowForm(false);
    setEditingId(null);
    setForm(EMPTY_TASK_FORM);
    return true;
  };

  const moveTaskStatus = async (id: EntityId, status: TaskStatus) => {
    if (isMutating) return;
    const result = await updateTaskStatus(id, status);
    if (!result.ok) {
      showToast(result.error, "error");
      return;
    }
    showToast(
      status === "Completed" ? "Task marked complete." : `Task moved to ${status}.`,
      "success"
    );
  };

  const confirmDelete = async () => {
    if (!deleteTarget || isMutating) return;
    const result = await deleteTask(deleteTarget.id);
    if (!result.ok) {
      showToast(result.error, "error");
    } else {
      showToast(`Task "${deleteTarget.title}" deleted.`, "success");
    }
    setDeleteTarget(null);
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
    statusFilter,
    setStatusFilter,
    priorityFilter,
    setPriorityFilter,
    sortBy,
    setSortBy,
    showForm,
    setShowForm,
    editingId,
    form,
    setForm,
    formError,
    openAddForm,
    openEditForm,
    selectCustomer,
    submitForm,
    moveTaskStatus,
    getDeadline,
    deleteTarget,
    setDeleteTarget,
    confirmDelete,
  };
}
