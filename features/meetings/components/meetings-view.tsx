"use client";

import { ConfirmDialog } from "@/components/shared/confirm-dialog";
import { DataTable } from "@/components/shared/data-table";
import { EmptyState } from "@/components/shared/empty-state";
import { Modal } from "@/components/shared/modal";
import { PageHeader } from "@/components/shared/page-header";
import { SearchFilterBar } from "@/components/shared/search-filter-bar";
import { StatCard } from "@/components/shared/stat-card";
import { StatusBadge } from "@/components/shared/status-badge";
import { cn, formatDate } from "@/lib/formatters";
import {
  MEETING_PLATFORMS,
  useMeetings,
  type MeetingSort,
} from "../hooks/use-meetings";
import type { MeetingPlatform, MeetingStatus, MeetingType } from "../types";

export function MeetingsView() {
  const {
    customers,
    meetings,
    filteredMeetings,
    counts,
    nextMeeting,
    currentTime,
    search,
    setSearch,
    activeFilter,
    setActiveFilter,
    typeFilter,
    setTypeFilter,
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
        subtitle="Schedule, track, and review business meetings with validated time ranges."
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
              Open your preferred meeting platform in a new tab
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
                  {nextMeeting.endTime ? `–${nextMeeting.endTime}` : ""}
                </p>
                <p className="mt-1 text-xs font-medium text-accent">
                  {nextMeeting.meetingType ?? "Meeting"} · {nextMeeting.platform}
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
              {nextMeeting.platform === "In Person"
                ? "View Location Info"
                : "↗ Join / Open Meeting"}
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

      <DataTable
        title="Meeting Schedule"
        subtitle="Manage your meetings, types, and validated start/end times."
        toolbar={
          <SearchFilterBar
            search={search}
            onSearchChange={setSearch}
            searchPlaceholder="Search meetings..."
            searchAriaLabel="Search meetings"
          >
            <select
              aria-label="Filter meetings by status"
              value={activeFilter}
              onChange={(event) =>
                setActiveFilter(event.target.value as "All" | MeetingStatus)
              }
              className="rounded-xl border border-border bg-surface px-3 py-2.5 text-sm text-foreground outline-none focus:border-accent"
            >
              <option value="All">All Statuses</option>
              <option value="Upcoming">Upcoming</option>
              <option value="Completed">Completed</option>
              <option value="Cancelled">Cancelled</option>
            </select>

            <select
              aria-label="Filter meetings by type"
              value={typeFilter}
              onChange={(event) =>
                setTypeFilter(event.target.value as "All" | MeetingType)
              }
              className="rounded-xl border border-border bg-surface px-3 py-2.5 text-sm text-foreground outline-none focus:border-accent"
            >
              <option value="All">All Types</option>
              <option value="Client Call">Client Call</option>
              <option value="Review">Review</option>
              <option value="Onboarding">Onboarding</option>
              <option value="Strategy">Strategy</option>
              <option value="Other">Other</option>
            </select>

            <select
              aria-label="Sort meetings"
              value={sortBy}
              onChange={(event) => setSortBy(event.target.value as MeetingSort)}
              className="rounded-xl border border-border bg-surface px-3 py-2.5 text-sm text-foreground outline-none focus:border-accent"
            >
              <option value="date-asc">Date (Earliest)</option>
              <option value="date-desc">Date (Latest)</option>
              <option value="title">Title (A–Z)</option>
            </select>
          </SearchFilterBar>
        }
        footer={`Showing ${filteredMeetings.length} of ${meetings.length} meetings`}
      >
        <table className="w-full min-w-[980px] text-left">
          <thead className="bg-surface-subtle">
            <tr className="border-b border-border text-[11px] uppercase tracking-wider text-muted">
              <th className="px-6 py-4 font-semibold">Meeting</th>
              <th className="px-6 py-4 font-semibold">Participant</th>
              <th className="px-6 py-4 font-semibold">Date &amp; Time</th>
              <th className="px-6 py-4 font-semibold">Type / Platform</th>
              <th className="px-6 py-4 font-semibold">Status</th>
              <th className="px-6 py-4 font-semibold">Actions</th>
            </tr>
          </thead>

          <tbody>
            {filteredMeetings.map((meeting) => {
              const isPast =
                currentTime !== null &&
                new Date(`${meeting.date}T${meeting.time}`).getTime() < currentTime;

              return (
                <tr
                  key={meeting.id}
                  className="border-b border-border/60 transition last:border-b-0 hover:bg-surface-muted/60"
                >
                  <td className="px-6 py-5">
                    <p className="text-sm font-semibold">{meeting.title}</p>
                    {meeting.description && (
                      <p className="mt-0.5 max-w-[260px] truncate text-xs text-muted">
                        {meeting.description}
                      </p>
                    )}
                  </td>
                  <td className="px-6 py-5 text-sm text-muted">{meeting.customer}</td>
                  <td className="px-6 py-5">
                    <p className="flex items-center gap-2 text-sm font-medium">
                      <span>{formatDate(meeting.date)}</span>
                      {isPast && meeting.status === "Upcoming" && (
                        <span className="rounded bg-warning-bg px-1.5 py-0.5 text-[10px] font-semibold text-warning-fg">
                          Past
                        </span>
                      )}
                    </p>
                    <p className="mt-0.5 text-xs text-muted">
                      {meeting.time}
                      {meeting.endTime ? ` – ${meeting.endTime}` : ""}
                    </p>
                  </td>
                  <td className="px-6 py-5">
                    <p className="text-xs font-semibold text-accent">
                      {meeting.meetingType ?? "Client Call"}
                    </p>
                    <p className="mt-0.5 text-[11px] text-muted">
                      {meeting.platform} · {meeting.location || "No venue"}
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
              );
            })}
          </tbody>
        </table>

        {filteredMeetings.length === 0 && (
          <EmptyState message="No meetings match your search or filters." />
        )}
      </DataTable>

      <Modal
        open={showForm}
        onClose={() => setShowForm(false)}
        eyebrow="BuzzFlow Connect"
        title={editingId !== null ? "Edit Meeting" : "Create Meeting"}
        subtitle="End time must be after start time. No external calendar sync is performed yet."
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
            <label htmlFor="meeting-title" className="mb-1.5 block text-xs font-semibold">
              Meeting Title
            </label>
            <input
              id="meeting-title"
              required
              type="text"
              placeholder="e.g. Project Discussion"
              value={form.title}
              onChange={(event) => setForm({ ...form, title: event.target.value })}
              className="w-full rounded-xl border border-border bg-surface-muted/40 p-3 text-sm text-foreground outline-none placeholder:text-muted-subtle focus:border-accent"
            />
          </div>

          <div>
            <label htmlFor="meeting-description" className="mb-1.5 block text-xs font-semibold">
              Description <span className="font-normal text-muted">(optional)</span>
            </label>
            <textarea
              id="meeting-description"
              rows={2}
              placeholder="Agenda or notes for the meeting..."
              value={form.description}
              onChange={(event) => setForm({ ...form, description: event.target.value })}
              className="w-full resize-none rounded-xl border border-border bg-surface-muted/40 p-3 text-sm text-foreground outline-none placeholder:text-muted-subtle focus:border-accent"
            />
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label htmlFor="meeting-customer-select" className="mb-1.5 block text-xs font-semibold">
                Linked Customer
              </label>
              <select
                id="meeting-customer-select"
                value={form.customerId}
                onChange={(event) => selectCustomer(event.target.value)}
                className="w-full rounded-xl border border-border bg-surface p-3 text-sm text-foreground outline-none focus:border-accent"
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
              <label htmlFor="meeting-customer" className="mb-1.5 block text-xs font-semibold">
                Participant Name
              </label>
              <input
                id="meeting-customer"
                required
                type="text"
                placeholder="Enter participant name"
                value={form.customer}
                onChange={(event) => setForm({ ...form, customer: event.target.value })}
                className="w-full rounded-xl border border-border bg-surface-muted/40 p-3 text-sm text-foreground outline-none placeholder:text-muted-subtle focus:border-accent"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <div>
              <label htmlFor="meeting-date" className="mb-1.5 block text-xs font-semibold">
                Date
              </label>
              <input
                id="meeting-date"
                required
                type="date"
                value={form.date}
                onChange={(event) => setForm({ ...form, date: event.target.value })}
                className="w-full rounded-xl border border-border bg-surface-muted/40 p-3 text-sm text-foreground outline-none focus:border-accent"
              />
            </div>

            <div>
              <label htmlFor="meeting-time" className="mb-1.5 block text-xs font-semibold">
                Start Time
              </label>
              <input
                id="meeting-time"
                required
                type="time"
                value={form.time}
                onChange={(event) => setForm({ ...form, time: event.target.value })}
                className="w-full rounded-xl border border-border bg-surface-muted/40 p-3 text-sm text-foreground outline-none focus:border-accent"
              />
            </div>

            <div>
              <label htmlFor="meeting-end-time" className="mb-1.5 block text-xs font-semibold">
                End Time
              </label>
              <input
                id="meeting-end-time"
                required
                type="time"
                value={form.endTime}
                onChange={(event) => setForm({ ...form, endTime: event.target.value })}
                className="w-full rounded-xl border border-border bg-surface-muted/40 p-3 text-sm text-foreground outline-none focus:border-accent"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <div>
              <label htmlFor="meeting-type" className="mb-1.5 block text-xs font-semibold">
                Type
              </label>
              <select
                id="meeting-type"
                value={form.meetingType}
                onChange={(event) =>
                  setForm({ ...form, meetingType: event.target.value as MeetingType })
                }
                className="w-full rounded-xl border border-border bg-surface p-3 text-sm text-foreground outline-none focus:border-accent"
              >
                <option value="Client Call">Client Call</option>
                <option value="Review">Review</option>
                <option value="Onboarding">Onboarding</option>
                <option value="Strategy">Strategy</option>
                <option value="Other">Other</option>
              </select>
            </div>

            <div>
              <label htmlFor="meeting-platform" className="mb-1.5 block text-xs font-semibold">
                Platform
              </label>
              <select
                id="meeting-platform"
                value={form.platform}
                onChange={(event) =>
                  setForm({ ...form, platform: event.target.value as MeetingPlatform })
                }
                className="w-full rounded-xl border border-border bg-surface p-3 text-sm text-foreground outline-none focus:border-accent"
              >
                <option value="Google Meet">Google Meet</option>
                <option value="Zoom">Zoom</option>
                <option value="Microsoft Teams">Microsoft Teams</option>
                <option value="In Person">In Person</option>
                <option value="Other">Other</option>
              </select>
            </div>

            <div>
              <label htmlFor="meeting-status" className="mb-1.5 block text-xs font-semibold">
                Status
              </label>
              <select
                id="meeting-status"
                value={form.status}
                onChange={(event) =>
                  setForm({ ...form, status: event.target.value as MeetingStatus })
                }
                className="w-full rounded-xl border border-border bg-surface p-3 text-sm text-foreground outline-none focus:border-accent"
              >
                <option value="Upcoming">Upcoming</option>
                <option value="Completed">Completed</option>
                <option value="Cancelled">Cancelled</option>
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label htmlFor="meeting-url" className="mb-1.5 block text-xs font-semibold">
                Meeting Link <span className="font-normal text-muted">(optional)</span>
              </label>
              <input
                id="meeting-url"
                type="url"
                placeholder="https://meet.google.com/..."
                value={form.meetingLink}
                onChange={(event) => setForm({ ...form, meetingLink: event.target.value })}
                className="w-full rounded-xl border border-border bg-surface-muted/40 p-3 text-sm text-foreground outline-none placeholder:text-muted-subtle focus:border-accent"
              />
            </div>

            <div>
              <label htmlFor="meeting-location" className="mb-1.5 block text-xs font-semibold">
                Location / Venue <span className="font-normal text-muted">(optional)</span>
              </label>
              <input
                id="meeting-location"
                type="text"
                placeholder="Office, Conference Room..."
                value={form.location}
                onChange={(event) => setForm({ ...form, location: event.target.value })}
                className="w-full rounded-xl border border-border bg-surface-muted/40 p-3 text-sm text-foreground outline-none placeholder:text-muted-subtle focus:border-accent"
              />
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
