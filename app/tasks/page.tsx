
"use client";

import { useState } from "react";

type TaskStatus = "To Do" | "In Progress" | "Completed";
type Priority = "Low" | "Medium" | "High" | "Urgent";
type TaskSource = "Manual" | "Automated";

type Task = {
  id: number;
  title: string;
  description: string;
  customer: string;
  assignee: string;
  dueDate: string;
  priority: Priority;
  status: TaskStatus;
  source: TaskSource;
};

const initialTasks: Task[] = [
  {
    id: 1,
    title: "Prepare project proposal",
    description: "Finalize the proposal and share it with the client.",
    customer: "Rahul Sharma",
    assignee: "You",
    dueDate: "2026-12-23",
    priority: "Urgent",
    status: "In Progress",
    source: "Manual",
  },
  {
    id: 2,
    title: "Send invoice to client",
    description: "Prepare and send the pending invoice.",
    customer: "Priya Verma",
    assignee: "You",
    dueDate: "2026-12-24",
    priority: "High",
    status: "To Do",
    source: "Automated",
  },
  {
    id: 3,
    title: "Review website design",
    description: "Check the latest homepage changes.",
    customer: "Aman Gupta",
    assignee: "You",
    dueDate: "2026-12-26",
    priority: "Medium",
    status: "To Do",
    source: "Manual",
  },
  {
    id: 4,
    title: "Complete client onboarding",
    description: "Finish the onboarding documentation.",
    customer: "Neha Kapoor",
    assignee: "You",
    dueDate: "2026-12-20",
    priority: "Low",
    status: "Completed",
    source: "Manual",
  },
];

const emptyForm = {
  title: "",
  description: "",
  customer: "",
  assignee: "You",
  dueDate: "",
  priority: "Medium" as Priority,
  status: "To Do" as TaskStatus,
  source: "Manual" as TaskSource,
};

const columns: TaskStatus[] = [
  "To Do",
  "In Progress",
  "Completed",
];

