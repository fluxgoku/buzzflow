import { businessApiClient, buildWorkspaceHeaders } from "./business-api";

export type NotificationType = "info" | "success" | "warning" | "error";
export type NotificationCategory =
  | "customer"
  | "invoice"
  | "payment"
  | "meeting"
  | "task"
  | "system";
export type NotificationPriority = "low" | "normal" | "high" | "urgent";

export interface NotificationItem {
  id: string;
  title: string;
  message: string;
  notification_type: NotificationType;
  category: NotificationCategory;
  priority: NotificationPriority;
  is_read: boolean;
  read_at: string | null;
  metadata: Record<string, unknown>;
  created_at: string | null;
  updated_at: string | null;
}

export interface NotificationListResponse {
  items: NotificationItem[];
  total: number;
  page: number;
  page_size: number;
}

export const notificationsApi = {
  list(
    workspaceId: string,
    params?: { is_read?: boolean; category?: NotificationCategory; page?: number; page_size?: number },
    signal?: AbortSignal
  ) {
    return businessApiClient.get<NotificationListResponse>("/api/v1/notifications", {
      headers: buildWorkspaceHeaders(workspaceId),
      params: {
        is_read: params?.is_read !== undefined ? String(params.is_read) : undefined,
        category: params?.category,
        page: params?.page ?? 1,
        page_size: params?.page_size ?? 20,
      },
      signal,
    });
  },

  unreadCount(workspaceId: string, signal?: AbortSignal) {
    return businessApiClient.get<{ unread_count: number }>("/api/v1/notifications/unread-count", {
      headers: buildWorkspaceHeaders(workspaceId),
      signal,
    });
  },

  markAsRead(workspaceId: string, notificationId: string) {
    return businessApiClient.patch<NotificationItem>(
      `/api/v1/notifications/${encodeURIComponent(notificationId)}/read`,
      undefined,
      { headers: buildWorkspaceHeaders(workspaceId) }
    );
  },

  markAllAsRead(workspaceId: string) {
    return businessApiClient.patch<{ updated_count: number }>(
      "/api/v1/notifications/read-all",
      undefined,
      { headers: buildWorkspaceHeaders(workspaceId) }
    );
  },

  remove(workspaceId: string, notificationId: string) {
    return businessApiClient.delete<void>(
      `/api/v1/notifications/${encodeURIComponent(notificationId)}`,
      { headers: buildWorkspaceHeaders(workspaceId) }
    );
  },
};
