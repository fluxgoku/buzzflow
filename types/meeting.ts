import type { EntityId, Timestamps } from "./common";

export type MeetingPlatform =
  | "Google Meet"
  | "Zoom"
  | "Microsoft Teams"
  | "In Person"
  | "Other";

export type MeetingType =
  | "Client Call"
  | "Review"
  | "Onboarding"
  | "Strategy"
  | "Other";

export type MeetingStatus = "Upcoming" | "Completed" | "Cancelled";

export interface Meeting extends Timestamps {
  id: EntityId;
  workspaceId?: EntityId;
  title: string;
  description?: string;
  customerId?: EntityId;
  customer: string;
  date: string;
  /** Start time (HH:MM 24h) — preserved under existing field name. */
  time: string;
  /** End time (HH:MM 24h). */
  endTime?: string;
  location: string;
  platform: MeetingPlatform;
  meetingType?: MeetingType;
  meetingLink: string;
  status: MeetingStatus;
}
