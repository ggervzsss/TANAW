import { useQuery } from "@tanstack/react-query";
import { CircleCheck, ShieldAlert, ShieldCheck } from "lucide-react";
import type { ApiReportVerification } from "@/contracts/api";
import { operationalReportsQueryKey } from "@/app/hooks/useOperationalSync";
import { useSystemDisplayPreferences } from "@/shared/providers/systemDisplayPreferences";
import { getIntakeReportVerification } from "@/shared/services/operationalSync";
import type { IntakeReport } from "@/shared/types";
import { Button, Skeleton } from "@/shared/ui-kit";
import { reportSubmitter, reportSubmitterAccountEmail, sentFromAccountLine } from "../model/reportSubmitter";
import {
  VERIFICATION_NOT_RECORDED,
  hasSignedDeclaration,
  receivedAtOf,
  signatureDrawing,
  signatureImageSource,
  signatureMethodText,
  staffActionText,
  verificationDateTime,
} from "../model/submissionVerification";

type SubmissionVerificationProps = {
  report: IntakeReport;
  /** The declaration and signature, already loaded; for tests and previews. Loaded from TANAW when left out. */
  verification?: ApiReportVerification | null;
};

/** Reads the declaration and signature for one report; only reports sent with them have any to read. */
function useReportVerification(report: IntakeReport, preset: ApiReportVerification | null | undefined) {
  return useQuery({
    queryKey: [...operationalReportsQueryKey, report.id, "verification"],
    queryFn: ({ signal }) => getIntakeReportVerification(report.id, { signal }),
    enabled: preset === undefined && hasSignedDeclaration(report),
    staleTime: 5 * 60_000,
  });
}

/**
 * Who vouched for the report and how, read in order: who sent it and when, the Declaration of
 * Verification they acknowledged, their electronic signature, and their notes; then which LGU
 * accounts accepted and consolidated it. Everything here is read only.
 */
export function SubmissionVerification({ report, verification: preset }: SubmissionVerificationProps) {
  const { dateFormat, timeFormat } = useSystemDisplayPreferences();
  const query = useReportVerification(report, preset);
  const verification = preset === undefined ? query.data : preset;
  const signed = hasSignedDeclaration(report);
  const loading = preset === undefined && signed && query.isPending;
  // A failed refresh keeps what already loaded: only a first load that failed counts as failed.
  const failed = preset === undefined && signed && query.isError && query.data === undefined;

  const submitter = reportSubmitter(report);
  const email = reportSubmitterAccountEmail(report);
  const notes = report.notes?.trim();
  const accepted = staffActionText(report.reviewedBy, dateFormat, timeFormat);
  const consolidated = staffActionText(report.consolidatedBy, dateFormat, timeFormat);
  const received = verificationDateTime(receivedAtOf(report), dateFormat, timeFormat);
  const headingId = `${report.id}-verification`;

  const declaration = (() => {
    if (!signed) return <NotRecorded />;
    if (loading) return <LoadingLines />;
    if (failed || !verification?.declaration) return <Unavailable failed={failed} onRetry={() => void query.refetch()} />;
    return (
      <div className="tanaw-verification-declaration">
        <blockquote>{verification.declaration.text}</blockquote>
        <span className="tanaw-verification-ack">
          <CircleCheck size={14} aria-hidden="true" />
          Acknowledged by the submitter
        </span>
      </div>
    );
  })();

  const signature = (() => {
    if (!signed) return <NotRecorded />;
    if (loading) return <Skeleton className="aspect-10/3 w-full rounded-tanaw-md" label="Loading the signature" />;
    if (failed) return <Unavailable failed onRetry={() => void query.refetch()} />;
    const drawing = signatureDrawing(verification?.signature);
    const image = signatureImageSource(verification?.signature);
    if (!drawing && !image) return <NotRecorded />;
    const name = submitter?.name;
    const label = name ? `Electronic signature of ${name}` : "Electronic signature";
    return (
      <figure className="tanaw-verification-signature">
        {/* Signed on paper: the same light sheet in both themes, so any ink colour stays legible. */}
        <div className="tanaw-verification-paper">
          <svg viewBox="0 0 600 180" aria-hidden="true" focusable="false" className="tanaw-verification-paper-line">
            <line x1="28" x2="572" y1="140" y2="140" />
          </svg>
          {drawing ? (
            <svg viewBox={drawing.viewBox} role="img" aria-label={label} className="tanaw-verification-ink" data-report-signature>
              {drawing.paths.map((path, index) => (
                <path key={index} d={path} fill="none" stroke="currentColor" strokeWidth={3.25} strokeLinecap="round" strokeLinejoin="round" />
              ))}
            </svg>
          ) : (
            <img src={image!} alt={label} className="tanaw-verification-image" data-report-signature draggable={false} />
          )}
        </div>
        <figcaption>
          <span className="tanaw-verification-signer">{name ?? "The submitter"}</span>
          <span className="tanaw-verification-signed">
            {[submitter?.position, signatureMethodText(verification?.signature)].filter(Boolean).join(" · ")}
          </span>
        </figcaption>
      </figure>
    );
  })();

  return (
    <section aria-labelledby={headingId} className="tanaw-verification" data-submission-verification>
      <h3 id={headingId} className="tanaw-verification-title">
        <ShieldCheck size={18} aria-hidden="true" />
        Submission verification
      </h3>
      <dl className="tanaw-verification-list">
        <div className="tanaw-verification-item" data-span="full" data-area="submitter">
          <dt>Submitted by</dt>
          <dd>
            {submitter ? <span className="tanaw-verification-name">{submitter.name}</span> : <NotRecorded />}
            {email && <span className="tanaw-verification-meta">{sentFromAccountLine(email)}</span>}
          </dd>
        </div>
        <div className="tanaw-verification-item" data-area="position">
          <dt>Position</dt>
          <dd>{submitter?.position ? submitter.position : <NotRecorded text={submitter ? "Not given" : VERIFICATION_NOT_RECORDED} />}</dd>
        </div>
        <div className="tanaw-verification-item" data-area="date">
          <dt>Date and time submitted</dt>
          <dd>
            <span className="block tabular-nums">{received}</span>
            <span className="tanaw-verification-meta" title="Recorded by TANAW when it received the report">
              Philippine Standard Time
            </span>
          </dd>
        </div>
        <div className="tanaw-verification-item" data-span="full" data-group="attest" data-area="declaration">
          <dt>Declaration of Verification</dt>
          <dd>{declaration}</dd>
        </div>
        <div className="tanaw-verification-item" data-span="full" data-pair="attest" data-area="signature">
          <dt>Electronic signature</dt>
          <dd>{signature}</dd>
        </div>
        <div className="tanaw-verification-item" data-span="full" data-group="notes" data-area="notes">
          <dt>Submission notes</dt>
          <dd>{notes ? <p className="tanaw-verification-notes">{notes}</p> : <NotRecorded text="No notes were sent with this report." />}</dd>
        </div>
        {accepted && (
          <div className="tanaw-verification-item" data-span="full" data-group="trail" data-area="accepted">
            <dt>Accepted by</dt>
            <dd className="tabular-nums">{accepted}</dd>
          </div>
        )}
        {(consolidated || report.status === "Consolidated") && (
          <div className="tanaw-verification-item" data-span="full" data-group={accepted ? undefined : "trail"} data-area="consolidated">
            <dt>Consolidated by</dt>
            <dd className="tabular-nums">{consolidated ?? <NotRecorded />}</dd>
          </div>
        )}
      </dl>
      {verification && <IntegrityNote verification={verification} />}
    </section>
  );
}

