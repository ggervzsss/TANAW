import { ChevronRight, SearchX, TriangleAlert } from "lucide-react";
import { useEffect, useMemo, useRef, type ReactNode } from "react";
import { Link, useLocation, useParams, useSearchParams } from "react-router-dom";
import { useOperationalReports, useVisitorInsights, useVisitorRanking } from "@/app/hooks/useOperationalSync";
import { routes } from "@/app/routers/routes";
import { useAssistantPageContext } from "@/features/admin-assistant";
import {
  Alert,
  Button,
  DateRangePicker,
  EmptyState,
  PortalPageHeader,
  RollingNumber,
  SegmentedControl,
  Skeleton,
  cn,
  figureValue,
  parseIsoDate,
  toIsoDate,
  useSharedElementTarget,
  type DateRange,
} from "@/shared/ui-kit";
import { enterpriseNameFlight } from "../model/sharedFlights";
import { useEnterpriseDirectory, useNow } from "../hooks/useEnterpriseDirectory";
import { cameraWarning, formatSince, isSameDayAs, monitoredLocations, plural, type LocationState, type MonitoredLocation } from "../model/cameraStatus";
import type { EnterpriseRow } from "../model/enterpriseDirectory";
import {
  CAMERA_HISTORY_NOTE,
  cameraWindow,
  defaultTrendPeriod,
  emptyTrendMessage,
  isLiveRange,
  paramsWithRange,
  rangeFromParams,
  rangePhrase,
  rangeVisitors,
  trendPeriodFor,
  trendPeriodsFor,
  trendSource,
  trendTitle,
  windowText,
} from "../model/enterpriseRange";
import { busiestDay, busiestHour, dailyTrend, formatCount, hourlyTrend, monthlyTrend, trendNote, type Trend, type TrendPeriod } from "../model/enterpriseTrend";
import { readVisitorRanking } from "@/features/admin-dashboard/model/mostVisited";
import { EnterprisePhoto } from "../components/EnterprisePhoto";
import { HoursAndClosures, HoursAndClosuresSkeleton } from "../components/HoursAndClosures";
import { TrendChart, TrendPlotSkeleton } from "../components/TrendChart";
import { loadTrendChartPlot } from "../components/loadTrendChartPlot";
import "../adminEnterprises.css";

const PERIOD_LABELS: Record<TrendPeriod, string> = { hourly: "Hourly", daily: "Daily", monthly: "Monthly" };

/** Where the back link returns: the list with the filters it had (passed as link state), or the plain list. */
function backTarget(state: unknown) {
  const search = state && typeof state === "object" && "listSearch" in state && typeof state.listSearch === "string" ? state.listSearch : "";
  return search ? `${routes.admin.enterprises}?${search}` : routes.admin.enterprises;
}

/*
 * Enterprise Details (/admin/enterprises/:enterpriseId), by the enterprise ID used on the map and
 * in reports. ?range=<preset>&from=&to= keeps a date range other than today (see
 * model/enterpriseRange.ts), and ?trend=daily|monthly keeps a trend period other than the range's
 * default.
 */
export function EnterpriseDetailsPage() {
  const { enterpriseId = "" } = useParams();
  const location = useLocation();
  const back = { to: backTarget(location.state), label: "Registered Enterprises", ariaLabel: "Back to Registered Enterprises" };
  const now = useNow();
  const directory = useEnterpriseDirectory(now);
  const row = directory.rows.find((item) => item.id === enterpriseId);

  if (directory.isLoading) {
    return (
      <div className="admin-enterprises w-full">
        {/* The real header frame (back link, photo, title, civic line, address, tags, date range) with bars where the text goes. */}
        <PortalPageHeader
          back={back}
          leading={<Skeleton className="min-h-28 w-44 shrink-0 self-stretch rounded-tanaw-lg max-sm:hidden" />}
          title={
            <>
              <span className="sr-only">Loading enterprise</span>
              <Skeleton className="inline-block h-[0.85em] w-72 max-w-full align-middle" />
            </>
          }
          description={<Skeleton className="inline-block h-[0.95em] w-96 max-w-full align-middle" />}
          actions={<Skeleton shape="pill" className="h-9 w-44" />}
        >
          <span aria-hidden="true" className="mt-3 flex gap-2">
            <Skeleton className="h-7 w-20" />
            <Skeleton className="h-7 w-28" />
            <Skeleton className="h-7 w-24" />
          </span>
        </PortalPageHeader>
        <DetailsSkeleton />
      </div>
    );
  }

  if (directory.isError && directory.rows.length === 0) {
    return (
      <div className="admin-enterprises w-full">
        <PortalPageHeader back={back} title="Enterprise Details" />
        <Alert
          tone="danger"
          title="This enterprise could not be loaded"
          action={
            <Button size="sm" variant="secondary" onClick={directory.refetch}>
              Try again
            </Button>
          }
        >
          Check the connection to the TANAW server, then try again.
        </Alert>
      </div>
    );
  }

  if (!row) {
    return (
      <div className="admin-enterprises w-full">
        <PortalPageHeader back={back} title="Enterprise not found" />
        <EmptyState
          icon={<SearchX size={22} />}
          title="No registered enterprise has this ID"
          description="The enterprise may have been deactivated, or the link is out of date."
          action={
            <Link to={routes.admin.enterprises} className="font-semibold text-(--tanaw-accent-ink) underline underline-offset-4">
              Go to Registered Enterprises
            </Link>
          }
          className="border-y border-(--tanaw-border-soft)"
        />
      </div>
    );
  }

  return <EnterpriseDetails row={row} now={now} back={back} />;
}

