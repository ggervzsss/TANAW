import { describe, expect, it } from "vitest";
import {
  ANNUAL_FIRST_DIRECTIONS,
  ANNUAL_REPORT_SORT,
  annualReportRows,
  consolidatedReportYears,
  DEFAULT_ANNUAL_SORT,
  DEFAULT_MONTHLY_SORT,
  defaultConsolidatedYear,
  draftMonthsNote,
  draftReportSummary,
  enterpriseCoverage,
  finalReportStatus,
  formatGeneratedOn,
  MONTHLY_FIRST_DIRECTIONS,
  MONTHLY_REPORT_SORT,
  monthlyReportsForYear,
  parseConsolidatedTab,
  type AnnualSortKey,
  type MonthlySortKey,
} from "@/features/reports/model/consolidatedReports";
import type { FinalReport } from "@/shared/types";
import { sortRows, type TableSort } from "@/shared/ui-kit/lib/tableView";

function finalReport(id: string, period: string, status: FinalReport["status"] = "Finalized", generatedOn = "2026-10-09", unique = 100): FinalReport {
  return {
    id,
    period,
    status,
    generatedOn,
    title: "Citywide Tourism Aggregation",
    preparedBy: "Staff",
    preparedRole: "Staff Processing Division",
    enterpriseCount: 1,
    enterpriseTotal: 1,
    generatedAt: "2026-10-09T08:00:00+08:00",
    updatedAt: "2026-10-09T08:00:00+08:00",
    totalEntry: null,
    totalExit: null,
    totalUnique: unique,
    sources: [{ id: `${id}-source`, enterpriseProfileId: "park", attractionCode: "411", enterprise: "Park", code: "RPT", unique, entry: null, exit: null }],
  };
}

describe("monthly consolidated reports", () => {
  const reports = [
    finalReport("SEP", "September 2026"),
    finalReport("OCT-OLD", "October 2026", "Archived", "2026-11-05"),
    finalReport("OCT", "October 2026", "Draft", "2026-11-12"),
    finalReport("DEC-25", "December 2025", "Finalized", "2026-01-12"),
  ];

  it("lists one year, latest month first and a month's newer report first", () => {
    expect(monthlyReportsForYear(reports, 2026).map((report) => report.id)).toEqual(["OCT", "OCT-OLD", "SEP"]);
    expect(monthlyReportsForYear(reports, 2024)).toEqual([]);
  });

  it("offers every year with a report and the current year, and opens on the newest", () => {
    expect(consolidatedReportYears(reports, 2027)).toEqual([2027, 2026, 2025]);
    expect(defaultConsolidatedYear(reports, 2027)).toBe(2026);
    expect(defaultConsolidatedYear([], 2027)).toBe(2027);
  });

  it("shows finalized reports as Consolidated and keeps the other stored statuses honest", () => {
    expect(finalReportStatus("Finalized")).toEqual({ label: "Consolidated", tone: "consolidated" });
    expect(finalReportStatus("Draft")).toEqual({ label: "Draft", tone: "waiting" });
    expect(finalReportStatus("Archived").label).toBe("Archived");
  });

  it("says what an open draft includes and when it last changed", () => {
    expect(draftReportSummary({ enterpriseCount: 8, enterpriseTotal: 11, updatedAt: "2026-11-28T09:30:00+08:00", generatedOn: "2026-11-20" })).toBe(
      "This draft includes 8 of 11 enterprises and was last updated Nov 28, 2026. It is updated from Reports as the remaining reports are accepted, and becomes final once every enterprise's report is in.",
    );
  });

  it("formats coverage and dates", () => {
    expect(enterpriseCoverage(11, 12)).toBe("11 of 12");
    expect(enterpriseCoverage(11, 9)).toBe("11");
    expect(enterpriseCoverage(3, null)).toBe("3");
    expect(formatGeneratedOn("2026-10-09")).toBe("Oct 9, 2026");
    expect(parseConsolidatedTab("annual")).toBe("annual");
    expect(parseConsolidatedTab("other")).toBe("monthly");
  });
});

