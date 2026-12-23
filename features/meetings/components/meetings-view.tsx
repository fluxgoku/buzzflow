"use client";

import { ConfirmDialog } from "@/components/shared/confirm-dialog";
import { EmptyState } from "@/components/shared/empty-state";
import { Modal } from "@/components/shared/modal";
import { PageHeader } from "@/components/shared/page-header";
import { StatCard } from "@/components/shared/stat-card";
import { StatusBadge } from "@/components/shared/status-badge";
import { cn, formatDate } from "@/lib/formatters";
import { MEETING_PLATFORMS, useMeetings } from "../hooks/use-meetings";
import type { MeetingPlatform, MeetingStatus } from "../types";

export function MeetingsView() {
  const {
    customers,
    meetings,
    filteredMeetings,
    counts,
    nextMeeting,
    search,
    setSearch,
    activeFilter,
    setActiveFilter,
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
    openPlatform,
    joinMeeting,
    deleteTarget,
    setDeleteTarget,
    confirmDelete,
  } = useMeetings();

  const handleSubmit = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    submitForm();
  };

  const statusTone = (status: MeetingStatus) => {
    if (status === "Upcoming") return "info";
    if (status === "Completed") return "success";
    return "danger";
  };

  return (
    <div className="mx-auto max-w-[1500px] p-5 md:p-9">
      <PageHeader
        eyebrow="BuzzFlow Connect"
        title="Meetings"
        subtitle="Your workspace for scheduling, connecting and collaborating."
        action={
          <button
            type="button"
            onClick={openAddForm}
            className="rounded-xl bg-accent px-6 py-3 text-sm font-semibold text-accent-foreground shadow-sm transition hover:bg-accent-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            + Create Meeting
          </button>
        }
      />

      {/* Platform launch */}
      <section className="mb-8">
        <div className="mb-4 flex items-center justify-between">
          <div>
            <h2 className="text-lg font-bold">Quick Connect</h2>
            <p className="mt-0.5 text-xs text-muted">
              Launch your favourite meeting platform
            </p>
          </div>
          <span className="text-[10px] font-medium uppercase tracking-widest text-muted-subtle">
            External platforms
          </span>
        </div>

        <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
          {MEETING_PLATFORMS.map((platform) => (
            <button
              key={platform.name}
              type="button"
              onClick={() => openPlatform(platform.name)}
              className="group rounded-2xl border border-border bg-surface p-5 text-left transition hover:-translate-y-0.5 hover:border-accent/40 hover:shadow-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <div className="flex items-center gap-4">
                <div
                  className={cn(
                    "flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br text-xl font-black text-white shadow-sm",
                    platform.color
                  )}
                >
                  {platform.icon}
                </div>
                <div className="min-w-0 flex-1">
                  <h3 className="text-sm font-bold">{platform.name}</h3>
                  <p className="mt-0.5 text-xs text-muted">{platform.description}</p>
                </div>
                <span className="text-lg text-accent transition group-hover:translate-x-0.5">
                  ↗
                </span>
              </div>
              <p className="mt-4 text-[10px] font-bold uppercase tracking-widest text-accent">
                Launch platform →
              </p>
            </button>
          ))}
        </div>
      </section>

      {/* Next meeting banner */}
      <section className="mb-8 rounded-2xl border border-accent-soft-border bg-accent-soft p-6 md:p-7">
        <div className="flex flex-col justify-between gap-5 md:flex-row md:items-center">
          <div>
            <div className="mb-2.5 flex items-center gap-2">
              <span className="h-2 w-2 animate-pulse rounded-full bg-accent" aria-hidden="true" />
              <span className="text-[10px] font-bold uppercase tracking-[0.22em] text-accent">
                Next scheduled meeting
              </span>
            </div>

            {nextMeeting ? (
              <>
                <h2 className="text-2xl font-bold tracking-tight">{nextMeeting.title}</h2>
                <p className="mt-1.5 text-sm text-muted">
                  With {nextMeeting.customer} · {formatDate(nextMeeting.date)} ·{" "}
                  {nextMeeting.time}
                </p>
                <p className="mt-1 text-xs font-medium text-accent">
                  {nextMeeting.platform}
                </p>
              </>
            ) : (
              <>
                <h2 className="text-xl font-bold">No upcoming meetings</h2>
                <p className="mt-1.5 text-sm text-muted">
                  Schedule a new meeting to get started.
                </p>
              </>
            )}
          </div>

          {nextMeeting && (
            <button
              type="button"
              onClick={() => joinMeeting(nextMeeting)}
              className="shrink-0 self-start rounded-xl bg-accent px-6 py-3.5 text-sm font-semibold text-accent-foreground transition hover:bg-accent-hover md:self-auto"
            >
              ↗ Join / Open Meeting
            </button>
          )}
        </div>
      </section>

      {/* Stats */}
      <section className="mb-8 grid grid-cols-1 gap-4 sm:grid-cols-3">
        <StatCard
          label="Upcoming Meetings"
          value={counts.upcoming.toString().padStart(2, "0")}
          valueTone="info"
          helper="Scheduled"
        />
        <StatCard
          label="Completed Meetings"
          value={counts.completed.toString().padStart(2, "0")}
          valueTone="success"
          helper="Recorded"
        />
        <StatCard
          label="Cancelled Meetings"
          value={counts.cancelled.toString().padStart(2, "0")}
          valueTone="danger"
          helper="Total cancelled"
        />
      </section>

      {/* Table */}
      <section className="overflow-hidden rounded-2xl border border-border bg-surface">
        <div className="border-b border-border p-5 md:p-6">
          <div className="flex flex-col justify-between gap-4 lg:flex-row lg:items-center">
            <div>
              <h2 className="text-lg font-bold">Meeting Schedule</h2>
              <p className="mt-1 text-xs text-muted">
                Manage your meetings and access your meeting rooms.
              </p>
            </div>

            <input
              type="text"
              aria-label="Search meetings"
              placeholder="Search meetings..."
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              className="w-full rounded-xl border border-border bg-surface px-4 py-3 text-sm text-foreground outline-none transition placeholder:text-muted-subtle focus:border-accent lg:w-72"
            />
          </div>

          <div className="mt-5 flex flex-wrap gap-2">
            {["All", "Upcoming", "Completed", "Cancelled"].map((filter) => (
              <button
                key={filter}
                type="button"
                onClick={() => setActiveFilter(filter)}
                className={cn(
                  "rounded-lg border px-4 py-2 text-xs font-semibold transition",
                  activeFilter === filter
                    ? "border-accent-soft-border bg-accent-soft text-accent"
                    : "border-border bg-surface-subtle text-muted hover:text-foreground"
                )}
              >
                {filter}
              </button>
            ))}
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full min-w-[960px] text-left">
            <thead className="bg-surface-subtle">
              <tr className="text-[11px] uppercase tracking-wider text-muted">
                <th className="px-6 py-4 font-semibold">Meeting</th>
                <th className="px-6 py-4 font-semibold">Participant</th>
                <th className="px-6 py-4 font-semibold">Date & Time</th>
                <th className="px-6 py-4 font-semibold">Platform</th>
                <th className="px-6 py-4 font-semibold">Status</th>
                <th className="px-6 py-4 font-semibold">Actions</th>
              </tr>
            </thead>

            <tbody>
              {filteredMeetings.map((meeting) => (
                <tr
                  key={meeting.id}
                  className="border-t border-border/60 transition hover:bg-surface-muted/60"
                >
                  <td className="px-6 py-5">
                    <p className="text-sm font-semibold">{meeting.title}</p>
                    <p className="mt-0.5 text-[11px] text-muted-subtle">
                      ID: BF-{meeting.id.toString().slice(-5)}
                    </p>
                  </td>
                  <td className="px-6 py-5 text-sm text-muted">{meeting.customer}</td>
                  <td className="px-6 py-5">
                    <p className="text-sm font-medium">{formatDate(meeting.date)}</p>
                    <p className="mt-0.5 text-xs text-muted">{meeting.time}</p>
                  </td>
                  <td className="px-6 py-5">
                    <p className="text-xs font-semibold text-accent">{meeting.platform}</p>
                    <p className="mt-0.5 text-[11px] text-muted">
                      {meeting.location || "No location added"}
                    </p>
                  </td>
                  <td className="px-6 py-5">
                    <StatusBadge
                      label={meeting.status}
                      tone={statusTone(meeting.status)}
                      bordered
                    />
                  </td>
                  <td className="px-6 py-5">
                    <div className="flex items-center gap-3">
                      {meeting.platform !== "In Person" && (
                        <button
                          type="button"
                          onClick={() => joinMeeting(meeting)}
                          className="text-xs font-bold text-info-fg hover:underline"
                        >
                          Join ↗
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => openEditForm(meeting)}
                        className="text-xs font-semibold text-accent hover:underline"
                      >
                        Edit
                      </button>
                      <button
                        type="button"
                        onClick={() => setDeleteTarget(meeting)}
                        className="text-xs font-semibold text-danger-fg hover:underline"
                      >
                        Delete
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>

          {filteredMeetings.length === 0 && (
            <EmptyState message="No meetings found. Try another search or create a meeting." />
          )}
        </div>

        <div className="border-t border-border px-6 py-4 text-xs text-muted">
          Showing {filteredMeetings.length} of {meetings.length} meetings
        </div>
      </section>

      <Modal
        open={showForm}
        onClose={() => setShowForm(false)}
        eyebrow="BuzzFlow Connect"
        title={editingId !== null ? "Edit Meeting" : "Create Meeting"}
        subtitle="Configure your next business connection."
        maxWidthClassName="max-w-[580px]"
      >
        <form onSubmit={handleSubmit} className="space-y-4">
          {formError && (
            <div className="rounded-xl border border-danger-border bg-danger-bg px-4 py-3 text-xs font-medium text-danger-fg">
              {formError}
            </div>
          )}

          <div>
            <label htmlFor="meeting-title" className="mb-2 block text-xs font-semibold">
              Meeting Title
            </label>
            <input
              id="meeting-title"
              required
              type="text"
              placeholder="e.g. Project Discussion"
              value={form.title}
              onChange={(event) => setForm({ ...form, title: event.target.value })}
              className="w-full rounded-xl border border-border bg-surface-muted/40 p-3.5 text-sm text-foreground outline-none transition placeholder:text-muted-subtle focus:border-accent"
            />
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label htmlFor="meeting-customer-select" className="mb-2 block text-xs font-semibold">
                Linked Customer
              </label>
              <select
                id="meeting-customer-select"
                value={form.customerId}
                onChange={(event) => selectCustomer(event.target.value)}
                className="w-full rounded-xl border border-border bg-surface p-3.5 text-sm text-foreground outline-none transition focus:border-accent"
              >
                <option value="">Custom participant</option>
                {customers.map((customer) => (
                  <option key={customer.id} value={String(customer.id)}>
                    {customer.name}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label htmlFor="meeting-customer" className="mb-2 block text-xs font-semibold">
                Participant Name
              </label>
              <input
                id="meeting-customer"
                required
                type="text"
                placeholder="Enter participant name"
                value={form.customer}
                onChange={(event) => setForm({ ...form, customer: event.target.value })}
                className="w-full rounded-xl border border-border bg-surface-muted/40 p-3.5 text-sm text-foreground outline-none transition placeholder:text-muted-subtle focus:border-accent"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label htmlFor="meeting-date" className="mb-2 block text-xs font-semibold">
                Meeting Date
              </label>
              <input
                id="meeting-date"
                required
                type="date"
                value={form.date}
                onChange={(event) => setForm({ ...form, date: event.target.value })}
                className="w-full rounded-xl border border-border bg-surface-muted/40 p-3.5 text-sm text-foreground outline-none transition focus:border-accent"
              />
            </div>

            <div>
              <label htmlFor="meeting-time" className="mb-2 block text-xs font-semibold">
                Meeting Time
              </label>
              <input
                id="meeting-time"
                required
                type="time"
                value={form.time}
                onChange={(event) => setForm({ ...form, time: event.target.value })}
                className="w-full rounded-xl border border-border bg-surface-muted/40 p-3.5 text-sm text-foreground outline-none transition focus:border-accent"
              />
            </div>
          </div>

          <div>
            <label htmlFor="meeting-platform" className="mb-2 block text-xs font-semibold">
              Meeting Platform
            </label>
            <select
              id="meeting-platform"
              value={form.platform}
              onChange={(event) =>
                setForm({ ...form, platform: event.target.value as MeetingPlatform })
              }
              className="w-full rounded-xl border border-border bg-surface p-3.5 text-sm text-foreground outline-none transition focus:border-accent"
            >
              <option value="Google Meet">Google Meet</option>
              <option value="Zoom">Zoom</option>
              <option value="Microsoft Teams">Microsoft Teams</option>
              <option value="In Person">In Person</option>
              <option value="Other">Other</option>
            </select>
          </div>

          <div>
            <label htmlFor="meeting-url" className="mb-2 block text-xs font-semibold">
              Meeting URL
            </label>
            <input
              id="meeting-url"
              type="url"
              placeholder="https://meet.google.com/..."
              value={form.meetingLink}
              onChange={(event) => setForm({ ...form, meetingLink: event.target.value })}
              className="w-full rounded-xl border border-border bg-surface-muted/40 p-3.5 text-sm text-foreground outline-none transition placeholder:text-muted-subtle focus:border-accent"
            />
          </div>

          <div>
            <label htmlFor="meeting-location" className="mb-2 block text-xs font-semibold">
              Location / Venue
            </label>
            <input
              id="meeting-location"
              type="text"
              placeholder="Office, Conference Room..."
              value={form.location}
              onChange={(event) => setForm({ ...form, location: event.target.value })}
              className="w-full rounded-xl border border-border bg-surface-muted/40 p-3.5 text-sm text-foreground outline-none transition placeholder:text-muted-subtle focus:border-accent"
            />
          </div>

          <div>
            <label htmlFor="meeting-status" className="mb-2 block text-xs font-semibold">
              Meeting Status
            </label>
            <select
              id="meeting-status"
              value={form.status}
              onChange={(event) =>
                setForm({ ...form, status: event.target.value as MeetingStatus })
              }
              className="w-full rounded-xl border border-border bg-surface p-3.5 text-sm text-foreground outline-none transition focus:border-accent"
            >
              <option value="Upcoming">Upcoming</option>
              <option value="Completed">Completed</option>
              <option value="Cancelled">Cancelled</option>
            </select>
          </div>

          <div className="flex gap-3 pt-3">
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
              {editingId !== null ? "Save Changes" : "Create Meeting"}
            </button>
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        open={deleteTarget !== null}
        title="Delete meeting?"
        message={
          deleteTarget
            ? `Are you sure you want to delete "${deleteTarget.title}"?`
            : ""
        }
        onConfirm={confirmDelete}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
}
