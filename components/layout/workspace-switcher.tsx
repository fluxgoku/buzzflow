"use client";

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { CheckIcon, ChevronDownIcon } from "@/components/shared/icons";
import { cn } from "@/lib/formatters";

export interface WorkspaceOption {
  id: string;
  name: string;
  plan: string;
  initial: string;
}

export const PREVIEW_WORKSPACES: WorkspaceOption[] = [
  { id: "default", name: "My Business", plan: "Free workspace", initial: "M" },
  { id: "studio", name: "Bright Studio", plan: "Demo workspace", initial: "B" },
];

interface WorkspaceSwitcherProps {
  workspaces: WorkspaceOption[];
  selectedId: string;
  onSelect: (id: string) => void;
  isAuthenticated?: boolean;
}

export function WorkspaceSwitcher({
  workspaces,
  selectedId,
  onSelect,
  isAuthenticated = false,
}: WorkspaceSwitcherProps) {
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);

  const selected = workspaces.find((w) => w.id === selectedId) ?? workspaces[0];

  // Reset transient popover if React <Activity> hides this layout.
  useLayoutEffect(() => {
    return () => setOpen(false);
  }, []);

  useEffect(() => {
    if (!open) return;

    const handlePointerDown = (event: MouseEvent) => {
      if (
        containerRef.current &&
        !containerRef.current.contains(event.target as Node)
      ) {
        setOpen(false);
      }
    };

    const handleEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setOpen(false);
        triggerRef.current?.focus();
      }
    };

    document.addEventListener("mousedown", handlePointerDown);
    window.addEventListener("keydown", handleEscape);
    return () => {
      document.removeEventListener("mousedown", handlePointerDown);
      window.removeEventListener("keydown", handleEscape);
    };
  }, [open]);

  return (
    <div ref={containerRef} className="relative">
      <button
        ref={triggerRef}
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        aria-expanded={open}
        aria-haspopup="listbox"
        aria-label={`Active workspace: ${selected.name}. Switch workspace`}
        className="flex h-10 items-center gap-2 rounded-xl border border-border bg-surface px-2.5 text-left text-sm transition hover:border-border-strong hover:bg-surface-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:px-3"
      >
        <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-md bg-accent-soft text-xs font-bold text-accent">
          {selected.initial}
        </span>
        <span className="hidden max-w-[130px] truncate font-medium lg:inline">
          {selected.name}
        </span>
        <ChevronDownIcon
          className={cn(
            "h-3.5 w-3.5 shrink-0 text-muted transition-transform",
            open && "rotate-180"
          )}
        />
      </button>

      {open && (
        <div
          role="listbox"
          aria-label="Select workspace"
          className="absolute right-0 top-[calc(100%+8px)] z-30 w-64 rounded-2xl border border-border bg-surface-elevated p-1.5 shadow-2xl"
        >
          <p className="px-2.5 pb-1.5 pt-1 text-[10px] font-semibold uppercase tracking-[0.16em] text-muted-subtle">
            Workspaces
          </p>
          {workspaces.map((workspace) => {
            const isSelected = workspace.id === selected.id;
            return (
              <button
                key={workspace.id}
                type="button"
                role="option"
                aria-selected={isSelected}
                onClick={() => {
                  onSelect(workspace.id);
                  setOpen(false);
                  triggerRef.current?.focus();
                }}
                className={cn(
                  "flex w-full items-center justify-between gap-2 rounded-xl px-2.5 py-2 text-left transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                  isSelected
                    ? "bg-accent-soft text-accent"
                    : "text-foreground hover:bg-surface-muted"
                )}
              >
                <div className="flex min-w-0 items-center gap-2.5">
                  <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-surface text-xs font-bold text-accent shadow-xs">
                    {workspace.initial}
                  </span>
                  <div className="min-w-0">
                    <p className="truncate text-sm font-medium">{workspace.name}</p>
                    <p className="truncate text-[11px] text-muted">{workspace.plan}</p>
                  </div>
                </div>
                {isSelected && <CheckIcon className="h-4 w-4 shrink-0" />}
              </button>
            );
          })}
          <p className="mt-1 border-t border-border px-2.5 py-1.5 text-[11px] text-muted">
            {isAuthenticated
              ? "Showing workspaces authorized for your account."
              : "Workspace switching is local preview only."}
          </p>
        </div>
      )}
    </div>
  );
}
