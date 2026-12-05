import { ChevronDown, ScrollText } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { useLinkedActivityPage } from "@/features/system-logs/hooks/useLinkedActivityPage";
import { Alert, cn, DEFAULT_PAGE_SIZE, EmptyState, Pagination, SegmentedControl, Skeleton, SortButton, TableSortControl, useTableView } from "@/shared/ui-kit";
import { formatPhilippineTime, type SystemDateFormat, type SystemTimeFormat } from "@/shared/utils/dateTime";
import {
  activityIdFields,
  activityOriginFields,
  DEFAULT_SYSTEM_ACTIVITY_SORT,
  filterSystemActivity,
  parseSystemActivityFilter,
  SYSTEM_ACTIVITY_SORT_ACCESSORS,
  SYSTEM_ACTIVITY_SORT_COLUMNS,
  SYSTEM_ACTIVITY_SORT_FIRST,
  SYSTEM_ACTIVITY_TYPE_LABELS,
  systemActivityFilterOptions,
  systemActivityLinks,
  systemActivityPageSummary,
  systemActivityRow,
  type SystemActivityFilter,
  type SystemActivityLog,
  type SystemActivityRow,
  type SystemActivitySortKey,
  type SystemActivityType,
  type TechnicalField,
} from "../model";

const TYPE_TEXT: Record<SystemActivityType, string> = {
  security: "text-(--tanaw-warning-text)",
  requests: "text-(--tanaw-accent-ink)",
  accounts: "text-(--tanaw-text-secondary)",
  enterprises: "text-(--tanaw-text-secondary)",
  system: "text-(--tanaw-text-secondary)",
};

const ROW_GRID = "grid grid-cols-[9.5rem_minmax(0,1fr)_minmax(12rem,17rem)_11rem_1.25rem] gap-4 max-lg:grid-cols-[minmax(0,1fr)_1.25rem] max-lg:gap-x-3 max-lg:gap-y-1";
const linkButton = "font-semibold text-(--tanaw-accent-ink) underline-offset-2 hover:underline focus-visible:rounded-sm focus-visible:outline-2 focus-visible:outline-(--tanaw-focus-ring)";

type ActivityTabProps = {
  logs: readonly SystemActivityLog[];
  isLoading: boolean;
  isError: boolean;
  onRetry: () => void;
  expandedId: string | null;
  onExpand: (id: string | null) => void;
  now: Date;
  dateFormat: SystemDateFormat;
  timeFormat: SystemTimeFormat;
};

/**
 * Every activity record, filtered by type, newest first until IT sorts by another column, five to a
 * page. A row opens to show its technical detail.
 */
