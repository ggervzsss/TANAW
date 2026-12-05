/**
 * How long the app window may stay off screen before work that only feeds the screen pauses: the
 * camera preview stream and the dashboard and report refreshes. A quick minimize or a glance at
 * another window changes nothing; a window left in the tray stops fetching, drawing and decoding
 * what nobody can see. Counting, cloud sync and realtime events carry on either way.
 */
export const APP_WINDOW_HIDDEN_GRACE_MS = 15_000;

export type AppWindowVisibility = {
  isShown: () => boolean;
  /** Calls the listener when the window is shown or hidden; returns the unsubscribe. */
  subscribe: (listener: (shown: boolean) => void) => () => void;
};

/** Set on the root element while the window is off screen; the stylesheet pauses looping effects. */
export const APP_WINDOW_HIDDEN_ATTRIBUTE = "data-app-window-hidden";

/**
 * Marks the root element at once while the window is hidden to the tray or minimized. Background
 * throttling is off (counting and sync must keep running), so Chromium keeps drawing CSS animations
 * nobody can see; index.css pauses them under this attribute. Returns the stop function.
 */
export function markAppWindowHidden(root: Pick<Element, "toggleAttribute">, visibility: AppWindowVisibility) {
  const update = (shown: boolean) => root.toggleAttribute(APP_WINDOW_HIDDEN_ATTRIBUTE, !shown);
  const unsubscribe = visibility.subscribe(update);
  update(visibility.isShown());
  return () => {
    unsubscribe();
    update(true);
  };
}

/**
 * Reports whether the app window counts as shown: true at once when it comes back, false only
 * once it has stayed hidden for the whole grace period. Returns the stop function.
 */
export function watchAppWindowShown(visibility: AppWindowVisibility, onChange: (shown: boolean) => void, graceMs = APP_WINDOW_HIDDEN_GRACE_MS) {
  let reported = true;
  let hideTimer: ReturnType<typeof setTimeout> | null = null;

  const cancelHide = () => {
    if (hideTimer === null) return;
    clearTimeout(hideTimer);
    hideTimer = null;
  };
  const report = (shown: boolean) => {
    if (shown === reported) return;
    reported = shown;
    onChange(shown);
  };
  const update = (shown: boolean) => {
    if (shown) {
      cancelHide();
      report(true);
      return;
    }
    if (hideTimer !== null || !reported) return;
    hideTimer = setTimeout(() => {
      hideTimer = null;
      report(false);
    }, graceMs);
  };

  const unsubscribe = visibility.subscribe(update);
  if (!visibility.isShown()) update(false);
  return () => {
    cancelHide();
    unsubscribe();
  };
}
