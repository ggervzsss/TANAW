import { renderToStaticMarkup } from "react-dom/server";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it } from "vitest";
import type { IntakeReport } from "@/shared/types";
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

describe("enterprise report submitter", () => {
  function octoberReport(overrides: Partial<IntakeReport>): IntakeReport {
    return {
      id: "bay-2026-10",
      code: "RPT-2026-10-001",
      enterpriseId: "bay",
      enterprise: "Bayside Park",
      barangay: "Poblacion",
      month: "October",
      period: "October 2026",
      status: "Pending Review",
      submitted: "2026-11-03T09:00:00+08:00",
      submittedAt: "2026-11-03T09:00:00+08:00",
      ...overrides,
    } as IntakeReport;
  }

  const renderDetail = (report: IntakeReport) =>
    renderToStaticMarkup(
      <MemoryRouter>
        <EnterpriseReportDetail
          profile={{ ...profile("bay", "Bayside Park"), contactPerson: "Edwin Ramos", email: "bay@example.test" }}
          viewedMonth={{ year: 2026, monthIndex: 9 }}
          reportIndex={indexReports([report])}
          reviewers={new Map()}
          logs={[]}
          finalReports={[]}
          today={today}
          backTo="/admin/reports"
        />
      </MemoryRouter>,
    );
  const submittedBy = (markup: string) => /<dt>Submitted by<\/dt><dd[^>]*>(.*?)<\/dd>/.exec(markup)?.[1] ?? "";
  const historyLine = (markup: string) => /<p[^>]*>Submitted by (.*?)<\/p>/.exec(markup)?.[1] ?? "";

  it("names the person responsible, their position muted, and the account the report was sent from", () => {
    const markup = renderDetail(
      octoberReport({ submittedBy: { name: "Maria Santos", position: "Front desk officer" }, submittedByAccount: { accountId: "account-bay", email: "frontdesk@bayside.example.test" } }),
    );
    const item = submittedBy(markup);
    expect(item).toContain('<span class="block">Maria Santos</span>');
    expect(item).toMatch(/text-\(--tanaw-text-muted\)">Front desk officer<\/span>/);
    expect(item).toContain("Sent from the frontdesk@bayside.example.test account");
    // The opened month's report log names them too.
    expect(historyLine(markup)).toContain("Maria Santos");
    expect(historyLine(markup)).toContain(", Front desk officer");
    expect(historyLine(markup)).toContain("Sent from the frontdesk@bayside.example.test account");
  });

  it("says Not recorded for a report sent before submitters were recorded, without borrowing the contact person", () => {
    const markup = renderDetail(octoberReport({}));
    const item = submittedBy(markup);
    expect(item).toMatch(/text-\(--tanaw-text-muted\)">Not recorded<\/span>/);
    expect(item).not.toContain("Edwin Ramos");
    expect(item).not.toContain("Sent from");
    expect(historyLine(markup)).toContain("Not recorded");
  });

  it("has no Submitted by item for a month without a report", () => {
    const markup = renderDetail(octoberReport({ month: "September", period: "September 2026", submittedAt: "2026-10-03T09:00:00+08:00", submitted: "2026-10-03T09:00:00+08:00" }));
    expect(markup).not.toContain("<dt>Submitted by</dt>");
    expect(markup).toContain("Shown once the October 2026 report is sent.");
  });
});
