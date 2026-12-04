import { describe, expect, it } from "vitest";
import {
  ACTIVITY_PAGE_SIZE,
  ACTIVITY_SORT_COLUMNS,
  ACTIVITY_SORT_FIRST,
  activityDetailFields,
  activityEmptyMessage,
  activityKind,
  activityLinks,
  activityPageOf,
  activityPageSummary,
  activityReference,
  activityRequestId,
  activitySummaryParts,
  activityTitle,
  activityTypeOptions,
  DEFAULT_ACTIVITY_SORT,
  filterRecentActivity,
  isBusyPlaceRecord,
  parseActivityType,
  sortActivity,
} from "../../../../src/features/system-logs/model/recentActivity";
import type { SystemLog } from "../../../../src/shared/types";
import { nextSort, pageOf } from "../../../../src/shared/ui-kit/lib/tableView";

function log(overrides: Partial<SystemLog> & Pick<SystemLog, "id">): SystemLog {
  return {
    timestamp: "2026-11-23T06:00:00.000Z",
    group: "Login & Security",
    severity: "Info",
    actor: "Ana Reyes",
    actorRole: "Admin",
    action: "Login",
    target: "ana@example.com",
    summary: "Ana Reyes signed in to TANAW.",
    ...overrides,
  };
}

const november = { start: "2026-11-01", end: "2026-11-30" };

describe("Activity groups", () => {
  it("files every record under one of the seven groups the Admin and IT share", () => {
    expect(activityKind(log({ id: "1", group: "Login & Security" }))).toBe("security");
    expect(activityKind(log({ id: "2", group: "Accounts" }))).toBe("accounts");
    expect(activityKind(log({ id: "2e", group: "Enterprises" }))).toBe("enterprises");
    expect(activityKind(log({ id: "3", group: "Reports" }))).toBe("reports");
    expect(activityKind(log({ id: "4", group: "Requests" }))).toBe("requests");
    expect(activityKind(log({ id: "5", group: "Monitoring" }))).toBe("monitoring");
    expect(activityKind(log({ id: "6", group: "Settings & Maintenance" }))).toBe("settings");
    expect(parseActivityType("monitoring")).toBe("monitoring");
    expect(parseActivityType("enterprises")).toBe("enterprises");
    expect(parseActivityType("help")).toBe("all");
    expect(parseActivityType("busy")).toBe("busy");
    expect(parseActivityType(null)).toBe("all");
  });

  it("offers Busiest Enterprises right after Monitoring, with descriptions for the open menu only", () => {
    expect(activityTypeOptions.map((option) => option.label)).toEqual([
      "All Activity",
      "Login & Security",
      "Accounts",
      "Enterprises",
      "Reports",
      "Requests",
      "Monitoring",
      "Busiest Enterprises",
      "Settings & Maintenance",
    ]);
    expect(activityTypeOptions.find((option) => option.value === "busy")?.description).toBe("Places busier than usual right now");
    expect(activityTypeOptions.every((option) => !("meta" in option))).toBe(true);
  });

  it("gives each action a plain, past-tense title", () => {
    expect(activityTitle(log({ id: "1", action: "Account Locked" }))).toBe("Account Locked");
    expect(activityTitle(log({ id: "2", action: "Camera Stopped Counting" }))).toBe("Camera Stopped Counting");
    expect(activityTitle(log({ id: "3", action: "Add Note for IT" }))).toBe("Note Added for IT");
    expect(activityTitle(log({ id: "4", action: "Final Report Finalized" }))).toBe("Consolidated Report Finalized");
  });
});

