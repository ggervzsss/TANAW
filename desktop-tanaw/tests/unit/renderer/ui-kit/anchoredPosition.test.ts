import { describe, expect, it } from "vitest";
import { POPOVER_GAP, POPOVER_GUTTER, placePopover } from "../../../../src/ui-kit/lib/anchoredPosition";

// A 1440 × 900 window under a 68px topbar.
const bounds = { top: 68, bottom: 900, left: 0, right: 1440 };
const field = (top: number, left = 200, width = 260, height = 44) => ({ top, bottom: top + height, left, right: left + width });
const calendar = { width: 528, height: 420 };

describe("placePopover", () => {
  it("opens below the field when there is room", () => {
    const place = placePopover(field(200), calendar, bounds, "left");
    expect(place).toEqual({ side: "below", top: 200 + 44 + POPOVER_GAP, left: 200, maxHeight: null });
  });

  it("opens above the field when only above has room", () => {
    const place = placePopover(field(720), calendar, bounds, "left");
    expect(place.side).toBe("above");
    expect(place.top).toBe(720 - POPOVER_GAP - calendar.height);
    expect(place.maxHeight).toBeNull();
  });

  it("stays clear of the topbar when opening above", () => {
    const place = placePopover(field(560), calendar, bounds, "left");
    expect(place.side).toBe("above");
    expect(place.top).toBeGreaterThanOrEqual(bounds.top + POPOVER_GUTTER);
  });

  it("slides back inside the window near the right edge", () => {
    const place = placePopover(field(200, 1160), calendar, bounds, "left");
    expect(place.left + calendar.width).toBeLessThanOrEqual(bounds.right - POPOVER_GUTTER);
    expect(place.left).toBe(bounds.right - POPOVER_GUTTER - calendar.width);
  });

  it("lines up with the right edge when asked, and slides in from the left edge", () => {
    expect(placePopover(field(200, 1000), calendar, bounds, "right").left).toBe(1000 + 260 - calendar.width);
    expect(placePopover(field(200, 20), calendar, bounds, "right").left).toBe(POPOVER_GUTTER);
  });

  it("scrolls inside on the roomier side when the window is too short either way", () => {
    const short = { ...bounds, bottom: 520 };
    const place = placePopover(field(300), calendar, short, "left");
    expect(place.side).toBe("above");
    expect(place.maxHeight).toBe(300 - POPOVER_GAP - (short.top + POPOVER_GUTTER));
    expect(place.top).toBe(short.top + POPOVER_GUTTER);
  });

  it("keeps the side it opened on while the page scrolls", () => {
    const opened = placePopover(field(720), calendar, bounds, "left");
    const scrolled = placePopover(field(300), calendar, bounds, "left", opened.side);
    expect(scrolled.side).toBe("above");
  });

  it("fits a popover wider than the window at the left gutter", () => {
    expect(placePopover(field(200), { width: 1500, height: 300 }, bounds, "right").left).toBe(POPOVER_GUTTER);
  });
});
