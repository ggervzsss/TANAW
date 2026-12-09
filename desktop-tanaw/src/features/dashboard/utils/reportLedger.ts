import { formatReportAttraction } from "../../../utils/attractions";
import type { LocalReportSubmissionRecord } from "../../camera/services/ml-service";
import type { DemoBreakdown, Metrics, ReportRecord, SystemLogPeriod } from "../../../types/enterprise";
import { countingFromPayload } from "../../reports/model/report-workspace";
import { reportSubmitterFrom } from "../../reports/model/report-submitter";

export function reportFromLocalSubmission(submission: LocalReportSubmissionRecord): ReportRecord {
  const payload = submission.payload;
  const payloadStatus = typeof payload.status === "string" && isReportStatus(payload.status) ? payload.status : "Submitted";
  const payloadNotes = typeof payload.notes === "string" ? payload.notes : undefined;
  const metrics = metricsFromLocalSubmission(submission);

  return {
    id: submission.report_id,
    attractionType: formatReportAttraction(payload.attractionCode, payload.attractionDescription),
    date: submission.period,
    status: payloadStatus,
    entries: metrics.entries,
    exits: metrics.exits,
    peak: metrics.peak,
    unique: metrics.unique,
    counting: metrics.counting,
    period: periodFromValue(submission.period),
    demo: demoFromPayload(payload.demo),
    notes: payloadNotes ?? submission.notes ?? "",
    submittedAt: submission.submitted_at,
    syncStatus: submission.sync_status,
    submittedBy: reportSubmitterFrom(submission.submitted_by_name, submission.submitted_by_position, submission.submitted_by_first_name, submission.submitted_by_last_name),
  };
}

function metricsFromLocalSubmission(submission: LocalReportSubmissionRecord): Metrics {
  const counting = countingFromPayload(submission.payload.counting);
  if (counting) return { entries: submission.entries, exits: submission.exits, peak: submission.peak_occupancy, unique: submission.unique_count, counting };
  const payloadMetrics = submission.payload.metrics;
  if (payloadMetrics && typeof payloadMetrics === "object") {
    const metrics = payloadMetrics as Record<string, unknown>;
    const entries = nonNegativeInteger(metrics.entries);
    const exits = nonNegativeInteger(metrics.exits);
    const peak = nonNegativeInteger(metrics.peak ?? metrics.peakOccupancy ?? metrics.peak_occupancy);
    const unique = nonNegativeInteger(metrics.unique ?? metrics.uniqueCount ?? metrics.unique_count);
    if (entries !== null && exits !== null && peak !== null && unique !== null) {
      return { entries, exits, peak, unique };
    }
  }

  return {
    entries: submission.entries,
    exits: submission.exits,
    peak: submission.peak_occupancy,
    unique: submission.unique_count,
  };
}

export function emptyDemo(): DemoBreakdown {
  return {
    thisProvMale: "",
    thisProvFemale: "",
    otherProvMale: "",
    otherProvFemale: "",
    foreignMale: "",
    foreignFemale: "",
  };
}

export function metricsFromReport(report: ReportRecord): Metrics {
  return {
    entries: report.entries,
    exits: report.exits ?? null,
    peak: report.peak ?? null,
    unique: report.unique,
    counting: report.counting,
  };
}

export function sortReportsBySubmittedAt(reports: ReportRecord[]) {
  return [...reports].sort((first, second) => reportTimestamp(second) - reportTimestamp(first));
}

function demoFromPayload(value: unknown): DemoBreakdown {
  const fallback = emptyDemo();
  if (!value || typeof value !== "object") return fallback;

  const payload = value as Partial<Record<keyof DemoBreakdown, unknown>>;
  return {
    thisProvMale: stringValue(payload.thisProvMale),
    thisProvFemale: stringValue(payload.thisProvFemale),
    thisProvUnspecified: stringValue(payload.thisProvUnspecified),
    otherProvMale: stringValue(payload.otherProvMale),
    otherProvFemale: stringValue(payload.otherProvFemale),
    foreignMale: stringValue(payload.foreignMale),
    foreignFemale: stringValue(payload.foreignFemale),
  };
}

function periodFromValue(value: string): SystemLogPeriod {
  return value || "Current Period";
}

function isReportStatus(value: string) {
  return ["Submitted", "Consolidated", "Draft"].includes(value);
}

function stringValue(value: unknown) {
  return typeof value === "string" ? value : typeof value === "number" && Number.isInteger(value) && value >= 0 ? String(value) : "";
}

function nonNegativeInteger(value: unknown) {
  if (typeof value === "number" && Number.isInteger(value) && value >= 0) return value;
  if (typeof value === "string" && /^\d+$/.test(value.trim())) return Number(value);
  return null;
}

function reportTimestamp(report: ReportRecord) {
  const timestamp = Date.parse(report.submittedAt ?? report.date);
  return Number.isNaN(timestamp) ? 0 : timestamp;
}
