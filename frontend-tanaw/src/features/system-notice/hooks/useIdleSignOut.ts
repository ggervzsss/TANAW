import { useCallback, useEffect, useRef, useState } from "react";
import { idlePhase, latestActivity, LAST_ACTIVITY_STORAGE_KEY, type IdlePhase } from "../model/idleSignOut";

const ACTIVITY_EVENTS = ["pointerdown", "keydown", "wheel", "touchstart", "pointermove"] as const;
const CHECK_EVERY_MS = 1_000;
/** Writing on every pointer move would be wasteful; a few seconds is precise enough. */
const RECORD_EVERY_MS = 5_000;

function readShared() {
  try {
    return window.localStorage.getItem(LAST_ACTIVITY_STORAGE_KEY);
  } catch {
    return null;
  }
}

function writeShared(time: number) {
  try {
    window.localStorage.setItem(LAST_ACTIVITY_STORAGE_KEY, String(time));
  } catch {
    // Storage may be blocked; this tab still keeps its own time.
  }
}

/**
 * Watches for activity and returns where the session stands. While the warning shows, only
 * `stayActive` (or work in another tab) keeps the session: a passing mouse does not.
 * `onExpire` runs once when the time is up. Off when `timeoutMinutes` is 0.
 */
export function useIdleSignOut(timeoutMinutes: number, onExpire: () => void) {
  const [phase, setPhase] = useState<IdlePhase>({ phase: "active" });
  const lastActivity = useRef(0);
  const lastRecorded = useRef(0);
  const warning = useRef(false);
  const expired = useRef(false);
  const onExpireRef = useRef(onExpire);

  useEffect(() => {
    onExpireRef.current = onExpire;
  }, [onExpire]);

  const record = useCallback((force = false) => {
    const now = Date.now();
    lastActivity.current = now;
    if (force || now - lastRecorded.current >= RECORD_EVERY_MS) {
      lastRecorded.current = now;
      writeShared(now);
    }
  }, []);

  useEffect(() => {
    if (timeoutMinutes <= 0) return undefined;
    expired.current = false;
    warning.current = false;
    record(true);

    const onActivity = () => {
      if (!warning.current) record();
    };
    for (const name of ACTIVITY_EVENTS) window.addEventListener(name, onActivity, { passive: true, capture: true });

    const check = () => {
      if (expired.current) return;
      const next = idlePhase(latestActivity(lastActivity.current, readShared()), Date.now(), timeoutMinutes);
      warning.current = next.phase === "warning";
      setPhase((current) => (current.phase === next.phase && (next.phase !== "warning" || (current.phase === "warning" && current.secondsLeft === next.secondsLeft)) ? current : next));
      if (next.phase === "expired") {
        expired.current = true;
        onExpireRef.current();
      }
    };
    const timer = window.setInterval(check, CHECK_EVERY_MS);
    // A tab that wakes from sleep checks at once instead of waiting for the next tick.
    const onVisible = () => {
      if (document.visibilityState === "visible") check();
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      for (const name of ACTIVITY_EVENTS) window.removeEventListener(name, onActivity, { capture: true });
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [record, timeoutMinutes]);

  const stayActive = useCallback(() => {
    warning.current = false;
    record(true);
    setPhase({ phase: "active" });
  }, [record]);

  return { phase: timeoutMinutes > 0 ? phase : ({ phase: "active" } as IdlePhase), stayActive };
}
