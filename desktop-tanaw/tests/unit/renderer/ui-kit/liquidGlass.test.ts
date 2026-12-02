import { afterEach, describe, expect, it, vi } from "vitest";
import { channelMatrix, displacementField, refractionMode, rimDepth, supportsBackdropRefraction } from "../../../../src/ui-kit/lib/liquidGlassMap";

const pixel = (field: Uint8ClampedArray, width: number, x: number, y: number) => {
  const index = (y * width + x) * 4;
  return { red: field[index], green: field[index + 1] };
};

describe("displacementField", () => {
  const size = { width: 400, height: 52, radius: 19 };
  const field = displacementField(size);

  it("is the size of the pane", () => {
    expect(field.length).toBe(400 * 52 * 4);
  });

  it("bends inward along the top and bottom edges, most at the rim", () => {
    const top = pixel(field, 400, 200, 0);
    const bottom = pixel(field, 400, 200, 51);
    // Green above 128 pushes down (reads from below); below 128 pushes up. No sideways push mid-edge.
    expect(top.green).toBeGreaterThan(220);
    expect(bottom.green).toBeLessThan(36);
    expect(top.red).toBe(128);
    // Weaker a few pixels in.
    expect(pixel(field, 400, 200, 8).green).toBeLessThan(top.green);
  });

  it("leaves the middle line true and bends the rounded ends both ways", () => {
    expect(pixel(field, 400, 200, 26)).toEqual({ red: 128, green: 128 });
    const leftEnd = pixel(field, 400, 0, 26);
    expect(leftEnd.red).toBeGreaterThan(220);
    const topLeftCorner = pixel(field, 400, 4, 4);
    expect(topLeftCorner.red).toBeGreaterThan(128);
    expect(topLeftCorner.green).toBeGreaterThan(128);
  });

  it("reaches most of the way to the middle on a slim pane", () => {
    expect(rimDepth(52)).toBeCloseTo(21.84);
    expect(rimDepth(200)).toBe(24);
  });
});

describe("channelMatrix", () => {
  it("keeps one colour channel at full alpha", () => {
    expect(channelMatrix(0).split(/\s+/).map(Number)).toEqual([1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1, 0]);
    expect(channelMatrix(2).split(/\s+/).map(Number)).toEqual([0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 1, 0]);
  });
});

describe("refraction support", () => {
  afterEach(() => vi.unstubAllGlobals());

  const stub = (navigatorValue: object, supports: (property: string, value: string) => boolean) => {
    vi.stubGlobal("CSS", { supports });
    vi.stubGlobal("navigator", navigatorValue);
  };
  const firefox = { userAgent: "Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:133.0) Gecko/20100101 Firefox/133.0" };

  it("bends the backdrop in Chromium-based browsers", () => {
    stub({ userAgentData: { brands: [{ brand: "Chromium" }, { brand: "Google Chrome" }] }, userAgent: "" }, () => true);
    expect(supportsBackdropRefraction()).toBe(true);
    expect(refractionMode()).toBe("backdrop");
  });

  it("uses the live mirror in Firefox, which cannot filter a backdrop", () => {
    stub(firefox, (property, value) => property === "backdrop-filter" || value.startsWith("-moz-element("));
    expect(supportsBackdropRefraction()).toBe(false);
    expect(refractionMode()).toBe("mirror");
  });

  it("shows clear glass in Firefox when the page names nothing to mirror", () => {
    stub(firefox, (property, value) => property === "backdrop-filter" || value.startsWith("-moz-element("));
    expect(refractionMode(false)).toBeNull();
  });

  it("falls back to clear glass where neither is possible", () => {
    stub({ userAgent: "Mozilla/5.0 (Macintosh; Intel Mac OS X 14_0) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Safari/605.1.15" }, (property) => property === "backdrop-filter");
    expect(refractionMode()).toBeNull();
  });
});
