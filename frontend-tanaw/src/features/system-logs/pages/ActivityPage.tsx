import { useMemo, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { routes } from "@/app/routers/routes";
import { useAlerts } from "@/shared/hooks/useAlerts";
import { useSystemDisplayPreferences } from "@/shared/providers/systemDisplayPreferences";
import type { SystemLog } from "@/shared/types";
import { Alert, DateRangePicker, Pagination, PortalPageHeader, SearchField, Select, TableSortControl, formatRangeText, monthRange, useTableView, type DateRange } from "@/shared/ui-kit";
import { BusyEnterpriseRows } from "../components/BusyEnterpriseRows";
import { RecentActivityDrawer } from "../components/RecentActivityDrawer";
import { RecentActivityList, RecentActivitySkeleton } from "../components/RecentActivityList";
import "../components/recentActivity.css";
import { useActivityLogs } from "../hooks/useActivityLogs";
import { useLinkedActivityPage } from "../hooks/useLinkedActivityPage";
import { busyPinnedLabel, pinnedBusyAlerts, pinnedForPage, rangeIncludes } from "../model/busyEnterprises";
import {
  ACTIVITY_PAGE_SIZE,
  ACTIVITY_PARAM,
  ACTIVITY_SORT_ACCESSORS,
  ACTIVITY_SORT_COLUMNS,
  ACTIVITY_SORT_FIRST,
  activityEmptyMessage,
  activityPageSummary,
  activitySummaryParts,
  activityTypeOptions,
  DEFAULT_ACTIVITY_SORT,
  filterRecentActivity,
  parseActivityType,
  philippineDay,
  type ActivitySortKey,
  type ActivityTypeFilter,
} from "../model/recentActivity";

const linkButton = "font-semibold text-(--tanaw-accent-ink) underline-offset-2 hover:underline focus-visible:rounded-sm focus-visible:outline-2 focus-visible:outline-(--tanaw-focus-ring)";

const PAGE_TITLE = "Recent Activity";

/**
 * Admin Recent Activity: every record in seven groups, newest first until the reader sorts by
 * another column, five to a page. Selecting a row opens its details in a drawer. Above the records
 * on the first page, one amber row stays pinned for each place that is busier than usual right
 * now, until it is back to usual; it opens the place on the Dashboard map. IT reads the same
 * records on the System screen.
 */
export function ActivityPage() {
  const { timeFormat } = useSystemDisplayPreferences();
  const { logs, isLoading, isError, refetch } = useActivityLogs();
  // The same live alerts as the topbar alert icon: one cache, refreshed by realtime events.
  const { alerts } = useAlerts();
  const [now] = useState(() => new Date());
  const [type, setType] = useState<ActivityTypeFilter>("all");
  const [query, setQuery] = useState("");
  const [range, setRange] = useState<DateRange>(() => monthRange(now.getFullYear(), now.getMonth(), now));
  const [searchParams, setSearchParams] = useSearchParams();
  const selectedId = searchParams.get(ACTIVITY_PARAM);

  const filteredLogs = useMemo(() => filterRecentActivity(logs, { type, query, range }), [logs, type, query, range]);
  // The whole filtered list is sorted before it is paged, and a new search, type or date range starts again at page 1.
  const {
    sort,
    toggleSort,
    setSort,
    sorted: activities,
    current: paged,
    setPage,
  } = useTableView({
    rows: filteredLogs,
    accessors: ACTIVITY_SORT_ACCESSORS,
    initialSort: DEFAULT_ACTIVITY_SORT,
    pageSize: ACTIVITY_PAGE_SIZE,
    resetKey: JSON.stringify([type, query, range.start, range.end]),
  });
  const selectedIndex = selectedId ? activities.findIndex((log) => log.id === selectedId) : -1;
  const selected = selectedId ? (activities[selectedIndex] ?? logs.find((log) => log.id === selectedId) ?? null) : null;
  // A linked activity, and each one Previous and Next open, shows on its own page.
  useLinkedActivityPage({ id: selectedId, index: selectedIndex, page: paged.page, setPage });
  const summary = activitySummaryParts(activities, type, query);
  const rangeText = formatRangeText(range);
  const filtered = type !== "all" || Boolean(query.trim());
  const today = philippineDay(now.toISOString());
  const pinned = useMemo(() => pinnedBusyAlerts(alerts, { type, query, range }, today), [alerts, type, query, range, today]);
  const pinnedLabel = busyPinnedLabel(pinned.length);

  const setSelected = (id: string | null) =>
    setSearchParams(
      (previous) => {
        const next = new URLSearchParams(previous);
        if (id) next.set(ACTIVITY_PARAM, id);
        else next.delete(ACTIVITY_PARAM);
        return next;
      },
      { replace: true },
    );

  const closeDrawer = () => {
    const id = selected?.id;
    setSelected(null);
    // Return focus to the row of the activity last shown, which may differ from the one first opened.
    if (id)
      requestAnimationFrame(() => {
        const row = Array.from(document.querySelectorAll<HTMLElement>("[data-activity-row]")).find((element) => element.dataset.activityRow === id);
        row?.focus();
      });
  };

  const moveSelection = (step: number) => {
    const next = activities[selectedIndex + step];
    if (next) setSelected(next.id);
  };

  const sortBy = (key: ActivitySortKey) => toggleSort(key, ACTIVITY_SORT_FIRST[key]);

  const changeType = (value: string) => {
    setType(parseActivityType(value));
    setSelected(null);
  };
  const changeRange = (value: DateRange) => {
    setRange(value);
    setSelected(null);
  };
  const showAll = () => {
    setType("all");
    setQuery("");
    setSelected(null);
  };

  const emptyMessage = isLoading ? "Loading activity." : activityEmptyMessage({ type, query, rangeText, noneBusyNow: rangeIncludes(range, today) && pinned.length === 0 });

  return (
    <div className="tanaw-recent-activity pb-14">
      <PortalPageHeader back={{ to: routes.admin.dashboard, label: "Dashboard" }} title={PAGE_TITLE} description="Everything that happened in TANAW. Select an activity to see all its details." />

      <div role="search" aria-label="Filter activity" className="mt-4.5 grid grid-cols-[minmax(0,1fr)_14rem_14rem] items-center gap-3 max-lg:grid-cols-2 max-sm:grid-cols-1">
        <SearchField value={query} onChange={setQuery} placeholder="Search activity, person, or enterprise" className="max-lg:col-span-2 max-sm:col-span-1 [&_input]:h-11" />
        <Select
          ariaLabel="Activity type"
          value={type}
          onChange={changeType}
          options={activityTypeOptions.map((option) => ({ value: option.value, label: option.label, description: option.description }))}
          className="[&_.tanaw-select-trigger]:min-h-11"
        />
        <DateRangePicker value={range} onChange={changeRange} variant="field" ariaLabel={`Choose a date range for ${PAGE_TITLE}`} today={now} />
      </div>

      {/* Below 60rem the records stack and their column headers hide, so the order is chosen here. */}
      <TableSortControl columns={ACTIVITY_SORT_COLUMNS} sort={sort} onChange={setSort} firstDirections={ACTIVITY_SORT_FIRST} className="mt-3 sm:max-w-sm min-[60rem]:hidden" />

      <div className="mt-4 flex flex-wrap items-center justify-between gap-x-4 gap-y-1 text-(length:--tanaw-fs-meta,0.875rem) text-(--tanaw-text-secondary)">
        <p role="status" className="tabular-nums">
          <span className="font-semibold text-(--tanaw-text)">{summary.label}</span> · {isLoading ? "Loading records" : summary.count}
          {pinnedLabel && ` · ${pinnedLabel}`} · {rangeText}
        </p>
        {filtered && (
          <button type="button" onClick={showAll} className={linkButton}>
            Show all activity
          </button>
        )}
      </div>

      {isError && (
        <Alert
          tone="danger"
          className="mt-4"
          title={`${PAGE_TITLE} could not be loaded.`}
          action={
            <button type="button" onClick={() => void refetch()} className={linkButton}>
              Try again
            </button>
          }
        />
      )}

      <section aria-label="Activity records" className="mt-4">
        <RecentActivityList
          rows={paged.rows}
          selectedId={selected?.id ?? null}
          timeFormat={timeFormat}
          sort={sort}
          onSort={sortBy}
          pinned={<BusyEnterpriseRows alerts={pinnedForPage(pinned, paged.page)} dashboardPath={routes.admin.dashboard} timeFormat={timeFormat} />}
          onSelect={(log: SystemLog) => setSelected(log.id)}
          empty={
            isLoading ? (
              <RecentActivitySkeleton />
            ) : (
            <p className="tanaw-activity-fade border-b border-(--tanaw-border-soft) px-3 py-10 text-center text-(length:--tanaw-fs-body,1rem) text-(--tanaw-text-secondary)">
              {emptyMessage}{" "}
              {filtered && !isLoading && (
                <button type="button" onClick={showAll} className={linkButton}>
                  Show all activity
                </button>
              )}
            </p>
            )
          }
        />
        {/* The page controls sit under the records, outside the list, and only while there are records to page through. */}
        {!isLoading && paged.total > 0 && <Pagination page={paged.page} pageCount={paged.pageCount} onChange={setPage} summary={activityPageSummary(paged)} ariaLabel="Activity pages" />}
      </section>

      {selected && (
        <RecentActivityDrawer
          log={selected}
          position={selectedIndex}
          total={activities.length}
          timeFormat={timeFormat}
          onClose={closeDrawer}
          onPrevious={() => moveSelection(-1)}
          onNext={() => moveSelection(1)}
        />
      )}
    </div>
  );
}
