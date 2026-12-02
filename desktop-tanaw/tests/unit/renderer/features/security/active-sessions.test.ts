import { describe, expect, it } from "vitest";
import { lastActiveLabel, sessionDetailLabel, sessionDeviceIcon, sessionDeviceLabel } from "../../../../../src/features/security/utils/active-sessions";

describe("active sessions", () => {
  it("names this desktop app and the browsers signed in to the account", () => {
    expect(sessionDeviceLabel({ clientKind: "desktop_app", deviceType: "desktop", osName: "Windows", browserName: null })).toBe("TANAW desktop app on Windows");
    expect(sessionDeviceLabel({ clientKind: "desktop_app", deviceType: "desktop", osName: null, browserName: null })).toBe("TANAW desktop app");
    expect(sessionDeviceLabel({ clientKind: "browser", deviceType: "desktop", osName: "Windows", browserName: "Edge" })).toBe("Edge on Windows");
    expect(sessionDeviceLabel({ clientKind: "browser", deviceType: "mobile", osName: "iOS", browserName: "Safari" })).toBe("Safari on iPhone");
    expect(sessionDeviceLabel({ clientKind: "unknown", deviceType: "unknown", osName: null, browserName: null })).toBe("Unknown device");
  });

  it("picks an icon by the kind of device", () => {
    expect(sessionDeviceIcon({ clientKind: "desktop_app", deviceType: "desktop" })).toBe("app");
    expect(sessionDeviceIcon({ clientKind: "browser", deviceType: "mobile" })).toBe("phone");
    expect(sessionDeviceIcon({ clientKind: "browser", deviceType: "tablet" })).toBe("tablet");
    expect(sessionDeviceIcon({ clientKind: "browser", deviceType: "desktop" })).toBe("computer");
  });

  it("says how long ago a device was last active", () => {
    const now = Date.parse("2026-12-02T11:00:00Z");
    expect(lastActiveLabel("2026-12-02T10:59:10Z", now)).toBe("Active now");
    expect(lastActiveLabel("2026-12-02T10:55:00Z", now)).toBe("5 min ago");
    expect(lastActiveLabel("2026-12-02T08:00:00Z", now)).toBe("3 hr ago");
    expect(lastActiveLabel("2026-11-27T20:00:00Z", now)).toBe("Active Nov 28, 2026");
    expect(lastActiveLabel(null, now)).toBeNull();
    expect(lastActiveLabel("garbage", now)).toBeNull();
  });

  it("joins the sign-in time and the last activity in Philippine time", () => {
    const now = Date.parse("2026-12-02T11:30:00Z");
    expect(sessionDetailLabel({ current: false, signedInAt: "2026-12-02T11:01:00Z", lastActiveAt: "2026-12-02T11:25:00Z" }, now, "12-hour")).toBe("Signed in Dec 2, 2026 · 7:01 PM · 5 min ago");
    expect(sessionDetailLabel({ current: true, signedInAt: "2026-12-02T11:01:00Z", lastActiveAt: "2026-12-02T11:01:00Z" }, now, "24-hour")).toBe("Signed in Dec 2, 2026 · 19:01 · Active now");
    expect(sessionDetailLabel({ current: false, signedInAt: "", lastActiveAt: "" }, now, "12-hour")).toBe("Sign-in time unavailable");
  });
});
