"use client";

import { useMemo, useState, useSyncExternalStore } from "react";
import { useBuzzFlowData } from "@/components/providers/buzzflow-data-provider";
import type { EntityId, Meeting, MeetingPlatform, MeetingStatus } from "../types";

const noopSubscribe = () => () => {};
const getClientMinute = () => Math.floor(Date.now() / 60000);
const getServerMinute = () => null;

export const MEETING_PLATFORMS: {
  name: MeetingPlatform;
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

export const EMPTY_MEETING_FORM = {
  title: "",
  customerId: "",
  customer: "",
  date: "",
  time: "",
  location: "",
  platform: "Google Meet" as MeetingPlatform,
  meetingLink: "",
  status: "Upcoming" as MeetingStatus,
};

export function useMeetings() {
  const { customers, meetings, addMeeting, updateMeeting, deleteMeeting } =
    useBuzzFlowData();

  const [search, setSearch] = useState("");
  const [activeFilter, setActiveFilter] = useState("All");
  const [showForm, setShowForm] = useState(false);
  const [editingId, setEditingId] = useState<EntityId | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<Meeting | null>(null);
  const [form, setForm] = useState(EMPTY_MEETING_FORM);
  const [formError, setFormError] = useState<string | null>(null);

  const currentMinute = useSyncExternalStore(
    noopSubscribe,
    getClientMinute,
    getServerMinute
  );
  const currentTime = currentMinute === null ? null : currentMinute * 60000;

  const filteredMeetings = useMemo(() => {
    const query = search.toLowerCase();
    return meetings.filter((meeting) => {
      const matchesSearch =
        `${meeting.title} ${meeting.customer} ${meeting.location} ${meeting.platform}`
          .toLowerCase()
          .includes(query);
      const matchesFilter =
        activeFilter === "All" || meeting.status === activeFilter;
      return matchesSearch && matchesFilter;
    });
  }, [meetings, search, activeFilter]);

  const counts = useMemo(
    () => ({
      upcoming: meetings.filter((m) => m.status === "Upcoming").length,
      completed: meetings.filter((m) => m.status === "Completed").length,
      cancelled: meetings.filter((m) => m.status === "Cancelled").length,
    }),
    [meetings]
  );

  const nextMeeting = useMemo(() => {
    if (currentTime === null) return undefined;
    return meetings
      .filter((m) => {
        if (m.status !== "Upcoming") return false;
        return new Date(`${m.date}T${m.time}`).getTime() >= currentTime;
      })
      .sort(
        (a, b) =>
          new Date(`${a.date}T${a.time}`).getTime() -
          new Date(`${b.date}T${b.time}`).getTime()
      )[0];
  }, [meetings, currentTime]);

  const openAddForm = () => {
    setEditingId(null);
    setFormError(null);
    setForm(EMPTY_MEETING_FORM);
    setShowForm(true);
  };

  const openEditForm = (meeting: Meeting) => {
    setEditingId(meeting.id);
    setFormError(null);
    const matched =
      customers.find((c) => c.id === meeting.customerId) ??
      customers.find((c) => c.name === meeting.customer);
    setForm({
      title: meeting.title,
      customerId: matched ? String(matched.id) : "",
      customer: meeting.customer,
      date: meeting.date,
      time: meeting.time,
      location: meeting.location,
      platform: meeting.platform,
      meetingLink: meeting.meetingLink,
      status: meeting.status,
    });
    setShowForm(true);
  };

  const selectCustomer = (customerId: string) => {
    const matched = customers.find((c) => String(c.id) === customerId);
    setForm((prev) => ({
      ...prev,
      customerId,
      customer: matched ? matched.name : prev.customer,
    }));
  };

  const submitForm = (): boolean => {
    setFormError(null);

    if (form.meetingLink && !/^https?:\/\//i.test(form.meetingLink)) {
      setFormError("Please enter a valid meeting URL starting with https://");
      return false;
    }

    const matched = customers.find((c) => String(c.id) === form.customerId);
    const payload = {
      title: form.title,
      customerId: matched?.id,
      customer: matched ? matched.name : form.customer,
      date: form.date,
      time: form.time,
      location: form.location,
      platform: form.platform,
      meetingLink: form.meetingLink,
      status: form.status,
    };

    if (editingId !== null) {
      updateMeeting(editingId, payload);
    } else {
      addMeeting(payload);
    }

    setShowForm(false);
    setEditingId(null);
    setForm(EMPTY_MEETING_FORM);
    return true;
  };

  const openPlatform = (platform: MeetingPlatform) => {
    const selected = MEETING_PLATFORMS.find((item) => item.name === platform);
    if (selected) {
      window.open(selected.url, "_blank", "noopener,noreferrer");
    }
  };

  const joinMeeting = (meeting: Meeting) => {
    if (meeting.meetingLink) {
      window.open(meeting.meetingLink, "_blank", "noopener,noreferrer");
    } else if (meeting.platform !== "In Person") {
      openPlatform(meeting.platform);
    } else {
      setFormError("This is an in-person meeting.");
    }
  };

  return {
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
    confirmDelete: () => {
      if (deleteTarget) deleteMeeting(deleteTarget.id);
    },
  };
}
