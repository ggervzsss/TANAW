import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { ReportSubmitterDetails } from "@/features/reports/components/ReportSubmitter";
import { StaffReportsTable } from "@/features/reports/components/StaffReportsTable";
import { StaffTableSkeleton } from "@/features/reports/components/StaffTableSkeleton";
import { DEFAULT_STAFF_REPORT_SORT, staffReportRows } from "@/features/reports/model/staffReports";
import type { IntakeReport, ReportEnterprise } from "@/shared/types";

const enterprises: ReportEnterprise[] = [
  { id: "a", name: "Acacia Park", barangay: "Poblacion", category: "Tourism", complianceOwner: "Owner" },
  { id: "b", name: "Balon ni Lolo", barangay: "Landayan", category: "Tourism", complianceOwner: "Owner" },
];

describe("the Staff Reports table header", () => {
  const rows = staffReportRows(enterprises, [], { month: "October", year: 2026 }, new Date(2026, 10, 24));

  it("marks the column the table is sorted by and makes every data column a sort button", () => {
    const markup = renderToStaticMarkup(
      <StaffReportsTable rows={rows} sort={DEFAULT_STAFF_REPORT_SORT} onSort={() => undefined} emptyMessage="" remindingId={null} wasReminded={() => false} onOpen={() => undefined} onRemind={() => undefined} />,
    );
    const headers = [...markup.matchAll(/<th scope="col"([^>]*)>(.*?)<\/th>/g)];
    expect(headers).toHaveLength(7);
    expect(headers.filter(([, attributes]) => attributes.includes('aria-sort="ascending"')).map(([, , content]) => content)).toEqual([expect.stringContaining("Submission")]);
    expect(headers.filter(([, , content]) => content.includes("<button"))).toHaveLength(6);
    expect(headers[3][2]).toContain("Submitted by");
    // The action column only names itself for screen readers and does not sort.
    expect(headers[6][2]).not.toContain("<button");
    expect(headers[6][2]).toContain("Action");
  });
});

describe("the Staff Reports Submitted by column", () => {
  const sent = (id: string, enterpriseId: string, overrides: Partial<IntakeReport>) =>
    ({ id, code: `RPT-${id}`, enterpriseId, enterprise: enterpriseId, barangay: "Poblacion", month: "October", period: "October 2026", status: "Pending Review", submitted: "2026-11-09", submittedAt: "2026-11-09T09:00:00+08:00", ...overrides }) as IntakeReport;
  const three = [...enterprises, { id: "c", name: "City Plaza", barangay: "Poblacion", category: "Tourism", complianceOwner: "Owner" }];
  const rows = staffReportRows(
    three,
    [
      sent("a-oct", "a", { submittedBy: { name: "Maria Santos", position: "Front desk officer" }, submittedByAccount: { accountId: "account-a", email: "acacia@example.test" } }),
      sent("b-oct", "b", { submittedBy: null, submittedByAccount: null }),
    ],
    { month: "October", year: 2026 },
    new Date(2026, 10, 24),
  );
  const markup = renderToStaticMarkup(
    <StaffReportsTable rows={rows} sort={DEFAULT_STAFF_REPORT_SORT} onSort={() => undefined} emptyMessage="" remindingId={null} wasReminded={() => false} onOpen={() => undefined} onRemind={() => undefined} />,
  );
  const cell = (enterpriseId: string) => new RegExp(`<tr[^>]*data-enterprise="${enterpriseId}"[^>]*>.*?<td data-cell="meta" data-label="Submitted by"[^>]*>(.*?)</td>`).exec(markup)?.[1] ?? "";

  it("shows the name with the position muted beneath it", () => {
    expect(cell("a")).toContain("Maria Santos");
    expect(cell("a")).toMatch(/text-\(--tanaw-text-muted\)">Front desk officer</);
    // The account is for the report's details, not the table.
    expect(cell("a")).not.toContain("acacia@example.test");
  });

  it("says Not recorded, muted, for a report that does not record its submitter", () => {
    expect(cell("b")).toMatch(/text-\(--tanaw-text-muted\)">Not recorded</);
  });

  it("leaves the cell empty for an enterprise that has not sent a report", () => {
    expect(markup).toMatch(/<td data-cell="meta" data-empty=""[^>]*><span class="text-\(--tanaw-text-muted\)"><span aria-hidden="true">—<\/span><span class="sr-only">No report yet<\/span>/);
    expect(markup.split("Not recorded").length - 1).toBe(1);
  });
});

describe("the report submitter details", () => {
  it("names the person, their position and the account the report was sent from", () => {
    const markup = renderToStaticMarkup(
      <ReportSubmitterDetails report={{ submittedBy: { name: "Maria Santos", position: "Front desk officer" }, submittedByAccount: { accountId: "account-a", email: "acacia@example.test" } }} />,
    );
    expect(markup).toContain('<span class="block">Maria Santos</span>');
    expect(markup).toMatch(/text-\(--tanaw-text-muted\)">Front desk officer</);
    expect(markup).toContain("Sent from the acacia@example.test account");
  });

  it("says Not recorded for a legacy report and never borrows the account as the name", () => {
    const legacy = renderToStaticMarkup(<ReportSubmitterDetails report={{ submittedBy: null, submittedByAccount: null }} />);
    expect(legacy).toMatch(/text-\(--tanaw-text-muted\)">Not recorded</);
    expect(legacy).not.toContain("Sent from");
    const accountOnly = renderToStaticMarkup(<ReportSubmitterDetails report={{ submittedBy: null, submittedByAccount: { accountId: "account-a", email: "acacia@example.test" } }} />);
    expect(accountOnly).toContain("Not recorded");
    expect(accountOnly).toContain("Sent from the acacia@example.test account");
    expect(accountOnly).not.toContain('<span class="block">acacia@example.test</span>');
  });
});

describe("the staff table skeleton", () => {
  const columns = [
    { header: "Month", sortKey: "month" },
    { header: "Visitors", className: "tanaw-num", sortKey: "visitors" },
    { header: "Status", pill: true, sortKey: "status" },
    { header: "Opens the report" },
  ];

  it("draws a page of five rows under the real headers, the sorted column already marked, and the page controls", () => {
    const markup = renderToStaticMarkup(<StaffTableSkeleton label="Loading" columns={columns} sort={{ key: "month", direction: "descending" }} />);
    expect(markup.match(/data-skeleton=""/g)).toHaveLength(5);
    expect(markup).toContain('aria-hidden="true"');
    expect(markup).not.toContain("<button");
    // The sorted column's arrow points down; the other sortable columns show the faint mark, and a number column puts it first.
    expect(markup.match(/lucide-arrow-up/g)).toHaveLength(1);
    expect(markup).toContain("rotate-180");
    expect(markup.match(/lucide-chevrons-up-down/g)).toHaveLength(2);
    expect(markup).toContain("flex-row-reverse");
    expect(markup).toContain("max-sm:flex-col");
  });

  it("keeps plain headers for a table without sorting", () => {
    const markup = renderToStaticMarkup(<StaffTableSkeleton label="Loading" columns={[{ header: "Name" }, { header: "Action" }]} rows={2} />);
    expect(markup.match(/data-skeleton=""/g)).toHaveLength(2);
    expect(markup).not.toContain("lucide-arrow-up");
    expect(markup).not.toContain("lucide-chevrons-up-down");
  });
});
