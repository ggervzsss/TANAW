import { describe, expect, it } from "vitest";
import type { AccountSummary, FinalReport, IntakeReport, MapEnterprise, ReportEnterprise, SystemLog } from "@/shared/types";
import { pageOf, sortRows, type TableSort } from "@/shared/ui-kit";
import {
  HISTORY_DEFAULT_SORT,
  HISTORY_SORT_ACCESSORS,
  HISTORY_SORT_FIRST,
  REPORT_DEFAULT_SORT,
  REPORT_SORT_ACCESSORS,
  REPORT_SORT_COLUMNS,
  REPORT_SORT_FIRST,
  REVIEW_ORDER,
  SUBMISSION_ORDER,
  allSubmitted,
  buildEnterpriseProfiles,
  buildMonthEntry,
  buildReportRows,
  cameraSummary,
  filterReportRows,
  historyMonths,
  historyPageOf,
  historyYears,
  indexReports,
  missingNote,
  pageHolding,
  pendingNote,
  reviewersByReport,
  summarizeYear,
  type HistorySortKey,
  type ReportSortKey,
} from "../../../../../src/features/admin-reports/model/enterpriseReports";
import { periodLabel, type MonthKey } from "../../../../../src/features/admin-reports/model/reportMonths";

// Today is Tuesday, Nov 24, 2026: October reports were due Nov 10, November reports are due Dec 10.
const today = new Date(2026, 10, 24, 9, 0);

function enterprise(id: string, name: string): ReportEnterprise {
  return { id, name, category: "Public Market", barangay: "Poblacion", complianceOwner: "Operator" };
}

function report(enterpriseId: string, month: string, year: number, overrides: Partial<IntakeReport> = {}): IntakeReport {
  return {
    id: `${enterpriseId}-${month}-${year}`,
    enterpriseId,
    enterprise: enterpriseId,
    category: "Public Market",
    attraction: { code: "411", typeCode: "4", type: "Sports and Recreational Facilities", category: "Parks", portfolioCategory: "Leisure and Entertainment Tourism", ntdpCode: "TD409" },
    barangay: "Poblacion",
    month,
    period: `${month} ${year}`,
    submitted: "",
    submittedAt: `${year}-${String(["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"].indexOf(month) + 2).padStart(2, "0")}-03T09:00:00`,
    status: "Pending Review",
    code: `RPT-${enterpriseId}-${month}`,
    metrics: { entry: null, exit: null, unique: 10, peak: null },
    ...overrides,
  };
}

function account(enterpriseId: string, createdAt: string, overrides: Partial<AccountSummary> = {}): AccountSummary {
  return {
    id: `account-${enterpriseId}`,
    email: `${enterpriseId}@example.test`,
    phone: "0917 555 0101",
    firstName: "Edwin",
    lastName: "Ramos",
    enterpriseName: enterpriseId,
    category: "Public Market",
    managerName: "Edwin Ramos",
    barangay: "Poblacion",
    address: null,
    latitude: null,
    longitude: null,
    locationUpdatedAt: null,
    enterpriseId,
    gatewayStatus: null,
    buildingCapacity: 100,
    displayName: enterpriseId,
    role: "enterprise",
    title: "Enterprise",
    status: "active",
    isActivated: true,
    isProtectedDefault: false,
    profileChangeRequests: [],
    createdAt,
    lastLoginAt: null,
    ...overrides,
  };
}

function mapEntry(id: string, configured: number, healthy: number): MapEnterprise {
  return {
    id,
    name: id,
    barangay: "Poblacion",
    category: "Public Market",
    fullAddress: "",
    lat: 0,
    lng: 0,
    totalLiveOccupancy: null,
    estimatedUniqueCount: null,
    monitoringStatus: "Fully Monitoring",
    occupancyStatus: "Normal",
    cameraMonitoring: { status: "running", configuredCameraCount: configured, activeCameraCount: healthy, healthyCameraCount: healthy, startingCameraCount: 0, stoppedCameraCount: 0, errorCameraCount: 0 },
  };
}

const october: MonthKey = { year: 2026, monthIndex: 9 };

