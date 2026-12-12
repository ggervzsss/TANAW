import { ChevronsUpDown, FileSearch } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { currentReportingMonth, monthIndexOf } from "@/features/reports/model/reportStatuses";
import { Alert, Button, DEFAULT_PAGE_SIZE, EmptyState, MonthPicker, Pagination, PortalPageHeader, SearchField, Select, Skeleton, TableSortControl, pageSummary, useTableView } from "@/shared/ui-kit";
import { PhoneFilterSheet } from "@/features/admin-enterprises/components/PhoneFilterSheet";
import { EnterpriseReportList } from "../components/EnterpriseReportList";
import { EnterpriseReportDetail } from "../components/EnterpriseReportDetail";
import { useEnterpriseReportsData } from "../hooks/useEnterpriseReportsData";
import {
  REPORT_DEFAULT_SORT,
  REPORT_SORT_ACCESSORS,
  REPORT_SORT_COLUMNS,
  REPORT_SORT_FIRST,
  buildReportRows,
  filterReportRows,
  pageHolding,
  type ReportSortKey,
  type SubmissionFilter,
} from "../model/enterpriseReports";
import { useSystemDisplayPreferences } from "@/shared/providers/systemDisplayPreferences";
import { readReportLink, withReportClosed, withReportMonth, withReportOpen } from "../model/reportLinks";
import { monthFromKeyId, monthKeyId, monthOfDate, periodLabel, type MonthKey } from "../model/reportMonths";
import { routes } from "@/app/routers/routes";
import { useAssistantPageContext } from "@/features/admin-assistant";
import "../admin-reports.css";

const SUBMISSION_OPTIONS = [
  ["all", "All statuses"],
  ["Submitted", "Submitted"],
  ["Pending", "Pending"],
  ["Missing", "Missing"],
] as const satisfies readonly (readonly [SubmissionFilter, string])[];

function defaultReportingMonth(today: Date): MonthKey {
  const { month, year } = currentReportingMonth(today);
  return { year, monthIndex: monthIndexOf(month) };
}

/**
 * Enterprise Reports (admin): who sent the monthly report for a reporting month, when it arrived and where
 * it is in review. The reporting month and an open enterprise live in the address
 * (`?enterprise=<enterpriseId>&month=October&year=2026`, see model/reportLinks.ts), so other screens can
 * link straight to one enterprise's report details. An open enterprise takes the whole page; its
 * back link (and the browser's Back) returns to the list with its filters, order, page and focus kept.
 * The list shows five enterprises a page; a column heading (or "Sort by" where the headings are hidden)
 * sorts every enterprise that matches the filters before the list is split into pages.
 */
