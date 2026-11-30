import { describe, expect, it } from "vitest";
import {
  formatReportingPeriodChoice,
  formatReportingPeriodLabel,
  matchesReportingPeriodChoice,
  reportingMonthBounds,
  reportingMonthOf,
} from "../../../../../../src/features/reports/utils/reporting-period";

describe("reporting-period display", () => {
  it("preserves the canonical month and year label", () => {
    expect(formatReportingPeriodLabel("June 2026")).toBe("June 2026");
  });

  it("does not adapt noncanonical date-range labels", () => {
    expect(formatReportingPeriodLabel("Jun 1 - Jun 30, 2026")).toBe("Jun 1 - Jun 30, 2026");
  });

  it("preserves unrecognized period labels", () => {
    expect(formatReportingPeriodLabel("Current Period")).toBe("Current Period");
  });
});

describe("reporting period choices", () => {
  it("matches a month, a whole year or every period", () => {
    expect(matchesReportingPeriodChoice("June 2026", { kind: "month", year: 2026, monthIndex: 5 })).toBe(true);
    expect(matchesReportingPeriodChoice("July 2026", { kind: "month", year: 2026, monthIndex: 5 })).toBe(false);
    expect(matchesReportingPeriodChoice("June 2025", { kind: "month", year: 2026, monthIndex: 5 })).toBe(false);
    expect(matchesReportingPeriodChoice("March 2026", { kind: "year", year: 2026 })).toBe(true);
    expect(matchesReportingPeriodChoice("December 2025", { kind: "year", year: 2026 })).toBe(false);
    expect(matchesReportingPeriodChoice("Current Period", { kind: "year", year: 2026 })).toBe(false);
    expect(matchesReportingPeriodChoice("Current Period", { kind: "all" })).toBe(true);
  });

  it("labels each choice in sentence case", () => {
    expect(formatReportingPeriodChoice({ kind: "month", year: 2025, monthIndex: 9 }, 2026)).toBe("October 2025");
    expect(formatReportingPeriodChoice({ kind: "year", year: 2026 }, 2026)).toBe("This year (2026)");
    expect(formatReportingPeriodChoice({ kind: "year", year: 2025 }, 2026)).toBe("All of 2025");
    expect(formatReportingPeriodChoice({ kind: "all" }, 2026)).toBe("All periods");
  });

  it("finds the earliest and latest months among the periods", () => {
    expect(reportingMonthBounds(["July 2026", "June 2025", "Current Period", "December 2025"])).toEqual({ first: { year: 2025, monthIndex: 5 }, last: { year: 2026, monthIndex: 6 } });
    expect(reportingMonthBounds(["Current Period"])).toBeNull();
    expect(reportingMonthOf("June 2026")).toEqual({ year: 2026, monthIndex: 5 });
  });
});
