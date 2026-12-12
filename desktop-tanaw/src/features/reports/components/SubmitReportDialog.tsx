import { ArrowRight, CalendarCheck, ImageUp, LockKeyhole, PenLine, Send, ShieldCheck, UserRound } from "lucide-react";
import { useEffect, useId, useState, type CSSProperties, type KeyboardEvent } from "react";
import { Alert, Button, Dialog } from "../../../ui-kit";
import type { DemoBreakdown, Metrics, ReportSubmitter, ReportVerification } from "../../../types/enterprise";
import type { ReportDay } from "../model/daily-origins";
import { originSplit, reportDayCoverage, submitDialogTitle } from "../model/report-lifecycle";
import { REPORT_SUBMIT_PHASE_LABELS, type ReportSubmissionIssue, type ReportSubmitPhase } from "../model/report-workspace";
import { formatReportingPeriodLabel } from "../utils/reporting-period";
import {
  SUBMITTER_NAME_PART_MAX_LENGTH,
  SUBMITTER_POSITION_MAX_LENGTH,
  rememberedSubmitter,
  reportSubmitterFromInput,
  submitterFullName,
  submitterNameIssue,
  submitterNamePartIssue,
  submitterPositionIssue,
} from "../model/report-submitter";
import { REPORT_DECLARATION_TEXT, philippineSubmissionDate, reportSignature, reportVerification, signatureIssue, type SignatureStroke } from "../model/report-signature";
import { useSignatureUpload, type SignatureUploadState } from "../hooks/useSignatureUpload";
import { SignaturePad } from "./SignaturePad";
import { SignatureUpload } from "./SignatureUpload";

/** What the upload still needs before the report can be sent; null once a cleaned signature is confirmed. */
function uploadSignIssue(state: SignatureUploadState) {
  switch (state.status) {
    case "empty":
      return "Upload a photo or scan of your signature.";
    case "processing":
      return "TANAW is preparing your signature…";
    case "review":
      return "Check the cleaned signature.";
    case "error":
      return "Upload a clearer image of your signature to continue.";
    case "confirmed":
      return null;
  }
}

type SubmitReportDialogProps = {
  period: string;
  metrics: Metrics;
  demo: DemoBreakdown;
  days: ReportDay[];
  /** Set when the month's draft fixes a report TANAW refused. */
  correction?: { previousId: string } | null;
  isSubmitting: boolean;
  /** The stage a send is in, named on the button while it works. */
  submitPhase?: ReportSubmitPhase | null;
  /** Why the last attempt failed; shown above the actions. */
  issue?: ReportSubmissionIssue | null;
  onCancel: () => void;
  /** Sends the report, naming the person responsible for it, with the declaration they ticked and their signature. */
  onConfirm: (submittedBy: ReportSubmitter, verification: ReportVerification) => void | Promise<void>;
  /** The name last typed on this computer, offered as a suggestion; never filled in on its own. */
  suggestedSubmitter?: ReportSubmitter | null;
};

/**
 * Asks before the month's report goes to the LGU, with the figures it will carry and what
 * happens next. Cancel takes focus first; while the report is being sent the dialog stays open.
 * The person responsible for the report types their last and first name, ticks the declaration of
 * verification and signs, by uploading an image of their signature (offered first) or by drawing
 * it, before it can be sent; nothing is filled in for them. The date of submission is the Philippine date today, shown read-only:
 * TANAW records the exact time when it receives the report.
 *
 * The dialog is wide rather than tall: what the report carries sits on the left, and the steps to
 * sign it on the right, so the whole form fits without scrolling on a laptop screen.
 */
type SignatureMethod = "draw" | "upload";

/** The Philippine date today, kept current while the dialog is open past midnight. */
function usePhilippineDate() {
  const [today, setToday] = useState(() => philippineSubmissionDate());
  useEffect(() => {
    const timer = window.setInterval(() => setToday(philippineSubmissionDate()), 30_000);
    return () => window.clearInterval(timer);
  }, []);
  return today;
}

