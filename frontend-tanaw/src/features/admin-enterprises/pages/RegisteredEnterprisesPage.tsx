import { ChevronRight, CircleAlert, CircleCheck, CircleMinus, Building2, TriangleAlert, X } from "lucide-react";
import { useMemo, type ReactNode } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { adminEnterpriseDetailsPath } from "@/app/routers/routes";
import {
  Alert,
  Button,
  DEFAULT_PAGE_SIZE,
  EmptyState,
  Pagination,
  PortalPageHeader,
  SearchField,
  Select,
  Skeleton,
  SortButton,
  TableSortControl,
  ariaSortFor,
  cn,
  nextSort,
  openRowFromClick,
  pageOf,
  pageSummary,
  RollingNumber,
  captureSharedElement,
} from "@/shared/ui-kit";
import { enterpriseNameFlight } from "../model/sharedFlights";
import { useEnterpriseDirectory, useNow } from "../hooks/useEnterpriseDirectory";
import { plural, type CameraState } from "../model/cameraStatus";
import {
  ALL,
  ATTRACTION_TYPES,
  CAMERA_FILTER_OPTIONS,
  DEFAULT_FILTERS,
  SORT_COLUMNS,
  camerasSubline,
  distinctValues,
  filterEnterpriseRows,
  filtersFromParams,
  hasActiveFilters,
  pageFromParams,
  paramsFromFilters,
  resultLine,
  sortEnterpriseRows,
  sortFromParams,
  summarizeEnterprises,
  type CameraFilter,
  type EnterpriseFilters,
  type EnterpriseRow,
  type EnterpriseSort,
  type EnterpriseSortKey,
} from "../model/enterpriseDirectory";
import { PhoneFilterSheet } from "../components/PhoneFilterSheet";
import "../adminEnterprises.css";

/*
 * Registered Enterprises (/admin/enterprises). Filters, sort and page live in the URL
 * (?q=&barangay=&type=&category=&camera=&attention=1&sort=barangay&dir=desc&page=2), so returning from
 * Enterprise Details restores the list and other screens can link to "needs attention". The whole
 * filtered list is sorted before it is split into pages of five, so the order holds across pages.
 */
