import { describe, expect, it } from "vitest";
import type { ReportLedgerRow } from "../../../../../../src/features/reports/components/ReportLedgerTable";
import type { ReportingStatus } from "../../../../../../src/features/reports/model/report-status";
import {
  DEFAULT_REPORT_LEDGER_SORT,
  REPORT_LEDGER_FIRST_DIRECTION,
  REPORT_LEDGER_SORT_ACCESSORS,
  ledgerConsolidator,
  ledgerReportId,
  ledgerSubmittedAt,
  ledgerSubmitter,
  reportMonthRows,
  sortReportLedgerRows,
} from "../../../../../../src/features/reports/utils/report-ledger";
import { nextSort, sortRows } from "../../../../../../src/ui-kit/lib/tableView";

describe("Reports History column sorting", () => {
  const sent = (key: string, period: string, submittedAt: string | undefined, statusLabel: ReportingStatus, unique: number, reference?: string): ReportLedgerRow => {
    const base = row(key, "history", period);
    return { ...base, statusLabel, report: { ...base.report, submittedAt, unique, reference } };
  };
  const ledger = sortReportLedgerRows([
    { ...row("current-november", "current", "November 2026"), statusLabel: "Pending", report: { ...row("current-november", "current", "November 2026").report, id: "TANAW-DRAFT", unique: 40 } },
    { ...row("pending-october", "pending", "October 2026"), statusLabel: "Pending", report: { ...row("pending-october", "pending", "October 2026").report, unique: 7 } },
    sent("history-october", "October 2026", "2026-11-03T09:30:00Z", "Submitted", 120, "REP-2026-10"),
    sent("history-august", "August 2026", "2026-09-03T01:00:00Z", "Consolidated", 9),
    { ...row("pending-july", "pending", "July 2026"), statusLabel: "Missing", report: { ...row("pending-july", "pending", "July 2026").report, unique: 120 } },
    sent("history-june", "June 2026", "2026-11-03T02:15:00Z", "Submitted", 55),
  ]);
  const keys = (rows: ReportLedgerRow[]) => rows.map((item) => item.key);

  it("opens on Reporting Period, newest first, exactly as the ledger arrives", () => {
    expect(DEFAULT_REPORT_LEDGER_SORT).toEqual({ key: "period", direction: "descending" });
    expect(keys(sortRows(ledger, REPORT_LEDGER_SORT_ACCESSORS, DEFAULT_REPORT_LEDGER_SORT))).toEqual(keys(ledger));
    expect(keys(ledger)).toEqual(["current-november", "history-october", "pending-october", "history-august", "pending-july", "history-june"]);
  });

  it("turns the months over oldest first and keeps each month's rows in their usual order", () => {
    expect(keys(sortRows(ledger, REPORT_LEDGER_SORT_ACCESSORS, { key: "period", direction: "ascending" }))).toEqual([
      "history-june",
      "pending-july",
      "history-august",
      "history-october",
      "pending-october",
      "current-november",
    ]);
  });

  it("sorts statuses in the filter's order: Pending, Submitted, Missing, Consolidated", () => {
    expect(keys(sortRows(ledger, REPORT_LEDGER_SORT_ACCESSORS, { key: "status", direction: "ascending" }))).toEqual([
      "current-november",
      "pending-october",
      "history-october",
      "history-june",
      "pending-july",
      "history-august",
    ]);
  });

  it("sorts Date Submitted by the moment sent, newest first, with months not sent yet last either way", () => {
    expect(keys(sortRows(ledger, REPORT_LEDGER_SORT_ACCESSORS, { key: "submitted", direction: "descending" }))).toEqual([
      "history-october",
      "history-june",
      "history-august",
      "current-november",
      "pending-october",
      "pending-july",
    ]);
    expect(keys(sortRows(ledger, REPORT_LEDGER_SORT_ACCESSORS, { key: "submitted", direction: "ascending" })).slice(0, 3)).toEqual(["history-august", "history-june", "history-october"]);
  });

  it("sorts Report ID by the reference shown and Visitor Counted by number", () => {
    expect(ledgerReportId(ledger[0])).toBe("TANAW-DRAFT");
    expect(ledgerReportId(ledger[1])).toBe("REP-2026-10");
    expect(keys(sortRows(ledger, REPORT_LEDGER_SORT_ACCESSORS, { key: "reference", direction: "ascending" }))).toEqual([
      "history-august",
      "history-june",
      "pending-july",
      "pending-october",
      "history-october",
      "current-november",
    ]);
    // 7 before 40 before 120: numbers, not text; the two 120s keep their ledger order.
    expect(keys(sortRows(ledger, REPORT_LEDGER_SORT_ACCESSORS, { key: "visitors", direction: "ascending" }))).toEqual([
      "pending-october",
      "history-august",
      "current-november",
      "history-june",
      "history-october",
      "pending-july",
    ]);
  });

  it("sorts Submitted by A to Z by name, with reports naming nobody and months not sent last either way", () => {
    const named = (item: ReportLedgerRow, name: string | null, position: string | null = null) => ({ ...item, report: { ...item.report, submittedBy: name ? { name, position } : null } });
    const rows = [
      named(ledger[0], null),
      named(ledger[1], "mark Bautista"),
      named(ledger[2], null),
      named(ledger[3], "Ana Reyes", "Front desk officer"),
      named(ledger[4], null),
      named(ledger[5], null),
    ];
    expect(ledgerSubmitter(rows[3])).toEqual({ kind: "recorded", name: "Ana Reyes", position: "Front desk officer" });
    expect(ledgerSubmitter(rows[5])).toEqual({ kind: "not-recorded" });
    expect(ledgerSubmitter(rows[0])).toEqual({ kind: "none" });
    expect(ledgerSubmitter(rows[2])).toEqual({ kind: "none" });
    expect(keys(sortRows(rows, REPORT_LEDGER_SORT_ACCESSORS, { key: "submitter", direction: "ascending" })).slice(0, 2)).toEqual(["history-august", "history-october"]);
    expect(keys(sortRows(rows, REPORT_LEDGER_SORT_ACCESSORS, { key: "submitter", direction: "descending" })).slice(0, 2)).toEqual(["history-october", "history-august"]);
    expect(nextSort(DEFAULT_REPORT_LEDGER_SORT, "submitter", REPORT_LEDGER_FIRST_DIRECTION.submitter)).toEqual({ key: "submitter", direction: "ascending" });
  });

  it("names the LGU account that consolidated a report, says Not recorded when TANAW kept none, and sorts by it", () => {
    const august = ledger.find((item) => item.key === "history-august")!;
    const october = ledger.find((item) => item.key === "history-october")!;
    const consolidated = (item: ReportLedgerRow, name: string, at = "2026-09-12T07:40:00Z"): ReportLedgerRow => ({
      ...item,
      statusLabel: "Consolidated",
      report: { ...item.report, consolidatedBy: { name, role: "LGU Staff", at } },
    });
    expect(ledgerConsolidator(consolidated(august, " Maria Santos "))).toEqual({ kind: "recorded", name: "Maria Santos", role: "LGU Staff", at: "2026-09-12T07:40:00Z" });
    expect(ledgerConsolidator(consolidated(august, "Maria Santos", "not a time"))).toMatchObject({ kind: "recorded", at: null });
    // Consolidated before TANAW kept who did it: nobody is made up.
    expect(ledgerConsolidator(august)).toEqual({ kind: "not-recorded" });
    // Not consolidated yet, or a month not sent: a dash, even if a stray name came along.
    expect(ledgerConsolidator({ ...october, report: { ...october.report, consolidatedBy: { name: "Maria Santos", role: "LGU Staff", at: "2026-11-04T00:00:00Z" } } })).toEqual({ kind: "none" });
    expect(ledgerConsolidator(ledger[0])).toEqual({ kind: "none" });

    const rows = ledger.map((item) => (item.key === "history-august" ? consolidated(item, "Maria Santos") : item.key === "history-june" ? consolidated(item, "ben Cruz") : item));
    expect(keys(sortRows(rows, REPORT_LEDGER_SORT_ACCESSORS, { key: "consolidator", direction: "ascending" })).slice(0, 2)).toEqual(["history-june", "history-august"]);
    expect(keys(sortRows(rows, REPORT_LEDGER_SORT_ACCESSORS, { key: "consolidator", direction: "descending" })).slice(0, 2)).toEqual(["history-august", "history-june"]);
    expect(REPORT_LEDGER_FIRST_DIRECTION.consolidator).toBe("ascending");
  });

  it("starts dates newest first and the other columns ascending", () => {
    expect(nextSort(DEFAULT_REPORT_LEDGER_SORT, "submitted", REPORT_LEDGER_FIRST_DIRECTION.submitted)).toEqual({ key: "submitted", direction: "descending" });
    expect(nextSort(DEFAULT_REPORT_LEDGER_SORT, "status", REPORT_LEDGER_FIRST_DIRECTION.status)).toEqual({ key: "status", direction: "ascending" });
    expect(nextSort(DEFAULT_REPORT_LEDGER_SORT, "period", REPORT_LEDGER_FIRST_DIRECTION.period)).toEqual({ key: "period", direction: "ascending" });
  });

  it("reads no submission time from a month not sent or a time that cannot be read", () => {
    expect(ledgerSubmittedAt(ledger[0])).toBeNull();
    expect(ledgerSubmittedAt({ ...ledger[1], report: { ...ledger[1].report, submittedAt: "not a time" } })).toBeNull();
    expect(REPORT_LEDGER_SORT_ACCESSORS.period({ ...ledger[1], report: { ...ledger[1].report, period: "Someday", date: "Someday" } })).toBeNull();
  });
});

