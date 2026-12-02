import { describe, expect, it } from "vitest";
import type { IntakeReport } from "@/shared/types";
import { buildMonthEntry, earliestReportMonth, indexReports, mergeMonthReports, reviewerPending } from "../../../../../src/features/admin-reports/model/enterpriseReports";
import type { MonthKey } from "../../../../../src/features/admin-reports/model/reportMonths";

const today = new Date(2026, 10, 24, 9, 0);
const october: MonthKey = { year: 2026, monthIndex: 9 };

function report(id: string, month: string, year: number, overrides: Partial<IntakeReport> = {}): IntakeReport {
  return {
    id,
    enterpriseId: "ENT-1",
    enterprise: "ENT-1",
    category: "Public Market",
    attraction: { code: "411", typeCode: "4", type: "Sports and Recreational Facilities", category: "Parks", portfolioCategory: "Leisure and Entertainment Tourism", ntdpCode: "TD409" },
    barangay: "Poblacion",
    month,
    period: `${month} ${year}`,
    submitted: "",
    submittedAt: `${year}-11-03T09:00:00`,
    status: "Pending Review",
    code: `RPT-${id}`,
    metrics: { entry: null, exit: null, unique: 10, peak: null },
    ...overrides,
  };
}

describe("the viewed month's reports and every other month", () => {
  it("reads the viewed month from its own list, before every report arrives", () => {
    const monthReports = [report("oct", "October", 2026)];
    expect(mergeMonthReports(undefined, monthReports, october)).toEqual(monthReports);
  });

  it("takes the viewed month only from its own list, and other months from the list of all reports", () => {
    const stale = report("oct", "October", 2026, { status: "Pending Review" });
    const fresh = report("oct", "October", 2026, { status: "Ready to Consolidate" });
    const september = report("sep", "September", 2026);
    const merged = mergeMonthReports([stale, september], [fresh], october);
    expect(merged).toEqual([fresh, september]);
    expect(indexReports(merged).get("ENT-1|2026-10")?.status).toBe("Ready to Consolidate");
  });

  it("keeps a report the capped list left out of the viewed month", () => {
    const monthOnly = report("oct-late", "October", 2026);
    expect(mergeMonthReports([report("sep", "September", 2026)], [monthOnly], october).map((item) => item.id)).toEqual(["oct-late", "sep"]);
  });
});

describe("the month picker's first month", () => {
  it("is the earliest month that has reports", () => {
    expect(earliestReportMonth([{ month: "2026-10" }, { month: "2025-03" }, { month: "2026-01" }])).toEqual({ year: 2025, monthIndex: 2 });
  });

  it("is unknown without months, and skips months it cannot read", () => {
    expect(earliestReportMonth([])).toBeNull();
    expect(earliestReportMonth([{ month: "soon" }, { month: "2026-04" }])).toEqual({ year: 2026, monthIndex: 3 });
  });
});

describe("a reviewer that is still loading", () => {
  const index = indexReports([report("oct", "October", 2026)]);
  const sent = buildMonthEntry("ENT-1", october, index, new Map(), today);
  const reviewed = buildMonthEntry("ENT-1", october, index, new Map([["oct", "Maria Santos"]]), today);
  const notSent = buildMonthEntry("ENT-2", october, index, new Map(), today);

  it("waits only for a sent report with no reviewer known yet", () => {
    expect(reviewerPending(sent, true)).toBe(true);
    expect(reviewerPending(reviewed, true)).toBe(false);
    expect(reviewerPending(notSent, true)).toBe(false);
  });

  it("stops waiting once the activity log and city summaries are in", () => {
    expect(reviewerPending(sent, false)).toBe(false);
  });
});
