"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useLayoutEffect, useRef } from "react";
import {
  MENU_NAV_ITEMS,
  SETTINGS_NAV_ITEM,
  WORKFLOW_NAV_ITEMS,
  type NavItem,
} from "@/lib/constants";
import { cn } from "@/lib/formatters";
import { NavIcon, XIcon } from "@/components/shared/icons";
import type { WorkspaceOption } from "./workspace-switcher";

function isRouteActive(pathname: string, href: string) {
  if (href === "/") return pathname === "/";
  return pathname === href || pathname.startsWith(`${href}/`);
}

interface SidebarProps {
  mobileOpen: boolean;
  onCloseMobile: () => void;
  desktopOpen: boolean;
  activeWorkspace: WorkspaceOption;
  userLabel: { name: string; subtitle: string; initial: string };
}

export function Sidebar({
  mobileOpen,
  onCloseMobile,
  desktopOpen,
  activeWorkspace,
  userLabel,
}: SidebarProps) {
  const pathname = usePathname();
  const closeButtonRef = useRef<HTMLButtonElement>(null);
  const previousFocusRef = useRef<HTMLElement | null>(null);
  const onCloseRef = useRef(onCloseMobile);
  const mobileOpenRef = useRef(mobileOpen);

  useEffect(() => {
    onCloseRef.current = onCloseMobile;
  }, [onCloseMobile]);

  useEffect(() => {
    mobileOpenRef.current = mobileOpen;
  }, [mobileOpen]);

  // Close mobile drawer if React <Activity> hides this layout.
  useLayoutEffect(() => {
    return () => {
      if (mobileOpenRef.current) onCloseRef.current();
    };
  }, []);

  // Keyboard (Escape), focus management, and scroll lock for mobile drawer.
  useEffect(() => {
    if (!mobileOpen) return;

    previousFocusRef.current =
      document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    closeButtonRef.current?.focus();

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        onCloseRef.current();
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => {
      window.removeEventListener("keydown", handleKeyDown);
      document.body.style.overflow = previousOverflow;
      previousFocusRef.current?.focus();
    };
  }, [mobileOpen]);

  const renderNavItem = (item: NavItem) => {
    const active = item.available && isRouteActive(pathname, item.href);

    if (!item.available) {
      return (
        <div
          key={item.href}
          aria-disabled="true"
          title={`${item.label} — coming soon`}
          className="mb-1 flex cursor-not-allowed items-center justify-between gap-2 rounded-xl px-3 py-2.5 text-sm text-muted-subtle select-none"
        >
          <span className="flex items-center gap-3">
            <NavIcon name={item.icon} className="h-[18px] w-[18px]" />
            <span>{item.label}</span>
          </span>
          <span className="rounded-md bg-surface-muted px-1.5 py-0.5 text-[10px] font-medium text-muted">
            Soon
          </span>
        </div>
      );
    }

    return (
      <Link
        key={item.href}
        href={item.href}
        onClick={onCloseMobile}
        aria-current={active ? "page" : undefined}
        className={cn(
          "mb-1 flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
          active
            ? "bg-accent text-accent-foreground shadow-sm"
            : "text-muted hover:bg-surface-muted hover:text-foreground"
        )}
      >
        <NavIcon name={item.icon} className="h-[18px] w-[18px]" />
        <span>{item.label}</span>
      </Link>
    );
  };

  const sidebarContent = (isDrawer: boolean) => (
    <div className="flex h-full flex-col bg-surface text-foreground">
      {/* Brand */}
      <div className="flex h-[72px] shrink-0 items-center justify-between border-b border-border px-6">
        <Link
          href="/"
          onClick={onCloseMobile}
          className="flex items-center gap-3 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-accent text-lg font-bold text-accent-foreground">
            B
          </div>
          <span className="text-xl font-bold tracking-tight">
            Buzz<span className="text-accent">Flow</span>
          </span>
        </Link>

        {isDrawer && (
          <button
            ref={closeButtonRef}
            type="button"
            onClick={onCloseMobile}
            aria-label="Close navigation menu"
            className="flex h-9 w-9 items-center justify-center rounded-xl text-muted hover:bg-surface-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring md:hidden"
          >
            <XIcon className="h-5 w-5" />
          </button>
        )}
      </div>

      {/* Synced active workspace summary */}
      <div className="p-4">
        <p className="mb-2 px-1 text-[10px] font-semibold uppercase tracking-[0.16em] text-muted-subtle">
          Workspace
        </p>
        <div className="flex items-center gap-3 rounded-xl border border-accent-soft-border bg-accent-soft p-3">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-surface text-sm font-bold text-accent shadow-xs">
            {activeWorkspace.initial}
          </div>
          <div className="min-w-0">
            <p className="truncate text-sm font-semibold">{activeWorkspace.name}</p>
            <p className="truncate text-xs text-muted">{activeWorkspace.plan}</p>
          </div>
        </div>
      </div>

      {/* Navigation */}
      <nav aria-label={isDrawer ? "Mobile primary" : "Primary"} className="flex-1 overflow-y-auto px-3 pb-4">
        <p className="mb-2 px-3 text-[10px] font-semibold uppercase tracking-[0.16em] text-muted-subtle">
          Menu
        </p>
        {MENU_NAV_ITEMS.map(renderNavItem)}

        <p className="mb-2 mt-7 px-3 text-[10px] font-semibold uppercase tracking-[0.16em] text-muted-subtle">
          Workflow
        </p>
        {WORKFLOW_NAV_ITEMS.map(renderNavItem)}
      </nav>

      {/* Footer */}
      <div className="shrink-0 border-t border-border p-3">
        {renderNavItem(SETTINGS_NAV_ITEM)}
        <div className="mt-1 flex items-center gap-3 rounded-xl px-3 py-2.5">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-accent-soft text-sm font-bold text-accent">
            {userLabel.initial}
          </div>
          <div className="min-w-0">
            <p className="truncate text-sm font-semibold">{userLabel.name}</p>
            <p className="truncate text-xs text-muted">{userLabel.subtitle}</p>
          </div>
        </div>
      </div>
    </div>
  );

  return (
    <>
      {/* Desktop collapsible sidebar */}
      <aside
        aria-hidden={!desktopOpen}
        className={cn(
          "fixed inset-y-0 left-0 z-20 hidden w-[245px] border-r border-border transition-transform duration-200 ease-in-out md:block",
          desktopOpen
            ? "md:translate-x-0 md:visible"
            : "md:-translate-x-full md:invisible md:pointer-events-none"
        )}
      >
        {sidebarContent(false)}
      </aside>

      {/* Mobile slide-over drawer */}
      {mobileOpen && (
        <div
          className="fixed inset-0 z-50 flex md:hidden"
          role="dialog"
          aria-modal="true"
          aria-label="Navigation menu"
        >
          <div
            className="fixed inset-0 bg-overlay backdrop-blur-xs"
            onClick={onCloseMobile}
          />
          <aside className="relative z-10 h-full w-[265px] max-w-[85vw] border-r border-border shadow-2xl">
            {sidebarContent(true)}
          </aside>
        </div>
      )}
    </>
  );
}
