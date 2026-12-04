import { lazy, Suspense, useState } from "react";
import { Skeleton } from "@/shared/ui-kit";
import { formatCount, type Trend } from "../model/enterpriseTrend";
import { loadTrendChartPlot } from "./loadTrendChartPlot";

const TrendChartPlot = lazy(() => loadTrendChartPlot().then((module) => ({ default: module.TrendChartPlot })));

/** The plot's shape: the hairline grid, a skeleton where the line goes, and bars for the period labels. */
export function TrendPlotSkeleton() {
  return (
    <div aria-hidden="true" className="relative grid h-65 grid-rows-4">
      {[0, 1, 2, 3].map((index) => (
        <span key={index} className="border-t border-(--tanaw-chart-grid)" />
      ))}
      <Skeleton className="absolute right-2 bottom-7 left-14 h-[58%] rounded-t-tanaw-md rounded-b-none" />
      <span className="absolute right-2 bottom-0 left-14 flex justify-between">
        {[0, 1, 2, 3, 4, 5].map((index) => (
          <Skeleton key={index} className="h-3 w-8" />
        ))}
      </span>
    </div>
  );
}

/**
 * The Enterprise Details trend as a line over a soft area: one point per hour, day or month, the
 * busiest one marked with its value. Days without camera updates leave a gap, never a false 0.
 * Pointing at a period names its figure as keyed text above the chart, not in a box. The heading,
 * readout and data table render at once; the plot shows its skeleton while the chart library loads.
 */
export function TrendChart({ trend, empty }: { trend: Trend | null; empty: string }) {
  const [pointed, setPointed] = useState<number | null>(null);

  if (!trend || !trend.bars.some((bar) => bar.value !== null)) {
    return <p className="ae-fade mt-4.5 flex min-h-40 items-center border-b border-(--tanaw-border-soft) text-(length:--tanaw-fs-body,1rem) text-(--tanaw-text-secondary)">{empty}</p>;
  }
  const reading = pointed === null ? null : (trend.bars[pointed] ?? null);

  return (
    <figure key={`${trend.period}-${trend.title}`} className="ae-fade m-0 mt-4" aria-labelledby="trend-title">
      {/* Keeps one height whether or not a period is pointed at, so the plot never jumps. */}
      <p aria-hidden="true" className="ae-readout">
        {reading && (
          <>
            <span className="ae-key" />
            {reading.fullLabel}
            <strong>{reading.value === null ? "No data" : formatCount(reading.value)}</strong>
            {reading.value === null ? null : trend.unit}
          </>
        )}
      </p>
      <div aria-hidden="true" className="ae-trend-chart h-65 w-full">
        <Suspense fallback={<TrendPlotSkeleton />}>
          <TrendChartPlot trend={trend} onPoint={setPointed} />
        </Suspense>
      </div>
      <table className="sr-only">
        <caption>
          {trend.title}: {trend.unit}
        </caption>
        <thead>
          <tr>
            <th scope="col">Period</th>
            <th scope="col">Value</th>
          </tr>
        </thead>
        <tbody>
          {trend.bars.map((bar) => (
            <tr key={bar.key}>
              <th scope="row">{bar.fullLabel}</th>
              <td>{bar.value === null ? "No data" : `${formatCount(bar.value)} ${trend.unit}`}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </figure>
  );
}
