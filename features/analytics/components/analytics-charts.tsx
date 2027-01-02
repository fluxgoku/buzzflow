"use client";

import { useId, useState } from "react";
import type { SeriesPoint } from "../types";
import { cn, formatCurrency } from "@/lib/formatters";

function formatCompactInr(value: number): string {
  if (!Number.isFinite(value) || value === 0) return "₹0";
  const abs = Math.abs(value);
  const sign = value < 0 ? "-" : "";
  if (abs >= 10_000_000) return `${sign}₹${(abs / 10_000_000).toFixed(abs >= 100_000_000 ? 0 : 1)}Cr`;
  if (abs >= 100_000) return `${sign}₹${(abs / 100_000).toFixed(abs >= 1_000_000 ? 1 : 1)}L`;
  if (abs >= 1_000) return `${sign}₹${(abs / 1_000).toFixed(abs >= 10_000 ? 0 : 1)}K`;
  return `${sign}₹${Math.round(abs)}`;
}

// ---------------------------------------------------------------------------
// 1. Mini Sparkline (for KPI cards)
// ---------------------------------------------------------------------------

interface SparklineProps {
  values: number[];
  strokeColor?: string;
  height?: number;
  className?: string;
}

export function Sparkline({
  values,
  strokeColor = "var(--accent)",
  height = 38,
  className,
}: SparklineProps) {
  const gradId = useId().replace(/:/g, "");
  const width = 200;
  const safeValues =
    values.length >= 2 ? values : values.length === 1 ? [0, values[0]] : [0, 0];
  const max = Math.max(...safeValues, 1);
  const min = 0;
  const range = Math.max(1, max - min);
  const padY = 4;

  const coords = safeValues.map((val, idx) => {
    const x = (idx / Math.max(1, safeValues.length - 1)) * width;
    const y = padY + (1 - (val - min) / range) * (height - padY * 2);
    return { x, y };
  });

  const linePath = coords
    .map((pt, i) => `${i === 0 ? "M" : "L"}${pt.x.toFixed(1)},${pt.y.toFixed(1)}`)
    .join(" ");
  const areaPath = `${linePath} L${width},${height} L0,${height} Z`;

  return (
    <svg
      viewBox={`0 0 ${width} ${height}`}
      preserveAspectRatio="none"
      aria-hidden="true"
      className={cn("block w-full overflow-visible", className)}
      style={{ height }}
    >
      <defs>
        <linearGradient id={gradId} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor={strokeColor} stopOpacity="0.32" />
          <stop offset="100%" stopColor={strokeColor} stopOpacity="0.02" />
        </linearGradient>
      </defs>
      <path d={areaPath} fill={`url(#${gradId})`} />
      <path
        d={linePath}
        fill="none"
        stroke={strokeColor}
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
        vectorEffect="non-scaling-stroke"
      />
    </svg>
  );
}

// ---------------------------------------------------------------------------
// 2. Hero Dual-Series Area Chart (Collected Payments vs Billed Invoices)
// ---------------------------------------------------------------------------

interface RevenueAreaChartProps {
  collected: SeriesPoint[];
  billed: SeriesPoint[];
  emptyMessage?: string;
}

