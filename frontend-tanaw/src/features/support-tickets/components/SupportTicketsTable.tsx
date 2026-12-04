import { Eye, Paperclip, TicketCheck } from "lucide-react";
import type { ReactNode } from "react";
import { EmptyState, ExpandableTableText } from "@/shared/components/ui";
import type { Request } from "@/shared/services/requests";
import { DEFAULT_PAGE_SIZE, Pagination, Skeleton, SortButton, ariaSortFor, type TableView } from "@/shared/ui-kit";
import type { SystemTimeFormat } from "@/shared/utils/dateTime";
import { formatTicketTime, SUPPORT_TICKET_FIRST_DIRECTIONS, supportTicketsSummary, type SupportTicketSortKey } from "../model";
import { GroupBadge, TicketStatusBadge } from "./TicketBadges";
import "../supportTickets.css";

type SupportTicketsTableProps = {
  isItResponder: boolean;
  isLoading: boolean;
  onOpenTicket: (ticketId: string) => void;
  timeFormat: SystemTimeFormat;
  /** The filtered requests, sorted and paged. */
  view: TableView<Request, SupportTicketSortKey>;
  toolbar: ReactNode;
};

const HEADINGS: readonly (readonly [SupportTicketSortKey, string])[] = [
  ["reference", "Reference"],
  ["from", "From"],
  ["request", "Request"],
  ["group", "Group"],
  ["status", "Status"],
  ["sent", "Sent"],
];

/**
 * The requests as an open table: filters above, column names on a soft band, rows split by hairlines,
 * a page of five at a time. Each column name sorts the whole filtered list.
 */