describe("Filtering and paging", () => {
  const records = [
    log({ id: "old", timestamp: "2026-10-30T06:00:00.000Z" }),
    log({ id: "camera", group: "Monitoring", action: "Camera Stopped Counting", summary: "The Gate A camera is not counting.", itDetail: "Error: connection refused", timestamp: "2026-11-20T06:00:00.000Z" }),
    log({ id: "login", timestamp: "2026-11-22T06:00:00.000Z" }),
  ];

  it("keeps records in range, newest first, with nothing pinned", () => {
    expect(filterRecentActivity(records, { type: "all", query: "", range: november }).map((record) => record.id)).toEqual(["login", "camera"]);
  });

  it("filters by group and searches the IT details too", () => {
    expect(filterRecentActivity(records, { type: "monitoring", query: "", range: november }).map((record) => record.id)).toEqual(["camera"]);
    expect(filterRecentActivity(records, { type: "all", query: "refused", range: november }).map((record) => record.id)).toEqual(["camera"]);
  });

  it("summarises the list without an unresolved count", () => {
    expect(activitySummaryParts(records.slice(1), "all", "")).toEqual({ label: "All activity", count: "2 records" });
    expect(activitySummaryParts([], "busy", "")).toEqual({ label: "Busiest Enterprises", count: "0 records" });
  });

  it("lists the busy-place Monitoring records under Busiest Enterprises", () => {
    const busy = log({ id: "busy", group: "Monitoring", actor: "TANAW", actorRole: "System", action: "Busier Than Usual", target: "San Antonio Plaza", timestamp: "2026-11-21T06:00:00.000Z" });
    const usual = log({ id: "usual", group: "Monitoring", actor: "TANAW", actorRole: "System", action: "Back to Usual", target: "San Antonio Plaza", timestamp: "2026-11-21T08:00:00.000Z" });
    const tagged = log({ id: "tagged", group: "Monitoring", action: "Place Alert", metadata: { alertType: "Busier Than Usual" }, timestamp: "2026-11-21T09:00:00.000Z" });
    const all = [...records, busy, usual, tagged];
    expect(isBusyPlaceRecord(busy)).toBe(true);
    expect(isBusyPlaceRecord(records[1])).toBe(false);
    expect(isBusyPlaceRecord(log({ id: "other-group", action: "Busier Than Usual" }))).toBe(false);
    expect(filterRecentActivity(all, { type: "busy", query: "", range: november }).map((record) => record.id)).toEqual(["tagged", "usual", "busy"]);
    expect(filterRecentActivity(all, { type: "monitoring", query: "", range: november }).map((record) => record.id)).toEqual(["tagged", "usual", "busy", "camera"]);
  });

  it("says what is missing when no record matches", () => {
    const range = { rangeText: "Nov 1 – 28, 2026" };
    expect(activityEmptyMessage({ type: "all", query: "", ...range })).toBe("No activity recorded for Nov 1 – 28, 2026.");
    expect(activityEmptyMessage({ type: "all", query: " plaza ", ...range })).toBe("No activity matching “plaza” for Nov 1 – 28, 2026.");
    expect(activityEmptyMessage({ type: "accounts", query: "", ...range })).toBe("No accounts for Nov 1 – 28, 2026.");
    expect(activityEmptyMessage({ type: "busy", query: "", noneBusyNow: true, ...range })).toBe("No place is busier than usual right now. No busy-place records for Nov 1 – 28, 2026.");
    expect(activityEmptyMessage({ type: "busy", query: "", noneBusyNow: false, ...range })).toBe("No busy-place records for Nov 1 – 28, 2026.");
    expect(activityEmptyMessage({ type: "busy", query: "plaza", noneBusyNow: true, ...range })).toBe("No busy-place records matching “plaza” for Nov 1 – 28, 2026.");
  });

  it("pages five records at a time and says which records show", () => {
    const many = Array.from({ length: 12 }, (_, index) => log({ id: `log-${index}` }));
    expect(ACTIVITY_PAGE_SIZE).toBe(5);
    expect(pageOf(many, 2, ACTIVITY_PAGE_SIZE)).toMatchObject({ page: 2, pageCount: 3, first: 6, last: 10 });
    expect(activityPageSummary(pageOf(many, 2, ACTIVITY_PAGE_SIZE))).toBe("Showing 6–10 of 12 records");
    expect(activityPageSummary(pageOf(many, 9, ACTIVITY_PAGE_SIZE))).toBe("Showing 11–12 of 12 records");
    expect(activityPageSummary(pageOf(many.slice(0, 1), 1, ACTIVITY_PAGE_SIZE))).toBe("Showing 1 record");
    expect(activityPageSummary(pageOf(many.slice(0, 3), 1, ACTIVITY_PAGE_SIZE))).toBe("Showing 3 records");
    expect(activityPageSummary(pageOf([], 1, ACTIVITY_PAGE_SIZE))).toBe("Showing 0 records");
  });

  it("finds the page that holds a record in the sorted list", () => {
    expect(activityPageOf(-1)).toBe(1);
    expect(activityPageOf(0)).toBe(1);
    expect(activityPageOf(4)).toBe(1);
    expect(activityPageOf(5)).toBe(2);
    expect(activityPageOf(24)).toBe(5);
  });
});