export function RegisteredEnterprisesPage() {
  const now = useNow();
  const directory = useEnterpriseDirectory(now);
  const [params, setParams] = useSearchParams();
  const filters = useMemo(() => filtersFromParams(params), [params]);
  const sort = useMemo(() => sortFromParams(params), [params]);
  const requestedPage = pageFromParams(params);

  const summary = useMemo(() => summarizeEnterprises(directory.rows), [directory.rows]);
  const filtered = useMemo(() => sortEnterpriseRows(filterEnterpriseRows(directory.rows, filters), sort), [directory.rows, filters, sort]);
  const current = pageOf(filtered, requestedPage);

  const barangays = useMemo(() => distinctValues(directory.rows, (row) => row.barangay), [directory.rows]);
  const categories = useMemo(() => distinctValues(directory.rows, (row) => row.attractionCategory), [directory.rows]);

  const update = (next: Partial<EnterpriseFilters>, options: { sort?: EnterpriseSort; page?: number } = {}) => {
    setParams(paramsFromFilters({ ...filters, ...next }, { sort: options.sort ?? sort, page: options.page }), { replace: true });
  };
  // A new order starts again at the first page, as a new search or filter does.
  const changeSort = (next: EnterpriseSort) => update({}, { sort: next, page: 1 });

  return (
    <div className="admin-enterprises w-full">
      <PortalPageHeader title="Registered Enterprises" description="View and manage the enterprises monitored by TANAW." />

      {directory.isError && directory.rows.length === 0 ? (
        <Alert
          tone="danger"
          title="Enterprises could not be loaded"
          action={
            <Button size="sm" variant="secondary" onClick={directory.refetch}>
              Try again
            </Button>
          }
        >
          Check the connection to the TANAW server, then try again.
        </Alert>
      ) : (
        <>
          <FigureStrip
            isLoading={directory.isLoading}
            enterprises={summary.enterprises}
            cameras={summary.cameras}
            camerasNote={camerasSubline(summary)}
            attention={summary.attention}
            onShowAttention={() => update({ ...DEFAULT_FILTERS, attention: true }, { page: 1 })}
          />

          {directory.accountsFailed && (
            <p role="status" className="mt-4 text-(length:--tanaw-fs-meta,0.875rem) text-(--tanaw-warn-ink)">
              Enterprise account details could not be loaded, so attraction codes and addresses may be missing.
            </p>
          )}

          <form
            role="search"
            aria-label="Filter enterprises"
            className="mt-5 grid grid-cols-[minmax(0,1.6fr)_repeat(4,minmax(0,1fr))] gap-3 max-xl:grid-cols-4 max-lg:grid-cols-2 max-md:grid-cols-[minmax(0,1fr)_auto] max-md:items-end max-sm:mt-4 max-sm:gap-2"
            onSubmit={(event) => event.preventDefault()}
          >
            <div className="min-w-0 max-xl:col-span-4 max-lg:col-span-2 max-md:col-span-1">
              <label htmlFor="enterprise-search" className="mb-2 block text-(length:--tanaw-fs-meta,0.875rem) font-semibold text-(--tanaw-text-secondary) max-sm:sr-only">
                Search
              </label>
              <SearchField id="enterprise-search" value={filters.search} onChange={(search) => update({ search }, { page: 1 })} placeholder="Enterprise, category or barangay" label="Search enterprises" />
            </div>
            <PhoneFilterSheet
              noun="enterprises"
              activeCount={activeSelectCount(filters)}
              onClear={() => update({ ...DEFAULT_FILTERS, search: filters.search }, { page: 1 })}
              resultLabel={directory.isLoading ? undefined : resultLine(filtered.length, directory.rows.length, filters)}
            >
              <Select label="Barangay" value={filters.barangay} onChange={(barangay) => update({ barangay }, { page: 1 })} options={[[ALL, "All barangays"], ...barangays.map((value) => [value, value] as const)]} searchable />
              <Select
                label="Attraction type"
                value={filters.attractionType}
                onChange={(attractionType) => update({ attractionType }, { page: 1 })}
                options={[[ALL, "All types"], ...ATTRACTION_TYPES.map((value) => [value, value] as const)]}
              />
              <Select
                label="Attraction category"
                value={filters.attractionCategory}
                onChange={(attractionCategory) => update({ attractionCategory }, { page: 1 })}
                options={[[ALL, "All categories"], ...categories.map((value) => [value, value] as const)]}
                searchable
              />
              <Select label="Camera status" value={filters.camera} onChange={(camera) => update({ camera: camera as CameraFilter }, { page: 1 })} options={CAMERA_FILTER_OPTIONS} />
            </PhoneFilterSheet>
          </form>

          {/* Below 60rem the rows stack and the column headers step aside, so this menu sorts in their place. */}
          <div className="mt-3 grid grid-cols-2 gap-3 max-md:grid-cols-1 max-sm:mt-2 min-[60rem]:hidden">
            <TableSortControl columns={SORT_COLUMNS} sort={sort} onChange={changeSort} />
          </div>

          {/* The active filters, when there are any: the attention chip and Clear filters. */}
          {hasActiveFilters(filters) && (
          <div className="mt-2 flex min-h-7 flex-wrap items-center gap-x-3 gap-y-2">
            {filters.attention && (
              <button
                type="button"
                aria-label="Remove filter: Needs attention"
                onClick={() => update({ attention: false }, { page: 1 })}
                className="ae-chip inline-flex min-h-7 items-center gap-1.5 rounded-full bg-(--ae-chip) px-3 text-(length:--tanaw-fs-meta,0.875rem) font-semibold text-(--tanaw-accent-ink) focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-(--tanaw-focus-ring)"
              >
                Needs attention <X size={14} aria-hidden="true" />
              </button>
            )}
            <button type="button" onClick={() => update(DEFAULT_FILTERS, { page: 1 })} className="ae-text-action rounded-sm text-(length:--tanaw-fs-meta,0.875rem) font-semibold text-(--tanaw-accent-ink) focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-(--tanaw-focus-ring)">
              Clear filters
            </button>
          </div>
          )}

          <EnterpriseTable
            rows={current.rows}
            listSearch={params.toString()}
            isLoading={directory.isLoading}
            sort={sort}
            onSort={(key) => changeSort(nextSort(sort, key))}
            empty={
              directory.rows.length === 0 ? (
                <EmptyState icon={<Building2 size={22} />} title="No registered enterprises" description="Enterprises appear here once IT registers and activates their accounts." />
              ) : (
                <EmptyState
                  icon={<Building2 size={22} />}
                  title="No enterprises match these filters"
                  description="Change the search or filters to see more enterprises."
                  action={
                    <Button variant="secondary" size="sm" onClick={() => update(DEFAULT_FILTERS, { page: 1 })}>
                      Clear filters
                    </Button>
                  }
                />
              )
            }
          />

          {!directory.isLoading && filtered.length > 0 && (
            <Pagination
              page={current.page}
              pageCount={current.pageCount}
              onChange={(next) => update({}, { page: next })}
              summary={pageSummary(current, ["enterprise", "enterprises"])}
              ariaLabel="Enterprise pages"
              className="mt-3"
            />
          )}
        </>
      )}
    </div>
  );
}

