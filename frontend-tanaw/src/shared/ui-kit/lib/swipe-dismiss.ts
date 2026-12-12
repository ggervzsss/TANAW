import { useEffect, useRef, type RefObject } from "react";
import { isFling, rubberBand, VelocityTracker } from "./gesture";

export type SwipeDirection = "left" | "right" | "up" | "down";

export type SwipeDismissOptions = {
  /** The directions that dismiss. A drag any other way along the same axis stretches and springs back. */
  directions: readonly SwipeDirection[];
  /** Called once the element has been thrown away (or let go, with `exit: "hold"`). */
  onDismiss: (direction: SwipeDirection) => void;
  /** Called when a drag takes hold and when it lets go, for example to pause a timer meanwhile. */
  onDragStart?: (event: PointerEvent) => void;
  onDragEnd?: (event: PointerEvent) => void;
  /**
   * "throw" (default): the element keeps going the way it was flung and fades, then `onDismiss`
   * runs. "hold": it stays where it was let go and `onDismiss` runs at once, so the caller's own
   * exit (a sheet dropping away) carries on from there.
   */
  exit?: "throw" | "hold";
  /** Only a press that starts inside an element matching this selector can drag, such as a sheet's header. */
  handle?: string;
  disabled?: boolean;
};

/** A press must travel this far before it counts as a drag, so taps and clicks stay taps and clicks. */
const DRAG_SLOP_PX = 6;
/** Presses on these never start a drag: they keep their own click, focus and text behaviour. */
const INTERACTIVE = "button, a[href], input, select, textarea, [role='button'], [role='link'], [contenteditable='true'], [data-no-swipe]";

const reducedMotion = () => typeof window.matchMedia === "function" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

function directionOf(axis: "x" | "y", value: number): SwipeDirection {
  if (axis === "x") return value < 0 ? "left" : "right";
  return value < 0 ? "up" : "down";
}

/** The element's current drag offset along an axis, read from its transform (mid-animation included). */
function currentOffset(element: HTMLElement, axis: "x" | "y"): number {
  const transform = getComputedStyle(element).transform;
  if (!transform || transform === "none") return 0;
  const matrix = new DOMMatrixReadOnly(transform);
  return axis === "x" ? matrix.m41 : matrix.m42;
}

const translate = (axis: "x" | "y", value: number) => (axis === "x" ? `translate3d(${value}px, 0, 0)` : `translate3d(0, ${value}px, 0)`);

/**
 * Lets an element be swiped away (Fitts and fling): it follows the pointer along one axis, and on
 * release a quick flick dismisses it even when it barely moved, because the judgement is made on
 * where its momentum would carry it (lib/gesture.ts), not on distance alone. A drag the other way,
 * or a throw that falls short, stretches against a soft rubber band and settles back. Grabbing it
 * again while it settles takes it from where it is, so nothing jumps.
 *
 * The element is moved with `transform` and faded with `opacity`, inline, without re-rendering, so
 * give it no transform of its own. Presses on buttons, links and fields inside it are left alone,
 * and touch scrolling is not affected elsewhere on the page (set `touch-action` on the element).
 */
