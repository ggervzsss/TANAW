import type { CSSProperties } from "react";
import { RollingNumber } from "@/shared/ui-kit";
import { consolidationProgressText, type StaffReportsProgress } from "../model/staffReports";

/**
 * The month's way to a final consolidated report (goal gradient): accepted reports fill the bar in
 * Civic Green, reports waiting for a decision follow as a tint, and the rest of the track is the
 * enterprises still to send. Every part is a count of the reports listed below, so the bar only
 * moves when a report is really sent or accepted.
 */
export function ConsolidationProgress({ progress }: { progress: StaffReportsProgress }) {
  const { enterprises, accepted, reviewing } = progress;
  if (enterprises === 0) return null;
  const notSent = progress.notSent.length;
  const fraction = (count: number) => String(Math.min(count / enterprises, 1));
  return (
    <div className="tanaw-staff-progress">
      <p className="tanaw-staff-progress__label" aria-hidden="true">
        <strong>
          <RollingNumber value={accepted} /> of {enterprises.toLocaleString("en-US")}
        </strong>{" "}
        {enterprises === 1 ? "report" : "reports"} accepted
        {reviewing > 0 && <span className="tanaw-staff-progress__part">{reviewing.toLocaleString("en-US")} to review</span>}
        {notSent > 0 && <span className="tanaw-staff-progress__part">{notSent.toLocaleString("en-US")} not sent</span>}
      </p>
      <div
        role="progressbar"
        aria-label="Reports accepted"
        aria-valuemin={0}
        aria-valuemax={enterprises}
        aria-valuenow={accepted}
        aria-valuetext={consolidationProgressText(progress)}
        className="tanaw-staff-progress__track"
        style={{ "--accepted": fraction(accepted), "--reviewing": fraction(reviewing) } as CSSProperties}
      >
        <span className="tanaw-staff-progress__accepted" />
        <span className="tanaw-staff-progress__reviewing" />
      </div>
    </div>
  );
}
