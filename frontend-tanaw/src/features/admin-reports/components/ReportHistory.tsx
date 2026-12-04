import { ChevronRight } from "lucide-react";
import { useEffect, useId, useRef } from "react";
import { ReportSubmitterInline } from "@/features/reports/components/ReportSubmitter";
import { formatShortDate, reviewTone, submissionTone } from "@/features/reports/model/reportStatuses";
import { Pagination, SortButton, Skeleton, StatusPill, cn, pageSummary, type TablePage, type TableSort } from "@/shared/ui-kit";
import type { FinalReport, SystemLog } from "@/shared/types";
import { missingNote, pendingNote, reviewerPending, type HistorySortKey, type ReportMonthEntry, type YearSummary } from "../model/enterpriseReports";
import { buildReportLog } from "../model/reportLog";

type ReportHistoryProps = {
  year: number;
  summary: YearSummary;
  /** The page of months shown, in the chosen order, with the counts for the page controls. */
  page: TablePage<ReportMonthEntry>;
  sort: TableSort<HistorySortKey> | null;
  onSort: (key: HistorySortKey) => void;
  onPageChange: (page: number) => void;
  expandedKey: string | null;
  enterpriseName: string;
  logs: readonly SystemLog[];
  finalReports: readonly FinalReport[];
  /** The activity log and city summaries are still loading: reviewers and report logs show placeholders. */
  reviewersLoading?: boolean;
  onToggleMonth: (key: string) => void;
};

/** "Nov 4", or when nothing was sent, the due date that is coming or has passed. */
function sentLine(entry: ReportMonthEntry) {
  if (entry.sentAt) return { text: formatShortDate(entry.sentAt), tone: "" };
  if (entry.submission === "Missing") return { text: `Was due ${formatShortDate(entry.dueAt)}`, tone: "text-(--tanaw-st-missing)" };
  return { text: `Due ${formatShortDate(entry.dueAt)}`, tone: "text-(--tanaw-text-secondary)" };
}

/** The month list's sortable columns as [key, heading, optional]; optional columns drop out on narrow pages. */
const HISTORY_COLUMNS: readonly (readonly [HistorySortKey, string, boolean])[] = [
  ["period", "Period", false],
  ["reportCode", "Report ID", true],
  ["sent", "Sent on", false],
  ["submission", "Submission", false],
  ["review", "Staff review", false],
  ["reviewer", "Reviewed by", true],
];

/**
 * Report Submission History: the year's three figures (each label above its number), and the year's
 * months as a one-open-at-a-time list, five months a page. Each column heading sorts all of the year's
 * months, not only the page shown. The table, header included, scrolls with the page as one piece, and
 * an opened month scrolls its report log into view.
 */
