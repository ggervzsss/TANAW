import { Building2, ChevronRight, Plus } from "lucide-react";
import { AnimatePresence } from "motion/react";
import { lazy, Suspense, useMemo, type ReactNode } from "react";
import { Link, useSearchParams } from "react-router-dom";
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
  sortRows,
  type TableSort,
} from "@/shared/ui-kit";
import { enterpriseManageFlight } from "../model/paths";
import { useMediaQuery } from "@/shared/ui-kit/lib/media";
import { StateText } from "../components/StateText";
import { toneText } from "../components/tones";
import { useResendInvitation } from "../hooks/useEnterpriseActions";
import { useDisplayFormats, useEnterpriseRows } from "../hooks/useEnterpriseRows";
import {
  ENTERPRISE_SORT_ACCESSORS,
  ENTERPRISE_SORT_COLUMNS,
  STATUS_FILTERS,
  accountCell,
  appCell,
  appsNote,
  cameraCell,
  camerasNote,
  enterpriseSortParams,
  filterRows,
  parseEnterpriseSort,
  parsePageParam,
  parseStatusFilter,
  placeLine,
  registeredNote,
  resendLabel,
  statusCounts,
  summarizeEnterprises,
  type DisplayFormats,
  type EnterpriseFigures,
  type EnterpriseRow,
  type EnterpriseSortKey,
  type StatusFilter,
} from "../model/enterprises";
import { manageEnterprisePath } from "../model/paths";
import "../itEnterprises.css";

// The Register dialog carries the location map (Leaflet), so it loads when it is first opened, or
// when the pointer or focus reaches a Register button, instead of with the list.
const loadRegisterEnterpriseDialog = () => import("../components/RegisterEnterpriseDialog");
const RegisterEnterpriseDialog = lazy(() => loadRegisterEnterpriseDialog().then((module) => ({ default: module.RegisterEnterpriseDialog })));
const preloadRegisterEnterpriseDialog = () => void loadRegisterEnterpriseDialog();

const filterLabel = "mb-2 block text-(length:--tanaw-fs-meta,0.875rem) font-semibold text-(--tanaw-text-secondary)";

/*
 * IT Enterprises (/it/enterprises): every enterprise account with its sign-in state, desktop app and
 * cameras. ?show=attention|pending picks the Account Status filter (All when absent or unknown, so
 * an old ?show=sending link shows every enterprise), ?q= searches, ?sort= and ?dir= pick the column
 * order (A to Z by name when absent), ?page= the page of five, and ?register=1 opens the Register
 * enterprise dialog. A new search or filter goes back to the first page.
 */
