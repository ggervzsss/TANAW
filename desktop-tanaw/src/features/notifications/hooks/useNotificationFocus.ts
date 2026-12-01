import { useEffect, useReducer, useRef } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { FOCUS_WINDOW_MS, focusAttempt, focusSettles, readNotificationFocus, withoutNotificationFocus, type FocusAttempt, type NotificationFocus } from "../model/notification-target";

/**
 * Opens the item a notification sent this page to (see `notificationFocusState`). `open` runs
 * after each render until it returns true, meaning the item was found and opened, or until the
 * item has not appeared for ten seconds. `first` is true on the first try only, for steps that
 * happen once, such as choosing a tab. The request then leaves the navigation state, so Back and
 * reload don't open the item again; it is opened at most once even before that lands. When the item
 * never appears, `onMissing` tells the person instead of leaving them on the page silently.
 */
export function useNotificationFocus<V extends "reports" | "cameras" | "tickets">(
  view: V,
  open: (focus: NotificationFocus<V>, first: boolean) => boolean,
  onMissing?: (focus: NotificationFocus<V>) => void,
) {
  const location = useLocation();
  const navigate = useNavigate();
  const openRef = useRef(open);
  openRef.current = open;
  const missingRef = useRef(onMissing);
  missingRef.current = onMissing;
  const attemptRef = useRef<FocusAttempt | null>(null);
  // Tries once more after the window, so a page that stops rendering still gives up and says so.
  const [, recheck] = useReducer((count: number) => count + 1, 0);

  useEffect(() => {
    const focus = readNotificationFocus(location.state, view);
    if (!focus) return;
    const now = Date.now();
    const { attempt, first, tryOpen } = focusAttempt(attemptRef.current, location.key, now);
    attemptRef.current = attempt;
    if (!tryOpen) return;
    const opened = openRef.current(focus, first);
    if (focusSettles(attempt, opened, now)) {
      attempt.settled = true;
      if (!opened) missingRef.current?.(focus);
      navigate(`${location.pathname}${location.search}${location.hash}`, { replace: true, state: withoutNotificationFocus(location.state) });
      return;
    }
    const timer = window.setTimeout(recheck, Math.max(0, attempt.startedAt + FOCUS_WINDOW_MS + 1 - now));
    return () => window.clearTimeout(timer);
  });
}