export function ReportHistory({ year, summary, page, sort, onSort, onPageChange, expandedKey, enterpriseName, logs, finalReports, reviewersLoading = false, onToggleMonth }: ReportHistoryProps) {
  const headingId = useId();
  const empty = page.total === 0;

  // Bring a month the admin opens fully into view, report log included. The month opened with the
  // dialog stays where it is.
  const listRef = useRef<HTMLUListElement>(null);
  const openedOnce = useRef(false);
  useEffect(() => {
    if (!openedOnce.current) {
      openedOnce.current = true;
      return;
    }
    if (!expandedKey) return;
    const item = listRef.current?.querySelector<HTMLElement>(`[data-month="${expandedKey}"]`);
    const reduced = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    item?.scrollIntoView?.({ block: "nearest", behavior: reduced ? "auto" : "smooth" });
  }, [expandedKey]);

  const figures = [
    { label: "Reports submitted", sub: `due reports in ${year}`, value: `${summary.submitted} of ${summary.due}`, note: null, color: undefined },
    {
      label: "Pending",
      sub: "not sent yet, before the due date",
      value: String(summary.pending.length),
      note: pendingNote(summary),
      color: summary.pending.length > 0 ? "text-(--tanaw-st-pending)" : undefined,
    },
    {
      label: "Missing",
      sub: "not sent by the due date",
      value: String(summary.missing.length),
      note: missingNote(summary),
      color: summary.missing.length > 0 ? "text-(--tanaw-st-missing)" : undefined,
    },
  ];

  return (
    <section aria-labelledby={headingId} className="mt-2 border-t border-(--tanaw-border-soft) pt-6">
      <div className="min-w-0">
        <h2 id={headingId} className="text-(length:--tanaw-fs-heading,1.25rem) leading-snug font-[650] tracking-[-0.01em]">
          Report Submission History
        </h2>
        <p className="mt-1 text-(length:--tanaw-fs-meta,0.875rem) text-(--tanaw-text-secondary)">Monthly reports sent by this enterprise. Select a month to see its report log.</p>
      </div>

      <dl className="tanaw-er-figures">
        {figures.map((figure) => (
          <div key={figure.label} className="tanaw-er-figure">
            <dt>
              <span className="block text-(length:--tanaw-fs-body,1rem) font-semibold">{figure.label}</span>
              <span className="block text-(length:--tanaw-fs-meta,0.875rem) text-(--tanaw-text-muted)">{figure.sub}</span>
            </dt>
            <dd className="m-0 mt-2">
              <span className={cn("font-display block text-[1.75rem] leading-none font-bold tabular-nums", figure.color)}>{figure.value}</span>
              {figure.note && <span className="tanaw-er-figure__note">{figure.note}</span>}
            </dd>
          </div>
        ))}
      </dl>

      <div className="mt-5">
        {/* The headings keep the rows' child order: narrow pages hide columns by position (admin-reports.css). */}
        <div
          role={empty ? undefined : "group"}
          aria-label={empty ? undefined : "Sort report months"}
          aria-hidden={empty || undefined}
          className="tanaw-er-month-cols tanaw-er-month-head tanaw-er-head border-b border-(--tanaw-border-soft) px-3 py-2.5"
        >
          <span aria-hidden="true" />
          {HISTORY_COLUMNS.map(([key, label, optional]) => (
            <span key={key} className={optional ? "tanaw-er-optional" : undefined}>
              {empty ? (
                label
              ) : (
                <SortButton sortKey={key} sort={sort} onSort={onSort} describeState>
                  {label}
                </SortButton>
              )}
            </span>
          ))}
        </div>
        {empty ? (
          <p className="m-0 px-3 py-6 text-(length:--tanaw-fs-body,1rem) text-(--tanaw-text-secondary)">No reporting months in {year} yet.</p>
        ) : (
          <ul key={`${year}:${page.page}:${sort?.key}:${sort?.direction}`} ref={listRef} aria-label={`Report months of ${year}`} className="tanaw-er-fade m-0 list-none border-b border-(--tanaw-border-soft) p-0">
            {page.rows.map((entry) => {
              const open = entry.key === expandedKey;
              const logId = `er-log-${entry.key}`;
              // A sent report's log reads the activity log, so it waits for it; a month without one shows its due date.
              const logLoading = open && reviewersLoading && Boolean(entry.report);
              const events = open && !logLoading ? buildReportLog(entry, enterpriseName, logs, finalReports) : [];
              const reviewerLoading = reviewerPending(entry, reviewersLoading);
              const sent = sentLine(entry);
              return (
                <li key={entry.key} data-month={entry.key} className="tanaw-er-month-item" data-open={open}>
                  <button type="button" aria-expanded={open} aria-controls={open ? logId : undefined} onClick={() => onToggleMonth(entry.key)} className="tanaw-er-month-row tanaw-er-month-cols">
                    <ChevronRight size={16} aria-hidden="true" className="tanaw-er-month-chevron" />
                    <span className="font-semibold whitespace-nowrap">{entry.period}</span>
                    <span className="tanaw-er-optional text-(length:--tanaw-fs-meta,0.875rem) whitespace-nowrap text-(--tanaw-text-secondary) tabular-nums">
                      <span className="sr-only">Report ID </span>
                      {entry.reportCode ?? "—"}
                    </span>
                    <span className={cn("whitespace-nowrap", sent.tone)}>
                      <span className="sr-only">Sent </span>
                      {sent.text}
                    </span>
                    <span>
                      <StatusPill tone={submissionTone[entry.submission]}>
                        <span className="sr-only">Submission: </span>
                        {entry.submission}
                      </StatusPill>
                    </span>
                    <span>
                      <StatusPill tone={reviewTone[entry.review]}>
                        <span className="sr-only">Staff review: </span>
                        {entry.review}
                      </StatusPill>
                    </span>
                    {reviewerLoading ? (
                      <span className="tanaw-er-optional flex items-center">
                        <span className="sr-only">Reviewer loading</span>
                        <Skeleton className="h-3.5 w-24" />
                      </span>
                    ) : (
                      <span className={cn("tanaw-er-optional truncate", !entry.reviewedBy && "text-(--tanaw-text-muted)")}>
                        <span className="sr-only">Reviewed by </span>
                        {entry.reviewedBy ?? "—"}
                      </span>
                    )}
                  </button>
                  {open && (
                    <div id={logId} className="tanaw-er-log pt-1 pr-4.5 pb-2 pl-10.5 max-sm:pl-4">
                      <p className="m-0 text-(length:--tanaw-fs-meta,0.875rem) font-semibold text-(--tanaw-text-secondary)">
                        Report log · <span>{entry.period}</span>
                      </p>
                      {entry.report && (
                        <p className="m-0 mt-1 text-(length:--tanaw-fs-meta,0.875rem) wrap-anywhere text-(--tanaw-text-secondary)">
                          Submitted by <ReportSubmitterInline report={entry.report} />
                        </p>
                      )}
                      {logLoading ? (
                        <div role="status" aria-label={`Loading the ${entry.period} report log`} className="mt-3 pl-1.5">
                          {[0, 1].map((index) => (
                            <div key={index} className="pb-4">
                              <span className="flex h-6 items-center">
                                <Skeleton className="h-4 w-48 max-w-full" />
                              </span>
                              <span className="mt-1 flex h-5.25 items-center">
                                <Skeleton className="h-3 w-72 max-w-full" />
                              </span>
                            </div>
                          ))}
                        </div>
                      ) : (
                        <ol aria-label={`${entry.period} report log`} className="m-0 mt-3 list-none py-0 pr-0 pl-1.5">
                          {events.map((event) => (
                            <li key={event.id} className="tanaw-er-log-item">
                              <span aria-hidden="true" className="tanaw-er-log-dot" data-tone={event.tone} />
                              <p className="m-0 text-(length:--tanaw-fs-body,1rem) font-semibold">
                                {event.title} <span className="ml-1.5 text-(length:--tanaw-fs-meta,0.875rem) font-medium text-(--tanaw-text-muted)">{event.when}</span>
                              </p>
                              <p className="m-0 mt-1 text-(length:--tanaw-fs-meta,0.875rem) text-(--tanaw-text-secondary)">{event.detail}</p>
                            </li>
                          ))}
                        </ol>
                      )}
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        )}
        {!empty && (
          <Pagination
            page={page.page}
            pageCount={page.pageCount}
            onChange={onPageChange}
            summary={pageSummary(page, ["month", "months"])}
            ariaLabel="Report history pages"
          />
        )}
      </div>
    </section>
  );
}
