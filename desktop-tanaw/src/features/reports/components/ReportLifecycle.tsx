import { useId } from "react";
import { LifeBuoy, PencilLine, XCircle } from "lucide-react";
import { Button } from "../../../ui-kit";
import type { ReportRecord } from "../../../types/enterprise";
import type { SystemTimeFormat } from "../../../utils/date-time";
import { formatReportingPeriodLabel } from "../utils/reporting-period";
import { ReportSubmitterLine } from "./ReportSubmitterLine";
import { canReopenReport, reportReference, reviewState, sentConfirmationText, staffActionLine, type ReportLifecycle } from "../model/report-lifecycle";

const DRAFT_SUBTITLE = "Create and manage your monthly tourism reports.";

/**
 * The line under the report title: for a sent month, when it was sent, its reference and where
 * Staff's review stands. It stays in place, so the confirmation lasts after the dialog closes.
 */
export function ReportStatusLine({ lifecycle, timeFormat }: { lifecycle: ReportLifecycle; timeFormat: SystemTimeFormat }) {
  if (lifecycle.kind === "draft") return <p>{DRAFT_SUBTITLE}</p>;
  if (lifecycle.kind === "correcting") {
    return (
      <p className="report-status-line" data-lifecycle-focus tabIndex={-1}>
        <span className="report-status-line-text">{`Draft · Fixes ${reportReference(lifecycle.previous)}`}</span>
      </p>
    );
  }
  const review = reviewState(lifecycle.report);
  return (
    <p className="report-status-line" role="status" data-lifecycle-focus tabIndex={-1}>
      <span className="report-status-line-text">{sentConfirmationText(lifecycle.report, timeFormat)}</span>
      <span className="report-review-pill" data-tone={review.tone}>
        {review.text}
      </span>
      <ReportSubmitterLine submittedBy={lifecycle.report.submittedBy} className="report-status-line-submitter" />
      <StaffActionLine line={staffActionLine(lifecycle.report, timeFormat)} />
    </p>
  );
}

/** "Consolidated by Maria Santos · LGU Staff · on Dec 9, 2026, 3:40 PM", on its own line under the confirmation. */
function StaffActionLine({ line }: { line: ReturnType<typeof staffActionLine> }) {
  if (!line) return null;
  if (!line.name)
    return (
      <span className="report-status-line-staff" data-empty="">
        {line.label}: <span>Not recorded</span>
      </span>
    );
  const text = `${line.label} ${line.name}${line.detail ? ` · ${line.detail}` : ""}`;
  return (
    <span className="report-status-line-staff" title={text}>
      {line.label} <strong>{line.name}</strong>
      {line.detail && <span>{` · ${line.detail}`}</span>}
    </span>
  );
}

type BannerProps = {
  lifecycle: ReportLifecycle;
  reports: ReportRecord[];
  /** The report being reopened right now, if any. */
  reopeningReportId: string | null;
  reopenIssue: string | null;
  onCorrect: (report: ReportRecord) => void;
  onAskForHelp: (report: ReportRecord) => void;
};

/**
 * What a report TANAW refused needs, at the top of the report: TANAW's reason for refusing it and
 * the way forward. While the month is fixed, the reason stays in view above the draft.
 */
export function ReportLifecycleBanner({ lifecycle, reports, reopeningReportId, reopenIssue, onCorrect, onAskForHelp }: BannerProps) {
  const headingId = useId();
  if (lifecycle.kind === "upload_rejected") {
    const report = lifecycle.report;
    const canFix = canReopenReport(report, reports);
    return (
      <section className="report-lifecycle-banner" data-tone="rejected" aria-labelledby={headingId}>
        <XCircle className="report-lifecycle-icon" aria-hidden="true" />
        <div className="report-lifecycle-body">
          <h3 id={headingId} data-lifecycle-focus tabIndex={-1}>
            TANAW did not accept this report
          </h3>
          <p>It is saved on this computer, but LGU Staff have not received it. TANAW will not try to send it again on its own.</p>
          <Reason text={report.rejectionReason} label="Message from TANAW" missing="TANAW did not say why." />
          <p className="report-lifecycle-meta">{`Reference ${reportReference(report)}`}</p>
          {reopenIssue && (
            <p className="report-lifecycle-issue" role="alert">
              {reopenIssue}
            </p>
          )}
        </div>
        <div className="report-lifecycle-actions">
          {canFix && (
            <Button leadingIcon={<PencilLine size={16} aria-hidden="true" />} loading={reopeningReportId === report.id} onClick={() => onCorrect(report)}>
              Fix and send again
            </Button>
          )}
          <Button variant="secondary" leadingIcon={<LifeBuoy size={16} aria-hidden="true" />} onClick={() => onAskForHelp(report)}>
            Ask IT for help
          </Button>
        </div>
      </section>
    );
  }
  if (lifecycle.kind === "correcting") {
    const { previous } = lifecycle;
    const month = formatReportingPeriodLabel(previous.period ?? previous.date);
    return (
      <section className="report-lifecycle-banner" data-tone="rejected" data-state="correcting" aria-labelledby={headingId}>
        <PencilLine className="report-lifecycle-icon" aria-hidden="true" />
        <div className="report-lifecycle-body">
          <h3 id={headingId} data-lifecycle-focus tabIndex={-1}>
            {`You are fixing the ${month} report TANAW did not accept`}
          </h3>
          <p>{`TANAW did not accept ${reportReference(previous)}.`}</p>
          <Reason text={previous.rejectionReason} label="Message from TANAW" missing="TANAW did not say why." />
          <p className="report-lifecycle-meta">{`It starts from ${reportReference(previous)}'s figures. When it is right, submit it again.`}</p>
        </div>
      </section>
    );
  }
  return null;
}

/**
 * Other months whose report TANAW refused, so a refused report is found from whichever month is
 * open.
 */
export function ReportsNeedingAction({ reports, onOpen }: { reports: ReportRecord[]; onOpen: (report: ReportRecord) => void }) {
  if (!reports.length) return null;
  return (
    <ul className="report-attention-list" aria-label="Reports that need your attention">
      {reports.map((report) => {
        const month = formatReportingPeriodLabel(report.period ?? report.date);
        return (
          <li key={report.id} data-tone="rejected">
            <XCircle aria-hidden="true" />
            <span>{`TANAW did not accept your ${month} report.`}</span>
            <Button variant="secondary" size="sm" onClick={() => onOpen(report)}>
              Open {month}
            </Button>
          </li>
        );
      })}
    </ul>
  );
}

function Reason({ text, label, missing }: { text: string | null | undefined; label: string; missing: string }) {
  const reason = text?.trim();
  if (!reason) return <p>{missing}</p>;
  return (
    <figure className="report-lifecycle-reason">
      <figcaption>{label}</figcaption>
      <blockquote>{reason}</blockquote>
    </figure>
  );
}
