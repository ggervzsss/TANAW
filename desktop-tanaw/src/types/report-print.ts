/** The IPC channel the preload bridge uses to print the app's window. */
export const REPORT_PRINT_CHANNEL = "report:print";

/**
 * What came of a print request: the job went to a printer, the person closed the print dialog, or
 * Windows could not print at all (no printer installed, or the job failed), with its reason.
 */
export type ReportPrintResult = { status: "printed" } | { status: "cancelled" } | { status: "failed"; reason: string };

/** Turns Electron's print callback into a result; Electron reports a closed dialog as "cancelled". */
export function toReportPrintResult(success: boolean, failureReason: string | undefined): ReportPrintResult {
  if (success) return { status: "printed" };
  if (failureReason === "cancelled") return { status: "cancelled" };
  return { status: "failed", reason: failureReason?.trim() || "failed" };
}
