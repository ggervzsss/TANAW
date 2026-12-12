import { animate, useMotionValue, usePresence, type MotionValue } from "motion/react";
import { useCallback, useEffect, useLayoutEffect, useRef, type RefObject } from "react";
import { prefersReducedMotion } from "./motion";

/**
 * Origin-aware surfaces on phones: a menu, a popover or a panel grows out of the control that opened
 * it and goes back into it when it closes, as one piece of glass changing shape, never a sheet
 * sliding in from an edge.
 *
 * One spring (`progress`, 0 at the control, 1 open) carries the surface's box from the control's box
 * to its own, corners included, and the content fades in only once the glass is most of the way
 * open (and out first on the way back), clipped to the glass as it grows. Closing re-measures the
 * control, so the surface returns to where the control is now, and starts from wherever the surface
 * had got to: opening it again mid-close turns it round without a jump.
 */

/**
 * A surface's shape at one moment: its box in the surface's own coordinates (`x`, `y`), where the
 * surface itself is on screen (`left`, `top`), its top and bottom corner radii, how far it has
 * faded in, and whether it is at rest, open.
 */
export type GlassFrame = {
  x: number;
  y: number;
  width: number;
  height: number;
  radius: number;
  radiusBottom: number;
  opacity: number;
  left: number;
  top: number;
  rest: boolean;
};

/** A surface's corners when open: one radius, or one for the top corners and one for the bottom (a sheet on the foot of the screen). */
export type MorphRadius = number | { top: number; bottom: number };

const radii = (radius: MorphRadius) => (typeof radius === "number" ? { top: radius, bottom: radius } : radius);

/** A box on screen with its corner radius: where a surface comes from. */
export type MorphBox = { left: number; top: number; width: number; height: number; radius: number };

/** Opening: settles in about a third of a second with no overshoot to speak of (damping ratio near 1). */
export const MORPH_OPEN = { type: "spring", stiffness: 380, damping: 36, mass: 0.9 } as const;
/** Closing runs back into the control quicker, just past critically damped, so it never bounces off it or lingers. */
export const MORPH_CLOSE = { type: "spring", stiffness: 600, damping: 46, mass: 0.8 } as const;

const clamp01 = (value: number) => Math.min(1, Math.max(0, value));

/** Where the glass is at `progress`: its box mixed from the control's (`from`, relative to the surface) to the surface's own. */
export function morphFrame(progress: number, from: MorphBox, size: { width: number; height: number }, radius: MorphRadius): GlassFrame {
  const mix = (start: number, end: number) => start + (end - start) * progress;
  const corners = radii(radius);
  const width = Math.max(1, mix(from.width, size.width));
  const height = Math.max(1, mix(from.height, size.height));
  const most = Math.min(width, height) / 2;
  return {
    x: mix(from.left, 0),
    y: mix(from.top, 0),
    width,
    height,
    radius: Math.min(most, Math.max(0, mix(from.radius, corners.top))),
    radiusBottom: Math.min(most, Math.max(0, mix(from.radius, corners.bottom))),
    // The glass comes up over the control in the first few hundredths, so nothing pops into view.
    opacity: clamp01(progress / 0.12),
    left: 0,
    top: 0,
    rest: false,
  };
}

/**
 * How visible the content is at `progress`: none while the glass is small, fully once it is nearly
 * open. Closing, it goes sooner, so it is gone before the glass draws in around it.
 */
export function morphContentOpacity(progress: number, closing = false) {
  return closing ? clamp01((progress - 0.66) / 0.28) : clamp01((progress - 0.42) / 0.45);
}

/** An element's box and corner radius on screen, or null when it is gone or has no size. */
export function morphBoxOf(element: Element | null | undefined): MorphBox | null {
  if (!element || !element.isConnected) return null;
  const rect = element.getBoundingClientRect();
  if (rect.width < 1 || rect.height < 1) return null;
  const corner = getComputedStyle(element).borderTopLeftRadius;
  const value = Number.parseFloat(corner) || 0;
  const radius = corner.trim().endsWith("%") ? (value / 100) * Math.min(rect.width, rect.height) : value;
  return { left: rect.left, top: rect.top, width: rect.width, height: rect.height, radius: Math.min(radius, rect.width / 2, rect.height / 2) };
}

type OriginMorphOptions = {
  /** The surface at its open size and place. */
  panelRef: RefObject<HTMLElement | null>;
  /** What is shown on the glass: clipped to it while it grows and faded in near the end. */
  contentRef?: RefObject<HTMLElement | null>;
  /**
   * Without a contentRef: clip and fade each of the surface's own children instead (all but the
   * glass), for a popover whose content is laid out directly in it.
   */
  clipChildren?: boolean;
  /** The control it grows out of; read on open and again on close. */
  origin: () => Element | null | undefined;
  /** The surface's own corner radius when open, in px. */
  radius: MorphRadius;
  /**
   * A popover placed beside its control, which can be placed again without changing size (the
   * keyboard, a scroll): the glass is then measured again whenever it moves.
   */
  followMoves?: boolean;
  /** Phones only; elsewhere, or with reduced motion, it simply appears and goes. */
  enabled: boolean;
};

export type OriginMorph = {
  /** 0 at the control, 1 open. */
  progress: MotionValue<number>;
  /** The glass's box (components/GlassSurface.tsx follows it). */
  frame: MotionValue<GlassFrame>;
};

