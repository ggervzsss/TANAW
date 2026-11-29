import { useEffect, useRef } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { focusAttempt, focusSettles, readNotificationFocus, withoutNotificationFocus, type FocusAttempt, type NotificationFocus } from "../model/notification-target";

/**
 * Opens the item a notification sent this page to (see `notificationFocusState`). `open` runs
 * after each render until it returns true, meaning the item was found and opened, or until the
 * item has not appeared for ten seconds. `first` is true on the first try only, for steps that
 * happen once, such as choosing a tab. The request then leaves the navigation state, so Back and
 * reload don't open the item again; it is opened at most once even before that lands.
 */
export function useNotificationFocus<V extends "reports" | "cameras" | "tickets">(view: V, open: (focus: NotificationFocus<V>, first: boolean) => boolean) {
  const location = useLocation();
  const navigate = useNavigate();
  const openRef = useRef(open);
  openRef.current = open;
  const attemptRef = useRef<FocusAttempt | null>(null);

  useEffect(() => {
    const focus = readNotificationFocus(location.state, view);
    if (!focus) return;
    const now = Date.now();
    const { attempt, first, tryOpen } = focusAttempt(attemptRef.current, location.key, now);
    attemptRef.current = attempt;
    if (!tryOpen) return;
    if (focusSettles(attempt, openRef.current(focus, first), now)) {
      attempt.settled = true;
      navigate(`${location.pathname}${location.search}${location.hash}`, { replace: true, state: withoutNotificationFocus(location.state) });
    }
  });
}
