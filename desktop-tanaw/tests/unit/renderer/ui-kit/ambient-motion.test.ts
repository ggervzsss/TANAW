import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { AMBIENT_ANIMATIONS, AMBIENT_FRAME_MS, AMBIENT_IDLE_CHECK_MS, drawsWithoutGpu, startAmbientAnimationClock } from "../../../../src/ui-kit/lib/ambient-motion";

type FakeAnimation = { animationName: string; playState: AnimationPlayState; currentTime: number | null; playbackRate: number; cancel: () => void };
type Listener = (event: Event) => void;

function fakeAnimation(animationName: string, currentTime = 0): FakeAnimation {
  const animation: FakeAnimation = { animationName, playState: "running", currentTime, playbackRate: 1, cancel: () => void (animation.playState = "idle") };
  return animation;
}

/** A page with a manual clock: `advance` moves time on and fires every timer that falls due. */
function fakePage(initial: FakeAnimation[] = []) {
  let time = 1000;
  let nextId = 1;
  const timers = new Map<number, { at: number; callback: () => void; delay: number }>();
  const listeners = new Set<Listener>();
  const page = {
    delays: [] as number[],
    target: {
      addEventListener: (_type: string, listener: Listener) => listeners.add(listener),
      removeEventListener: (_type: string, listener: Listener) => listeners.delete(listener),
      getAnimations: () => initial as unknown as Animation[],
    } as unknown as Document,
    options() {
      return {
        target: page.target,
        now: () => time,
        setTimer: (callback: () => void, delay: number) => {
          page.delays.push(delay);
          timers.set(nextId, { at: time + delay, callback, delay });
          return nextId++;
        },
        clearTimer: (id: number) => void timers.delete(id),
      };
    },
    start(animationName: string, animations: FakeAnimation[]) {
      const event = { animationName, target: { getAnimations: () => animations } };
      listeners.forEach((listener) => listener(event as unknown as Event));
    },
    advance(ms: number) {
      const end = time + ms;
      for (;;) {
        const due = [...timers.entries()].filter(([, timer]) => timer.at <= end).sort((a, b) => a[1].at - b[1].at)[0];
        if (!due) break;
        timers.delete(due[0]);
        time = due[1].at;
        due[1].callback();
      }
      time = end;
    },
    /** Moves time on to the next timer and fires only that one. */
    runNext() {
      const next = [...timers.entries()].sort((a, b) => a[1].at - b[1].at)[0];
      if (!next) return;
      timers.delete(next[0]);
      time = next[1].at;
      next[1].callback();
    },
    pending: () => timers.size,
    listeners: () => listeners.size,
  };
  return page;
}

describe("startAmbientAnimationClock", () => {
  it("holds an ambient loop still and moves it on one frame per tick, leaving other animations alone", () => {
    const ring = fakeAnimation("dash-live-ring", 250);
    const spinner = fakeAnimation("report-note-spin", 250);
    const page = fakePage([ring, spinner]);
    startAmbientAnimationClock(page.options());

    expect(ring.playbackRate).toBe(0);
    expect(spinner.playbackRate).toBe(1);

    page.advance(AMBIENT_FRAME_MS * 3);
    expect(ring.currentTime).toBeCloseTo(250 + AMBIENT_FRAME_MS * 3);
    expect(spinner.currentTime).toBe(250);
  });

  it("moves a loop that starts later on the same tick as the others", () => {
    const ring = fakeAnimation("dash-live-ring", 100);
    const page = fakePage([ring]);
    startAmbientAnimationClock(page.options());
    page.advance(AMBIENT_FRAME_MS / 2);
    const dot = fakeAnimation("dash-live", 0);
    page.start("dash-live", [dot]);
    expect(dot.playbackRate).toBe(0);
    expect(page.pending()).toBe(1);

    page.runNext();
    expect(ring.currentTime).toBeCloseTo(100 + AMBIENT_FRAME_MS);
    expect(dot.currentTime).toBeCloseTo(AMBIENT_FRAME_MS);
  });

  it("leaves a loop that CSS paused where it was, slows to an idle check, and resumes without a jump", () => {
    const ring = fakeAnimation("dash-live-ring", 0);
    const page = fakePage([ring]);
    startAmbientAnimationClock(page.options());
    page.advance(AMBIENT_FRAME_MS);
    const pausedAt = ring.currentTime;

    ring.playState = "paused";
    page.advance(AMBIENT_FRAME_MS * 30);
    expect(ring.currentTime).toBe(pausedAt);
    expect(page.delays.at(-1)).toBe(AMBIENT_IDLE_CHECK_MS);

    ring.playState = "running";
    page.runNext();
    expect(ring.currentTime).toBeCloseTo((pausedAt ?? 0) + AMBIENT_FRAME_MS * 2);
    expect(page.delays.at(-1)).toBeCloseTo(AMBIENT_FRAME_MS);
  });

  it("lets go of a cancelled loop and stops ticking when none is left", () => {
    const ring = fakeAnimation("dash-live-ring", 0);
    const page = fakePage([ring]);
    startAmbientAnimationClock(page.options());

    ring.playState = "idle";
    page.advance(AMBIENT_FRAME_MS);
    expect(ring.playbackRate).toBe(1);
    expect(page.pending()).toBe(0);
  });

  it("gives every loop back its own timing when stopped", () => {
    const ring = fakeAnimation("dash-live-ring", 0);
    const page = fakePage([ring]);
    const clock = startAmbientAnimationClock(page.options());

    clock.stop();
    expect(ring.playbackRate).toBe(1);
    expect(page.pending()).toBe(0);
    expect(page.listeners()).toBe(0);
  });

  it("lets the loops rest once told to: running ones and ones that start later are cancelled", () => {
    const ring = fakeAnimation("dash-live-ring", 400);
    const spinner = fakeAnimation("report-note-spin", 0);
    const page = fakePage([ring, spinner]);
    const clock = startAmbientAnimationClock(page.options());

    clock.rest();
    expect(ring.playState).toBe("idle");
    expect(ring.playbackRate).toBe(1);
    expect(spinner.playState).toBe("running");
    expect(page.pending()).toBe(0);

    const dot = fakeAnimation("dash-live", 0);
    page.start("dash-live", [dot]);
    expect(dot.playState).toBe("idle");
    expect(page.pending()).toBe(0);
  });

  it("names only loops that exist in the stylesheets", () => {
    const root = path.resolve(__dirname, "../../../../src");
    const styles = readdirSync(root, { recursive: true, encoding: "utf8" })
      .filter((file) => file.endsWith(".css"))
      .map((file) => readFileSync(path.join(root, file), "utf8"))
      .join("\n");
    for (const name of AMBIENT_ANIMATIONS) expect(styles, name).toMatch(new RegExp(`@keyframes ${name}\\s*\\{`));
  });
});

describe("drawsWithoutGpu", () => {
  it("reports software drawing when WebGL refuses a context with a major performance caveat", () => {
    const requested: unknown[] = [];
    const canvas = { getContext: (_type: string, attributes: unknown) => (requested.push(attributes), null) } as unknown as HTMLCanvasElement;
    expect(drawsWithoutGpu(() => canvas)).toBe(true);
    expect(requested).toEqual([{ failIfMajorPerformanceCaveat: true }]);
  });

  it("reports GPU drawing, and gives the probe context back", () => {
    let lost = false;
    const context = { getExtension: () => ({ loseContext: () => void (lost = true) }) };
    const canvas = { getContext: () => context } as unknown as HTMLCanvasElement;
    expect(drawsWithoutGpu(() => canvas)).toBe(false);
    expect(lost).toBe(true);
  });
});
