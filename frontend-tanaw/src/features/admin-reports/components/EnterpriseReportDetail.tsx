import { useMemo, useState } from "react";
import { ReportSubmitterDetails } from "@/features/reports/components/ReportSubmitter";
import { MONTH_NAMES, submissionTone } from "@/features/reports/model/reportStatuses";
import { DEFAULT_PAGE_SIZE, PortalPageHeader, Skeleton, StatusPill, cn, nextSort, pageOf, sortRows, type TableSort } from "@/shared/ui-kit";
import { useSystemDisplayPreferences } from "@/shared/providers/systemDisplayPreferences";
import type { FinalReport, SystemLog } from "@/shared/types";
import {
  HISTORY_DEFAULT_SORT,
  HISTORY_SORT_ACCESSORS,
  HISTORY_SORT_FIRST,
  buildMonthEntry,
  historyMonths,
  historyPageOf,
  historyYears,
  summarizeYear,
  type EnterpriseReportProfile,
  type HistorySortKey,
  type ReportIndex,
} from "../model/enterpriseReports";
import { monthKeyId, type MonthKey } from "../model/reportMonths";
import { ReportHistory } from "./ReportHistory";

type EnterpriseReportDetailProps = {
  profile: EnterpriseReportProfile;
  /** The month the page shows (the page's reporting month, or the month in a link). */
  viewedMonth: MonthKey;
  reportIndex: ReportIndex;
  reviewers: Map<string, string>;
  logs: readonly SystemLog[];
  finalReports: readonly FinalReport[];
  today: Date;
  /** Where "Enterprise Reports" above the title goes: the list, on the same reporting month. */
  backTo: string;
  /** Every month's reports are still loading: the report history waits for them. */
  historyLoading?: boolean;
  /** The activity log and city summaries are still loading: reviewers and report logs wait. */
  reviewersLoading?: boolean;
  /** The map is still loading: the cameras line waits. */
  camerasLoading?: boolean;
};

function locationLine(barangay: string) {
  const name = barangay.trim();
  if (!name || name === "Unassigned") return "San Pedro, Laguna";
  return `${/^brgy\.?\s/i.test(name) ? name : `Brgy. ${name}`}, San Pedro, Laguna`;
}

/** "Jan 2025" */
function formatMonthYear(date: Date) {
  return `${MONTH_NAMES[date.getMonth()].slice(0, 3)} ${date.getFullYear()}`;
}

/**
 * One enterprise's report details as a page of its own: the viewed month's status, a line of contact
 * and camera facts, then its report submission history for the viewed month's year. The month is
 * the one the enterprise was opened on from the list (or named in a link), so the status line, the
 * year's figures and the opened month always agree; another month's report log opens from its row.
 */
export function EnterpriseReportDetail({
  profile,
  viewedMonth,
  reportIndex,
  reviewers,
  logs,
  finalReports,
  today,
  backTo,
  historyLoading = false,
  reviewersLoading = false,
  camerasLoading = false,
}: EnterpriseReportDetailProps) {
  const { reportDueDay } = useSystemDisplayPreferences();

  // The viewed month, not the expanded row, sets the status line: expanding other months does not change it.
  const viewed = useMemo(() => buildMonthEntry(profile.id, viewedMonth, reportIndex, reviewers, today, reportDueDay), [profile.id, reportIndex, reviewers, today, viewedMonth, reportDueDay]);
  const showContact = viewed.submission === "Submitted";

  const facts: { label: string; value: string | null; wrap?: boolean; loading?: boolean }[] = [
    ...(showContact
      ? [
          { label: "Contact person", value: profile.contactPerson },
          { label: "Email", value: profile.email, wrap: true },
          { label: "Phone", value: profile.phone },
        ]
      : []),
    { label: "Cameras monitoring", value: profile.cameras, loading: camerasLoading && !profile.cameras },
    { label: "Registered", value: profile.registeredAt ? formatMonthYear(profile.registeredAt) : null },
  ];

  return (
    <div className="w-full">
      <PortalPageHeader
        back={{ to: backTo, label: "Enterprise Reports", ariaLabel: "Back to Enterprise Reports" }}
        title={profile.name}
        className="mb-6"
        description={
          <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
            <span>{locationLine(profile.barangay)}</span>
            {profile.category && (
              <>
                <span aria-hidden="true" className="text-(--tanaw-text-muted)">
                  ·
                </span>
                <span>{profile.category}</span>
              </>
            )}
          </span>
        }
      />

      <div className="tanaw-er-body tanaw-er-detail">
        <div className="tanaw-er-detail__status">
          <span className="text-(length:--tanaw-fs-body,1rem) font-semibold text-(--tanaw-text)">{viewed.period} report</span>
          <StatusPill tone={submissionTone[viewed.submission]}>{viewed.submission}</StatusPill>
          {viewed.submissionNote && <span className="text-(length:--tanaw-fs-meta,0.875rem) text-(--tanaw-text-secondary)">{viewed.submissionNote}</span>}
          {viewed.reportCode && <span className="tanaw-er-detail__code">{viewed.reportCode}</span>}
        </div>

        <dl className="tanaw-er-facts">
          {/* The person the enterprise named as responsible for the viewed month's report, once it is sent. */}
          {showContact && viewed.report && (
            <div className="min-w-0">
              <dt>Submitted by</dt>
              <dd className="wrap-anywhere">
                <ReportSubmitterDetails report={viewed.report} />
              </dd>
            </div>
          )}
          {facts.map((fact) => (
            <div key={fact.label} className="min-w-0">
              <dt>{fact.label}</dt>
              <dd className={cn("tabular-nums", fact.wrap && "wrap-anywhere", !fact.value && "text-(--tanaw-text-muted)")}>
                {fact.loading ? (
                  <span className="flex h-6 items-center">
                    <Skeleton className="h-4 w-12" label={`${fact.label} loading`} />
                  </span>
                ) : (
                  (fact.value ?? <span aria-label="Not available">—</span>)
                )}
              </dd>
            </div>
          ))}
          {!showContact && (
            <div className="tanaw-er-facts__note min-w-0">
              <dt>Contact details</dt>
              <dd>Shown once the {viewed.period} report is sent.</dd>
            </div>
          )}
        </dl>

        {historyLoading ? (
          <ReportHistorySkeleton />
        ) : (
          <EnterpriseReportHistory
            profile={profile}
            viewedMonth={viewedMonth}
            reportIndex={reportIndex}
            reviewers={reviewers}
            logs={logs}
            finalReports={finalReports}
            today={today}
            reviewersLoading={reviewersLoading}
          />
        )}
      </div>
    </div>
  );
}

