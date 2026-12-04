import { REQUEST_GROUPS, type Request, type RequestStatus } from "@/shared/services/requests";
import { DEFAULT_PAGE_SIZE, pageSummary, type SortAccessors, type SortDirection, type TablePage, type TableSort } from "@/shared/ui-kit/lib/tableView";

/*
 * The Requests table in Settings: which columns sort and how, and the line under it. The list arrives
 * open first, then newest (sortRequests), an order no single column gives, so the table opens in that
 * order with no column marked until the reader picks one.
 */

/** The columns a reader can sort by, in table order. */
export const SUPPORT_TICKET_SORT_KEYS = ["reference", "from", "request", "group", "status", "sent"] as const;
export type SupportTicketSortKey = (typeof SUPPORT_TICKET_SORT_KEYS)[number];

/** In progress, then Resolved, then Approved: the order of the Status filter. */
const STATUS_ORDER: Record<RequestStatus, number> = { "In Progress": 0, Resolved: 1, Approved: 2 };

/**
 * Text columns alphabetically (reference numbers in number order), the group in the order the Group filter
 * lists them, the status from open to closed, and Sent by time.
 */
export const SUPPORT_TICKET_SORT: SortAccessors<Request, SupportTicketSortKey> = {
  reference: (ticket) => ticket.code,
  from: (ticket) => ticket.enterpriseName ?? ticket.requesterName,
  request: (ticket) => ticket.title,
  group: (ticket) => {
    const index = REQUEST_GROUPS.indexOf(ticket.group);
    return index >= 0 ? index : null;
  },
  status: (ticket) => STATUS_ORDER[ticket.status],
  sent: (ticket) => {
    const time = Date.parse(ticket.createdAt);
    return Number.isNaN(time) ? null : time;
  },
};

/** Sent starts newest first; the other columns start A to Z or open first. */
export const SUPPORT_TICKET_FIRST_DIRECTIONS: Partial<Record<SupportTicketSortKey, SortDirection>> = { sent: "descending" };

/** "Showing 1–5 of 12 requests", saying the order while the table keeps its own. */
export function supportTicketsSummary(page: Pick<TablePage<unknown>, "first" | "last" | "total" | "pageCount">, sort: TableSort<SupportTicketSortKey> | null) {
  const summary = pageSummary(page, ["request", "requests"]);
  return sort ? summary : `${summary}, open first, then newest`;
}

/** The page that holds the request a link opened, or null when it is not in the list. */
export function ticketPage(tickets: readonly Pick<Request, "id">[], ticketId: string, pageSize = DEFAULT_PAGE_SIZE): number | null {
  const index = tickets.findIndex((ticket) => ticket.id === ticketId);
  return index >= 0 ? Math.floor(index / pageSize) + 1 : null;
}