function EnterpriseDetails({ row, now, back }: { row: EnterpriseRow; now: Date; back: { to: string; label: string; ariaLabel: string } }) {
  const [params, setParams] = useSearchParams();
  // The name pressed in the list travels up into this title (a shared element), so the two read as one place.
  const titleRef = useRef<HTMLSpanElement>(null);
  useSharedElementTarget(titleRef, enterpriseNameFlight(row.id));
  // Keep the link state (the list's filters) when the range or trend period changes the address.
  const { state: linkState } = useLocation();
  const todayIso = toIsoDate(now);
  const today = useMemo(() => parseIsoDate(todayIso), [todayIso]);
  const range = useMemo(() => rangeFromParams(params, today), [params, today]);
  // TANAW Insights answers questions about "it" for this enterprise and the range shown here.
  useAssistantPageContext({ page: "enterprise", enterpriseId: row.id, start: range.start, end: range.end });
  const live = isLiveRange(range, today);
  const oneDay = range.start === range.end;
  const history = useMemo(() => cameraWindow(range, today), [range, today]);
  const period = trendPeriodFor(params.get("trend"), range, today);
  const periodOptions = trendPeriodsFor(range).map((value) => ({ value, label: PERIOD_LABELS[value] }));

  // Camera counts for the range (by hour for one day, by day otherwise), clipped to camera history.
  const insights = useVisitorInsights({ start: range.start, end: range.end, enterpriseId: row.id }, history !== null);
  // Visitor totals for a past range; today's total is the live count from the map.
  const ranking = useVisitorRanking({ start: range.start, end: range.end }, !live);
  const rankingData = useMemo(() => readVisitorRanking(ranking.data), [ranking.data]);
  const reports = useOperationalReports();
  // Fetch the chart library alongside the trend data, not after it.
  useEffect(() => {
    void loadTrendChartPlot();
  }, []);

  const hourly = useMemo(() => (history && oneDay ? hourlyTrend(insights.data, trendTitle("hourly", range, today)) : null), [history, oneDay, insights.data, range, today]);
  const daily = useMemo(() => (history && !oneDay ? dailyTrend(insights.data, history) : null), [history, oneDay, insights.data]);
  const trend = useMemo(() => (period === "monthly" ? monthlyTrend(reports.data ?? [], row.id, range) : period === "daily" ? daily : hourly), [period, reports.data, row.id, range, daily, hourly]);
  const trendQuery = period === "monthly" ? reports : insights;
  const trendLoading = trendQuery.isPending && (period === "monthly" || history !== null);

  const locations = monitoredLocations(row.map, now);
  const phrase = rangePhrase(range, today);

  const changeRange = (next: DateRange) => setParams(paramsWithRange(params, next, today), { replace: true, state: linkState });
  const changePeriod = (value: string) => {
    const next = new URLSearchParams(params);
    if (value === defaultTrendPeriod(range, today)) next.delete("trend");
    else next.set("trend", value);
    setParams(next, { replace: true, state: linkState });
  };

  return (
    <div className="admin-enterprises w-full">
      <PortalPageHeader
        back={back}
        title={<span ref={titleRef}>{row.name}</span>}
        description={row.address ?? `Barangay ${row.barangay}, San Pedro, Laguna`}
        leading={<EnterprisePhoto row={row} />}
        actions={<DateRangePicker value={range} onChange={changeRange} today={today} variant="pill" ariaLabel={`Choose a date range for ${row.name}`} />}
      >
        <Tags row={row} now={now} />
      </PortalPageHeader>

      <Figures
        row={row}
        now={now}
        locations={locations}
        live={live}
        phrase={phrase}
        total={live ? null : ranking.isPending ? "loading" : ranking.isError || !rankingData ? "error" : rangeVisitors(rankingData, row.id)}
        busiest={<Busiest oneDay={oneDay} history={history} phrase={phrase} trend={oneDay ? hourly : daily} loading={history !== null && insights.isPending} failed={insights.isError} />}
      />

      <div className="mt-8 grid grid-cols-[minmax(0,1fr)_20rem] gap-x-10 gap-y-8 max-[1100px]:grid-cols-1">
        <section aria-labelledby="trend-title" className="min-w-0">
          <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
            <div>
              <h2 id="trend-title" className="ae-heading">
                {trend?.title ?? trendTitle(period, range, today)}
              </h2>
              <p className="mt-1 text-(length:--tanaw-fs-meta,0.875rem) text-(--tanaw-text-secondary)">{trendCaption(trend, trendSource(period, range, today))}</p>
            </div>
            {periodOptions.length > 1 && <SegmentedControl ariaLabel="Trend period" className="ae-trend-period" options={periodOptions} value={period} onChange={changePeriod} />}
          </div>
          {trendLoading ? (
            <TrendSkeleton label="Loading trend" />
          ) : trendQuery.isError ? (
            <p role="alert" className="ae-fade mt-4.5 flex min-h-40 items-center border-b border-(--tanaw-border-soft) text-(length:--tanaw-fs-body,1rem) text-(--tanaw-text-secondary)">
              The trend could not be loaded. It will try again shortly.
            </p>
          ) : (
            <TrendChart trend={trend} empty={emptyTrendMessage(period, range, today)} />
          )}
        </section>

        <MonitoredLocations row={row} locations={locations} live={live} />
      </div>

      <HoursAndClosures row={row} now={now} />
    </div>
  );
}

