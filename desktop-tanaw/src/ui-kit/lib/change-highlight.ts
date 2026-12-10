import { useLayoutEffect, useRef, type RefObject } from "react";

/*
 * Change blindness: a meaningful change in a quiet corner (a camera that stops counting, a
 * notification that arrives, a record just added) is easy to miss. These helpers draw the eye to it
 * once, briefly, with the classes in Controls.css: .tanaw-changed glows the element with a soft
 * green tint that fades back, and .tanaw-count-bump gives a badge one small squash and stretch.
 * Routine background updates are left alone: callers pass keys that change only when it matters.
 */

/** Restarts a one-shot animation class on `element` (even mid-play), removing it again when it ends. */
function replayClass(element: HTMLElement, className: string) {
  element.classList.remove(className);
  // Reading the layout ends the previous run, so the class added next starts it afresh.
  void element.offsetWidth;
  element.classList.add(className);
  const done = () => element.classList.remove(className);
  element.addEventListener("animationend", done, { once: true });
  element.addEventListener("animationcancel", done, { once: true });
}

/** Glows `element` for a moment. Returns false when there is nothing to glow. */
export function flashChange(element: HTMLElement | null | undefined): boolean {
  if (!element) return false;
  replayClass(element, "tanaw-changed");
  return true;
}

/**
 * Glows `target` whenever `key` changes after the first render. Pass a key that changes only for a
 * change worth seeing (a status, not a count that ticks every second).
 */
export function useChangeHighlight(target: RefObject<HTMLElement | null>, key: unknown, enabled = true) {
  const previous = useRef(key);
  useLayoutEffect(() => {
    if (Object.is(previous.current, key)) return;
    previous.current = key;
    if (enabled) flashChange(target.current);
  }, [key, enabled, target]);
}

/**
 * A count that rises (unread notifications, alerts) bumps its badge once, so a new arrival in a
 * corner of the screen is noticed. A falling count (read, dismissed) stays still: the person caused
 * it and is already looking.
 */
export function useCountBump(target: RefObject<HTMLElement | null>, count: number) {
  const previous = useRef(count);
  useLayoutEffect(() => {
    const before = previous.current;
    previous.current = count;
    if (count > before && target.current) replayClass(target.current, "tanaw-count-bump");
  }, [count, target]);
}
