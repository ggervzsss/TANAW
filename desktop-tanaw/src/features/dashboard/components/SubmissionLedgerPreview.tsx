import { ArrowRight, Check, FileText } from "lucide-react";
import { Link } from "react-router-dom";
import type { ReportRecord } from "../../../types/enterprise";
import { routePaths } from "../../../app/router/routePaths";
import { ReportListLoading } from "./DashboardSkeleton";
import { useSkeletonReveal } from "../../../ui-kit/lib/skeleton";
import { isUploadRejected } from "../../reports/model/report-lifecycle";
import { REPORTING_STATUS_TONE, isSubmittedStatus, reportingStatus } from "../../reports/model/report-status";

type LedgerProps = {
  reports: ReportRecord[];
  enterpriseName: string;
  /** True until the first list of saved reports arrives. */
  loading?: boolean;
  onPreviewReport: (report: ReportRecord) => void;
};

/**
 * Recent Reports runs the full width under Visitor Traffic and Monitored Locations and shows only
 * the latest report, so it never scrolls; "View all" opens every report in Reports.
 */
export function SubmissionLedgerPreview({ reports, enterpriseName, loading = false, onPreviewReport }: LedgerProps) {
  const reveal = useSkeletonReveal(loading);
  const entries = reports.slice(0, 1).map((report) => ({
    id: report.id,
    title: `Tourism Report, ${report.date}`,
    period: report.period ?? report.date,
    sentTo: sentToLabel(report),
    date: report.date,
    // The same four statuses as Reports History: Pending, Submitted, Missing or Consolidated.
    status: reportingStatus("history", report),
    preview: () => onPreviewReport(report),
  }));
  return (
    <section className="dash-reports" aria-labelledby="dash-reports-title">
      <div className="dash-section-head dash-section-head-row">
        <div>
          <h2 id="dash-reports-title" className="dash-section-title">
            Recent Reports
          </h2>
          <p className="dash-section-sub">
            Latest tourism report from <b>{enterpriseName}</b> site
          </p>
        </div>
        <Link to={routePaths.enterpriseReports} className="dash-link">
          View all <ArrowRight size={18} aria-hidden="true" />
        </Link>
      </div>
      {loading ? (
        <ReportListLoading label="Loading recent reports" />
      ) : entries.length ? (
        <>
          <div className="dash-report-columns" aria-hidden="true">
            <span>Report</span>
            <span>Sent to</span>
            <span>Date</span>
            <span>Status</span>
          </div>
          <div className={reveal ? `dash-report-list ${reveal}` : "dash-report-list"} role="region" aria-label="Recent report list">
            {entries.map((entry, index) => (
              <button
                key={entry.id + index}
                type="button"
                className="dash-report-row"
                onClick={entry.preview}
                aria-label={`Tourism Report for ${entry.period}, sent to ${entry.sentTo} on ${entry.date}, ${entry.status}`}
              >
                <span className="dash-report-name">
                  <span className="dash-report-icon" aria-hidden="true">
                    <FileText size={18} />
                  </span>
                  <strong>{entry.title}</strong>
                </span>
                <span className="dash-report-cell">{entry.sentTo}</span>
                <span className="dash-report-cell">{entry.date}</span>
                <span className="dash-report-status">
                  <span className="dash-badge" data-tone={REPORTING_STATUS_TONE[entry.status]}>
                    {isSubmittedStatus(entry.status) && <Check size={13} aria-hidden="true" />}
                    {entry.status}
                  </span>
                </span>
              </button>
            ))}
          </div>
        </>
      ) : (
        <p className="dash-report-empty" role="status">
          Submitted tourism reports will appear here.
        </p>
      )}
    </section>
  );
}

/** Where the report is: still on this computer, refused by TANAW, or with the LGU. */
function sentToLabel(report: ReportRecord) {
  if (report.syncStatus === "pending_cloud_sync") return "Waiting to send";
  if (isUploadRejected(report)) return "Not accepted by TANAW";
  return "LGU";
}