describe("cameraSummary", () => {
  it("says how many cameras are monitoring out of all set up", () => {
    expect(cameraSummary(mapEntry("a", 6, 6))).toBe("6/6");
    expect(cameraSummary(mapEntry("a", 6, 4))).toBe("4/6");
    expect(cameraSummary(mapEntry("a", 2, 0))).toBe("0/2");
    expect(cameraSummary(mapEntry("a", 0, 0))).toBe("None set up");
    expect(cameraSummary(undefined)).toBeNull();
  });
});

describe("buildEnterpriseProfiles", () => {
  it("joins contact, registration and camera details by enterprise ID", () => {
    const [profile] = buildEnterpriseProfiles([enterprise("market", "Public Market")], [account("market", "2025-01-15T08:00:00")], [mapEntry("market", 6, 6)], []);
    expect(profile).toMatchObject({ contactPerson: "Edwin Ramos", email: "market@example.test", phone: "0917 555 0101", cameras: "6/6", firstMonth: { year: 2025, monthIndex: 0 } });
    expect(profile.registeredAt?.getFullYear()).toBe(2025);
  });

  it("starts the history at an earlier month the enterprise already reported", () => {
    const [profile] = buildEnterpriseProfiles([enterprise("market", "Public Market")], [account("market", "2026-06-01T08:00:00")], [], [report("market", "March", 2026)]);
    expect(profile.firstMonth).toEqual({ year: 2026, monthIndex: 2 });
  });

  it("leaves details empty when the account and map entries are missing", () => {
    const [profile] = buildEnterpriseProfiles([enterprise("market", "Public Market")], [], [], []);
    expect(profile).toMatchObject({ contactPerson: null, email: null, phone: null, cameras: null, registeredAt: null, firstMonth: null });
  });
});

describe("buildReportRows", () => {
  const profiles = buildEnterpriseProfiles(
    [enterprise("sent", "Bayside Park"), enterprise("late", "Aplaya Resort"), enterprise("new", "Newly Registered"), enterprise("old", "Cuyab Museum")],
    [account("sent", "2025-01-01T08:00:00"), account("late", "2025-01-01T08:00:00"), account("new", "2026-11-02T08:00:00"), account("old", "2025-01-01T08:00:00")],
    [],
    [],
  );
  const reports = indexReports([
    report("sent", "October", 2026, { status: "Ready to Consolidate" }),
    report("old", "September", 2026),
  ]);
  const reviewers = reviewersByReport(
    [{ id: "log-1", timestamp: "2026-11-12T10:00:00", group: "Reports", severity: "Success", actor: "Maria Santos", actorRole: "LGU Staff", action: "Report Ready to Consolidate", target: "Bayside Park", summary: "", sourceId: "sent-October-2026" }],
    [],
  );

  it("leaves out enterprises registered after the month and sorts Missing, Pending, Submitted", () => {
    const rows = buildReportRows(profiles, reports, reviewers, october, today);
    expect(rows.map((row) => [row.enterprise.name, row.entry.submission])).toEqual([
      ["Aplaya Resort", "Missing"],
      ["Cuyab Museum", "Missing"],
      ["Bayside Park", "Submitted"],
    ]);
    expect(rows[2].entry).toMatchObject({ reportCode: "RPT-sent-October", review: "Accepted", reviewedBy: "Maria Santos" });
    expect(rows[0].entry.submissionNote).toBe("14 days overdue");
  });

  it("shows this month's enterprises as Pending before the due date", () => {
    const rows = buildReportRows(profiles, reports, reviewers, { year: 2026, monthIndex: 10 }, today);
    expect(rows).toHaveLength(4);
    expect(rows.every((row) => row.entry.submission === "Pending")).toBe(true);
    expect(rows[0].entry.submissionNote).toBe("Due Dec 10");
  });

  it("sorts by the date sent, first sent first, once every enterprise has sent its report", () => {
    const sentAll = indexReports([
      report("sent", "September", 2026, { submittedAt: "2026-10-07T09:00:00" }),
      report("late", "September", 2026, { submittedAt: "2026-10-09T09:00:00" }),
      report("old", "September", 2026, { submittedAt: "2026-10-02T09:00:00" }),
    ]);
    const september: MonthKey = { year: 2026, monthIndex: 8 };
    const rows = buildReportRows(profiles, sentAll, reviewers, september, today);
    expect(allSubmitted(rows)).toBe(true);
    expect(rows.map((row) => row.enterprise.name)).toEqual(["Cuyab Museum", "Bayside Park", "Aplaya Resort"]);
  });

  it("keeps the status and name order while any report is still out", () => {
    const rows = buildReportRows(profiles, reports, reviewers, october, today);
    expect(allSubmitted(rows)).toBe(false);
    expect(allSubmitted([])).toBe(false);
  });

  it("filters by search, enterprise and submission status", () => {
    const rows = buildReportRows(profiles, reports, reviewers, october, today);
    expect(filterReportRows(rows, { query: "maria", enterpriseId: "all", submission: "all" }).map((row) => row.enterprise.id)).toEqual(["sent"]);
    expect(filterReportRows(rows, { query: "rpt-sent", enterpriseId: "all", submission: "all" })).toHaveLength(1);
    expect(filterReportRows(rows, { query: "", enterpriseId: "late", submission: "all" }).map((row) => row.enterprise.id)).toEqual(["late"]);
    expect(filterReportRows(rows, { query: "", enterpriseId: "all", submission: "Missing" })).toHaveLength(2);
    expect(filterReportRows(rows, { query: "", enterpriseId: "all", submission: "Pending" })).toHaveLength(0);
  });
});

