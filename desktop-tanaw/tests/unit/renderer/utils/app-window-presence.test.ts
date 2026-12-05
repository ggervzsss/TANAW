import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { APP_WINDOW_HIDDEN_ATTRIBUTE, APP_WINDOW_HIDDEN_GRACE_MS, markAppWindowHidden, watchAppWindowShown, type AppWindowVisibility } from "../../../../src/utils/app-window-presence";

function fakeWindow(initiallyShown = true) {
  let shown = initiallyShown;
  const listeners = new Set<(shown: boolean) => void>();
  const visibility: AppWindowVisibility = {
    isShown: () => shown,
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };
  return {
    listeners,
    visibility,
    set(next: boolean) {
      shown = next;
      for (const listener of listeners) listener(next);
    },
  };
}

describe("app window presence", () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it("counts a short hide as shown and reports hidden after the grace period", () => {
    const window = fakeWindow();
    const onChange = vi.fn();
    watchAppWindowShown(window.visibility, onChange);

    window.set(false);
    vi.advanceTimersByTime(APP_WINDOW_HIDDEN_GRACE_MS - 1);
    window.set(true);
    vi.advanceTimersByTime(APP_WINDOW_HIDDEN_GRACE_MS);
    expect(onChange).not.toHaveBeenCalled();

    window.set(false);
    vi.advanceTimersByTime(APP_WINDOW_HIDDEN_GRACE_MS);
    expect(onChange).toHaveBeenCalledExactlyOnceWith(false);
  });

  it("reports shown as soon as the window returns", () => {
    const window = fakeWindow();
    const onChange = vi.fn();
    watchAppWindowShown(window.visibility, onChange);

    window.set(false);
    vi.advanceTimersByTime(APP_WINDOW_HIDDEN_GRACE_MS);
    window.set(true);

    expect(onChange.mock.calls).toEqual([[false], [true]]);
  });

  it("does not restart the grace period on repeated hide notices", () => {
    const window = fakeWindow();
    const onChange = vi.fn();
    watchAppWindowShown(window.visibility, onChange);

    window.set(false);
    vi.advanceTimersByTime(APP_WINDOW_HIDDEN_GRACE_MS / 2);
    window.set(false);
    vi.advanceTimersByTime(APP_WINDOW_HIDDEN_GRACE_MS / 2);

    expect(onChange).toHaveBeenCalledExactlyOnceWith(false);
  });

  it("starts the grace period for a window that is already hidden", () => {
    const onChange = vi.fn();
    watchAppWindowShown(fakeWindow(false).visibility, onChange);

    vi.advanceTimersByTime(APP_WINDOW_HIDDEN_GRACE_MS);
    expect(onChange).toHaveBeenCalledExactlyOnceWith(false);
  });

  it("stops listening and drops a pending pause when stopped", () => {
    const window = fakeWindow();
    const onChange = vi.fn();
    const stop = watchAppWindowShown(window.visibility, onChange);

    window.set(false);
    stop();
    vi.advanceTimersByTime(APP_WINDOW_HIDDEN_GRACE_MS);

    expect(onChange).not.toHaveBeenCalled();
    expect(window.listeners.size).toBe(0);
  });
});

describe("hidden-window mark", () => {
  function fakeRoot() {
    const attributes = new Set<string>();
    return {
      attributes,
      toggleAttribute(name: string, force?: boolean) {
        if (force ?? !attributes.has(name)) attributes.add(name);
        else attributes.delete(name);
        return attributes.has(name);
      },
    };
  }

  it("marks the root the moment the window is hidden and clears it the moment it returns", () => {
    const window = fakeWindow();
    const root = fakeRoot();
    markAppWindowHidden(root, window.visibility);
    expect(root.attributes.has(APP_WINDOW_HIDDEN_ATTRIBUTE)).toBe(false);

    window.set(false);
    expect(root.attributes.has(APP_WINDOW_HIDDEN_ATTRIBUTE)).toBe(true);
    window.set(true);
    expect(root.attributes.has(APP_WINDOW_HIDDEN_ATTRIBUTE)).toBe(false);
  });

  it("marks a window that starts hidden, and clears the mark when stopped", () => {
    const window = fakeWindow(false);
    const root = fakeRoot();
    const stop = markAppWindowHidden(root, window.visibility);
    expect(root.attributes.has(APP_WINDOW_HIDDEN_ATTRIBUTE)).toBe(true);

    stop();
    expect(root.attributes.has(APP_WINDOW_HIDDEN_ATTRIBUTE)).toBe(false);
    expect(window.listeners.size).toBe(0);
  });
});
