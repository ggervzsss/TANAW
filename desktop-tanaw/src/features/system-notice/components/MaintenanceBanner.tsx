import { Wrench, X } from "lucide-react";
import { motion, useReducedMotion } from "motion/react";
import type { SystemTimeFormat } from "../../../utils/date-time";
import { maintenanceTitle, maintenanceWindowText, type MaintenanceNotice } from "../model/maintenance-notice";
import "../system-notice.css";

type MaintenanceBannerProps = {
  notice: MaintenanceNotice;
  now: Date;
  timeFormat: SystemTimeFormat;
  onDismiss?: () => void;
  /** "strip" spans the window under the top bar; "inline" sits on the sign-in card. */
  variant?: "strip" | "inline";
};

/** The maintenance notice: a quiet Seal Gold band with a wrench, when (Philippine time) and the City's message. */
export function MaintenanceBanner({ notice, now, timeFormat, onDismiss, variant = "strip" }: MaintenanceBannerProps) {
  const reduceMotion = useReducedMotion();
  const when = maintenanceWindowText(notice, now, timeFormat);
  return (
    <motion.div
      role="status"
      aria-live="polite"
      data-maintenance-notice
      className={`tanaw-maintenance tanaw-maintenance--${variant}`}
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
