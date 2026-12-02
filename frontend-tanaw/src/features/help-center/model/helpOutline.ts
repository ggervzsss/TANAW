/*
 * Which heading "On this page" marks as the one being read. Positions are viewport pixels
 * (`getBoundingClientRect`), so the same rule holds whichever element scrolls: the portal's page
 * area on wide windows, or the window itself on narrow ones.
 *
 * The rule: the current heading is the last one whose top has passed a reading line a quarter of
 * the way down the visible area. At the very bottom of the scroll range the last heading wins, so a
 * short last section that can never reach the line is still marked once the reader gets there.
 * The answer depends only on where the headings sit, so scrolling up retraces scrolling down.
 */

/** The reading line sits this share of the visible height below its top. */
export const OUTLINE_LINE_SHARE = 0.25;
/** ...and never closer to the top than this, on a short window. */
export const OUTLINE_MIN_OFFSET = 48;

export type OutlineView = {
  /** The top of the area the article is read in, under the topbar when the window scrolls. */
  top: number;
  /** The bottom of the scrolling area. */
  bottom: number;
  /** How far the area has scrolled down. */
  scrolled: number;
  /** How far it can still scroll down; 0 at the bottom. */
  remaining: number;
};

/** Where the reading line sits, in viewport pixels. */
export function outlineReadingLine(view: Pick<OutlineView, "top" | "bottom">) {
  const height = Math.max(0, view.bottom - view.top);
  return view.top + Math.min(height, Math.max(OUTLINE_MIN_OFFSET, height * OUTLINE_LINE_SHARE));
}

/**
 * The index of the heading being read. `tops` are the headings' tops in page order; null for one
 * with no layout, which is skipped. Returns -1 only when no heading has a layout.
 */
export function activeOutlineIndex(tops: readonly (number | null)[], view: OutlineView): number {
  const laid = tops.map((top, index) => ({ top, index })).filter((item): item is { top: number; index: number } => item.top !== null);
  if (laid.length === 0) return -1;
  // A pixel short of the bottom counts as the bottom (fractional scroll on scaled displays), but a
  // page too short to scroll at all has no bottom to reach: it follows the reading line.
  const canScroll = view.scrolled + Math.max(0, view.remaining) > 1;
  if (canScroll && view.remaining <= 1) return laid[laid.length - 1].index;
  const line = outlineReadingLine(view);
  let current = laid[0].index;
  for (const item of laid) {
    if (item.top <= line + 0.5) current = item.index;
    else break;
  }
  return current;
}
