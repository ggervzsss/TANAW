/**
 * Origin awareness: something a person opens grows out of the spot they pressed, not out of the
 * middle of the screen. The page remembers its last press (a click or tap, or Enter or Space on a
 * focused control, where the control stands in for the pointer), and a dialog that opens soon after
 * sets its transform-origin there, so its short grow-in (from 97%) leans out of the trigger.
 */

export type PressPoint = { x: number; y: number; at: number; control?: Element | null };

/** What counts as the control a press was on: the thing a phone sheet grows out of (lib/originMorph.ts). */
const CONTROL = "button, a[href], summary, label, input, select, textarea, [role='button'], [role='combobox'], [role='menuitem'], [role='option'], [role='tab'], [role='link'], [role='row'], [tabindex]:not([tabindex='-1'])";

/** A press older than this did not open what is appearing now (a dialog opened by a timer or a page load grows from its centre). */
export const PRESS_ORIGIN_FRESH_MS = 1200;

let lastPress: PressPoint | null = null;
let stopTracking: (() => void) | null = null;

const now = () => (typeof performance !== "undefined" ? performance.now() : Date.now());

/** Starts remembering presses for the whole page; call once at start-up. Returns a function that stops it. */
export function trackPressOrigins(target: Pick<Window, "addEventListener" | "removeEventListener"> = window) {
  stopTracking?.();
  const onPointer = (event: PointerEvent) => {
    const control = event.target instanceof Element ? event.target.closest(CONTROL) : null;
    lastPress = { x: event.clientX, y: event.clientY, at: now(), control };
  };
  const onKey = (event: KeyboardEvent) => {
    if (event.key !== "Enter" && event.key !== " ") return;
    const control = document.activeElement;
    if (!control || control === document.body) return;
    const box = control.getBoundingClientRect();
    lastPress = { x: box.left + box.width / 2, y: box.top + box.height / 2, at: now(), control };
  };
  target.addEventListener("pointerdown", onPointer as EventListener, { capture: true, passive: true });
  target.addEventListener("keydown", onKey as EventListener, { capture: true, passive: true });
  stopTracking = () => {
    target.removeEventListener("pointerdown", onPointer as EventListener, { capture: true });
    target.removeEventListener("keydown", onKey as EventListener, { capture: true });
    stopTracking = null;
  };
  return stopTracking;
}

/** The last press, if it was recent enough to have opened what is appearing now. */
export function recentPress(at = now()): PressPoint | null {
  if (!lastPress || at - lastPress.at > PRESS_ORIGIN_FRESH_MS) return null;
  return lastPress;
}

/** The control the last press was on, if the press was recent and the control is still on the page. */
export function recentPressControl(at = now()): Element | null {
  const control = recentPress(at)?.control;
  return control && control.isConnected ? control : null;
}

/** For tests: forget the last press, or set one. */
export function setLastPress(point: PressPoint | null) {
  lastPress = point;
}

type Box = { left: number; top: number; width: number; height: number };

/**
 * The transform-origin that makes a panel at `box` grow out of `press`: the press point in the
 * panel's own coordinates, held inside the panel so a press beside it grows it from its nearest
 * edge. With no recent press it grows from its centre.
 */
export function transformOriginFor(box: Box, press: Pick<PressPoint, "x" | "y"> | null): string {
  if (!press || box.width <= 0 || box.height <= 0) return "50% 50%";
  const x = Math.min(Math.max(press.x - box.left, 0), box.width);
  const y = Math.min(Math.max(press.y - box.top, 0), box.height);
  return `${Math.round(x)}px ${Math.round(y)}px`;
}
