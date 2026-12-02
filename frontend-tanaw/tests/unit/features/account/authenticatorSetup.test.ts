import { describe, expect, it, vi } from "vitest";
import { encode } from "uqr";
import { QR_QUIET_ZONE, qrModulesPath, watchAuthenticatorLaunch, type LaunchEnvironment } from "@/features/account/model";

describe("qrModulesPath", () => {
  it("draws each run of dark modules once, offset by the quiet zone", () => {
    expect(
      qrModulesPath([
        [true, true, false, true],
        [false, true, true, true],
      ]),
    ).toBe(`M${QR_QUIET_ZONE} ${QR_QUIET_ZONE}h2v1h-2zM${QR_QUIET_ZONE + 3} ${QR_QUIET_ZONE}h1v1h-1zM${QR_QUIET_ZONE + 1} ${QR_QUIET_ZONE + 1}h3v1h-3z`);
  });

  it("draws nothing for an empty matrix", () => {
    expect(qrModulesPath([[false, false]])).toBe("");
  });

  it("encodes a full setup link into a standard QR matrix", () => {
    const uri = "otpauth://totp/TANAW:it@email.com?secret=XP46LTYYBHT3DMK75HGDTFIQYKWBELUL&issuer=TANAW&algorithm=SHA1&digits=6&period=30";
    const code = encode(uri, { ecc: "M", border: 0 });
    expect(code.size).toBe(code.data.length);
    // Version 1 is 21 modules; each version adds 4.
    expect((code.size - 17) % 4).toBe(0);
    // The three finder patterns: dark corners.
    expect(code.data[0][0] && code.data[0][code.size - 1] && code.data[code.size - 1][0]).toBe(true);
    expect(qrModulesPath(code.data).length).toBeGreaterThan(0);
  });
});

function fakeEnvironment(foreground: boolean) {
  let leave: (() => void) | null = null;
  let timer: (() => void) | null = null;
  const environment: LaunchEnvironment = {
    isForeground: () => foreground,
    onLeave: (callback) => {
      leave = callback;
      return () => {
        leave = null;
      };
    },
    setTimer: (run) => {
      timer = run;
      return 1;
    },
    clearTimer: () => {
      timer = null;
    },
  };
  return { environment, fireTimer: () => timer?.(), leavePage: () => leave?.(), hasTimer: () => timer !== null, listening: () => leave !== null };
}

describe("watchAuthenticatorLaunch", () => {
  it("says no app opened when the page is still in front after the wait", () => {
    const fake = fakeEnvironment(true);
    const onNoApp = vi.fn();
    watchAuthenticatorLaunch(fake.environment, onNoApp);
    fake.fireTimer();
    expect(onNoApp).toHaveBeenCalledOnce();
    expect(fake.listening()).toBe(false);
  });

  it("stays quiet when an app takes over and the page leaves the front", () => {
    const fake = fakeEnvironment(true);
    const onNoApp = vi.fn();
    watchAuthenticatorLaunch(fake.environment, onNoApp);
    fake.leavePage();
    expect(fake.hasTimer()).toBe(false);
    fake.fireTimer();
    expect(onNoApp).not.toHaveBeenCalled();
  });

  it("stays quiet when the page is in the background as the wait ends", () => {
    const fake = fakeEnvironment(false);
    const onNoApp = vi.fn();
    watchAuthenticatorLaunch(fake.environment, onNoApp);
    fake.fireTimer();
    expect(onNoApp).not.toHaveBeenCalled();
  });

  it("can be cancelled, as when the dialog closes", () => {
    const fake = fakeEnvironment(true);
    const onNoApp = vi.fn();
    const cancel = watchAuthenticatorLaunch(fake.environment, onNoApp);
    cancel();
    expect(fake.hasTimer()).toBe(false);
    expect(fake.listening()).toBe(false);
  });
});
