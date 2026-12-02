import type { ReportPrintResult } from "../../../types/report-print";

export const PRINT_FALLBACK_MESSAGE = "This computer could not print the report, so TANAW saved the PDF instead. Open it from your Downloads folder to print it, or add a printer in Windows Settings.";

type PrintReportFormOptions = {
  /** Saves the same official PDF that Download PDF saves. */
  download: () => void;
  /** Tells the person the PDF was saved instead. */
  onDownloaded: (message: string) => void;
  /** The desktop app's print bridge; absent in the browser preview, which prints the page itself. */
  bridge?: { print: () => Promise<ReportPrintResult> } | null;
  printPage?: () => void;
};

/**
 * Prints the open VAR 1 form. In the desktop app the main process prints the window and says how
 * it went; when Windows cannot print (no printer installed, or the job failed) the PDF is saved
 * instead and the person is told, rather than nothing happening. A closed print dialog does nothing.
 */
export async function printReportForm({ download, onDownloaded, bridge = window.tanawPrint, printPage = () => window.print() }: PrintReportFormOptions): Promise<ReportPrintResult> {
  if (!bridge) {
    printPage();
    return { status: "printed" };
  }
  let result: ReportPrintResult;
  try {
    result = await bridge.print();
  } catch (error) {
    result = { status: "failed", reason: error instanceof Error ? error.message : "failed" };
  }
  if (result.status === "failed") {
    download();
    onDownloaded(PRINT_FALLBACK_MESSAGE);
  }
  return result;
}
