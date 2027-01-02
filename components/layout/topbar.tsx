"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { ALL_NAV_ITEMS } from "@/lib/constants";
import { appConfig } from "@/lib/config";
import {
  BellIcon,
  CheckIcon,
  LogOutIcon,
  MenuIcon,
  MoonIcon,
  RefreshCwIcon,
  ShieldCheckIcon,
  SunIcon,
  XIcon,
} from "@/components/shared/icons";
import { useBuzzFlowData } from "@/components/providers/buzzflow-data-provider";
import { useAuth } from "@/features/auth/hooks/use-auth";
import { ApiError } from "@/services/api-error";
import { notificationsApi, type NotificationItem } from "@/services/notifications-api";
import { useTheme } from "./theme-provider";
import { WorkspaceSwitcher, type WorkspaceOption } from "./workspace-switcher";

function getActiveMeta(pathname: string) {
  if (pathname === "/") {
    return ALL_NAV_ITEMS[0];
  }
  return (
    ALL_NAV_ITEMS.find(
      (item) => item.href !== "/" && (pathname === item.href || pathname.startsWith(`${item.href}/`))
    ) ?? {
      label: "BuzzFlow",
      subtitle: "Business management workspace",
    }
  );
}

function getSafeHref(metadata: Record<string, unknown> | undefined): string | null {
  const raw = metadata?.href;
  if (typeof raw !== "string") return null;
  if (raw.startsWith("/") && !raw.startsWith("//")) return raw;
  return null;
}

interface TopbarProps {
  onOpenMobileMenu: () => void;
  desktopSidebarOpen: boolean;
  onToggleDesktopSidebar: () => void;
  workspaces: WorkspaceOption[];
  selectedWorkspaceId: string;
  onSelectWorkspace: (id: string) => void;
  userLabel: { name: string; subtitle: string; initial: string };
}

