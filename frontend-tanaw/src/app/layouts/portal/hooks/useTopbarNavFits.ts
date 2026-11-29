import { useLayoutEffect, useState, type RefObject } from "react";

/** The widths, in px, of what shares the topbar row with the desktop links. */
export type TopbarRowWidths = {
  row: number;
  /** Left and right padding of the row together. */
  padding: number;
  /** The gap between items in the row. */
  gap: number;
  brand: number;
  /** The links at their natural width. */
  nav: number;
  /** The controls on the right (alerts or notifications, account), without the menu button. */
  actions: number;
};

/** Room kept between the last link and the controls on the right. */
const TOPBAR_SLACK_PX = 16;

/**
 * Whether the links fit in one row between the brand and the controls on the right: brand, divider,
 * links and controls, with the row's gaps and padding and a little room to spare. Measured the same
 * way whichever side is showing, so the bar never flips back and forth at the edge.
 */
export function topbarNavFits({ row, padding, gap, brand, nav, actions }: TopbarRowWidths) {
  const divider = 1;
  return padding + brand + gap + divider + gap + nav + gap + actions + TOPBAR_SLACK_PX <= row;
}

function measure(row: HTMLElement, slot: HTMLElement): boolean {
  const brand = row.firstElementChild as HTMLElement | null;
  const actions = row.querySelector<HTMLElement>("[data-topbar-actions]");
  const nav = slot.firstElementChild as HTMLElement | null;
  if (!brand || !actions || !nav) return true;
  const rowStyle = getComputedStyle(row);
  const menuButton = actions.querySelector<HTMLElement>("[data-topbar-menu-button]");
  const menuWidth = menuButton && getComputedStyle(menuButton).display !== "none" ? menuButton.offsetWidth + (Number.parseFloat(getComputedStyle(actions).columnGap) || 0) : 0;
  return topbarNavFits({
    row: row.clientWidth,
    padding: Number.parseFloat(rowStyle.paddingLeft) + Number.parseFloat(rowStyle.paddingRight),
    gap: Number.parseFloat(rowStyle.columnGap) || 0,
    brand: brand.offsetWidth,
    nav: Math.max(nav.scrollWidth, nav.offsetWidth),
    actions: actions.offsetWidth - menuWidth,
  });
}

/**
 * Whether the desktop links fit in the topbar. On a narrow desktop, or with a larger text size,
 * they would run into the account controls; the menu button takes them over instead. While they do
 * not fit, the links stay laid out (hidden) so they can still be measured.
 */
export function useTopbarNavFits(rowRef: RefObject<HTMLElement | null>, slotRef: RefObject<HTMLElement | null>, enabled: boolean) {
  const [fits, setFits] = useState(true);
  useLayoutEffect(() => {
    const row = rowRef.current;
    const slot = slotRef.current;
    if (!enabled || row === null || slot === null || typeof ResizeObserver === "undefined") return undefined;
    // The observer reports once as it starts, then whenever the bar, the links or the controls
    // change size (a resized window, a loaded font, a new text size, a longer name).
    const observer = new ResizeObserver(() => setFits(measure(row, slot)));
    observer.observe(row);
    for (const child of Array.from(row.children)) observer.observe(child);
    if (slot.firstElementChild) observer.observe(slot.firstElementChild);
    return () => observer.disconnect();
  }, [enabled, rowRef, slotRef]);
  return !enabled || fits;
}
