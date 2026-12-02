/**
 * The rules behind the floating unsaved-changes bar (patterns/UnsavedChangesBar.tsx), kept apart
 * from React so they can be tested on their own.
 */

/** Where a form stands: edited and not saved, saving, or nothing left to save. */
export type UnsavedChangesStatus = "dirty" | "saving" | "saved";

/** What the bar shows: the form's status, or "done" for the moment after a save goes through. */
export type UnsavedChangesState = UnsavedChangesStatus | "done";

/** How long the green check stays after a save goes through, in milliseconds. */
export const SAVED_NOTICE_MS = 2000;

/** A form's status from whether it differs from what is saved and whether a save is under way. */
export function unsavedChangesStatus({ dirty, busy }: { dirty: boolean; busy: boolean }): UnsavedChangesStatus {
  return busy ? "saving" : dirty ? "dirty" : "saved";
}

/** True when a save has just gone through: saving, then nothing left to save. A failed save goes back to dirty. */
export function savedJustNow(previous: UnsavedChangesStatus, next: UnsavedChangesStatus) {
  return previous === "saving" && next === "saved";
}

/**
 * The bar's state and its status line. While dirty it says what changed, while saving that it is
 * saving, and for a moment after a save (when the page gives a `savedMessage`) that it is saved;
 * otherwise the line is empty and the bar has nothing to show.
 */
export function unsavedChangesLine({
  status,
  justSaved,
  message,
  savingMessage,
  savedMessage,
}: {
  status: UnsavedChangesStatus;
  justSaved: boolean;
  message: string;
  savingMessage: string;
  savedMessage?: string;
}): { state: UnsavedChangesState; line: string } {
  if (status === "saving") return { state: status, line: savingMessage };
  if (status === "dirty") return { state: status, line: message };
  if (justSaved && savedMessage) return { state: "done", line: savedMessage };
  return { state: "saved", line: "" };
}

/**
 * Whether the bar floats: its sticky holder has left its place in the page (`restTop`, where an
 * anchor just before it sits) to stay in view as the page scrolls. Both are viewport tops in pixels.
 */
export function isFloating(restTop: number, holderTop: number) {
  return holderTop > restTop + 0.5;
}
