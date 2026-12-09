import { useMemo, useState } from "react";
import { ChevronRight, Search } from "lucide-react";
import { SelectDropdown } from "../../../components/SelectDropdown";
import { ExpandableText } from "../../../components/ExpandableText";
import { ReportPopover } from "./ReportPopover";
import { DEFAULT_PAGE_SIZE, MonthPicker, Pagination, Skeleton, SortButton, ariaSortFor, pageSummary, useSkeletonReveal, useTableView } from "../../../ui-kit";
import type { ReportRecord } from "../../../types/enterprise";
import { useSystemDisplayPreferences } from "../../preferences/system-display-preferences";
import { formatPhilippineDateTime } from "../../../utils/date-time";
import { formatReportingPeriodChoice, formatReportingPeriodLabel, matchesReportingPeriodChoice, reportingMonthBounds, type ReportingPeriodChoice } from "../utils/reporting-period";
import { DEFAULT_REPORT_LEDGER_SORT, REPORT_LEDGER_FIRST_DIRECTION, REPORT_LEDGER_SORT_ACCESSORS, ledgerConsolidator, ledgerReportId, ledgerSubmittedAt, ledgerSubmitter, type ReportLedgerSortKey } from "../utils/report-ledger";
import type { ReportLedgerRow } from "../model/report-ledger";
import { uploadStatusLabel } from "../model/report-workspace";
import { isReopenedReport, isUploadRejected } from "../model/report-lifecycle";
import { REPORTING_STATUSES, REPORTING_STATUS_TONE, isSubmittedStatus } from "../model/report-status";
import { formatReportingPeriodDueDate } from "../model/reporting-calendar";

export type { ReportLedgerRow } from "../model/report-ledger";

/** A row to bring into view, such as the report a notification opened. `serial` grows with each request, so asking again for the same row still turns to its page. */
export type LedgerRowReveal = { key: string; serial: number };

type Props = {
  activeLedgerKey: string;
  ledgerRows: ReportLedgerRow[];
  /** True while the first reporting periods load; rows show placeholders instead of "none yet". */
  isLoading?: boolean;
  /** Turns to the page that holds this row, when it is among the rows the filters show. */
  reveal?: LedgerRowReveal | null;
  onPreviewReport: (report: ReportRecord) => void;
  onSelectReport: (row: ReportLedgerRow) => void;
};

/** The columns in order; Time has no sort of its own because Date Submitted already sorts by the full moment. */
const COLUMNS: readonly (readonly [title: string, sortKey: ReportLedgerSortKey | null])[] = [
  ["Report ID", "reference"],
  ["Reporting Period", "period"],
  ["Visitor Counted", "visitors"],
  ["Status", "status"],
  ["Submitted by", "submitter"],
  ["Date Submitted", "submitted"],
  ["Time", null],
  ["Consolidated by", "consolidator"],
];
const SKELETON_WIDTHS = ["72%", "64%", "40%", "70%", "68%", "66%", "48%", "68%"];

