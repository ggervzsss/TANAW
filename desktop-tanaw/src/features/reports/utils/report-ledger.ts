import type { SortAccessors, SortDirection, TableSort } from "../../../ui-kit";
import type { ReportLedgerRow } from "../model/report-ledger";
import { compareMonthReports, isReopenedReport, reportReference } from "../model/report-lifecycle";
import { REPORTING_STATUSES, isSubmittedStatus } from "../model/report-status";
import { reportingMonthKey, reportingMonthSortValue } from "./reporting-period";

/** The Reports History columns a reader can sort by. Time sorts with Date Submitted, which holds the whole moment. */
export type ReportLedgerSortKey = "reference" | "period" | "visitors" | "status" | "submitter" | "submitted" | "consolidator";

/** What Report ID shows: a sent report's reference, otherwise the month's own ID (the open month reads TANAW-DRAFT). */
export function ledgerReportId(row: ReportLedgerRow) {
  return row.kind === "history" ? reportReference(row.report) : row.report.id;
}

/** When the row's report was sent, or null for a month not sent yet (or a time that cannot be read). */
export function ledgerSubmittedAt(row: ReportLedgerRow) {
  const value = row.report.submittedAt;
  return value && !Number.isNaN(Date.parse(value)) ? value : null;
}

/**
 * Who a sent report names as responsible for it. A month not sent yet has nobody (`kind: "none"`,
 * shown as a dash like the dates); a sent report that predates the field reads "Not recorded".
 */
export function ledgerSubmitter(row: ReportLedgerRow): { kind: "none" } | { kind: "not-recorded" } | { kind: "recorded"; name: string; position: string | null } {
  if (row.kind !== "history") return { kind: "none" };
  const name = row.report.submittedBy?.name?.trim();
  if (name) return { kind: "recorded", name, position: row.report.submittedBy?.position?.trim() || null };
  return isSubmittedStatus(row.statusLabel) ? { kind: "not-recorded" } : { kind: "none" };
}

/**
 * The LGU account that consolidated a report, from TANAW's own record of who generated the city's
 * consolidated report (never the name typed on the report). A report not consolidated yet has
 * nobody (`kind: "none"`, a dash); a consolidated report TANAW has no record for reads
 * "Not recorded".
 */
export function ledgerConsolidator(row: ReportLedgerRow): { kind: "none" } | { kind: "not-recorded" } | { kind: "recorded"; name: string; role: string | null; at: string | null } {
  if (row.kind !== "history" || row.statusLabel !== "Consolidated") return { kind: "none" };
  const record = row.report.consolidatedBy;
  const name = record?.name?.trim();
  if (!record || !name) return { kind: "not-recorded" };
  const at = record.at && !Number.isNaN(Date.parse(record.at)) ? record.at : null;
  return { kind: "recorded", name, role: record.role?.trim() || null, at };
}

/**
 * How each sortable column reads a row. Months sort by the calendar rather than by name, statuses
 * in the order the status filter lists them, and Date Submitted by the full moment it was sent,
 * so two reports sent the same day still fall in order. Months not sent yet have no date and stay
 * at the end either way.
 */
export const REPORT_LEDGER_SORT_ACCESSORS: SortAccessors<ReportLedgerRow, ReportLedgerSortKey> = {
  reference: ledgerReportId,
  period: (row) => {
    const value = reportingMonthSortValue(row.report.period ?? row.report.date);
    return Number.isFinite(value) ? value : null;
  },
  visitors: (row) => row.report.unique,
  status: (row) => REPORTING_STATUSES.indexOf(row.statusLabel),
  // By name, A to Z; rows without a recorded name stay at the end either way.
  submitter: (row) => {
    const submitter = ledgerSubmitter(row);
    return submitter.kind === "recorded" ? submitter.name.toLocaleLowerCase() : null;
  },
  submitted: (row) => {
    const sentAt = ledgerSubmittedAt(row);
    return sentAt ? Date.parse(sentAt) : null;
  },
  // By name, A to Z; reports not consolidated, or with no recorded name, stay at the end.
  consolidator: (row) => {
    const consolidator = ledgerConsolidator(row);
    return consolidator.kind === "recorded" ? consolidator.name.toLocaleLowerCase() : null;
  },
};

/** Dates start newest first on their first click; the other columns start ascending. */
export const REPORT_LEDGER_FIRST_DIRECTION: Record<ReportLedgerSortKey, SortDirection> = {
  reference: "ascending",
  period: "descending",
  visitors: "ascending",
  status: "ascending",
  submitter: "ascending",
  submitted: "descending",
  consolidator: "ascending",
};

/**
 * Reports History opens newest month first, the order its rows arrive in (`sortReportLedgerRows`).
 * The sort is stable, so the rows of one month keep their usual order under it.
 */
export const DEFAULT_REPORT_LEDGER_SORT: TableSort<ReportLedgerSortKey> = { key: "period", direction: "descending" };

/**
 * Within a month: the live month first, then its sent report, then a month still waiting for its
 * report (or a fix in progress), then the refused reports a fix replaced.
 */
function rowRank(row: ReportLedgerRow) {
  if (row.kind === "current") return 0;
  if (row.kind === "pending") return 2;
  return isReopenedReport(row.report) ? 3 : 1;
}

export function sortReportLedgerRows(rows: ReportLedgerRow[]) {
  return [...rows].sort((first, second) => {
    const firstPeriod = reportingMonthSortValue(first.report.period ?? first.report.date);
    const secondPeriod = reportingMonthSortValue(second.report.period ?? second.report.date);
    const periodDifference = secondPeriod - firstPeriod;

    if (periodDifference !== 0) return periodDifference;
    const rankDifference = rowRank(first) - rowRank(second);
    if (rankDifference !== 0) return rankDifference;
    // Reports of one month: the newest first.
    return first.kind === "history" && second.kind === "history" ? compareMonthReports(second.report, first.report) : 0;
  });
}

/**
 * The months Create Reports can switch between, oldest first: one row per reporting month, taking
 * the live month first, then a sent report, then a month still waiting for its report (a month
 * being fixed opens its draft, not the refused report it replaces).
 */
export function reportMonthRows(rows: ReportLedgerRow[]) {
  const months = new Map<string, ReportLedgerRow>();
  for (const row of sortReportLedgerRows(rows)) {
    const key = reportingMonthKey(row.report.period ?? row.report.date);
    if (!months.has(key)) months.set(key, row);
  }
  return [...months.values()].reverse();
}