export function ActivityTab({ logs, isLoading, isError, onRetry, expandedId, onExpand, now, dateFormat, timeFormat }: ActivityTabProps) {
  const [filter, setFilter] = useState<SystemActivityFilter>("all");
  const filtered = useMemo(() => filterSystemActivity(logs, filter), [logs, filter]);
  // The whole list of the type is sorted before it is paged, and choosing another type starts again at page 1.
  const { sort, toggleSort, setSort, sorted, current, setPage } = useTableView({
    rows: filtered,
    accessors: SYSTEM_ACTIVITY_SORT_ACCESSORS,
    initialSort: DEFAULT_SYSTEM_ACTIVITY_SORT,
    resetKey: filter,
  });
  const expandedIndex = expandedId ? sorted.findIndex((log) => log.id === expandedId) : -1;
  // A linked activity (?activity=<id>) opens on the page that holds it.
  useLinkedActivityPage({ id: expandedId, index: expandedIndex, page: current.page, setPage });
  const rows = useMemo(() => current.rows.map((log) => systemActivityRow(log, now, dateFormat)), [current.rows, now, dateFormat]);

  // A linked activity scrolls into view once its row exists.
  const scrolledTo = useRef<string | null>(null);
  useEffect(() => {
    if (!expandedId || scrolledTo.current === expandedId || expandedIndex < 0) return;
    scrolledTo.current = expandedId;
    const row = document.querySelector<HTMLElement>(`[data-activity-row="${CSS.escape(expandedId)}"]`);
    row?.scrollIntoView({ block: "center" });
  }, [expandedId, expandedIndex]);

  const sortBy = (key: SystemActivitySortKey) => toggleSort(key, SYSTEM_ACTIVITY_SORT_FIRST[key]);

  return (
    <div>
      <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3">
        <SegmentedControl
          className="it-system__pills"
          ariaLabel="Activity type"
          options={systemActivityFilterOptions}
          value={filter}
          onChange={(value) => setFilter(parseSystemActivityFilter(value))}
        />
        <p className="text-(length:--tanaw-fs-meta,0.875rem) text-(--tanaw-text-secondary)">Entries never change. Select one to see the technical detail.</p>
      </div>
      {/* Below 1024px the column headers hide and the entries stack, so the order is chosen here. */}
      <TableSortControl columns={SYSTEM_ACTIVITY_SORT_COLUMNS} sort={sort} onChange={setSort} firstDirections={SYSTEM_ACTIVITY_SORT_FIRST} className="mt-3 sm:max-w-sm lg:hidden" />

      {isError && (
        <Alert
          tone="danger"
          className="mt-4"
          title="Activity could not be loaded."
          action={
            <button type="button" onClick={onRetry} className={linkButton}>
              Try again
            </button>
          }
        />
      )}

      <div className="mt-4">
        {/* The entries are buttons rather than table cells, so each header names its order to screen readers. */}
        <div
          role="group"
          aria-label="Sort the entries by"
          className={cn(ROW_GRID, "it-system__head tracking-label px-3 py-3 text-(length:--tanaw-fs-caption,0.8125rem) leading-5 font-semibold text-(--tanaw-label) uppercase max-lg:hidden")}
        >
          {SYSTEM_ACTIVITY_SORT_COLUMNS.map(([key, label]) => (
            <span key={key} className="min-w-0">
              <SortButton sortKey={key} sort={sort} onSort={sortBy} describeState>
                {label}
              </SortButton>
            </span>
          ))}
          <span aria-hidden="true" />
        </div>

        {isLoading ? (
          <div role="status" aria-label="Loading activity" aria-busy="true">
            {Array.from({ length: DEFAULT_PAGE_SIZE }, (_, index) => (
              <div key={index} className={cn(ROW_GRID, "items-start border-b border-(--tanaw-border-soft) px-3 py-3")}>
                {/* When, activity, by and type, each bar in its text line's height; on phones they stack under the activity. */}
                <span className="max-lg:order-2 max-lg:col-start-1">
                  <span className="flex h-5 items-center">
                    <Skeleton className="h-3.5 w-16" />
                  </span>
                  <span className="flex h-5 items-center max-lg:hidden">
                    <Skeleton className="h-3 w-12" />
                  </span>
                </span>
                <span className="max-lg:order-1 max-lg:col-start-1">
                  <span className="flex h-5.5 items-center">
                    <Skeleton className="h-4 w-3/5" />
                  </span>
                  <span className="mt-0.5 flex h-5 items-center">
                    <Skeleton className="h-3 w-4/5" />
                  </span>
                </span>
                <span className="max-lg:order-3 max-lg:col-start-1">
                  <span className="flex h-5 items-center">
                    <Skeleton className="h-3.5 w-24" />
                  </span>
                  <span className="flex h-5 items-center max-lg:hidden">
                    <Skeleton className="h-3 w-16" />
                  </span>
                </span>
                <span className="flex h-5 items-center max-lg:order-4 max-lg:col-start-1">
                  <Skeleton className="h-3.5 w-20" />
                </span>
                <span className="max-lg:col-start-2 max-lg:row-start-1" />
              </div>
            ))}
          </div>
        ) : rows.length === 0 ? (
          !isError && (
            <EmptyState
              icon={<ScrollText size={22} />}
              title={filter === "all" ? "No activity yet" : `No ${SYSTEM_ACTIVITY_TYPE_LABELS[filter].toLowerCase()} activity`}
              description={filter === "all" ? "What people and TANAW do will show here." : "Choose All to see every entry."}
              minHeightClassName="min-h-48"
            />
          )
        ) : (
          <ul aria-label="Activity entries">
            {rows.map((row) => (
              <ActivityRow key={row.log.id} row={row} expanded={row.log.id === expandedId} onToggle={() => onExpand(row.log.id === expandedId ? null : row.log.id)} timeFormat={timeFormat} />
            ))}
          </ul>
        )}
      </div>

      {!isLoading && current.total > 0 && <Pagination page={current.page} pageCount={current.pageCount} onChange={setPage} summary={systemActivityPageSummary(current)} ariaLabel="Activity pages" />}
    </div>
  );
}

