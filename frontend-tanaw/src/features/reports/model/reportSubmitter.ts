import type { IntakeReport } from "@/shared/types";

/**
 * Who answers for an enterprise's monthly report: the person the establishment named when it sent the
 * report from the desktop app, and the TANAW account it was sent from. Reports sent before TANAW
 * recorded these have neither, and the portal says "Not recorded" rather than guess a name.
 */

/** The submitter fields an intake report and a consolidated report's source both carry. */
export type ReportSubmitterFields = Partial<Pick<IntakeReport, "submittedBy" | "submittedByAccount">>;

export type ReportSubmitter = { name: string; position: string | null };

/** Shown wherever a report does not record who submitted it. */
export const SUBMITTER_NOT_RECORDED = "Not recorded";

/** The person named as responsible for the report, trimmed; null when the report does not record one. */
export function reportSubmitter(report: ReportSubmitterFields | null | undefined): ReportSubmitter | null {
  const name = report?.submittedBy?.name?.trim();
  if (!name) return null;
  return { name, position: report?.submittedBy?.position?.trim() || null };
}

/** The email of the TANAW account the report was sent from; null when it was not recorded. */
export function reportSubmitterAccountEmail(report: ReportSubmitterFields | null | undefined): string | null {
  return report?.submittedByAccount?.email?.trim() || null;
}

/** "Sent from the plaza@example.test account" */
export function sentFromAccountLine(email: string) {
  return `Sent from the ${email} account`;
}

/** The submitter's name for sorting a table; reports without one sort last. */
export function submitterSortName(report: ReportSubmitterFields | null | undefined): string | null {
  return reportSubmitter(report)?.name ?? null;
}