describe("sortReportLedgerRows", () => {
  it("orders current, submitted, pending, and consolidated reports by newest period", () => {
    const rows = [
      row("pending-march", "pending", "March 2026"),
      row("pending-may", "pending", "May 2026"),
      row("history-june", "history", "June 2026"),
      row("history-february", "history", "February 2026"),
      row("current-july", "current", "July 2026"),
      row("pending-april", "pending", "April 2026"),
    ];

    expect(sortReportLedgerRows(rows).map((item) => item.key)).toEqual(["current-july", "history-june", "pending-may", "pending-april", "pending-march", "history-february"]);
    expect(rows[0]?.key).toBe("pending-march");
  });
});

describe("reportMonthRows", () => {
  it("lists each reporting month once, oldest first, preferring the live month and then its submitted report", () => {
    const rows = [
      row("current-november", "current", "November 2026"),
      row("pending-october", "pending", "October 2026"),
      row("history-october", "history", "October 2026"),
      row("pending-august", "pending", "August 2026"),
      row("history-june", "history", "June 2026"),
    ];

    expect(reportMonthRows(rows).map((item) => item.key)).toEqual(["history-june", "pending-august", "history-october", "current-november"]);
  });

  it("opens a month being fixed on its draft, and lists the fixed report before the refused one", () => {
    const refused = {
      ...row("history-october-1", "history", "October 2026"),
      report: { ...row("history-october-1", "history", "October 2026").report, syncStatus: "upload_rejected", reopenedAt: "2026-11-06T00:00:00Z", submittedAt: "2026-11-05T00:00:00Z" },
    };
    const fixed = { ...row("history-october-2", "history", "October 2026"), report: { ...row("history-october-2", "history", "October 2026").report, submittedAt: "2026-11-04T00:00:00Z" } };
    const fixing = [refused, row("pending-october", "pending", "October 2026")];
    expect(reportMonthRows(fixing).map((item) => item.key)).toEqual(["pending-october"]);
    expect(sortReportLedgerRows(fixing).map((item) => item.key)).toEqual(["pending-october", "history-october-1"]);
    expect(sortReportLedgerRows([refused, fixed]).map((item) => item.key)).toEqual(["history-october-2", "history-october-1"]);
    expect(reportMonthRows([refused, fixed]).map((item) => item.key)).toEqual(["history-october-2"]);
  });
});

function row(key: string, kind: ReportLedgerRow["kind"], period: string): ReportLedgerRow {
  return {
    key,
    kind,
    report: {
      id: key,
      date: period,
      period,
      status: kind === "pending" ? "Draft" : "Submitted",
      entries: 1,
      unique: 1,
    },
    reportLabel: key,
    reportDescription: key,
    statusLabel: "Pending",
  };
}