export function AdminEnterpriseReportsPage() {
  const [today] = useState(() => new Date());
  const [searchParams, setSearchParams] = useSearchParams();
  const link = readReportLink(searchParams);
  // One month object per month, so the lists below are not rebuilt on every render.
  const monthId = monthKeyId(link.month ?? defaultReportingMonth(today));
  const month = useMemo(() => monthFromKeyId(monthId) as MonthKey, [monthId]);

  const latestDue = useMemo(() => defaultReportingMonth(today), [today]);
  // TANAW Insights answers report questions that name no month for the month shown here.
  useAssistantPageContext({ page: "reports", month: monthId });

  const [query, setQuery] = useState("");
  const [enterpriseId, setEnterpriseId] = useState("all");
  const [submission, setSubmission] = useState<SubmissionFilter>("all");

  // The month's table loads first; cameras, other months and the activity log follow (see the hook).
  const { profiles, reportIndex, reviewers, logs, finalReports, firstMonth, isLoading, isError, retry, historyLoading, reviewersLoading, camerasLoading } = useEnterpriseReportsData(month);

  const { reportDueDay } = useSystemDisplayPreferences();
  const allRows = useMemo(() => buildReportRows(profiles, reportIndex, reviewers, month, today, reportDueDay), [month, profiles, reportIndex, reviewers, today, reportDueDay]);
  const rows = useMemo(() => filterReportRows(allRows, { query, enterpriseId, submission }), [allRows, enterpriseId, query, submission]);
  const enterpriseOptions = useMemo(
    () => [
      { value: "all", label: "All enterprises" },
      ...allRows.map((row) => ({ value: row.enterprise.id, label: row.enterprise.name })).sort((left, right) => left.label.localeCompare(right.label)),
    ],
    [allRows],
  );

  // The whole filtered list is sorted, then split into pages. A new month, search or filter starts again on the first page.
  const { sort, toggleSort, setSort, sorted, current, setPage } = useTableView({
    rows,
    accessors: REPORT_SORT_ACCESSORS,
    initialSort: REPORT_DEFAULT_SORT,
    resetKey: JSON.stringify([monthId, query, enterpriseId, submission]),
  });
  const sortBy = (key: ReportSortKey) => toggleSort(key, REPORT_SORT_FIRST[key]);

  // Coming back from an enterprise's page shows the list page that holds its row, so focus can return to
  // it below. An enterprise opened from a link may sit on any page; one opened from the list is still on
  // the page it was opened from.
  const [shownEnterprise, setShownEnterprise] = useState(link.enterpriseId);
  if (shownEnterprise !== link.enterpriseId) {
    setShownEnterprise(link.enterpriseId);
    const index = shownEnterprise && !link.enterpriseId ? sorted.findIndex((row) => row.enterprise.id === shownEnterprise) : -1;
    if (index >= 0) setPage(pageHolding(index));
  }

  const openProfile = link.enterpriseId ? profiles.find((profile) => profile.id === link.enterpriseId) : undefined;
  const period = periodLabel(month);
  const filtered = query.trim() !== "" || enterpriseId !== "all" || submission !== "all";

  const changeMonth = (next: MonthKey) => setSearchParams(withReportMonth(searchParams, next), { replace: true });
  const changeSubmission = (value: string) => setSubmission(value as SubmissionFilter);
  const clearFilters = () => {
    setQuery("");
    setEnterpriseId("all");
    setSubmission("all");
  };
  const openEnterprise = (id: string) => setSearchParams(withReportOpen(searchParams, id, month));
  const backToList = `${routes.admin.reports}?${withReportClosed(searchParams).toString()}`;

  // Opening an enterprise starts its page at the top; coming back puts focus on the row it was opened from.
  const lastOpened = useRef<string | null>(null);
  useEffect(() => {
    if (link.enterpriseId) {
      lastOpened.current = link.enterpriseId;
      window.scrollTo({ top: 0 });
      return;
    }
    const id = lastOpened.current;
    if (!id) return;
    lastOpened.current = null;
    document.querySelector<HTMLElement>(`[data-enterprise-id="${CSS.escape(id)}"]`)?.focus();
  }, [link.enterpriseId]);

  if (link.enterpriseId && (openProfile || isLoading)) {
    // The page waits for the enterprises, accounts and the month's reports. Its report history
    // waits for every report (its years come from the enterprise's first month), and cameras and
    // reviewers show placeholders until they arrive.
    return openProfile && !isLoading ? (
      <EnterpriseReportDetail
        key={`${openProfile.id}-${monthId}`}
        profile={openProfile}
        viewedMonth={month}
        reportIndex={reportIndex}
        reviewers={reviewers}
        logs={logs}
        finalReports={finalReports}
        today={today}
        backTo={backToList}
        historyLoading={historyLoading}
        reviewersLoading={reviewersLoading}
        camerasLoading={camerasLoading}
      />
    ) : (
      <ReportDetailSkeleton backTo={backToList} />
    );
  }

  return (
    <div className="w-full">
      <PortalPageHeader
        title="Enterprise Reports"
        description={`Who sent their ${period} report, when it arrived, and where it is in review. Select an enterprise to see its report details.`}
        actions={
          <MonthPicker
            label="Reporting month"
            value={month}
            onChange={changeMonth}
            min={firstMonth}
            max={monthOfDate(today)}
            highlight={latestDue}
            highlightLabel="Latest month due"
            className="w-74 max-sm:w-full"
          />
        }
      />

      {/*
       * The filters share the full width, the search taking the larger part, so no gap is left at the end of the row.
       * Below 60rem the column headings hide (the rows stack), so "Sort by" joins the filters there.
       */}
      <div className="mt-4 grid grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)_minmax(0,1fr)] items-end gap-3 max-lg:grid-cols-2 max-md:grid-cols-[minmax(0,1fr)_auto]">
        <div className="min-w-0 max-lg:col-span-2 max-md:col-span-1">
          <span aria-hidden="true" className="mb-2 block text-(length:--tanaw-fs-meta,0.875rem) font-semibold text-(--tanaw-text-secondary) max-sm:hidden">
            Search reports
          </span>
          <SearchField value={query} onChange={setQuery} placeholder="Enterprise, staff, or report ID" label="Search reports" />
        </div>
        <PhoneFilterSheet
          noun="reports"
          activeCount={(enterpriseId !== "all" ? 1 : 0) + (submission !== "all" ? 1 : 0)}
          onClear={() => {
            setEnterpriseId("all");
            setSubmission("all");
          }}
          resultLabel={isLoading ? undefined : `${rows.length} of ${allRows.length} ${allRows.length === 1 ? "enterprise" : "enterprises"}`}
        >
          <Select label="Enterprise" value={enterpriseId} onChange={setEnterpriseId} options={enterpriseOptions} searchable />
          <Select label="Submission status" value={submission} onChange={changeSubmission} options={SUBMISSION_OPTIONS} />
        </PhoneFilterSheet>
        <TableSortControl columns={REPORT_SORT_COLUMNS} sort={sort} onChange={setSort} firstDirections={REPORT_SORT_FIRST} className="min-w-0 max-md:col-span-2 min-[60rem]:hidden" />
      </div>
      <p role="status" className="mt-3 text-(length:--tanaw-fs-meta,0.875rem) font-semibold text-(--tanaw-text) tabular-nums">
        {isLoading ? "Loading enterprises" : `${rows.length} of ${allRows.length} ${allRows.length === 1 ? "enterprise" : "enterprises"}`}
      </p>

      {isError ? (
        <Alert
          tone="danger"
          title="Reports could not be loaded"
          className="mt-4"
          action={
            <Button variant="secondary" size="sm" onClick={() => void retry()}>
              Try again
            </Button>
          }
        >
          Check the connection and try again.
        </Alert>
      ) : isLoading ? (
        <ReportListSkeleton />
      ) : rows.length === 0 ? (
        <EmptyState
          icon={<FileSearch size={22} />}
          title={allRows.length === 0 ? `No enterprises to report for ${period}` : "No reports match"}
          description={allRows.length === 0 ? "Enterprises registered by this month will appear here." : "Try another enterprise or status, or clear the search."}
          action={
            filtered ? (
              <Button variant="secondary" onClick={clearFilters}>
                Clear filters
              </Button>
            ) : undefined
          }
          className="mt-4 border-t border-(--tanaw-border-soft)"
        />
      ) : (
        <>
          <EnterpriseReportList
            rows={current.rows}
            sort={sort}
            onSort={sortBy}
            viewKey={`${current.page}:${sort?.key}:${sort?.direction}`}
            onOpen={openEnterprise}
            reviewersLoading={reviewersLoading}
          />
          <Pagination page={current.page} pageCount={current.pageCount} onChange={setPage} summary={pageSummary(current, ["enterprise", "enterprises"])} ariaLabel="Enterprise report pages" className="mt-4" />
        </>
      )}
    </div>
  );
}

