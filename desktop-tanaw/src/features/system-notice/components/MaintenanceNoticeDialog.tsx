import { Wrench } from "lucide-react";
import { Badge, Button, Dialog } from "../../../ui-kit";
import type { SystemTimeFormat } from "../../../utils/date-time";
import { maintenanceSchedule, maintenanceTitle, type MaintenanceNotice } from "../model/maintenance-notice";
import "../system-notice.css";

type MaintenanceNoticeDialogProps = {
  notice: MaintenanceNotice;
  now: Date;
  timeFormat: SystemTimeFormat;
  onClose: () => void;
};

/**
 * The maintenance notice as a dialog, for the first look after the app opens or a sign-in: an amber
 * wrench under the forest, gold and leaf thread, what is happening, the City's message on a soft Seal
 * Gold wash, then its status and times as hairline rows, in Philippine time. It only informs: the X,
 * Got it, Escape or the backdrop close it, the notice under the top bar stays, and cameras keep
 * running behind it.
 */
export function MaintenanceNoticeDialog({ notice, now, timeFormat, onClose }: MaintenanceNoticeDialogProps) {
  const schedule = maintenanceSchedule(notice, now, timeFormat);
  return (
    <Dialog
      size="sm"
      accent="thread"
      icon={<Wrench strokeWidth={2.1} />}
      title={maintenanceTitle(notice, now)}
      description="A notice from the City of San Pedro's IT office."
      closeLabel="Close the maintenance notice"
      className="tanaw-maintenance-dialog"
      onClose={onClose}
      footer={
        <Button variant="primary" onClick={onClose}>
          Got it
        </Button>
      }
    >
      <p data-maintenance-message className="tanaw-maintenance-dialog__message">
        {notice.message}
      </p>
      <dl className="tanaw-maintenance-dialog__schedule">
        <div>
          <dt>Status</dt>
          <dd>
            <Badge tone="warning" dot size="sm">
              {schedule.stateLabel}
            </Badge>
          </dd>
        </div>
        <div>
          <dt>Starts</dt>
          <dd>{schedule.starts}</dd>
        </div>
        <div>
          <dt>Ends</dt>
          <dd>{schedule.ends}</dd>
        </div>
      </dl>
      <p className="tanaw-maintenance-dialog__note">Times are Philippine Standard Time. The notice stays under the top bar while it is on.</p>
    </Dialog>
  );
}
