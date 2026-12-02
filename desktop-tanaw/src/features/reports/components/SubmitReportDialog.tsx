import { ArrowRight, LockKeyhole, Send } from "lucide-react";
import type { CSSProperties } from "react";
import { Alert, Button, Dialog } from "../../../ui-kit";
import type { DemoBreakdown, Metrics } from "../../../types/enterprise";
import type { ReportDay } from "../model/daily-origins";
import { originSplit, reportDayCoverage, submitDialogTitle } from "../model/report-lifecycle";
import type { ReportSubmissionIssue } from "../model/report-workspace";
import { formatReportingPeriodLabel } from "../utils/reporting-period";

type SubmitReportDialogProps = {
  period: string;
  metrics: Metrics;
  demo: DemoBreakdown;
  days: ReportDay[];
  /** Set when the month's draft fixes a report TANAW refused. */
  correction?: { previousId: string } | null;
  isSubmitting: boolean;
  /** Why the last attempt failed; shown above the actions. */
  issue?: ReportSubmissionIssue | null;
  onCancel: () => void;
  onConfirm: () => void | Promise<void>;
};

/**
 * Asks before the month's report goes to the LGU, with the figures it will carry and what
 * happens next. Cancel takes focus first; while the report is being sent the dialog stays open.
 */
export function SubmitReportDialog({ period, metrics, demo, days, correction = null, isSubmitting, issue = null, onCancel, onConfirm }: SubmitReportDialogProps) {
  const origins = originSplit(demo);
  const coverage = reportDayCoverage(days);
  const originRows: Array<[string, number]> = [
    ["This city", origins.thisCity],
    ["Other cities in the province", origins.otherCities],
    ["Other provinces", origins.otherProvinces],
    ["Foreign", origins.foreign],
  ];
  const originTotal = originRows.reduce((total, [, value]) => total + value, 0);
  return (
    <Dialog
      size="md"
      accent="thread"
      title={submitDialogTitle(period, Boolean(correction))}
      description={correction ? `It replaces ${correction.previousId}, which TANAW did not accept.` : undefined}
      onClose={onCancel}
      dismissible={!isSubmitting}
      closeOnBackdrop={!isSubmitting}
      initialFocus="[data-submit-cancel]"
      className="report-submit-dialog"
      footer={
        <>
          <Button variant="secondary" data-submit-cancel onClick={onCancel} disabled={isSubmitting}>
            Cancel
          </Button>
          <Button className="report-submit-send" leadingIcon={<Send size={16} aria-hidden="true" />} loading={isSubmitting} onClick={() => void onConfirm()}>
            {issue?.canRetry ? "Try again" : "Send report"}
          </Button>
        </>
      }
    >
      <dl className="report-submit-summary tanaw-stagger" aria-label="What this report carries">
        <div className="report-submit-headline">
          <dt>Visitors counted</dt>
          <dd>{metrics.unique.toLocaleString()}</dd>
        </div>
        <div className="report-submit-facts">
          <div>
            <dt>Reporting period</dt>
            <dd>{formatReportingPeriodLabel(period)}</dd>
          </div>
          {coverage.total > 0 && (
            <div>
              <dt>Days included</dt>
              <dd>
                {coverage.total.toLocaleString()} days · {coverage.counted.toLocaleString()} with visitors counted
              </dd>
            </div>
          )}
        </div>
        {metrics.unique > 0 && (
          <div className="report-submit-origins">
            <dt>Where visitors came from</dt>
            <dd>
              <ul>
                {originRows.map(([label, value]) => (
                  <li key={label} style={{ "--report-origin-share": originTotal > 0 ? value / originTotal : 0 } as CSSProperties}>
                    <span>{label}</span>
                    <span>{value.toLocaleString()}</span>
                    <span className="report-submit-origin-bar" aria-hidden="true" />
                  </li>
                ))}
              </ul>
            </dd>
          </div>
        )}
      </dl>
      <div className="report-submit-notes">
        <p className="report-submit-copy">
          <LockKeyhole size={16} aria-hidden="true" />
          <span>After you send it, you can't edit this report. Once TANAW accepts it, it can't be replaced, so check the figures first.</span>
        </p>
        <p className="report-submit-copy">
          <ArrowRight size={16} aria-hidden="true" />
          <span>
            <strong>What happens next:</strong> Staff in the City Tourism Office will review it.
          </span>
        </p>
      </div>
      {issue && (
        <Alert tone="danger" className="report-submit-issue">
          {issue.message}
        </Alert>
      )}
    </Dialog>
  );
}