/** The page below its header while the enterprise loads: four figures, the trend, the camera list, and the hours and closures, at their real line heights. */
function DetailsSkeleton() {
  return (
    <div role="status" aria-label="Loading enterprise">
      <div aria-hidden="true">
        <div className="mt-6 grid grid-cols-4 border-y border-(--tanaw-border-soft) max-[1100px]:grid-cols-2">
          {[0, 1, 2, 3].map((index) => (
            <div key={index} className={figureRuleClass(index)}>
              <span className="flex h-6 items-center">
                <Skeleton className="h-4 w-24" />
              </span>
              <span className="flex h-5.25 items-center">
                <Skeleton className="h-3 w-32" />
              </span>
              <Skeleton className="mt-3 h-8.5 w-20 max-sm:mt-2 max-sm:h-7" />
              <span className="mt-2 flex h-5.25 items-center">
                <Skeleton className="h-3 w-28" />
              </span>
            </div>
          ))}
        </div>
        <div className="mt-8 grid grid-cols-[minmax(0,1fr)_20rem] gap-x-10 gap-y-8 max-[1100px]:grid-cols-1">
          <div>
            <SectionHeadingSkeleton title="w-40" caption="w-64" />
            <TrendSkeleton />
          </div>
          <div className="border-l border-(--tanaw-border-soft) pl-10 max-[1100px]:border-t max-[1100px]:border-l-0 max-[1100px]:pt-6 max-[1100px]:pl-0">
            <SectionHeadingSkeleton title="w-44" caption="w-40" />
            <span className="mt-3 block">
              {[0, 1, 2].map((index) => (
                <span key={index} className="flex items-center justify-between gap-3 border-b border-(--tanaw-border-soft) py-3">
                  <span className="flex h-6 items-center">
                    <Skeleton className="h-4 w-28" />
                  </span>
                  <Skeleton className="h-4 w-20" />
                </span>
              ))}
            </span>
          </div>
        </div>
        <HoursAndClosuresSkeleton />
      </div>
      <span className="sr-only">Loading enterprise</span>
    </div>
  );
}

