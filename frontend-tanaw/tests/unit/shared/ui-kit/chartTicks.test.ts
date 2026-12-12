import { describe, expect, it } from "vitest";
import { DAY_STEPS, HOUR_STEPS, MONTH_STEPS, evenTickIndices, tickStep } from "@/shared/ui-kit/lib/chartTicks";

describe("tickStep", () => {
  it("labels every period while each label has its room", () => {
    // 12 months across 880px: 80px apart, more than the 44px a month label needs.
    expect(tickStep(12, 880, { minGap: 44, steps: MONTH_STEPS })).toBe(1);
  });

  it("takes the smallest round step that leaves each label its room", () => {
    // 20 hours across 300px: about 15.8px apart, so a 48px label needs every 4th hour (63px).
    expect(tickStep(20, 300, { minGap: 48, steps: HOUR_STEPS })).toBe(4);
    // 31 days across 300px: 10px apart, so a 54px label needs every 6th day; the round step is 7.
    expect(tickStep(31, 300, { minGap: 54, steps: DAY_STEPS })).toBe(7);
  });

  it("goes past the round steps when even the largest is too close", () => {
    expect(tickStep(200, 100, { minGap: 50, steps: MONTH_STEPS })).toBe(100);
  });

  it("is 1 for a single period or no width yet", () => {
    expect(tickStep(1, 300)).toBe(1);
    expect(tickStep(24, 0)).toBe(1);
  });
});

describe("evenTickIndices", () => {
  it("labels whole steps from the first period, so the gaps stay equal", () => {
    expect(evenTickIndices(20, 300, { minGap: 48, steps: HOUR_STEPS })).toEqual([0, 4, 8, 12, 16]);
  });

  it("labels every period on a wide chart", () => {
    expect(evenTickIndices(5, 800)).toEqual([0, 1, 2, 3, 4]);
  });

  it("is empty with no periods", () => {
    expect(evenTickIndices(0, 300)).toEqual([]);
  });

  it("never labels past the last period", () => {
    const indices = evenTickIndices(24, 320, { minGap: 48, steps: HOUR_STEPS });
    expect(Math.max(...indices)).toBeLessThan(24);
    expect(new Set(indices.slice(1).map((index, at) => index - indices[at])).size).toBe(1);
  });
});