/** The dropdown filters that differ from their defaults; the search and the attention chip show on the page. */
function activeSelectCount(filters: EnterpriseFilters) {
  return [filters.barangay !== ALL, filters.attractionType !== ALL, filters.attractionCategory !== ALL, filters.camera !== DEFAULT_FILTERS.camera].filter(Boolean).length;
}

function FigureStrip({
  isLoading,
  enterprises,
  cameras,
  camerasNote,
  attention,
  onShowAttention,
}: {
  isLoading: boolean;
  enterprises: number;
  cameras: number;
  camerasNote: string;
  attention: number;
  onShowAttention: () => void;
}) {
  // Phones: the two counts side by side, Needs attention on a full row under them.
  const cell = "min-w-0 border-(--tanaw-border-soft) px-6 py-3 first:pl-0 max-md:py-3";
  const value = (content: ReactNode, className?: string) =>
    isLoading ? (
      <Skeleton className="h-9 w-16 shrink-0 max-md:h-6" />
    ) : (
      <div className={cn("ae-fade shrink-0 font-display text-4xl leading-none font-bold text-(--tanaw-text) tabular-nums max-md:text-(length:--tanaw-fs-stat,1.875rem)", className)}>
        {typeof content === "string" ? <RollingNumber value={content} /> : content}
      </div>
    );
  // Wider screens: the figure on the left, its label over its note beside it, so the strip stays one figure tall.
  // Phones stack the figure, its label and its note, or keep all three on one line (`row`); a note
  // that only restates its label stays off phones (`phoneNote: false`).
  const item = (label: string, figure: ReactNode, note: ReactNode, { row = false, phoneNote = true }: { row?: boolean; phoneNote?: boolean } = {}) => (
    <div className={cn("flex items-center gap-4", row ? "max-md:gap-2.5" : "max-md:flex-col max-md:items-start max-md:gap-0")}>
      <dd className="order-1">{figure}</dd>
      <div className="order-2 min-w-0 max-md:contents">
        <dt className={cn("text-(length:--tanaw-fs-body,1rem) font-semibold text-(--tanaw-text) max-md:order-2 max-md:text-(length:--tanaw-fs-meta,0.875rem) max-md:leading-snug", row ? null : "max-md:mt-1.5")}>{label}</dt>
        <dd className={cn("mt-0.5 text-(length:--tanaw-fs-meta,0.875rem) text-(--tanaw-text-muted) max-md:order-3 max-md:leading-snug", row ? "max-md:mt-0 max-md:ml-auto" : "max-md:mt-0.5", !phoneNote && "max-md:hidden")}>{note}</dd>
      </div>
    </div>
  );
  return (
    <dl className="grid grid-cols-3 border-y border-(--tanaw-border-soft) max-md:grid-cols-2">
      <div className={cn(cell, "max-md:pr-4")}>{item("Registered enterprises", value(enterprises.toLocaleString("en-US")), "Active enterprise accounts monitored by TANAW", { phoneNote: false })}</div>
      <div className={cn(cell, "border-l max-md:pr-0 max-md:pl-4")}>{item("Listed cameras", value(cameras.toLocaleString("en-US")), isLoading ? " " : camerasNote)}</div>
      <div className={cn(cell, "border-l max-md:col-span-2 max-md:border-t max-md:border-l-0 max-md:px-0 max-md:py-2.5")}>
        {item(
          "Needs attention",
          value(attention.toLocaleString("en-US"), attention > 0 ? "text-(--tanaw-danger)" : undefined),
          <>
            <span className="max-md:sr-only">Enterprises with a camera issue or no connection</span>
            {!isLoading && attention > 0 && (
              <>
                {" "}
                <button type="button" onClick={onShowAttention} className="relative rounded-sm font-semibold pointer-coarse:after:absolute pointer-coarse:after:-inset-x-2 pointer-coarse:after:-inset-y-3 pointer-coarse:after:content-[''] text-(--tanaw-accent-ink) underline underline-offset-4 transition-colors duration-150 ease-tanaw-out hover:text-(--tanaw-text) focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-(--tanaw-focus-ring)">
                  Show these {attention.toLocaleString("en-US")}
                </button>
              </>
            )}
          </>,
          { row: true },
        )}
      </div>
    </dl>
  );
}

