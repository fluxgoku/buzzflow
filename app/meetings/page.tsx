
"use client";

import { useState, useEffect } from "react";

type Platform =
  | "Google Meet"
  | "Zoom"
  | "Microsoft Teams"
  | "In Person"
  | "Other";

type Meeting = {
  id: number;
  title: string;
  customer: string;
  date: string;
  time: string;
  location: string;
  platform: Platform;
  meetingLink: string;
  status: "Upcoming" | "Completed" | "Cancelled";
};

const platforms: {
  name: Platform;
  description: string;
  icon: string;
  color: string;
  url: string;
}[] = [
  {
    name: "Google Meet",
    description: "Video meetings by Google",
    icon: "G",
    color: "from-blue-500 to-green-400",
    url: "https://meet.google.com/",
  },
  {
    name: "Zoom",
    description: "Connect with your team",
    icon: "Z",
    color: "from-blue-500 to-cyan-400",
    url: "https://zoom.us/start/videomeeting",
  },
  {
    name: "Microsoft Teams",
    description: "Collaborate with your team",
    icon: "T",
    color: "from-indigo-500 to-purple-500",
    url: "https://teams.microsoft.com/",
  },
];

const initialMeetings: Meeting[] = [
  {
    id: 1,
    title: "Project Discussion",
    customer: "Rahul Sharma",
    date: "2026-12-23",
    time: "10:00",
    location: "Online",
    platform: "Google Meet",
    meetingLink: "",
    status: "Upcoming",
  },
  {
    id: 2,
    title: "Business Strategy",
    customer: "Priya Verma",
    date: "2026-12-24",
    time: "14:30",
    location: "Office",
    platform: "In Person",
    meetingLink: "",
    status: "Upcoming",
  },
  {
    id: 3,
    title: "Website Review",
    customer: "Aman Gupta",
    date: "2026-12-18",
    time: "11:00",
    location: "Online",
    platform: "Zoom",
    meetingLink: "",
    status: "Completed",
  },
];

const emptyForm = {
  title: "",
  customer: "",
  date: "",
  time: "",
  location: "",
  platform: "Google Meet" as Platform,
  meetingLink: "",
  status: "Upcoming" as Meeting["status"],
};

