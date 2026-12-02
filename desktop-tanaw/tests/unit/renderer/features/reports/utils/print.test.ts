import { describe, expect, it, vi } from "vitest";
import { PRINT_FALLBACK_MESSAGE, printReportForm } from "../../../../../../src/features/reports/utils/print";
import { toReportPrintResult, type ReportPrintResult } from "../../../../../../src/types/report-print";

function setup(result: ReportPrintResult | Error) {
  const download = vi.fn();
  const onDownloaded = vi.fn();
  const printPage = vi.fn();
  const bridge = { print: vi.fn(() => (result instanceof Error ? Promise.reject(result) : Promise.resolve(result))) };
  return { download, onDownloaded, printPage, bridge, run: () => printReportForm({ download, onDownloaded, printPage, bridge }) };
}

describe("printing the VAR 1 form", () => {
  it("prints through the desktop app and saves nothing when the job prints", async () => {
    const test = setup({ status: "printed" });
    await expect(test.run()).resolves.toEqual({ status: "printed" });
    expect(test.bridge.print).toHaveBeenCalledTimes(1);
    expect(test.download).not.toHaveBeenCalled();
    expect(test.onDownloaded).not.toHaveBeenCalled();
    expect(test.printPage).not.toHaveBeenCalled();
  });

  it("does nothing more when the person closes the print dialog", async () => {
    const test = setup({ status: "cancelled" });
    await test.run();
    expect(test.download).not.toHaveBeenCalled();
    expect(test.onDownloaded).not.toHaveBeenCalled();
  });

  it("saves the PDF and says so when Windows cannot print, such as with no printer installed", async () => {
    const test = setup({ status: "failed", reason: "Invalid printer settings" });
    await test.run();
    expect(test.download).toHaveBeenCalledTimes(1);
    expect(test.onDownloaded).toHaveBeenCalledWith(PRINT_FALLBACK_MESSAGE);
  });

  it("saves the PDF when the print request itself fails", async () => {
    const test = setup(new Error("IPC closed"));
    await expect(test.run()).resolves.toEqual({ status: "failed", reason: "IPC closed" });
    expect(test.download).toHaveBeenCalledTimes(1);
  });

  it("prints the page itself in the browser preview, which has no print bridge", async () => {
    const printPage = vi.fn();
    const download = vi.fn();
    await printReportForm({ download, onDownloaded: vi.fn(), printPage, bridge: null });
    expect(printPage).toHaveBeenCalledTimes(1);
    expect(download).not.toHaveBeenCalled();
  });
});

describe("reading Electron's print callback", () => {
  it("tells a printed job, a closed dialog and a failure apart", () => {
    expect(toReportPrintResult(true, "")).toEqual({ status: "printed" });
    expect(toReportPrintResult(false, "cancelled")).toEqual({ status: "cancelled" });
    expect(toReportPrintResult(false, "Invalid printer settings")).toEqual({ status: "failed", reason: "Invalid printer settings" });
    expect(toReportPrintResult(false, undefined)).toEqual({ status: "failed", reason: "failed" });
  });
});
