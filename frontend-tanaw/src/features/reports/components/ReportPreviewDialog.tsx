import { Download, Printer } from "lucide-react";
import { useState, type ReactNode } from "react";
import { Button, Dialog } from "@/shared/ui-kit";
import "../reports.css";

type ReportPreviewDialogProps = {
  title: string;
  size?: "md" | "full";
  /** A short line above the title, such as where the report stands. */
  eyebrow?: ReactNode;
  description?: ReactNode;
  /** The green, gold and green thread along the top that TANAW's own dialogs carry. */
  accent?: "none" | "thread";
  onClose: () => void;
  onDownload?: () => void;
  /** Prints the official sheet at once. */
  onPrint?: () => void;
  actions?: ReactNode;
  /** What the actions will do, set at the start of the footer. */
  footerNote?: ReactNode;
  /**
   * Read beside the sheet on a wide screen, in its own scrolling rail, and under it on a narrow
   * one: the review workspace for one report. The sheet itself is never changed.
   */
  aside?: ReactNode;
  children: ReactNode;
};

export function ReportPreviewDialog({ title, size = "full", eyebrow, description, accent = "none", onClose, onDownload, onPrint, actions, footerNote, aside, children }: ReportPreviewDialogProps) {
  // Writing the PDF holds the page for a moment, so the pressed button shows it is working first
  // (Doherty): its spinner is painted, then the sheet is built, with no wait added.
  const [working, setWorking] = useState<"download" | "print" | null>(null);
  const run = (kind: "download" | "print", action: () => void) => {
    if (working) return;
    setWorking(kind);
    requestAnimationFrame(() =>
      window.setTimeout(() => {
        try {
          action();
        } finally {
          setWorking(null);
        }
      }, 0),
    );
  };

  return (
    <Dialog
      title={title}
      eyebrow={eyebrow}
      description={description}
      size={size}
      accent={accent}
      onClose={onClose}
      closeLabel="Close report"
      floatingActions={false}
      className={aside ? "tanaw-report-preview tanaw-report-review" : "tanaw-report-preview"}
      bodyClassName={
        aside ? "tanaw-report-review-body p-0!" : "space-y-5 bg-(--tanaw-surface-inset) pt-5! max-sm:space-y-4 max-sm:px-4! max-sm:pt-4! max-sm:pb-6!"
      }
      footer={
        (onDownload || onPrint || actions || footerNote) && (
          <>
            {footerNote && <p className="tanaw-report-footnote">{footerNote}</p>}
            {onDownload && (
              <Button variant="secondary" leadingIcon={<Download size={16} aria-hidden="true" />} loading={working === "download"} onClick={() => run("download", onDownload)}>
                Download PDF
              </Button>
            )}
            {onPrint && (
              <Button variant="secondary" leadingIcon={<Printer size={16} aria-hidden="true" />} loading={working === "print"} onClick={() => run("print", onPrint)}>
                Print
              </Button>
            )}
            {actions}
          </>
        )
      }
    >
      {aside ? (
        <div className="tanaw-report-review-layout">
          <div className="tanaw-report-review-sheet">{children}</div>
          <aside className="tanaw-report-review-rail" aria-label="Report verification">
            {aside}
          </aside>
        </div>
      ) : (
        children
      )}
    </Dialog>
  );
}