export function ITEnterprisesPage() {
  const [params, setParams] = useSearchParams();
  const status = parseStatusFilter(params.get("show"));
  const query = params.get("q") ?? "";
  const sortParam = params.get("sort");
  const dirParam = params.get("dir");
  const requestedPage = parsePageParam(params.get("page"));
  const registerOpen = params.get("register") === "1";
  const formats = useDisplayFormats();
  const { rows, isLoading, isError, healthFailed, refetch } = useEnterpriseRows();

  const figures = useMemo(() => summarizeEnterprises(rows), [rows]);
  const visible = useMemo(() => filterRows(rows, status, query), [rows, status, query]);
  // The whole filtered list is sorted before it is split into pages, so the order holds across pages.
  const sort = useMemo(() => parseEnterpriseSort(sortParam, dirParam), [sortParam, dirParam]);
  const sorted = useMemo(() => sortRows(visible, ENTERPRISE_SORT_ACCESSORS, sort), [visible, sort]);
  const current = useMemo(() => pageOf(sorted, requestedPage), [sorted, requestedPage]);
  // Each option shows how many enterprises it holds once they have loaded.
  const statusOptions = useMemo(() => {
    const counts = statusCounts(rows);
    // "All" needs no count: the figures above already say how many enterprises there are.
    return STATUS_FILTERS.map((item) => ({ value: item.key, label: item.label, meta: isLoading || item.key === "all" ? undefined : counts[item.key].toLocaleString("en-US") }));
  }, [rows, isLoading]);

  const setParam = (changes: Record<string, string | null>) => {
    setParams(
      (current) => {
        const next = new URLSearchParams(current);
        for (const [key, value] of Object.entries(changes)) {
          if (value) next.set(key, value);
          else next.delete(key);
        }
        return next;
      },
      { replace: true },
    );
  };
  const showStatus = (key: StatusFilter) => setParam({ show: key === "all" ? null : key, page: null });
  const changeSort = (next: TableSort<EnterpriseSortKey>) => setParam({ ...enterpriseSortParams(next), page: null });
  const showPage = (value: number) => setParam({ page: value > 1 ? String(value) : null });

  return (
    <div className="it-enterprises w-full">
      <PortalPageHeader
        title="Enterprises"
        description="Register enterprises, send their sign-in invitations, and keep their desktop apps and cameras sending data."
        actions={
          <Button size="lg" leadingIcon={<Plus size={16} aria-hidden="true" />} onPointerEnter={preloadRegisterEnterpriseDialog} onFocus={preloadRegisterEnterpriseDialog} onClick={() => setParam({ register: "1" })}>
            Register enterprise
          </Button>
        }
      />

      {isError && rows.length === 0 ? (
        <Alert
          tone="danger"
          title="Enterprises could not be loaded"
          action={
            <Button size="sm" variant="secondary" onClick={refetch}>
              Try again
            </Button>
          }
        >
          Check the connection to the TANAW server, then try again.
        </Alert>
      ) : (
        <>
          <Figures isLoading={isLoading} figures={figures} onShowAttention={() => setParam({ show: "attention", q: null, page: null })} />

          {healthFailed && (
            <p role="status" className="mt-4 text-(length:--tanaw-fs-meta,0.875rem) text-(--tanaw-warn-ink)">
              Desktop app and camera status could not be loaded, so those columns may be empty.
            </p>
          )}

          {/*
           * Search and Account Status share one row; phones stack them full width. Below 1280px the
           * column headers are hidden with the stacked rows, so Sort by joins the row there.
           */}
          <div className="mt-5 flex flex-wrap items-end gap-x-4 gap-y-4">
            <div className="min-w-0 flex-[1_1_20rem] max-sm:basis-full sm:max-w-96">
              <label htmlFor="it-enterprise-search" className={cn(filterLabel, "max-sm:sr-only")}>
                Search
              </label>
              <SearchField
                id="it-enterprise-search"
                value={query}
                onChange={(value) => setParam({ q: value || null, page: null })}
                placeholder="Enterprise, barangay or owner email"
                label="Search enterprises"
              />
            </div>
            <div className="w-56 min-w-0 max-sm:w-full">
              <span aria-hidden="true" className={cn(filterLabel, "max-sm:hidden")}>
                Account Status
              </span>
              <Select ariaLabel="Account Status" phonePrefix="Account Status" value={status} onChange={(value) => showStatus(parseStatusFilter(value))} options={statusOptions} />
            </div>
            <TableSortControl columns={ENTERPRISE_SORT_COLUMNS} sort={sort} onChange={changeSort} className="w-64 min-w-0 max-sm:w-full xl:hidden" />
          </div>

          {/* The page controls announce the count while there are rows; this line covers loading and no matches. */}
          <p role="status" className="sr-only">
            {isLoading ? "Loading enterprises" : visible.length === 0 ? `Showing 0 of ${rows.length} enterprises` : ""}
          </p>

          <EnterpriseTable
            rows={current.rows}
            isLoading={isLoading}
            formats={formats}
            sort={sort}
            onSort={(key) => changeSort(nextSort(sort, key))}
            empty={
              rows.length === 0 ? (
                <EmptyState
                  icon={<Building2 size={22} />}
                  title="No enterprises registered yet"
                  description="Register an enterprise to send its owner a sign-in invitation."
                  action={
                    <Button size="sm" onPointerEnter={preloadRegisterEnterpriseDialog} onFocus={preloadRegisterEnterpriseDialog} onClick={() => setParam({ register: "1" })}>
                      Register enterprise
                    </Button>
                  }
                />
              ) : (
                <EmptyState
                  icon={<Building2 size={22} />}
                  title="No enterprises match."
                  description="Check the spelling, or show all enterprises."
                  action={
                    <Button size="sm" variant="secondary" onClick={() => setParam({ show: null, q: null, page: null })}>
                      Show all enterprises
                    </Button>
                  }
                />
              )
            }
          />

          {!isLoading && current.total > 0 && (
            <Pagination page={current.page} pageCount={current.pageCount} onChange={showPage} summary={pageSummary(current, ["enterprise", "enterprises"])} ariaLabel="Enterprise pages" className="mt-3" />
          )}
        </>
      )}

      <AnimatePresence>
        {registerOpen && (
          <Suspense key="register-enterprise" fallback={null}>
            <RegisterEnterpriseDialog onClose={() => setParam({ register: null })} />
          </Suspense>
        )}
      </AnimatePresence>
    </div>
  );
}

