import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const restoreSession = vi.fn();
vi.mock("@/shared/services/sessionService", () => ({ restoreSession: (options: { signal?: AbortSignal }) => restoreSession(options) }));

const { SESSION_RESTORE_TIMEOUT_MS, isSessionRestorePending, startSessionRestore, supersedeSessionRestore } = await import("@/app/session/sessionRestore");

const session = { token: "token", user: { id: "staff-1" } };

/** A restore the test answers by hand; it rejects when its request is aborted, like axios does. */
function controllableRestore() {
  let resolve: (value: unknown) => void = () => undefined;
  let reject: (reason: unknown) => void = () => undefined;
  restoreSession.mockImplementation(({ signal }: { signal?: AbortSignal }) => {
    const answer = new Promise((onResolve, onReject) => {
      resolve = onResolve;
      reject = onReject;
    });
    signal?.addEventListener("abort", () => reject(new Error("canceled")));
    return answer;
  });
  return { resolve: (value: unknown) => resolve(value), reject: (reason: unknown) => reject(reason) };
}

describe("session restore", () => {
  const onSession = vi.fn();
  const onAnonymous = vi.fn();

  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(async () => {
    await supersedeSessionRestore();
    vi.useRealTimers();
    vi.clearAllMocks();
  });

  it("applies a restored session", async () => {
    const restore = controllableRestore();
    startSessionRestore({ onSession, onAnonymous });
    expect(isSessionRestorePending()).toBe(true);
    restore.resolve(session);
    await vi.runAllTimersAsync();
    expect(onSession).toHaveBeenCalledWith(session);
    expect(onAnonymous).not.toHaveBeenCalled();
    expect(isSessionRestorePending()).toBe(false);
  });

  it("falls back to signed out when there is no session", async () => {
    const restore = controllableRestore();
    startSessionRestore({ onSession, onAnonymous });
    restore.reject(Object.assign(new Error("401"), { response: { status: 401 } }));
    await vi.runAllTimersAsync();
    expect(onAnonymous).toHaveBeenCalledTimes(1);
  });

  it("stops waiting after the time limit, so a slow server never blocks sign-in", async () => {
    controllableRestore();
    startSessionRestore({ onSession, onAnonymous });
    await vi.advanceTimersByTimeAsync(SESSION_RESTORE_TIMEOUT_MS - 1);
    expect(onAnonymous).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);
    expect(onAnonymous).toHaveBeenCalledTimes(1);
  });

  it("is cancelled and waited for before a sign-in, and its late answer is ignored", async () => {
    const restore = controllableRestore();
    startSessionRestore({ onSession, onAnonymous });
    const signal = restoreSession.mock.calls[0][0].signal as AbortSignal;
    await supersedeSessionRestore();
    expect(signal.aborted).toBe(true);
    expect(isSessionRestorePending()).toBe(false);
    restore.resolve(session);
    await vi.runAllTimersAsync();
    expect(onSession).not.toHaveBeenCalled();
    expect(onAnonymous).not.toHaveBeenCalled();
  });

  it("can be cancelled when the app unmounts, and a newer restore takes over", async () => {
    controllableRestore();
    const cancel = startSessionRestore({ onSession, onAnonymous });
    cancel();
    await vi.runAllTimersAsync();
    expect(onAnonymous).not.toHaveBeenCalled();

    const newer = controllableRestore();
    startSessionRestore({ onSession, onAnonymous });
    newer.resolve(session);
    await vi.runAllTimersAsync();
    expect(onSession).toHaveBeenCalledTimes(1);
  });
});
