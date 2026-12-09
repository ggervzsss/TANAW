import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ReportLedgerTable, type LedgerRowReveal, type ReportLedgerRow } from "../../../../../../src/features/reports/components/ReportLedgerTable";

const currentRow: ReportLedgerRow = {
  key: "current",
  kind: "current",
  report: {
    id: "TANAW-DRAFT",
    date: "July 2026",
    period: "July 2026",
    status: "Draft",
    entries: 100,
    unique: 74,
  },
  reportLabel: "Current Reporting Period",
  reportDescription: "Live workspace",
  statusLabel: "Pending",
};

const pendingRow: ReportLedgerRow = {
  key: "pending",
  kind: "pending",
  report: {
    id: "SAMPLE-REP-260601",
    date: "June 2026",
    period: "June 2026",
    status: "Draft",
    entries: 519,
    unique: 476,
  },
  reportLabel: "Report not sent",
  reportDescription: "Prepared counts",
  statusLabel: "Missing",
};

const consolidatedRow: ReportLedgerRow = {
  key: "history",
  kind: "history",
  report: {
    id: "REP-202605",
    date: "May 2026",
    period: "May 2026",
    status: "Consolidated",
    entries: 300,
    unique: 280,
    submittedAt: "2026-06-02T02:00:00Z",
  },
  reportLabel: "REP-202605",
  reportDescription: "Saved report",
  statusLabel: "Consolidated",
};

const submittedRow: ReportLedgerRow = {
  key: "submitted",
  kind: "history",
  report: {
    id: "REP-202604",
    date: "April 2026",
    period: "April 2026",
    status: "Submitted",
    entries: 210,
    unique: 190,
    submittedAt: "2026-05-04T02:00:00Z",
    syncStatus: "synced",
    submittedBy: { name: "Ana Reyes", position: "Front desk officer" },
  },
  reportLabel: "REP-202604",
  reportDescription: "Online copy: Up to date",
  statusLabel: "Submitted",
};

function render(rows: ReportLedgerRow[], activeLedgerKey = rows[0]?.key ?? "", reveal: LedgerRowReveal | null = null) {
  return renderToStaticMarkup(
    <ReportLedgerTable activeLedgerKey={activeLedgerKey} ledgerRows={rows} reveal={reveal} onPreviewReport={() => undefined} onSelectReport={() => undefined} />,
  );
}

/** The header cell that holds a column title, with its attributes and contents. */
function headerCell(markup: string, title: string) {
  return [...markup.matchAll(/<th scope="col"[^>]*>.*?<\/th>/g)].map((match) => match[0]).find((cell) => cell.includes(`>${title}<`));
}

/** Months of 2026 sent one after another, newest first, as the ledger lists them. */
function sentMonths(count: number): ReportLedgerRow[] {
  return Array.from({ length: count }, (_, index) => {
    const month = 6 - index;
    const period = `${["January", "February", "March", "April", "May", "June"][month - 1]} 2026`;
    return {
      key: `history-${month}`,
      kind: "history",
      report: { id: `REP-20260${month}`, date: period, period, status: "Submitted", entries: 10 * month, unique: 10 * month, submittedAt: `2026-0${month + 1}-02T02:00:00Z`, syncStatus: "synced" },
      reportLabel: `REP-20260${month}`,
      reportDescription: "Online copy: Up to date",
      statusLabel: "Submitted",
    };
  });
}

