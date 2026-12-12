import { Wrench } from "lucide-react";
import { Badge, Button, Dialog } from "@/shared/ui-kit";
import type { SystemDateFormat, SystemTimeFormat } from "@/shared/utils/dateTime";
import type { MaintenanceNotice } from "@/shared/utils/systemSettings";
import { maintenanceSchedule, maintenanceTitle } from "../model/maintenanceNotice";
import "../system-notice.css";

type MaintenanceNoticeDialogProps = {
  notice: MaintenanceNotice;
  now: Date;
  dateFormat: SystemDateFormat;
  timeFormat: SystemTimeFormat;
  onClose: () => void;
};

/**
 * The maintenance notice as a dialog, for the first look after signing in: an amber wrench, what is
 * happening, IT's message in a soft Seal Gold wash, then its status and times as hairline rows, in
 * Philippine time. It only informs: the X, Got it, Escape or the backdrop close it, and the notice
 * under the top bar stays.
 */
export function MaintenanceNoticeDialog({ notice, now, dateFormat, timeFormat, onClose }: MaintenanceNoticeDialogProps) {
  const schedule = maintenanceSchedule(notice, now, { dateFormat, timeFormat });
  return (
    <Dialog
      size="sm"
      accent="thread"
      icon={<Wrench strokeWidth={2.1} />}
      eyebrow="System notice"
      title={maintenanceTitle(notice, now)}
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