describe("Sorting", () => {
  const sortable = [
    log({ id: "b-newest", actor: "Maria Santos", action: "Logout", timestamp: "2026-11-22T06:00:00.000Z" }),
    log({ id: "a-tie", actor: "Ana Cruz", action: "Password Changed", timestamp: "2026-11-21T06:00:00.000Z" }),
    log({ id: "c-tie", actor: "TANAW", actorRole: "System", group: "Monitoring", action: "Camera Stopped Counting", timestamp: "2026-11-21T06:00:00.000Z" }),
    log({ id: "d-oldest", actor: "carlo Mendoza", action: "Create Enterprise Account", group: "Accounts", timestamp: "2026-11-02T06:00:00.000Z" }),
  ];
  const ids = (records: readonly SystemLog[]) => records.map((record) => record.id);
  const newestFirst = filterRecentActivity(sortable, { type: "all", query: "", range: november });

  it("opens newest first, as the list arrives, with Date & time marked", () => {
    expect(DEFAULT_ACTIVITY_SORT).toEqual({ key: "time", direction: "descending" });
    expect(ids(sortActivity(newestFirst, DEFAULT_ACTIVITY_SORT))).toEqual(ids(newestFirst));
    expect(ids(newestFirst)).toEqual(["b-newest", "a-tie", "c-tie", "d-oldest"]);
  });

  it("sorts the whole list by date, activity or who performed it, keeping ties newest first", () => {
    expect(ids(sortActivity(newestFirst, { key: "time", direction: "ascending" }))).toEqual(["d-oldest", "a-tie", "c-tie", "b-newest"]);
    // Titles, not the stored action: "Camera Stopped Counting", "Enterprise Account Created", "Password Changed", "Signed Out".
    expect(ids(sortActivity(newestFirst, { key: "activity", direction: "ascending" }))).toEqual(["c-tie", "d-oldest", "a-tie", "b-newest"]);
    // People's names ignore case.
    expect(ids(sortActivity(newestFirst, { key: "actor", direction: "ascending" }))).toEqual(["a-tie", "d-oldest", "b-newest", "c-tie"]);
    expect(ids(sortActivity(newestFirst, { key: "actor", direction: "descending" }))).toEqual(["c-tie", "b-newest", "d-oldest", "a-tie"]);
    expect(ids(sortActivity(newestFirst, null))).toEqual(ids(newestFirst));
  });

  it("starts Date & time newest first and the text columns from A, in column order", () => {
    expect(nextSort(DEFAULT_ACTIVITY_SORT, "time", ACTIVITY_SORT_FIRST.time)).toEqual({ key: "time", direction: "ascending" });
    expect(nextSort({ key: "actor", direction: "ascending" }, "time", ACTIVITY_SORT_FIRST.time)).toEqual({ key: "time", direction: "descending" });
    expect(nextSort(DEFAULT_ACTIVITY_SORT, "actor", ACTIVITY_SORT_FIRST.actor)).toEqual({ key: "actor", direction: "ascending" });
    expect(ACTIVITY_SORT_COLUMNS.map(([, label]) => label)).toEqual(["Date & time", "Activity", "Performed by"]);
  });
});

describe("Activity details", () => {
  const request = log({
    id: "request-log",
    group: "Requests",
    action: "Send Request",
    sourceId: "request-1",
    target: "REQ-000142",
    metadata: { requestCode: "REQ-000142", requestGroup: "Desktop app or camera problem" },
  });

  it("links a Requests record to its request in each portal", () => {
    expect(activityRequestId(request)).toBe("request-1");
    expect(activityReference(request)).toBe("REQ-000142");
    expect(activityLinks(request, "admin")).toEqual([{ label: "Open the request", to: "/admin/requests?request=request-1" }]);
    expect(activityLinks(request, "it")[0].to).toBe("/it/requests?request=request-1");
    expect(activityDetailFields(request)).toEqual([
      { label: "Request", value: "REQ-000142" },
      { label: "Group", value: "Desktop app or camera problem" },
    ]);
  });

  it("names the place for Monitoring records and links to the Dashboard or Enterprises", () => {
    const camera = log({ id: "camera", group: "Monitoring", action: "Camera Stopped Counting", actor: "TANAW", actorRole: "System", target: "Sampaguita Gardens" });
    expect(activityDetailFields(camera)).toEqual([{ label: "Place", value: "Sampaguita Gardens" }]);
    expect(activityLinks(camera)).toEqual([{ label: "Open the Dashboard", to: "/admin/dashboard" }]);
    expect(activityLinks(camera, "it")).toEqual([{ label: "Open Enterprises", to: "/it/enterprises" }]);
  });

  it("files enterprise-account events under Enterprises and links to the enterprise in each portal", () => {
    const update = log({
      id: "enterprise",
      group: "Enterprises",
      action: "Update Enterprise Account",
      actor: "Ana Reyes",
      actorRole: "IT Personnel",
      target: "Laguna Lakeside Resort",
      metadata: { enterpriseId: "ENT-3", barangay: "Landayan" },
    });
    expect(activityTitle(update)).toBe("Enterprise Account Updated");
    expect(activityDetailFields(update)).toEqual([
      { label: "Enterprise", value: "Laguna Lakeside Resort" },
      { label: "Barangay", value: "Landayan" },
    ]);
    expect(activityLinks(update, "admin")).toEqual([{ label: "Open enterprise details", to: "/admin/enterprises/ENT-3" }]);
    expect(activityLinks(update, "it")).toEqual([{ label: "Open enterprise details", to: "/it/enterprises/ENT-3" }]);
    expect(filterRecentActivity([update], { type: "enterprises", query: "", range: november }).map((record) => record.id)).toEqual(["enterprise"]);
    expect(filterRecentActivity([update], { type: "accounts", query: "", range: november })).toEqual([]);
  });

  it("names the new request and password reset actions", () => {
    expect(activityTitle(log({ id: "start", action: "Start Request" }))).toBe("Request Started");
    expect(activityTitle(log({ id: "reset", action: "Send Password Reset" }))).toBe("Password Reset Email Sent");
  });
});
