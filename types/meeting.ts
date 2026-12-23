import type { EntityId, Timestamps } from "./common";

export type MeetingPlatform =
  | "Google Meet"
  | "Zoom"
  | "Microsoft Teams"
  | "In Person"
  | "Other";

export type MeetingStatus = "Upcoming" | "Completed" | "Cancelled";

export interface Meeting extends Timestamps {
  id: EntityId;
  workspaceId?: EntityId;
  title: string;
  customerId?: EntityId;
  customer: string;
  date: string;
  time: string;
  location: string;
  platform: MeetingPlatform;
  meetingLink: string;
  status: MeetingStatus;
}
