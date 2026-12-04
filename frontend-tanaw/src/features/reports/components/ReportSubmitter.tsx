import { cn } from "@/shared/ui-kit";
import { reportSubmitter, reportSubmitterAccountEmail, sentFromAccountLine, SUBMITTER_NOT_RECORDED, type ReportSubmitterFields } from "../model/reportSubmitter";

type ReportSubmitterProps = {
  report: ReportSubmitterFields | null | undefined;
  className?: string;
};

const MUTED_LINE = "block text-(length:--tanaw-fs-meta,0.875rem) font-normal text-(--tanaw-text-muted)";

/** "Not recorded", for a report sent before TANAW recorded who submitted it. */
function NotRecorded({ className }: { className?: string }) {
  return <span className={cn("block font-normal text-(--tanaw-text-muted)", className)}>{SUBMITTER_NOT_RECORDED}</span>;
}

/**
 * The submitter for a table cell: the name, with the position muted beneath it. Each line is its own
 * span, so a phone's stacked row reads them as one secondary line (reports.css).
 */
export function ReportSubmitterName({ report, className }: ReportSubmitterProps) {
  const submitter = reportSubmitter(report);
  if (!submitter) return <NotRecorded className={className} />;
  return (
    <>
      <span className={cn("block", className)}>{submitter.name}</span>
      {submitter.position && <span className={MUTED_LINE}>{submitter.position}</span>}
    </>
  );
}

/**
 * The submitter in a report's details: the name, the position muted under it, and a quieter line
 * naming the TANAW account the report was sent from. The name keeps the weight of its container.
 */
export function ReportSubmitterDetails({ report }: ReportSubmitterProps) {
  const submitter = reportSubmitter(report);
  const email = reportSubmitterAccountEmail(report);
  return (
    <>
      {submitter ? (
        <>
          <span className="block">{submitter.name}</span>
          {submitter.position && <span className={MUTED_LINE}>{submitter.position}</span>}
        </>
      ) : (
        <NotRecorded />
      )}
      {email && <span className={cn(MUTED_LINE, "mt-1 wrap-anywhere")}>{sentFromAccountLine(email)}</span>}
    </>
  );
}

/** The submitter on one line, for a report log: "Maria Santos, Front desk officer · Sent from the … account". */
export function ReportSubmitterInline({ report }: ReportSubmitterProps) {
  const submitter = reportSubmitter(report);
  const email = reportSubmitterAccountEmail(report);
  return (
    <>
      {submitter ? (
        <>
          <span className="font-semibold text-(--tanaw-text)">{submitter.name}</span>
          {submitter.position && <span className="text-(--tanaw-text-muted)">, {submitter.position}</span>}
        </>
      ) : (
        <span className="text-(--tanaw-text-muted)">{SUBMITTER_NOT_RECORDED}</span>
      )}
      {email && (
        <span className="text-(--tanaw-text-muted)">
          <span aria-hidden="true"> · </span>
          <span className="wrap-anywhere">{sentFromAccountLine(email)}</span>
        </span>
      )}
    </>
  );
}
