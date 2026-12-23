import { cn } from "@/lib/formatters";

export type BadgeTone = "success" | "warning" | "danger" | "info" | "accent" | "neutral";

const TONE_CLASSES: Record<BadgeTone, string> = {
  success: "border-success-border bg-success-bg text-success-fg",
  warning: "border-warning-border bg-warning-bg text-warning-fg",
  danger: "border-danger-border bg-danger-bg text-danger-fg",
  info: "border-info-border bg-info-bg text-info-fg",
  accent: "border-accent-soft-border bg-accent-soft text-accent",
  neutral: "border-border bg-surface-muted text-muted",
};

interface StatusBadgeProps {
  label: string;
  tone?: BadgeTone;
  bordered?: boolean;
  className?: string;
}

export function StatusBadge({
  label,
  tone = "neutral",
  bordered = false,
  className,
}: StatusBadgeProps) {
  return (
    <span
      className={cn(
        "inline-flex items-center rounded-full px-3 py-1 text-xs font-semibold",
        bordered && "border",
        TONE_CLASSES[tone],
        !bordered && "border-transparent",
        className
      )}
    >
      {label}
    </span>
  );
}
