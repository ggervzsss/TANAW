import type { ReportSubmitter } from "../../../types/enterprise";

/**
 * "Submitted by Ana Reyes · Front desk officer" for a sent report, or a muted "Submitted by: Not
 * recorded" for one sent before TANAW asked who was responsible. Nothing is made up in its place.
 */
export function ReportSubmitterLine({ submittedBy, className = "report-submitter-line" }: { submittedBy: ReportSubmitter | null | undefined; className?: string }) {
  const name = submittedBy?.name?.trim();
  if (!name)
    return (
      <span className={className} data-empty="">
        Submitted by: <span>Not recorded</span>
      </span>
    );
  const position = submittedBy?.position?.trim();
  return (
    <span className={className} title={position ? `Submitted by ${name} · ${position}` : `Submitted by ${name}`}>
      Submitted by <strong>{name}</strong>
      {position && <span>{` · ${position}`}</span>}
    </span>
  );
}