export function Topbar({
  onOpenMobileMenu,
  desktopSidebarOpen,
  onToggleDesktopSidebar,
  workspaces,
  selectedWorkspaceId,
  onSelectWorkspace,
  userLabel,
}: TopbarProps) {
  const pathname = usePathname();
  const router = useRouter();
  const { theme, toggleTheme } = useTheme();
  const { status, logout, refreshSession } = useAuth();
  const { invoices, meetings, tasks } = useBuzzFlowData();
  const meta = getActiveMeta(pathname);

  const liveNotificationsEnabled =
    !appConfig.useMockData &&
    Boolean(appConfig.apiBaseUrl) &&
    status === "authenticated" &&
    Boolean(selectedWorkspaceId);

  const mockNotifications = useMemo<NotificationItem[]>(() => {
    const invoicePriority: Record<string, number> = {
      Overdue: 0,
      "Partially Paid": 1,
      Pending: 2,
    };
    const nowIso = null;
    return [
      ...invoices
        .filter((inv) => inv.status !== "Paid" && inv.status !== "Draft")
        .sort((a, b) => (invoicePriority[a.status] ?? 9) - (invoicePriority[b.status] ?? 9))
        .slice(0, 1)
        .map<NotificationItem>((inv) => ({
          id: `inv-${inv.id}`,
          title:
            inv.status === "Overdue"
              ? "Invoice overdue"
              : inv.status === "Partially Paid"
                ? "Invoice partially paid"
                : "Invoice pending",
          message: `${inv.invoiceNo} · ${inv.customer}`,
          notification_type: inv.status === "Overdue" ? "warning" : "info",
          category: "invoice",
          priority: inv.status === "Overdue" ? "high" : "normal",
          is_read: false,
          read_at: null,
          metadata: { href: "/invoices" },
          created_at: nowIso,
          updated_at: nowIso,
        })),
      ...meetings
        .filter((mtg) => mtg.status === "Upcoming")
        .slice(0, 1)
        .map<NotificationItem>((mtg) => ({
          id: `mtg-${mtg.id}`,
          title: "Upcoming meeting",
          message: `${mtg.title} · ${mtg.customer}`,
          notification_type: "info",
          category: "meeting",
          priority: "normal",
          is_read: false,
          read_at: null,
          metadata: { href: "/meetings" },
          created_at: nowIso,
          updated_at: nowIso,
        })),
      ...tasks
        .filter((task) => task.status !== "Completed")
        .slice(0, 1)
        .map<NotificationItem>((task) => ({
          id: `tsk-${task.id}`,
          title: "Task priority",
          message: task.title,
          notification_type: "info",
          category: "task",
          priority: "normal",
          is_read: false,
          read_at: null,
          metadata: { href: "/tasks" },
          created_at: nowIso,
          updated_at: nowIso,
        })),
    ];
  }, [invoices, meetings, tasks]);

  const [notificationsOpen, setNotificationsOpen] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);

  // Mock-mode local read/dismiss tracking
  const [mockReadIds, setMockReadIds] = useState<string[]>([]);
  const [mockDismissedIds, setMockDismissedIds] = useState<string[]>([]);

  // Live API-mode state keyed by workspaceId so switching workspaces never flashes stale items.
  const [apiState, setApiState] = useState<{
    workspaceId: string;
    items: NotificationItem[];
    unread: number;
    error: string | null;
  }>({ workspaceId: "", items: [], unread: 0, error: null });
  const [apiLoading, setApiLoading] = useState(false);
  const [busyIds, setBusyIds] = useState<string[]>([]);
  const [markingAll, setMarkingAll] = useState(false);

  const apiItems = useMemo(
    () => (apiState.workspaceId === selectedWorkspaceId ? apiState.items : []),
    [apiState, selectedWorkspaceId]
  );
  const apiUnread = apiState.workspaceId === selectedWorkspaceId ? apiState.unread : 0;
  const apiError = apiState.workspaceId === selectedWorkspaceId ? apiState.error : null;

  const loadNotifications = useCallback(
    async (signal?: AbortSignal) => {
      if (!liveNotificationsEnabled) return;
      setApiLoading(true);
      try {
        const [listRes, countRes] = await Promise.all([
          notificationsApi.list(selectedWorkspaceId, { page: 1, page_size: 15 }, signal),
          notificationsApi.unreadCount(selectedWorkspaceId, signal),
        ]);
        if (signal?.aborted) return;
        setApiState({
          workspaceId: selectedWorkspaceId,
          items: listRes.items,
          unread: countRes.unread_count,
          error: null,
        });
      } catch (err) {
        if (signal?.aborted) return;
        if (err instanceof ApiError && err.status === 401) {
          void refreshSession();
        }
        setApiState((prev) => ({
          workspaceId: selectedWorkspaceId,
          items: prev.workspaceId === selectedWorkspaceId ? prev.items : [],
          unread: prev.workspaceId === selectedWorkspaceId ? prev.unread : 0,
          error: err instanceof Error ? err.message : "Failed to load notifications.",
        }));
      } finally {
        if (!signal?.aborted) setApiLoading(false);
      }
    },
    [liveNotificationsEnabled, selectedWorkspaceId, refreshSession]
  );

  useEffect(() => {
    if (!liveNotificationsEnabled) return;
    const controller = new AbortController();

    Promise.all([
      notificationsApi.list(selectedWorkspaceId, { page: 1, page_size: 15 }, controller.signal),
      notificationsApi.unreadCount(selectedWorkspaceId, controller.signal),
    ])
      .then(([listRes, countRes]) => {
        if (controller.signal.aborted) return;
        setApiState({
          workspaceId: selectedWorkspaceId,
          items: listRes.items,
          unread: countRes.unread_count,
          error: null,
        });
      })
      .catch((err) => {
        if (controller.signal.aborted) return;
        if (err instanceof ApiError && err.status === 401) {
          void refreshSession();
        }
        setApiState({
          workspaceId: selectedWorkspaceId,
          items: [],
          unread: 0,
          error: err instanceof Error ? err.message : "Failed to load notifications.",
        });
      });

    // Lightweight 30s polling only while the tab is visible (no WebSockets needed yet).
    const interval = window.setInterval(() => {
      if (document.visibilityState !== "visible") return;
      void notificationsApi
        .unreadCount(selectedWorkspaceId)
        .then((res) =>
          setApiState((prev) =>
            prev.workspaceId === selectedWorkspaceId
              ? { ...prev, unread: res.unread_count }
              : prev
          )
        )
        .catch((err) => {
          if (err instanceof ApiError && err.status === 401) {
            void refreshSession();
          }
        });
    }, 30_000);

    return () => {
      controller.abort();
      window.clearInterval(interval);
    };
  }, [liveNotificationsEnabled, selectedWorkspaceId, refreshSession]);

  const visibleNotifications = useMemo<NotificationItem[]>(() => {
    if (liveNotificationsEnabled) return apiItems;
    const dismissed = new Set(mockDismissedIds);
    const read = new Set(mockReadIds);
    return mockNotifications
      .filter((n) => !dismissed.has(n.id))
      .map((n) => ({ ...n, is_read: read.has(n.id) }));
  }, [liveNotificationsEnabled, apiItems, mockNotifications, mockDismissedIds, mockReadIds]);

  const unreadCount = liveNotificationsEnabled
    ? apiUnread
    : visibleNotifications.filter((n) => !n.is_read).length;

  const handleMarkRead = async (id: string) => {
    if (!liveNotificationsEnabled) {
      setMockReadIds((prev) => (prev.includes(id) ? prev : [...prev, id]));
      return;
    }
    if (busyIds.includes(id)) return;
    setBusyIds((prev) => [...prev, id]);
    try {
      const updated = await notificationsApi.markAsRead(selectedWorkspaceId, id);
      setApiState((prev) => {
        if (prev.workspaceId !== selectedWorkspaceId) return prev;
        const wasUnread = prev.items.some((item) => item.id === id && !item.is_read);
        return {
          ...prev,
          items: prev.items.map((item) => (item.id === id ? updated : item)),
          unread: wasUnread ? Math.max(0, prev.unread - 1) : prev.unread,
          error: null,
        };
      });
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        void refreshSession();
      }
      setApiState((prev) =>
        prev.workspaceId === selectedWorkspaceId
          ? {
              ...prev,
              error: err instanceof Error ? err.message : "Could not mark notification as read.",
            }
          : prev
      );
    } finally {
      setBusyIds((prev) => prev.filter((item) => item !== id));
    }
  };

  const handleMarkAllRead = async () => {
    if (!liveNotificationsEnabled) {
      setMockReadIds(mockNotifications.map((n) => n.id));
      return;
    }
    if (markingAll) return;
    setMarkingAll(true);
    try {
      await notificationsApi.markAllAsRead(selectedWorkspaceId);
      const countRes = await notificationsApi
        .unreadCount(selectedWorkspaceId)
        .catch(() => ({ unread_count: 0 }));
      setApiState((prev) =>
        prev.workspaceId === selectedWorkspaceId
          ? {
              ...prev,
              items: prev.items.map((item) => ({ ...item, is_read: true })),
              unread: countRes.unread_count,
              error: null,
            }
          : prev
      );
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        void refreshSession();
      }
      setApiState((prev) =>
        prev.workspaceId === selectedWorkspaceId
          ? {
              ...prev,
              error:
                err instanceof Error
                  ? err.message
                  : "Could not mark all notifications as read.",
            }
          : prev
      );
    } finally {
      setMarkingAll(false);
    }
  };

  const handleDelete = async (item: NotificationItem) => {
    if (!liveNotificationsEnabled) {
      setMockDismissedIds((prev) => (prev.includes(item.id) ? prev : [...prev, item.id]));
      return;
    }
    if (busyIds.includes(item.id)) return;
    setBusyIds((prev) => [...prev, item.id]);
    try {
      await notificationsApi.remove(selectedWorkspaceId, item.id);
      setApiState((prev) => {
        if (prev.workspaceId !== selectedWorkspaceId) return prev;
        return {
          ...prev,
          items: prev.items.filter((n) => n.id !== item.id),
          unread: !item.is_read ? Math.max(0, prev.unread - 1) : prev.unread,
          error: null,
        };
      });
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        void refreshSession();
      }
      setApiState((prev) =>
        prev.workspaceId === selectedWorkspaceId
          ? {
              ...prev,
              error: err instanceof Error ? err.message : "Could not delete notification.",
            }
          : prev
      );
    } finally {
      setBusyIds((prev) => prev.filter((id) => id !== item.id));
    }
  };

  const notifRef = useRef<HTMLDivElement>(null);
  const notifTriggerRef = useRef<HTMLButtonElement>(null);
  const profileRef = useRef<HTMLDivElement>(null);
  const profileTriggerRef = useRef<HTMLButtonElement>(null);

  useLayoutEffect(() => {
    return () => {
      setNotificationsOpen(false);
      setProfileOpen(false);
    };
  }, []);

  useEffect(() => {
    if (!notificationsOpen && !profileOpen) return;

    const handlePointerDown = (event: MouseEvent) => {
      if (notifRef.current && !notifRef.current.contains(event.target as Node)) {
        setNotificationsOpen(false);
      }
      if (profileRef.current && !profileRef.current.contains(event.target as Node)) {
        setProfileOpen(false);
      }
    };

    const handleEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        if (notificationsOpen) {
          setNotificationsOpen(false);
          notifTriggerRef.current?.focus();
        }
        if (profileOpen) {
          setProfileOpen(false);
          profileTriggerRef.current?.focus();
        }
      }
    };

    document.addEventListener("mousedown", handlePointerDown);
    window.addEventListener("keydown", handleEscape);
    return () => {
      document.removeEventListener("mousedown", handlePointerDown);
      window.removeEventListener("keydown", handleEscape);
    };
  }, [notificationsOpen, profileOpen]);

  return (
    <header className="sticky top-0 z-10 flex h-[72px] items-center justify-between gap-3 border-b border-border bg-surface/95 px-4 backdrop-blur-md sm:px-6 md:px-9">
      <div className="flex min-w-0 items-center gap-3">
        <button
          type="button"
          onClick={() => {
            if (typeof window !== "undefined" && window.matchMedia("(min-width: 768px)").matches) {
              onToggleDesktopSidebar();
            } else {
              onOpenMobileMenu();
            }
          }}
          aria-label={desktopSidebarOpen ? "Hide sidebar" : "Show sidebar"}
          aria-expanded={desktopSidebarOpen}
          title={desktopSidebarOpen ? "Hide sidebar" : "Show sidebar"}
          className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-border text-muted transition hover:bg-surface-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <MenuIcon className="h-5 w-5" />
        </button>

        <div className="min-w-0">
          <h2 className="truncate text-lg font-semibold leading-tight">{meta.label}</h2>
          <p className="hidden truncate text-xs text-muted sm:block">{meta.subtitle}</p>
        </div>
      </div>

      <div className="flex items-center gap-2 sm:gap-2.5">
        {/* Shared Workspace Selector */}
        <WorkspaceSwitcher
          workspaces={workspaces}
          selectedId={selectedWorkspaceId}
          onSelect={onSelectWorkspace}
          isAuthenticated={status === "authenticated"}
        />

        {/* Theme Toggle */}
        <button
          type="button"
          onClick={toggleTheme}
          aria-label={theme === "dark" ? "Switch to light mode" : "Switch to dark mode"}
          title={theme === "dark" ? "Switch to light mode" : "Switch to dark mode"}
          className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-border bg-surface text-muted transition hover:border-border-strong hover:bg-surface-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          {theme === "dark" ? (
            <SunIcon className="h-[18px] w-[18px]" />
          ) : (
            <MoonIcon className="h-[18px] w-[18px]" />
          )}
        </button>

        {/* Notifications */}
        <div ref={notifRef} className="relative">
          <button
            ref={notifTriggerRef}
            type="button"
            onClick={() => {
              const nextOpen = !notificationsOpen;
              setNotificationsOpen(nextOpen);
              setProfileOpen(false);
              if (nextOpen && liveNotificationsEnabled) {
                void loadNotifications();
              }
            }}
            aria-label={unreadCount > 0 ? `Notifications (${unreadCount} unread)` : "Notifications"}
            aria-expanded={notificationsOpen}
            aria-haspopup="true"
            className="relative flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-border bg-surface text-muted transition hover:border-border-strong hover:bg-surface-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <BellIcon className="h-[18px] w-[18px]" />
            {unreadCount > 0 && (
              <span
                aria-hidden="true"
                className="absolute -right-1 -top-1 flex h-[18px] min-w-[18px] items-center justify-center rounded-full bg-accent px-1 text-[10px] font-semibold leading-none text-accent-foreground shadow-sm"
              >
                {unreadCount > 9 ? "9+" : unreadCount}
              </span>
            )}
          </button>

          {notificationsOpen && (
            <div
              role="region"
              aria-label="Notifications"
              className="absolute right-0 top-[calc(100%+8px)] z-30 w-80 max-w-[calc(100vw-2rem)] rounded-2xl border border-border bg-surface-elevated p-3 shadow-2xl"
            >
              <div className="mb-2 flex items-center justify-between px-2 pt-1">
                <div className="flex items-center gap-2">
                  <p className="text-sm font-semibold">Notifications</p>
                  {unreadCount > 0 && (
                    <span className="rounded-full bg-accent-soft px-1.5 py-0.5 text-[10px] font-semibold text-accent">
                      {unreadCount} new
                    </span>
                  )}
                </div>
                <div className="flex items-center gap-2">
                  {liveNotificationsEnabled && (
                    <button
                      type="button"
                      onClick={() => void loadNotifications()}
                      aria-label="Refresh notifications"
                      title="Refresh notifications"
                      className="rounded p-1 text-muted transition hover:bg-surface-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    >
                      <RefreshCwIcon className={`h-3.5 w-3.5 ${apiLoading ? "animate-spin" : ""}`} />
                    </button>
                  )}
                  {unreadCount > 0 && (
                    <button
                      type="button"
                      disabled={markingAll}
                      onClick={() => void handleMarkAllRead()}
                      className="rounded text-xs font-medium text-accent hover:underline disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    >
                      {markingAll ? "Marking…" : "Mark all read"}
                    </button>
                  )}
                </div>
              </div>

              {apiError && (
                <div
                  role="alert"
                  className="mb-2 flex items-center justify-between gap-2 rounded-xl border border-danger-border bg-danger-bg px-2.5 py-2 text-xs text-danger-fg"
                >
                  <span className="truncate">{apiError}</span>
                  <button
                    type="button"
                    onClick={() => void loadNotifications()}
                    className="shrink-0 font-semibold underline"
                  >
                    Retry
                  </button>
                </div>
              )}

              <div className="max-h-80 space-y-1 overflow-y-auto">
                {apiLoading && visibleNotifications.length === 0 ? (
                  <p className="px-2.5 py-6 text-center text-xs text-muted">
                    Loading notifications…
                  </p>
                ) : visibleNotifications.length > 0 ? (
                  visibleNotifications.map((item) => {
                    const href = getSafeHref(item.metadata);
                    return (
                      <div
                        key={item.id}
                        className={`group flex items-start gap-2 rounded-xl px-2.5 py-2.5 transition ${
                          item.is_read
                            ? "opacity-75 hover:bg-surface-muted"
                            : "bg-accent-soft/35 hover:bg-accent-soft/55"
                        }`}
                      >
                        <span
                          aria-hidden="true"
                          className={`mt-1.5 h-2 w-2 shrink-0 rounded-full ${
                            item.is_read ? "bg-transparent" : "bg-accent"
                          }`}
                        />
                        <div className="min-w-0 flex-1">
                          {href ? (
                            <Link
                              href={href}
                              onClick={() => {
                                if (!item.is_read) void handleMarkRead(item.id);
                                setNotificationsOpen(false);
                              }}
                              className="block focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                            >
                              <p className="truncate text-sm font-medium">{item.title}</p>
                              <p className="mt-0.5 line-clamp-2 text-xs text-muted">
                                {item.message}
                              </p>
                            </Link>
                          ) : (
                            <>
                              <p className="truncate text-sm font-medium">{item.title}</p>
                              <p className="mt-0.5 line-clamp-2 text-xs text-muted">
                                {item.message}
                              </p>
                            </>
                          )}
                        </div>
                        <div className="flex shrink-0 items-center gap-0.5">
                          {!item.is_read && (
                            <button
                              type="button"
                              disabled={busyIds.includes(item.id)}
                              onClick={() => void handleMarkRead(item.id)}
                              aria-label="Mark as read"
                              title="Mark as read"
                              className="rounded-lg p-1 text-muted transition hover:bg-surface-muted hover:text-accent disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                            >
                              <CheckIcon className="h-3.5 w-3.5" />
                            </button>
                          )}
                          <button
                            type="button"
                            disabled={busyIds.includes(item.id)}
                            onClick={() => void handleDelete(item)}
                            aria-label="Dismiss notification"
                            title="Dismiss"
                            className="rounded-lg p-1 text-muted transition hover:bg-surface-muted hover:text-danger-fg disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                          >
                            <XIcon className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </div>
                    );
                  })
                ) : (
                  <p className="px-2.5 py-6 text-center text-xs text-muted">
                    You&apos;re all caught up.
                  </p>
                )}
              </div>
              <p className="mt-2 border-t border-border px-2 pt-2 text-[11px] text-muted">
                {liveNotificationsEnabled
                  ? "Synced with workspace notifications API."
                  : "Preview mode · derived from workspace records."}
              </p>
            </div>
          )}
        </div>

        {/* Profile Menu */}
        <div ref={profileRef} className="relative">
          <button
            ref={profileTriggerRef}
            type="button"
            onClick={() => {
              setProfileOpen((open) => !open);
              setNotificationsOpen(false);
            }}
            aria-label="User profile menu"
            aria-expanded={profileOpen}
            aria-haspopup="menu"
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-accent text-sm font-semibold text-accent-foreground transition hover:bg-accent-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-surface"
          >
            {userLabel.initial}
          </button>

          {profileOpen && (
            <div
              role="menu"
              aria-label="User profile menu"
              className="absolute right-0 top-[calc(100%+8px)] z-30 w-56 rounded-2xl border border-border bg-surface-elevated p-2 shadow-2xl"
            >
              <div className="border-b border-border px-3 py-2.5">
                <p className="truncate text-sm font-semibold">{userLabel.name}</p>
                <p className="truncate text-xs text-muted">{userLabel.subtitle}</p>
              </div>
              <div className="pt-1.5">
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    toggleTheme();
                    setProfileOpen(false);
                    profileTriggerRef.current?.focus();
                  }}
                  className="flex w-full items-center justify-between rounded-xl px-3 py-2 text-left text-sm transition hover:bg-surface-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <span>Appearance</span>
                  <span className="text-xs capitalize text-muted">{theme}</span>
                </button>
                <div
                  role="menuitem"
                  aria-disabled="true"
                  className="flex items-center justify-between rounded-xl px-3 py-2 text-sm text-muted-subtle"
                >
                  <span>Account settings</span>
                  <span className="text-[10px] font-medium">Soon</span>
                </div>
                <div className="mt-1 border-t border-border pt-1">
                  {status === "authenticated" ? (
                    <button
                      type="button"
                      role="menuitem"
                      onClick={async () => {
                        setProfileOpen(false);
                        await logout();
                        router.replace("/login");
                      }}
                      className="flex w-full items-center gap-2 rounded-xl px-3 py-2 text-left text-sm font-medium text-danger-fg transition hover:bg-danger-bg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    >
                      <LogOutIcon className="h-4 w-4" />
                      <span>Sign out</span>
                    </button>
                  ) : (
                    <Link
                      href="/login"
                      role="menuitem"
                      onClick={() => setProfileOpen(false)}
                      className="flex w-full items-center gap-2 rounded-xl px-3 py-2 text-left text-sm font-medium text-accent transition hover:bg-accent-soft focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    >
                      <ShieldCheckIcon className="h-4 w-4" />
                      <span>Sign in</span>
                    </Link>
                  )}
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </header>
  );
}
