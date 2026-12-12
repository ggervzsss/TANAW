import { useId, useMemo, useState } from "react";
import { Area, AreaChart, CartesianGrid, DefaultZIndexes, ReferenceDot, ResponsiveContainer, Tooltip, XAxis, YAxis, type MouseHandlerDataParam } from "recharts";
import { DAY_STEPS, HOUR_STEPS, MONTH_STEPS, evenTickIndices } from "@/shared/ui-kit/lib/chartTicks";
import { usePhoneWidth } from "../hooks/useMediaQuery";
import { formatCompact, formatCount, type Trend } from "../model/enterpriseTrend";

type PeakBubbleProps = { viewBox?: { x?: number; y?: number }; text: string };

const axisTick = { fontSize: 13, fill: "var(--tanaw-chart-axis)" };

/** The busiest point's value in a small bubble above the line. */
function PeakBubble({ viewBox, text }: PeakBubbleProps) {
  const x = viewBox?.x ?? 0;
  const y = viewBox?.y ?? 0;
  const width = Math.max(34, text.length * 8 + 18);
  return (
    <g transform={`translate(${x}, ${y - 36})`}>
      <rect x={-width / 2} y={0} width={width} height={24} rx={12} fill="var(--ae-peak)" />
      <path d="M -5 23 L 0 29 L 5 23 Z" fill="var(--ae-peak)" />
      <text x={0} y={16.5} textAnchor="middle" fontSize={13} fontWeight={650} fill="var(--ae-peak-text)">
        {text}
      </text>
    </g>
  );
}

/**
 * The trend's plot: a line over a soft area, one point per hour, day or month, the busiest one marked
 * with its value. Loaded on its own (see trendChartPlot.ts) so the chart library never holds up the page.
 */
export function TrendChartPlot({ trend, onPoint }: { trend: Trend; onPoint: (index: number | null) => void }) {
  const gradientId = useId().replace(/:/g, "");
  const phone = usePhoneWidth();
  // Pointing (mouse) or tapping and dragging (touch) names that period's figure above the chart; on
  // touch the reading stays after the finger lifts, so it can be read.
  const read = (state: MouseHandlerDataParam) => {
    const index = Number(state.activeTooltipIndex);
    onPoint(state.activeTooltipIndex != null && Number.isInteger(index) ? index : null);
  };
  const points = useMemo(() => trend.bars.map((bar) => ({ key: bar.key, value: bar.value })), [trend]);
  const labels = useMemo(() => new Map(trend.bars.map((bar) => [bar.key, bar])), [trend]);
  const format = trend.period === "monthly" ? formatCompact : formatCount;
  const busiest = trend.busiest?.value != null ? trend.busiest : null;
  // Phones label evenly spaced periods (every 2, 3, 6 hours; 2, 5, 7 days...) as many as fit, so the
  // gaps between labels always mean the same time. Wider screens label every period, as before.
  const [width, setWidth] = useState(0);
  const phoneTicks = useMemo(() => {
    if (!phone || width <= 0) return undefined;
    const plotWidth = width - 44 - 24 - 8;
    const steps = trend.period === "hourly" ? { minGap: 48, steps: HOUR_STEPS } : trend.period === "daily" ? { minGap: 54, steps: DAY_STEPS } : { minGap: 44, steps: MONTH_STEPS };
    return evenTickIndices(points.length, plotWidth, steps).map((index) => points[index].key);
  }, [phone, points, trend.period, width]);

  return (
    <ResponsiveContainer width="100%" height="100%" className="tanaw-chart-touch" onResize={(nextWidth) => setWidth(nextWidth)}>
      <AreaChart
        data={points}
        margin={{ top: 40, right: 8, bottom: 0, left: 0 }}
        onMouseMove={read}
        onClick={read}
        onTouchStart={read}
        onTouchMove={read}
        onMouseLeave={() => onPoint(null)}
      >
        <defs>
          <linearGradient id={gradientId} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="var(--ae-bar)" stopOpacity={0.26} />
            <stop offset="100%" stopColor="var(--ae-bar)" stopOpacity={0.02} />
          </linearGradient>
        </defs>
        <CartesianGrid vertical={false} stroke="var(--tanaw-chart-grid)" />
        <XAxis
          dataKey="key"
          ticks={phoneTicks}
          interval={phone && !phoneTicks && points.length > 6 ? "preserveStartEnd" : 0}
          minTickGap={phoneTicks ? 0 : phone ? 10 : 5}
          padding={phone ? { left: 12, right: 12 } : { left: 24, right: 24 }}
          tickLine={false}
          axisLine={{ stroke: "var(--tanaw-chart-grid)" }}
          tickMargin={8}
          tickFormatter={(key: string) => labels.get(key)?.axisLabel ?? ""}
          tick={axisTick}
        />
        <YAxis width={phone ? 44 : 56} allowDecimals={false} domain={[0, "auto"]} tickLine={false} axisLine={false} tickFormatter={(value: number) => format(value)} tick={axisTick} />
        <Tooltip cursor={{ stroke: "var(--tanaw-chart-connector)", strokeDasharray: "3 3" }} content={() => null} />
        <Area
          type="monotone"
          dataKey="value"
          stroke="var(--ae-peak)"
          strokeWidth={2.25}
          fill={`url(#${gradientId})`}
          connectNulls={false}
          dot={points.length <= 31 ? { r: 3.5, fill: "var(--ae-peak)", stroke: "var(--tanaw-page)", strokeWidth: 1.5 } : false}
          activeDot={{ r: 5, fill: "var(--ae-peak)", stroke: "var(--tanaw-page)", strokeWidth: 2 }}
          isAnimationActive={false}
        />
        {busiest && (
          <ReferenceDot
            x={busiest.key}
            y={busiest.value ?? 0}
            r={5.5}
            fill="var(--ae-peak)"
            stroke="var(--tanaw-page)"
            strokeWidth={2.5}
            label={<PeakBubble text={format(busiest.value ?? 0)} />}
            // Above the line's own point dots, which share its layer, so the peak always reads as one mark.
            zIndex={DefaultZIndexes.scatter + 1}
          />
        )}
      </AreaChart>
    </ResponsiveContainer>
  );
}
