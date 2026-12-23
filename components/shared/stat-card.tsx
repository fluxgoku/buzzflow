import type { ComponentType, SVGProps } from "react";
import { cn } from "@/lib/formatters";

export type StatTone = "default" | "accent" | "success" | "warning" | "danger" | "info";

const VALUE_TONES: Record<StatTone, string> = {
  default: "text-foreground",
  accent: "text-accent",
  success: "text-success-fg",
  warning: "text-warning-fg",
  danger: "text-danger-fg",
  info: "text-info-fg",
};

const ICON_TONES: Record<StatTone, string> = {
  default: "bg-surface-muted text-foreground",
  accent: "bg-accent-soft text-accent",
  success: "bg-success-bg text-success-fg",
  warning: "bg-warning-bg text-warning-fg",
  danger: "bg-danger-bg text-danger-fg",
  info: "bg-info-bg text-info-fg",
};

interface StatCardProps {
  label: string;
  value: string | number;
  helper?: string;
  helperTone?: StatTone;
  valueTone?: StatTone;
  icon?: ComponentType<SVGProps<SVGSVGElement>>;
  iconTone?: StatTone;
  highlighted?: boolean;
}

export function StatCard({
  label,
  value,
  helper,
  helperTone = "default",
  valueTone = "default",
  icon: Icon,
  iconTone = "accent",
  highlighted = false,
}: StatCardProps) {
  return (
    <div
      className={cn(
        "rounded-2xl border p-5 transition hover:border-border-strong",
        highlighted
          ? "border-accent-soft-border bg-accent-soft"
          : "border-border bg-surface hover:shadow-sm"
      )}
    >
      <div className="flex items-center justify-between gap-3">
        <p className={cn("text-sm", highlighted ? "font-medium text-accent" : "text-muted")}>
          {label}
        </p>
        {Icon && (
          <div
            className={cn(
              "flex h-10 w-10 shrink-0 items-center justify-center rounded-xl",
              ICON_TONES[iconTone]
            )}
          >
            <Icon className="h-5 w-5" />
          </div>
        )}
      </div>
      <h2 className={cn("mt-3 text-2xl font-bold tracking-tight md:text-3xl", VALUE_TONES[valueTone])}>
        {value}
      </h2>
      {helper && (
        <p className={cn("mt-2 text-xs font-medium", VALUE_TONES[helperTone])}>{helper}</p>
      )}
    </div>
  );
}
