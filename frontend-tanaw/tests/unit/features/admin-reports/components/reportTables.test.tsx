import { renderToStaticMarkup } from "react-dom/server";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it } from "vitest";
import { pageOf, sortRows } from "@/shared/ui-kit";
import { EnterpriseReportDetail } from "../../../../../src/features/admin-reports/components/EnterpriseReportDetail";
import { EnterpriseReportList } from "../../../../../src/features/admin-reports/components/EnterpriseReportList";
import { ReportHistory } from "../../../../../src/features/admin-reports/components/ReportHistory";
import {
  HISTORY_DEFAULT_SORT,
  HISTORY_SORT_ACCESSORS,
  REPORT_DEFAULT_SORT,
  buildMonthEntry,
  buildReportRows,
  historyMonths,
  indexReports,
  summarizeYear,
  type EnterpriseReportProfile,
} from "../../../../../src/features/admin-reports/model/enterpriseReports";

// Today is Tuesday, Nov 24, 2026: October reports were due Nov 10.
const today = new Date(2026, 10, 24, 9, 0);

function profile(id: string, name: string): EnterpriseReportProfile {
  return {
    id,
    name,
    barangay: "Poblacion",
    category: "Park",
    contactPerson: null,
    email: null,
    phone: null,
    cameras: null,
    registeredAt: new Date(2026, 0, 5),
    firstMonth: { year: 2026, monthIndex: 0 },
  };
}

const count = (markup: string, text: string) => markup.split(text).length - 1;

describe("enterprise report list", () => {
  const rows = buildReportRows([profile("bay", "Bayside Park"), profile("aplaya", "Aplaya Resort")], indexReports([]), new Map(), { year: 2026, monthIndex: 9 }, today);

  it("labels the column headings as sort buttons that say the current order", () => {
    const markup = renderToStaticMarkup(<EnterpriseReportList rows={rows} sort={REPORT_DEFAULT_SORT} onSort={() => undefined} onOpen={() => undefined} />);
    expect(markup).toContain('role="group" aria-label="Sort enterprise reports"');
    // Five sortable headings and two row buttons; the chevron column has no heading button.
    expect(count(markup, "<button")).toBe(7);
    expect(count(markup, "data-enterprise-id=")).toBe(2);
    expect(markup).toContain('aria-label="Submission, sorted ascending"');
    expect(count(markup, "sorted ")).toBe(1);
  });
});

describe("report history", () => {
  const months = historyMonths({ firstMonth: { year: 2026, monthIndex: 0 } }, 2026, today);
  const entries = months.map((month) => buildMonthEntry("bay", month, indexReports([]), new Map(), today));

  it("shows five months a page with the page controls and sortable headings", () => {
    const page = pageOf(sortRows(entries, HISTORY_SORT_ACCESSORS, HISTORY_DEFAULT_SORT), 1);
    const markup = renderToStaticMarkup(
      <ReportHistory
        year={2026}
        summary={summarizeYear(2026, entries)}
        page={page}
        sort={HISTORY_DEFAULT_SORT}
        onSort={() => undefined}
        onPageChange={() => undefined}
        expandedKey={null}
        enterpriseName="Bayside Park"
        logs={[]}
        finalReports={[]}
        onToggleMonth={() => undefined}
      />,
    );
    expect(count(markup, "data-month=")).toBe(5);
    expect(markup).toContain('data-month="2026-11"');
    expect(markup).not.toContain('data-month="2026-06"');
    expect(markup).toContain('role="group" aria-label="Sort report months"');
    expect(markup).toContain('aria-label="Period, sorted descending"');
    expect(markup).toContain("Showing 1–5 of 11 months");
    expect(markup).toContain("Page 1 of 3");
    expect(markup).not.toContain("Show all");
  });

  it("opens on the page that holds the month it was opened on", () => {
    const markup = renderToStaticMarkup(
      <MemoryRouter>
        <EnterpriseReportDetail
          profile={profile("bay", "Bayside Park")}
          viewedMonth={{ year: 2026, monthIndex: 3 }}
          reportIndex={indexReports([])}
          reviewers={new Map()}
          logs={[]}
          finalReports={[]}
          today={today}
          backTo="/admin/reports"
        />
      </MemoryRouter>,
    );
    // November to July are page 1; June to February page 2, with April open.
    expect(markup).toContain("Showing 6–10 of 11 months");
    expect(markup).toContain('data-month="2026-04" class="tanaw-er-month-item" data-open="true"');
    expect(markup).not.toContain('data-month="2026-11"');
  });
});