export default function TasksPage() {
  const [tasks, setTasks] = useState<Task[]>(initialTasks);
  const [search, setSearch] = useState("");
  const [priorityFilter, setPriorityFilter] = useState("All");
  const [showForm, setShowForm] = useState(false);
  const [editingId, setEditingId] = useState<number | null>(null);
  const [form, setForm] = useState(emptyForm);

  const today = new Date().toLocaleDateString("en-CA");

  const filteredTasks = tasks.filter((task) => {
    const matchesSearch =
      `${task.title} ${task.customer} ${task.description} ${task.assignee}`
        .toLowerCase()
        .includes(search.toLowerCase());

    const matchesPriority =
      priorityFilter === "All" || task.priority === priorityFilter;

    return matchesSearch && matchesPriority;
  });

  const completed = tasks.filter(
    (task) => task.status === "Completed"
  ).length;

  const overdue = tasks.filter(
    (task) =>
      task.status !== "Completed" &&
      task.dueDate &&
      task.dueDate < today
  ).length;

  const completionRate =
    tasks.length === 0
      ? 0
      : Math.round((completed / tasks.length) * 100);

  function openAddForm() {
    setEditingId(null);
    setForm(emptyForm);
    setShowForm(true);
  }

  function openEditForm(task: Task) {
    setEditingId(task.id);
    setForm({
      title: task.title,
      description: task.description,
      customer: task.customer,
      assignee: task.assignee,
      dueDate: task.dueDate,
      priority: task.priority,
      status: task.status,
      source: task.source,
    });
    setShowForm(true);
  }

  function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();

    if (editingId !== null) {
      setTasks((previous) =>
        previous.map((task) =>
          task.id === editingId
            ? { ...task, ...form }
            : task
        )
      );
    } else {
      setTasks((previous) => [
        {
          id: Date.now(),
          ...form,
        },
        ...previous,
      ]);
    }

    setShowForm(false);
    setEditingId(null);
    setForm(emptyForm);
  }

  function updateStatus(id: number, status: TaskStatus) {
    setTasks((previous) =>
      previous.map((task) =>
        task.id === id ? { ...task, status } : task
      )
    );
  }

  function deleteTask(id: number) {
    if (window.confirm("Delete this task permanently?")) {
      setTasks((previous) =>
        previous.filter((task) => task.id !== id)
      );
    }
  }

  function priorityStyle(priority: Priority) {
    switch (priority) {
      case "Urgent":
        return "text-rose-300 bg-rose-400/10 border-rose-400/20";
      case "High":
        return "text-orange-300 bg-orange-400/10 border-orange-400/20";
      case "Medium":
        return "text-cyan-300 bg-cyan-400/10 border-cyan-400/20";
      default:
        return "text-slate-300 bg-slate-400/10 border-slate-400/20";
    }
  }

  function formatDate(date: string) {
    if (!date) return "No deadline";
    return new Date(`${date}T00:00:00`).toLocaleDateString(
      "en-IN",
      { day: "numeric", month: "short" }
    );
  }

  function getDeadline(task: Task) {
    if (task.status === "Completed") return "Completed";
    if (!task.dueDate) return "No deadline";
    if (task.dueDate < today) return "Overdue";
    if (task.dueDate === today) return "Due today";
    return formatDate(task.dueDate);
  }

  return (
    <div className="min-h-screen bg-[#080b16] text-white">

      {/* Background */}
      <div className="fixed inset-0 overflow-hidden pointer-events-none">
        <div className="absolute -top-40 -left-40 w-96 h-96 bg-purple-600/10 blur-[120px] rounded-full" />
        <div className="absolute top-96 -right-40 w-96 h-96 bg-cyan-500/10 blur-[120px] rounded-full" />
      </div>

      {/* Header */}
      <header className="relative z-10 border-b border-white/[0.07] bg-[#0c1020]/80 backdrop-blur-xl px-5 md:px-10 py-6">
        <div className="max-w-[1500px] mx-auto">

          <button
            onClick={() => (window.location.href = "/")}
            className="text-sm text-purple-300 hover:text-white mb-5"
          >
            ← Back to Dashboard
          </button>

          <div className="flex flex-col md:flex-row md:items-center justify-between gap-5">
            <div>
              <div className="flex items-center gap-2 mb-2">
                <span className="w-2 h-2 rounded-full bg-cyan-400 shadow-[0_0_12px_#22d3ee]" />
                <span className="text-[10px] tracking-[3px] uppercase text-cyan-300 font-bold">
                  BuzzFlow Productivity
                </span>
              </div>

              <h1 className="text-3xl md:text-4xl font-bold">
                Task <span className="text-transparent bg-clip-text bg-gradient-to-r from-purple-400 to-cyan-400">Command Center.</span>
              </h1>

              <p className="text-sm text-slate-400 mt-2">
                Organize your work. Prioritize what matters. Get things done.
              </p>
            </div>

            <button
              onClick={openAddForm}
              className="bg-gradient-to-r from-purple-600 to-indigo-500 hover:from-purple-500 hover:to-indigo-400 px-6 py-3.5 rounded-xl text-sm font-bold shadow-lg shadow-purple-900/20 transition"
            >
              + Create New Task
            </button>
          </div>
        </div>
      </header>

      <main className="relative z-10 max-w-[1500px] mx-auto p-5 md:p-10">

        {/* Overview */}
        <section className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4 mb-8">

          <div className="rounded-2xl border border-white/[0.07] bg-[#111729] p-5">
            <p className="text-xs text-slate-400">Total Tasks</p>
            <h2 className="text-4xl font-bold mt-4">{tasks.length}</h2>
            <p className="text-[10px] text-purple-300 mt-2 uppercase tracking-widest">All assignments</p>
          </div>

          <div className="rounded-2xl border border-white/[0.07] bg-[#111729] p-5">
            <p className="text-xs text-slate-400">Completed</p>
            <h2 className="text-4xl font-bold text-emerald-300 mt-4">{completed}</h2>
            <p className="text-[10px] text-emerald-300 mt-2 uppercase tracking-widest">Successfully finished</p>
          </div>

          <div className="rounded-2xl border border-white/[0.07] bg-[#111729] p-5">
            <p className="text-xs text-slate-400">Overdue Tasks</p>
            <h2 className="text-4xl font-bold text-rose-300 mt-4">{overdue}</h2>
            <p className="text-[10px] text-rose-300 mt-2 uppercase tracking-widest">Needs attention</p>
          </div>

          <div className="rounded-2xl border border-purple-400/20 bg-gradient-to-br from-[#241748] to-[#111729] p-5">
            <p className="text-xs text-purple-200">Completion Rate</p>
            <div className="flex items-end justify-between mt-3">
              <h2 className="text-4xl font-bold">{completionRate}%</h2>
              <span className="text-xs text-cyan-300">Progress</span>
            </div>
            <div className="h-2 bg-white/10 rounded-full mt-4 overflow-hidden">
              <div
                className="h-full bg-gradient-to-r from-purple-500 to-cyan-400 rounded-full transition-all"
                style={{ width: `${completionRate}%` }}
              />
            </div>
          </div>

        </section>

        {/* Productivity banner */}
        <section className="rounded-3xl border border-purple-400/20 bg-gradient-to-r from-[#21163d] via-[#171a39] to-[#102b3c] p-6 md:p-7 mb-8 relative overflow-hidden">
          <div className="absolute -right-10 -top-20 w-64 h-64 bg-purple-500/10 blur-[90px] rounded-full" />

          <div className="relative flex flex-col md:flex-row md:items-center justify-between gap-5">
            <div>
              <p className="text-[10px] tracking-[3px] uppercase text-cyan-300 font-bold">
                Your productivity space
              </p>
              <h2 className="text-2xl font-bold mt-2">
                Make today count.
              </h2>
              <p className="text-sm text-slate-300 mt-2">
                {overdue > 0
                  ? `You have ${overdue} overdue task${overdue > 1 ? "s" : ""} that need attention.`
                  : "Stay focused and keep moving forward."}
              </p>
            </div>

            <button
              onClick={() => setPriorityFilter("Urgent")}
              className="border border-cyan-300/30 bg-cyan-300/10 text-cyan-200 px-5 py-3 rounded-xl text-sm font-semibold hover:bg-cyan-300/20 transition"
            >
              View urgent tasks →
            </button>
          </div>
        </section>

        {/* Filters */}
        <section className="flex flex-col md:flex-row md:items-center justify-between gap-4 mb-6">
          <div>
            <h2 className="text-xl font-bold">Your Workspace</h2>
            <p className="text-xs text-slate-500 mt-1">
              Track and manage every assignment.
            </p>
          </div>

          <div className="flex flex-col sm:flex-row gap-3">
            <input
              type="text"
              placeholder="Search tasks..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="bg-[#111729] border border-white/10 rounded-xl px-4 py-3 text-sm outline-none focus:border-purple-400 placeholder:text-slate-600"
            />

            <select
              value={priorityFilter}
              onChange={(e) => setPriorityFilter(e.target.value)}
              className="bg-[#111729] border border-white/10 rounded-xl px-4 py-3 text-sm outline-none focus:border-purple-400"
            >
              <option value="All">All Priorities</option>
              <option value="Urgent">Urgent</option>
              <option value="High">High</option>
              <option value="Medium">Medium</option>
              <option value="Low">Low</option>
            </select>
          </div>
        </section>

        {/* Kanban Board */}
        <section className="grid grid-cols-1 lg:grid-cols-3 gap-5">

          {columns.map((column) => {
            const columnTasks = filteredTasks.filter(
              (task) => task.status === column
            );

            const color =
              column === "To Do"
                ? "bg-purple-400"
                : column === "In Progress"
                ? "bg-cyan-400"
                : "bg-emerald-400";

            return (
              <div
                key={column}
                className="rounded-2xl border border-white/[0.07] bg-[#0e1424] p-4 min-w-0"
              >
                <div className="flex items-center justify-between mb-5">
                  <div className="flex items-center gap-3">
                    <span className={`w-2.5 h-2.5 rounded-full ${color}`} />
                    <h3 className="font-bold text-sm">{column}</h3>
                    <span className="text-[10px] bg-white/[0.07] text-slate-400 px-2 py-1 rounded-md">
                      {columnTasks.length}
                    </span>
                  </div>

                  <button
                    onClick={() => {
                      setForm({ ...emptyForm, status: column });
                      setEditingId(null);
                      setShowForm(true);
                    }}
                    className="text-slate-500 hover:text-white text-xl"
                  >
                    +
                  </button>
                </div>

                <div className="space-y-3">
                  {columnTasks.map((task) => (
                    <div
                      key={task.id}
                      className="group rounded-2xl border border-white/[0.07] bg-[#151d30] p-4 hover:border-purple-400/30 hover:-translate-y-0.5 transition duration-200"
                    >
                      <div className="flex items-center justify-between gap-2 mb-4">
                        <span className={`text-[9px] uppercase tracking-wider font-bold border px-2 py-1 rounded-md ${priorityStyle(task.priority)}`}>
                          {task.priority}
                        </span>

                        <span className={`text-[9px] px-2 py-1 rounded-md ${
                          task.source === "Automated"
                            ? "bg-cyan-400/10 text-cyan-300"
                            : "bg-purple-400/10 text-purple-300"
                        }`}>
                          {task.source === "Automated" ? "⚡ Auto" : "✦ Manual"}
                        </span>
                      </div>

                      <h4 className="font-bold text-sm leading-snug">
                        {task.title}
                      </h4>

                      <p className="text-xs text-slate-500 mt-2 leading-relaxed">
                        {task.description || "No description added."}
                      </p>

                      <div className="border-t border-white/[0.06] mt-4 pt-4 space-y-3">
                        <div className="flex items-center justify-between text-xs">
                          <span className="text-slate-500">Customer</span>
                          <span className="text-slate-300">{task.customer || "Not assigned"}</span>
                        </div>

                        <div className="flex items-center justify-between text-xs">
                          <span className="text-slate-500">Assignee</span>
                          <span className="text-slate-300">{task.assignee}</span>
                        </div>

                        <div className="flex items-center justify-between text-xs">
                          <span className="text-slate-500">Deadline</span>
                          <span className={
                            getDeadline(task) === "Overdue"
                              ? "text-rose-300 font-semibold"
                              : getDeadline(task) === "Due today"
                              ? "text-orange-300 font-semibold"
                              : "text-slate-300"
                          }>
                            {getDeadline(task)}
                          </span>
                        </div>
                      </div>

                      <div className="flex flex-wrap gap-2 mt-5">
                        <button
                          onClick={() => openEditForm(task)}
                          className="flex-1 bg-white/[0.06] hover:bg-white/10 rounded-lg py-2 text-[10px] font-semibold text-slate-300"
                        >
                          Edit
                        </button>

                        {column !== "Completed" && (
                          <button
                            onClick={() =>
                              updateStatus(
                                task.id,
                                column === "To Do"
                                  ? "In Progress"
                                  : "Completed"
                              )
                            }
                            className="flex-1 bg-purple-500/15 hover:bg-purple-500/25 rounded-lg py-2 text-[10px] font-semibold text-purple-300"
                          >
                            {column === "To Do" ? "Start →" : "Complete ✓"}
                          </button>
                        )}

                        {column === "Completed" && (
                          <button
                            onClick={() => updateStatus(task.id, "To Do")}
                            className="flex-1 bg-cyan-500/10 hover:bg-cyan-500/20 rounded-lg py-2 text-[10px] font-semibold text-cyan-300"
                          >
                            Reopen ↺
                          </button>
                        )}

                        <button
                          onClick={() => deleteTask(task.id)}
                          className="px-3 bg-rose-500/10 hover:bg-rose-500/20 rounded-lg text-rose-300 text-xs"
                        >
                          ×
                        </button>
                      </div>
                    </div>
                  ))}

                  {columnTasks.length === 0 && (
                    <div className="border border-dashed border-white/10 rounded-xl p-8 text-center">
                      <p className="text-2xl text-slate-700">◇</p>
                      <p className="text-xs text-slate-500 mt-2">
                        No tasks here yet.
                      </p>
                    </div>
                  )}
                </div>
              </div>
            );
          })}

        </section>

        <p className="text-center text-[10px] text-slate-700 mt-10 pb-4 tracking-widest">
          BUZZFLOW · PRODUCTIVITY COMMAND CENTER · 2026
        </p>
      </main>

      {/* Add/Edit Modal */}
      {showForm && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-md flex items-center justify-center p-4">
          <div className="bg-[#111729] border border-purple-400/20 rounded-3xl p-6 md:p-8 w-full max-w-[600px] max-h-[92vh] overflow-y-auto shadow-2xl">

            <div className="flex items-start justify-between mb-7">
              <div>
                <p className="text-[10px] tracking-[3px] text-purple-300 uppercase font-bold">
                  BuzzFlow Productivity
                </p>
                <h2 className="text-2xl font-bold mt-2">
                  {editingId !== null ? "Edit Task" : "Create Task"}
                </h2>
                <p className="text-xs text-slate-500 mt-1">
                  Add the details of your assignment.
                </p>
              </div>

              <button
                onClick={() => setShowForm(false)}
                className="text-slate-500 hover:text-white text-3xl"
              >
                ×
              </button>
            </div>

            <form onSubmit={handleSubmit} className="space-y-4">

              <div>
                <label className="text-xs text-slate-300 font-semibold block mb-2">
                  Task Title
                </label>
                <input
                  required
                  value={form.title}
                  onChange={(e) => setForm({ ...form, title: e.target.value })}
                  placeholder="What needs to be done?"
                  className="w-full bg-[#0a1020] border border-white/10 rounded-xl p-3.5 text-sm outline-none focus:border-purple-400 placeholder:text-slate-600"
                />
              </div>

              <div>
                <label className="text-xs text-slate-300 font-semibold block mb-2">
                  Description
                </label>
                <textarea
                  rows={3}
                  value={form.description}
                  onChange={(e) => setForm({ ...form, description: e.target.value })}
                  placeholder="Add more details about this task..."
                  className="w-full bg-[#0a1020] border border-white/10 rounded-xl p-3.5 text-sm outline-none focus:border-purple-400 placeholder:text-slate-600 resize-none"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="text-xs text-slate-300 font-semibold block mb-2">
                    Customer
                  </label>
                  <input
                    value={form.customer}
                    onChange={(e) => setForm({ ...form, customer: e.target.value })}
                    placeholder="Customer name"
                    className="w-full bg-[#0a1020] border border-white/10 rounded-xl p-3.5 text-sm outline-none focus:border-purple-400"
                  />
                </div>

                <div>
                  <label className="text-xs text-slate-300 font-semibold block mb-2">
                    Assignee
                  </label>
                  <input
                    value={form.assignee}
                    onChange={(e) => setForm({ ...form, assignee: e.target.value })}
                    placeholder="Who is responsible?"
                    className="w-full bg-[#0a1020] border border-white/10 rounded-xl p-3.5 text-sm outline-none focus:border-purple-400"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="text-xs text-slate-300 font-semibold block mb-2">
                    Due Date
                  </label>
                  <input
                    type="date"
                    value={form.dueDate}
                    onChange={(e) => setForm({ ...form, dueDate: e.target.value })}
                    className="w-full bg-[#0a1020] border border-white/10 rounded-xl p-3.5 text-sm outline-none focus:border-purple-400 [color-scheme:dark]"
                  />
                </div>

                <div>
                  <label className="text-xs text-slate-300 font-semibold block mb-2">
                    Priority
                  </label>
                  <select
                    value={form.priority}
                    onChange={(e) => setForm({ ...form, priority: e.target.value as Priority })}
                    className="w-full bg-[#0a1020] border border-white/10 rounded-xl p-3.5 text-sm outline-none focus:border-purple-400"
                  >
                    <option value="Low">Low</option>
                    <option value="Medium">Medium</option>
                    <option value="High">High</option>
                    <option value="Urgent">Urgent</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="text-xs text-slate-300 font-semibold block mb-2">
                    Status
                  </label>
                  <select
                    value={form.status}
                    onChange={(e) => setForm({ ...form, status: e.target.value as TaskStatus })}
                    className="w-full bg-[#0a1020] border border-white/10 rounded-xl p-3.5 text-sm outline-none focus:border-purple-400"
                  >
                    <option value="To Do">To Do</option>
                    <option value="In Progress">In Progress</option>
                    <option value="Completed">Completed</option>
                  </select>
                </div>

                <div>
                  <label className="text-xs text-slate-300 font-semibold block mb-2">
                    Task Source
                  </label>
                  <select
                    value={form.source}
                    onChange={(e) => setForm({ ...form, source: e.target.value as TaskSource })}
                    className="w-full bg-[#0a1020] border border-white/10 rounded-xl p-3.5 text-sm outline-none focus:border-purple-400"
                  >
                    <option value="Manual">Manual</option>
                    <option value="Automated">Automated</option>
                  </select>
                </div>
              </div>

              <div className="flex gap-3 pt-4">
                <button
                  type="button"
                  onClick={() => setShowForm(false)}
                  className="flex-1 border border-white/10 text-slate-300 rounded-xl py-3.5 text-sm font-semibold hover:bg-white/5"
                >
                  Cancel
                </button>

                <button
                  type="submit"
                  className="flex-1 bg-gradient-to-r from-purple-600 to-indigo-500 rounded-xl py-3.5 text-sm font-bold hover:from-purple-500 hover:to-indigo-400"
                >
                  {editingId !== null ? "Save Changes" : "Create Task"}
                </button>
              </div>

            </form>
          </div>
        </div>
      )}

    </div>
  );
}