export function useSwipeDismiss<T extends HTMLElement>(ref: RefObject<T | null>, options: SwipeDismissOptions) {
  const latest = useRef(options);
  useEffect(() => {
    latest.current = options;
  });
  const disabled = Boolean(options.disabled);

  useEffect(() => {
    const element = ref.current;
    if (!element || disabled) return undefined;
    const tracker = new VelocityTracker();
    let pointer: number | null = null;
    let origin = { x: 0, y: 0 };
    let axis: "x" | "y" | null = null;
    let offset = 0;
    let settling: Animation | null = null;
    let thrown = false;

    const allows = (direction: SwipeDirection) => latest.current.directions.includes(direction);
    const axisAllowed = (candidate: "x" | "y") => (candidate === "x" ? allows("left") || allows("right") : allows("up") || allows("down"));
    const size = (along: "x" | "y") => (along === "x" ? element.offsetWidth : element.offsetHeight) || 1;

    const show = (along: "x" | "y", value: number) => {
      element.style.transform = translate(along, value);
      // It fades as it goes the dismissing way, never the resisted way.
      const leaving = allows(directionOf(along, value)) ? Math.min(Math.abs(value) / size(along), 1) : 0;
      element.style.opacity = leaving ? String(1 - leaving * 0.55) : "";
    };

    const clear = () => {
      element.style.transform = "";
      element.style.opacity = "";
      delete element.dataset.swiping;
    };

    const onPointerDown = (event: PointerEvent) => {
      if (thrown || pointer !== null || event.button !== 0) return;
      const target = event.target as Element | null;
      if (target?.closest(INTERACTIVE)) return;
      if (latest.current.handle && !target?.closest(latest.current.handle)) return;
      pointer = event.pointerId;
      axis = null;
      offset = 0;
      // Caught while settling back: carry on from where it is.
      if (settling) {
        const at = { x: currentOffset(element, "x"), y: currentOffset(element, "y") };
        settling.cancel();
        settling = null;
        axis = Math.abs(at.x) >= Math.abs(at.y) ? (at.x ? "x" : null) : "y";
        if (axis) {
          offset = at[axis];
          show(axis, offset);
        }
      }
      origin = { x: event.clientX - (axis === "x" ? offset : 0), y: event.clientY - (axis === "y" ? offset : 0) };
      tracker.reset();
      tracker.add(event.clientX, event.clientY, event.timeStamp);
    };

    const onPointerMove = (event: PointerEvent) => {
      if (event.pointerId !== pointer) return;
      const dx = event.clientX - origin.x;
      const dy = event.clientY - origin.y;
      tracker.add(event.clientX, event.clientY, event.timeStamp);
      if (!element.dataset.swiping) {
        if (Math.hypot(dx, dy) < DRAG_SLOP_PX && !axis) return;
        const locked = axis ?? (Math.abs(dx) > Math.abs(dy) ? "x" : "y");
        if (!axisAllowed(locked)) {
          // A drag along an axis it cannot leave by belongs to someone else (a scroll, a selection).
          pointer = null;
          return;
        }
        axis = locked;
        element.dataset.swiping = "";
        element.setPointerCapture?.(event.pointerId);
        window.getSelection()?.removeAllRanges();
        latest.current.onDragStart?.(event);
      }
      if (!axis) return;
      const raw = axis === "x" ? dx : dy;
      offset = allows(directionOf(axis, raw)) ? raw : rubberBand(raw, size(axis));
      show(axis, offset);
    };

    const settleBack = (along: "x" | "y") => {
      const from = { transform: element.style.transform || "none", opacity: element.style.opacity || "1" };
      clear();
      if (reducedMotion() || typeof element.animate !== "function") return;
      settling = element.animate([from, { transform: translate(along, 0), opacity: "1" }], { duration: 300, easing: "cubic-bezier(0.2, 0.8, 0.2, 1)" });
      settling.onfinish = () => {
        settling = null;
      };
    };

    const throwAway = (along: "x" | "y", direction: SwipeDirection, velocity: number) => {
      thrown = true;
      // Marks it gone, so its own exit animation (if it has one) does not play again.
      element.dataset.thrown = "";
      const { exit = "throw", onDismiss } = latest.current;
      if (exit === "hold" || typeof element.animate !== "function") {
        onDismiss(direction);
        return;
      }
      const sign = direction === "left" || direction === "up" ? -1 : 1;
      const target = sign * (size(along) + 32);
      const remaining = Math.abs(target - offset);
      // It leaves at least as fast as it was thrown, and never lingers.
      const duration = reducedMotion() ? 120 : Math.min(260, Math.max(140, (remaining / Math.max(Math.abs(velocity), 900)) * 1000));
      const keyframes: Keyframe[] = reducedMotion()
        ? [{ opacity: element.style.opacity || "1" }, { opacity: "0" }]
        : [
            { transform: element.style.transform || "none", opacity: element.style.opacity || "1" },
            { transform: translate(along, target), opacity: "0" },
          ];
      const animation = element.animate(keyframes, { duration, easing: "cubic-bezier(0.2, 0.8, 0.2, 1)", fill: "forwards" });
      animation.onfinish = () => onDismiss(direction);
    };

    const onPointerUp = (event: PointerEvent) => {
      if (event.pointerId !== pointer) return;
      pointer = null;
      if (!element.dataset.swiping || !axis) return;
      const along = axis;
      latest.current.onDragEnd?.(event);
      const velocity = tracker.velocity(event.timeStamp);
      const speed = along === "x" ? velocity.x : velocity.y;
      const direction = directionOf(along, offset || speed);
      const sign = direction === "left" || direction === "up" ? -1 : 1;
      const cancelled = event.type === "pointercancel";
      if (!cancelled && allows(direction) && isFling({ offset: offset * sign, velocity: speed * sign, distance: size(along) * 0.5 })) {
        delete element.dataset.swiping;
        throwAway(along, direction, speed);
        return;
      }
      settleBack(along);
    };

    element.addEventListener("pointerdown", onPointerDown);
    element.addEventListener("pointermove", onPointerMove);
    element.addEventListener("pointerup", onPointerUp);
    element.addEventListener("pointercancel", onPointerUp);
    return () => {
      element.removeEventListener("pointerdown", onPointerDown);
      element.removeEventListener("pointermove", onPointerMove);
      element.removeEventListener("pointerup", onPointerUp);
      element.removeEventListener("pointercancel", onPointerUp);
      settling?.cancel();
    };
  }, [ref, disabled]);
}