type EnterpriseReportHistoryProps = Pick<EnterpriseReportDetailProps, "profile" | "viewedMonth" | "reportIndex" | "reviewers" | "logs" | "finalReports" | "today"> & {
  reviewersLoading: boolean;
};

/**
 * The report history for the viewed month's year. It opens once every month's reports are in, since
 * its years and its opened month come from the enterprise's first month, chosen once. It opens newest
 * month first on the page that holds the viewed month, so a month opened from a link is in view.
 */
function EnterpriseReportHistory({ profile, viewedMonth, reportIndex, reviewers, logs, finalReports, today, reviewersLoading }: EnterpriseReportHistoryProps) {
  const { reportDueDay } = useSystemDisplayPreferences();
  const years = useMemo(() => historyYears(profile, today), [profile, today]);
  const year = years.includes(viewedMonth.year) ? viewedMonth.year : years[0];
  const months = useMemo(() => historyMonths(profile, year, today), [profile, today, year]);
  const entries = useMemo(
    () => months.map((month) => buildMonthEntry(profile.id, month, reportIndex, reviewers, today, reportDueDay)),
    [months, profile.id, reportIndex, reviewers, today, reportDueDay],
  );
  const summary = useMemo(() => summarizeYear(year, entries), [entries, year]);
  const [expandedKey, setExpandedKey] = useState<string | null>(() => {
    const key = monthKeyId(viewedMonth);
    return months.some((month) => monthKeyId(month) === key) ? key : null;
  });

  // The whole year is sorted, then split into pages of five. Sorting starts again on the first page.
  const [sort, setSort] = useState<TableSort<HistorySortKey>>(HISTORY_DEFAULT_SORT);
  const sorted = useMemo(() => sortRows(entries, HISTORY_SORT_ACCESSORS, sort), [entries, sort]);
  const [page, setPage] = useState(() => historyPageOf(sorted, expandedKey));
  // Another year starts on the page that holds its open month, or its first page.
  const [pagedYear, setPagedYear] = useState(year);
  if (pagedYear !== year) {
    setPagedYear(year);
    setPage(historyPageOf(sorted, expandedKey));
  }
  const shown = pageOf(sorted, page, DEFAULT_PAGE_SIZE);

  return (
    <ReportHistory
      year={year}
      summary={summary}
      page={shown}
      sort={sort}
      onSort={(key) => {
        setSort((previous) => nextSort(previous, key, HISTORY_SORT_FIRST[key]));
        setPage(1);
      }}
      onPageChange={setPage}
      expandedKey={expandedKey}
      enterpriseName={profile.name}
      logs={logs}
      finalReports={finalReports}
      reviewersLoading={reviewersLoading}
      onToggleMonth={(key) => setExpandedKey((current) => (current === key ? null : key))}
    />
  );
}

/** The report history's shape while every month's reports load: the heading, the three figures, then a page of month rows. */
function ReportHistorySkeleton() {
  return (
    <section role="status" aria-label="Loading report history" className="mt-2 border-t border-(--tanaw-border-soft) pt-6">
      <span className="flex h-7 items-center">
        <Skeleton className="h-5 w-64 max-w-full" />
      </span>
      <span className="mt-1 flex h-5.25 items-center">
        <Skeleton className="h-3 w-80 max-w-full" />
      </span>
      <div aria-hidden="true" className="tanaw-er-figures">
        {[0, 1, 2].map((index) => (
          <div key={index} className="tanaw-er-figure">
            <Skeleton className="h-4 w-32" />
            <Skeleton className="mt-1.5 h-3 w-40 max-w-full" />
            <Skeleton className="mt-3 h-7 w-16" />
          </div>
        ))}
      </div>
      <div aria-hidden="true" className="mt-5 border-t border-(--tanaw-border-soft)">
        {Array.from({ length: DEFAULT_PAGE_SIZE }, (_, index) => (
          <div key={index} className="flex items-center gap-6 border-b border-(--tanaw-border-soft) px-3 py-3.5">
            <Skeleton className="h-4 w-28" />
            <Skeleton className="h-3.5 w-16 max-sm:hidden" />
            <Skeleton shape="pill" className="h-6.5 w-24" />
            <Skeleton shape="pill" className="h-6.5 w-24 max-sm:hidden" />
          </div>
        ))}
      </div>
    </section>
  );
}