describe("ReportLedgerTable layout", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-07-14T02:00:00Z"));
  });
  afterEach(() => vi.useRealTimers());
  it("shows six columns and ends each row with a chevron instead of actions", () => {
    const markup = render([currentRow]);

    for (const heading of ["Report ID", "Reporting Period", "Visitor Counted", "Status", "Submitted by", "Date Submitted", "Time", "Consolidated by"]) expect(headerCell(markup, heading)).toBeDefined();
    // Consolidated by comes after Time, just before the chevron, and sorts like the other name column.
    expect(markup.indexOf(">Time<")).toBeLessThan(markup.indexOf(">Consolidated by<"));
    expect(headerCell(markup, "Consolidated by")).toContain("<button type=\"button\"");
    expect(markup).not.toContain(">Actions<");
    expect(markup).not.toContain("View report");
    expect(markup).not.toContain("Download PDF");
    expect(markup).toContain('class="report-history-open" aria-hidden="true"');
    // The whole row opens the report, from the pointer or the keyboard.
    expect(markup).toContain('role="button" tabindex="0" aria-selected="true" aria-label="Current Reporting Period, July 2026, Pending"');
    expect(markup).not.toContain("Apply Filter");
    expect(markup).toContain('aria-label="Filter reports by reporting period"');
    expect(markup).toContain('aria-label="Filter reports by status"');
  });

  it("tints Pending amber, Submitted teal, Missing red and Consolidated green", () => {
    const markup = render([currentRow, pendingRow, consolidatedRow, submittedRow]);

    expect(markup).toContain('data-tone="pending">Pending</span>');
    expect(markup).toContain('data-tone="submitted">Submitted</span>');
    expect(markup).toContain('data-tone="missing">Missing</span>');
    expect(markup).toContain('data-tone="consolidated">Consolidated</span>');
  });

  it("says when a month not submitted yet is due, or was", () => {
    const markup = render([currentRow, pendingRow, submittedRow]);

    expect(markup).toContain("Due Aug 10, 2026");
    expect(markup).toContain("Was due Jul 10, 2026");
    expect(markup).not.toContain("Due May 10, 2026");
  });


  it("names who submitted each sent report, says Not recorded for older ones, and dashes months not sent", () => {
    const markup = render([pendingRow, consolidatedRow, submittedRow]);
    const cells = (key: string) => {
      const label = { pending: "Report not sent", history: "REP-202605", submitted: "REP-202604" }[key]!;
      const row = markup.match(new RegExp(`<tr[^>]*aria-label="${label},[^"]*"[^>]*>.*?</tr>`))?.[0] ?? "";
      return [...row.matchAll(/<td[^>]*>(.*?)<\/td>/g)].map((match) => match[1]);
    };
    // Report ID, Reporting Period, Visitor Counted, Status, Submitted by, Date Submitted, Time, open.
    expect(cells("submitted")[4]).toBe('<span class="report-history-submitter" title="Ana Reyes, Front desk officer"><span>Ana Reyes</span><span>Front desk officer</span></span>');
    expect(cells("history")[4]).toBe('<span class="report-history-submitter" data-empty=""><span>Not recorded</span></span>');
    expect(cells("pending")[4]).toBe("—");
  });

  it("names the LGU Staff who consolidated a report, says Not recorded for older ones, and dashes the rest", () => {
    const named: ReportLedgerRow = { ...consolidatedRow, key: "named", report: { ...consolidatedRow.report, id: "REP-202603", period: "March 2026", date: "March 2026", consolidatedBy: { name: "Maria Santos", role: "LGU Staff", at: "2026-04-12T07:40:00Z" } }, reportLabel: "REP-202603" };
    const markup = render([pendingRow, consolidatedRow, submittedRow, named]);
    const cells = (label: string) => {
      const row = markup.match(new RegExp(`<tr[^>]*aria-label="${label},[^"]*"[^>]*>.*?</tr>`))?.[0] ?? "";
      return [...row.matchAll(/<td[^>]*>(.*?)<\/td>/g)].map((match) => match[1]);
    };
    // Report ID, Reporting Period, Visitor Counted, Status, Submitted by, Date Submitted, Time, Consolidated by, open.
    expect(cells("REP-202603")[7]).toBe('<span class="report-history-submitter" title="Maria Santos, LGU Staff, consolidated Apr 12, 2026, 3:40 PM" data-consolidator=""><span>Maria Santos</span><span>LGU Staff</span></span>');
    expect(cells("REP-202605")[7]).toBe('<span class="report-history-submitter" data-empty=""><span>Not recorded</span></span>');
    expect(cells("REP-202604")[7]).toBe("—");
    expect(cells("Report not sent")[7]).toBe("—");
  });

  it("renders canonical month and year labels", () => {
    const markup = render([pendingRow]);

    expect(markup).toContain("June 2026");
    expect(markup).not.toContain("Jun 1 - Jun 30, 2026");
  });

  it("sorts from the column titles, opening on Reporting Period newest first", () => {
    const markup = render([currentRow, pendingRow, consolidatedRow, submittedRow]);

    expect(headerCell(markup, "Reporting Period")).toMatch(/^<th scope="col" aria-sort="descending"><button type="button"/);
    for (const title of ["Report ID", "Visitor Counted", "Status", "Submitted by", "Date Submitted"]) {
      const cell = headerCell(markup, title)!;
      expect(cell).toMatch(/^<th scope="col"><button type="button"/);
      expect(cell).not.toContain("aria-sort");
    }
    // Time sorts with Date Submitted, and the chevron column is not a column to sort by.
    expect(markup).toContain('<th scope="col">Time</th>');
    expect(markup).toContain('<th scope="col"><span class="sr-only">Open</span></th>');
    expect(markup.match(/aria-sort=/g)).toHaveLength(1);
  });

  it("shows five reports a page, with the count and page controls under the table", () => {
    const markup = render(sentMonths(6));
    const rows = markup.match(/<tr[^>]*role="button"/g) ?? [];

    expect(rows).toHaveLength(5);
    for (const reference of ["REP-202606", "REP-202605", "REP-202604", "REP-202603", "REP-202602"]) expect(markup).toContain(`>${reference}<`);
    expect(markup).not.toContain(">REP-202601<");
    expect(markup).toContain('<nav aria-label="Report history pages"');
    expect(markup).toContain(">Showing 1–5 of 6 reports</p>");
    expect(markup).toContain(">Page 1 of 2</span>");
    expect(markup).toContain('aria-current="page" aria-label="Page 1"');
    // The controls sit under the table, never as a row inside it.
    expect(markup.indexOf("</table>")).toBeLessThan(markup.indexOf('aria-label="Report history pages"'));
  });

  it("keeps the count under a single page, and drops the controls with nothing to list", () => {
    expect(render([currentRow, pendingRow, submittedRow])).toContain(">Showing 3 reports</p>");

    const empty = render([]);
    expect(empty).toContain("No reporting periods available yet.");
    expect(empty).not.toContain("Report history pages");

    const loading = renderToStaticMarkup(<ReportLedgerTable activeLedgerKey="" ledgerRows={[]} isLoading onPreviewReport={() => undefined} onSelectReport={() => undefined} />);
    expect(loading.match(/report-history-skeleton-row/g)).toHaveLength(5);
    expect(loading).not.toContain("Report history pages");
  });

  it("turns to the page holding the report a notification opened", () => {
    const markup = render(sentMonths(6), "history-1", { key: "history-1", serial: 1 });

    expect(markup).toContain(">REP-202601<");
    expect(markup).not.toContain(">REP-202606<");
    expect(markup).toContain(">Showing 6–6 of 6 reports</p>");
    expect(markup).toContain('aria-current="page" aria-label="Page 2"');
  });
});
