import { describe, expect, it } from "vitest";
import { filterSupportTickets, initialTicketFilters, SUPPORT_TICKET_FIRST_DIRECTIONS, SUPPORT_TICKET_SORT, supportTicketsSummary, ticketPage, type SupportTicketSortKey } from "@/features/support-tickets/model";
import type { Request } from "@/shared/services/requests";
import { pageOf, sortRows, type TableSort } from "@/shared/ui-kit/lib/tableView";

function ticket(id: string, overrides: Partial<Request>): Request {
  return {
    id,
    code: `REQ-${id}`,
    group: "Other",
    title: `Request ${id}`,
    description: "",
    status: "In Progress",
    enterpriseId: null,
    enterpriseName: null,
    requesterName: "Someone",
    requesterEmail: null,
    createdAt: "2026-11-01T00:00:00Z",
    updatedAt: "2026-11-01T00:00:00Z",
    ...overrides,
  } as Request;
}

const tickets = [
  ticket("9", { title: "Camera offline", group: "Desktop app or camera problem", status: "Resolved", enterpriseName: "San Pedro Plaza", createdAt: "2026-11-23T05:00:00Z" }),
  ticket("10", { title: "Forgot password", group: "Sign-in help", status: "In Progress", requesterName: "Joy Villanueva", createdAt: "2026-11-20T05:00:00Z" }),
  ticket("11", { title: "Change contact number", group: "Account change", status: "Approved", enterpriseName: "Laguna Resort", createdAt: "2026-11-22T05:00:00Z" }),
  ticket("12", { title: "Report total looks low", group: "Report problem", status: "In Progress", enterpriseName: "Balon ni Lolo", createdAt: "2026-11-21T05:00:00Z" }),
];

describe("the Requests table in Settings", () => {
  const listed = filterSupportTickets(tickets, initialTicketFilters);
  const ids = (sort: TableSort<SupportTicketSortKey>) => sortRows(listed, SUPPORT_TICKET_SORT, sort).map((item) => item.id);

  it("arrives open first, then newest, with no column chosen", () => {
    expect(listed.map((item) => item.id)).toEqual(["12", "10", "9", "11"]);
    expect(sortRows(listed, SUPPORT_TICKET_SORT, null).map((item) => item.id)).toEqual(["12", "10", "9", "11"]);
  });

  it("sorts statuses from open to closed and groups in the Group filter's order", () => {
    expect(ids({ key: "status", direction: "ascending" })).toEqual(["12", "10", "9", "11"]);
    expect(ids({ key: "status", direction: "descending" })).toEqual(["11", "9", "12", "10"]);
    expect(ids({ key: "group", direction: "ascending" })).toEqual(["10", "9", "12", "11"]);
  });

  it("sorts Sent newest first on the first click, and text alphabetically with reference numbers in number order", () => {
    expect(SUPPORT_TICKET_FIRST_DIRECTIONS.sent).toBe("descending");
    expect(ids({ key: "sent", direction: "descending" })).toEqual(["9", "11", "12", "10"]);
    expect(ids({ key: "reference", direction: "ascending" })).toEqual(["9", "10", "11", "12"]);
    // From is the enterprise, or the person when no enterprise sent it.
    expect(ids({ key: "from", direction: "ascending" })).toEqual(["12", "10", "11", "9"]);
    expect(ids({ key: "request", direction: "ascending" })).toEqual(["9", "11", "10", "12"]);
  });

  it("says the order in the summary until a column is chosen", () => {
    const many = Array.from({ length: 12 }, (_, index) => index);
    expect(supportTicketsSummary(pageOf(many, 1), null)).toBe("Showing 1–5 of 12 requests, open first, then newest");
    expect(supportTicketsSummary(pageOf(many, 3), { key: "sent", direction: "descending" })).toBe("Showing 11–12 of 12 requests");
    expect(supportTicketsSummary(pageOf(many.slice(0, 1), 1), { key: "status", direction: "ascending" })).toBe("Showing 1 request");
  });

  it("finds the page that holds a linked request", () => {
    const many = Array.from({ length: 12 }, (_, index) => ({ id: `r${index + 1}` }));
    expect(ticketPage(many, "r1")).toBe(1);
    expect(ticketPage(many, "r7")).toBe(2);
    expect(ticketPage(many, "r11")).toBe(3);
    expect(ticketPage(many, "missing")).toBeNull();
  });
});
