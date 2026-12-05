import { ChevronRight } from "lucide-react";
import { useMemo, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { useOperationalFinalReports } from "@/app/hooks/useOperationalSync";
import type { FinalReport } from "@/shared/types";
import { Pagination, PortalPageHeader, Select, StatusPill, TableSortControl, Tabs, nextSort, openRowFromClick, pageOf, pageSummary, sortRows, type TablePage, type TableSort } from "@/shared/ui-kit";
import { AnnualReportDialog } from "../components/AnnualReportDialog";
import { MonthlyReportDialog } from "../components/MonthlyReportDialog";
import { SortableHeader } from "../components/SortableHeader";
import { StaffTableSkeleton, type StaffTableSkeletonColumn } from "../components/StaffTableSkeleton";
import {
  ANNUAL_FIRST_DIRECTIONS,
  ANNUAL_REPORT_SORT,
  ANNUAL_SORT_KEYS,
  annualReportRows,
  consolidatedReportYears,
  DEFAULT_ANNUAL_SORT,
  DEFAULT_MONTHLY_SORT,
  defaultConsolidatedYear,
  draftMonthsNote,
  enterpriseCoverage,
  finalReportStatus,
  formatGeneratedOn,
  MONTHLY_FIRST_DIRECTIONS,
  MONTHLY_REPORT_SORT,
  MONTHLY_SORT_KEYS,
  monthlyReportsForYear,
  parseConsolidatedTab,
  parseYear,
  type AnnualReportRow,
  type AnnualSortKey,
  type MonthlySortKey,
} from "../model/consolidatedReports";
import { pageForTarget, pageParam, parsePageParam, parseTableSort, tableSortParams } from "../model/tableParams";
import "../reports.css";

const EMPTY_REPORTS: FinalReport[] = [];
const formatCount = (value: number | null) => (value === null ? "Not recorded" : value.toLocaleString("en-US"));
const opensReport = <span className="sr-only">Opens the report</span>;

/** The columns of MonthlyTable and AnnualTable, for their loading rows. */
const MONTHLY_COLUMNS: readonly StaffTableSkeletonColumn[] = [
  { header: "Month", width: "w-2/5", sortKey: "month" },
  { header: "Report ID", className: "tanaw-hide-sm", width: "w-28", sortKey: "report" },
  { header: "Enterprises", className: "tanaw-num", width: "w-12", cell: "stat", label: "Enterprises", sortKey: "enterprises" },
  { header: "Visitors", className: "tanaw-num", width: "w-16", cell: "stat", label: "Visitors", sortKey: "visitors" },
  { header: "Generated", className: "tanaw-hide-sm", width: "w-24", sortKey: "generated" },
  { header: "Status", pill: true, sortKey: "status" },
  { header: opensReport, width: "w-4" },
];
const ANNUAL_COLUMNS: readonly StaffTableSkeletonColumn[] = [
  { header: "Year", width: "w-16", sortKey: "year" },
  { header: "Months included", className: "tanaw-num", width: "w-16", cell: "stat", label: "Months included", sortKey: "months" },
  { header: "Visitors", className: "tanaw-num", width: "w-20", cell: "stat", label: "Visitors", sortKey: "visitors" },
  { header: "Status", pill: true, sortKey: "status" },
  { header: opensReport, width: "w-4" },
];

/** The sortable columns for the phone's "Sort by" menu, where the stacked rows have no header. */
const MONTHLY_SORT_COLUMNS: readonly (readonly [MonthlySortKey, string])[] = [
  ["month", "Month"],
  ["report", "Report ID"],
  ["enterprises", "Enterprises"],
  ["visitors", "Visitors"],
  ["generated", "Generated"],
  ["status", "Status"],
];
const ANNUAL_SORT_COLUMNS: readonly (readonly [AnnualSortKey, string])[] = [
  ["year", "Year"],
  ["months", "Months included"],
  ["visitors", "Visitors"],
  ["status", "Status"],
];

type TableControls<Row, Key extends string> = {
  /** The page shown, from the whole list sorted. */
  page: TablePage<Row>;
  sort: TableSort<Key>;
  onSort: (sort: TableSort<Key>) => void;
  onPageChange: (page: number) => void;
};

/**
 * Staff Consolidated Reports. URL: `?tab=annual` (Monthly by default), `&year=2026`,
 * `&sort=<column>&dir=asc|desc&page=2` for the table's order and page (newest first and the first page
 * by default), `&report=<final report id>` for an open monthly report and `&annual=2026` for an open
 * annual report.
 */
export function StaffConsolidatedReportsPage() {
  const [params, setParams] = useSearchParams();
  const [currentYear] = useState(() => new Date().getFullYear());
  const reportsQuery = useOperationalFinalReports();
  const reports = reportsQuery.data ?? EMPTY_REPORTS;
  const tab = parseConsolidatedTab(params.get("tab"));
  const year = parseYear(params.get("year")) ?? defaultConsolidatedYear(reports, currentYear);
  const years = consolidatedReportYears(reports, currentYear);
  const yearOptions = (years.includes(year) ? years : [year, ...years]).map(String);
  const reportId = params.get("report");
  const openMonthly = reports.find((report) => report.id === reportId);
  const annualYear = parseYear(params.get("annual"));
  const isLoading = reportsQuery.isLoading;
  const isError = reportsQuery.isError;

  // Each table sorts its whole list before paging. A link to one report shows the page with its row,
  // so the row is there when the report closes.
  const monthlySort = useMemo(() => parseTableSort(params, MONTHLY_SORT_KEYS, DEFAULT_MONTHLY_SORT, MONTHLY_FIRST_DIRECTIONS), [params]);
  const annualSort = useMemo(() => parseTableSort(params, ANNUAL_SORT_KEYS, DEFAULT_ANNUAL_SORT, ANNUAL_FIRST_DIRECTIONS), [params]);
  const monthly = useMemo(() => sortRows(monthlyReportsForYear(reports, year), MONTHLY_REPORT_SORT, monthlySort), [reports, year, monthlySort]);
  const annual = useMemo(() => sortRows(annualReportRows(reports), ANNUAL_REPORT_SORT, annualSort), [reports, annualSort]);
  const requestedPage = parsePageParam(params);
  const monthlyPage = pageOf(monthly, pageForTarget(monthly, reportId ? (report) => report.id === reportId : null, requestedPage));
  const annualPage = pageOf(annual, pageForTarget(annual, annualYear === null ? null : (row) => row.year === annualYear, requestedPage));
  const shownPage = tab === "monthly" ? monthlyPage.page : annualPage.page;

  const updateParams = (patch: Record<string, string | null>) => {
    const next = new URLSearchParams(params);
    for (const [key, value] of Object.entries(patch)) {
      if (value) next.set(key, value);
      else next.delete(key);
    }
    setParams(next, { replace: true });
  };
  const changePage = (page: number) => updateParams({ page: pageParam(page) });
  // A new order or year starts again on the first page; another tab also starts in its own order.
  const sortMonthly = (next: TableSort<MonthlySortKey>) => updateParams({ ...tableSortParams(next, DEFAULT_MONTHLY_SORT), page: null });
  const sortAnnual = (next: TableSort<AnnualSortKey>) => updateParams({ ...tableSortParams(next, DEFAULT_ANNUAL_SORT), page: null });

  return (
    <>
      <PortalPageHeader
        title="Consolidated Reports"
        description="Open, download or print the reports for DOT."
        actions={tab === "monthly" && <Select ariaLabel="Year" value={String(year)} options={yearOptions} onChange={(value) => updateParams({ year: value, page: null })} className="min-w-28" />}
      />

      <Tabs
        ariaLabel="Report type"
        idPrefix="consolidated-reports"
        items={[
          { value: "monthly", label: "Monthly (VAR 2M)" },
          { value: "annual", label: "Annual (VAR 3M)" },
        ]}
        value={tab}
        onChange={(value) => updateParams({ tab: value === "annual" ? "annual" : null, sort: null, dir: null, page: null })}
      />
      <div role="tabpanel" id={`consolidated-reports-panel-${tab}`} aria-labelledby={`consolidated-reports-tab-${tab}`} className="pt-4">
        {isLoading ? (
          <StaffTableSkeleton label="Loading consolidated reports…" columns={tab === "monthly" ? MONTHLY_COLUMNS : ANNUAL_COLUMNS} sort={tab === "monthly" ? monthlySort : annualSort} />
        ) : isError ? (
          <p role="alert" className="mt-3.5 text-(length:--tanaw-fs-body,1rem) text-(--tanaw-text-secondary)">
            Consolidated reports could not be loaded. Refresh the page to try again.
          </p>
        ) : tab === "monthly" ? (
          <MonthlyTable page={monthlyPage} sort={monthlySort} onSort={sortMonthly} onPageChange={changePage} year={year} onOpen={(report) => updateParams({ report: report.id })} />
        ) : (
          <AnnualTable page={annualPage} sort={annualSort} onSort={sortAnnual} onPageChange={changePage} onOpen={(row) => updateParams({ annual: String(row.year) })} />
        )}
      </div>

      {/* Closing keeps the page that shows the report's row. */}
      {openMonthly && <MonthlyReportDialog key={openMonthly.id} report={openMonthly} onClose={() => updateParams({ report: null, page: pageParam(shownPage) })} />}
      {annualYear !== null && !isLoading && <AnnualReportDialog key={annualYear} reports={reports} year={annualYear} onClose={() => updateParams({ annual: null, page: pageParam(shownPage) })} />}
    </>
  );
}

function MonthlyTable({ page, sort, onSort, onPageChange, year, onOpen }: TableControls<FinalReport, MonthlySortKey> & { year: number; onOpen: (report: FinalReport) => void }) {
  const sortBy = (key: MonthlySortKey) => onSort(nextSort(sort, key, MONTHLY_FIRST_DIRECTIONS[key]));
  return (
    <>
      {/* Phones stack the rows without their column headers, so the order is chosen here instead. */}
      {page.total > 0 && <TableSortControl className="mb-3 sm:hidden" columns={MONTHLY_SORT_COLUMNS} sort={sort} onChange={onSort} firstDirections={MONTHLY_FIRST_DIRECTIONS} />}
      <div className="tanaw-staff-rise overflow-x-auto overscroll-x-contain">
        <table className="tanaw-staff-table tanaw-staff-table--stack" aria-label={`Monthly reports for ${year}`}>
          <thead>
            <tr>
              <SortableHeader sortKey="month" sort={sort} onSort={sortBy}>
                Month
              </SortableHeader>
              <SortableHeader sortKey="report" sort={sort} onSort={sortBy} className="tanaw-hide-sm">
                Report ID
              </SortableHeader>
              <SortableHeader sortKey="enterprises" sort={sort} onSort={sortBy} className="tanaw-num" align="end">
                Enterprises
              </SortableHeader>
              <SortableHeader sortKey="visitors" sort={sort} onSort={sortBy} className="tanaw-num" align="end">
                Visitors
              </SortableHeader>
              <SortableHeader sortKey="generated" sort={sort} onSort={sortBy} className="tanaw-hide-sm">
                Generated
              </SortableHeader>
              <SortableHeader sortKey="status" sort={sort} onSort={sortBy}>
                Status
              </SortableHeader>
              <th scope="col">
                <span className="sr-only">Opens the report</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {page.rows.map((report) => {
              const status = finalReportStatus(report.status);
              return (
                <tr key={report.id} onClick={openRowFromClick} className="tanaw-row-link">
                  <th scope="row" data-cell="name" className="font-semibold">
                    <button type="button" data-row-primary aria-label={`View the ${report.period} report`} onClick={() => onOpen(report)}>
                      {report.period}
                    </button>
                  </th>
                  <td className="tanaw-hide-sm text-(--tanaw-text-secondary) tabular-nums">{report.id}</td>
                  <td data-cell="stat" data-label="Enterprises" className="tanaw-num" title={report.enterpriseTotal ? `${report.enterpriseCount} of the ${report.enterpriseTotal} enterprises expected when it was last generated` : undefined}>
                    {enterpriseCoverage(report.enterpriseCount, report.enterpriseTotal || null)}
                  </td>
                  <td data-cell="stat" data-label="Visitors" className="tanaw-num font-semibold">
                    {formatCount(report.totalUnique)}
                  </td>
                  <td className="tanaw-hide-sm text-(--tanaw-text-secondary)">{formatGeneratedOn(report.generatedOn)}</td>
                  <td data-cell="pill">
                    <StatusPill tone={status.tone}>{status.label}</StatusPill>
                  </td>
                  <td data-cell="action">
                    <ChevronRight size={16} aria-hidden="true" className="tanaw-row-chevron ml-auto" />
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      {page.total === 0 ? (
        <p role="status" className="mt-3.5 text-(length:--tanaw-fs-body,1rem) text-(--tanaw-text-secondary)">
          No monthly reports for {year} yet. Generate one from Reports once a month&apos;s reports are accepted.
        </p>
      ) : (
        <Pagination page={page.page} pageCount={page.pageCount} onChange={onPageChange} summary={pageSummary(page, ["monthly report", "monthly reports"])} ariaLabel="Monthly report pages" />
      )}
    </>
  );
}

function AnnualTable({ page, sort, onSort, onPageChange, onOpen }: TableControls<AnnualReportRow, AnnualSortKey> & { onOpen: (row: AnnualReportRow) => void }) {
  const sortBy = (key: AnnualSortKey) => onSort(nextSort(sort, key, ANNUAL_FIRST_DIRECTIONS[key]));
  return (
    <>
      {/* Phones stack the rows without their column headers, so the order is chosen here instead. */}
      {page.total > 0 && <TableSortControl className="mb-3 sm:hidden" columns={ANNUAL_SORT_COLUMNS} sort={sort} onChange={onSort} firstDirections={ANNUAL_FIRST_DIRECTIONS} />}
      <div className="tanaw-staff-rise overflow-x-auto overscroll-x-contain">
        <table className="tanaw-staff-table tanaw-staff-table--stack" aria-label="Annual reports">
          <thead>
            <tr>
              <SortableHeader sortKey="year" sort={sort} onSort={sortBy}>
                Year
              </SortableHeader>
              <SortableHeader sortKey="months" sort={sort} onSort={sortBy} className="tanaw-num" align="end">
                Months included
              </SortableHeader>
              <SortableHeader sortKey="visitors" sort={sort} onSort={sortBy} className="tanaw-num" align="end">
                Visitors
              </SortableHeader>
              <SortableHeader sortKey="status" sort={sort} onSort={sortBy}>
                Status
              </SortableHeader>
              <th scope="col">
                <span className="sr-only">Opens the report</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {page.rows.map((row) => (
              <tr key={row.year} onClick={openRowFromClick} className="tanaw-row-link">
                <th scope="row" data-cell="name" className="font-semibold">
                  <button type="button" data-row-primary aria-label={`View the ${row.year} annual report`} onClick={() => onOpen(row)}>
                    {row.year}
                  </button>
                </th>
                <td data-cell="stat" data-label="Months included" className="tanaw-num">
                  {row.monthsIncluded} of 12
                  {draftMonthsNote(row.draftMonths) && <span className="block text-(length:--tanaw-fs-meta,0.875rem) font-normal text-(--tanaw-text-secondary)">{draftMonthsNote(row.draftMonths)}</span>}
                </td>
                <td data-cell="stat" data-label="Visitors" className="tanaw-num font-semibold">
                  {formatCount(row.visitors)}
                </td>
                <td data-cell="pill">
                  <StatusPill tone={row.complete ? "consolidated" : "waiting"}>{row.complete ? "Consolidated" : "Waiting"}</StatusPill>
                </td>
                <td data-cell="action">
                  <ChevronRight size={16} aria-hidden="true" className="tanaw-row-chevron ml-auto" />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {page.total === 0 ? (
        <p role="status" className="mt-3.5 text-(length:--tanaw-fs-body,1rem) text-(--tanaw-text-secondary)">
          No annual report yet. It starts once a monthly report is finalized.
        </p>
      ) : (
        <Pagination page={page.page} pageCount={page.pageCount} onChange={onPageChange} summary={pageSummary(page, ["annual report", "annual reports"])} ariaLabel="Annual report pages" />
      )}
      <p className="mt-3 text-(length:--tanaw-fs-meta,0.875rem) text-(--tanaw-text-secondary)">The annual report adds up the finalized monthly reports; a month that is still a draft is not counted until it is final. It shows Waiting until all 12 months are consolidated.</p>
    </>
  );
}