/** A section heading (20px at 1.3) and its 14px caption, as bars in their line boxes. */
function SectionHeadingSkeleton({ title, caption }: { title: string; caption: string }) {
  return (
    <>
      <span className="flex h-6.5 items-center">
        <Skeleton className={cn("h-5", title)} />
      </span>
      <span className="mt-1 flex h-5.25 items-center">
        <Skeleton className={cn("h-3.5 max-w-full", caption)} />
      </span>
    </>
  );
}

/** The trend chart's shape while it loads: the empty readout line, then the hairline grid with a skeleton where the line goes. */
function TrendSkeleton({ label }: { label?: string }) {
  return (
    <div role={label ? "status" : undefined} aria-label={label} className="mt-4">
      <span aria-hidden="true" className="block h-5.25" />
      <TrendPlotSkeleton />
    </div>
  );
}

function trendCaption(trend: Trend | null, source: string) {
  const note = trend ? trendNote(trend) : null;
  return note ? `${note}. ${source}` : source;
}

const tagClass = "inline-flex min-h-8 items-center gap-1.5 rounded-tanaw-sm bg-(--tanaw-surface-inset) px-2.5 text-(length:--tanaw-fs-meta,0.875rem) font-semibold text-(--tanaw-text-secondary)";

function Tags({ row, now }: { row: EnterpriseRow; now: Date }) {
  const warning = cameraWarning(row.map, now);
  const registered = row.registeredAt ? new Date(row.registeredAt) : null;
  const connection = connectionTag(row);
  return (
    <p className="mt-3 flex flex-wrap gap-2">
      <span className={cn(tagClass, connection.text)}>
        <span aria-hidden="true" className={cn("h-1.75 w-1.75 rounded-full", connection.dot)} />
        {connection.label}
      </span>
      {warning && (
        <span className={cn(tagClass, "bg-(--tanaw-st-missing-bg) text-(--tanaw-st-missing)")}>
          <TriangleAlert size={13} aria-hidden="true" />
          {warning}
        </span>
      )}
      <span className={tagClass}>{row.attractionCategory}</span>
      {row.attractionType && <span className={tagClass}>{row.attractionType}</span>}
      {registered && !Number.isNaN(registered.getTime()) && (
        <span className={tagClass}>Registered {registered.toLocaleDateString("en-US", { month: "short", year: "numeric" })}</span>
      )}
    </p>
  );
}

function connectionTag(row: EnterpriseRow) {
  if (!row.map) return { label: "Camera status unavailable", text: "", dot: "bg-(--tanaw-text-muted)" };
  if (row.map.gatewayStatus === "Connected") return { label: "Online", text: "text-(--tanaw-accent-ink)", dot: "bg-(--tanaw-live)" };
  if (row.map.gatewayStatus === "Sync Delayed") return { label: "Updates delayed", text: "text-(--tanaw-warn-ink)", dot: "bg-(--tanaw-warn-ink)" };
  return { label: "Offline", text: "text-(--tanaw-danger)", dot: "bg-(--tanaw-danger)" };
}

type RangeTotal = ReturnType<typeof rangeVisitors> | "loading" | "error" | null;

