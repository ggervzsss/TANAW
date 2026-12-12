import { useId, useMemo, useState } from "react";
import { Area, AreaChart, CartesianGrid, ReferenceDot, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis, type MouseHandlerDataParam } from "recharts";
import { DAY_STEPS, HOUR_STEPS, evenTickIndices } from "@/shared/ui-kit/lib/chartTicks";
import { useMediaQuery } from "@/shared/ui-kit/lib/media";
import type { PeakPoint } from "../model/peakOccupancy";

type PeakOccupancyChartProps = {
  points: PeakPoint[];
  peak: PeakPoint;
  yMax: number;
  /** One point per hour (today) or per day (a longer range), for round label steps. */
  period: "hour" | "day";
  /** The index of the period pointed at, or null when the pointer leaves the chart. */
  onPoint: (index: number | null) => void;
};

const axisTick = { fontSize: 13, fill: "var(--tanaw-chart-axis)" };
const Y_AXIS_WIDTH = 36;
const MARGIN = { top: 8, right: 8, bottom: 0, left: 0 };

/**
 * The peak occupancy line over a soft area, its peak marked. Loaded on its own so the chart library
 * never holds up the dashboard.
 *
 * On a phone the time axis labels every period while there is room and otherwise every 2, 3, 4 or
 * 6 hours (or days), evenly, so it shows "12 AM, 3 AM, 6 AM..." rather than a crowd or an uneven
 * jump. Wider screens keep the chart library's own spacing.
 * Pointing at the chart, or sliding a finger along it, names that period in the readout above; the
 * chart takes sideways slides and leaves up-and-down swipes to the page, so it never traps a scroll.
 * Lifting the finger returns the readout to the day's peak.
 */
export function PeakOccupancyChart({ points, peak, yMax, period, onPoint }: PeakOccupancyChartProps) {
  const gradientId = useId().replace(/:/g, "");
  const phone = useMediaQuery("(width < 48rem)");
  const [width, setWidth] = useState(0);
  const ticks = useMemo(() => {
    if (!phone || width <= 0) return undefined;
    const plotWidth = width - Y_AXIS_WIDTH - MARGIN.left - MARGIN.right;
    const indices = evenTickIndices(points.length, plotWidth, period === "hour" ? { minGap: 48, steps: HOUR_STEPS } : { minGap: 54, steps: DAY_STEPS });
    return indices.map((index) => points[index].label);
  }, [period, phone, points, width]);
  const read = (state: MouseHandlerDataParam) => {
    const index = Number(state.activeTooltipIndex);
    onPoint(state.activeTooltipIndex != null && Number.isInteger(index) ? index : null);
  };

  return (
    <ResponsiveContainer width="100%" height="100%" className="tanaw-chart-touch" onResize={(nextWidth) => setWidth(nextWidth)}>
      <AreaChart data={points} margin={MARGIN} onMouseMove={read} onTouchStart={read} onTouchMove={read} onTouchEnd={() => onPoint(null)} onMouseLeave={() => onPoint(null)}>
        <defs>
          <linearGradient id={gradientId} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="var(--dash-peak)" stopOpacity={0.28} />
            <stop offset="100%" stopColor="var(--dash-peak)" stopOpacity={0.02} />
          </linearGradient>
        </defs>
        <CartesianGrid vertical={false} stroke="var(--tanaw-chart-grid)" />
        <XAxis dataKey="label" tickLine={false} axisLine={false} ticks={ticks} interval={ticks ? 0 : "preserveStartEnd"} minTickGap={ticks ? 0 : 18} tick={axisTick} />
        <YAxis width={Y_AXIS_WIDTH} domain={[0, yMax]} ticks={[0, yMax / 2, yMax]} tickLine={false} axisLine={false} tick={axisTick} />
        {/* Pointing at a period names it in the readout above; no tooltip box. */}
        <Tooltip cursor={{ stroke: "var(--tanaw-chart-connector)", strokeDasharray: "3 3" }} content={() => null} />
        <Area type="monotone" dataKey="value" stroke="var(--dash-peak)" strokeWidth={2.25} fill={`url(#${gradientId})`} isAnimationActive={false} activeDot={{ r: 4.5, fill: "var(--dash-peak)", stroke: "var(--tanaw-page)", strokeWidth: 2 }} />
        <ReferenceLine x={peak.label} stroke="var(--tanaw-chart-connector)" strokeDasharray="3 3" ifOverflow="extendDomain" />
        <ReferenceDot x={peak.label} y={peak.value} r={5} fill="var(--tanaw-text)" stroke="var(--tanaw-page)" strokeWidth={2.5} />
      </AreaChart>
    </ResponsiveContainer>
  );
}
