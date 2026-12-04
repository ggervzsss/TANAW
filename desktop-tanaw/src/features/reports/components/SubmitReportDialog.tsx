import { ArrowRight, LockKeyhole, Send, UserRound } from "lucide-react";
import { useId, useState, type CSSProperties } from "react";
import { Alert, Button, Dialog } from "../../../ui-kit";
import type { DemoBreakdown, Metrics, ReportSubmitter } from "../../../types/enterprise";
import type { ReportDay } from "../model/daily-origins";
import { originSplit, reportDayCoverage, submitDialogTitle } from "../model/report-lifecycle";
import type { ReportSubmissionIssue } from "../model/report-workspace";
import { formatReportingPeriodLabel } from "../utils/reporting-period";
import {
  SUBMITTER_NAME_MAX_LENGTH,
  SUBMITTER_POSITION_MAX_LENGTH,
  rememberedSubmitter,
  reportSubmitterFromInput,
  submitterNameIssue,
  submitterPositionIssue,
} from "../model/report-submitter";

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
  /** Sends the report, naming the person responsible for it. */
  onConfirm: (submittedBy: ReportSubmitter) => void | Promise<void>;
  /** The name last typed on this computer, offered as a suggestion; never filled in on its own. */
  suggestedSubmitter?: ReportSubmitter | null;
};

/**
 * Asks before the month's report goes to the LGU, with the figures it will carry and what
 * happens next. Cancel takes focus first; while the report is being sent the dialog stays open.
 * The person responsible for the report types their name before it can be sent; nothing is
 * filled in for them.
 */
export function SubmitReportDialog({ period, metrics, demo, days, correction = null, isSubmitting, issue = null, onCancel, onConfirm, suggestedSubmitter }: SubmitReportDialogProps) {
  const fieldId = useId();
  const [name, setName] = useState("");
  const [position, setPosition] = useState("");
  const [nameTouched, setNameTouched] = useState(false);
  const nameIssue = submitterNameIssue(name);
  const positionIssue = submitterPositionIssue(position);
  const canSend = !nameIssue && !positionIssue;
  // Until a name is typed the message reads as guidance; once the person has left the field, or
  // typed past the limit, it reads as an error.
  const nameIsError = Boolean(nameIssue) && (nameTouched || name.length > SUBMITTER_NAME_MAX_LENGTH);
  // Read once per dialog: the name last sent from this computer, unless the caller names one.
  const [remembered] = useState(() => (suggestedSubmitter === undefined ? rememberedSubmitter() : suggestedSubmitter));
  const suggestion = remembered && !name.trim() ? remembered : null;
  const send = () => {
    if (!canSend || isSubmitting) {
      setNameTouched(true);
      return;
    }
    void onConfirm(reportSubmitterFromInput(name, position));
  };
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
          <Button className="report-submit-send" leadingIcon={<Send size={16} aria-hidden="true" />} loading={isSubmitting} disabled={!canSend} aria-describedby={canSend ? undefined : `${fieldId}-name-note`} onClick={send}>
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
      <fieldset className="report-submit-signer" disabled={isSubmitting}>
        <legend>
          <UserRound size={16} aria-hidden="true" />
          Submitted by
        </legend>
        <div className="report-submit-signer-fields">
          <div className="report-submit-signer-field">
            <label htmlFor={`${fieldId}-name`}>
              Full name <span aria-hidden="true">*</span>
            </label>
            <input
              id={`${fieldId}-name`}
              type="text"
              name="submitted-by-name"
              autoComplete="name"
              required
              aria-required="true"
              aria-invalid={nameIsError || undefined}
              aria-describedby={nameIssue ? `${fieldId}-name-note` : undefined}
              maxLength={SUBMITTER_NAME_MAX_LENGTH + 20}
              value={name}
              placeholder="Person responsible for this report"
              onChange={(event) => setName(event.target.value)}
              onBlur={() => setNameTouched(true)}
              onKeyDown={(event) => {
                if (event.key === "Enter") {
                  event.preventDefault();
                  send();
                }
              }}
            />
          </div>
          <div className="report-submit-signer-field">
            <label htmlFor={`${fieldId}-position`}>Position (optional)</label>
            <input
              id={`${fieldId}-position`}
              type="text"
              name="submitted-by-position"
              autoComplete="organization-title"
              aria-invalid={Boolean(positionIssue) || undefined}
              aria-describedby={positionIssue ? `${fieldId}-position-note` : undefined}
              maxLength={SUBMITTER_POSITION_MAX_LENGTH + 20}
              value={position}
              placeholder="e.g. Front desk officer"
              onChange={(event) => setPosition(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === "Enter") {
                  event.preventDefault();
                  send();
                }
              }}
            />
          </div>
        </div>
        {nameIssue && (
          <p id={`${fieldId}-name-note`} className="report-submit-signer-note" data-tone={nameIsError ? "error" : undefined} aria-live="polite">
            {nameIssue}
          </p>
        )}
        {positionIssue && (
          <p id={`${fieldId}-position-note`} className="report-submit-signer-note" data-tone="error" aria-live="polite">
            {positionIssue}
          </p>
        )}
        {suggestion && (
          <p className="report-submit-signer-suggestion">
            Sent last time by {suggestion.name}.{" "}
            <button
              type="button"
              className="reports-text-button"
              onClick={() => {
                setName(suggestion.name);
                setPosition(suggestion.position ?? "");
              }}
            >
              Use this name
            </button>
          </p>
        )}
      </fieldset>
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
