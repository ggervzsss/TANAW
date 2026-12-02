/*
 * Which settings section the list on the left marks as current, decided from where the sections sit
 * in the scrolling area. Positions are viewport pixels (`getBoundingClientRect`), so the same rules
 * hold whether the page area scrolls (wide windows) or the window does (920px and below).
 *
 * The rule, in scroll positions: a section becomes current when its top passes a reading line a
 * quarter of the way down the visible area. Sections near the end of the page can never reach that
 * line (the page runs out first), so the end of the scroll range is shared out among them by height,
 * working back from the bottom: the last section becomes current at the very bottom, and each one
 * before it is current for at least its share of the scrolling. Every section therefore owns a
 * stretch of scroll in page order, none is skipped however short, the last is never current early,
 * and because the answer depends only on the scroll position, scrolling up retraces scrolling down.
 */

/** The reading line sits at least this far below the top of the visible area. */
export const SCROLLSPY_MIN_OFFSET = 48;
/** The share of the visible height the reading line sits at on taller screens. */
export const SCROLLSPY_LINE_SHARE = 0.25;
/**
 * Near the end of the page a section stays current for at least this share of its own height in
 * scrolling: as if the reading line moved down at twice the page's speed over that stretch, so a
 * notch of the wheel never carries it past a whole section.
 */
export const SCROLLSPY_TAIL_SHARE = 0.5;

export type ScrollspyView = {
  /** The top of the area content is read in: under the topbar and anything pinned below it. */
  top: number;
  /** The bottom of the scrolling area. */
  bottom: number;
  /** How far the area has scrolled down. */
  scrolled: number;
  /** How far it can still scroll down; 0 at the bottom of the page. */
  remaining: number;
};

export type ScrollspySection<Id extends string> = {
  id: Id;
  /** The section's top in viewport pixels; null while it has no layout (a hidden tab). */
  top: number | null;
  height: number;
};

/** How far below the top of the visible area the reading line sits. */
export function scrollspyLead(view: Pick<ScrollspyView, "top" | "bottom">) {
  const height = Math.max(0, view.bottom - view.top);
  return Math.min(height, Math.max(SCROLLSPY_MIN_OFFSET, height * SCROLLSPY_LINE_SHARE));
}

/**
 * For each laid-out section, how much further the page must scroll down for it to become current:
 * 0 or less once it is. Later sections never become current before earlier ones.
 */
export function sectionActivations<Id extends string>(sections: readonly ScrollspySection<Id>[], view: ScrollspyView): { id: Id; at: number }[] {
  const laid = sections.filter((section): section is ScrollspySection<Id> & { top: number } => section.top !== null);
  const lead = scrollspyLead(view);
  // A pixel short of the bottom counts as the bottom (fractional scroll positions on scaled displays).
  const remaining = view.remaining <= 1 ? 0 : view.remaining;
  const range = Math.max(0, view.scrolled) + remaining;
  const total = laid.reduce((sum, section) => sum + Math.max(0, section.height), 0);
  // The scroll a section near the end is owed per pixel of its height: a fixed share, or less on a
  // page too short to give every section that much (then the range is spread over all of them).
  const perPixel = total > 0 ? Math.min(SCROLLSPY_TAIL_SHARE, range / total) : 0;

  const at = laid.map((section) => section.top - view.top - lead);
  // Working back from the bottom: the last section is current at the bottom at the latest, and each
  // earlier one at least its share of scrolling before the one after it.
  let latest = remaining;
  for (let index = laid.length - 1; index >= 0; index -= 1) {
    at[index] = Math.min(at[index], latest);
    latest = at[index] - Math.max(0, laid[index].height) * perPixel;
  }
  return laid.map((section, index) => ({ id: section.id, at: at[index] }));
}

/**
 * The current section: the last one, in page order, that has become current; the first while none
 * has, or while the page cannot scroll at all.
 */
export function activeSection<Id extends string>(sections: readonly ScrollspySection<Id>[], view: ScrollspyView): Id | null {
  const activations = sectionActivations(sections, view);
  if (activations.length === 0) return null;
  if (view.scrolled + Math.max(0, view.remaining) <= 1) return activations[0].id;
  let current = activations[0].id;
  for (const activation of activations) {
    if (activation.at <= 0.5) current = activation.id;
    else break;
  }
  return current;
}
