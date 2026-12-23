import type { EntityId, Timestamps } from "./common";

export type TaskStatus = "To Do" | "In Progress" | "Completed";
export type TaskPriority = "Low" | "Medium" | "High" | "Urgent";
export type TaskSource = "Manual" | "Automated";

export interface Task extends Timestamps {
  id: EntityId;
  workspaceId?: EntityId;
  title: string;
  description: string;
  customerId?: EntityId;
  customer: string;
  assignee: string;
  dueDate: string;
  priority: TaskPriority;
  status: TaskStatus;
  source: TaskSource;
}
