import { useLayoutEffect, type RefObject } from "react";
import { easeEmphasizedCss, prefersReducedMotion } from "./motion";

/*
 * Shared element transitions: when a person opens something from a list (an enterprise's name, the
 * avatar in the topbar), the thing they pressed travels to where it stands on the next page and
 * becomes it, so the two screens read as one place seen closer rather than two unrelated pages.
 *
 * The press captures a copy of the element and where it was; the next page's matching element, once
 * it is on screen, takes the copy from there to its own place and size, then cross-fades into
 * itself. The copy flies in a fixed layer above the page, so the page's own entrance (a short fade)
 * does not hide it, and nothing waits on it: the page underneath is live and clickable throughout.
 * A flight that has no landing within a second (the page was slow, or never came) is dropped.
 */

type Flight = { copy: HTMLElement; from: DOMRect; fontSize: number; at: number };

/** A captured element must land within this long, or it is dropped. */
export const SHARED_ELEMENT_WINDOW_MS = 1000;
/** How long the flight takes: long enough to follow, well short of a wait. */
export const SHARED_ELEMENT_MS = 380;

const flights = new Map<string, Flight>();
const now = () => (typeof performance !== "undefined" ? performance.now() : Date.now());

/** The look of the copy is taken from the element itself, as it leaves the context its classes relied on. */
const COPIED_STYLES = [
  "font-family",
  "font-size",
  "font-weight",
  "font-style",
  "line-height",
  "letter-spacing",
  "color",
  "text-align",
  "white-space",
  "background-color",
  "background-image",
  "border-radius",
  "box-shadow",
  "padding",
] as const;

/**
 * Remembers `source` under `id` as it is pressed, so the next page's element with the same id can
 * grow out of it. Call it from the press (onClick) that opens the next page.
 */
export function captureSharedElement(id: string, source: Element | null | undefined) {
  if (!source || typeof document === "undefined" || prefersReducedMotion()) return;
  const from = source.getBoundingClientRect();
  if (!from.width || !from.height) return;
  for (const [key, flight] of flights) if (now() - flight.at > SHARED_ELEMENT_WINDOW_MS) flights.delete(key);
  const computed = getComputedStyle(source);
  const copy = source.cloneNode(true) as HTMLElement;
  copy.removeAttribute("id");
  for (const node of Array.from(copy.querySelectorAll("[id]"))) node.removeAttribute("id");
  copy.setAttribute("aria-hidden", "true");
  copy.setAttribute("inert", "");
  for (const property of COPIED_STYLES) copy.style.setProperty(property, computed.getPropertyValue(property));
  Object.assign(copy.style, {
    position: "fixed",
    left: `${from.left}px`,
    top: `${from.top}px`,
    width: `${from.width}px`,
    height: `${from.height}px`,
    margin: "0",
    boxSizing: "border-box",
    overflow: "hidden",
    transformOrigin: "0 0",
    pointerEvents: "none",
    zIndex: "1250",
    textDecoration: "none",
  });
  copy.classList.add("tanaw-shared-flight");
  flights.set(id, { copy, from, fontSize: parseFloat(computed.fontSize) || 0, at: now() });
}

export type SharedElementTargetOptions = {
  /** "text" scales by font size, so a name lands at the size of the title it becomes; "box" by height, for photos and avatars. */
  match?: "text" | "box";
};

/**
 * Lands a captured element on `target` when it first shows with `ready` (its real content, not a
 * skeleton). Does nothing when nothing was captured under `id`, under reduced motion, or when the
 * capture is too old.
 */
export function useSharedElementTarget(target: RefObject<HTMLElement | null>, id: string | null | undefined, ready = true, { match = "text" }: SharedElementTargetOptions = {}) {
  useLayoutEffect(() => {
    if (!id || !ready) return undefined;
    // Taken from the waiting list only once it takes off, so a remount before then (React's strict
    // mode runs effects twice in development) can still land it.
    const flight = flights.get(id);
    const element = target.current;
    if (!flight || now() - flight.at > SHARED_ELEMENT_WINDOW_MS) {
      flights.delete(id);
      return undefined;
    }
    if (!element || typeof element.animate !== "function") return undefined;

    const { copy, from } = flight;
    document.body.appendChild(copy);
    // The landing stays out of sight until the copy reaches it.
    const hold = element.animate([{ opacity: 0 }, { opacity: 0 }], { duration: 1, fill: "forwards" });
    const animations: Animation[] = [hold];
    let frame = 0;
    const finish = () => {
      for (const animation of animations) animation.cancel();
      copy.remove();
    };

    // Measure once the page has settled its scroll position (the layout restores it on the next frame).
    frame = requestAnimationFrame(() => {
      frame = requestAnimationFrame(() => {
        frame = 0;
        flights.delete(id);
        const to = element.getBoundingClientRect();
        if (!to.width || !to.height) {
          finish();
          return;
        }
        const targetFont = parseFloat(getComputedStyle(element).fontSize) || 0;
        const scale = match === "text" && flight.fontSize && targetFont ? targetFont / flight.fontSize : to.height / from.height;
        const landing = `translate(${to.left - from.left}px, ${to.top - from.top}px) scale(${scale})`;
        const travel = copy.animate([{ transform: "none" }, { transform: landing }], { duration: SHARED_ELEMENT_MS, easing: easeEmphasizedCss, fill: "forwards" });
        const fadeOut = copy.animate([{ opacity: 1 }, { opacity: 1, offset: 0.55 }, { opacity: 0 }], { duration: SHARED_ELEMENT_MS, fill: "forwards" });
        hold.cancel();
        const fadeIn = element.animate([{ opacity: 0 }, { opacity: 0, offset: 0.45 }, { opacity: 1 }], { duration: SHARED_ELEMENT_MS });
        animations.push(travel, fadeOut, fadeIn);
        travel.onfinish = finish;
      });
    });

    return () => {
      if (frame) cancelAnimationFrame(frame);
      finish();
    };
  }, [id, ready, target, match]);
}

/** For tests: whether something is waiting to land under `id`. */
export function hasSharedElement(id: string) {
  return flights.has(id);
}
