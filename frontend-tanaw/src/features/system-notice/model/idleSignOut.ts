/*
 * Automatic sign-out after inactivity ("Automatic sign-out" in System > Settings). Every open tab
 * of the portal shares one "last activity" time, so working in one tab keeps the others signed
 * in. A minute before the end a warning asks whether the person is still there.
 */

export const IDLE_WARNING_MS = 60_000;
export const LAST_ACTIVITY_STORAGE_KEY = "tanaw:last-activity";

export type IdlePhase = { phase: "active" } | { phase: "warning"; secondsLeft: number } | { phase: "expired" };

/** Where an idle session stands: active, in its last minute (with the seconds left), or over. */
export function idlePhase(lastActivityAt: number, now: number, timeoutMinutes: number): IdlePhase {
  if (timeoutMinutes <= 0) return { phase: "active" };
  const remaining = lastActivityAt + timeoutMinutes * 60_000 - now;
  if (remaining <= 0) return { phase: "expired" };
  if (remaining <= IDLE_WARNING_MS) return { phase: "warning", secondsLeft: Math.ceil(remaining / 1000) };
  return { phase: "active" };
}

/** The later of this tab's last activity and the one other tabs shared. */
export function latestActivity(own: number, shared: string | null) {
  const parsed = shared ? Number(shared) : Number.NaN;
  return Number.isFinite(parsed) ? Math.max(own, parsed) : own;
}

/** "0:45" */
export function countdownLabel(seconds: number) {
  const safe = Math.max(0, seconds);
  return `${Math.floor(safe / 60)}:${String(safe % 60).padStart(2, "0")}`;
}

/** "You were signed out after 30 minutes without activity." */
export function idleSignOutMessage(minutes: number) {
  const span = minutes % 60 === 0 ? (minutes === 60 ? "1 hour" : `${minutes / 60} hours`) : `${minutes} minutes`;
  return `You were signed out after ${span} without activity.`;
}