describe("reviewersByReport", () => {
  const finalReport = { id: "FR-2026-10", generatedOn: "2026-11-20", preparedBy: "Jose Cruz", sources: [{ id: "r1" }, { id: "r2" }] } as unknown as FinalReport;
  const log = (sourceId: string, actor: string, action: string, timestamp: string): SystemLog => ({
    id: `${sourceId}-${timestamp}`,
    timestamp,
    group: "Reports",
    severity: "Success",
    actor,
    actorRole: "LGU Staff",
    action,
    target: "",
    summary: "",
    sourceId,
  });

  it("prefers the latest logged review decision over the city summary's preparer", () => {
    const reviewers = reviewersByReport(
      [log("r1", "Ana Reyes", "Report Ready to Consolidate", "2026-11-11T09:00:00"), log("r1", "Maria Santos", "Report Consolidated", "2026-11-14T09:00:00"), log("r3", "Ana Reyes", "Submit Enterprise Report", "2026-11-02T09:00:00")],
      [finalReport],
    );
    expect(reviewers.get("r1")).toBe("Maria Santos");
    expect(reviewers.get("r2")).toBe("Jose Cruz");
    expect(reviewers.has("r3")).toBe(false);
  });
});

describe("report history", () => {
  const profile = { firstMonth: { year: 2025, monthIndex: 3 } };

  it("lists the years since registration, newest first", () => {
    expect(historyYears(profile, today)).toEqual([2026, 2025]);
    expect(historyYears({ firstMonth: null }, today)).toEqual([2026]);
  });

  it("lists a year's months from registration to this month, newest first", () => {
    expect(historyMonths(profile, 2025, today).map(periodLabel)).toEqual(["December 2025", "November 2025", "October 2025", "September 2025", "August 2025", "July 2025", "June 2025", "May 2025", "April 2025"]);
    const thisYear = historyMonths(profile, 2026, today);
    expect(thisYear).toHaveLength(11);
    expect(periodLabel(thisYear[0])).toBe("November 2026");
  });

  it("summarizes a year with submitted, pending and missing months", () => {
    const reports = indexReports(["January", "February", "March", "April", "May", "June", "August", "September", "October"].map((month) => report("market", month, 2026)));
    const entries = historyMonths({ firstMonth: { year: 2025, monthIndex: 0 } }, 2026, today).map((month) => buildMonthEntry("market", month, reports, new Map(), today));
    const summary = summarizeYear(2026, entries);
    expect(summary.submitted).toBe(9);
    expect(summary.due).toBe(10);
    expect(pendingNote(summary)).toBe("November, due Dec 10");
    expect(missingNote(summary)).toBe("July");
    const empty = summarizeYear(2025, []);
    expect(pendingNote(empty)).toBe("None in 2025");
    expect(missingNote(empty)).toBe("None in 2025");
  });

  it("opens on the page of five months that holds the opened month", () => {
    const entries = historyMonths(profile, 2026, today).map((month) => buildMonthEntry("market", month, new Map(), new Map(), today));
    // November to July on page 1, June to February on page 2, January on page 3.
    expect(historyPageOf(entries, "2026-10")).toBe(1);
    expect(historyPageOf(entries, "2026-06")).toBe(2);
    expect(historyPageOf(entries, "2026-04")).toBe(2);
    expect(historyPageOf(entries, "2026-01")).toBe(3);
    expect(historyPageOf(entries, "2025-12")).toBe(1);
    expect(historyPageOf(entries, null)).toBe(1);
  });
});

