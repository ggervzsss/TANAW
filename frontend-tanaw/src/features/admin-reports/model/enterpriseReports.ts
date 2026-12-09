import { formatShortDate, reportDueDate, reportSentAt, reviewStatus, submissionNote, submissionStatus, type ReviewStatus, type SubmissionStatus } from "@/features/reports/model/reportStatuses";
import type { AccountSummary, FinalReport, IntakeReport, MapEnterprise, ReportEnterprise, SystemLog } from "@/shared/types";
import { DEFAULT_PAGE_SIZE, type SortAccessors, type SortDirection, type TableSort } from "@/shared/ui-kit";
import { getReportDueDay } from "@/shared/utils/reportDueDay";

import { addMonths, minMonth, monthFromKeyId, monthKeyId, monthName, monthOfDate, monthOrdinal, parseTimestamp, periodLabel, reportMonthOf, type MonthKey } from "./reportMonths";

/** One enterprise as the Enterprise Reports page shows it, joined from the report, account and map lists. */
export type EnterpriseReportProfile = {
  id: string;
  name: string;
  barangay: string;
  category: string;
  contactPerson: string | null;
  email: string | null;
  phone: string | null;
  /** "6/6": cameras monitoring out of all set up; null when the map has no camera summary for it. */
  cameras: string | null;
  /** When the enterprise account was created; null when the account list is not available. */
  registeredAt: Date | null;
  /** The first month a report is expected: the registration month, or an earlier month it already reported. */
  firstMonth: MonthKey | null;
};

/** One enterprise's report status for one month. */
export type ReportMonthEntry = {
  key: string;
  month: MonthKey;
  period: string;
  report: IntakeReport | undefined;
  reportCode: string | null;
  sentAt: Date | null;
  dueAt: Date;
  submission: SubmissionStatus;
  submissionNote: string | null;
  review: ReviewStatus;
  reviewedBy: string | null;
};

export type EnterpriseReportRow = { enterprise: EnterpriseReportProfile; entry: ReportMonthEntry };

export type SubmissionFilter = "all" | SubmissionStatus;

export type ReportRowFilters = { query: string; enterpriseId: string; submission: SubmissionFilter };

/** Report actions in the activity log that record a staff review decision, by the action name the backend writes. */
export const REVIEW_LOG_ACTIONS = new Set(["Report Ready to Consolidate", "Report Consolidated"]);
export const SUBMIT_LOG_ACTION = "Submit Enterprise Report";
/** Logged with a submission that carries the declaration of verification and a signature. */
export const DECLARATION_LOG_ACTION = "Sign Report Declaration";

/** Submission statuses in the order the list reads them: late reports first, then those still due, then those sent. */
export const SUBMISSION_ORDER: Record<SubmissionStatus, number> = { Missing: 0, Pending: 1, Submitted: 2 };

/** Staff review statuses in the order a report moves through review. */
export const REVIEW_ORDER: Record<ReviewStatus, number> = { Waiting: 0, Reviewing: 1, Accepted: 2, Consolidated: 3 };

/** Cameras monitoring out of all set up: "6/6", "4/6", "0/2"; "None set up", or null without a camera summary. */
export function cameraSummary(enterprise: Pick<MapEnterprise, "cameraMonitoring"> | undefined) {
  const cameras = enterprise?.cameraMonitoring;
  if (!cameras) return null;
  const total = cameras.configuredCameraCount;
  if (total <= 0) return "None set up";
  const monitoring = Math.max(0, Math.min(cameras.healthyCameraCount, total));
  return `${monitoring}/${total}`;
}

function contactName(account: AccountSummary | undefined) {
  if (!account) return null;
  const manager = account.managerName?.trim();
  if (manager) return manager;
  const name = [account.firstName, account.lastName].filter(Boolean).join(" ").trim();
  return name || null;
}

