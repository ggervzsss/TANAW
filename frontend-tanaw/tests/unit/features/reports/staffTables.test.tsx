import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { StaffReportsTable } from "@/features/reports/components/StaffReportsTable";
import { StaffTableSkeleton } from "@/features/reports/components/StaffTableSkeleton";
import { DEFAULT_STAFF_REPORT_SORT, staffReportRows } from "@/features/reports/model/staffReports";
import type { ReportEnterprise } from "@/shared/types";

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
    expect(headers).toHaveLength(6);
    expect(headers.filter(([, attributes]) => attributes.includes('aria-sort="ascending"')).map(([, , content]) => content)).toEqual([expect.stringContaining("Submission")]);
    expect(headers.filter(([, , content]) => content.includes("<button"))).toHaveLength(5);
    // The action column only names itself for screen readers and does not sort.
    expect(headers[5][2]).not.toContain("<button");
    expect(headers[5][2]).toContain("Action");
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
