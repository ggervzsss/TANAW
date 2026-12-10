import { cn } from "../lib/cn";

export type StepProgressProps = {
  /** The steps, in order, in a few words each ("Email", "Code", "New password"). */
  steps: readonly string[];
  /** How many steps are finished; the step after them is the current one. Equal to steps.length when all are done. */
  completed: number;
  /** Shows "Step 2 of 3: Code" above the track (on by default). */
  showLabel?: boolean;
  className?: string;
};

/**
 * Where a person stands in a task of several steps (goal gradient): one short segment per step,
 * Civic Green for the steps already done, a green tint for the one in hand and a quiet track for
 * the rest. A finished step fills from its start as the person moves on, so each step feels like
 * ground gained; the fill only ever shows steps that are really done. Screen readers hear it as a
 * progress bar with the step's name.
 */
export function StepProgress({ steps, completed, showLabel = true, className }: StepProgressProps) {
  const total = steps.length;
  const done = Math.min(Math.max(completed, 0), total);
  const current = Math.min(done, total - 1);
  const finished = done === total;
  const valueText = finished ? `All ${total} steps done` : `Step ${current + 1} of ${total}: ${steps[current]}`;

  return (
    <div className={cn("tanaw-step-progress", className)}>
      {showLabel && (
        <p className="tanaw-step-progress__label" aria-hidden="true">
          {finished ? (
            <span>All steps done</span>
          ) : (
            <>
              <span className="tanaw-step-progress__count">
                Step {current + 1} of {total}
              </span>
              <span className="tanaw-step-progress__name">{steps[current]}</span>
            </>
          )}
        </p>
      )}
      <div role="progressbar" aria-label="Progress" aria-valuemin={0} aria-valuemax={total} aria-valuenow={done} aria-valuetext={valueText} className="tanaw-step-progress__track">
        {steps.map((step, index) => (
          <span key={step} className="tanaw-step-progress__segment" data-state={index < done ? "done" : index === current ? "current" : "next"}>
            <span className="tanaw-step-progress__fill" />
          </span>
        ))}
      </div>
    </div>
  );
}