describe("annual consolidated reports", () => {
  it("adds up each year's finalized months and is complete at 12", () => {
    const year2025 = Array.from({ length: 12 }, (_, index) => finalReport(`M${index}`, `${["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"][index]} 2025`, "Finalized", "2026-01-01", 10));
    const rows = annualReportRows([...year2025, finalReport("SEP", "September 2026", "Finalized", "2026-10-09", 70), finalReport("OCT", "October 2026", "Draft", "2026-11-09", 50)]);
    expect(rows).toEqual([
      { year: 2026, monthsIncluded: 1, draftMonths: 1, visitors: 70, complete: false },
      { year: 2025, monthsIncluded: 12, draftMonths: 0, visitors: 120, complete: true },
    ]);
    expect(draftMonthsNote(1)).toBe("1 draft not counted");
    expect(draftMonthsNote(2)).toBe("2 drafts not counted");
    expect(draftMonthsNote(0)).toBeNull();
  });
});

describe("sorting the consolidated report tables", () => {
  const reports = [
    finalReport("CON-SEP", "September 2026", "Finalized", "2026-10-09", 300),
    finalReport("CON-OCT-OLD", "October 2026", "Archived", "2026-11-05", 120),
    finalReport("CON-OCT", "October 2026", "Draft", "2026-11-12", 120),
    finalReport("CON-JUL", "July 2026", "Finalized", "2026-08-10", 90),
    { ...finalReport("CON-AUG", "August 2026", "Finalized", "2026-09-10", 50), enterpriseCount: 3 },
  ];
  const monthly = monthlyReportsForYear(reports, 2026);
  const ids = (sort: TableSort<MonthlySortKey>) => sortRows(monthly, MONTHLY_REPORT_SORT, sort).map((report) => report.id);

  it("opens latest month first, keeping a month's newer report first", () => {
    expect(DEFAULT_MONTHLY_SORT).toEqual({ key: "month", direction: "descending" });
    expect(ids(DEFAULT_MONTHLY_SORT)).toEqual(monthly.map((report) => report.id));
    expect(ids(DEFAULT_MONTHLY_SORT)).toEqual(["CON-OCT", "CON-OCT-OLD", "CON-SEP", "CON-AUG", "CON-JUL"]);
    expect(ids({ key: "month", direction: "ascending" })).toEqual(["CON-JUL", "CON-AUG", "CON-SEP", "CON-OCT", "CON-OCT-OLD"]);
  });

  it("starts months and generation dates newest first", () => {
    expect(MONTHLY_FIRST_DIRECTIONS).toEqual({ month: "descending", generated: "descending" });
    expect(ids({ key: "generated", direction: "descending" })).toEqual(["CON-OCT", "CON-OCT-OLD", "CON-SEP", "CON-AUG", "CON-JUL"]);
  });

  it("sorts counts by size, ties in the default order, and statuses Draft, Consolidated, then Archived", () => {
    expect(ids({ key: "visitors", direction: "ascending" })).toEqual(["CON-AUG", "CON-JUL", "CON-OCT", "CON-OCT-OLD", "CON-SEP"]);
    expect(ids({ key: "visitors", direction: "descending" })).toEqual(["CON-SEP", "CON-OCT", "CON-OCT-OLD", "CON-JUL", "CON-AUG"]);
    expect(ids({ key: "enterprises", direction: "descending" })[0]).toBe("CON-AUG");
    expect(ids({ key: "status", direction: "ascending" })).toEqual(["CON-OCT", "CON-SEP", "CON-AUG", "CON-JUL", "CON-OCT-OLD"]);
    expect(ids({ key: "report", direction: "ascending" })).toEqual(["CON-AUG", "CON-JUL", "CON-OCT", "CON-OCT-OLD", "CON-SEP"]);
  });

  it("opens the annual table newest year first and sorts its counts and status", () => {
    const year2025 = Array.from({ length: 12 }, (_, index) => finalReport(`M${index}`, `${["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"][index]} 2025`, "Finalized", "2026-01-01", 10));
    const rows = annualReportRows([...year2025, ...reports]);
    const years = (sort: TableSort<AnnualSortKey>) => sortRows(rows, ANNUAL_REPORT_SORT, sort).map((row) => row.year);
    expect(DEFAULT_ANNUAL_SORT).toEqual({ key: "year", direction: "descending" });
    expect(ANNUAL_FIRST_DIRECTIONS).toEqual({ year: "descending" });
    expect(years(DEFAULT_ANNUAL_SORT)).toEqual(rows.map((row) => row.year));
    expect(years(DEFAULT_ANNUAL_SORT)).toEqual([2026, 2025]);
    expect(years({ key: "months", direction: "descending" })).toEqual([2025, 2026]);
    expect(years({ key: "visitors", direction: "ascending" })).toEqual([2025, 2026]);
    // Waiting (a year still filling up) before Consolidated.
    expect(years({ key: "status", direction: "ascending" })).toEqual([2026, 2025]);
  });
});