/**
 * Drives a surface's growth out of its control and back. Use it in the component that is the direct
 * child of an AnimatePresence, so a close plays out before the surface is removed; without one the
 * surface opens the same way and simply goes.
 */
export function useOriginMorph({ panelRef, contentRef, clipChildren = false, followMoves = false, origin, radius, enabled }: OriginMorphOptions): OriginMorph {
  const [isPresent, safeToRemove] = usePresence();
  const progress = useMotionValue(1);
  const frame = useMotionValue<GlassFrame>({ x: 0, y: 0, width: 0, height: 0, radius: radii(radius).top, radiusBottom: radii(radius).bottom, opacity: 1, left: 0, top: 0, rest: true });
  const top = typeof radius === "number" ? radius : radius.top;
  const bottom = typeof radius === "number" ? radius : radius.bottom;
  const from = useRef<MorphBox | null>(null);
  const live = useRef(false);
  const closing = useRef(false);
  const originRef = useRef(origin);
  useLayoutEffect(() => {
    originRef.current = origin;
  });

  const render = useCallback(() => {
    const panel = panelRef.current;
    if (!panel) return;
    const size = { width: panel.offsetWidth, height: panel.offsetHeight };
    const own = contentRef?.current;
    const contents = own ? [own] : clipChildren ? Array.from(panel.children).filter((child): child is HTMLElement => child instanceof HTMLElement && !child.hasAttribute("data-glass-surface")) : [];
    const value = progress.get();
    const start = live.current ? from.current : null;
    const box = panel.getBoundingClientRect();
    if (!start || value >= 0.999) {
      frame.set({ x: 0, y: 0, width: size.width, height: size.height, radius: top, radiusBottom: bottom, opacity: 1, left: box.left, top: box.top, rest: true });
      for (const content of contents) {
        content.style.removeProperty("clip-path");
        content.style.removeProperty("opacity");
      }
      panel.removeAttribute("data-morphing");
      return;
    }
    const next = { ...morphFrame(value, { ...start, left: start.left - box.left, top: start.top - box.top }, size, { top, bottom }), left: box.left, top: box.top };
    frame.set(next);
    panel.setAttribute("data-morphing", "");
    const inset = (amount: number) => `${Math.max(0, Math.round(amount * 10) / 10)}px`;
    const corners = `${inset(next.radius)} ${inset(next.radius)} ${inset(next.radiusBottom)} ${inset(next.radiusBottom)}`;
    const opacity = String(morphContentOpacity(value, closing.current));
    for (const content of contents) {
      const area = content.getBoundingClientRect();
      const clipTop = next.y + box.top - area.top;
      const clipLeft = next.x + box.left - area.left;
      content.style.setProperty("clip-path", `inset(${inset(clipTop)} ${inset(area.width - clipLeft - next.width)} ${inset(area.height - clipTop - next.height)} ${inset(clipLeft)} round ${corners})`);
      content.style.setProperty("opacity", opacity);
    }
  }, [panelRef, contentRef, clipChildren, progress, frame, top, bottom]);

  // Before the first paint: the surface starts as its control, then springs open.
  useLayoutEffect(() => {
    live.current = enabled && !prefersReducedMotion();
    from.current = live.current ? morphBoxOf(originRef.current()) : null;
    if (!from.current) live.current = false;
    // jump, not set: a set from 1 to 0 would leave the value moving backwards, and the spring would
    // carry that on, drawing the shape inside out for its first frames.
    progress.jump(live.current ? 0 : 1);
    render();
    if (!live.current) return undefined;
    const controls = animate(progress, 1, MORPH_OPEN);
    return () => controls.stop();
    // Opening happens once, on mount; a close and a reopen are handled below.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => progress.on("change", render), [progress, render]);

  // The surface's own size can change while it is open (content loads, the keyboard), and a popover
  // can be placed again without changing size: the glass follows both. A change of style that leaves
  // the popover where it was is let pass.
  useEffect(() => {
    const panel = panelRef.current;
    if (!panel) return undefined;
    const resized = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(() => render());
    resized?.observe(panel);
    const moved =
      !followMoves || typeof MutationObserver === "undefined"
        ? null
        : new MutationObserver(() => {
            const box = panel.getBoundingClientRect();
            const at = frame.get();
            if (box.left !== at.left || box.top !== at.top) render();
          });
    moved?.observe(panel, { attributes: true, attributeFilter: ["style"] });
    return () => {
      resized?.disconnect();
      moved?.disconnect();
    };
  }, [panelRef, render, followMoves, frame]);

  useEffect(() => {
    const wasClosing = closing.current;
    closing.current = !isPresent;
    // A closing surface no longer takes presses: what is under it can be used at once.
    const panel = panelRef.current;
    if (panel) panel.style.pointerEvents = isPresent ? "" : "none";
    if (isPresent) {
      // Opened again while it was closing: turn round from where it is, keeping its speed.
      if (wasClosing && live.current && progress.get() < 1) {
        const controls = animate(progress, 1, MORPH_OPEN);
        return () => controls.stop();
      }
      return undefined;
    }
    if (!live.current) {
      safeToRemove?.();
      return undefined;
    }
    from.current = morphBoxOf(originRef.current()) ?? from.current;
    const controls = animate(progress, 0, MORPH_CLOSE);
    void controls.then(() => safeToRemove?.());
    return () => controls.stop();
  }, [isPresent, panelRef, progress, safeToRemove]);

  return { progress, frame };
}
