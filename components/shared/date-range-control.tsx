"use client";

import type { DateRangeKey } from "@/features/analytics/types";
import { cn } from "@/lib/formatters";

interface DateRangeControlProps {
  value: DateRangeKey;
  onChange: (next: DateRangeKey) => void;
  id?: string;
}

const OPTIONS: Array<{ key: DateRangeKey; label: string }> = [
  { key: "7d", label: "7 days" },
  { key: "30d", label: "30 days" },
  { key: "90d", label: "90 days" },
  { key: "6m", label: "6 months" },
  { key: "12m", label: "12 months" },
];

export function DateRangeControl({ value, onChange, id }: DateRangeControlProps) {
  return (
    <div
      id={id}
      role="group"
      aria-label="Date range filter"
      className="inline-flex rounded-xl border border-border bg-surface p-1"
    >
      {OPTIONS.map((option) => {
        const active = option.key === value;
        return (
          <button
            key={option.key}
            type="button"
            aria-pressed={active}
            onClick={() => onChange(option.key)}
            className={cn(
              "rounded-lg px-3 py-1.5 text-xs font-semibold transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
              active
                ? "bg-accent text-accent-foreground shadow-xs"
                : "text-muted hover:bg-surface-muted hover:text-foreground"
            )}
          >
            {option.label}
          </button>
        );
      })}
    </div>
  );
}
