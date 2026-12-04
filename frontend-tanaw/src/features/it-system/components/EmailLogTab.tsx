import { Mail } from "lucide-react";
import { useMemo, useState } from "react";
import { Alert, ariaSortFor, Button, cn, DEFAULT_PAGE_SIZE, EmptyState, Pagination, SegmentedControl, Skeleton, SortButton, TableSortControl, useTableView } from "@/shared/ui-kit";
import { formatPhilippineTime, type SystemDateFormat, type SystemTimeFormat } from "@/shared/utils/dateTime";
import {
  activityDayLabel,
  DEFAULT_EMAIL_LOG_SORT,
  EMAIL_LOG_SORT_ACCESSORS,
  EMAIL_LOG_SORT_COLUMNS,
  EMAIL_LOG_SORT_FIRST,
  EMAIL_RESULT_LABELS,
  emailKindLabel,
  emailLogFilterOptions,
  emailLogPageSummary,
  emailRecipientLine,
  emailResult,
  emailResultDetail,
  filterEmailLog,
  isEmailProblem,
  parseEmailLogFilter,
  type EmailLogEntry,
  type EmailLogFilter,
  type EmailLogSortKey,
  type EmailResult,
} from "../model";

const RESULT_TONE: Record<EmailResult, { text: string; dot: string }> = {
  delivered: { text: "text-(--tanaw-accent-ink)", dot: "bg-(--tanaw-accent-ink)" },
  sending: { text: "text-(--tanaw-text-secondary)", dot: "bg-(--tanaw-text-muted)" },
  failed: { text: "text-(--tanaw-danger-text)", dot: "bg-(--tanaw-danger-text)" },
};

const linkButton = "font-semibold text-(--tanaw-accent-ink) underline-offset-2 hover:underline focus-visible:rounded-sm focus-visible:outline-2 focus-visible:outline-(--tanaw-focus-ring)";
const headCell = "px-4 py-3 text-(length:--tanaw-fs-caption,0.8125rem) leading-5 font-semibold tracking-label text-(--tanaw-label) uppercase";

type EmailLogTabProps = {
  deliveries: readonly EmailLogEntry[];
  isLoading: boolean;
  isError: boolean;
  onRefresh: () => void;
  retryingId: string | null;
  onRetry: (delivery: EmailLogEntry) => void;
  now: Date;
  dateFormat: SystemDateFormat;
  timeFormat: SystemTimeFormat;
};

/**
 * Every email TANAW sent in the last seven days, with what happened to it: newest first until IT
 * sorts by another column, five to a page.
 */