export function SubmitReportDialog({ period, metrics, demo, days, correction = null, isSubmitting, submitPhase = null, issue = null, onCancel, onConfirm, suggestedSubmitter }: SubmitReportDialogProps) {
  const fieldId = useId();
  const [lastName, setLastName] = useState("");
  const [firstName, setFirstName] = useState("");
  const [position, setPosition] = useState("");
  const [lastTouched, setLastTouched] = useState(false);
  const [firstTouched, setFirstTouched] = useState(false);
  const nameIssue = submitterNameIssue(lastName, firstName);
  const positionIssue = submitterPositionIssue(position);
  const [declared, setDeclared] = useState(false);
  const [method, setMethod] = useState<SignatureMethod>("upload");
  const [strokes, setStrokes] = useState<SignatureStroke[]>([]);
  const upload = useSignatureUpload();
  const [attempted, setAttempted] = useState(false);
  // Either way of signing counts; the one chosen is the one sent. Switching keeps the other's work.
  const signIssue = method === "draw" ? signatureIssue(strokes) : uploadSignIssue(upload.state);
  const signDone = method === "draw" ? "Signed. Use Undo or Clear to change it." : "Signature confirmed. Replace or remove it before sending.";
  const today = usePhilippineDate();
  const canSend = !nameIssue && !positionIssue && declared && !signIssue;
  // The first thing still missing, named on the disabled Send button for screen readers.
  const missingId = nameIssue ? `${fieldId}-name-note` : positionIssue ? `${fieldId}-position-note` : !declared ? `${fieldId}-declaration-note` : signIssue ? `${fieldId}-signature-note` : undefined;
  // Until a name is typed the message reads as guidance; once the person has left a field still
  // missing its part, or typed past the limit, it reads as an error and marks that field.
  const lastInvalid = submitterNamePartIssue(lastName) && (lastTouched || lastName.length > SUBMITTER_NAME_PART_MAX_LENGTH);
  const firstInvalid = submitterNamePartIssue(firstName) && (firstTouched || firstName.length > SUBMITTER_NAME_PART_MAX_LENGTH);
  const nameIsError = Boolean(nameIssue) && (lastInvalid || firstInvalid);
  // Read once per dialog: the name last sent from this computer, unless the caller names one. It
  // is offered only when both parts were recorded; a single full name is never split by guesswork.
  const [remembered] = useState(() => (suggestedSubmitter === undefined ? rememberedSubmitter() : suggestedSubmitter));
  const suggestion = remembered?.firstName && remembered.lastName && !lastName.trim() && !firstName.trim() ? { firstName: remembered.firstName, lastName: remembered.lastName, position: remembered.position ?? "" } : null;
  const send = () => {
    if (!canSend || isSubmitting) {
      setLastTouched(true);
      setFirstTouched(true);
      setAttempted(true);
      return;
    }
    const signature = method === "upload" && upload.state.status === "confirmed" ? upload.state.processed.signature : reportSignature(strokes);
    void onConfirm(reportSubmitterFromInput(lastName, firstName, position), reportVerification(signature));
  };
  const nameField = (part: "last" | "first") => {
    const last = part === "last";
    return (
      <div className="report-submit-field">
        <label htmlFor={`${fieldId}-${part}-name`}>
          {last ? "Last name" : "First name"} <span aria-hidden="true">*</span>
        </label>
        <input
          id={`${fieldId}-${part}-name`}
          type="text"
          name={last ? "submitted-by-last-name" : "submitted-by-first-name"}
          autoComplete={last ? "family-name" : "given-name"}
          required
          aria-required="true"
          aria-invalid={(last ? lastInvalid : firstInvalid) || undefined}
          aria-describedby={nameIssue ? `${fieldId}-name-note` : undefined}
          maxLength={SUBMITTER_NAME_PART_MAX_LENGTH + 20}
          value={last ? lastName : firstName}
          placeholder={last ? "e.g. Dela Cruz" : "e.g. Juan"}
          onChange={(event) => (last ? setLastName : setFirstName)(event.target.value)}
          onBlur={() => (last ? setLastTouched : setFirstTouched)(true)}
          onKeyDown={sendOnEnter}
        />
      </div>
    );
  };
  const sendOnEnter = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === "Enter") {
      event.preventDefault();
      send();
    }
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
  const signatureNote = (
    <p id={`${fieldId}-signature-note`} className="report-submit-hint signature-pad-note" data-tone={signIssue ? (attempted || (method === "upload" && upload.state.status === "error") ? "error" : undefined) : "done"} aria-live="polite">
      {signIssue ?? signDone}
    </p>
  );
  return (
    <Dialog
      size="xl"
      accent="thread"
      title={submitDialogTitle(period, Boolean(correction))}
      description={correction ? `It replaces ${correction.previousId}, which TANAW did not accept.` : undefined}
      onClose={onCancel}
      dismissible={!isSubmitting}
      closeOnBackdrop={!isSubmitting}
      initialFocus="[data-submit-cancel]"
      className="report-submit-dialog"
      bodyClassName="report-submit-body"
      footer={
        <>
          <Button variant="secondary" data-submit-cancel onClick={onCancel} disabled={isSubmitting}>
            Cancel
          </Button>
          <Button className="report-submit-send" leadingIcon={<Send size={16} aria-hidden="true" />} loading={isSubmitting} disabled={!canSend} aria-describedby={canSend ? undefined : missingId} onClick={send}>
            {isSubmitting && submitPhase ? REPORT_SUBMIT_PHASE_LABELS[submitPhase] : issue?.canRetry ? "Try again" : "Send report"}
          </Button>
        </>
      }
    >
      <div className="report-submit-layout">
        <aside className="report-submit-report" aria-label="What this report carries">
          <dl className="report-submit-summary tanaw-stagger">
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
              <LockKeyhole size={15} aria-hidden="true" />
              <span>After you send it, you can't edit this report. Once TANAW accepts it, it can't be replaced, so check the figures first.</span>
            </p>
            <p className="report-submit-copy">
              <ArrowRight size={15} aria-hidden="true" />
              <span>
                <strong>What happens next:</strong> Staff in the City Tourism Office will review it.
              </span>
            </p>
          </div>
        </aside>
        <div className="report-submit-sign">
          <fieldset className="report-submit-step report-submit-signer" disabled={isSubmitting}>
            <legend className="report-submit-step-title">
              <UserRound size={16} aria-hidden="true" />
              Submitted by
            </legend>
            <div className="report-submit-signer-fields">
              {nameField("last")}
              {nameField("first")}
              <div className="report-submit-field">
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
                  onKeyDown={sendOnEnter}
                />
              </div>
              <div className="report-submit-field report-submit-date" role="group" aria-labelledby={`${fieldId}-date-label`}>
                <p id={`${fieldId}-date-label`} className="report-submit-field-label">
                  Date of submission
                </p>
                <p className="report-submit-date-value" title="Philippine Standard Time. TANAW records the exact time when it receives the report.">
                  <CalendarCheck size={15} aria-hidden="true" />
                  <span data-submission-date>{today}</span>
                </p>
              </div>
            </div>
            {nameIssue && (
              <p id={`${fieldId}-name-note`} className="report-submit-hint" data-tone={nameIsError ? "error" : undefined} aria-live="polite">
                {nameIssue}
              </p>
            )}
            {positionIssue && (
              <p id={`${fieldId}-position-note`} className="report-submit-hint" data-tone="error" aria-live="polite">
                {positionIssue}
              </p>
            )}
            {suggestion && (
              <p className="report-submit-hint report-submit-signer-suggestion">
                Sent last time by {submitterFullName(suggestion.firstName, suggestion.lastName)}.{" "}
                <button
                  type="button"
                  className="reports-text-button"
                  onClick={() => {
                    setLastName(suggestion.lastName);
                    setFirstName(suggestion.firstName);
                    setPosition(suggestion.position);
                  }}
                >
                  Use this name
                </button>
              </p>
            )}
            <p className="report-submit-hint">Dated in Philippine Standard Time. TANAW records the exact time when it receives the report.</p>
          </fieldset>
          <section className="report-submit-step report-submit-declaration" aria-labelledby={`${fieldId}-declaration-title`}>
            <h3 id={`${fieldId}-declaration-title`} className="report-submit-step-title">
              <ShieldCheck size={16} aria-hidden="true" />
              Declaration of Verification
            </h3>
            <label className="report-submit-declare" data-invalid={(attempted && !declared) || undefined}>
              <input
                type="checkbox"
                name="declaration-of-verification"
                required
                aria-required="true"
                aria-invalid={(attempted && !declared) || undefined}
                aria-describedby={!declared ? `${fieldId}-declaration-note` : undefined}
                checked={declared}
                disabled={isSubmitting}
                onChange={(event) => setDeclared(event.target.checked)}
              />
              <span>{REPORT_DECLARATION_TEXT}</span>
            </label>
            {!declared && (
              <p id={`${fieldId}-declaration-note`} className="report-submit-hint" data-tone={attempted ? "error" : undefined} aria-live="polite">
                Tick the declaration to confirm you checked this report.
              </p>
            )}
          </section>
          <section className="report-submit-step report-submit-signature" aria-labelledby={`${fieldId}-signature-title`}>
            <div className="report-submit-signature-head">
              <h3 id={`${fieldId}-signature-title`} className="report-submit-step-title">
                <PenLine size={16} aria-hidden="true" />
                Electronic signature <span className="report-submit-required" aria-hidden="true">*</span>
              </h3>
              <div className="report-submit-methods" role="radiogroup" aria-label="How to sign">
                {(
                  [
                    ["upload", "Upload", ImageUp],
                    ["draw", "Draw", PenLine],
                  ] as const
                ).map(([value, label, Icon]) => (
                  <label key={value} className="report-submit-method" data-selected={method === value || undefined}>
                    <input type="radio" name={`${fieldId}-signature-method`} value={value} checked={method === value} disabled={isSubmitting} onChange={() => setMethod(value)} />
                    <Icon size={15} aria-hidden="true" />
                    {label === "Draw" ? "Draw signature" : "Upload signature"}
                  </label>
                ))}
              </div>
            </div>
            <div className="report-submit-signature-body" data-method={method}>
              {method === "draw" ? (
                <SignaturePad
                  strokes={strokes}
                  onChange={setStrokes}
                  disabled={isSubmitting}
                  labelledBy={`${fieldId}-signature-title`}
                  describedBy={`${fieldId}-signature-note`}
                  note={signatureNote}
                />
              ) : (
                <SignatureUpload
                  upload={upload}
                  disabled={isSubmitting}
                  labelledBy={`${fieldId}-signature-title`}
                  describedBy={`${fieldId}-signature-note`}
                  note={signatureNote}
                />
              )}
            </div>
          </section>
          {issue && (
            <Alert tone="danger" className="report-submit-issue">
              {issue.message}
            </Alert>
          )}
        </div>
      </div>
    </Dialog>
  );
}
