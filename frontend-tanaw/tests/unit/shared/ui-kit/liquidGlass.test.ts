import { afterEach, describe, expect, it, vi } from "vitest";
import { channelMatrix, displacementField, lensSliceFields, prefersPlainGlass, refractionMode, rimDepth, supportsBackdropRefraction } from "@/shared/ui-kit/lib/liquidGlassMap";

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

describe("lensSliceFields", () => {
  const { left, middle, right, cap, height } = lensSliceFields(54, 12);

  it("cuts a capsule into two rounded ends and one middle column", () => {
    expect(cap).toBe(27);
    expect(height).toBe(54);
    expect(left.length).toBe(27 * 54 * 4);
    expect(middle.length).toBe(54 * 4);
    expect(right.length).toBe(27 * 54 * 4);
  });

  it("stretches without tearing: the middle column bends only up and down, true at its centre", () => {
    const top = pixel(middle, 1, 0, 0);
    const centre = pixel(middle, 1, 0, 27);
    expect(top.red).toBe(128);
    expect(top.green).toBeGreaterThan(200);
    expect(centre).toEqual({ red: 128, green: 128 });
  });

  it("bends the ends inward, each its own way, and leaves the droplet's middle true", () => {
    expect(pixel(left, 27, 0, 27).red).toBeGreaterThan(200);
    expect(pixel(right, 27, 26, 27).red).toBeLessThan(56);
    expect(pixel(left, 27, 26, 27)).toEqual({ red: 128, green: 128 });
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

  it("knows Blink by what it supports, whatever the user agent claims (Chrome's iPhone emulation)", () => {
    const iphone = { userAgent: "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1" };
    stub(iphone, (property, value) => property === "backdrop-filter" || (property === "-webkit-app-region" && value === "drag"));
    expect(supportsBackdropRefraction()).toBe(true);
    stub(iphone, (property) => property === "backdrop-filter");
    expect(supportsBackdropRefraction()).toBe(false);
  });

  it("falls back to clear glass where neither is possible", () => {
    stub({ userAgent: "Mozilla/5.0 (Macintosh; Intel Mac OS X 14_0) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Safari/605.1.15" }, (property) => property === "backdrop-filter");
    expect(refractionMode()).toBeNull();
  });
});

describe("prefersPlainGlass", () => {
  afterEach(() => vi.unstubAllGlobals());

  const device = ({ memory = 8, software = false, lessTransparency = false } = {}) => {
    vi.stubGlobal("window", { matchMedia: (query: string) => ({ matches: lessTransparency && query.includes("reduced-transparency") }) });
    vi.stubGlobal("document", { documentElement: { hasAttribute: (name: string) => software && name === "data-software-rendering" } });
    vi.stubGlobal("navigator", { deviceMemory: memory });
  };

  it("keeps the refracting glass on a capable phone", () => {
    device();
    expect(prefersPlainGlass()).toBe(false);
  });

  it("falls back to frosted glass on a 2 GB phone, without a GPU, or when less transparency is asked for", () => {
    device({ memory: 2 });
    expect(prefersPlainGlass()).toBe(true);
    device({ software: true });
    expect(prefersPlainGlass()).toBe(true);
    device({ lessTransparency: true });
    expect(prefersPlainGlass()).toBe(true);
  });
});