function Figures({ isLoading, figures, onShowAttention }: { isLoading: boolean; figures: EnterpriseFigures; onShowAttention: () => void }) {
  const cell = "ite-figure min-w-0";
  const note = "block text-(length:--tanaw-fs-meta,0.875rem) text-(--tanaw-text-muted)";
  // From 640px the figure leads on the left with its label over its note beside it, so the strip stays one figure
  // tall; phones stack the figure, its label and its note, as the Admin enterprises strip does.
  const item = (label: string, figure: ReactNode, noteLine: ReactNode) => (
    <div className="flex items-center gap-4 max-sm:flex-col max-sm:items-start max-sm:gap-0">
      <dd className="order-1 shrink-0">{figure}</dd>
      <div className="order-2 min-w-0 max-sm:contents">
        <dt className="text-(length:--tanaw-fs-body,1rem) font-semibold text-(--tanaw-text-secondary) max-sm:order-2 max-sm:mt-1.5 max-sm:text-(length:--tanaw-fs-meta,0.875rem) max-sm:leading-snug">{label}</dt>
        <dd className="mt-0.5 max-sm:order-3 max-sm:mt-1 max-sm:leading-snug">{noteLine}</dd>
      </div>
    </div>
  );
  // A note line holds its height while the figures load, so the strip does not grow when they arrive.
  const noteSkeleton = (
    <span className="flex h-5 items-center">
      <Skeleton className="h-3 w-40 max-w-full" />
    </span>
  );
  const value = (main: number, of?: number) =>
    isLoading ? (
      <Skeleton className="h-9 w-20 max-sm:h-6" />
    ) : (
      <span className="ite-value block text-4xl whitespace-nowrap leading-none font-semibold tracking-[-0.03em] text-(--tanaw-text) tabular-nums">
        <RollingNumber value={main} />
        {of !== undefined && " "}
        {of !== undefined && <span className="text-xl font-medium tracking-normal text-(--tanaw-text-muted) max-sm:text-base">of {of.toLocaleString("en-US")}</span>}
      </span>
    );
  return (
    <dl className="ite-figures">
      <div className={cell}>{item("Registered enterprises", value(figures.total), <span className={note}>{isLoading ? noteSkeleton : registeredNote(figures)}</span>)}</div>
      <div className={cell}>{item("Desktop apps sending data", value(figures.appsSending, figures.appsTotal), <span className={note}>{isLoading ? noteSkeleton : appsNote(figures)}</span>)}</div>
      <div className={cell}>
        {item(
          "Cameras counting",
          value(figures.camerasCounting, figures.camerasTotal),
          <span className={cn(note, "flex flex-wrap items-center gap-x-2.5 gap-y-1")}>
            {isLoading ? noteSkeleton : camerasNote(figures)}
            {!isLoading && figures.attention > 0 && (
              <button
                type="button"
                onClick={onShowAttention}
                className="ease-tanaw-out rounded-sm font-semibold text-(--tanaw-accent-ink) underline decoration-(--tanaw-accent-ink)/40 underline-offset-4 transition-[text-decoration-color] duration-200 hover:decoration-(--tanaw-accent-ink) focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-(--tanaw-focus-ring) pointer-coarse:min-h-11 pointer-coarse:text-left"
              >
                Show places that need attention
              </button>
            )}
          </span>,
        )}
      </div>
    </dl>
  );
}

type EnterpriseTableProps = {
  rows: EnterpriseRow[];
  isLoading: boolean;
  formats: DisplayFormats;
  sort: TableSort<EnterpriseSortKey>;
  onSort: (key: EnterpriseSortKey) => void;
  empty: ReactNode;
};