export function EmailLogTab({ deliveries, isLoading, isError, onRefresh, retryingId, onRetry, now, dateFormat, timeFormat }: EmailLogTabProps) {
  const [filter, setFilter] = useState<EmailLogFilter>("all");
  const filtered = useMemo(() => filterEmailLog(deliveries, filter), [deliveries, filter]);
  // The whole list is sorted before it is paged, and Problems only or All emails starts again at page 1.
  const { sort, toggleSort, setSort, current, setPage } = useTableView({ rows: filtered, accessors: EMAIL_LOG_SORT_ACCESSORS, initialSort: DEFAULT_EMAIL_LOG_SORT, resetKey: filter });
  const rows = current.rows;
  // Counted over every email, not just the page shown.
  const problemCount = useMemo(() => deliveries.filter(isEmailProblem).length, [deliveries]);
  const options = emailLogFilterOptions.map((option) => (option.value === "problems" && problemCount > 0 ? { ...option, count: problemCount } : option));
  const sortBy = (key: EmailLogSortKey) => toggleSort(key, EMAIL_LOG_SORT_FIRST[key]);
  const header = (key: EmailLogSortKey, label: string) => (
    <SortButton sortKey={key} sort={sort} onSort={sortBy}>
      {label}
    </SortButton>
  );

  return (
    <div>
      <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3">
        <SegmentedControl className="it-system__pills" ariaLabel="Email result" options={options} value={filter} onChange={(value) => setFilter(parseEmailLogFilter(value))} />
        <p className="text-(length:--tanaw-fs-meta,0.875rem) text-(--tanaw-text-secondary)">Every email TANAW sent in the last 7 days.</p>
      </div>
      {/* Below 1024px each email stacks and the column headers hide, so the order is chosen here. */}
      <TableSortControl columns={EMAIL_LOG_SORT_COLUMNS} sort={sort} onChange={setSort} firstDirections={EMAIL_LOG_SORT_FIRST} className="mt-3 sm:max-w-sm lg:hidden" />

      {isError && (
        <Alert
          tone="danger"
          className="mt-4"
          title="The email log could not be loaded."
          action={
            <button type="button" onClick={onRefresh} className={linkButton}>
              Try again
            </button>
          }
        />
      )}

      {isLoading ? (
        <div role="status" aria-label="Loading the email log" aria-busy="true" className="mt-3.5">
          <Skeleton className="h-11 w-full rounded-[10px]" />
          {Array.from({ length: DEFAULT_PAGE_SIZE }, (_, index) => (
            <div key={index} className="grid grid-cols-[16%_30%_20%_minmax(0,1fr)] items-start border-b border-(--tanaw-border-soft) py-3.5">
              <span className="flex h-5 items-center pr-4 pl-3">
                <Skeleton className="h-3.5 w-24" />
              </span>
              <span className="px-4">
                <span className="flex h-5 items-center">
                  <Skeleton className="h-3.5 w-4/5" />
                </span>
                <span className="mt-0.5 flex h-5 items-center">
                  <Skeleton className="h-3 w-1/2" />
                </span>
              </span>
              <span className="flex h-5 items-center px-4">
                <Skeleton className="h-3.5 w-28" />
              </span>
              <span className="px-4">
                <span className="flex h-5 items-center">
                  <Skeleton className="h-3.5 w-20" />
                </span>
                <span className="mt-0.5 flex h-5 items-center">
                  <Skeleton className="h-3 w-36" />
                </span>
              </span>
            </div>
          ))}
        </div>
      ) : rows.length === 0 ? (
        !isError && (
          <EmptyState
            icon={<Mail size={22} />}
            title={filter === "problems" ? "No email problems" : "No emails in the last 7 days"}
            description={filter === "problems" ? "Every email in the last 7 days was delivered or is still sending." : "Invitations, codes and replies TANAW sends will show here."}
            minHeightClassName="min-h-48"
            className="mt-3.5 border-t border-(--tanaw-border-soft)"
          />
        )
      ) : (
        <div className="relative mt-3.5 overflow-x-auto overscroll-x-contain max-lg:overflow-visible">
          <table className="it-system__table it-system__email-table w-full min-w-200 border-separate border-spacing-0 text-left text-(length:--tanaw-fs-body,1rem)">
            <caption className="sr-only">{filter === "problems" ? "Emails that were not delivered in the last 7 days" : "Emails sent in the last 7 days"}</caption>
            <thead>
              <tr>
                <th scope="col" aria-sort={ariaSortFor(sort, "sent")} className={cn(headCell, "w-[16%] pl-3")}>
                  {header("sent", "Sent")}
                </th>
                <th scope="col" aria-sort={ariaSortFor(sort, "to")} className={cn(headCell, "w-[30%]")}>
                  {header("to", "To")}
                </th>
                <th scope="col" aria-sort={ariaSortFor(sort, "email")} className={cn(headCell, "w-[20%]")}>
                  {header("email", "Email")}
                </th>
                <th scope="col" aria-sort={ariaSortFor(sort, "result")} className={headCell}>
                  {header("result", "Result")}
                </th>
                <th scope="col" className={cn(headCell, "pr-3 text-right")}>
                  <span className="sr-only">Actions</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {rows.map((delivery) => {
                const result = emailResult(delivery);
                const tone = RESULT_TONE[result];
                const detail = emailResultDetail(delivery);
                const who = emailRecipientLine(delivery);
                return (
                  <tr key={delivery.id} data-email-row={delivery.id}>
                    <td className="py-4 pr-4 pl-3 align-top text-(--tanaw-text-secondary) tabular-nums">
                      {activityDayLabel(delivery.createdAt, now, dateFormat)}, {formatPhilippineTime(delivery.createdAt, timeFormat)}
                    </td>
                    <th scope="row" className="px-4 py-4 align-top font-normal">
                      <span className="block font-semibold wrap-anywhere text-(--tanaw-text)">{delivery.recipient}</span>
                      {who && <span className="mt-0.5 block text-(length:--tanaw-fs-meta,0.875rem) text-(--tanaw-text-secondary)">{who}</span>}
                    </th>
                    <td data-email-kind="" className="px-4 py-4 align-top text-(--tanaw-text)">
                      {emailKindLabel(delivery.purpose)}
                    </td>
                    <td className="px-4 py-4 align-top">
                      <span className={cn("inline-flex items-center gap-1.5 font-semibold", tone.text)}>
                        <span aria-hidden="true" className={cn("size-2 rounded-full", tone.dot)} />
                        {EMAIL_RESULT_LABELS[result]}
                      </span>
                      {detail && <span className="mt-0.5 block text-(length:--tanaw-fs-meta,0.875rem) text-(--tanaw-text-muted)">{detail}</span>}
                    </td>
                    <td data-email-actions={delivery.canRetry ? "" : undefined} className="py-4 pr-3 pl-4 text-right align-top">
                      {delivery.canRetry && (
                        <Button
                          variant="secondary"
                          size="sm"
                          className="pointer-coarse:min-h-11"
                          loading={retryingId === delivery.id}
                          disabled={Boolean(retryingId) && retryingId !== delivery.id}
                          onClick={() => onRetry(delivery)}
                          aria-label={`Try again: ${emailKindLabel(delivery.purpose)} to ${delivery.recipient}`}
                        >
                          Try again
                        </Button>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {/* Outside the table, so its rows stay emails only. */}
      {!isLoading && current.total > 0 && <Pagination page={current.page} pageCount={current.pageCount} onChange={setPage} summary={emailLogPageSummary(current)} ariaLabel="Email pages" />}
    </div>
  );
}
