import { FileClock, Info } from "lucide-react";
import { useMemo, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { routes } from "@/app/routers/routes";
import { Button, MonthPicker, Pagination, PortalPageHeader, TableSortControl, pageOf, sortRows, type PickerMonth, type TableSort } from "@/shared/ui-kit";
import { EnterpriseReportDialog } from "../components/EnterpriseReportDialog";
import { ReportActionConfirmDialog } from "../components/ReportActionConfirmDialog";
import { ConsolidationProgress } from "../components/ConsolidationProgress";
import { StaffReportsFilters } from "../components/StaffReportsFilters";
import { StaffReportsTable } from "../components/StaffReportsTable";
import { StaffTableSkeleton, type StaffTableSkeletonColumn } from "../components/StaffTableSkeleton";
import { useStaffReports } from "../hooks/useStaffReports";
import { currentReportingMonth, monthIndexOf } from "../model/reportStatuses";
import { formatReportingMonth, monthKey, parseMonthKey, reportingMonth, reportingMonthOptionsFromKeys, type ReportingMonth } from "../model/reportingMonth";
import {
  consolidateButton,
  DEFAULT_STAFF_REPORT_SORT,
  draftReportNote,
  EMPTY_STAFF_REPORT_FILTERS,
  filterStaffReportRows,
  generateConfirmMessage,
  hasStaffReportFilters,
  INCOMPLETE_SUBMISSIONS_MESSAGE,
  INCOMPLETE_SUBMISSIONS_TITLE,
  incompleteSubmissionsDetail,
  parseStaffReportFilters,
  STAFF_REPORT_FIRST_DIRECTIONS,
  STAFF_REPORT_SORT,
  STAFF_REPORT_SORT_KEYS,
  staffReportFilterParams,
  staffReportsCaption,
  staffReportsSummary,
  type StaffReportFilters,
  type StaffReportRow,
  type StaffReportSortKey,
} from "../model/staffReports";
import { pageForTarget, pageParam, parsePageParam, parseTableSort, tableSortParams } from "../model/tableParams";
import "../reports.css";

/** The columns of StaffReportsTable, for its loading rows. */
const STAFF_REPORT_COLUMNS: readonly StaffTableSkeletonColumn[] = [
  { header: "Enterprise", width: "w-3/5", sortKey: "enterprise" },
  { header: "Report ID", className: "tanaw-hide-sm tanaw-hide-md", width: "w-24", cell: "meta", sortKey: "report" },
  { header: "Sent", className: "tanaw-hide-sm", width: "w-28", cell: "meta", sortKey: "sent" },
  { header: "Submitted by", className: "tanaw-hide-sm tanaw-hide-md", width: "w-28", cell: "meta", sortKey: "submittedBy" },
  { header: "Submission", pill: true, sortKey: "submission" },
  { header: "Staff review", pill: true, sortKey: "review" },
  { header: <span className="sr-only">Action</span>, width: "w-16" },
];

/** The sortable columns for the phone's "Sort by" menu, where the stacked rows have no header. */
const STAFF_REPORT_SORT_COLUMNS: readonly (readonly [StaffReportSortKey, string])[] = [
  ["enterprise", "Enterprise"],
  ["report", "Report ID"],
  ["sent", "Sent"],
  ["submittedBy", "Submitted by"],
  ["submission", "Submission"],
  ["review", "Staff review"],
];

/**
 * Staff Reports. URL: `?month=2026-10` (the reporting month, default the current one), the filters
 * `&q=&submission=submitted|pending|missing&review=waiting|reviewing|consolidated&barangay=`,
 * `&sort=<column>&dir=asc|desc&page=2` for the order and page (Submission, Missing first, and the
 * first page by default), and `&report=<intake report id>` for the open report.
 */
function toPickerMonth({ month, year }: ReportingMonth): PickerMonth {
  return { year, monthIndex: monthIndexOf(month) };
}

export function StaffReportsPage() {
  const [params, setParams] = useSearchParams();
  const navigate = useNavigate();
  const [today] = useState(() => new Date());
  const current = useMemo(() => currentReportingMonth(today), [today]);
  const monthParam = params.get("month");
  const month = useMemo(() => parseMonthKey(monthParam) ?? current, [current, monthParam]);
  const filters = useMemo(() => parseStaffReportFilters(params), [params]);
  const reportId = params.get("report");
  const [isConfirmOpen, setIsConfirmOpen] = useState(false);
  const data = useStaffReports(month, today);
  const { progress, consolidatedReport } = data;
  const monthLabel = formatReportingMonth(month);
  const button = consolidateButton(progress, consolidatedReport, monthLabel);
  const draft = consolidatedReport?.status === "Draft" ? consolidatedReport : undefined;
  const openReport = reportId ? data.reports.find((report) => report.id === reportId) : undefined;
  const sort = useMemo(() => parseTableSort(params, STAFF_REPORT_SORT_KEYS, DEFAULT_STAFF_REPORT_SORT, STAFF_REPORT_FIRST_DIRECTIONS), [params]);
  // The whole filtered list is sorted before it is paged, so the order holds across pages.
  const sortedRows = useMemo(() => sortRows(filterStaffReportRows(data.rows, filters), STAFF_REPORT_SORT, sort), [data.rows, filters, sort]);
  // A link to one report (from a notification, say) shows the page with its row, so the row is there when the report closes.
  const tablePage = pageOf(sortedRows, pageForTarget(sortedRows, reportId ? (row) => row.report?.id === reportId : null, parsePageParam(params)));
  const filtered = hasStaffReportFilters(filters);
  // Any month from the oldest report up to the newest (at least the current reporting month).
  const knownMonths = reportingMonthOptionsFromKeys(data.months, current);

  const updateParams = (patch: Record<string, string | null>) => {
    const next = new URLSearchParams(params);
    for (const [key, value] of Object.entries(patch)) {
      if (value) next.set(key, value);
      else next.delete(key);
    }
    setParams(next, { replace: true });
  };
  // Closing keeps the page that shows the report's row.
  const closeReport = () => updateParams({ report: null, page: pageParam(tablePage.page) });
  // A new search, filter, month or order starts again on the first page.
  const changeFilters = (patch: Partial<StaffReportFilters>) => updateParams({ ...staffReportFilterParams({ ...filters, ...patch }), page: null });
  const clearFilters = () => updateParams({ ...staffReportFilterParams(EMPTY_STAFF_REPORT_FILTERS), page: null });
  const changeSort = (next: TableSort<StaffReportSortKey>) => updateParams({ ...tableSortParams(next, DEFAULT_STAFF_REPORT_SORT), page: null });
  const ready = !data.isLoading && !data.isFinalLoading && !data.isError;
  const canGenerate = button.enabled && ready;
  // A quiet line under the caption: the month's draft, and why Generate cannot be pressed.
  const hasNote = ready && Boolean(draft || button.reason);
  const reportLink = (report: { id: string; period: string }) => `${routes.staff.consolidatedReports}?year=${/\d{4}/.exec(report.period)?.[0] ?? String(month.year)}&report=${encodeURIComponent(report.id)}`;

  return (
    <>
      <PortalPageHeader
        title="Reports"
        description={staffReportsCaption(month)}
        actions={
          <div className="tanaw-staff-reports-actions">
            <MonthPicker
              label="Reporting month"
              hideLabel
              value={toPickerMonth(month)}
              onChange={(value) => updateParams({ month: monthKey(reportingMonth(value.monthIndex, value.year)), report: null, page: null })}
              min={toPickerMonth(knownMonths[knownMonths.length - 1])}
              max={toPickerMonth(knownMonths[0])}
              highlight={toPickerMonth(current)}
              highlightLabel="Current reporting month"
              className="w-56"
            />
            {/* On a phone, Generate rides in a bar along the foot of the screen once it can be pressed (reports.css). */}
            <div className="tanaw-staff-generate" data-ready={canGenerate || undefined}>
              <Button disabled={!canGenerate} loading={data.generate.isPending} aria-describedby={hasNote ? "staff-generate-note" : undefined} onClick={() => setIsConfirmOpen(true)}>
                {button.label}
              </Button>
            </div>
          </div>
        }
      >
        {hasNote && (
          <p id="staff-generate-note" className="tanaw-staff-generate-note">
            {draft ? <FileClock size={16} aria-hidden="true" /> : <Info size={16} aria-hidden="true" />}
            <span>
              {[draft ? draftReportNote(monthLabel, draft) : null, button.reason].filter(Boolean).join(" ")}
              {consolidatedReport && (
                <>
                  {" "}
                  <Link to={reportLink(consolidatedReport)}>{draft ? "View draft" : "View report"}</Link>
                </>
              )}
            </span>
          </p>
        )}
      </PortalPageHeader>

      {ready && <ConsolidationProgress progress={progress} />}
      <StaffReportsFilters rows={data.rows} filters={filters} onChange={changeFilters} />
      {/* Phones stack the rows without their column headers, so the order is chosen here instead. */}
      {!data.isLoading && !data.isError && data.rows.length > 0 && (
        <TableSortControl className="mt-3 sm:hidden" columns={STAFF_REPORT_SORT_COLUMNS} sort={sort} onChange={changeSort} firstDirections={STAFF_REPORT_FIRST_DIRECTIONS} />
      )}

      {/* The count of what the filters left is in the summary under the table. */}
      {filtered && (
        <p className="mt-4 text-(length:--tanaw-fs-meta,0.875rem)">
          <button type="button" onClick={clearFilters} className="rounded-sm font-semibold text-(--tanaw-accent-ink) underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-(--tanaw-focus-ring)">
            Clear filters
          </button>
        </p>
      )}
      <div className={filtered ? "mt-3" : "mt-4"}>
        {data.isLoading ? (
          <StaffTableSkeleton label="Loading reports…" columns={STAFF_REPORT_COLUMNS} sort={sort} subline />
        ) : data.isError ? (
          <p role="alert" className="mt-3.5 text-(length:--tanaw-fs-body,1rem) text-(--tanaw-text-secondary)">
            Reports could not be loaded. Refresh the page to try again.
          </p>
        ) : (
          <>
            <StaffReportsTable
              rows={tablePage.rows}
              sort={sort}
              onSort={changeSort}
              emptyMessage={data.rows.length ? "No enterprises match these filters. Try another status or barangay, or clear the search." : "No enterprises are registered yet."}
              remindingId={data.remind.isPending ? (data.remind.variables?.enterpriseId ?? null) : null}
              wasReminded={data.wasReminded}
              onOpen={(row: StaffReportRow) => row.report && updateParams({ report: row.report.id })}
              onRemind={(row) => data.remind.mutate(row)}
            />
            {tablePage.total > 0 && (
              <Pagination page={tablePage.page} pageCount={tablePage.pageCount} onChange={(next) => updateParams({ page: pageParam(next) })} summary={staffReportsSummary(tablePage, filtered)} ariaLabel="Report pages" />
            )}
          </>
        )}
      </div>
      {/* Keeps the page controls clear of the phone's Generate bar. */}
      <div aria-hidden="true" className="tanaw-staff-generate-spacer" />

      {openReport && (
        <EnterpriseReportDialog
          key={openReport.id}
          report={openReport}
          isUpdating={data.accept.isPending}
          onClose={closeReport}
          onAccept={(report) => data.accept.mutate(report, { onSuccess: closeReport })}
        />
      )}

      {isConfirmOpen && (
        // An incomplete month warns first and gives a Draft; a complete month gives the final report.
        <ReportActionConfirmDialog
          {...(button.incomplete
            ? { title: INCOMPLETE_SUBMISSIONS_TITLE, message: INCOMPLETE_SUBMISSIONS_MESSAGE, detail: incompleteSubmissionsDetail(progress), confirmLabel: "Proceed", pendingLabel: "Consolidating…" }
            : draft
              ? { title: "Finalize consolidated report?", message: generateConfirmMessage(monthLabel, progress, true), confirmLabel: "Finalize report", pendingLabel: "Finalizing…" }
              : { title: "Generate consolidated report?", message: generateConfirmMessage(monthLabel, progress), confirmLabel: "Generate report", pendingLabel: "Generating…" })}
          isPending={data.generate.isPending}
          onCancel={() => setIsConfirmOpen(false)}
          onConfirm={() =>
            data.generate.mutate(undefined, {
              onSuccess: (finalReport) => {
                setIsConfirmOpen(false);
                navigate(reportLink(finalReport));
              },
            })
          }
        />
      )}
    </>
  );
}