function ActivityRow({ row, expanded, onToggle, timeFormat }: { row: SystemActivityRow; expanded: boolean; onToggle: () => void; timeFormat: SystemTimeFormat }) {
  const { log } = row;
  const panelId = `activity-detail-${log.id}`;
  return (
    <li className="it-system__row" data-expanded={expanded || undefined}>
      <button
        type="button"
        data-activity-row={log.id}
        aria-expanded={expanded}
        aria-controls={panelId}
        onClick={onToggle}
        className={cn(
          ROW_GRID,
          "w-full cursor-pointer items-start px-3 py-3 text-left text-(length:--tanaw-fs-body,1rem) text-(--tanaw-text) focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-(--tanaw-focus-ring)",
        )}
      >
        <span className="text-(length:--tanaw-fs-body,1rem) max-lg:order-2 max-lg:col-start-1 max-lg:flex max-lg:gap-1.5 max-lg:text-(length:--tanaw-fs-meta,0.875rem) max-lg:text-(--tanaw-text-secondary)">
          <span className="block font-semibold max-lg:font-medium">{row.day}</span>
          <span className="block text-(length:--tanaw-fs-meta,0.875rem) text-(--tanaw-text-secondary) tabular-nums">
            <span className="lg:hidden" aria-hidden="true">
              ·{" "}
            </span>
            {formatPhilippineTime(log.timestamp, timeFormat)}
          </span>
        </span>
        <span className="min-w-0 max-lg:order-1 max-lg:col-start-1">
          <span className="block font-semibold">{row.title}</span>
          <span className="mt-0.5 line-clamp-2 block text-(length:--tanaw-fs-meta,0.875rem) text-(--tanaw-text-secondary)">{log.summary}</span>
        </span>
        <span className="min-w-0 text-(length:--tanaw-fs-body,1rem) max-lg:order-3 max-lg:col-start-1 max-lg:text-(length:--tanaw-fs-meta,0.875rem)">
          <span className="block font-semibold wrap-break-word max-lg:inline">{row.actor}</span>
          {row.role && (
            <span className="block text-(length:--tanaw-fs-meta,0.875rem) text-(--tanaw-text-secondary) max-lg:inline">
              <span className="lg:hidden">, </span>
              {row.role}
            </span>
          )}
        </span>
        <span className={cn("text-(length:--tanaw-fs-meta,0.875rem) font-semibold max-lg:order-4 max-lg:col-start-1", TYPE_TEXT[row.type])}>{row.typeLabel}</span>
        <ChevronDown
          size={18}
          aria-hidden="true"
          className={cn(
            "ease-tanaw-out mt-0.5 text-(--tanaw-text-secondary) transition-transform duration-200 motion-reduce:transition-none max-lg:col-start-2 max-lg:row-start-1",
            expanded && "rotate-180 text-(--tanaw-accent-ink)",
          )}
        />
      </button>
      {expanded && <ActivityDetail log={log} id={panelId} />}
    </li>
  );
}

function FieldList({ fields }: { fields: readonly TechnicalField[] }) {
  return (
    <>
      {fields.map((field) => (
        <div key={field.label} className="min-w-0">
          <dt className="text-(length:--tanaw-fs-meta,0.875rem) text-(--tanaw-text-muted)">{field.label}</dt>
          <dd className={cn("mt-0.5 wrap-anywhere text-(--tanaw-text)", field.mono ? "font-mono text-(length:--tanaw-fs-meta,0.875rem)" : "text-(length:--tanaw-fs-body,1rem)")}>
            {field.value}
            {field.detail && <span className="mt-0.5 block font-mono text-(length:--tanaw-fs-caption,0.8125rem) text-(--tanaw-text-muted)">{field.detail}</span>}
          </dd>
        </div>
      ))}
    </>
  );
}

function ActivityDetail({ log, id }: { log: SystemActivityLog; id: string }) {
  const links = systemActivityLinks(log);
  return (
    <div id={id} role="region" aria-label={`Technical detail: ${log.action}`} className="it-system__detail px-4 pt-3.5 pb-4">
      {log.itDetail?.trim() && (
        <div className="mb-3.5">
          <p className="text-(length:--tanaw-fs-meta,0.875rem) text-(--tanaw-text-muted)">Technical detail</p>
          <p className="mt-0.5 font-mono text-(length:--tanaw-fs-meta,0.875rem) wrap-anywhere whitespace-pre-wrap text-(--tanaw-text)">{log.itDetail.trim()}</p>
        </div>
      )}
      <dl className="grid grid-cols-3 gap-x-6 gap-y-3 max-lg:grid-cols-1">
        <FieldList fields={activityOriginFields(log)} />
      </dl>
      <dl className="mt-3.5 grid grid-cols-3 gap-x-6 gap-y-3 border-t border-(--tanaw-border-soft) pt-3.5 max-lg:grid-cols-1">
        <FieldList fields={activityIdFields(log)} />
      </dl>
      {links.length > 0 && (
        <p className="mt-3.5 flex flex-wrap gap-x-5 gap-y-1 text-(length:--tanaw-fs-body,1rem)">
          {links.map((link) => (
            <Link key={link.to} to={link.to} className={linkButton}>
              {link.label}
            </Link>
          ))}
        </p>
      )}
    </div>
  );
}
