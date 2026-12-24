"use client";

import Link from "next/link";
import { ConfirmDialog } from "@/components/shared/confirm-dialog";
import { EmptyState } from "@/components/shared/empty-state";
import { Modal } from "@/components/shared/modal";
import { PageHeader } from "@/components/shared/page-header";
import { SearchFilterBar } from "@/components/shared/search-filter-bar";
import { StatCard } from "@/components/shared/stat-card";
import { StatusBadge } from "@/components/shared/status-badge";
import { cn } from "@/lib/formatters";
import { TASK_COLUMNS, useTasks, type TaskSort } from "../hooks/use-tasks";
import type { TaskPriority, TaskSource, TaskStatus } from "../types";

export function TasksView() {
  const {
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
  } = useTasks();

  const handleSubmit = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    submitForm();
  };

  const priorityTone = (priority: TaskPriority) => {
    switch (priority) {
      case "Urgent":
        return "danger";
      case "High":
        return "warning";
      case "Medium":
        return "info";
      default:
        return "neutral";
    }
  };

  const visibleColumns =
    statusFilter === "All" ? TASK_COLUMNS : [statusFilter];

  return (
    <div className="mx-auto max-w-[1500px] p-5 md:p-9">
      <PageHeader
        eyebrow="BuzzFlow Productivity"
        title="Tasks"
        subtitle="Track priorities, mark tasks complete, and monitor overdue work across your board."
        action={
          <button
            type="button"
            onClick={() => openAddForm()}
            className="rounded-xl bg-accent px-6 py-3 text-sm font-semibold text-accent-foreground shadow-sm transition hover:bg-accent-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            + Create New Task
          </button>
        }
      />

      {/* Overview */}
      <section className="mb-7 grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard
          label="Total Tasks"
          value={tasks.length}
          helper="All assignments"
          helperTone="accent"
        />
        <StatCard
          label="Completed"
          value={completed}
          valueTone="success"
          helper="Successfully finished"
          helperTone="success"
        />
        <StatCard
          label="Overdue Tasks"
          value={overdue}
          valueTone="danger"
          helper="Needs attention"
          helperTone="danger"
        />
        <div className="rounded-2xl border border-accent-soft-border bg-accent-soft p-5">
          <p className="text-xs font-medium text-accent">Completion Rate</p>
          <div className="mt-2.5 flex items-end justify-between">
            <h2 className="text-3xl font-bold">{completionRate}%</h2>
            <span className="text-xs font-medium text-accent">Progress</span>
          </div>
          <div className="mt-4 h-2 overflow-hidden rounded-full bg-surface">
            <div
              className="h-full rounded-full bg-accent transition-all"
              style={{ width: `${completionRate}%` }}
            />
          </div>
        </div>
      </section>

      {/* Filters */}
      <section className="mb-6 flex flex-col justify-between gap-4 rounded-2xl border border-border bg-surface p-5 lg:flex-row lg:items-center">
        <div>
          <h2 className="text-lg font-bold">Task Board</h2>
          <p className="mt-0.5 text-xs text-muted">
            Showing {filteredTasks.length} of {tasks.length} tasks
          </p>
        </div>

        <SearchFilterBar
          search={search}
          onSearchChange={setSearch}
          searchPlaceholder="Search tasks..."
          searchAriaLabel="Search tasks"
        >
          <select
            aria-label="Filter tasks by status"
            value={statusFilter}
            onChange={(event) =>
              setStatusFilter(event.target.value as "All" | TaskStatus)
            }
            className="rounded-xl border border-border bg-surface px-3 py-2.5 text-sm text-foreground outline-none focus:border-accent"
          >
            <option value="All">All Statuses</option>
            <option value="To Do">To Do</option>
            <option value="In Progress">In Progress</option>
            <option value="Completed">Completed</option>
          </select>

          <select
            aria-label="Filter tasks by priority"
            value={priorityFilter}
            onChange={(event) =>
              setPriorityFilter(event.target.value as "All" | TaskPriority)
            }
            className="rounded-xl border border-border bg-surface px-3 py-2.5 text-sm text-foreground outline-none focus:border-accent"
          >
            <option value="All">All Priorities</option>
            <option value="Urgent">Urgent</option>
            <option value="High">High</option>
            <option value="Medium">Medium</option>
            <option value="Low">Low</option>
          </select>

          <select
            aria-label="Sort tasks"
            value={sortBy}
            onChange={(event) => setSortBy(event.target.value as TaskSort)}
            className="rounded-xl border border-border bg-surface px-3 py-2.5 text-sm text-foreground outline-none focus:border-accent"
          >
            <option value="due-asc">Due Soonest</option>
            <option value="due-desc">Due Latest</option>
            <option value="priority">Highest Priority</option>
          </select>
        </SearchFilterBar>
      </section>

      {/* Kanban Board */}
      <section
        className={cn(
          "grid grid-cols-1 gap-5",
          visibleColumns.length === 3 ? "lg:grid-cols-3" : "lg:grid-cols-1"
        )}
      >
        {visibleColumns.map((column) => {
          const columnTasks = filteredTasks.filter((task) => task.status === column);
          const dotColor =
            column === "To Do"
              ? "bg-accent"
              : column === "In Progress"
              ? "bg-info-fg"
              : "bg-success-fg";

          return (
            <div
              key={column}
              className="min-w-0 rounded-2xl border border-border bg-surface-subtle p-4"
            >
              <div className="mb-5 flex items-center justify-between">
                <div className="flex items-center gap-2.5">
                  <span className={cn("h-2.5 w-2.5 rounded-full", dotColor)} aria-hidden="true" />
                  <h3 className="text-sm font-bold">{column}</h3>
                  <span className="rounded-md bg-surface-muted px-2 py-0.5 text-[11px] font-medium text-muted">
                    {columnTasks.length}
                  </span>
                </div>

                <button
                  type="button"
                  aria-label={`Add task to ${column}`}
                  onClick={() => openAddForm(column)}
                  className="flex h-7 w-7 items-center justify-center rounded-lg text-lg text-muted transition hover:bg-surface-muted hover:text-foreground"
                >
                  +
                </button>
              </div>

              <div className="space-y-3">
                {columnTasks.map((task) => {
                  const deadline = getDeadline(task);
                  const isCompleted = task.status === "Completed";

                  return (
                    <div
                      key={task.id}
                      className={cn(
                        "rounded-2xl border border-border bg-surface p-4 transition hover:-translate-y-0.5 hover:border-accent/40 hover:shadow-sm",
                        isCompleted && "opacity-75"
                      )}
                    >
                      <div className="mb-3 flex items-center justify-between gap-2">
                        <StatusBadge
                          label={task.priority}
                          tone={priorityTone(task.priority)}
                          bordered
                          className="rounded-md px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider"
                        />

                        <StatusBadge
                          label={task.source === "Automated" ? "Auto" : "Manual"}
                          tone={task.source === "Automated" ? "info" : "accent"}
                          className="rounded-md px-2 py-0.5 text-[10px]"
                        />
                      </div>

                      <div className="flex items-start gap-2.5">
                        <input
                          type="checkbox"
                          checked={isCompleted}
                          aria-label={`Mark "${task.title}" ${isCompleted ? "incomplete" : "complete"}`}
                          onChange={() =>
                            moveTaskStatus(task.id, isCompleted ? "To Do" : "Completed")
                          }
                          className="mt-1 h-4 w-4 shrink-0 rounded accent-[var(--accent)]"
                        />
                        <div className="min-w-0">
                          <h4
                            className={cn(
                              "text-sm font-bold leading-snug",
                              isCompleted && "text-muted line-through"
                            )}
                          >
                            {task.title}
                          </h4>
                          <p className="mt-1 text-xs leading-relaxed text-muted">
                            {task.description || "No description added."}
                          </p>
                        </div>
                      </div>

                      <div className="mt-4 space-y-2 border-t border-border/70 pt-3.5 text-xs">
                        <div className="flex items-center justify-between">
                          <span className="text-muted">Customer</span>
                          {task.customerId !== undefined ? (
                            <Link
                              href={`/customers/${task.customerId}`}
                              className="font-medium text-accent hover:underline"
                            >
                              {task.customer}
                            </Link>
                          ) : (
                            <span className="font-medium">
                              {task.customer || "Not assigned"}
                            </span>
                          )}
                        </div>
                        <div className="flex items-center justify-between">
                          <span className="text-muted">Assignee</span>
                          <span className="font-medium">{task.assignee}</span>
                        </div>
                        <div className="flex items-center justify-between">
                          <span className="text-muted">Deadline</span>
                          <span
                            className={cn(
                              "font-medium",
                              deadline === "Overdue" && "font-semibold text-danger-fg",
                              deadline === "Due today" && "font-semibold text-warning-fg",
                              deadline === "Completed" && "text-success-fg"
                            )}
                          >
                            {deadline}
                          </span>
                        </div>
                      </div>

                      <div className="mt-4 flex flex-wrap gap-2">
                        <button
                          type="button"
                          onClick={() => openEditForm(task)}
                          className="flex-1 rounded-lg bg-surface-muted py-2 text-[11px] font-semibold text-foreground transition hover:bg-border/70"
                        >
                          Edit
                        </button>

                        {column !== "Completed" ? (
                          <button
                            type="button"
                            onClick={() =>
                              moveTaskStatus(
                                task.id,
                                column === "To Do" ? "In Progress" : "Completed"
                              )
                            }
                            className="flex-1 rounded-lg bg-accent-soft py-2 text-[11px] font-semibold text-accent transition hover:bg-accent/20"
                          >
                            {column === "To Do" ? "Start →" : "Complete ✓"}
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={() => moveTaskStatus(task.id, "To Do")}
                            className="flex-1 rounded-lg bg-info-bg py-2 text-[11px] font-semibold text-info-fg transition hover:opacity-90"
                          >
                            Reopen ↺
                          </button>
                        )}

                        <button
                          type="button"
                          aria-label={`Delete task ${task.title}`}
                          onClick={() => setDeleteTarget(task)}
                          className="rounded-lg bg-danger-bg px-3 text-xs font-bold text-danger-fg transition hover:opacity-90"
                        >
                          ×
                        </button>
                      </div>
                    </div>
                  );
                })}

                {columnTasks.length === 0 && (
                  <EmptyState message="No tasks match here." bordered />
                )}
              </div>
            </div>
          );
        })}
      </section>

      <Modal
        open={showForm}
        onClose={() => setShowForm(false)}
        eyebrow="BuzzFlow Productivity"
        title={editingId !== null ? "Edit Task" : "Create Task"}
        subtitle="Add task details, priority, deadline, and optional linked customer."
        maxWidthClassName="max-w-xl"
      >
        <form onSubmit={handleSubmit} noValidate className="space-y-4">
          {formError && (
            <div
              role="alert"
              className="rounded-xl border border-danger-border bg-danger-bg px-4 py-3 text-xs font-medium text-danger-fg"
            >
              {formError}
            </div>
          )}

          <div>
            <label htmlFor="task-title" className="mb-1.5 block text-xs font-semibold">
              Task Title
            </label>
            <input
              id="task-title"
              required
              value={form.title}
              onChange={(event) => setForm({ ...form, title: event.target.value })}
              placeholder="What needs to be done?"
              className="w-full rounded-xl border border-border bg-surface-muted/40 p-3 text-sm text-foreground outline-none placeholder:text-muted-subtle focus:border-accent"
            />
          </div>

          <div>
            <label htmlFor="task-description" className="mb-1.5 block text-xs font-semibold">
              Description
            </label>
            <textarea
              id="task-description"
              rows={3}
              value={form.description}
              onChange={(event) => setForm({ ...form, description: event.target.value })}
              placeholder="Add more details about this task..."
              className="w-full resize-none rounded-xl border border-border bg-surface-muted/40 p-3 text-sm text-foreground outline-none placeholder:text-muted-subtle focus:border-accent"
            />
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label htmlFor="task-customer" className="mb-1.5 block text-xs font-semibold">
                Related Customer
              </label>
              <select
                id="task-customer"
                value={form.customerId}
                onChange={(event) => selectCustomer(event.target.value)}
                className="w-full rounded-xl border border-border bg-surface p-3 text-sm text-foreground outline-none focus:border-accent"
              >
                <option value="">Unassigned</option>
                {customers.map((customer) => (
                  <option key={customer.id} value={String(customer.id)}>
                    {customer.name}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label htmlFor="task-assignee" className="mb-1.5 block text-xs font-semibold">
                Owner Label
              </label>
              <input
                id="task-assignee"
                value={form.assignee}
                onChange={(event) => setForm({ ...form, assignee: event.target.value })}
                placeholder="You"
                className="w-full rounded-xl border border-border bg-surface-muted/40 p-3 text-sm text-foreground outline-none focus:border-accent"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label htmlFor="task-due-date" className="mb-1.5 block text-xs font-semibold">
                Due Date
              </label>
              <input
                id="task-due-date"
                type="date"
                value={form.dueDate}
                onChange={(event) => setForm({ ...form, dueDate: event.target.value })}
                className="w-full rounded-xl border border-border bg-surface-muted/40 p-3 text-sm text-foreground outline-none focus:border-accent"
              />
            </div>

            <div>
              <label htmlFor="task-priority" className="mb-1.5 block text-xs font-semibold">
                Priority
              </label>
              <select
                id="task-priority"
                value={form.priority}
                onChange={(event) =>
                  setForm({ ...form, priority: event.target.value as TaskPriority })
                }
                className="w-full rounded-xl border border-border bg-surface p-3 text-sm text-foreground outline-none focus:border-accent"
              >
                <option value="Low">Low</option>
                <option value="Medium">Medium</option>
                <option value="High">High</option>
                <option value="Urgent">Urgent</option>
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label htmlFor="task-status" className="mb-1.5 block text-xs font-semibold">
                Status
              </label>
              <select
                id="task-status"
                value={form.status}
                onChange={(event) =>
                  setForm({ ...form, status: event.target.value as TaskStatus })
                }
                className="w-full rounded-xl border border-border bg-surface p-3 text-sm text-foreground outline-none focus:border-accent"
              >
                <option value="To Do">To Do</option>
                <option value="In Progress">In Progress</option>
                <option value="Completed">Completed</option>
              </select>
            </div>

            <div>
              <label htmlFor="task-source" className="mb-1.5 block text-xs font-semibold">
                Task Source
              </label>
              <select
                id="task-source"
                value={form.source}
                onChange={(event) =>
                  setForm({ ...form, source: event.target.value as TaskSource })
                }
                className="w-full rounded-xl border border-border bg-surface p-3 text-sm text-foreground outline-none focus:border-accent"
              >
                <option value="Manual">Manual</option>
                <option value="Automated">Automated</option>
              </select>
            </div>
          </div>

          <div className="flex gap-3 pt-2">
            <button
              type="button"
              onClick={() => setShowForm(false)}
              className="flex-1 rounded-xl border border-border bg-surface py-3 text-sm font-semibold text-foreground transition hover:bg-surface-muted"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="flex-1 rounded-xl bg-accent py-3 text-sm font-semibold text-accent-foreground transition hover:bg-accent-hover"
            >
              {editingId !== null ? "Save Changes" : "Create Task"}
            </button>
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        open={deleteTarget !== null}
        title="Delete task?"
        message={
          deleteTarget ? `Delete "${deleteTarget.title}" permanently?` : ""
        }
        onConfirm={confirmDelete}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
}