export function RevenueAreaChart({
  collected,
  billed,
  emptyMessage = "No revenue activity recorded in this period.",
}: RevenueAreaChartProps) {
  const gradId = useId().replace(/:/g, "");
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);

  const count = Math.max(collected.length, billed.length);
  const maxVal = Math.max(
    ...collected.map((p) => p.amount),
    ...billed.map((p) => p.amount),
    0
  );
  const hasData = maxVal > 0;

  if (count === 0 || !hasData) {
    return (
      <div className="flex h-[240px] flex-col items-center justify-center rounded-xl border border-dashed border-border bg-surface-subtle/50 px-6 text-center">
        <p className="text-sm font-medium text-foreground">No data yet</p>
        <p className="mt-1 max-w-sm text-xs text-muted">{emptyMessage}</p>
      </div>
    );
  }

  const viewW = 720;
  const viewH = 240;
  const padL = 58;
  const padR = 14;
  const padT = 16;
  const padB = 30;
  const plotW = viewW - padL - padR;
  const plotH = viewH - padT - padB;

  const niceMax = maxVal <= 0 ? 100 : Math.ceil((maxVal * 1.12) / 100) * 100;
  const ticks = [0, 0.25, 0.5, 0.75, 1];

  const getX = (idx: number) =>
    count <= 1 ? padL + plotW / 2 : padL + (idx / (count - 1)) * plotW;
  const getY = (val: number) => padT + (1 - val / niceMax) * plotH;

  const buildPath = (series: SeriesPoint[]) =>
    series
      .map((pt, i) => `${i === 0 ? "M" : "L"}${getX(i).toFixed(1)},${getY(pt.amount).toFixed(1)}`)
      .join(" ");

  const collectedLine = buildPath(collected);
  const collectedArea =
    collected.length > 0
      ? `${collectedLine} L${getX(collected.length - 1).toFixed(1)},${(padT + plotH).toFixed(1)} L${getX(0).toFixed(1)},${(padT + plotH).toFixed(1)} Z`
      : "";
  const billedLine = billed.length > 0 ? buildPath(billed) : "";

  const labelStep = Math.max(1, Math.ceil(count / 7));
  const activePoint = hoverIdx !== null ? collected[hoverIdx] : null;
  const activeBilled = hoverIdx !== null ? billed[hoverIdx] : null;

  return (
    <div className="relative w-full select-none">
      <div className="mb-3 flex flex-wrap items-center gap-4 text-xs text-muted">
        <span className="inline-flex items-center gap-2 font-medium text-foreground">
          <span className="h-2.5 w-2.5 rounded-full bg-accent" />
          Collected Payments
        </span>
        <span className="inline-flex items-center gap-2">
          <span className="h-0.5 w-4 border-t-2 border-dashed border-info-fg" />
          Billed Invoices
        </span>
      </div>

      <div className="relative">
        <svg
          viewBox={`0 0 ${viewW} ${viewH}`}
          className="h-[240px] w-full overflow-visible"
          role="img"
          aria-label="Revenue trend chart comparing collected payments and billed invoices"
          onMouseLeave={() => setHoverIdx(null)}
        >
          <defs>
            <linearGradient id={gradId} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="var(--accent)" stopOpacity="0.34" />
              <stop offset="100%" stopColor="var(--accent)" stopOpacity="0.01" />
            </linearGradient>
          </defs>

          {/* Horizontal grid + Y-axis labels */}
          {ticks.map((t) => {
            const y = padT + (1 - t) * plotH;
            return (
              <g key={t}>
                <line
                  x1={padL}
                  y1={y}
                  x2={viewW - padR}
                  y2={y}
                  stroke="var(--chart-grid)"
                  strokeWidth="1"
                  strokeDasharray={t === 0 ? undefined : "3 4"}
                />
                <text
                  x={padL - 8}
                  y={y + 4}
                  textAnchor="end"
                  fill="var(--muted)"
                  fontSize="11"
                >
                  {formatCompactInr(niceMax * t)}
                </text>
              </g>
            );
          })}

          {/* X-axis sparse labels */}
          {collected.map((pt, i) => {
            if (i % labelStep !== 0 && i !== count - 1) return null;
            return (
              <text
                key={pt.isoKey}
                x={getX(i)}
                y={viewH - 6}
                textAnchor={i === 0 ? "start" : i === count - 1 ? "end" : "middle"}
                fill="var(--muted)"
                fontSize="11"
              >
                {pt.label}
              </text>
            );
          })}

          {/* Collected gradient area & line */}
          {collectedArea && <path d={collectedArea} fill={`url(#${gradId})`} />}
          {billedLine && (
            <path
              d={billedLine}
              fill="none"
              stroke="var(--info-fg)"
              strokeWidth="1.8"
              strokeDasharray="5 5"
              strokeLinecap="round"
              strokeLinejoin="round"
              opacity="0.85"
            />
          )}
          {collectedLine && (
            <path
              d={collectedLine}
              fill="none"
              stroke="var(--accent)"
              strokeWidth="2.5"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          )}

          {/* Hover vertical guideline + dots */}
          {hoverIdx !== null && activePoint && (
            <g>
              <line
                x1={getX(hoverIdx)}
                y1={padT}
                x2={getX(hoverIdx)}
                y2={padT + plotH}
                stroke="var(--border-strong)"
                strokeWidth="1"
                strokeDasharray="3 3"
              />
              {activeBilled && (
                <circle
                  cx={getX(hoverIdx)}
                  cy={getY(activeBilled.amount)}
                  r="4"
                  fill="var(--surface)"
                  stroke="var(--info-fg)"
                  strokeWidth="2"
                />
              )}
              <circle
                cx={getX(hoverIdx)}
                cy={getY(activePoint.amount)}
                r="5"
                fill="var(--accent)"
                stroke="var(--surface)"
                strokeWidth="2"
              />
            </g>
          )}

          {/* Invisible hover hit targets */}
          {collected.map((pt, i) => {
            const x = getX(i);
            const sliceW = count <= 1 ? plotW : plotW / (count - 1);
            return (
              <rect
                key={pt.isoKey}
                x={Math.max(padL, x - sliceW / 2)}
                y={padT}
                width={Math.min(plotW, sliceW)}
                height={plotH}
                fill="transparent"
                onMouseEnter={() => setHoverIdx(i)}
              />
            );
          })}
        </svg>

        {/* Floating tooltip */}
        {hoverIdx !== null && activePoint && (
          <div
            className="pointer-events-none absolute top-2 z-20 min-w-[175px] rounded-xl border border-border-strong bg-surface-elevated/95 p-3 text-xs shadow-xl backdrop-blur-sm"
            style={{
              left: `${Math.min(72, Math.max(12, (getX(hoverIdx) / viewW) * 100))}%`,
              transform: "translateX(-50%)",
            }}
          >
            <p className="mb-1.5 font-semibold text-foreground">{activePoint.fullLabel}</p>
            <div className="flex items-center justify-between gap-4">
              <span className="flex items-center gap-1.5 text-muted">
                <span className="h-2 w-2 rounded-full bg-accent" />
                Collected
              </span>
              <span className="font-semibold text-foreground">
                {formatCurrency(activePoint.amount)}
              </span>
            </div>
            {activeBilled && (
              <div className="mt-1 flex items-center justify-between gap-4">
                <span className="flex items-center gap-1.5 text-muted">
                  <span className="h-2 w-2 rounded-full bg-info-fg" />
                  Billed ({activeBilled.count})
                </span>
                <span className="font-semibold text-foreground">
                  {formatCurrency(activeBilled.amount)}
                </span>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// 3. Invoice Breakdown Donut Chart
// ---------------------------------------------------------------------------

export interface DonutSegment {
  label: string;
  count: number;
  color: string;
  dotClass: string;
}

interface DonutChartProps {
  segments: DonutSegment[];
  centerValue: string;
  centerLabel: string;
}

export function DonutChart({ segments, centerValue, centerLabel }: DonutChartProps) {
  const [activeIndex, setActiveIndex] = useState<number | null>(null);
  const total = segments.reduce((sum, s) => sum + s.count, 0);
  const radius = 64;
  const strokeWidth = 22;
  const circumference = 2 * Math.PI * radius;

  const activeSegment = activeIndex !== null ? segments[activeIndex] : null;
  const displayValue = activeSegment ? String(activeSegment.count) : centerValue;
  const displayLabel = activeSegment ? activeSegment.label : centerLabel;

  let cumulative = 0;

  return (
    <div className="flex flex-col items-center gap-5 sm:flex-row sm:items-center sm:justify-between">
      <div className="relative flex h-[176px] w-[176px] shrink-0 items-center justify-center">
        <svg viewBox="0 0 176 176" className="h-full w-full -rotate-90" role="img" aria-label="Invoice status donut chart">
          <circle
            cx="88"
            cy="88"
            r={radius}
            fill="none"
            stroke="var(--surface-muted)"
            strokeWidth={strokeWidth}
          />
          {total > 0 &&
            segments.map((seg, idx) => {
              if (seg.count <= 0) return null;
              const segLen = (seg.count / total) * circumference;
              const dashOffset = -cumulative;
              cumulative += segLen;
              const isHighlighted = activeIndex === idx;
              return (
                <circle
                  key={seg.label}
                  cx="88"
                  cy="88"
                  r={radius}
                  fill="none"
                  stroke={seg.color}
                  strokeWidth={isHighlighted ? strokeWidth + 4 : strokeWidth}
                  strokeDasharray={`${Math.max(0, segLen - 2)} ${circumference}`}
                  strokeDashoffset={dashOffset}
                  strokeLinecap="butt"
                  className="cursor-pointer transition-all duration-150"
                  opacity={activeIndex === null || isHighlighted ? 1 : 0.35}
                  onMouseEnter={() => setActiveIndex(idx)}
                  onMouseLeave={() => setActiveIndex(null)}
                />
              );
            })}
        </svg>

        <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center px-6 text-center">
          <p className="text-lg font-bold leading-tight tracking-tight text-foreground">
            {displayValue}
          </p>
          <p className="mt-0.5 text-[11px] font-medium text-muted">{displayLabel}</p>
        </div>
      </div>

      <div className="w-full flex-1 space-y-2.5">
        {segments.map((seg, idx) => {
          const pct = total > 0 ? Math.round((seg.count / total) * 100) : 0;
          const isHighlighted = activeIndex === idx;
          return (
            <div
              key={seg.label}
              onMouseEnter={() => setActiveIndex(idx)}
              onMouseLeave={() => setActiveIndex(null)}
              className={cn(
                "flex cursor-default items-center justify-between rounded-lg px-2 py-1 text-xs transition",
                isHighlighted && "bg-surface-muted"
              )}
            >
              <span className="flex items-center gap-2 font-medium text-foreground">
                <span className={cn("h-2.5 w-2.5 rounded-full", seg.dotClass)} />
                {seg.label}
              </span>
              <span className="flex items-center gap-2 tabular-nums">
                <span className="font-semibold text-foreground">{seg.count}</span>
                <span className="w-9 text-right text-muted">{pct}%</span>
              </span>
            </div>
          );
        })}
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// 4. Tapered Invoice Pipeline Funnel
// ---------------------------------------------------------------------------

interface FunnelStage {
  label: string;
  count: number;
  color: string;
}

export function FunnelStages({ stages }: { stages: FunnelStage[] }) {
  const total = stages.reduce((sum, s) => sum + s.count, 0);
  const maxCount = Math.max(...stages.map((s) => s.count), 1);

  if (total === 0) {
    return (
      <div className="flex h-[200px] items-center justify-center rounded-xl border border-dashed border-border bg-surface-subtle/50 text-xs text-muted">
        No invoices to plot yet.
      </div>
    );
  }

  return (
    <div className="space-y-2.5">
      {stages.map((stage, idx) => {
        const pct = total > 0 ? ((stage.count / total) * 100).toFixed(1) : "0.0";
        const widthPct = stage.count === 0 ? 14 : Math.max(24, (stage.count / maxCount) * 100);
        return (
          <div key={stage.label} className="grid grid-cols-[1fr_auto] items-center gap-3">
            <div className="flex items-center gap-2">
              <div
                className="flex h-8 items-center rounded-lg px-3 text-xs font-semibold text-white shadow-xs transition-all"
                style={{
                  width: `${widthPct}%`,
                  background: stage.color,
                  opacity: stage.count === 0 ? 0.35 : 0.92 - idx * 0.04,
                }}
              >
                <span className="truncate">{stage.label}</span>
              </div>
            </div>
            <div className="flex items-center gap-3 text-xs tabular-nums">
              <span className="font-bold text-foreground">{stage.count}</span>
              <span className="w-11 text-right text-muted">{pct}%</span>
            </div>
          </div>
        );
      })}
    </div>
  );
}

// ---------------------------------------------------------------------------
// 5. Grouped Activity Bar Chart (Collected vs Billed per Bucket)
// ---------------------------------------------------------------------------

interface GroupedBarChartProps {
  collected: SeriesPoint[];
  billed: SeriesPoint[];
}

export function GroupedBarChart({ collected, billed }: GroupedBarChartProps) {
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);

  // Downsample visually to at most 10 bars so 30d/90d stays super crisp & legible
  const rawLen = Math.max(collected.length, billed.length);
  const bucketStep = Math.max(1, Math.ceil(rawLen / 10));
  const grouped: Array<{ label: string; collected: number; billed: number }> = [];

  for (let i = 0; i < rawLen; i += bucketStep) {
    const cSlice = collected.slice(i, i + bucketStep);
    const bSlice = billed.slice(i, i + bucketStep);
    grouped.push({
      label: cSlice[0]?.label ?? bSlice[0]?.label ?? "",
      collected: cSlice.reduce((s, p) => s + p.amount, 0),
      billed: bSlice.reduce((s, p) => s + p.amount, 0),
    });
  }

  const maxVal = Math.max(...grouped.flatMap((g) => [g.collected, g.billed]), 0);
  if (maxVal === 0) {
    return (
      <div className="flex h-[168px] items-center justify-center rounded-xl border border-dashed border-border bg-surface-subtle/50 text-xs text-muted">
        No billing or payment activity in this window.
      </div>
    );
  }

  const active = hoverIdx !== null ? grouped[hoverIdx] : null;

  return (
    <div className="relative">
      <div className="flex h-[160px] items-end justify-between gap-1.5 border-b border-border pb-1 pt-4">
        {grouped.map((g, idx) => {
          const cPct = g.collected > 0 ? Math.max(6, (g.collected / maxVal) * 100) : 0;
          const bPct = g.billed > 0 ? Math.max(6, (g.billed / maxVal) * 100) : 0;
          return (
            <div
              key={`${g.label}-${idx}`}
              onMouseEnter={() => setHoverIdx(idx)}
              onMouseLeave={() => setHoverIdx(null)}
              className={cn(
                "flex h-full flex-1 items-end justify-center gap-1 rounded-t-md px-0.5 transition",
                hoverIdx === idx && "bg-surface-muted/70"
              )}
            >
              <div
                className="w-2.5 max-w-[14px] rounded-t-sm bg-accent transition-all"
                style={{ height: `${cPct}%` }}
                title={`${g.label} Collected: ${formatCurrency(g.collected)}`}
              />
              <div
                className="w-2.5 max-w-[14px] rounded-t-sm bg-info-fg/80 transition-all"
                style={{ height: `${bPct}%` }}
                title={`${g.label} Billed: ${formatCurrency(g.billed)}`}
              />
            </div>
          );
        })}
      </div>

      <div className="mt-2 flex items-center justify-between gap-1 text-[10px] text-muted">
        {grouped.map((g, idx) => (
          <span key={`${g.label}-lbl-${idx}`} className="flex-1 truncate text-center">
            {g.label}
          </span>
        ))}
      </div>

      <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-[11px]">
        <div className="flex items-center gap-3 text-muted">
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2 w-2 rounded-sm bg-accent" />
            Collected
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2 w-2 rounded-sm bg-info-fg/80" />
            Billed
          </span>
        </div>
        {active && (
          <span className="font-medium text-foreground tabular-nums">
            {active.label}: {formatCurrency(active.collected)} / {formatCurrency(active.billed)}
          </span>
        )}
      </div>
    </div>
  );
}
