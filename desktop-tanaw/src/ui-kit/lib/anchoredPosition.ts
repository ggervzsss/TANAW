import { useLayoutEffect } from "react";

type ElementRef = { readonly current: HTMLElement | null };
type Box = { top: number; bottom: number; left: number; right: number };

export type PopoverSide = "below" | "above";
export type PopoverPlacement = {
  side: PopoverSide;
  top: number;
  left: number;
  /** Set when the popover is taller than the room on either side and must scroll inside. */
  maxHeight: number | null;
};

/** The space a popover keeps from its trigger, and from the window's edges and the topbar. */
export const POPOVER_GAP = 8;
export const POPOVER_GUTTER = 12;

/**
 * Where a popover goes beside its trigger, all in viewport pixels: below it when it fits, above it
 * when only that fits, else on the roomier side scrolling inside. Across, it lines up with the
 * preferred edge of the trigger and then slides just enough to stay inside the window. `keepSide`
 * holds the side chosen when it opened, so scrolling the page never flips it.
 */
export function placePopover(
  anchor: Box,
  size: { width: number; height: number },
  bounds: Box,
  align: "left" | "right",
  keepSide?: PopoverSide,
): PopoverPlacement {
  const roomBelow = bounds.bottom - POPOVER_GUTTER - (anchor.bottom + POPOVER_GAP);
  const roomAbove = anchor.top - POPOVER_GAP - (bounds.top + POPOVER_GUTTER);
  const side: PopoverSide = keepSide ?? (size.height <= roomBelow ? "below" : size.height <= roomAbove ? "above" : roomBelow >= roomAbove ? "below" : "above");
  const room = Math.max(0, side === "below" ? roomBelow : roomAbove);
  const maxHeight = size.height > room ? room : null;
  const height = maxHeight ?? size.height;
  const top = side === "below" ? anchor.bottom + POPOVER_GAP : anchor.top - POPOVER_GAP - height;

  const preferredLeft = align === "left" ? anchor.left : anchor.right - size.width;
  const minLeft = bounds.left + POPOVER_GUTTER;
  const maxLeft = bounds.right - POPOVER_GUTTER - size.width;
  const left = maxLeft < minLeft ? minLeft : Math.min(Math.max(preferredLeft, minLeft), maxLeft);

  return { side, top: Math.round(top), left: Math.round(left), maxHeight: maxHeight === null ? null : Math.floor(maxHeight) };
}

/** The window area a popover may use: the whole width, from under the fixed topbar to the bottom. */
function viewportBounds(): Box {
  const root = document.documentElement;
  const style = getComputedStyle(root);
  const rem = Number.parseFloat(style.fontSize) || 16;
  const topbar = (Number.parseFloat(style.getPropertyValue("--tanaw-topbar-height")) || 0) * rem;
  return { top: topbar, bottom: root.clientHeight, left: 0, right: root.clientWidth };
}

/**
 * Keeps an open, fixed-position popover beside its trigger: placed before it paints, and again when
 * the page scrolls, the window resizes or the popover's own content changes size. While `sheetQuery`
 * matches, the popover is a bottom sheet in CSS (DatePicker.css), so its inline position is cleared.
 */
export function useAnchoredPosition(open: boolean, anchorRef: ElementRef, panelRef: ElementRef, align: "left" | "right", sheetQuery = "(max-width: 760px)"): void {
  useLayoutEffect(() => {
    const panel = panelRef.current;
    const anchor = anchorRef.current;
    if (!open || !panel || !anchor) return undefined;
    let side: PopoverSide | undefined;
    let frame = 0;

    const place = (resetSide = false) => {
      frame = 0;
      const style = panel.style;
      if (window.matchMedia(sheetQuery).matches) {
        style.top = style.left = style.maxHeight = style.overflowY = "";
        delete panel.dataset.side;
        return;
      }
      if (resetSide) side = undefined;
      // The popover's own height, even while capped and scrolling inside.
      const borders = panel.offsetHeight - panel.clientHeight;
      const placement = placePopover(anchor.getBoundingClientRect(), { width: panel.offsetWidth, height: panel.scrollHeight + borders }, viewportBounds(), align, side);
      side = placement.side;
      style.top = `${placement.top}px`;
      style.left = `${placement.left}px`;
      style.maxHeight = placement.maxHeight === null ? "" : `${placement.maxHeight}px`;
      style.overflowY = placement.maxHeight === null ? "" : "auto";
      panel.dataset.side = placement.side;
    };
    const schedule = () => {
      if (!frame) frame = requestAnimationFrame(() => place());
    };
    const resize = () => {
      cancelAnimationFrame(frame);
      frame = 0;
      place(true);
    };

    place();
    const observer = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(schedule);
    observer?.observe(panel);
    document.addEventListener("scroll", schedule, { capture: true, passive: true });
    window.addEventListener("resize", resize);
    return () => {
      cancelAnimationFrame(frame);
      observer?.disconnect();
      document.removeEventListener("scroll", schedule, { capture: true });
      window.removeEventListener("resize", resize);
    };
  }, [open, anchorRef, panelRef, align, sheetQuery]);
}
