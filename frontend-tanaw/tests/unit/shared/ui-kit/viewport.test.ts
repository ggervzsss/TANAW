import { describe, expect, it } from "vitest";
import { isKeyboardOpen, isTextEntry, keyboardInset, trackVisualViewport } from "@/shared/ui-kit/lib/viewport";

describe("keyboardInset", () => {
  it("is the part of the page's foot below what can be seen", () => {
    // iOS Safari: an 844px page with a 336px keyboard over it leaves 508px visible from the top.
    expect(keyboardInset(844, 508, 0)).toBe(336);
  });

  it("counts the visible area's own scroll down the page", () => {
    expect(keyboardInset(844, 508, 120)).toBe(216);
  });

  it("is never negative and is a whole number of pixels", () => {
    expect(keyboardInset(800, 812.4, 0)).toBe(0);
    expect(keyboardInset(800, 500.6, 0)).toBe(299);
  });
});

describe("isKeyboardOpen", () => {
  it("is open while typing with a keyboard's height lost (Android resizes the page)", () => {
    expect(isKeyboardOpen({ typing: true, shrunk: 300, inset: 0 })).toBe(true);
  });

  it("is open while typing with a keyboard laid over the page (iOS)", () => {
    expect(isKeyboardOpen({ typing: true, shrunk: 0, inset: 320 })).toBe(true);
  });

  it("stays closed when the address bar folds away", () => {
    expect(isKeyboardOpen({ typing: true, shrunk: 56, inset: 0 })).toBe(false);
  });

  it("stays closed when nobody is typing, whatever the window does", () => {
    expect(isKeyboardOpen({ typing: false, shrunk: 400, inset: 400 })).toBe(false);
  });
});

describe("without a page", () => {
  it("takes no element as text entry", () => {
    expect(isTextEntry(null)).toBe(false);
  });

  it("tracks nothing and stops cleanly", () => {
    const stop = trackVisualViewport();
    expect(() => stop()).not.toThrow();
  });
});