describe("pageHolding", () => {
  it("finds the 1-based page of a row by its place in the sorted list", () => {
    expect(pageHolding(0)).toBe(1);
    expect(pageHolding(4)).toBe(1);
    expect(pageHolding(5)).toBe(2);
    expect(pageHolding(11)).toBe(3);
    expect(pageHolding(-1)).toBe(1);
    expect(pageHolding(9, 10)).toBe(1);
  });
});

describe("report list sorting", () => {
  const profiles = buildEnterpriseProfiles(
    [enterprise("bay", "Bayside Park"), enterprise("aplaya", "Aplaya Resort"), enterprise("cuyab", "Cuyab Museum"), enterprise("dalig", "Dalig Falls"), enterprise("ebony", "Ebony Gardens")],
    ["bay", "aplaya", "cuyab", "dalig", "ebony"].map((id) => account(id, "2025-01-01T08:00:00")),
    [],
    [],
  );
  const reports = indexReports([
    report("bay", "October", 2026, { submittedAt: "2026-11-03T09:00:00", status: "Consolidated" }),
    report("cuyab", "October", 2026, { submittedAt: "2026-11-12T09:00:00", status: "Pending Review" }),
    report("ebony", "October", 2026, { submittedAt: "2026-11-07T09:00:00", status: "Ready to Consolidate" }),
  ]);
  const reviewers = new Map([
    ["bay-October-2026", "Maria Santos"],
    ["ebony-October-2026", "Ana Reyes"],
  ]);
  const rows = buildReportRows(profiles, reports, reviewers, october, today);
  const names = (sort: TableSort<ReportSortKey>) => sortRows(rows, REPORT_SORT_ACCESSORS, sort).map((row) => row.enterprise.name);

  it("opens in the list's own order: by submission, Missing first, then by name", () => {
    const defaultOrder = rows.map((row) => row.enterprise.name);
    expect(defaultOrder).toEqual(["Aplaya Resort", "Dalig Falls", "Bayside Park", "Cuyab Museum", "Ebony Gardens"]);
    expect(names(REPORT_DEFAULT_SORT)).toEqual(defaultOrder);
  });

  it("keeps arrival order as the opening order once every enterprise has sent", () => {
    const sentAll = indexReports(
      ["bay", "aplaya", "cuyab", "dalig", "ebony"].map((id, index) => report(id, "September", 2026, { submittedAt: `2026-10-0${9 - index}T09:00:00` })),
    );
    const september = buildReportRows(profiles, sentAll, new Map(), { year: 2026, monthIndex: 8 }, today);
    expect(allSubmitted(september)).toBe(true);
    const arrival = september.map((row) => row.enterprise.name);
    expect(arrival).toEqual(["Ebony Gardens", "Dalig Falls", "Cuyab Museum", "Aplaya Resort", "Bayside Park"]);
    expect(sortRows(september, REPORT_SORT_ACCESSORS, REPORT_DEFAULT_SORT).map((row) => row.enterprise.name)).toEqual(arrival);
  });

  it("sorts by name, newest sent first with unsent reports last, and statuses in their own order", () => {
    expect(names({ key: "enterprise", direction: "descending" })).toEqual(["Ebony Gardens", "Dalig Falls", "Cuyab Museum", "Bayside Park", "Aplaya Resort"]);
    expect(REPORT_SORT_FIRST).toEqual({ sent: "descending" });
    expect(names({ key: "sent", direction: "descending" })).toEqual(["Cuyab Museum", "Ebony Gardens", "Bayside Park", "Aplaya Resort", "Dalig Falls"]);
    expect(names({ key: "sent", direction: "ascending" })).toEqual(["Bayside Park", "Ebony Gardens", "Cuyab Museum", "Aplaya Resort", "Dalig Falls"]);
    expect(names({ key: "submission", direction: "descending" })).toEqual(["Bayside Park", "Cuyab Museum", "Ebony Gardens", "Aplaya Resort", "Dalig Falls"]);
    // Waiting, Reviewing, Accepted, Consolidated: the order a report moves through review.
    expect(names({ key: "review", direction: "ascending" })).toEqual(["Aplaya Resort", "Dalig Falls", "Cuyab Museum", "Ebony Gardens", "Bayside Park"]);
    // Reports nobody has reviewed stay last both ways.
    expect(names({ key: "reviewer", direction: "ascending" })).toEqual(["Ebony Gardens", "Bayside Park", "Aplaya Resort", "Dalig Falls", "Cuyab Museum"]);
    expect(names({ key: "reviewer", direction: "descending" })).toEqual(["Bayside Park", "Ebony Gardens", "Aplaya Resort", "Dalig Falls", "Cuyab Museum"]);
  });

  it("orders statuses by the product's order, not A to Z", () => {
    expect(Object.entries(SUBMISSION_ORDER).sort((left, right) => left[1] - right[1]).map(([status]) => status)).toEqual(["Missing", "Pending", "Submitted"]);
    expect(Object.entries(REVIEW_ORDER).sort((left, right) => left[1] - right[1]).map(([status]) => status)).toEqual(["Waiting", "Reviewing", "Accepted", "Consolidated"]);
    expect(REPORT_SORT_COLUMNS.map(([, label]) => label)).toEqual(["Enterprise", "Sent on", "Submission", "Staff review", "Reviewed by"]);
  });

  it("sorts the whole filtered list before taking a page", () => {
    const newest = sortRows(rows, REPORT_SORT_ACCESSORS, { key: "sent", direction: "descending" });
    expect(pageOf(newest, 1, 2).rows.map((row) => row.enterprise.name)).toEqual(["Cuyab Museum", "Ebony Gardens"]);
    expect(pageOf(newest, 3, 2).rows.map((row) => row.enterprise.name)).toEqual(["Dalig Falls"]);
  });
});