/** Joins the enterprises that send reports with their accounts (contact, registration) and map entries (cameras). */
export function buildEnterpriseProfiles(
  enterprises: readonly ReportEnterprise[],
  accounts: readonly AccountSummary[],
  mapEnterprises: readonly MapEnterprise[],
  reports: readonly IntakeReport[],
): EnterpriseReportProfile[] {
  const accountById = new Map(accounts.filter((account) => account.enterpriseId).map((account) => [account.enterpriseId as string, account]));
  const mapById = new Map(mapEnterprises.map((enterprise) => [enterprise.id, enterprise]));
  const earliestReport = new Map<string, MonthKey>();
  for (const report of reports) {
    const month = reportMonthOf(report);
    if (!month) continue;
    const current = earliestReport.get(report.enterpriseId) ?? null;
    earliestReport.set(report.enterpriseId, minMonth(current, month) as MonthKey);
  }

  return enterprises.map((enterprise) => {
    const account = accountById.get(enterprise.id);
    const registeredAt = parseTimestamp(account?.createdAt);
    return {
      id: enterprise.id,
      name: enterprise.name,
      barangay: enterprise.barangay,
      category: enterprise.category,
      contactPerson: contactName(account),
      email: account?.email ?? null,
      phone: account?.phone?.trim() || null,
      cameras: cameraSummary(mapById.get(enterprise.id)),
      registeredAt,
      firstMonth: minMonth(registeredAt ? monthOfDate(registeredAt) : null, earliestReport.get(enterprise.id) ?? null),
    };
  });
}

/** Whether a report was expected from the enterprise for this month (registered by then, or registration unknown). */
export function isRegisteredBy(profile: Pick<EnterpriseReportProfile, "firstMonth">, month: MonthKey) {
  return !profile.firstMonth || monthOrdinal(profile.firstMonth) <= monthOrdinal(month);
}

export type ReportIndex = Map<string, IntakeReport>;

function reportIndexKey(enterpriseId: string, month: MonthKey) {
  return `${enterpriseId}|${monthKeyId(month)}`;
}

/** Each enterprise's report per month; when a month somehow has two, the most recently sent one. */
export function indexReports(reports: readonly IntakeReport[]): ReportIndex {
  const index: ReportIndex = new Map();
  for (const report of reports) {
    const month = reportMonthOf(report);
    if (!month) continue;
    const key = reportIndexKey(report.enterpriseId, month);
    const current = index.get(key);
    if (!current || (reportSentAt(report)?.getTime() ?? 0) > (reportSentAt(current)?.getTime() ?? 0)) index.set(key, report);
  }
  return index;
}

/**
 * Who reviewed each report, by report id: the staff member behind the latest review decision in the
 * activity log, or else whoever prepared the city summary that consolidated it.
 */
export function reviewersByReport(logs: readonly SystemLog[], finalReports: readonly FinalReport[]) {
  const reviewers = new Map<string, { name: string; at: number }>();
  for (const report of finalReports) {
    const at = parseTimestamp(report.generatedOn)?.getTime() ?? 0;
    for (const source of report.sources) {
      const current = reviewers.get(source.id);
      if (!current || at > current.at) reviewers.set(source.id, { name: report.preparedBy, at });
    }
  }
  const fromLogs = new Map<string, { name: string; at: number }>();
  for (const log of logs) {
    if (!log.sourceId || !REVIEW_LOG_ACTIONS.has(log.action)) continue;
    const at = parseTimestamp(log.timestamp)?.getTime() ?? 0;
    const current = fromLogs.get(log.sourceId);
    if (!current || at > current.at) fromLogs.set(log.sourceId, { name: log.actor, at });
  }
  for (const [id, reviewer] of fromLogs) reviewers.set(id, reviewer);
  return new Map([...reviewers].map(([id, reviewer]) => [id, reviewer.name]));
}

export function buildMonthEntry(enterpriseId: string, month: MonthKey, reports: ReportIndex, reviewers: Map<string, string>, today: Date, dueDay = getReportDueDay()): ReportMonthEntry {
  const report = reports.get(reportIndexKey(enterpriseId, month));
  const name = monthName(month);
  return {
    key: monthKeyId(month),
    month,
    period: periodLabel(month),
    report,
    reportCode: report?.code ?? null,
    sentAt: report ? reportSentAt(report) : null,
    dueAt: reportDueDate(name, month.year, dueDay),
    submission: submissionStatus(report, name, month.year, today, dueDay),
    submissionNote: submissionNote(report, name, month.year, today, dueDay),
    review: reviewStatus(report),
    reviewedBy: report ? (reviewers.get(report.id) ?? null) : null,
  };
}

/**
 * One row per enterprise registered by the month. While any report is still out, rows go Missing,
 * Pending, then Submitted, each by name. Once every enterprise has sent its report, rows go in the
 * order the reports arrived, first sent first, so the list reads as who complied first.
 */
