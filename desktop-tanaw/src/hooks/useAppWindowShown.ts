import { useEffect, useState } from "react";
import { APP_WINDOW_HIDDEN_GRACE_MS, markAppWindowHidden, watchAppWindowShown, type AppWindowVisibility } from "../utils/app-window-presence";

/**
 * The app window's visibility: Electron reports hiding to the tray and minimizing, which the page
 * itself cannot see while background throttling is off; the browser preview has only the tab's.
 */
function appWindowVisibility(): AppWindowVisibility {
  const bridge = window.tanawAppWindow;
  const isShown = () => (bridge?.isShown() ?? true) && document.visibilityState !== "hidden";
  return {
    isShown,
    subscribe(listener) {
      const notify = () => listener(isShown());
      const unsubscribeBridge = bridge?.onShownChange(notify);
      document.addEventListener("visibilitychange", notify);
      return () => {
        unsubscribeBridge?.();
        document.removeEventListener("visibilitychange", notify);
      };
    },
  };
}

/** Keeps the root element's hidden-window mark in step with the window for the app's lifetime. */
export function syncAppWindowHiddenMark() {
  return markAppWindowHidden(document.documentElement, appWindowVisibility());
}

/**
 * False once the app window has been off screen for the grace period; true again as soon as it
 * returns. Screen-only refreshes pause while it is false and catch up when it turns true.
 */
export function useAppWindowShown(graceMs = APP_WINDOW_HIDDEN_GRACE_MS) {
  const [shown, setShown] = useState(true);
  useEffect(() => watchAppWindowShown(appWindowVisibility(), setShown, graceMs), [graceMs]);
  return shown;
}
