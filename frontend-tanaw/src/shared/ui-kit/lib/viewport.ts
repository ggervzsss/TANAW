/**
 * What a phone can actually show, for everything pinned to the foot of the screen (the tab bar,
 * bottom sheets, docked reply boxes). Two custom properties and one attribute on <html>:
 *
 *  --tanaw-keyboard-inset  How much of the page's foot the on-screen keyboard covers. Android
 *                          browsers resize the page for the keyboard (index.html asks for
 *                          interactive-widget=resizes-content), so it stays 0 there; iOS Safari
 *                          lays the keyboard over the page, so sheets lift by this much.
 *  --tanaw-visual-height   The height that can be seen, keyboard or not (falls back to 100dvh).
 *  data-keyboard-open      A text field has focus on a touch screen and the keyboard is up, so the
 *                          tab bar steps aside, as it does in native apps.
 *
 * One listener set for the whole app, throttled to one update a frame, and the properties are
 * written only when they change, so scrolling never restyles the page.
 */

const NON_TEXT_INPUTS = new Set(["button", "checkbox", "color", "file", "hidden", "image", "radio", "range", "reset", "submit"]);

/** Below this much lost height a change is the address bar folding away, not a keyboard. */
const KEYBOARD_THRESHOLD_PX = 120;

/** Whether an element takes typed text, so focusing it brings up an on-screen keyboard. */
export function isTextEntry(element: Element | null): boolean {
  if (!element || typeof HTMLElement === "undefined" || !(element instanceof HTMLElement)) return false;
  if (element.isContentEditable) return true;
  if (element instanceof HTMLTextAreaElement) return !element.readOnly && !element.disabled;
  if (element instanceof HTMLInputElement) return !element.readOnly && !element.disabled && !NON_TEXT_INPUTS.has(element.type);
  return false;
}

/**
 * How much of the layout viewport's foot lies below what can be seen: the visual viewport ends
 * `visualTop + visualHeight` down the page's `layoutHeight`. Never negative, in whole pixels.
 */
export function keyboardInset(layoutHeight: number, visualHeight: number, visualTop: number): number {
  return Math.max(0, Math.round(layoutHeight - (visualHeight + visualTop)));
}

export type KeyboardReading = {
  /** A text field has focus on a touch screen. */
  typing: boolean;
  /** How far the window is shorter than it has been at this width (Android resizes for the keyboard). */
  shrunk: number;
  /** keyboardInset() of the visual viewport (iOS lays the keyboard over the page). */
  inset: number;
};

/** Whether the on-screen keyboard is up: someone is typing and the screen lost a keyboard's height. */
export function isKeyboardOpen({ typing, shrunk, inset }: KeyboardReading): boolean {
  return typing && (shrunk >= KEYBOARD_THRESHOLD_PX || inset >= KEYBOARD_THRESHOLD_PX);
}

/** Starts tracking the visible viewport; returns a function that stops it. Safe to call without a DOM. */
export function trackVisualViewport(): () => void {
  if (typeof window === "undefined" || typeof document === "undefined") return () => undefined;
  const root = document.documentElement;
  const viewport = window.visualViewport ?? null;
  const coarse = typeof window.matchMedia === "function" ? window.matchMedia("(pointer: coarse)") : null;
  let frame = 0;
  let baselineWidth = window.innerWidth;
  let baselineHeight = window.innerHeight;
  let written = { inset: "", height: "", open: false };

  const update = () => {
    frame = 0;
    // The tallest the window has been at this width: turning the phone starts a new baseline.
    if (window.innerWidth !== baselineWidth) {
      baselineWidth = window.innerWidth;
      baselineHeight = window.innerHeight;
    } else {
      baselineHeight = Math.max(baselineHeight, window.innerHeight);
    }
    const typing = Boolean(coarse?.matches) && isTextEntry(document.activeElement);
    // A pinch zoom shrinks the visual viewport too; only a keyboard over an unzoomed page counts.
    const zoomed = (viewport?.scale ?? 1) > 1.01;
    const rawInset = viewport && !zoomed ? keyboardInset(window.innerHeight, viewport.height, viewport.offsetTop) : 0;
    const open = isKeyboardOpen({ typing, shrunk: baselineHeight - window.innerHeight, inset: rawInset });
    const inset = open ? `${rawInset}px` : "0px";
    const height = viewport && !zoomed ? `${Math.round(viewport.height)}px` : "";

    if (inset !== written.inset) root.style.setProperty("--tanaw-keyboard-inset", inset);
    if (height !== written.height) {
      if (height) root.style.setProperty("--tanaw-visual-height", height);
      else root.style.removeProperty("--tanaw-visual-height");
    }
    if (open !== written.open) root.toggleAttribute("data-keyboard-open", open);
    written = { inset, height, open };
  };

  const schedule = () => {
    if (!frame) frame = window.requestAnimationFrame(update);
  };

  viewport?.addEventListener("resize", schedule);
  viewport?.addEventListener("scroll", schedule);
  window.addEventListener("resize", schedule);
  // Focus moves before the keyboard finishes rising; the viewport events above catch the rest.
  document.addEventListener("focusin", schedule);
  document.addEventListener("focusout", schedule);
  coarse?.addEventListener("change", schedule);
  update();

  return () => {
    if (frame) window.cancelAnimationFrame(frame);
    viewport?.removeEventListener("resize", schedule);
    viewport?.removeEventListener("scroll", schedule);
    window.removeEventListener("resize", schedule);
    document.removeEventListener("focusin", schedule);
    document.removeEventListener("focusout", schedule);
    coarse?.removeEventListener("change", schedule);
    root.style.removeProperty("--tanaw-keyboard-inset");
    root.style.removeProperty("--tanaw-visual-height");
    root.removeAttribute("data-keyboard-open");
  };
}