export function ReportLedgerTable({ activeLedgerKey, ledgerRows, isLoading = false, reveal = null, onPreviewReport, onSelectReport }: Props) {
  const openReport = (row: ReportLedgerRow) => {
    onSelectReport(row);
    onPreviewReport(row.report);
  };
  const { timeFormat } = useSystemDisplayPreferences();
  const [searchQuery, setSearchQuery] = useState("");
  const thisYear = Number(new Intl.DateTimeFormat("en", { year: "numeric", timeZone: "Asia/Manila" }).format(new Date()));
  const [periodFilter, setPeriodFilter] = useState<ReportingPeriodChoice>(() => ({ kind: "year", year: thisYear }));
  const [statusFilter, setStatusFilter] = useState("All");
  // The month dropdown offers the months from the first reporting period listed to the latest one.
  const bounds = useMemo(() => reportingMonthBounds(ledgerRows.map((row) => row.report.period ?? row.report.date)), [ledgerRows]);
  const filteredRows = useMemo(
    () =>
      ledgerRows.filter((row) => {
        const period = row.report.period ?? row.report.date;
        const text = [row.report.id, row.reportLabel, row.reportDescription, period, formatReportingPeriodLabel(period), row.statusLabel, row.report.submittedBy?.name ?? "", row.report.submittedBy?.position ?? "", row.report.consolidatedBy?.name ?? ""].join(" ").toLowerCase();
        return matchesReportingPeriodChoice(period, periodFilter) && (statusFilter === "All" || row.statusLabel === statusFilter) && (!searchQuery.trim() || text.includes(searchQuery.trim().toLowerCase()));
      }),
    [ledgerRows, periodFilter, statusFilter, searchQuery],
  );
  const periodKey = periodFilter.kind === "all" ? "all" : periodFilter.kind === "year" ? String(periodFilter.year) : `${periodFilter.year}-${periodFilter.monthIndex}`;
  const filterKey = `${periodKey}:${statusFilter}:${searchQuery}`;
  // The whole filtered list is sorted before it is split into pages; a new filter or sort starts again at page one.
  const view = useTableView({ rows: filteredRows, accessors: REPORT_LEDGER_SORT_ACCESSORS, initialSort: DEFAULT_REPORT_LEDGER_SORT, resetKey: filterKey });
  const { current, sort } = view;
  const sortBy = (key: ReportLedgerSortKey) => view.toggleSort(key, REPORT_LEDGER_FIRST_DIRECTION[key]);
  // A report a notification opened shows on its own page (adjusting state while rendering, as React suggests).
  const [seenReveal, setSeenReveal] = useState<number | null>(null);
  if (reveal && reveal.serial !== seenReveal) {
    setSeenReveal(reveal.serial);
    const index = view.sorted.findIndex((row) => row.key === reveal.key);
    if (index >= 0) view.setPage(Math.floor(index / DEFAULT_PAGE_SIZE) + 1);
  }
  // The reports fade in where their placeholder rows stood, when those rows were seen.
  const revealClass = useSkeletonReveal(isLoading && !filteredRows.length);

  return (
    <section className="report-ledger" aria-label="Report history">
      <header>
        <h2>Report History</h2>
        <p>List of reports created and submitted in the system</p>
      </header>
      <form
        className="report-history-filters"
        onSubmit={(event) => {
          event.preventDefault();
        }}
      >
        <div className="report-history-filter">
          <span aria-hidden="true">Reporting Period</span>
          <MonthPicker
            value={periodFilter}
            onChange={setPeriodFilter}
            formatValue={(choice) => formatReportingPeriodChoice(choice, thisYear)}
            ariaLabel="Filter reports by reporting period"
            min={bounds?.first}
            max={bounds?.last}
            allowWholeYear
            allLabel="All periods"
            panelClassName="tanaw-dropdown-menu reports-dropdown-menu"
          />
        </div>
        <label>
          <span>Reporting Status</span>
          <SelectDropdown
            value={statusFilter}
            onChange={setStatusFilter}
            options={[["All", "All Statuses"], ...REPORTING_STATUSES.map((status) => [status, status] as const)]}
            ariaLabel="Filter reports by status"
            menuClassName="reports-dropdown-menu"
            restoreFocusOnTab
            reportsDismissal
          />
        </label>
      </form>
      <ReportPopover className="report-history-search" label="Search reports" icon={<Search size={15} aria-hidden="true" />}>
        <label>
          <span className="sr-only">Search reports</span>
          <input type="search" value={searchQuery} onChange={(event) => setSearchQuery(event.target.value)} placeholder="Search reports" />
        </label>
      </ReportPopover>
      <div className="report-history-table-scroll" tabIndex={0} role="region" aria-label="Report history table">
        {/* Column widths live in reports.css, which folds the Time column into the date in a narrow window. */}
        <table>
          <thead>
            <tr>
              {COLUMNS.map(([title, sortKey]) =>
                sortKey ? (
                  <th key={title} scope="col" aria-sort={ariaSortFor(sort, sortKey)}>
                    <SortButton sortKey={sortKey} sort={sort} onSort={sortBy} align="center">
                      {title}
                    </SortButton>
                  </th>
                ) : (
                  <th key={title} scope="col">
                    {title}
                  </th>
                ),
              )}
              <th scope="col">
                <span className="sr-only">Open</span>
              </th>
            </tr>
          </thead>
          {/* A new filter, sort or page draws its rows afresh, so each set fades in the same way. */}
          <tbody key={`${filterKey}:${sort?.key}:${sort?.direction}:${current.page}`} className="report-history-results">
            {current.rows.map((row) => {
              const report = row.report;
              const submitted = ledgerSubmittedAt(row);
              return (
                <tr
                  key={row.key}
                  className={revealClass}
                  role="button"
                  tabIndex={0}
                  aria-selected={activeLedgerKey === row.key}
                  aria-label={`${row.reportLabel}, ${formatReportingPeriodLabel(report.period ?? report.date)}, ${row.statusLabel}`}
                  onClick={(event) => {
                    if ((event.target as Element).closest("button, a, input, select, textarea, summary")) return;
                    openReport(row);
                  }}
                  onKeyDown={(event) => {
                    if (event.target === event.currentTarget && (event.key === "Enter" || event.key === " ")) {
                      event.preventDefault();
                      openReport(row);
                    }
                  }}
                >
                  <td className="report-history-id-cell" title={row.reportDescription}>
                    <ExpandableText primary={ledgerReportId(row)} ariaLabel="report name and description" className="report-history-id" />
                  </td>
                  <td>{formatReportingPeriodLabel(report.period ?? report.date)}</td>
                  <td className="report-history-count">{report.unique.toLocaleString()}</td>
                  <td>
                    <span className="report-status" data-tone={REPORTING_STATUS_TONE[row.statusLabel]}>
                      {row.statusLabel}
                    </span>
                    {/* TANAW's reason stays with the report it refused. */}
                    {row.kind === "history" && statusReason(report) ? (
                      <ExpandableText primary={statusReason(report)!} ariaLabel="reason" className="report-status-reason" />
                    ) : report.syncStatus && report.syncStatus !== "synced" ? (
                      <span className="report-upload-state" data-state={report.syncStatus}>
                        {uploadStatusLabel(report.syncStatus)}
                      </span>
                    ) : (
                      dueNote(row) && <span className="report-upload-state">{dueNote(row)}</span>
                    )}
                  </td>
                  <td>
                    <SubmitterCell row={row} />
                  </td>
                  <td>
                    {submitted ? formatPhilippineDateTime(submitted, timeFormat, { dateStyle: "medium" }) : "—"}
                    {submitted && (
                      <span className="report-history-time-inline">
                        {formatPhilippineDateTime(submitted, timeFormat, { timeStyle: "short" })}
                      </span>
                    )}
                  </td>
                  <td>{submitted ? formatPhilippineDateTime(submitted, timeFormat, { timeStyle: "short" }) : "—"}</td>
                  <td>
                    <ConsolidatorCell row={row} />
                  </td>
                  <td className="report-history-open" aria-hidden="true">
                    <ChevronRight />
                  </td>
                </tr>
              );
            })}
            {!filteredRows.length &&
              isLoading &&
              Array.from({ length: DEFAULT_PAGE_SIZE }, (_, row) => (
                <tr key={`loading-${row}`} className="report-history-skeleton-row">
                  {[...SKELETON_WIDTHS, null].map((width, column) => (
                    <td key={column}>
                      {row === 0 && column === 0 && (
                        <span className="sr-only" role="status">
                          Loading reports…
                        </span>
                      )}
                      {width && <Skeleton className="report-history-skeleton" style={{ width }} />}
                    </td>
                  ))}
                </tr>
              ))}
            {!filteredRows.length && !isLoading && (
              <tr>
                <td colSpan={COLUMNS.length + 1} className="report-history-empty">
                  {ledgerRows.length ? "No matching reports found." : "No reporting periods available yet."}
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
      {current.total > 0 && (
        <Pagination
          className="report-history-pages"
          page={current.page}
          pageCount={current.pageCount}
          onChange={view.setPage}
          summary={pageSummary(current, ["report", "reports"])}
          ariaLabel="Report history pages"
        />
      )}
    </section>
  );
}

/** Submitted by: the name with the position muted under it, "Not recorded" for an older sent report, or a dash for a month not sent. */
function SubmitterCell({ row }: { row: ReportLedgerRow }) {
  const submitter = ledgerSubmitter(row);
  if (submitter.kind === "none") return <>—</>;
  if (submitter.kind === "not-recorded")
    return (
      <span className="report-history-submitter" data-empty="">
        <span>Not recorded</span>
      </span>
    );
  return (
    <span className="report-history-submitter" title={submitter.position ? `${submitter.name}, ${submitter.position}` : submitter.name}>
      <span>{submitter.name}</span>
      {submitter.position && <span>{submitter.position}</span>}
    </span>
  );
}

/**
 * Consolidated by: the LGU account's name with its role muted under it, "Not recorded" for a
 * report consolidated before TANAW kept who did it, or a dash for a report not consolidated yet.
 */
function ConsolidatorCell({ row }: { row: ReportLedgerRow }) {
  const { timeFormat } = useSystemDisplayPreferences();
  const consolidator = ledgerConsolidator(row);
  if (consolidator.kind === "none") return <>—</>;
  if (consolidator.kind === "not-recorded")
    return (
      <span className="report-history-submitter" data-empty="">
        <span>Not recorded</span>
      </span>
    );
  const when = consolidator.at ? formatPhilippineDateTime(consolidator.at, timeFormat) : null;
  const title = [consolidator.name, consolidator.role, when && `consolidated ${when}`].filter(Boolean).join(", ");
  return (
    <span className="report-history-submitter" title={title} data-consolidator="">
      <span>{consolidator.name}</span>
      {consolidator.role && <span>{consolidator.role}</span>}
    </span>
  );
}

/** When a month not submitted yet is due ("Due Dec 10, 2026"), or was ("Was due Nov 10, 2026"). */
function dueNote(row: ReportLedgerRow) {
  if (isSubmittedStatus(row.statusLabel)) return null;
  const due = formatReportingPeriodDueDate(row.report.period ?? row.report.date);
  if (!due) return null;
  return row.statusLabel === "Missing" ? `Was due ${due}` : `Due ${due}`;
}

/** Why TANAW refused a report, and that a fixed report replaced it. */
function statusReason(report: ReportRecord) {
  if (!isUploadRejected(report)) return null;
  const reason = report.rejectionReason ?? "No reason given";
  return isReopenedReport(report) ? `${reason} · Reopened to fix` : reason;
}
