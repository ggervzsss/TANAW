import { useQuery } from "@tanstack/react-query";
import { lazy, Suspense, useEffect, useMemo, useState } from "react";
import { visitorInsightsQueryKey } from "@/app/hooks/useOperationalSync";
import { useAuthStore } from "@/app/store/authStore";
import { useSystemDisplayPreferences } from "@/shared/providers/systemDisplayPreferences";
import { getVisitorInsights } from "@/shared/services/operationalSync";
import { RollingNumber, Skeleton, type DateRange } from "@/shared/ui-kit";
import { highestPoint, niceAxisMax, peakLabel, peakPoints, peakSubtitle, peakWhen, peakWindowFor } from "../model/peakOccupancy";
import type { PlaceOption } from "../model/places";
import { PlacePicker } from "./PlacePicker";

type PeakOccupancyProps = {
  range: DateRange;
  today: Date;
  places: readonly PlaceOption[];
  monitoredCount: number;
};

/*
 * The chart library loads at the chart, on its own: the heading, place picker, readout and the rest
 * of the dashboard render while it downloads. The download starts when the section mounts, alongside
 * the camera counts, not after them.
 */
const loadPeakOccupancyChart = () => import("./PeakOccupancyChart");
const PeakOccupancyChart = lazy(() => loadPeakOccupancyChart().then((module) => ({ default: module.PeakOccupancyChart })));

/** The plot's hairline grid with a skeleton where the line goes; `fill` sizes it to the chart's own box. */
function ChartPlotSkeleton({ fill = false }: { fill?: boolean }) {
  return (
    <div aria-hidden="true" className="tanaw-dashboard-chart-skeleton" style={fill ? { height: "100%" } : undefined}>
      <span className="tanaw-dashboard-chart-skeleton__rule" />
      <span className="tanaw-dashboard-chart-skeleton__rule" />
      <span className="tanaw-dashboard-chart-skeleton__rule" />
      <Skeleton className="absolute right-2 bottom-0 left-10 h-[62%] rounded-t-tanaw-md rounded-b-none" />
    </div>
  );
}

/** The chart's shape while camera counts load: the readout line, then the plot's skeleton. */
function ChartSkeleton() {
  return (
    <div role="status" aria-label="Loading camera counts…" className="mt-3 flex flex-1 flex-col">
      {/* The readout line above the chart: a 14px line, 1.3125rem tall, with 4px below it, as in .tanaw-dashboard-readout. */}
      <span className="mb-1 flex h-5.25 items-center">
        <Skeleton className="h-3.5 w-36" />
      </span>
      <ChartPlotSkeleton />
      <span className="sr-only">Loading camera counts…</span>
    </div>
  );
}

/** The highest number of people inside, through the day (today) or day by day (longer ranges). */
export function PeakOccupancy({ range, today, places, monitoredCount }: PeakOccupancyProps) {
  const [enterpriseId, setEnterpriseId] = useState<string | null>(null);
  const [pointed, setPointed] = useState<number | null>(null);
  const token = useAuthStore((state) => state.token);
  const { timeFormat } = useSystemDisplayPreferences();
  const peakWindow = peakWindowFor(range, today);
  const params = { range: peakWindow?.window ?? "today", ...(enterpriseId ? { enterpriseId } : {}) };
  const insightsQuery = useQuery({
    queryKey: [...visitorInsightsQueryKey, params],
    queryFn: () => getVisitorInsights(params),
    enabled: Boolean(token) && peakWindow !== null,
  });
  const points = useMemo(() => (peakWindow && insightsQuery.data ? peakPoints(insightsQuery.data.series, peakWindow, timeFormat) : []), [insightsQuery.data, peakWindow, timeFormat]);
  const peak = highestPoint(points);
  const yMax = niceAxisMax(peak?.value ?? 0);
  const placeName = places.find((place) => place.enterpriseId === enterpriseId)?.name ?? "All of San Pedro";
  const reading = pointed === null ? null : (points[pointed] ?? null);

  useEffect(() => {
    void loadPeakOccupancyChart();
  }, []);

  return (
    <section aria-labelledby="peak-occupancy-title" aria-busy={insightsQuery.isLoading} className="flex min-w-0 flex-1 flex-col border-t border-(--dash-rule) pt-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 id="peak-occupancy-title" className="tanaw-dashboard-heading">
            Peak Occupancy
          </h2>
          <p className="tanaw-dashboard-caption">{peakSubtitle(peakWindow)}</p>
        </div>
        <PlacePicker places={places} value={enterpriseId} onChange={setEnterpriseId} monitoredCount={monitoredCount} />
      </div>

      {peakWindow === null ? null : insightsQuery.isLoading ? (
        <ChartSkeleton />
      ) : insightsQuery.isError ? (
        <p role="status" className="mt-4 flex flex-wrap items-center gap-2 text-(length:--tanaw-fs-body,1rem) text-(--tanaw-text-secondary)">
          Camera counts could not be loaded.
          <button type="button" className="tanaw-dashboard-link" onClick={() => void insightsQuery.refetch()}>
            Try again
          </button>
        </p>
      ) : points.length === 0 || !peak ? (
        // The chart's empty hairline grid with the message on it, so the section keeps its shape.
        <div className="tanaw-dashboard-fade tanaw-dashboard-chart-empty mt-3">
          <span aria-hidden="true" className="tanaw-dashboard-chart-skeleton__rule" />
          <span aria-hidden="true" className="tanaw-dashboard-chart-skeleton__rule" />
          <span aria-hidden="true" className="tanaw-dashboard-chart-skeleton__rule" />
          <p className="text-(length:--tanaw-fs-body,1rem) text-(--tanaw-text-secondary)">No camera counts for {placeName} in this range yet.</p>
        </div>
      ) : points.length === 1 ? (
        <p className="tanaw-dashboard-fade mt-4 text-(length:--tanaw-fs-body,1rem) text-(--tanaw-text)">
          <strong className="font-display text-2xl font-bold tabular-nums">{peak.value.toLocaleString("en-US")}</strong>{" "}
          <span className="text-(--tanaw-text-secondary)">most people inside {peakWhen(peak, peakWindow)}</span>
        </p>
      ) : (
        <figure key={`${enterpriseId ?? "all"}-${peakWindow.window}`} className="tanaw-dashboard-fade m-0 mt-3 flex flex-1 flex-col">
          {reading ? (
            <p className="tanaw-dashboard-readout">
              <span aria-hidden="true" className="tanaw-dashboard-key" />
              Most people inside <strong>{reading.value.toLocaleString("en-US")}</strong> {peakWhen(reading, peakWindow)}
            </p>
          ) : (
            <p className="tanaw-dashboard-readout">
              <span aria-hidden="true" className="tanaw-dashboard-key" />
              <span>
                {/* A new peak rolls in as counts arrive; the reading under the pointer follows it at once. */}
                <strong>
                  Peak <RollingNumber value={peak.value} />
                </strong>{" "}
                {peakWhen(peak, peakWindow)}
              </span>
            </p>
          )}
          <div className="tanaw-dashboard-chart h-36 min-h-36 w-full max-md:h-44 min-[1101px]:flex-1" role="img" aria-label={`Peak occupancy chart for ${placeName}. ${peakLabel(peak, peakWindow)}.`}>
            <Suspense fallback={<ChartPlotSkeleton fill />}>
              <PeakOccupancyChart points={points} peak={peak} yMax={yMax} period={peakWindow.window === "today" ? "hour" : "day"} onPoint={setPointed} />
            </Suspense>
          </div>
        </figure>
      )}
    </section>
  );
}
