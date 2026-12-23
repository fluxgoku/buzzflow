import type { EntityId } from "./common";

export type ActivityType =
  | "customer"
  | "invoice"
  | "payment"
  | "meeting"
  | "task";

export interface ActivityEvent {
  id: string;
  type: ActivityType;
  title: string;
  detail: string;
  /** Local ISO date (YYYY-MM-DD) or full ISO timestamp */
  date: string;
  /** True when captured from a live user action in the current session */
  isLive?: boolean;
  href: string;
  entityId?: EntityId;
}
