import { afterEach, describe, expect, it } from "vitest";
import { panelSliceFields, panelSliceLayout } from "@/shared/ui-kit/lib/liquidGlassMap";
import { morphContentOpacity, morphFrame } from "@/shared/ui-kit/lib/originMorph";
import { recentPressControl, setLastPress } from "@/shared/ui-kit/lib/press-origin";

const pixel = (field: Uint8ClampedArray, width: number, x: number, y: number) => {
  const index = (y * width + x) * 4;
  return { red: field[index], green: field[index + 1], blue: field[index + 2] };
};

describe("panelSliceFields", () => {
  const fields = panelSliceFields(20, 22);

  it("cuts one field into four corners and four one-pixel edges", () => {
    expect(fields.size).toBe(23);
    expect(fields.topLeft.length).toBe(23 * 23 * 4);
    expect(fields.top.length).toBe(23 * 4);
    expect(fields.left.length).toBe(23 * 4);
  });

  it("bends inward at the rim, strongest there, and marks how strongly in blue", () => {
    const rim = pixel(fields.top, 1, 0, 0);
    const inner = pixel(fields.top, 1, 0, 22);
    expect(rim.red).toBe(128);
    expect(rim.green).toBeGreaterThan(200);
    expect(rim.blue).toBeGreaterThan(200);
    expect(inner.blue).toBeLessThan(rim.blue);
    expect(pixel(fields.left, 23, 0, 0).red).toBeGreaterThan(200);
    expect(pixel(fields.bottom, 1, 0, 22).green).toBeLessThan(56);
  });
});

describe("panelSliceLayout", () => {
  it("puts the corners in the corners and stretches the edges between them, overlapping by a pixel", () => {
    const layout = panelSliceLayout(300, 200, 23);
    expect(layout.topRight).toEqual({ x: 277, y: 0, width: 23, height: 23 });
    expect(layout.bottomLeft).toEqual({ x: 0, y: 177, width: 23, height: 23 });
    expect(layout.top).toEqual({ x: 22, y: 0, width: 256, height: 23 });
    expect(layout.right).toEqual({ x: 277, y: 22, width: 23, height: 156 });
  });

  it("shrinks the corners on a panel smaller than two of them, as a panel growing from a control is", () => {
    const layout = panelSliceLayout(44, 30, 23);
    expect(layout.topLeft.width).toBe(15);
    expect(layout.bottomRight).toEqual({ x: 29, y: 15, width: 15, height: 15 });
    expect(layout.top.width).toBeGreaterThanOrEqual(1);
  });
});

describe("morphFrame", () => {
  const control = { left: 300, top: -40, width: 44, height: 44, radius: 22 };
  const panel = { width: 360, height: 520 };

  it("starts as the control and ends as the panel", () => {
    const start = morphFrame(0, control, panel, 20);
    expect(start).toMatchObject({ x: 300, y: -40, width: 44, height: 44, radius: 22, radiusBottom: 22, opacity: 0 });
    const end = morphFrame(1, control, panel, 20);
    expect(end).toMatchObject({ x: 0, y: 0, width: 360, height: 520, radius: 20, radiusBottom: 20, opacity: 1 });
  });

  it("moves its top and bottom corners apart for a sheet on the foot of the screen", () => {
    const end = morphFrame(1, control, panel, { top: 24, bottom: 0 });
    expect(end.radius).toBe(24);
    expect(end.radiusBottom).toBe(0);
  });

  it("never turns inside out or rounds past half its size, even past either end of the spring", () => {
    const under = morphFrame(-0.2, { ...control, width: 4, height: 4 }, panel, 20);
    expect(under.width).toBeGreaterThanOrEqual(1);
    expect(under.height).toBeGreaterThanOrEqual(1);
    expect(under.radius).toBeLessThanOrEqual(Math.min(under.width, under.height) / 2);
    expect(under.opacity).toBe(0);
    expect(morphFrame(1.04, control, panel, 20).opacity).toBe(1);
  });
});

describe("morphContentOpacity", () => {
  it("shows the content only once the glass is nearly open", () => {
    expect(morphContentOpacity(0.4)).toBe(0);
    expect(morphContentOpacity(0.87)).toBe(1);
  });

  it("hides it sooner on the way back, before the glass draws in around it", () => {
    expect(morphContentOpacity(0.7, true)).toBeLessThan(morphContentOpacity(0.7));
    expect(morphContentOpacity(0.66, true)).toBe(0);
    expect(morphContentOpacity(0.94, true)).toBeCloseTo(1);
  });
});

describe("recentPressControl", () => {
  afterEach(() => setLastPress(null));

  it("names the control a recent press was on while it is still on the page", () => {
    const control = { isConnected: true } as Element;
    setLastPress({ x: 0, y: 0, at: 1000, control });
    expect(recentPressControl(1100)).toBe(control);
    expect(recentPressControl(1000 + 5000)).toBeNull();
  });

  it("forgets a control that has left the page, and a press on nothing", () => {
    setLastPress({ x: 0, y: 0, at: 1000, control: { isConnected: false } as Element });
    expect(recentPressControl(1100)).toBeNull();
    setLastPress({ x: 0, y: 0, at: 1000 });
    expect(recentPressControl(1100)).toBeNull();
  });
});
