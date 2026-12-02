import { describe, expect, it } from "vitest";
import { OUTLINE_MIN_OFFSET, activeOutlineIndex, outlineReadingLine, type OutlineView } from "../../../../../src/features/help-center/model/helpOutline";

// A page area from 100px to 900px: the reading line sits a quarter down, at 300px.
const view = (patch: Partial<OutlineView> = {}): OutlineView => ({ top: 100, bottom: 900, scrolled: 400, remaining: 600, ...patch });

describe("Help Center outline tracking", () => {
  it("puts the reading line a quarter of the way down the visible area, never too close to the top", () => {
    expect(outlineReadingLine(view())).toBe(300);
    expect(outlineReadingLine({ top: 0, bottom: 120 })).toBe(OUTLINE_MIN_OFFSET);
    expect(outlineReadingLine({ top: 0, bottom: 20 })).toBe(20);
  });

  it("marks the last heading above the reading line", () => {
    expect(activeOutlineIndex([120, 280, 640, 1200], view())).toBe(1);
    expect(activeOutlineIndex([-400, -20, 301, 900], view())).toBe(1);
    expect(activeOutlineIndex([-900, -500, -100, 250], view())).toBe(3);
  });

  it("keeps the first heading while none has reached the line", () => {
    expect(activeOutlineIndex([500, 900, 1400], view({ scrolled: 0 }))).toBe(0);
  });

  it("marks a short last section at the bottom, even though it never reaches the line", () => {
    // The last two headings sit below the line, yet the page can scroll no further.
    const tops = [-600, 200, 640, 780];
    expect(activeOutlineIndex(tops, view({ remaining: 200 }))).toBe(1);
    expect(activeOutlineIndex(tops, view({ remaining: 0 }))).toBe(3);
    // A fraction of a pixel short of the bottom counts as the bottom.
    expect(activeOutlineIndex(tops, view({ remaining: 0.6 }))).toBe(3);
  });

  it("follows the reading line on a page too short to scroll", () => {
    expect(activeOutlineIndex([150, 400, 700], view({ scrolled: 0, remaining: 0 }))).toBe(0);
  });

  it("retraces the same sections scrolling up as scrolling down", () => {
    const sections = [0, 600, 1300, 1500];
    const at = (scrolled: number) => activeOutlineIndex(
      sections.map((top) => 100 + top - scrolled),
      view({ scrolled, remaining: 1900 - scrolled }),
    );
    const down = [0, 300, 500, 1100, 1300, 1900].map(at);
    const up = [1900, 1300, 1100, 500, 300, 0].map(at).reverse();
    expect(down).toEqual(up);
    expect(down).toEqual([0, 0, 1, 2, 3, 3]);
  });

  it("skips headings with no layout and reports none when nothing is laid out", () => {
    expect(activeOutlineIndex([null, 120, null, 900], view())).toBe(1);
    expect(activeOutlineIndex([null, null], view())).toBe(-1);
    expect(activeOutlineIndex([], view())).toBe(-1);
  });
});