/** An enterprise's report page while the lists load: the back link, the title, then the status and facts lines. */
function ReportDetailSkeleton({ backTo }: { backTo: string }) {
  return (
    <div className="w-full">
      <PortalPageHeader
        back={{ to: backTo, label: "Enterprise Reports", ariaLabel: "Back to Enterprise Reports" }}
        className="mb-6"
        title={
          <>
            <span className="sr-only">Loading enterprise report</span>
            <Skeleton className="inline-block h-[0.8em] w-md max-w-full align-middle" />
          </>
        }
        description={<Skeleton className="inline-block h-4 w-sm max-w-full align-middle" />}
      />
      <div aria-hidden="true" className="border-y border-(--tanaw-border-soft) py-4">
        <Skeleton className="h-4 w-64 max-w-full" />
      </div>
      <div aria-hidden="true" className="grid grid-cols-3 gap-10 py-6 max-sm:grid-cols-1 max-sm:gap-4">
        {[0, 1, 2].map((index) => (
          <span key={index} className="block">
            <Skeleton className="h-3 w-28" />
            <Skeleton className="mt-2 h-4 w-32" />
          </span>
        ))}
      </div>
    </div>
  );
}

/**
 * The report list in its own shape while it loads: the real column headings with their sort marks, then
 * one page of rows with each bar in the box of the line it stands for (16px text at 1.5, 14px notes, 26px pills).
 */
function ReportListSkeleton() {
  return (
    <div className="mt-2.5 overflow-x-hidden max-md:mt-2" aria-hidden="true">
      <div>
        <div className="tanaw-er-cols tanaw-er-head border-b border-(--tanaw-border-soft) px-3 py-3 max-md:hidden">
          {REPORT_SORT_COLUMNS.map(([key, label]) => (
            <span key={key} className="inline-flex min-w-0 items-center gap-1">
              {label}
              <span className="inline-flex size-3.5 shrink-0 items-center justify-center">
                <ChevronsUpDown size={13} strokeWidth={2.2} className="opacity-45" />
              </span>
            </span>
          ))}
          <span />
        </div>
        {Array.from({ length: DEFAULT_PAGE_SIZE }, (_, index) => (
          <div key={index} className="tanaw-er-item">
            <div className="tanaw-er-cols tanaw-er-skeleton-row px-3 py-3.25">
              <span className="block">
                <span className="flex h-6 items-center">
                  <Skeleton className="h-3.5 w-44" />
                </span>
                <span className="mt-0.5 flex h-5.25 items-center">
                  <Skeleton className="h-3 w-32" />
                </span>
              </span>
              <Skeleton className="h-3.5 w-16" />
              <Skeleton shape="pill" className="h-6.5 w-24" />
              <Skeleton shape="pill" className="h-6.5 w-24" />
              <Skeleton className="h-3.5 w-24" />
              <span />
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
