/*
 * Adding TANAW to an authenticator app: the QR code's drawing, and the check that tells whether
 * the setup link opened an app on this device.
 */

/** Blank modules around a QR code; scanners need four. */
export const QR_QUIET_ZONE = 4;

/**
 * One SVG path for the dark modules of a QR matrix, a row run at a time, offset by the quiet zone.
 * Drawing runs instead of single squares keeps the path short and leaves no seams between modules.
 */
export function qrModulesPath(matrix: readonly (readonly boolean[])[], quietZone = QR_QUIET_ZONE): string {
  const parts: string[] = [];
  matrix.forEach((row, y) => {
    let x = 0;
    while (x < row.length) {
      if (!row[x]) {
        x += 1;
        continue;
      }
      const start = x;
      while (x < row.length && row[x]) x += 1;
      parts.push(`M${start + quietZone} ${y + quietZone}h${x - start}v1h-${x - start}z`);
    }
  });
  return parts.join("");
}

/** How long to wait for an authenticator app to take over before saying none opened. */
export const APP_LAUNCH_WAIT_MS = 1600;

export type LaunchEnvironment = {
  /** True while this page is the visible, focused one. */
  isForeground: () => boolean;
  /** Calls `leave` when the page is hidden or loses focus (an app took over); returns an unsubscribe. */
  onLeave: (leave: () => void) => () => void;
  setTimer: (run: () => void, ms: number) => number;
  clearTimer: (timer: number) => void;
};

/**
 * After the setup link is opened: if no app takes over (the page stays visible and focused), call
 * `onNoApp`, so the page can point to the QR code or the setup key instead. Returns a cancel.
 */
export function watchAuthenticatorLaunch(environment: LaunchEnvironment, onNoApp: () => void, waitMs = APP_LAUNCH_WAIT_MS): () => void {
  let done = false;
  const finish = () => {
    if (done) return;
    done = true;
    environment.clearTimer(timer);
    unsubscribe();
  };
  const unsubscribe = environment.onLeave(finish);
  const timer = environment.setTimer(() => {
    const stayed = environment.isForeground();
    finish();
    if (stayed) onNoApp();
  }, waitMs);
  return finish;
}

/** The browser's version of the environment above. */
export function browserLaunchEnvironment(): LaunchEnvironment {
  return {
    isForeground: () => document.visibilityState === "visible" && document.hasFocus(),
    onLeave: (leave) => {
      const onVisibility = () => {
        if (document.visibilityState === "hidden") leave();
      };
      window.addEventListener("blur", leave);
      window.addEventListener("pagehide", leave);
      document.addEventListener("visibilitychange", onVisibility);
      return () => {
        window.removeEventListener("blur", leave);
        window.removeEventListener("pagehide", leave);
        document.removeEventListener("visibilitychange", onVisibility);
      };
    },
    setTimer: (run, ms) => window.setTimeout(run, ms),
    clearTimer: (timer) => window.clearTimeout(timer),
  };
}
