import { DEVICE_PERFORMANCE_OPTIONS, type DevicePerformanceProfile } from "../model/device-performance";
import type { PerformanceApplyState } from "../hooks/useDevicePerformanceChoice";

type Props = {
  profile: DevicePerformanceProfile;
  applyState: PerformanceApplyState;
  chooseProfile: (next: DevicePerformanceProfile) => Promise<boolean>;
  /** Classes for the list of choices, for example a grid. */
  className?: string;
};

/** The performance profiles as radio rows, with a line that says how applying the choice went. */
export function PerformanceProfileChoices({ profile, applyState, chooseProfile, className }: Props) {
  return (
    <fieldset>
      <legend className="sr-only">Performance profile</legend>
      <div className={className}>
        {DEVICE_PERFORMANCE_OPTIONS.map((option) => (
          <label key={option.value} className="tanaw-choice">
            <input
              type="radio"
              name="performance-profile"
              value={option.value}
              checked={profile === option.value}
              disabled={applyState.kind === "applying"}
              onChange={() => void chooseProfile(option.value)}
              className="peer sr-only"
            />
            <span className="tanaw-choice-title">{option.label}</span>
            <span className="tanaw-choice-description">{option.description}</span>
          </label>
        ))}
      </div>
      <p
        role={applyState.kind === "error" ? "alert" : "status"}
        aria-live="polite"
        className={`mt-3 min-h-5 text-[0.8125rem] ${applyState.kind === "error" ? "font-semibold text-(--tanaw-error)" : "text-(--tanaw-text-secondary)"}`}
      >
        {applyState.kind === "applying" ? "Applying…" : applyState.kind === "done" || applyState.kind === "error" ? applyState.message : null}
      </p>
    </fieldset>
  );
}