describe("report history sorting", () => {
  const reports = indexReports([
    report("market", "August", 2026, { submittedAt: "2026-09-04T09:00:00", status: "Consolidated", code: "RPT-2026-08-001" }),
    report("market", "September", 2026, { submittedAt: "2026-10-12T09:00:00", status: "Pending Review", code: "RPT-2026-09-001" }),
    report("market", "October", 2026, { submittedAt: "2026-11-02T09:00:00", status: "Ready to Consolidate", code: "RPT-2026-10-001" }),
  ]);
  const entries = historyMonths({ firstMonth: { year: 2026, monthIndex: 6 } }, 2026, today).map((month) =>
    buildMonthEntry("market", month, reports, new Map([["market-October-2026", "Maria Santos"]]), today),
  );
  const periods = (sort: TableSort<HistorySortKey>) => sortRows(entries, HISTORY_SORT_ACCESSORS, sort).map((entry) => entry.period);

  it("opens newest month first, the order the months arrive in", () => {
    expect(entries.map((entry) => entry.period)).toEqual(["November 2026", "October 2026", "September 2026", "August 2026", "July 2026"]);
    expect(periods(HISTORY_DEFAULT_SORT)).toEqual(entries.map((entry) => entry.period));
    expect(periods({ key: "period", direction: "ascending" })).toEqual(["July 2026", "August 2026", "September 2026", "October 2026", "November 2026"]);
  });

  it("starts dates newest first and keeps months without a report last", () => {
    expect(HISTORY_SORT_FIRST).toEqual({ period: "descending", sent: "descending" });
    expect(periods({ key: "sent", direction: "descending" })).toEqual(["October 2026", "September 2026", "August 2026", "November 2026", "July 2026"]);
    expect(periods({ key: "reportCode", direction: "ascending" })).toEqual(["August 2026", "September 2026", "October 2026", "November 2026", "July 2026"]);
    expect(periods({ key: "reviewer", direction: "descending" })).toEqual(["October 2026", "November 2026", "September 2026", "August 2026", "July 2026"]);
  });

  it("sorts submission and review by their status order", () => {
    // Missing (July), Pending (November), then the submitted months newest first.
    expect(periods({ key: "submission", direction: "ascending" })).toEqual(["July 2026", "November 2026", "October 2026", "September 2026", "August 2026"]);
    expect(periods({ key: "review", direction: "descending" })).toEqual(["August 2026", "October 2026", "September 2026", "November 2026", "July 2026"]);
  });
});
