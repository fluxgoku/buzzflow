"use client";

import { EmptyState } from "@/components/shared/empty-state";
import { CheckIcon } from "@/components/shared/icons";
import { StatusBadge } from "@/components/shared/status-badge";
import type { AutomationApprovalItem } from "../types";

interface ApprovalsPanelProps {
  items: AutomationApprovalItem[];
  onApprove: (item: AutomationApprovalItem, createTask: boolean) => void;
  onSkip: (item: AutomationApprovalItem) => void;
}

export function ApprovalsPanel({ items, onApprove, onSkip }: ApprovalsPanelProps) {
  return (
    <section className="space-y-5">
      <div>
        <h2 className="text-2xl font-bold">Approval Inbox</h2>
        <p className="mt-1.5 text-sm text-muted">
          Human-in-the-loop review: inspect automated drafts built from your live workspace records before anything runs.
        </p>
      </div>

      {items.length > 0 ? (
        <div className="space-y-4">
          {items.map((item) => (
            <div
              key={item.id}
              className="rounded-2xl border border-border bg-surface p-5 transition hover:border-accent/40 md:p-6"
            >
              <div className="flex flex-col justify-between gap-4 lg:flex-row lg:items-start">
                <div className="flex items-start gap-3.5">
                  <div
                    aria-hidden="true"
                    className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-accent-soft text-xl"
                  >
                    {item.icon}
                  </div>
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <StatusBadge label={item.category} tone="accent" bordered />
                      <span className="text-xs text-muted">{item.automationName}</span>
                    </div>
                    <h3 className="mt-2 text-base font-bold">{item.title}</h3>
                    <p className="mt-0.5 text-xs text-muted">{item.detail}</p>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => onSkip(item)}
                    className="rounded-xl border border-border bg-surface px-4 py-2 text-xs font-semibold text-foreground transition hover:bg-surface-muted"
                  >
                    Skip
                  </button>
                  <button
                    type="button"
                    onClick={() => onApprove(item, false)}
                    className="rounded-xl border border-accent-soft-border bg-accent-soft px-4 py-2 text-xs font-semibold text-accent transition hover:bg-accent/20"
                  >
                    Approve Draft
                  </button>
                  <button
                    type="button"
                    onClick={() => onApprove(item, true)}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-accent px-4 py-2 text-xs font-semibold text-accent-foreground transition hover:bg-accent-hover"
                  >
                    <CheckIcon className="h-3.5 w-3.5" />
                    <span>Approve &amp; Add Task</span>
                  </button>
                </div>
              </div>

              <div className="mt-4 rounded-xl border border-border bg-surface-subtle p-4">
                <p className="text-[10px] font-bold uppercase tracking-wider text-muted-subtle">
                  Message Preview
                </p>
                <p className="mt-1.5 text-sm leading-6 text-foreground">
                  {item.previewMessage}
                </p>
              </div>
            </div>
          ))}
        </div>
      ) : (
        <EmptyState
          message="Approval inbox is clear! Everything awaiting review has been handled."
          bordered
        />
      )}
    </section>
  );
}
