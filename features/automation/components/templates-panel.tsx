"use client";

import { CheckIcon, SparklesIcon } from "@/components/shared/icons";
import { StatusBadge } from "@/components/shared/status-badge";
import type { Automation, AutomationTemplatePack } from "../types";

interface TemplatesPanelProps {
  packs: AutomationTemplatePack[];
  automations: Automation[];
  onEnablePack: (packId: string) => void;
}

export function TemplatesPanel({
  packs,
  automations,
  onEnablePack,
}: TemplatesPanelProps) {
  return (
    <section className="space-y-5">
      <div>
        <h2 className="text-2xl font-bold">One-Click Template Packs</h2>
        <p className="mt-1.5 text-sm text-muted">
          Turn on a curated bundle of automations tailored to your workflow in a single click.
        </p>
      </div>

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-3">
        {packs.map((pack) => {
          const included = automations.filter((a) => pack.automationIds.includes(a.id));
          const activeCount = included.filter((a) => a.enabled).length;
          const allEnabled = included.length > 0 && activeCount === included.length;

          return (
            <div
              key={pack.id}
              className="flex flex-col justify-between rounded-2xl border border-border bg-surface p-6 transition hover:border-accent/40 hover:shadow-sm"
            >
              <div>
                <div className="mb-4 flex items-center justify-between gap-2">
                  <StatusBadge label={pack.badge} tone="accent" bordered />
                  <span className="text-xs font-medium text-muted">
                    ~{pack.estimatedMinutesPerWeek} min/wk est.
                  </span>
                </div>

                <h3 className="text-lg font-bold">{pack.name}</h3>
                <p className="mt-1 text-xs font-medium text-accent">{pack.tagline}</p>
                <p className="mt-3 text-sm leading-6 text-muted">{pack.description}</p>

                <ul className="mt-5 space-y-2 border-t border-border pt-4 text-xs">
                  {included.map((item) => (
                    <li
                      key={item.id}
                      className="flex items-center justify-between gap-2"
                    >
                      <span className="flex items-center gap-2 truncate">
                        <span aria-hidden="true">{item.icon}</span>
                        <span className="truncate font-medium">{item.name}</span>
                      </span>
                      <span
                        className={
                          item.enabled ? "font-semibold text-success-fg" : "text-muted"
                        }
                      >
                        {item.enabled ? "On" : "Off"}
                      </span>
                    </li>
                  ))}
                </ul>
              </div>

              <button
                type="button"
                disabled={allEnabled}
                onClick={() => onEnablePack(pack.id)}
                className="mt-6 inline-flex w-full items-center justify-center gap-2 rounded-xl bg-accent px-4 py-3 text-sm font-semibold text-accent-foreground transition hover:bg-accent-hover disabled:cursor-default disabled:bg-success-bg disabled:text-success-fg"
              >
                {allEnabled ? (
                  <>
                    <CheckIcon className="h-4 w-4" />
                    <span>All {included.length} Rules Active</span>
                  </>
                ) : (
                  <>
                    <SparklesIcon className="h-4 w-4" />
                    <span>
                      Enable Pack ({activeCount}/{included.length} on)
                    </span>
                  </>
                )}
              </button>
            </div>
          );
        })}
      </div>
    </section>
  );
}
