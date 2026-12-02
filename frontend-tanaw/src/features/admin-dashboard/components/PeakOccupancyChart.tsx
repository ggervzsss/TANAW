import { useId } from "react";
import { Area, AreaChart, CartesianGrid, ReferenceDot, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import type { PeakPoint } from "../model/peakOccupancy";

type PeakOccupancyChartProps = {
  points: PeakPoint[];
  peak: PeakPoint;
  yMax: number;
  /** The index of the period pointed at, or null when the pointer leaves the chart. */
  onPoint: (index: number | null) => void;
};

const axisTick = { fontSize: 13, fill: "var(--tanaw-chart-axis)" };

/** The peak occupancy line over a soft area, its peak marked. Loaded on its own so the chart library never holds up the dashboard. */
export function PeakOccupancyChart({ points, peak, yMax, onPoint }: PeakOccupancyChartProps) {
  const gradientId = useId().replace(/:/g, "");
  return (
    <ResponsiveContainer width="100%" height="100%">
      <AreaChart
        data={points}
        margin={{ top: 8, right: 8, bottom: 0, left: 0 }}
        onMouseMove={(state) => {
          const index = Number(state.activeTooltipIndex);
          onPoint(state.activeTooltipIndex != null && Number.isInteger(index) ? index : null);
        }}
        onMouseLeave={() => onPoint(null)}
      >
        <defs>
          <linearGradient id={gradientId} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="var(--dash-peak)" stopOpacity={0.28} />
            <stop offset="100%" stopColor="var(--dash-peak)" stopOpacity={0.02} />
          </linearGradient>
        </defs>
        <CartesianGrid vertical={false} stroke="var(--tanaw-chart-grid)" />
        <XAxis dataKey="label" tickLine={false} axisLine={false} interval="preserveStartEnd" minTickGap={18} tick={axisTick} />
        <YAxis width={36} domain={[0, yMax]} ticks={[0, yMax / 2, yMax]} tickLine={false} axisLine={false} tick={axisTick} />
        {/* Pointing at a period names it in the readout above; no tooltip box. */}
        <Tooltip cursor={{ stroke: "var(--tanaw-chart-connector)", strokeDasharray: "3 3" }} content={() => null} />
        <Area type="monotone" dataKey="value" stroke="var(--dash-peak)" strokeWidth={2.25} fill={`url(#${gradientId})`} isAnimationActive={false} activeDot={{ r: 4.5, fill: "var(--dash-peak)", stroke: "var(--tanaw-page)", strokeWidth: 2 }} />
        <ReferenceLine x={peak.label} stroke="var(--tanaw-chart-connector)" strokeDasharray="3 3" ifOverflow="extendDomain" />
        <ReferenceDot x={peak.label} y={peak.value} r={5} fill="var(--tanaw-text)" stroke="var(--tanaw-page)" strokeWidth={2.5} />
      </AreaChart>
    </ResponsiveContainer>
  );
}