export default function MeetingsPage() {
  const [meetings, setMeetings] = useState<Meeting[]>(initialMeetings);
  const [search, setSearch] = useState("");
  const [showForm, setShowForm] = useState(false);
  const [editingId, setEditingId] = useState<number | null>(null);
  const [form, setForm] = useState(emptyForm);
  const [activeFilter, setActiveFilter] = useState("All");

  // Fix for Next.js prerendering
  const [currentTime, setCurrentTime] = useState<number | null>(null);

  useEffect(() => {
    setCurrentTime(Date.now());
  }, []);

  const filteredMeetings = meetings.filter((meeting) => {
    const matchesSearch =
      `${meeting.title} ${meeting.customer} ${meeting.location} ${meeting.platform}`
        .toLowerCase()
        .includes(search.toLowerCase());

    const matchesFilter =
      activeFilter === "All" || meeting.status === activeFilter;

    return matchesSearch && matchesFilter;
  });

  const upcoming = meetings.filter(
    (m) => m.status === "Upcoming"
  ).length;

  const completed = meetings.filter(
    (m) => m.status === "Completed"
  ).length;

  const cancelled = meetings.filter(
    (m) => m.status === "Cancelled"
  ).length;

  const nextMeeting =
    currentTime === null
      ? undefined
      : meetings
          .filter((m) => {
            if (m.status !== "Upcoming") return false;

            return (
              new Date(`${m.date}T${m.time}`).getTime() >= currentTime
            );
          })
          .sort(
            (a, b) =>
              new Date(`${a.date}T${a.time}`).getTime() -
              new Date(`${b.date}T${b.time}`).getTime()
          )[0];

  // Keep the rest of your existing functions and return JSX unchanged.
  function openAddForm() {
    setEditingId(null);
    setForm(emptyForm);
    setShowForm(true);
  }

  function openEditForm(meeting: Meeting) {
    setEditingId(meeting.id);
    setForm({
      title: meeting.title,
      customer: meeting.customer,
      date: meeting.date,
      time: meeting.time,
      location: meeting.location,
      platform: meeting.platform,
      meetingLink: meeting.meetingLink,
      status: meeting.status,
    });
    setShowForm(true);
  }

  function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();

    if (
      form.meetingLink &&
      !/^https?:\/\//i.test(form.meetingLink)
    ) {
      alert("Please enter a valid meeting URL starting with https://");
      return;
    }

    if (editingId !== null) {
      setMeetings((previous) =>
        previous.map((meeting) =>
          meeting.id === editingId
            ? { ...meeting, ...form }
            : meeting
        )
      );
    } else {
      const newMeeting: Meeting = {
        id: Date.now(),
        ...form,
      };

      setMeetings((previous) => [newMeeting, ...previous]);
    }

    setShowForm(false);
    setEditingId(null);
    setForm(emptyForm);
  }

  function deleteMeeting(id: number) {
    if (window.confirm("Are you sure you want to delete this meeting?")) {
      setMeetings((previous) =>
        previous.filter((meeting) => meeting.id !== id)
      );
    }
  }

  function openPlatform(platform: Platform) {
    const selected = platforms.find((p) => p.name === platform);

    if (selected) {
      window.open(selected.url, "_blank", "noopener,noreferrer");
    }
  }

  function joinMeeting(meeting: Meeting) {
    if (meeting.meetingLink) {
      window.open(
        meeting.meetingLink,
        "_blank",
        "noopener,noreferrer"
      );
    } else if (meeting.platform !== "In Person") {
      openPlatform(meeting.platform);
    } else {
      alert("This is an in-person meeting.");
    }
  }

  function getStatusStyle(status: Meeting["status"]) {
    if (status === "Upcoming") {
      return "border-cyan-400/20 bg-cyan-400/10 text-cyan-300";
    }

    if (status === "Completed") {
      return "border-emerald-400/20 bg-emerald-400/10 text-emerald-300";
    }

    return "border-rose-400/20 bg-rose-400/10 text-rose-300";
  }

  function formatDate(date: string) {
    if (!date) return "";
    return new Date(`${date}T00:00:00`).toLocaleDateString("en-IN", {
      day: "2-digit",
      month: "short",
      year: "numeric",
    });
  }

  return (
    <div className="min-h-screen bg-[#080b16] text-white selection:bg-purple-500/30">

      {/* Background effects */}
      <div className="fixed inset-0 pointer-events-none overflow-hidden">
        <div className="absolute -top-40 -left-40 w-96 h-96 bg-purple-600/10 blur-[120px] rounded-full" />
        <div className="absolute top-80 -right-40 w-96 h-96 bg-cyan-500/10 blur-[120px] rounded-full" />
      </div>

      {/* Header */}
      <header className="relative z-10 border-b border-white/[0.07] bg-[#0c1020]/80 backdrop-blur-xl px-5 md:px-10 py-6">
        <div className="max-w-[1450px] mx-auto">

          <button
            onClick={() => (window.location.href = "/")}
            className="text-sm text-purple-300 hover:text-white transition mb-5"
          >
            ← Back to Dashboard
          </button>

          <div className="flex flex-col md:flex-row md:items-center justify-between gap-5">
            <div>
              <div className="flex items-center gap-2 mb-2">
                <span className="w-2 h-2 rounded-full bg-cyan-400 shadow-[0_0_10px_#22d3ee]" />
                <span className="text-[10px] uppercase tracking-[3px] text-cyan-300 font-bold">
                  BuzzFlow Connect
                </span>
              </div>

              <h1 className="text-3xl md:text-4xl font-bold tracking-tight">
                Meeting <span className="text-transparent bg-clip-text bg-gradient-to-r from-purple-400 to-cyan-400">Command Center.</span>
              </h1>

              <p className="text-sm text-slate-400 mt-2">
                Your workspace for scheduling, connecting and collaborating.
              </p>
            </div>

            <button
              onClick={openAddForm}
              className="bg-gradient-to-r from-purple-600 to-indigo-500 hover:from-purple-500 hover:to-indigo-400 px-6 py-3.5 rounded-xl font-semibold text-sm shadow-[0_0_25px_rgba(124,58,237,0.25)] transition hover:-translate-y-0.5"
            >
              + Create Meeting
            </button>
          </div>
        </div>
      </header>

      <main className="relative z-10 max-w-[1450px] mx-auto p-5 md:p-10">

        {/* Platform launch */}
        <section className="mb-9">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h2 className="text-lg font-bold">Quick Connect</h2>
              <p className="text-xs text-slate-500 mt-1">
                Launch your favourite meeting platform
              </p>
            </div>
            <span className="text-[10px] tracking-widest text-slate-500 uppercase">
              External platforms
            </span>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            {platforms.map((platform) => (
              <button
                key={platform.name}
                onClick={() => openPlatform(platform.name)}
                className="group relative overflow-hidden text-left rounded-2xl border border-white/[0.08] bg-[#111729] p-5 hover:border-purple-400/40 transition duration-300 hover:-translate-y-1"
              >
                <div className="absolute -right-8 -top-8 w-32 h-32 rounded-full bg-purple-500/10 blur-3xl group-hover:bg-purple-500/20 transition" />

                <div className="relative flex items-center gap-4">
                  <div className={`w-12 h-12 rounded-xl bg-gradient-to-br ${platform.color} flex items-center justify-center text-xl font-black shadow-lg`}>
                    {platform.icon}
                  </div>

                  <div className="flex-1">
                    <h3 className="font-bold text-sm">{platform.name}</h3>
                    <p className="text-xs text-slate-500 mt-1">
                      {platform.description}
                    </p>
                  </div>

                  <span className="text-cyan-300 text-xl group-hover:translate-x-1 transition">
                    ↗
                  </span>
                </div>

                <p className="relative text-[10px] uppercase tracking-widest text-purple-300 mt-5 font-bold">
                  Launch platform →
                </p>
              </button>
            ))}
          </div>
        </section>

        {/* Next meeting banner */}
        <section className="relative overflow-hidden rounded-3xl border border-purple-400/20 bg-gradient-to-r from-[#241748] via-[#171a39] to-[#102b3c] p-6 md:p-8 mb-8">
          <div className="absolute right-0 top-0 w-80 h-80 bg-purple-500/10 blur-[100px] rounded-full" />

          <div className="relative flex flex-col md:flex-row md:items-center justify-between gap-6">
            <div>
              <div className="flex items-center gap-2 mb-3">
                <span className="w-2 h-2 rounded-full bg-cyan-400 animate-pulse" />
                <span className="text-[10px] uppercase tracking-[3px] font-bold text-cyan-300">
                  Next scheduled meeting
                </span>
              </div>

              {nextMeeting ? (
                <>
                  <h2 className="text-2xl md:text-3xl font-bold">
                    {nextMeeting.title}
                  </h2>
                  <p className="text-sm text-slate-300 mt-2">
                    With {nextMeeting.customer} · {formatDate(nextMeeting.date)} · {nextMeeting.time}
                  </p>
                  <p className="text-xs text-purple-200 mt-2">
                    {nextMeeting.platform}
                  </p>
                </>
              ) : (
                <>
                  <h2 className="text-2xl font-bold">
                    No upcoming meetings
                  </h2>
                  <p className="text-sm text-slate-400 mt-2">
                    Schedule a new meeting to get started.
                  </p>
                </>
              )}
            </div>

            {nextMeeting && (
              <button
                onClick={() => joinMeeting(nextMeeting)}
                className="shrink-0 bg-cyan-400 hover:bg-cyan-300 text-[#07111c] font-bold px-7 py-4 rounded-xl text-sm shadow-[0_0_25px_rgba(34,211,238,0.2)] transition"
              >
                ↗ Join / Open Meeting
              </button>
            )}
          </div>
        </section>

        {/* Stats */}
        <section className="grid grid-cols-1 sm:grid-cols-3 gap-4 mb-8">
          {[
            {
              label: "Upcoming Meetings",
              value: upcoming,
              icon: "◷",
              color: "text-cyan-300",
              glow: "bg-cyan-400/10",
            },
            {
              label: "Completed Meetings",
              value: completed,
              icon: "✓",
              color: "text-emerald-300",
              glow: "bg-emerald-400/10",
            },
            {
              label: "Cancelled Meetings",
              value: cancelled,
              icon: "×",
              color: "text-rose-300",
              glow: "bg-rose-400/10",
            },
          ].map((stat) => (
            <div
              key={stat.label}
              className="relative overflow-hidden rounded-2xl border border-white/[0.07] bg-[#111729] p-5"
            >
              <div className={`absolute right-4 top-4 w-12 h-12 rounded-full ${stat.glow} blur-xl`} />
              <div className="flex justify-between items-center">
                <p className="text-xs text-slate-400">{stat.label}</p>
                <span className={`text-xl ${stat.color}`}>{stat.icon}</span>
              </div>
              <h2 className={`text-4xl font-bold mt-4 ${stat.color}`}>
                {stat.value.toString().padStart(2, "0")}
              </h2>
              <p className="text-[10px] uppercase tracking-widest text-slate-600 mt-2">
                Total recorded
              </p>
            </div>
          ))}
        </section>

        {/* Meeting management */}
        <section className="rounded-2xl border border-white/[0.08] bg-[#111729] overflow-hidden">

          <div className="p-5 md:p-7 border-b border-white/[0.07]">
            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-5">
              <div>
                <h2 className="text-lg font-bold">Meeting Schedule</h2>
                <p className="text-xs text-slate-500 mt-1">
                  Manage your meetings and access your meeting rooms.
                </p>
              </div>

              <input
                type="text"
                placeholder="Search meetings..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                className="w-full lg:w-72 bg-[#0a1020] border border-white/10 rounded-xl px-4 py-3 text-sm text-white outline-none focus:border-purple-400 placeholder:text-slate-600"
              />
            </div>

            <div className="flex flex-wrap gap-2 mt-5">
              {["All", "Upcoming", "Completed", "Cancelled"].map((filter) => (
                <button
                  key={filter}
                  onClick={() => setActiveFilter(filter)}
                  className={`px-4 py-2 rounded-lg text-xs font-semibold transition ${
                    activeFilter === filter
                      ? "bg-purple-500/20 text-purple-300 border border-purple-400/30"
                      : "bg-white/[0.03] text-slate-500 border border-white/[0.05] hover:text-white"
                  }`}
                >
                  {filter}
                </button>
              ))}
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full min-w-[1050px] text-left">
              <thead className="bg-[#0c1222]">
                <tr className="text-[10px] uppercase tracking-widest text-slate-500">
                  <th className="px-6 py-4">Meeting</th>
                  <th className="px-6 py-4">Participant</th>
                  <th className="px-6 py-4">Date & Time</th>
                  <th className="px-6 py-4">Platform</th>
                  <th className="px-6 py-4">Status</th>
                  <th className="px-6 py-4">Actions</th>
                </tr>
              </thead>

              <tbody>
                {filteredMeetings.map((meeting) => (
                  <tr
                    key={meeting.id}
                    className="border-t border-white/[0.05] hover:bg-white/[0.025] transition"
                  >
                    <td className="px-6 py-5">
                      <p className="font-semibold text-sm">
                        {meeting.title}
                      </p>
                      <p className="text-[10px] text-slate-500 mt-1">
                        ID: BF-{meeting.id.toString().slice(-5)}
                      </p>
                    </td>

                    <td className="px-6 py-5 text-sm text-slate-400">
                      {meeting.customer}
                    </td>

                    <td className="px-6 py-5">
                      <p className="text-sm font-medium">
                        {formatDate(meeting.date)}
                      </p>
                      <p className="text-xs text-slate-500 mt-1">
                        {meeting.time}
                      </p>
                    </td>

                    <td className="px-6 py-5">
                      <p className="text-xs font-semibold text-purple-300">
                        {meeting.platform}
                      </p>
                      <p className="text-[10px] text-slate-500 mt-1">
                        {meeting.location || "No location added"}
                      </p>
                    </td>

                    <td className="px-6 py-5">
                      <span className={`inline-flex border px-3 py-1.5 rounded-full text-[10px] font-bold ${getStatusStyle(meeting.status)}`}>
                        {meeting.status}
                      </span>
                    </td>

                    <td className="px-6 py-5">
                      <div className="flex items-center gap-3">
                        {meeting.platform !== "In Person" && (
                          <button
                            onClick={() => joinMeeting(meeting)}
                            className="text-cyan-300 text-xs font-bold hover:text-white"
                          >
                            Join ↗
                          </button>
                        )}

                        <button
                          onClick={() => openEditForm(meeting)}
                          className="text-purple-300 text-xs font-semibold hover:text-white"
                        >
                          Edit
                        </button>

                        <button
                          onClick={() => deleteMeeting(meeting.id)}
                          className="text-rose-400 text-xs font-semibold hover:text-rose-300"
                        >
                          Delete
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}

                {filteredMeetings.length === 0 && (
                  <tr>
                    <td colSpan={6} className="py-14 text-center text-sm text-slate-500">
                      No meetings found. Try another search or create a meeting.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>

          <div className="px-6 py-4 border-t border-white/[0.06] text-xs text-slate-600">
            Showing {filteredMeetings.length} of {meetings.length} meetings
          </div>
        </section>

        <p className="text-center text-[10px] text-slate-700 mt-9 pb-4 tracking-wider">
          BUZZFLOW CONNECT · BUSINESS MEETING MANAGEMENT · 2026
        </p>
      </main>

      {/* Add / Edit Meeting Modal */}
      {showForm && (
        <div className="fixed inset-0 bg-black/80 backdrop-blur-md z-50 flex items-center justify-center p-4">
          <div className="bg-[#111729] border border-purple-400/20 w-full max-w-[580px] rounded-3xl p-6 md:p-8 shadow-[0_0_60px_rgba(124,58,237,0.15)] max-h-[92vh] overflow-y-auto">

            <div className="flex justify-between items-start mb-7">
              <div>
                <span className="text-[10px] tracking-[3px] uppercase text-purple-300 font-bold">
                  BuzzFlow Connect
                </span>
                <h2 className="text-2xl font-bold mt-2">
                  {editingId !== null ? "Edit Meeting" : "Create Meeting"}
                </h2>
                <p className="text-xs text-slate-500 mt-1">
                  Configure your next business connection.
                </p>
              </div>

              <button
                onClick={() => setShowForm(false)}
                className="text-slate-500 hover:text-white text-3xl"
              >
                ×
              </button>
            </div>

            <form onSubmit={handleSubmit} className="space-y-5">

              <div>
                <label className="text-xs font-semibold text-slate-300 block mb-2">
                  Meeting Title
                </label>
                <input
                  required
                  type="text"
                  placeholder="e.g. Project Discussion"
                  value={form.title}
                  onChange={(e) => setForm({ ...form, title: e.target.value })}
                  className="w-full bg-[#0a1020] border border-white/10 rounded-xl p-3.5 text-sm outline-none focus:border-purple-400 placeholder:text-slate-600"
                />
              </div>

              <div>
                <label className="text-xs font-semibold text-slate-300 block mb-2">
                  Customer / Participant
                </label>
                <input
                  required
                  type="text"
                  placeholder="Enter participant name"
                  value={form.customer}
                  onChange={(e) => setForm({ ...form, customer: e.target.value })}
                  className="w-full bg-[#0a1020] border border-white/10 rounded-xl p-3.5 text-sm outline-none focus:border-purple-400 placeholder:text-slate-600"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="text-xs font-semibold text-slate-300 block mb-2">
                    Meeting Date
                  </label>
                  <input
                    required
                    type="date"
                    value={form.date}
                    onChange={(e) => setForm({ ...form, date: e.target.value })}
                    className="w-full bg-[#0a1020] border border-white/10 rounded-xl p-3.5 text-sm outline-none focus:border-purple-400 [color-scheme:dark]"
                  />
                </div>

                <div>
                  <label className="text-xs font-semibold text-slate-300 block mb-2">
                    Meeting Time
                  </label>
                  <input
                    required
                    type="time"
                    value={form.time}
                    onChange={(e) => setForm({ ...form, time: e.target.value })}
                    className="w-full bg-[#0a1020] border border-white/10 rounded-xl p-3.5 text-sm outline-none focus:border-purple-400 [color-scheme:dark]"
                  />
                </div>
              </div>

              <div>
                <label className="text-xs font-semibold text-slate-300 block mb-2">
                  Meeting Platform
                </label>
                <select
                  value={form.platform}
                  onChange={(e) => setForm({ ...form, platform: e.target.value as Platform })}
                  className="w-full bg-[#0a1020] border border-white/10 rounded-xl p-3.5 text-sm outline-none focus:border-purple-400"
                >
                  <option value="Google Meet">Google Meet</option>
                  <option value="Zoom">Zoom</option>
                  <option value="Microsoft Teams">Microsoft Teams</option>
                  <option value="In Person">In Person</option>
                  <option value="Other">Other</option>
                </select>
              </div>

              <div>
                <label className="text-xs font-semibold text-slate-300 block mb-2">
                  Meeting URL
                </label>
                <input
                  type="url"
                  placeholder="https://meet.google.com/..."
                  value={form.meetingLink}
                  onChange={(e) => setForm({ ...form, meetingLink: e.target.value })}
                  className="w-full bg-[#0a1020] border border-white/10 rounded-xl p-3.5 text-sm outline-none focus:border-cyan-400 placeholder:text-slate-600"
                />
                <p className="text-[10px] text-slate-500 mt-2">
                  Paste your actual meeting room link here to enable direct joining.
                </p>
              </div>

              <div>
                <label className="text-xs font-semibold text-slate-300 block mb-2">
                  Location / Venue
                </label>
                <input
                  type="text"
                  placeholder="Office, Conference Room..."
                  value={form.location}
                  onChange={(e) => setForm({ ...form, location: e.target.value })}
                  className="w-full bg-[#0a1020] border border-white/10 rounded-xl p-3.5 text-sm outline-none focus:border-purple-400 placeholder:text-slate-600"
                />
              </div>

              <div>
                <label className="text-xs font-semibold text-slate-300 block mb-2">
                  Meeting Status
                </label>
                <select
                  value={form.status}
                  onChange={(e) => setForm({ ...form, status: e.target.value as Meeting["status"] })}
                  className="w-full bg-[#0a1020] border border-white/10 rounded-xl p-3.5 text-sm outline-none focus:border-purple-400"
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
                  className="flex-1 border border-white/10 text-slate-300 rounded-xl py-3.5 text-sm font-semibold hover:bg-white/5"
                >
                  Cancel
                </button>

                <button
                  type="submit"
                  className="flex-1 bg-gradient-to-r from-purple-600 to-indigo-500 rounded-xl py-3.5 text-sm font-bold hover:from-purple-500 hover:to-indigo-400 shadow-lg shadow-purple-900/20"
                >
                  {editingId !== null ? "Save Changes" : "Create Meeting"}
                </button>
              </div>

            </form>
          </div>
        </div>
      )}
    </div>
  );
}

