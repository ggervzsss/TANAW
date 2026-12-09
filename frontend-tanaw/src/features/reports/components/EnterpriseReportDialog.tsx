import { Button } from "@/shared/ui-kit";
import type { IntakeReport } from "@/shared/types";
import { var2mFromIntakeReport } from "../model/varForms";
import { ReportPreviewDialog } from "./ReportPreviewDialog";
import { SubmissionVerification } from "./SubmissionVerification";
import { Var2mSheet } from "./VarSheets";

type EnterpriseReportDialogProps = {
  report: IntakeReport;
  isUpdating: boolean;
  onClose: () => void;
  onAccept: (report: IntakeReport) => void;
};

/** Where the report stands, above the dialog's title. */
const STATUS_LINE: Record<IntakeReport["status"], string> = {
  "Pending Review": "Waiting for your review",
  "Ready to Consolidate": "Accepted · ready to consolidate",
  Consolidated: "Consolidated",
};

/**
 * One enterprise's monthly report: the official VAR 2M sheet, unchanged, with the review rail
 * beside it: who vouched for the report, the declaration of verification, the electronic
 * signature and the notes, all read only. A report awaiting the staff decision can be accepted; an
 * accepted or consolidated report opens read only.
 */
export function EnterpriseReportDialog({ report, isUpdating, onClose, onAccept }: EnterpriseReportDialogProps) {
  const canReview = report.status === "Pending Review";

  return (
    <ReportPreviewDialog
      title="Enterprise report"
      eyebrow={`${report.period} · ${STATUS_LINE[report.status]}`}
      description={report.enterprise}
      accent="thread"
      onClose={onClose}
      footerNote={canReview ? "Accepting records your name and the time with this report. Once every received report is accepted, you can generate the consolidated report." : undefined}
      actions={
        canReview && (
          <Button loading={isUpdating} onClick={() => onAccept(report)}>
            Accept report
          </Button>
        )
      }
      aside={<SubmissionVerification report={report} />}
    >
      <Var2mSheet form={var2mFromIntakeReport(report)} label={`${report.enterprise} VAR 2M`} />
    </ReportPreviewDialog>
  );
}