function EnterpriseTable({ rows, isLoading, formats, sort, onSort, empty }: EnterpriseTableProps) {
  const head = "px-4 py-3 text-(length:--tanaw-fs-caption,0.8125rem) leading-5 font-semibold tracking-label text-(--tanaw-label) uppercase";
  // Below 1280px the header row is hidden with the stacked rows and Sort by takes over, so the header
  // keeps its column names for screen readers but drops its buttons, which nobody could see to press.
  const headersShown = useMediaQuery("(width >= 80rem)");
  const sortable = (key: EnterpriseSortKey, label: string, className: string) => (
    <th scope="col" aria-sort={ariaSortFor(sort, key)} className={cn(head, className)}>
      {headersShown ? (
        <SortButton sortKey={key} sort={sort} onSort={onSort}>
          {label}
        </SortButton>
      ) : (
        label
      )}
    </th>
  );
  return (
    // Below 1280px the rows stack into records (itEnterprises.css), so nothing scrolls sideways.
    <div className="relative mt-3 overflow-x-auto overscroll-x-contain max-xl:overflow-visible">
      <table className="ite-table w-full min-w-245 border-separate border-spacing-0 text-left text-(length:--tanaw-fs-body,1rem)">
        <caption className="sr-only">Enterprises with their account, desktop app and cameras</caption>
        <thead>
          <tr>
            {sortable("enterprise", "Enterprise", "w-[28%] pl-3")}
            {sortable("account", "Account", "w-[21%]")}
            {sortable("app", "Desktop app", "w-[22%]")}
            {sortable("cameras", "Cameras", "w-[16%]")}
            <th scope="col" className={cn(head, "pr-3 text-right")}>
              <span className="sr-only">Actions</span>
            </th>
          </tr>
        </thead>
        <tbody className={isLoading ? undefined : "tanaw-stagger"}>
          {isLoading
            ? Array.from({ length: DEFAULT_PAGE_SIZE }, (_, index) => (
                <tr key={index} className="align-top">
                  {Array.from({ length: 4 }, (__, cellIndex) => (
                    <td key={cellIndex} className={cn("px-4 py-2.5", cellIndex === 0 && "pl-3")}>
                      <span className="flex h-6 items-center">
                        <Skeleton className={cellIndex === 0 ? "h-4 w-3/4" : "h-3.5 w-2/3"} />
                      </span>
                      <span className="mt-0.5 flex h-5.25 items-center">
                        <Skeleton className="h-3 w-1/2" />
                      </span>
                    </td>
                  ))}
                  <td className="py-2.5 pr-3 pl-4">
                    <span className="block min-h-10" />
                  </td>
                </tr>
              ))
            : rows.map((row) => <EnterpriseTableRow key={row.id} row={row} formats={formats} />)}
        </tbody>
      </table>
      {!isLoading && rows.length === 0 && empty}
    </div>
  );
}

function EnterpriseTableRow({ row, formats }: { row: EnterpriseRow; formats: DisplayFormats }) {
  const account = accountCell(row, formats);
  const app = appCell(row, formats);
  const cameras = cameraCell(row);
  const resend = resendLabel(row);
  const sub = "mt-0.5 block text-(length:--tanaw-fs-meta,0.875rem) text-(--tanaw-text-muted)";
  return (
    <tr onClick={openRowFromClick} className="tanaw-row-link align-top">
      <th scope="row" className="py-2.5 pr-4 pl-3 font-normal">
        <Link
          data-row-primary
          to={manageEnterprisePath(row.enterpriseId)}
          onClick={(event) => captureSharedElement(enterpriseManageFlight(row.enterpriseId), event.currentTarget)}
          className="block font-semibold text-(--tanaw-text)"
        >
          {row.name}
        </Link>
        <span className="mt-0.5 block text-(length:--tanaw-fs-meta,0.875rem) text-(--tanaw-text-secondary)">{placeLine(row)}</span>
      </th>
      <td data-label="Account" className="px-4 py-2.5">
        <StateText tone={account.tone}>{account.label}</StateText>
        <span className={cn(sub, "wrap-anywhere")}>{account.sub}</span>
      </td>
      <td data-label="Desktop app" className="px-4 py-2.5">
        <StateText tone={app.tone} dot>
          {app.label}
        </StateText>
        {app.sub && <span className={sub}>{app.sub}</span>}
      </td>
      <td data-label="Cameras" className="px-4 py-2.5">
        <span className={cn("block font-semibold", toneText[cameras.tone])}>{cameras.label}</span>
        {cameras.sub && <span className={sub}>{cameras.sub}</span>}
      </td>
      <td data-actions={resend ? "" : undefined} className="py-2.5 pr-3 pl-4 text-right">
        <div className="inline-flex min-h-10 items-center gap-4">
          {resend && <ResendInvitationButton row={row} label={resend} />}
          <ChevronRight size={16} aria-hidden="true" className="tanaw-row-chevron" />
        </div>
      </td>
    </tr>
  );
}

function ResendInvitationButton({ row, label }: { row: EnterpriseRow; label: string }) {
  const resend = useResendInvitation();
  return (
    <Button variant="secondary" className="pointer-coarse:min-h-11" loading={resend.isPending} onClick={() => resend.mutate(row.id)} aria-label={`${label} to ${row.name}`}>
      {label}
    </Button>
  );
}
