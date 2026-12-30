"use client";

import { useMemo, useState, useSyncExternalStore } from "react";
import { useBuzzFlowData } from "@/components/providers/buzzflow-data-provider";
import { useToast } from "@/components/shared/toast-provider";
import {
  isEndTimeAfterStartTime,
  isValidIsoCalendarDate,
} from "@/lib/business-rules";
import type {
  EntityId,
  Meeting,
  MeetingPlatform,
  MeetingStatus,
  MeetingType,
} from "../types";

export type MeetingSort = "date-asc" | "date-desc" | "title";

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
  description: "",
  customerId: "",
  customer: "",
  date: "",
  time: "",
  endTime: "",
  location: "",
  platform: "Google Meet" as MeetingPlatform,
  meetingType: "Client Call" as MeetingType,
  meetingLink: "",
  status: "Upcoming" as MeetingStatus,
};

export function useMeetings() {
  const { customers, meetings, isMutating, addMeeting, updateMeeting, deleteMeeting } =
    useBuzzFlowData();
  const { showToast } = useToast();

  const [search, setSearch] = useState("");
  const [activeFilter, setActiveFilter] = useState<"All" | MeetingStatus>("All");
  const [typeFilter, setTypeFilter] = useState<"All" | MeetingType>("All");
  const [sortBy, setSortBy] = useState<MeetingSort>("date-asc");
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
    const query = search.trim().toLowerCase();
    const list = meetings.filter((meeting) => {
      const matchesSearch =
        query === "" ||
        `${meeting.title} ${meeting.description ?? ""} ${meeting.customer} ${meeting.location} ${meeting.platform} ${meeting.meetingType ?? ""}`
          .toLowerCase()
          .includes(query);
      const matchesStatus =
        activeFilter === "All" || meeting.status === activeFilter;
      const matchesType =
        typeFilter === "All" || (meeting.meetingType ?? "Other") === typeFilter;
      return matchesSearch && matchesStatus && matchesType;
    });

    return [...list].sort((a, b) => {
      if (sortBy === "title") return a.title.localeCompare(b.title);
      if (sortBy === "date-desc") {
        return `${b.date}T${b.time}`.localeCompare(`${a.date}T${a.time}`);
      }
      return `${a.date}T${a.time}`.localeCompare(`${b.date}T${b.time}`);
    });
  }, [meetings, search, activeFilter, typeFilter, sortBy]);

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
      description: meeting.description ?? "",
      customerId: matched ? String(matched.id) : "",
      customer: meeting.customer,
      date: meeting.date,
      time: meeting.time,
      endTime: meeting.endTime ?? "",
      location: meeting.location,
      platform: meeting.platform,
      meetingType: meeting.meetingType ?? "Client Call",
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

  const submitForm = async (): Promise<boolean> => {
    if (isMutating) return false;
    setFormError(null);

    if (!form.title.trim()) {
      setFormError("Meeting title is required.");
      return false;
    }
    if (!form.customer.trim()) {
      setFormError("Participant name is required.");
      return false;
    }
    if (!isValidIsoCalendarDate(form.date)) {
      setFormError("Please enter a valid meeting date.");
      return false;
    }
    if (!form.time || !form.endTime) {
      setFormError("Both start time and end time are required.");
      return false;
    }
    if (!isEndTimeAfterStartTime(form.time, form.endTime)) {
      setFormError("End time must be after start time.");
      return false;
    }
    if (form.meetingLink && !/^https?:\/\//i.test(form.meetingLink.trim())) {
      setFormError("Please enter a valid meeting URL starting with http:// or https://");
      return false;
    }

    const matched = customers.find((c) => String(c.id) === form.customerId);
    const payload = {
      title: form.title.trim(),
      description: form.description.trim(),
      customerId: matched?.id,
      customer: matched ? matched.name : form.customer.trim(),
      date: form.date,
      time: form.time,
      endTime: form.endTime,
      location: form.location.trim(),
      platform: form.platform,
      meetingType: form.meetingType,
      meetingLink: form.meetingLink.trim(),
      status: form.status,
    };

    const result =
      editingId !== null
        ? await updateMeeting(editingId, payload)
        : await addMeeting(payload);

    if (!result.ok) {
      setFormError(result.error);
      showToast(result.error, "error");
      return false;
    }

    showToast(
      editingId !== null
        ? `Meeting "${payload.title}" updated.`
        : `Meeting "${payload.title}" scheduled.`,
      "success"
    );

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
      showToast(
        `"${meeting.title}" is an in-person meeting${meeting.location ? ` at ${meeting.location}` : ""}.`,
        "info"
      );
    }
  };

  const confirmDelete = async () => {
    if (!deleteTarget || isMutating) return;
    const result = await deleteMeeting(deleteTarget.id);
    if (!result.ok) {
      showToast(result.error, "error");
    } else {
      showToast(`Meeting "${deleteTarget.title}" deleted.`, "success");
    }
    setDeleteTarget(null);
  };

  return {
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
  };
}