export function buildReportRows(
  profiles: readonly EnterpriseReportProfile[],
  reports: ReportIndex,
  reviewers: Map<string, string>,
  month: MonthKey,
  today: Date,
  dueDay = getReportDueDay(),
): EnterpriseReportRow[] {
  const rows = profiles.filter((profile) => isRegisteredBy(profile, month)).map((enterprise) => ({ enterprise, entry: buildMonthEntry(enterprise.id, month, reports, reviewers, today, dueDay) }));
  if (allSubmitted(rows)) return rows.sort((left, right) => sentTime(left) - sentTime(right) || byName(left, right));
  return rows.sort((left, right) => SUBMISSION_ORDER[left.entry.submission] - SUBMISSION_ORDER[right.entry.submission] || byName(left, right));
}

/** True when the month has enterprises and every one of them has sent its report. */
export function allSubmitted(rows: readonly EnterpriseReportRow[]) {
  return rows.length > 0 && rows.every((row) => row.entry.submission === "Submitted");
}

function byName(left: EnterpriseReportRow, right: EnterpriseReportRow) {
  return left.enterprise.name.localeCompare(right.enterprise.name);
}

/** When the report was sent, for sorting; a report without a send time goes last. */
function sentTime(row: EnterpriseReportRow) {
  return row.entry.sentAt?.getTime() ?? Number.POSITIVE_INFINITY;
}

/** Search matches the enterprise, its barangay, the report ID or the reviewer. */
export function filterReportRows(rows: readonly EnterpriseReportRow[], filters: ReportRowFilters) {
  const query = filters.query.trim().toLowerCase();
  return rows.filter((row) => {
    if (filters.enterpriseId !== "all" && row.enterprise.id !== filters.enterpriseId) return false;
    if (filters.submission !== "all" && row.entry.submission !== filters.submission) return false;
    if (!query) return true;
    return [row.enterprise.name, row.enterprise.barangay, row.entry.reportCode, row.entry.reviewedBy].some((value) => value?.toLowerCase().includes(query));
  });
}

export type ReportSortKey = "enterprise" | "sent" | "submission" | "review" | "reviewer";

/**
 * How each column of the report list sorts. Statuses sort in the order the product uses, not A to Z;
 * a report not sent yet and a report nobody has reviewed always go last.
 */
export const REPORT_SORT_ACCESSORS: SortAccessors<EnterpriseReportRow, ReportSortKey> = {
  enterprise: (row) => row.enterprise.name,
  sent: (row) => row.entry.sentAt,
  submission: (row) => SUBMISSION_ORDER[row.entry.submission],
  review: (row) => REVIEW_ORDER[row.entry.review],
  reviewer: (row) => row.entry.reviewedBy,
};

/** The sortable columns with their header text, in list order (the chevron column does not sort). */
export const REPORT_SORT_COLUMNS = [
  ["enterprise", "Enterprise"],
  ["sent", "Sent on"],
  ["submission", "Submission"],
  ["review", "Staff review"],
  ["reviewer", "Reviewed by"],
] as const satisfies readonly (readonly [ReportSortKey, string])[];

/** Dates start newest first; names and statuses start from the top of their order. */
export const REPORT_SORT_FIRST: Partial<Record<ReportSortKey, SortDirection>> = { sent: "descending" };

/**
 * The list opens in the order buildReportRows gives it: by submission, Missing first. A month in which
 * everyone has sent stays in arrival order, since every row then ties on submission and keeps its place.
 */
export const REPORT_DEFAULT_SORT: TableSort<ReportSortKey> = { key: "submission", direction: "ascending" };

/** The 1-based page that holds the row at `index`; the first page when the row is not listed. */
export function pageHolding(index: number, pageSize = DEFAULT_PAGE_SIZE) {
  return index < 0 ? 1 : Math.floor(index / Math.max(1, pageSize)) + 1;
}

/** The years the enterprise has been registered, newest first. */
export function historyYears(profile: Pick<EnterpriseReportProfile, "firstMonth">, today: Date) {
  const last = today.getFullYear();
  const first = Math.min(profile.firstMonth?.year ?? last, last);
  return Array.from({ length: last - first + 1 }, (_, index) => last - index);
}