function Figures({
  row,
  now,
  locations,
  live,
  phrase,
  total,
  busiest,
}: {
  row: EnterpriseRow;
  now: Date;
  locations: MonitoredLocation[];
  /** True for today; otherwise the live figures are marked "Now" beside the range's figures. */
  live: boolean;
  phrase: string;
  /** The range's visitor total, or null for today (read live from the map instead). */
  total: RangeTotal;
  busiest: ReactNode;
}) {
  const { camera, map } = row;
  const notCounting = locations.filter((location) => location.needsIt);
  const connected = map?.gatewayStatus === "Connected";
  const since = formatSince(map?.lastSync, now);

  const camerasValue = camera.cameraCount === null ? "—" : `${camera.runningCount}/${camera.cameraCount}`;
  const camerasShort = camera.cameraCount !== null && camera.cameraCount > 0 && camera.runningCount < camera.cameraCount;
  const camerasNote =
    camera.state === "offline"
      ? camera.label
      : camera.state === "unconfigured"
        ? "No cameras set up"
        : camera.state === "unknown"
          ? "Not on the monitoring list"
          : notCounting.length === 1
            ? `${notCounting[0]?.name} not counting`
            : notCounting.length > 1
              ? `${plural(notCounting.length, "camera")} not counting`
              : camera.state === "issue"
                ? camera.label
                : "Every camera is counting";

  // The count is today's only when the last update arrived today; an older one is not shown as today's.
  const visitors = map?.estimatedUniqueCount;
  const visitorsValue = visitors !== null && visitors !== undefined && isSameDayAs(map?.lastSync, now) ? formatCount(visitors) : "—";
  const visitorsNote =
    visitorsValue === "—"
      ? "No camera updates today"
      : !connected
        ? `Last updated ${since}`
        : notCounting.length > 0
          ? `${notCounting.length === 1 ? notCounting[0]?.name : plural(notCounting.length, "camera")} not counted right now`
          : null;

  const occupancy = map?.totalLiveOccupancy;

  return (
    <dl className="mt-6 grid grid-cols-4 border-y border-(--tanaw-border-soft) max-[1100px]:grid-cols-2">
      <Figure index={0} title="Cameras" sub="online right now" now={!live} value={camerasValue} valueClass={camerasShort ? "text-(--tanaw-st-missing)" : undefined} note={camerasNote} noteClass={camerasShort || camera.state === "offline" ? "font-semibold text-(--tanaw-st-missing)" : undefined} />
      {total === null ? (
        <Figure index={1} title="Visitors today" sub="unique visitors" value={visitorsValue} note={visitorsNote} />
      ) : (
        <Figure
          index={1}
          title="Visitors"
          sub={`unique visitors ${phrase}`}
          value={total === "loading" ? <Skeleton className="h-8.5 w-28" label="Loading visitors" /> : total === "error" || total.value === null ? "—" : formatCount(total.value)}
          note={total === "loading" ? null : total === "error" ? "Visitor totals could not be loaded" : total.note}
        />
      )}
      <Figure index={2} title="Live occupancy" sub="visitors inside now" now={!live} value={occupancy === null || occupancy === undefined ? "—" : formatCount(occupancy)} note={occupancy === null || occupancy === undefined ? "Shown while the enterprise is online" : null} />
      {busiest}
    </dl>
  );
}

/** The busiest hour of one day, or the busiest day of a longer range, from camera counts. */
function Busiest({ oneDay, history, phrase, trend, loading, failed }: { oneDay: boolean; history: ReturnType<typeof cameraWindow>; phrase: string; trend: Trend | null; loading: boolean; failed: boolean }) {
  const best = trend ? (oneDay ? busiestHour(trend) : busiestDay(trend)) : null;
  const value = best ? ("hour" in best ? best.hour : best.weekday) : "—";
  const sub = oneDay ? `most visitors inside at once ${phrase}` : history?.clipped ? `most visitors, ${windowText(history)}` : `most visitors ${phrase}`;
  const note = !history ? CAMERA_HISTORY_NOTE : failed ? "Camera counts could not be loaded" : (best?.note ?? (oneDay ? `No camera counts ${phrase}` : "Not enough daily counts yet"));
  return (
    <Figure
      index={3}
      title={oneDay ? "Busiest hour" : "Busiest day"}
      sub={sub}
      value={loading ? <Skeleton className="h-8.5 w-28" label={oneDay ? "Loading busiest hour" : "Loading busiest day"} /> : value}
      note={loading ? null : note}
    />
  );
}

/** Rules between the four figures: one row of four, then two rows of two from 1100px down to phones. */
function figureRuleClass(index: number) {
  return cn(
    "border-(--tanaw-border-soft) px-6 py-4 max-sm:py-3.5",
    index === 0 ? "pl-0 max-sm:pr-4" : "border-l",
    index % 2 === 1 && "max-sm:pr-0 max-sm:pl-4",
    index === 2 && "max-[1100px]:border-l-0 max-[1100px]:pl-0 max-sm:pr-4",
    index >= 2 && "max-[1100px]:border-t",
  );
}

