"use client";

import { useState } from "react";
import type { SeriesPoint } from "@/features/analytics/types";
import { cn, formatCurrency } from "@/lib/formatters";

interface BarChartProps {
  points: SeriesPoint[];
  valueMode?: "currency" | "count";
  ariaLabel: string;
  emptyMessage?: string;
  heightClassName?: string;
  barClassName?: string;
  barHoverClassName?: string;
}

export function BarChart({
  points,
  valueMode = "currency",
  ariaLabel,
  emptyMessage = "No recorded activity for this period.",
  heightClassName = "h-[210px]",
  barClassName = "bg-chart-bar",
  barHoverClassName = "hover:bg-chart-bar-hover",
}: BarChartProps) {
  const [activeIndex, setActiveIndex] = useState<number | null>(null);

  const values = points.map((p) => (valueMode === "currency" ? p.amount : p.count));
  const maxValue = values.reduce((max, v) => (v > max ? v : max), 0);
  const hasData = maxValue > 0;

  const formatValue = (value: number) =>
    valueMode === "currency" ? formatCurrency(value) : `${value}`;

  const activePoint = activeIndex !== null ? points[activeIndex] : null;
  const labelStep = points.length > 14 ? Math.ceil(points.length / 7) : 1;
  const dense = points.length > 14;

  if (!hasData) {
    return (
      <div
        role="img"
        aria-label={`${ariaLabel}. ${emptyMessage}`}
        className={cn(
          "flex flex-col items-center justify-center rounded-xl border border-dashed border-border bg-surface-subtle/60 px-6 text-center",
          heightClassName
        )}
      >
        <p className="text-sm font-medium text-muted">{emptyMessage}</p>
        <p className="mt-1 text-xs text-muted-subtle">
          Try selecting a wider date range or adding a new record.
        </p>
      </div>
    );
  }

  return (
    <div className="min-w-0 space-y-3">
      {/* Interactive value readout (works with mouse hover & keyboard focus) */}
      <div className="flex min-h-[22px] items-center justify-between gap-2 text-xs text-muted">
        <span className="truncate">
          {activePoint ? (
            <>
              <strong className="font-semibold text-foreground">
                {activePoint.fullLabel}:
              </strong>{" "}
              {valueMode === "currency"
                ? `${formatCurrency(activePoint.amount)} (${activePoint.count} record${activePoint.count === 1 ? "" : "s"})`
                : `${activePoint.count} invoice${activePoint.count === 1 ? "" : "s"} (${formatCurrency(activePoint.amount)})`}
            </>
          ) : (
            "Hover or focus a bar to inspect period totals."
          )}
        </span>
        <span className="shrink-0 font-medium text-foreground">
          Peak: {formatValue(maxValue)}
        </span>
      </div>

      {/* Chart grid + bars */}
      <div
        role="img"
        aria-label={ariaLabel}
        className={cn(
          "relative flex min-w-0 items-end",
          dense ? "gap-[3px] sm:gap-1" : "gap-1 sm:gap-2",
          heightClassName
        )}
      >
        {/* Subtle horizontal reference lines */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-0 bottom-7 top-0 flex flex-col justify-between"
        >
          <div className="border-t border-dashed border-chart-grid" />
          <div className="border-t border-dashed border-chart-grid" />
          <div className="border-t border-chart-grid" />
        </div>

        {points.map((point, index) => {
          const val = valueMode === "currency" ? point.amount : point.count;
          const pct = val > 0 ? Math.max(4, Math.round((val / maxValue) * 100)) : 0;
          const isFirst = index === 0;
          const isLast = index === points.length - 1;
          const nearLast = !isLast && points.length - 1 - index < Math.ceil(labelStep / 2);
          const showLabel = isLast || (!nearLast && index % labelStep === 0);

          return (
            <div
              key={point.isoKey}
              className="relative z-10 flex h-full min-w-0 flex-1 flex-col items-center justify-end"
            >
              <div className="flex h-[calc(100%-28px)] w-full min-w-0 items-end justify-center">
                <button
                  type="button"
                  onMouseEnter={() => setActiveIndex(index)}
                  onMouseLeave={() => setActiveIndex(null)}
                  onFocus={() => setActiveIndex(index)}
                  onBlur={() => setActiveIndex(null)}
                  aria-label={`${point.fullLabel}: ${formatValue(val)} (${point.count} record${point.count === 1 ? "" : "s"})`}
                  title={`${point.fullLabel}: ${formatValue(val)}`}
                  style={{ height: pct > 0 ? `${pct}%` : "2px" }}
                  className={cn(
                    "w-full max-w-[44px] rounded-t-md transition-all duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                    pct > 0
                      ? cn(barClassName, barHoverClassName)
                      : "bg-border/70"
                  )}
                />
              </div>
              <div className="relative mt-2 h-5 w-full">
                {showLabel && (
                  <span
                    className={cn(
                      "absolute top-0 whitespace-nowrap text-[10px] text-muted sm:text-[11px]",
                      isFirst
                        ? "left-0"
                        : isLast
                          ? "right-0"
                          : "left-1/2 -translate-x-1/2"
                    )}
                  >
                    {point.label}
                  </span>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
