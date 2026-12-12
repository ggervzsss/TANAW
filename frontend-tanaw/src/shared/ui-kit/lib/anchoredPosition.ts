import { useLayoutEffect } from "react";

type ElementRef = { readonly current: HTMLElement | null };
type Box = { top: number; bottom: number; left: number; right: number };

export type PopoverSide = "below" | "above" | "center";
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

/** Where a popover too tall for either side of its trigger is centred instead (placePopover). */
const PHONE_QUERY = "(width < 40rem)";

/**
 * Where a popover goes beside its trigger, all in viewport pixels: below it when it fits, above it
 * when only that fits, else on the roomier side scrolling inside. Across, it lines up with the
 * preferred edge of the trigger and then slides just enough to stay inside the window. `keepSide`
 * holds the side chosen when it opened, so scrolling the page never flips it.
 *
 * Given `centerBounds` (phones), a popover too tall for either side of its trigger is not squeezed
 * into the larger one, where its own buttons could end up scrolled out of sight: it is centred in
 * those bounds instead (the whole screen, as a compact dialog over a dimmed page may use), scrolling
 * inside only if the screen itself is too short.
 */
export function placePopover(
  anchor: Box,
  size: { width: number; height: number },
  bounds: Box,
  align: "left" | "right",
  keepSide?: PopoverSide,
  centerBounds?: Box,
): PopoverPlacement {
  const roomBelow = bounds.bottom - POPOVER_GUTTER - (anchor.bottom + POPOVER_GAP);
  const roomAbove = anchor.top - POPOVER_GAP - (bounds.top + POPOVER_GUTTER);
  const fitsBeside = size.height <= roomBelow || size.height <= roomAbove;
  const center = centerBounds ?? bounds;
  if (keepSide === "center" || (!keepSide && centerBounds && !fitsBeside)) {
    const room = Math.max(0, center.bottom - center.top - POPOVER_GUTTER * 2);
    const height = Math.min(size.height, room);
    const width = Math.min(size.width, center.right - center.left - POPOVER_GUTTER * 2);
    return {
      side: "center",
      top: Math.round(center.top + (center.bottom - center.top - height) / 2),
      left: Math.round(center.left + (center.right - center.left - width) / 2),
      maxHeight: size.height > room ? Math.floor(room) : null,
    };
  }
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

/**
 * A length custom property (or, with `custom` false, any CSS length) as pixels, calc() and env()
 * included (a phone's topbar height adds the safe area): resolved by a probe that takes it as its
 * height, which never paints.
 */
export function resolvedLength(property: string, custom = true) {
  const probe = document.createElement("div");
  probe.style.cssText = `position:absolute;visibility:hidden;pointer-events:none;width:0;height:${custom ? `var(${property}, 0px)` : property}`;
  document.documentElement.appendChild(probe);
  const height = probe.getBoundingClientRect().height;
  probe.remove();
  return height;
}

/**
 * The phone tab bar's band at the foot of the screen, which a popover keeps clear of; none on wider
 * screens, and none inside a dialog, which already covers the tab bar.
 */
export function tabBarClearance(anchor: Element) {
  return anchor.closest('[role="dialog"], [role="alertdialog"]') ? 0 : resolvedLength("--tanaw-tabbar-space");
}

/**
 * The window area a popover may use: the whole width, from under the fixed topbar to the bottom, or
 * on a phone to the top of its tab bar, or of the on-screen keyboard while one is up (a phone's visual
 * viewport is shorter then).
 */
function viewportBounds(anchor: Element): Box {
  const root = document.documentElement;
  const topbar = resolvedLength("--tanaw-topbar-height");
  const tabBar = tabBarClearance(anchor);
  const view = window.visualViewport;
  const bottom = Math.min(root.clientHeight - tabBar, view ? view.offsetTop + view.height : Number.POSITIVE_INFINITY);
  return { top: topbar, bottom, left: 0, right: root.clientWidth };
}

/** The whole screen a centred popover may use: inside the notch and the home indicator, above the keyboard. */
function screenBounds(): Box {
  const root = document.documentElement;
  const view = window.visualViewport;
  const top = Math.max(view?.offsetTop ?? 0, resolvedLength("env(safe-area-inset-top, 0px)", false));
  const bottom = Math.min(root.clientHeight - resolvedLength("env(safe-area-inset-bottom, 0px)", false), view ? view.offsetTop + view.height : Number.POSITIVE_INFINITY);
  return { top, bottom, left: 0, right: root.clientWidth };
}

/**
 * Keeps an open, fixed-position popover beside its trigger: placed before it paints, and again when
 * the page scrolls, the window or the on-screen keyboard resizes, or the popover's own content
 * changes size. Phones use it too: a popover there stays beside the control that opened it rather
 * than becoming a sheet. While `sheetQuery` (if given) matches, the popover is laid out by its own
 * CSS instead, so its inline position is cleared.
 */
export function useAnchoredPosition(open: boolean, anchorRef: ElementRef, panelRef: ElementRef, align: "left" | "right", sheetQuery: string | null = null): void {
  useLayoutEffect(() => {
    const panel = panelRef.current;
    const anchor = anchorRef.current;
    if (!open || !panel || !anchor) return undefined;
    let side: PopoverSide | undefined;
    let frame = 0;

    const place = (resetSide = false) => {
      frame = 0;
      const style = panel.style;
      if (sheetQuery && window.matchMedia(sheetQuery).matches) {
        style.top = style.left = style.maxHeight = style.overflowY = "";
        delete panel.dataset.side;
        return;
      }
      if (resetSide) side = undefined;
      // The popover's own height, measured with its cap taken off (in the same frame, so nothing is
      // drawn without it): content that shrinks to fit a cap, such as a list that scrolls inside,
      // would otherwise measure as fitting, the cap would come off, and the popover would grow and
      // be capped again on every frame.
      if (style.maxHeight) style.maxHeight = style.overflowY = "";
      const borders = panel.offsetHeight - panel.clientHeight;
      const height = Math.max(panel.offsetHeight, panel.scrollHeight + borders);
      const placement = placePopover(anchor.getBoundingClientRect(), { width: panel.offsetWidth, height }, viewportBounds(anchor), align, side, window.matchMedia(PHONE_QUERY).matches ? screenBounds() : undefined);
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
    window.visualViewport?.addEventListener("resize", resize);
    return () => {
      cancelAnimationFrame(frame);
      observer?.disconnect();
      document.removeEventListener("scroll", schedule, { capture: true });
      window.removeEventListener("resize", resize);
      window.visualViewport?.removeEventListener("resize", resize);
    };
  }, [open, anchorRef, panelRef, align, sheetQuery]);
}
