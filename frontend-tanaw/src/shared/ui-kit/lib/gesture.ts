/**
 * The arithmetic behind the kit's gestures: how far a dragged thing has gone, how fast it was
 * moving when it was let go, where that speed would carry it, and how it resists a drag past its
 * end. Pure functions, so the gestures (lib/swipe-dismiss.ts) and their tests share them.
 *
 * Velocities are in pixels per second, distances in pixels.
 */

/**
 * How much of the drag past an end is shown: the further it goes, the less each extra pixel moves
 * it, so the edge seems to stretch and pull back rather than stop dead. `dimension` is the size of
 * the thing being dragged along that axis; the result never passes it. The constant 0.55 is the
 * familiar resistance of a scroll view pulled past its end.
 */
export function rubberBand(overshoot: number, dimension: number, constant = 0.55): number {
  if (overshoot === 0 || dimension <= 0) return 0;
  const distance = Math.abs(overshoot);
  const stretched = (1 - 1 / ((distance * constant) / dimension + 1)) * dimension;
  return Math.sign(overshoot) * stretched;
}

/**
 * Where something let go at `velocity` would come to rest if it slowed the way a flicked list does
 * (losing a fixed share of its speed every millisecond). A fling is judged by this projected
 * distance, so a short quick flick counts as much as a long slow drag.
 */
export function projectDistance(velocity: number, decelerationRate = 0.998): number {
  return ((velocity / 1000) * decelerationRate) / (1 - decelerationRate);
}

export type FlingInput = {
  /** How far it has been dragged along the dismiss axis (positive toward the dismiss direction). */
  offset: number;
  /** Its speed along that axis when let go (positive toward the dismiss direction). */
  velocity: number;
  /** How far it must be carried, by drag and momentum together, to count as thrown away. */
  distance: number;
  /** A flick at least this fast counts on its own, however short (pixels per second). */
  minVelocity?: number;
};

/**
 * Whether a drag that has just ended should dismiss: either the drag and its momentum together
 * pass `distance`, or a deliberate flick toward the dismiss direction was faster than
 * `minVelocity`, even if it barely moved. A flick back toward the start never dismisses.
 */
export function isFling({ offset, velocity, distance, minVelocity = 650 }: FlingInput): boolean {
  if (velocity < -120) return false;
  if (velocity >= minVelocity && offset > 4) return true;
  return offset + projectDistance(Math.max(velocity, 0)) >= distance;
}

type Sample = { x: number; y: number; t: number };

/** Samples older than this no longer count toward the release velocity. */
const VELOCITY_WINDOW_MS = 100;

/**
 * Tracks a pointer's recent positions and reports its velocity over the last tenth of a second, so
 * a drag that pauses before release is read as slow, and a flick at the end of a slow drag as fast.
 */
export class VelocityTracker {
  private samples: Sample[] = [];

  add(x: number, y: number, t: number) {
    this.samples.push({ x, y, t });
    const cutoff = t - VELOCITY_WINDOW_MS;
    while (this.samples.length > 2 && this.samples[0].t < cutoff) this.samples.shift();
  }

  reset() {
    this.samples = [];
  }

  /** Pixels per second along each axis; zero until two samples apart in time. */
  velocity(now?: number): { x: number; y: number } {
    const last = this.samples[this.samples.length - 1];
    const first = this.samples[0];
    if (!last || !first || last === first) return { x: 0, y: 0 };
    // A pointer that has rested since its last move has no speed left.
    if (now !== undefined && now - last.t > VELOCITY_WINDOW_MS) return { x: 0, y: 0 };
    const elapsed = last.t - first.t;
    if (elapsed <= 0) return { x: 0, y: 0 };
    return { x: ((last.x - first.x) / elapsed) * 1000, y: ((last.y - first.y) / elapsed) * 1000 };
  }
}