/** The months of a year the enterprise was registered for, up to this month, newest first. */
export function historyMonths(profile: Pick<EnterpriseReportProfile, "firstMonth">, year: number, today: Date): MonthKey[] {
  const yearStart: MonthKey = { year, monthIndex: 0 };
  const start = profile.firstMonth && monthOrdinal(profile.firstMonth) > monthOrdinal(yearStart) ? profile.firstMonth : yearStart;
  const current = monthOfDate(today);
  const yearEnd: MonthKey = { year, monthIndex: 11 };
  const end = monthOrdinal(current) < monthOrdinal(yearEnd) ? current : yearEnd;
  const months: MonthKey[] = [];
  for (let month = end; monthOrdinal(month) >= monthOrdinal(start); month = addMonths(month, -1)) months.push(month);
  return months;
}

export type YearSummary = {
  year: number;
  submitted: number;
  /** Months already due or already sent: submitted plus missing. */
  due: number;
  pending: ReportMonthEntry[];
  missing: ReportMonthEntry[];
};

export function summarizeYear(year: number, entries: readonly ReportMonthEntry[]): YearSummary {
  const submitted = entries.filter((entry) => entry.submission === "Submitted").length;
  const missing = entries.filter((entry) => entry.submission === "Missing");
  const pending = entries.filter((entry) => entry.submission === "Pending");
  return { year, submitted, due: submitted + missing.length, pending, missing };
}

/** "November, due Dec 10", or "None in 2025". */
export function pendingNote(summary: YearSummary) {
  if (summary.pending.length === 0) return `None in ${summary.year}`;
  return summary.pending.map((entry) => `${monthName(entry.month)}, due ${formatShortDate(entry.dueAt)}`).join("; ");
}

/** "July, August", or "None in 2025". */
export function missingNote(summary: YearSummary) {
  if (summary.missing.length === 0) return `None in ${summary.year}`;
  return [...summary.missing]
    .sort((left, right) => monthOrdinal(left.month) - monthOrdinal(right.month))
    .map((entry) => monthName(entry.month))
    .join(", ");
}

export type HistorySortKey = "period" | "reportCode" | "sent" | "submission" | "review" | "reviewer";

/** How each column of the report history sorts. A month with no report, no send date or no reviewer goes last. */
export const HISTORY_SORT_ACCESSORS: SortAccessors<ReportMonthEntry, HistorySortKey> = {
  period: (entry) => monthOrdinal(entry.month),
  reportCode: (entry) => entry.reportCode,
  sent: (entry) => entry.sentAt,
  submission: (entry) => SUBMISSION_ORDER[entry.submission],
  review: (entry) => REVIEW_ORDER[entry.review],
  reviewer: (entry) => entry.reviewedBy,
};

/** Months and send dates start newest first; the other columns start from the top of their order. */
export const HISTORY_SORT_FIRST: Partial<Record<HistorySortKey, SortDirection>> = { period: "descending", sent: "descending" };

/** The history opens newest month first, the order historyMonths gives. */
export const HISTORY_DEFAULT_SORT: TableSort<HistorySortKey> = { key: "period", direction: "descending" };

/** The history page that shows a month, so a month opened from a link is in view; the first page without one. */
export function historyPageOf(entries: readonly Pick<ReportMonthEntry, "key">[], key: string | null, pageSize = DEFAULT_PAGE_SIZE) {
  return pageHolding(key ? entries.findIndex((entry) => entry.key === key) : -1, pageSize);
}

/**
 * The reports the page reads: every report of the viewed month from the month's own list (complete,
 * however many there are), and the other months from the list of all reports, which arrives later
 * and holds only the newest reports. Before it arrives, only the viewed month is known.
 */
export function mergeMonthReports(allReports: readonly IntakeReport[] | undefined, monthReports: readonly IntakeReport[], month: MonthKey): IntakeReport[] {
  const id = monthKeyId(month);
  const otherMonths = (allReports ?? []).filter((report) => {
    const reportMonth = reportMonthOf(report);
    return !reportMonth || monthKeyId(reportMonth) !== id;
  });
  return [...monthReports, ...otherMonths];
}

/** The earliest month any report covers, from the months that have reports ("2026-10"). */
export function earliestReportMonth(months: readonly { month: string }[]): MonthKey | null {
  return months.reduce<MonthKey | null>((first, entry) => minMonth(first, monthFromKeyId(entry.month)), null);
}

/** Whether a row's reviewer is still loading: only a sent report can have one. */
export function reviewerPending(entry: Pick<ReportMonthEntry, "report" | "reviewedBy">, reviewersLoading: boolean) {
  return reviewersLoading && Boolean(entry.report) && !entry.reviewedBy;
}