export function SupportTicketsTable({ isItResponder, isLoading, onOpenTicket, view, timeFormat, toolbar }: SupportTicketsTableProps) {
  const { current, sort } = view;
  const loading = isLoading && current.total === 0;
  return (
    <section aria-label="Requests" className="mt-6">
      {toolbar}
      {loading && (
        <p role="status" className="sr-only">
          Loading requests
        </p>
      )}
      <div className="mt-4 overflow-x-auto overscroll-x-contain">
        <table className="support-tickets__table w-full min-w-260 table-fixed border-separate border-spacing-0 text-left text-(length:--tanaw-fs-body,1rem)">
          <colgroup>
            <col className="w-[12%]" />
            <col className="w-[20%]" />
            <col className="w-[28%]" />
            <col className="w-[14%]" />
            <col className="w-[12%]" />
            <col className="w-[14%]" />
          </colgroup>
          <thead className="tracking-label text-(length:--tanaw-fs-caption,0.8125rem) leading-5 font-semibold text-(--tanaw-label) uppercase">
            <tr>
              {HEADINGS.map(([key, heading]) => (
                <th key={key} scope="col" aria-sort={ariaSortFor(sort, key)} className="px-4 py-3 whitespace-nowrap">
                  <SortButton sortKey={key} sort={sort} onSort={(column) => view.toggleSort(column, SUPPORT_TICKET_FIRST_DIRECTIONS[column])}>
                    {heading}
                  </SortButton>
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="text-(--tanaw-text)" aria-busy={loading || undefined}>
            {loading && <SkeletonRows />}
            {current.rows.map((ticket) => (
              <TicketRow key={ticket.id} ticket={ticket} timeFormat={timeFormat} onOpen={() => onOpenTicket(ticket.id)} />
            ))}
            {!loading && current.total === 0 && (
              <tr data-empty="">
                <td colSpan={6}>
                  <EmptyState icon={TicketCheck} title="No requests" description="Requests from enterprises and from the sign-in page appear here." />
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      {!loading && current.total > 0 && <Pagination page={current.page} pageCount={current.pageCount} onChange={view.setPage} summary={supportTicketsSummary(current, sort)} ariaLabel="Request pages" />}
      <p className="mt-3 text-end text-(length:--tanaw-fs-meta,0.875rem) text-(--tanaw-text-secondary)">{isItResponder ? "IT request queue" : "Read only"}</p>
    </section>
  );
}

/**
 * Request rows in the table's shape while the requests load: the same cells, hairlines and badges
 * as TicketRow, with each bar in a box of its line's height.
 */
function SkeletonRows() {
  const line = (height: string, bar: string) => (
    <span className={`flex ${height} items-center`}>
      <Skeleton className={bar} />
    </span>
  );
  return (
    <>
      {Array.from({ length: DEFAULT_PAGE_SIZE }, (_, row) => (
        <tr key={row} data-empty="" data-skeleton="" aria-hidden="true">
          <td className="px-4 py-4 align-top">{line("h-[19.5px]", "h-3.5 w-20")}</td>
          <td className="px-4 py-4 align-top">
            {line("h-5", "h-4 w-3/4")}
            <span className="mt-1 block">{line("h-4", "h-3 w-1/2")}</span>
          </td>
          <td className="px-4 py-4 align-top">
            {line("h-5", "h-4 w-4/5")}
            <span className="mt-1 block">{line("h-[1.32rem]", "h-3 w-3/5")}</span>
          </td>
          <td className="px-4 py-4 align-top">
            <Skeleton shape="pill" className="h-6.5 w-24" />
          </td>
          <td className="px-4 py-4 align-top">
            <Skeleton shape="pill" className="h-6.5 w-20" />
          </td>
          <td className="px-4 py-4 align-top">
            {line("h-[19.5px]", "h-3.5 w-20")}
            <span className="mt-2 block">{line("h-[19.5px]", "h-3 w-14")}</span>
          </td>
        </tr>
      ))}
    </>
  );
}

function TicketRow({ ticket, onOpen, timeFormat }: { ticket: Request; onOpen: () => void; timeFormat: SystemTimeFormat }) {
  const attachments = ticket.attachments ?? [];
  return (
    <tr onClick={onOpen} className="group cursor-pointer">
      <td className="px-4 py-4 align-top font-mono text-(length:--tanaw-fs-meta,0.875rem) font-semibold text-(--tanaw-accent-ink)">{ticket.code}</td>
      <td className="px-4 py-4 align-top">
        <ExpandableTableText
          primary={ticket.enterpriseName ?? ticket.requesterName}
          secondary={ticket.enterpriseId ?? ticket.requesterEmail ?? ""}
          ariaLabel="ticket enterprise and ID"
          className="font-semibold text-(--tanaw-text)"
          secondaryClassName="font-mono text-(length:--tanaw-fs-caption,0.8125rem) text-(--tanaw-text-muted)"
        />
      </td>
      <td className="px-4 py-4 align-top">
        <ExpandableTableText
          primary={ticket.title}
          secondary={ticket.description}
          ariaLabel="ticket subject and description"
          className="font-semibold text-(--tanaw-text)"
          secondaryClassName="text-(length:--tanaw-fs-meta,0.875rem) leading-relaxed text-(--tanaw-text-secondary)"
          twoLines
        />
        {attachments.length > 0 && (
          <p className="rounded-tanaw-sm mt-2 inline-flex items-center gap-1 bg-(--tanaw-selected-bg) px-2 py-1 text-(length:--tanaw-fs-caption,0.8125rem) font-semibold text-(--tanaw-accent-ink)">
            <Paperclip size={12} aria-hidden="true" />
            {attachments.length} photo{attachments.length === 1 ? "" : "s"}
          </p>
        )}
      </td>
      <td className="px-4 py-4 align-top">
        <GroupBadge group={ticket.group} />
      </td>
      <td className="px-4 py-4 align-top">
        <TicketStatusBadge status={ticket.status} />
      </td>
      <td className="px-4 py-4 align-top">
        <p className="text-(length:--tanaw-fs-meta,0.875rem) text-(--tanaw-text-secondary) tabular-nums">{formatTicketTime(ticket.createdAt, timeFormat)}</p>
        <button type="button" className="rounded-tanaw-sm mt-2 inline-flex items-center gap-1 text-(length:--tanaw-fs-meta,0.875rem) font-semibold text-(--tanaw-accent-ink) group-hover:underline">
          <Eye size={13} aria-hidden="true" />
          Inspect
        </button>
      </td>
    </tr>
  );
}
