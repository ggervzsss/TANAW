import { describe, expect, it } from "vitest";
import { topbarNavFits } from "../../../../../src/app/layouts/portal/hooks/useTopbarNavFits";

// The IT topbar at 1280px: 32px padding each side, 20px gaps.
const itAt1280 = { row: 1280, padding: 64, gap: 20, brand: 244, nav: 545, actions: 278 };

describe("topbar links fit", () => {
  it("keeps the links in the bar when brand, links and controls fit with room to spare", () => {
    expect(topbarNavFits(itAt1280)).toBe(true);
  });

  it("hands the links to the menu when a larger text size would run them into the account controls", () => {
    const scale = 1.25;
    expect(topbarNavFits({ ...itAt1280, brand: itAt1280.brand * scale, nav: itAt1280.nav * scale, actions: itAt1280.actions * scale })).toBe(false);
  });

  it("keeps a little room between the last link and the controls", () => {
    const exact = itAt1280.padding + itAt1280.brand + itAt1280.gap * 3 + 1 + itAt1280.nav + itAt1280.actions;
    expect(topbarNavFits({ ...itAt1280, row: exact })).toBe(false);
    expect(topbarNavFits({ ...itAt1280, row: exact + 16 })).toBe(true);
  });
});
