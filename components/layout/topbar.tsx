"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { ALL_NAV_ITEMS } from "@/lib/constants";
import { BellIcon, LogOutIcon, MenuIcon, MoonIcon, ShieldCheckIcon, SunIcon } from "@/components/shared/icons";
import { useBuzzFlowData } from "@/components/providers/buzzflow-data-provider";
import { useAuth } from "@/features/auth/hooks/use-auth";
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
  const { status, logout } = useAuth();
  const { invoices, meetings, tasks } = useBuzzFlowData();
  const meta = getActiveMeta(pathname);

  const invoicePriority: Record<string, number> = {
    Overdue: 0,
    "Partially Paid": 1,
    Pending: 2,
  };

  const notifications = [
    ...invoices
      .filter((inv) => inv.status !== "Paid" && inv.status !== "Draft")
      .sort((a, b) => (invoicePriority[a.status] ?? 9) - (invoicePriority[b.status] ?? 9))
      .slice(0, 1)
      .map((inv) => ({
        id: `inv-${inv.id}`,
        title:
          inv.status === "Overdue"
            ? "Invoice overdue"
            : inv.status === "Partially Paid"
              ? "Invoice partially paid"
              : "Invoice pending",
        detail: `${inv.invoiceNo} · ${inv.customer}`,
        href: "/invoices",
      })),
    ...meetings
      .filter((mtg) => mtg.status === "Upcoming")
      .slice(0, 1)
      .map((mtg) => ({
        id: `mtg-${mtg.id}`,
        title: "Upcoming meeting",
        detail: `${mtg.title} · ${mtg.customer}`,
        href: "/meetings",
      })),
    ...tasks
      .filter((task) => task.status !== "Completed")
      .slice(0, 1)
      .map((task) => ({
        id: `tsk-${task.id}`,
        title: "Task priority",
        detail: task.title,
        href: "/tasks",
      })),
  ];

  const [notificationsOpen, setNotificationsOpen] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);
  const [readAll, setReadAll] = useState(false);
  const unreadCount = readAll ? 0 : notifications.length;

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
              setNotificationsOpen((open) => !open);
              setProfileOpen(false);
            }}
            aria-label="Notifications"
            aria-expanded={notificationsOpen}
            aria-haspopup="true"
            className="relative flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-border bg-surface text-muted transition hover:border-border-strong hover:bg-surface-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <BellIcon className="h-[18px] w-[18px]" />
            {unreadCount > 0 && (
              <span
                aria-hidden="true"
                className="absolute right-2 top-2 h-2 w-2 rounded-full bg-accent"
              />
            )}
          </button>

          {notificationsOpen && (
            <div
              role="region"
              aria-label="Notifications"
              className="absolute right-0 top-[calc(100%+8px)] z-30 w-80 max-w-[calc(100vw-2rem)] rounded-2xl border border-border bg-surface-elevated p-3 shadow-2xl"
            >
              <div className="mb-2 flex items-center justify-between px-2 pt-1">
                <p className="text-sm font-semibold">Notifications</p>
                {unreadCount > 0 && (
                  <button
                    type="button"
                    onClick={() => setReadAll(true)}
                    className="rounded text-xs font-medium text-accent hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    Mark all read
                  </button>
                )}
              </div>

              <div className="space-y-1">
                {notifications.length > 0 ? (
                  notifications.map((item) => (
                    <Link
                      key={item.id}
                      href={item.href}
                      onClick={() => setNotificationsOpen(false)}
                      className="block rounded-xl px-2.5 py-2.5 transition hover:bg-surface-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    >
                      <p className="text-sm font-medium">{item.title}</p>
                      <p className="mt-0.5 text-xs text-muted">{item.detail}</p>
                    </Link>
                  ))
                ) : (
                  <p className="px-2.5 py-4 text-center text-xs text-muted">
                    You&apos;re all caught up.
                  </p>
                )}
              </div>
              <p className="mt-2 border-t border-border px-2 pt-2 text-[11px] text-muted">
                Synced with your workspace records.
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
