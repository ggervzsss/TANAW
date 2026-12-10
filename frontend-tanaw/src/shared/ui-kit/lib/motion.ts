/**
 * Shared motion for this app. Everything eases out (fast start, soft landing) and stays between
 * 150ms and 320ms. motion/react honours prefers-reduced-motion through <MotionConfig
 * reducedMotion="user"> at the app root; CSS motion is switched off by each stylesheet's media query.
 */

/*
 * The motion system in one place (DESIGN.md "Motion"; the CSS side is in styles/tokens.css):
 *
 * - Durations: press 100ms, fast 150ms (hover, focus, tooltips), base 220ms (menus, switches,
 *   status), slow 320ms (dialogs, sections), roll 420ms (figures). Feedback to a press always shows
 *   within the press step, well inside the 400ms in which a response still feels immediate.
 * - Curves: things that enter or settle ease out; things that leave ease in, and leave faster than
 *   they came; things that travel across the screen ease in and out.
 * - Springs: highlights glide (no overshoot); dialogs and sheets settle; nothing bounces.
 * - Every animation can be interrupted: springs and CSS transitions retarget from where they are,
 *   and Web Animations started here are cancelled or picked up mid-way, never queued.
 * - Reduced motion: <MotionConfig reducedMotion="user"> at the app root, the tokens' media query in
 *   CSS, and prefersReducedMotion() for the Web Animations below.
 */

/** The app's ease-out curve, as used by CSS (`--ease-tanaw-out`). */
export const easeOut = [0.2, 0.8, 0.2, 1] as const;
/** The same curve for the Web Animations API. */
export const easeOutCss = "cubic-bezier(0.2, 0.8, 0.2, 1)";
/** Leaving: a soft start that speeds away (`--ease-tanaw-exit`). */
export const easeIn = [0.4, 0, 1, 1] as const;
export const easeInCss = "cubic-bezier(0.4, 0, 1, 1)";
/** A long, decelerating curve for things that travel a distance and land, such as a shared element (`--ease-tanaw-emphasized`). */
export const easeEmphasizedCss = "cubic-bezier(0.2, 0, 0, 1)";

/** How long a figure takes to roll to a new reading (RollingNumber). */
export const ROLL_MS = 420;

/**
 * Stagger: related items that appear together (rows, results, notifications) come in one after
 * another this far apart, and no item waits longer than STAGGER_MAX_MS, so a list is whole within
 * a third of a second (the CSS twin is --tanaw-stagger-step, used by .tanaw-stagger).
 */
export const STAGGER_STEP_MS = 30;
export const STAGGER_MAX_MS = 150;

/** How long the nth item of a group (from 0) waits before it enters. */
export function staggerDelay(index: number): number {
  return Math.min(Math.max(index, 0) * STAGGER_STEP_MS, STAGGER_MAX_MS);
}

/** Whether the person asked the system for reduced motion (false where it cannot be read). */
export function prefersReducedMotion(): boolean {
  return typeof window !== "undefined" && typeof window.matchMedia === "function" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

/** Entrance used by page sections: a section fades up a few pixels into place. A parent motion element orchestrates "hidden" to "visible". */
export const fadeInDown = {
  hidden: { opacity: 0, y: 4 },
  visible: { opacity: 1, y: 0 },
} as const;

/**
 * Popovers and menus: a short drop out of the trigger, growing from 97% (never from nothing), gone
 * faster than it came. Set transform-origin on the panel to the edge that faces its trigger.
 */
export const popIn = {
  initial: { opacity: 0, y: -4, scale: 0.97 },
  animate: { opacity: 1, y: 0, scale: 1, transition: { duration: 0.18, ease: easeOut } },
  exit: { opacity: 0, y: -4, scale: 0.97, transition: { duration: 0.12, ease: easeOut } },
  transition: { duration: 0.18, ease: easeOut },
} as const;

/** popIn for a panel that opens above its trigger: it rises from just below instead of dropping. */
export const popInUp = {
  ...popIn,
  initial: { ...popIn.initial, y: 4 },
  exit: { ...popIn.exit, y: 4 },
} as const;

/**
 * Highlights that move between options (a tab underline, a segment tint, a menu row): a spring with
 * no overshoot. A second move mid-glide carries the highlight's speed into the next one instead of
 * stopping and restarting, so quick clicks feel continuous.
 */
export const glide = { type: "spring", stiffness: 520, damping: 46, mass: 0.9 } as const;

/** Panels that arrive and come to rest (dialogs): a soft spring that settles without a bounce. */
export const settle = { type: "spring", stiffness: 380, damping: 32, mass: 0.9 } as const;

/** Bottom sheets: a firmer spring, so a sheet let go after a drag snaps home briskly. */
export const sheetSpring = { type: "spring", stiffness: 420, damping: 40, mass: 0.9 } as const;

/** Moves made from the keyboard are not animated: the highlight keeps up with the keys. */
export const instant = { duration: 0 } as const;

/**
 * Dialog panels: rise out of a soft blur and settle on a gentle spring, so the panel seems to come into
 * focus rather than appear; it leaves faster than it came. The blur is cleared to "none" afterwards so
 * the panel does not become a containing block for fixed-position content.
 */
export const dialogIn = {
  initial: { opacity: 0, y: 14, scale: 0.97, filter: "blur(4px)" },
  animate: {
    opacity: 1,
    y: 0,
    scale: 1,
    filter: "blur(0px)",
    transition: { ...settle, opacity: { duration: 0.2, ease: easeOut }, filter: { duration: 0.22, ease: easeOut } },
    transitionEnd: { filter: "none" },
  },
  exit: { opacity: 0, y: 8, scale: 0.98, filter: "blur(2px)", transition: { duration: 0.15, ease: easeOut } },
} as const;

/**
 * Bottom sheets on phones (dialogs, menus): rise from the bottom edge and settle without a bounce;
 * they drop back faster than they came.
 */
export const sheetIn = {
  initial: { opacity: 1, y: "100%" },
  animate: { opacity: 1, y: 0, transition: sheetSpring },
  exit: { opacity: 1, y: "100%", transition: { duration: 0.2, ease: easeIn } },
} as const;
