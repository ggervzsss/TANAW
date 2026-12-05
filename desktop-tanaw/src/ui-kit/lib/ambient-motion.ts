/**
 * The interface's ambient loops advance together on one clock, 30 times a second, instead of at
 * the display's refresh rate, and rest where the window is drawn without a GPU.
 *
 * In every frame where a looping animation changes, Chromium composes and presents the whole
 * window, as often as the display refreshes. On a 144 Hz display the dashboard's 8 px live ring kept
 * a quarter of a CPU core busy, and the sign-in screen's loops close to half of one. These loops
 * move by a fraction of a pixel per refresh, so 30 drawings a second look the same. Their
 * keyframes, easing and timing are untouched, and they all change on the same tick, so together
 * they never ask for more than 30 frames a second. Spinners, progress bars and skeleton sweeps
 * keep the full rate: they report work in progress.
 *
 * Without a GPU every frame is drawn in software: the sign-in stage alone then took a whole core
 * and still managed only 16 frames a second, at any clock rate. There the loops rest as they do
 * with reduced motion, and everything else, the glass included, stays as it is.
 */
export const AMBIENT_FRAME_MS = 1000 / 30;

/** While every ambient loop is paused (the window hidden, a panel out of view), the clock checks back this often. */
export const AMBIENT_IDLE_CHECK_MS = 1000;

/** The @keyframes names of the ambient loops. */
export const AMBIENT_ANIMATIONS: ReadonlySet<string> = new Set([
  // Dashboard: the dot beside each live location, and the ring on the live badge and on the reading right now.
  "dash-live",
  "dash-live-ring",
  // Cameras: the light drifting behind the live metrics, and the icon breathing while a camera connects.
  "camera-metrics-ambient-drift",
  "camera-metrics-glow-drift",
  "camera-breathe",
  // Sign-in: the stage's aura, shimmer, pointer glow, drifting particles and sampaguita.
  "tanaw-stage-aura",
  "tanaw-ambient-shimmer",
  "tanaw-cursor-ripple",
  "tanaw-particle-drift",
  "tanaw-sampaguita-breathe",
]);

/** Set on the root element when the window is drawn without a GPU. */
export const SOFTWARE_RENDERING_ATTRIBUTE = "data-software-rendering";

type ClockTarget = Pick<Document, "addEventListener" | "removeEventListener"> & Partial<Pick<Document, "getAnimations">>;

type ClockOptions = {
  target?: ClockTarget;
  names?: ReadonlySet<string>;
  now?: () => number;
  setTimer?: (callback: () => void, delay: number) => number;
  clearTimer?: (timer: number) => void;
};

export type AmbientAnimationClock = {
  /** From now on the loops rest: each one, running or still to come, is cancelled and shows its resting style. */
  rest: () => void;
  /** Stops the clock and gives the loops back their own timing. */
  stop: () => void;
};

const isAmbient = (animation: Animation, names: ReadonlySet<string>) => names.has((animation as CSSAnimation).animationName);

/**
 * Starts the shared clock: each ambient loop is held still and moved on once per tick, while CSS
 * keeps deciding whether it runs or is paused.
 */
export function startAmbientAnimationClock(options: ClockOptions = {}): AmbientAnimationClock {
  const target = options.target ?? document;
  const names = options.names ?? AMBIENT_ANIMATIONS;
  const now = options.now ?? (() => performance.now());
  const setTimer = options.setTimer ?? ((callback: () => void, delay: number) => window.setTimeout(callback, delay));
  const clearTimer = options.clearTimer ?? ((timer: number) => window.clearTimeout(timer));
  // Each loop on the clock, and how far into its own timeline the clock has drawn it.
  const drawn = new Map<Animation, number>();
  let timer: number | null = null;
  let delay = 0;
  let lastTick = now();
  let resting = false;

  const schedule = (next: number) => {
    if (timer !== null) clearTimer(timer);
    delay = next;
    timer = setTimer(tick, next);
  };

  const unschedule = () => {
    if (timer !== null) clearTimer(timer);
    timer = null;
  };

  const release = (animation: Animation) => {
    drawn.delete(animation);
    animation.playbackRate = 1;
  };

  const settle = (animation: Animation) => {
    release(animation);
    // A cancelled CSS animation stays off until its animation-name changes: the element keeps its resting style.
    animation.cancel();
  };

  function tick() {
    timer = null;
    const at = now();
    // A late tick (a busy page, or the idle check) moves the loops on by two frames at most, so they never jump.
    const step = Math.min(at - lastTick, AMBIENT_FRAME_MS * 2);
    lastTick = at;
    let running = false;
    for (const [animation, time] of drawn) {
      // Cancelled: its element went, or its styles no longer name it. A replayed one keeps its own timing.
      if (animation.playState === "idle") {
        release(animation);
        continue;
      }
      if (animation.playState !== "running") continue;
      running = true;
      drawn.set(animation, time + step);
      animation.currentTime = time + step;
    }
    if (drawn.size > 0) schedule(running ? AMBIENT_FRAME_MS : AMBIENT_IDLE_CHECK_MS);
  }

  const adopt = (animations: Iterable<Animation>) => {
    let adopted = false;
    for (const animation of animations) {
      if (drawn.has(animation) || !isAmbient(animation, names)) continue;
      if (resting) {
        animation.cancel();
        continue;
      }
      drawn.set(animation, Number(animation.currentTime ?? 0));
      // Held still between ticks. CSS still pauses and resumes it through animation-play-state.
      animation.playbackRate = 0;
      adopted = true;
    }
    if (adopted && (timer === null || delay !== AMBIENT_FRAME_MS)) {
      lastTick = now();
      schedule(AMBIENT_FRAME_MS);
    }
  };

  const started = (event: Event) => {
    if (!names.has((event as AnimationEvent).animationName)) return;
    const element = event.target as Element | null;
    if (element && typeof element.getAnimations === "function") adopt(element.getAnimations({ subtree: true }));
  };

  target.addEventListener("animationstart", started, true);
  if (typeof target.getAnimations === "function") adopt(target.getAnimations());

  return {
    rest() {
      resting = true;
      unschedule();
      for (const animation of [...drawn.keys()]) settle(animation);
    },
    stop() {
      target.removeEventListener("animationstart", started, true);
      unschedule();
      for (const animation of [...drawn.keys()]) release(animation);
    },
  };
}

/**
 * Whether the window is drawn without a GPU: compositing in software, as with a blocklisted or
 * crashed graphics driver, a remote desktop session or a virtual machine. WebGL then refuses a
 * context that would carry a major performance caveat.
 */
export function drawsWithoutGpu(createCanvas: () => HTMLCanvasElement = () => document.createElement("canvas")) {
  const context = createCanvas().getContext("webgl", { failIfMajorPerformanceCaveat: true });
  if (!context) return true;
  context.getExtension("WEBGL_lose_context")?.loseContext();
  return false;
}

/**
 * Starts the ambient clock, then, once the page is idle (the check takes a moment and the first
 * paint should not wait for it), lets the loops rest if the window is drawn without a GPU.
 */
export function startAdaptiveAmbientMotion() {
  const clock = startAmbientAnimationClock();
  const check = () => {
    if (!drawsWithoutGpu()) return;
    document.documentElement.setAttribute(SOFTWARE_RENDERING_ATTRIBUTE, "");
    clock.rest();
  };
  if (typeof window.requestIdleCallback === "function") window.requestIdleCallback(check, { timeout: 2000 });
  else window.setTimeout(check, 1000);
  return clock;
}
