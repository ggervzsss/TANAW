import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it } from "vitest";
import { StepProgress } from "../../../../src/ui-kit/components/StepProgress";
import { SuccessMark } from "../../../../src/ui-kit/components/SuccessMark";
import { STAGGER_MAX_MS, STAGGER_STEP_MS, staggerDelay } from "../../../../src/ui-kit/lib/motion";
import { PRESS_ORIGIN_FRESH_MS, recentPress, setLastPress, trackPressOrigins, transformOriginFor } from "../../../../src/ui-kit/lib/press-origin";
import { CELLS, figureValue, restingCell, rollTarget } from "../../../../src/ui-kit/lib/rolling-number";

describe("origin awareness", () => {
  afterEach(() => setLastPress(null));

  it("grows a panel from the press point, held inside the panel", () => {
    const box = { left: 100, top: 200, width: 400, height: 300 };
    expect(transformOriginFor(box, { x: 150, y: 260 })).toBe("50px 60px");
    expect(transformOriginFor(box, { x: 20, y: 900 })).toBe("0px 300px");
    expect(transformOriginFor(box, null)).toBe("50% 50%");
  });

  it("forgets a press that is too old to have opened what appears now", () => {
    setLastPress({ x: 10, y: 20, at: 1000 });
    expect(recentPress(1000 + PRESS_ORIGIN_FRESH_MS - 1)).toMatchObject({ x: 10, y: 20 });
    expect(recentPress(1000 + PRESS_ORIGIN_FRESH_MS + 1)).toBeNull();
  });

  it("listens in the capture phase and stops cleanly", () => {
    const added: string[] = [];
    const removed: string[] = [];
    const target = {
      addEventListener: (type: string) => added.push(type),
      removeEventListener: (type: string) => removed.push(type),
    } as unknown as Window;
    const stop = trackPressOrigins(target);
    expect(added).toEqual(["pointerdown", "keydown"]);
    stop();
    expect(removed).toEqual(["pointerdown", "keydown"]);
  });
});

describe("rolling numbers", () => {
  it("reads the number behind a formatted figure", () => {
    expect(figureValue("1,284")).toBe(1284);
    expect(figureValue("+12")).toBe(12);
    expect(figureValue("98%")).toBe(98);
    expect(figureValue("—")).toBeNull();
    expect(figureValue("Monday")).toBeNull();
  });

  it("rolls forward through 9 into the next run and back through 0 into the previous one", () => {
    expect(rollTarget(restingCell(8), 2, 1)).toEqual({ from: 18, to: 22 });
    expect(rollTarget(restingCell(2), 8, -1)).toEqual({ from: 12, to: 8 });
    expect(rollTarget(restingCell(3), 7, 1)).toEqual({ from: 13, to: 17 });
  });

  it("moves a mid-roll start back onto the middle run, so every target stays on the strip", () => {
    for (const from of [4.5, 15.2, 27.8]) {
      for (const digit of [0, 5, 9]) {
        for (const direction of [1, -1] as const) {
          const { to } = rollTarget(from, digit, direction);
          expect(to).toBeGreaterThanOrEqual(0);
          expect(to).toBeLessThan(CELLS);
        }
      }
    }
  });
});

describe("staggering", () => {
  it("steps items apart and caps the wait, so a list is whole quickly", () => {
    expect(staggerDelay(0)).toBe(0);
    expect(staggerDelay(2)).toBe(2 * STAGGER_STEP_MS);
    expect(staggerDelay(40)).toBe(STAGGER_MAX_MS);
    expect(staggerDelay(-3)).toBe(0);
  });
});

describe("step progress", () => {
  const steps = ["Email", "Code", "New password"];

  it("marks done, current and remaining steps from the steps really finished", () => {
    const html = renderToStaticMarkup(<StepProgress steps={steps} completed={1} />);
    expect(html.match(/data-state="(\w+)"/g)).toEqual(['data-state="done"', 'data-state="current"', 'data-state="next"']);
    expect(html).toContain('role="progressbar"');
    expect(html).toContain('aria-valuenow="1"');
    expect(html).toContain('aria-valuetext="Step 2 of 3: Code"');
  });

  it("reads as finished once every step is done, and never runs past the end", () => {
    const html = renderToStaticMarkup(<StepProgress steps={steps} completed={9} />);
    expect(html).toContain('aria-valuenow="3"');
    expect(html).toContain('aria-valuetext="All 3 steps done"');
    expect(html).not.toContain('data-state="current"');
  });

  it("can leave the step name to the heading beside it", () => {
    expect(renderToStaticMarkup(<StepProgress steps={steps} completed={0} showLabel={false} />)).not.toContain("tanaw-step-progress__label");
  });
});

describe("success mark", () => {
  it("is decorative, sized as asked", () => {
    const html = renderToStaticMarkup(<SuccessMark size={48} />);
    expect(html).toContain('aria-hidden="true"');
    expect(html).toContain("width:48px");
  });
});