const statusIcon: Record<CameraState, ReactNode> = {
  ok: <CircleCheck size={15} aria-hidden="true" />,
  issue: <TriangleAlert size={15} aria-hidden="true" />,
  offline: <TriangleAlert size={15} aria-hidden="true" />,
  unconfigured: <CircleMinus size={15} aria-hidden="true" />,
  unknown: <CircleAlert size={15} aria-hidden="true" />,
};

const statusColor: Record<CameraState, string> = {
  ok: "text-(--tanaw-accent-ink)",
  issue: "text-(--tanaw-warn-ink)",
  offline: "text-(--tanaw-danger)",
  unconfigured: "text-(--tanaw-text-secondary)",
  unknown: "text-(--tanaw-text-secondary)",
};

/** Each sortable column's share of the table width; the chevron column takes the rest. */
const COLUMN_WIDTH: Record<EnterpriseSortKey, string> = { name: "w-[29%]", barangay: "w-[11%]", code: "w-[11%]", category: "w-[21%]", cameras: "w-[16%]" };

function EnterpriseTable({
  rows,
  isLoading,
  sort,
  onSort,
  empty,
  listSearch,
}: {
  rows: EnterpriseRow[];
  isLoading: boolean;
  sort: EnterpriseSort;
  onSort: (key: EnterpriseSortKey) => void;
  empty: ReactNode;
  listSearch: string;
}) {
  const header = "px-4 py-2.5 text-left text-(length:--tanaw-fs-caption,0.8125rem) font-semibold tracking-label whitespace-nowrap text-(--tanaw-label) uppercase first:pl-3 last:pr-3";
  const cell = "px-4 py-2.5 align-top first:pl-3 last:pr-3";
  return (
    <div className="mt-1 overflow-x-auto overscroll-x-contain">
      <table className="ae-table ae-table--stack w-full text-(length:--tanaw-fs-body,1rem) text-(--tanaw-text)">
        <caption className="sr-only">Registered enterprises with their attraction classification and camera status</caption>
        <thead>
          <tr>
            {SORT_COLUMNS.map(([key, label]) => (
              <th key={key} scope="col" aria-sort={ariaSortFor(sort, key)} data-cell={key === "code" ? "code" : undefined} className={cn(header, COLUMN_WIDTH[key])}>
                <SortButton sortKey={key} sort={sort} onSort={onSort}>
                  {label}
                </SortButton>
              </th>
            ))}
            <th scope="col" className={cn(header, "w-10")}>
              <span className="sr-only">Opens details</span>
            </th>
          </tr>
        </thead>
        {/* Real rows come in one after another (a new page of them too); skeleton rows hold still. */}
        <tbody className={isLoading ? undefined : "tanaw-stagger"}>
          {isLoading
            ? // One page of rows, each bar in the box of the line it stands for (the 17px name line, 16px cell text and 14px notes, each 1.5 lines tall).
              Array.from({ length: DEFAULT_PAGE_SIZE }, (_, index) => (
                <tr key={index}>
                  <td className={cell}>
                    <span className="flex h-[1.59375rem] items-center">
                      <Skeleton className="h-4 w-44" label={index === 0 ? "Loading enterprises" : undefined} />
                    </span>
                    <span className="mt-0.5 flex h-5.25 items-center">
                      <Skeleton className="h-3 w-60 max-w-full" />
                    </span>
                  </td>
                  <td className={cell}>
                    <span className="flex h-6 items-center">
                      <Skeleton className="h-3.5 w-20" />
                    </span>
                  </td>
                  <td className={cell} data-cell="code">
                    <span className="flex h-6 items-center">
                      <Skeleton className="h-3.5 w-14" />
                    </span>
                  </td>
                  <td className={cell}>
                    <span className="flex h-6 items-center">
                      <Skeleton className="h-3.5 w-32" />
                    </span>
                    <span className="mt-0.5 flex h-5.25 items-center">
                      <Skeleton className="h-3 w-20" />
                    </span>
                  </td>
                  <td className={cell}>
                    <span className="flex h-6 items-center">
                      <Skeleton className="h-3.5 w-20" />
                    </span>
                    <span className="mt-1 flex h-5.25 items-center">
                      <Skeleton className="h-3 w-28" />
                    </span>
                  </td>
                  <td className={cell} />
                </tr>
              ))
            : rows.map((row) => {
                const place = [row.portfolio, row.address].filter(Boolean).join(". ") || "No address on record";
                return (
                <tr key={row.id} onClick={openRowFromClick} className="tanaw-row-link">
                  <th scope="row" className={cn(cell, "text-left font-normal")}>
                    <Link
                      data-row-primary
                      to={adminEnterpriseDetailsPath(row.id)}
                      state={{ listSearch }}
                      onClick={(event) => captureSharedElement(enterpriseNameFlight(row.id), event.currentTarget)}
                      className="block text-(length:--tanaw-fs-lead,1.0625rem) font-semibold"
                    >
                      {row.name}
                    </Link>
                    <span title={place} className="mt-0.5 line-clamp-2 block text-(length:--tanaw-fs-meta,0.875rem) text-(--tanaw-text-secondary) min-[60rem]:line-clamp-1">{place}</span>
                  </th>
                  <td className={cell} data-cell="barangay" data-label="Barangay">
                    {row.barangay}
                  </td>
                  <td className={cn(cell, "tabular-nums")} data-cell="code" data-label="Attraction code">
                    {row.attractionCode ?? "—"}
                  </td>
                  <td className={cell} data-cell="category" data-label="Category">
                    <span title={row.attractionCategory} className="line-clamp-2 block min-[60rem]:line-clamp-1">{row.attractionCode && <span className="ae-code-inline tabular-nums">{row.attractionCode} · </span>}{row.attractionCategory}</span>
                    {row.attractionType && <span title={row.attractionType} className="mt-0.5 line-clamp-1 block text-(length:--tanaw-fs-meta,0.875rem) text-(--tanaw-text-muted)">{row.attractionType}</span>}
                  </td>
                  <td className={cell} data-cell="cameras">
                    <span className="block font-semibold tabular-nums">{row.camera.cameraCount === null ? "Cameras unknown" : plural(row.camera.cameraCount, "camera")}</span>
                    <span className={cn("mt-1 flex items-start gap-1.5 text-(length:--tanaw-fs-meta,0.875rem) font-semibold", statusColor[row.camera.state])}>
                      <span className="mt-0.5 shrink-0">{statusIcon[row.camera.state]}</span>
                      {row.camera.label}
                    </span>
                  </td>
                  <td className={cn(cell, "w-10 text-right align-middle")} data-cell="chevron">
                    <ChevronRight size={16} aria-hidden="true" className="tanaw-row-chevron ml-auto" />
                  </td>
                </tr>
                );
              })}
        </tbody>
      </table>
      {!isLoading && rows.length === 0 && <div className="ae-fade border-b border-(--tanaw-border-soft)">{empty}</div>}
    </div>
  );
}