function NotRecorded({ text = VERIFICATION_NOT_RECORDED }: { text?: string }) {
  return <span className="block font-normal text-(--tanaw-text-muted)">{text}</span>;
}

function LoadingLines() {
  return (
    <span className="block space-y-2" role="status" aria-label="Loading the declaration">
      <Skeleton className="h-3.5 w-full" />
      <Skeleton className="h-3.5 w-11/12" />
      <Skeleton className="h-3.5 w-2/3" />
    </span>
  );
}

function Unavailable({ failed, onRetry }: { failed: boolean; onRetry: () => void }) {
  if (!failed) return <NotRecorded />;
  return (
    <span className="flex flex-wrap items-center gap-x-3 gap-y-1 font-normal text-(--tanaw-text-muted)">
      Couldn&apos;t load this part of the record.
      <Button size="sm" variant="ghost" onClick={onRetry}>
        Try again
      </Button>
    </span>
  );
}

/**
 * Whether the declaration, signature and figures are still exactly as TANAW received them. This is
 * a SHA-256 check TANAW keeps on its own record, not a certificate-based digital signature.
 */
function IntegrityNote({ verification }: { verification: ApiReportVerification }) {
  if (!verification.submissionSha256) return null;
  // TANAW took a fingerprint but could not check it, because part of the signed record is missing.
  if (verification.recordIntact === null)
    return (
      <p role="alert" className="tanaw-verification-integrity" data-tone="warning">
        <ShieldAlert size={16} aria-hidden="true" />
        TANAW could not check this record against what it received. Ask IT to check it before relying on it.
      </p>
    );
  if (verification.recordIntact === false)
    return (
      <p role="alert" className="tanaw-verification-integrity" data-tone="danger">
        <ShieldAlert size={16} aria-hidden="true" />
        This record no longer matches what TANAW received. Ask IT to check it before relying on it.
      </p>
    );
  return (
    <p className="tanaw-verification-integrity" title={`Record fingerprint (SHA-256): ${verification.submissionSha256}`}>
      <ShieldCheck size={16} aria-hidden="true" />
      Unchanged since TANAW received it. The signature is an electronic signature acknowledging the declaration.
    </p>
  );
}
