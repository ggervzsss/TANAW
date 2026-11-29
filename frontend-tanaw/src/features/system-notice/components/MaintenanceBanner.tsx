import { Wrench, X } from "lucide-react";
import { motion, useReducedMotion } from "motion/react";
import type { SystemDateFormat, SystemTimeFormat } from "@/shared/utils/dateTime";
import type { MaintenanceNotice } from "@/shared/utils/systemSettings";
import { maintenanceTitle, maintenanceWindowText } from "../model/maintenanceNotice";
import "../system-notice.css";

type MaintenanceBannerProps = {
  notice: MaintenanceNotice;
  now: Date;
  dateFormat: SystemDateFormat;
  timeFormat: SystemTimeFormat;
  /** Hides the notice until IT changes it. Left out in the settings preview. */
  onDismiss?: () => void;
  /** "strip" spans the window under the top bar; "inline" sits in a page (sign-in, preview). */
  variant?: "strip" | "inline";
  className?: string;
};

/**
 * The maintenance notice: a quiet Seal Gold band with a wrench, what is happening, when (in
 * Philippine time) and IT's message. It is a status line, not an alarm, so it never takes red.
 */
export function MaintenanceBanner({ notice, now, dateFormat, timeFormat, onDismiss, variant = "strip", className = "" }: MaintenanceBannerProps) {
  const reduceMotion = useReducedMotion();
  const when = maintenanceWindowText(notice, now, { dateFormat, timeFormat });
  return (
    <motion.div
      role="status"
      aria-live="polite"
      data-maintenance-notice
      className={`tanaw-maintenance tanaw-maintenance--${variant} ${className}`}
      initial={reduceMotion || variant === "inline" ? false : { opacity: 0, y: -6 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.22, ease: [0.2, 0.8, 0.2, 1] }}
    >
      <span className="tanaw-maintenance__icon" aria-hidden="true">
        <Wrench size={15} strokeWidth={2.2} />
      </span>
      <p className="tanaw-maintenance__text">
        <strong>{maintenanceTitle(notice, now)}</strong>
        {when && <span className="tanaw-maintenance__when">{when}</span>}
        <span className="tanaw-maintenance__message">{notice.message}</span>
      </p>
      {onDismiss && (
        <button type="button" className="tanaw-maintenance__dismiss" onClick={onDismiss} aria-label="Hide the maintenance notice">
          <X size={16} aria-hidden="true" />
        </button>
      )}
    </motion.div>
  );
}
