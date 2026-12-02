import { useLayoutEffect, useRef, type RefObject } from "react";

/**
 * How long a skeleton waits before it shows (--tanaw-skeleton-wait in Skeleton.css). A load that
 * finishes sooner never shows one, and its content arrives without a fade.
 */
export const SKELETON_WAIT_MS = 180;

const SWEEP_ANIMATION = "tanaw-skeleton-sweep";
const REVEAL_MS = 220;
const REVEAL_EASING = "cubic-bezier(0.2, 0.8, 0.2, 1)";

const now = () => (typeof performance !== "undefined" ? performance.now() : Date.now());
const prefersReducedMotion = () => typeof window !== "undefined" && typeof window.matchMedia === "function" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

/** Whether a skeleton that went up at `shownAt` stayed long enough to be seen. */
export function skeletonWasSeen(shownAt: number | null, at: number) {
  return shownAt !== null && at - shownAt >= SKELETON_WAIT_MS;
}

type SweepTarget = Pick<Document, "addEventListener" | "removeEventListener">;

/**
 * Puts every skeleton's sweep on one clock: when a block's sweep starts, it is moved to the
 * document timeline's origin, so a block that appears after the others (a figure still loading
 * beside a list that has arrived) lights up with the same passing band instead of its own.
 * Returns a function that stops it.
 */
export function syncSkeletonSweep(target: SweepTarget = document) {
  const align = (event: Event) => {
    if ((event as AnimationEvent).animationName !== SWEEP_ANIMATION) return;
    const element = event.target as Element | null;
    if (!element || typeof element.getAnimations !== "function") return;
    for (const animation of element.getAnimations()) {
      if ((animation as CSSAnimation).animationName === SWEEP_ANIMATION) animation.startTime = 0;
    }
  };
  target.addEventListener("animationstart", align, true);
  return () => target.removeEventListener("animationstart", align, true);
}

/** Plays the reveal on content that took a skeleton's place: a short fade and a `rise` px lift (a fade alone with reduced motion or no rise). */
function playReveal(element: HTMLElement, rise = 4) {
  const keyframes: Keyframe[] =
    prefersReducedMotion() || !rise
      ? [{ opacity: 0 }, { opacity: 1 }]
      : [
          { opacity: 0, transform: `translateY(${rise}px)` },
          { opacity: 1, transform: "none" },
        ];
  return element.animate(keyframes, { duration: prefersReducedMotion() ? 160 : REVEAL_MS, easing: REVEAL_EASING });
}

/**
 * Content that takes a skeleton's place fades and rises in once `loading` ends, but only when the
 * skeleton was up long enough to be seen; a fast load shows its content at once, as if it had
 * never waited. The animation runs on `target` through the Web Animations API, so nothing
 * re-renders and nothing is left on the element afterwards.
 */
export function useSkeletonReveal(target: RefObject<HTMLElement | null>, loading: boolean) {
  const shownAt = useRef<number | null>(null);
  useLayoutEffect(() => {
    if (loading) {
      if (shownAt.current === null) shownAt.current = now();
      return undefined;
    }
    const seen = skeletonWasSeen(shownAt.current, now());
    shownAt.current = null;
    const element = target.current;
    if (!seen || !element || typeof element.animate !== "function") return undefined;
    const animation = playReveal(element);
    return () => animation.cancel();
  }, [loading, target]);
}

/*
 * A Suspense fallback and the content that replaces it are different components, so the fallback
 * leaves a note when it goes: the moment it went, if it had been seen. The content takes the note
 * in the same commit.
 */
let seenScreenGoneAt: number | null = null;

/** Call in a skeleton screen used as a Suspense fallback, so SkeletonScreenReveal knows it was seen. */
export function useSkeletonScreen() {
  useLayoutEffect(() => {
    const shownAt = now();
    return () => {
      const at = now();
      seenScreenGoneAt = skeletonWasSeen(shownAt, at) ? at : null;
    };
  }, []);
}

/**
 * Rendered inside a Suspense boundary beside its content. When the boundary's skeleton screen was
 * seen, the content in `target` fades and rises in as it arrives; after a fast load it shows at once.
 */
export function SkeletonScreenReveal({ target, rise = 4 }: { target: RefObject<HTMLElement | null>; rise?: number }) {
  useLayoutEffect(() => {
    const goneAt = seenScreenGoneAt;
    seenScreenGoneAt = null;
    // The note is only good for the commit that took the skeleton away.
    if (goneAt === null || now() - goneAt > 100) return;
    const element = target.current;
    if (!element || typeof element.animate !== "function") return;
    const animation = playReveal(element, rise);
    return () => animation.cancel();
  }, [rise, target]);
  return null;
}