function Figure({
  index,
  title,
  sub,
  now,
  value,
  valueClass,
  note,
  noteClass,
}: {
  index: number;
  title: string;
  sub: string;
  /** Mark a live figure "Now" while a past range is shown. */
  now?: boolean;
  value: ReactNode;
  valueClass?: string;
  note?: ReactNode;
  noteClass?: string;
}) {
  return (
    <div className={cn("min-w-0", figureRuleClass(index))}>
      <dt>
        <span className="flex items-center gap-2 text-(length:--tanaw-fs-body,1rem) font-semibold text-(--tanaw-text)">
          {title}
          {now && <span className="inline-flex min-h-6 items-center rounded-tanaw-sm bg-(--tanaw-selected-bg) px-2 text-(length:--tanaw-fs-meta,0.875rem) font-semibold text-(--tanaw-accent-ink)">Now</span>}
        </span>
        <span className="block text-(length:--tanaw-fs-meta,0.875rem) text-(--tanaw-text-muted)">{sub}</span>
      </dt>
      <dd>
        <div className={cn("mt-3 font-display text-[2.125rem] leading-none font-bold text-(--tanaw-text) tabular-nums max-sm:mt-2 max-sm:text-[1.75rem]", valueClass)}>
          {/* Live figures roll only the digits that change as camera updates arrive. */}
          {typeof value === "string" && figureValue(value) !== null ? <RollingNumber value={value} /> : value}
        </div>
        {note && <p className={cn("mt-2 text-(length:--tanaw-fs-meta,0.875rem) text-(--tanaw-text-muted)", noteClass)}>{note}</p>}
      </dd>
    </div>
  );
}

const locationColor: Record<LocationState, { text: string; dot: string }> = {
  monitoring: { text: "text-(--tanaw-accent-ink)", dot: "bg-(--tanaw-live)" },
  starting: { text: "text-(--tanaw-warn-ink)", dot: "bg-(--tanaw-warn-ink)" },
  stopped: { text: "text-(--tanaw-st-missing)", dot: "bg-(--tanaw-st-missing)" },
  failing: { text: "text-(--tanaw-st-missing)", dot: "bg-(--tanaw-st-missing)" },
  offline: { text: "text-(--tanaw-st-missing)", dot: "bg-(--tanaw-st-missing)" },
};

function MonitoredLocations({ row, locations, live }: { row: EnterpriseRow; locations: MonitoredLocation[]; live: boolean }) {
  const empty =
    row.camera.state === "unknown"
      ? "Camera details appear once this enterprise is on the monitoring list."
      : row.camera.state === "unconfigured"
        ? "No cameras are set up at this enterprise."
        : row.camera.cameraCount
          ? `${plural(row.camera.cameraCount, "camera")} reported. The enterprise desktop has not sent camera names yet.`
          : "No camera details received yet.";
  return (
    <section aria-labelledby="locations-title" className="min-w-0 border-l border-(--tanaw-border-soft) pl-10 max-[1100px]:border-t max-[1100px]:border-l-0 max-[1100px]:pt-6 max-[1100px]:pl-0">
      <h2 id="locations-title" className="ae-heading">
        Monitored Locations
      </h2>
      <p className="mt-1 text-(length:--tanaw-fs-meta,0.875rem) text-(--tanaw-text-secondary)">{live ? "Cameras at this enterprise." : "Cameras at this enterprise, as they are now."}</p>
      {locations.length === 0 ? (
        <p className="mt-3 border-y border-(--tanaw-border-soft) py-3 text-(length:--tanaw-fs-body,1rem) text-(--tanaw-text-secondary)">{empty}</p>
      ) : (
        <ul className="mt-3 text-(length:--tanaw-fs-body,1rem)">
          {locations.map((location) => (
            <li key={location.id} className="border-b border-(--tanaw-border-soft) py-3">
              <span className="flex justify-between gap-3">
                <span className="min-w-0 font-semibold wrap-break-word text-(--tanaw-text)">{location.name}</span>
                <span className={cn("inline-flex shrink-0 items-center gap-1.5 font-semibold", locationColor[location.state].text)}>
                  <span aria-hidden="true" className={cn("h-2 w-2 rounded-full", locationColor[location.state].dot)} />
                  {location.label}
                </span>
              </span>
              {location.note && location.state !== "monitoring" && <span className="mt-1 block text-(length:--tanaw-fs-meta,0.875rem) text-(--tanaw-text-secondary)">{location.note}</span>}
              {location.needsIt && (
                <Link
                  to={routes.admin.requests}
                  aria-label={`Message IT about ${location.name}`}
                  className="ae-link-arrow mt-1.5 inline-flex items-center gap-0.5 rounded-sm text-(length:--tanaw-fs-meta,0.875rem) font-semibold text-(--tanaw-accent-ink) no-underline underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-(--tanaw-focus-ring)"
                >
                  Message IT about this camera <ChevronRight size={14} aria-hidden="true" />
                </Link>
              )}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
