import { restoreSession, type SessionResponse } from "@/shared/services/sessionService";

/** How long a session restore may take before sign-in stops waiting for it. */
export const SESSION_RESTORE_TIMEOUT_MS = 10_000;

type RestoreHandlers = {
  onSession: (session: SessionResponse) => void;
  /** No session, or the check failed or ran out of time; `error` says why, when the server said. */
  onAnonymous: (error?: unknown) => void;
};

type PendingRestore = { id: number; controller: AbortController; settled: Promise<void> };

let generation = 0;
let pending: PendingRestore | null = null;

/**
 * Asks the server for the remembered session, at most for SESSION_RESTORE_TIMEOUT_MS. Its answer is
 * applied only while it is still the latest attempt: a sign-in, a sign-out or a newer restore
 * supersedes it, and a late answer is then ignored. Returns a function that cancels it.
 */
export function startSessionRestore({ onSession, onAnonymous }: RestoreHandlers) {
  const id = ++generation;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), SESSION_RESTORE_TIMEOUT_MS);
  const settled = restoreSession({ signal: controller.signal })
    .then((session) => {
      if (id === generation) onSession(session);
    })
    .catch((error: unknown) => {
      if (id === generation) onAnonymous(error);
    })
    .finally(() => {
      clearTimeout(timer);
      if (pending?.id === id) pending = null;
    });
  pending = { id, controller, settled };
  return () => {
    if (pending?.id !== id) return;
    generation += 1;
    controller.abort();
  };
}

/**
 * Stops a restore that is still on the way and waits until it has settled, before a sign-in sends
 * its own request. The restore can refresh or clear the session cookie; cancelling it first means
 * its answer can never land after the sign-in's cookie and undo it. Resolves at once when nothing
 * is pending.
 */
export async function supersedeSessionRestore() {
  generation += 1;
  const current = pending;
  pending = null;
  if (!current) return;
  current.controller.abort();
  await current.settled;
}

/** True while a restore is on the way (for tests and diagnostics). */
export function isSessionRestorePending() {
  return pending !== null;
}
