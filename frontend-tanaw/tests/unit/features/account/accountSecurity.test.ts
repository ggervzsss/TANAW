import { describe, expect, it } from "vitest";
import { accountStanding, formatAuthenticatorKey, governanceRoleLabel, lastActiveLabel, recoveryCodesFileText, sessionDetailLabel, sessionDeviceIcon, sessionDeviceLabel, signedInLabel, systemRoleLabel } from "@/features/account/model";

type Device = Parameters<typeof sessionDeviceLabel>[0];
const device = (clientKind: Device["clientKind"], deviceType: Device["deviceType"], osName: string | null, browserName: string | null): Device => ({ clientKind, deviceType, osName, browserName });

describe("active session device", () => {
  it("names the browser or the desktop app and the system the server read at sign-in", () => {
    expect(sessionDeviceLabel(device("browser", "desktop", "Windows", "Chrome"))).toBe("Chrome on Windows");
    expect(sessionDeviceLabel(device("browser", "desktop", "Linux", "Firefox"))).toBe("Firefox on Linux");
    expect(sessionDeviceLabel(device("browser", "mobile", "iOS", "Safari"))).toBe("Safari on iPhone");
    expect(sessionDeviceLabel(device("browser", "tablet", "iPadOS", "Chrome"))).toBe("Chrome on iPad");
    expect(sessionDeviceLabel(device("browser", "mobile", "Android", "Samsung Internet"))).toBe("Samsung Internet on Android");
    expect(sessionDeviceLabel(device("desktop_app", "desktop", "Windows", null))).toBe("TANAW desktop app on Windows");
    expect(sessionDeviceLabel(device("desktop_app", "desktop", null, null))).toBe("TANAW desktop app");
  });

  it("says less rather than guessing", () => {
    expect(sessionDeviceLabel(device("browser", "desktop", null, "Edge"))).toBe("Edge");
    expect(sessionDeviceLabel(device("unknown", "desktop", "Windows", null))).toBe("Browser on Windows");
    expect(sessionDeviceLabel(device("unknown", "unknown", null, null))).toBe("Unknown device");
  });

  it("picks an icon by the kind of device", () => {
    expect(sessionDeviceIcon(device("desktop_app", "desktop", "Windows", null))).toBe("app");
    expect(sessionDeviceIcon(device("browser", "mobile", "iOS", "Safari"))).toBe("phone");
    expect(sessionDeviceIcon(device("browser", "tablet", "iPadOS", "Safari"))).toBe("tablet");
    expect(sessionDeviceIcon(device("browser", "desktop", "macOS", "Safari"))).toBe("computer");
    expect(sessionDeviceIcon(device("unknown", "unknown", null, null))).toBe("computer");
  });

  it("says how long ago a device was last active", () => {
    const now = Date.parse("2026-12-02T11:00:00Z");
    expect(lastActiveLabel("2026-12-02T10:59:30Z", now, "MMM d, yyyy")).toBe("Active now");
    expect(lastActiveLabel("2026-12-02T11:00:30Z", now, "MMM d, yyyy")).toBe("Active now");
    expect(lastActiveLabel("2026-12-02T10:55:00Z", now, "MMM d, yyyy")).toBe("5 min ago");
    expect(lastActiveLabel("2026-12-02T08:00:00Z", now, "MMM d, yyyy")).toBe("3 hr ago");
    expect(lastActiveLabel("2026-11-28T03:00:00Z", now, "MMM d, yyyy")).toBe("Active Nov 28, 2026");
    expect(lastActiveLabel("2026-11-27T20:00:00Z", now, "yyyy-MM-dd")).toBe("Active 2026-11-28");
    expect(lastActiveLabel(null, now, "MMM d, yyyy")).toBeNull();
    expect(lastActiveLabel("not a date", now, "MMM d, yyyy")).toBeNull();
  });

  it("joins the sign-in time and the last activity, Philippine time", () => {
    const now = Date.parse("2026-12-02T11:30:00Z");
    const signedInAt = "2026-12-02T11:01:00Z";
    expect(sessionDetailLabel({ current: false, signedInAt, lastActiveAt: "2026-12-02T11:25:00Z" }, now, "MMM d, yyyy", "12-hour")).toBe("Signed in Dec 2, 2026 · 7:01 PM · 5 min ago");
    // This device is in use right now, whatever its last saved activity says.
    expect(sessionDetailLabel({ current: true, signedInAt, lastActiveAt: signedInAt }, now, "MMM d, yyyy", "24-hour")).toBe("Signed in Dec 2, 2026 · 19:01 · Active now");
  });

  it("shows when this device signed in in the system formats", () => {
    expect(signedInLabel("2026-11-26T00:15:00Z", "MMM d, yyyy", "12-hour")).toBe("Signed in Nov 26, 2026 · 8:15 AM");
    expect(signedInLabel("2026-11-26T12:05:00Z", "yyyy-MM-dd", "24-hour")).toBe("Signed in 2026-11-26 · 20:05");
    expect(signedInLabel(null, "MMM d, yyyy", "12-hour")).toBe("Sign-in time unavailable");
    expect(signedInLabel("not a date", "MMM d, yyyy", "12-hour")).toBe("Sign-in time unavailable");
  });
});

describe("governance details", () => {
  it("keeps one label per LGU role", () => {
    expect(governanceRoleLabel).toEqual({
      admin: "Municipal Admin (Executive Oversight)",
      it: "IT Personnel (System Administration)",
      staff: "LGU Staff (Report Review)",
    });
    expect(systemRoleLabel("staff")).toBe("LGU Staff (Report Review)");
    expect(systemRoleLabel("enterprise")).toBe("Enterprise Account");
  });

  it("reads the account standing from its status and activation", () => {
    expect(accountStanding({ status: "active", isActivated: true })).toEqual({ label: "Active · Verified", tone: "success" });
    expect(accountStanding({ status: "active", isActivated: false })).toEqual({ label: "Active · Not verified", tone: "warning" });
    expect(accountStanding({ status: "inactive", isActivated: true })).toEqual({ label: "Inactive", tone: "neutral" });
    expect(accountStanding({})).toEqual({ label: "Status unavailable", tone: "neutral" });
    expect(accountStanding(null)).toEqual({ label: "Status unavailable", tone: "neutral" });
  });
});

describe("two-step setup", () => {
  it("shows the setup key in groups of four", () => {
    expect(formatAuthenticatorKey("GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ")).toBe("GEZD GNBV GY3T QOJQ GEZD GNBV GY3T QOJQ");
    expect(formatAuthenticatorKey("abcdefg")).toBe("ABCD EFG");
    expect(formatAuthenticatorKey("")).toBe("");
  });

  it("writes the recovery codes file with the account and one code per line", () => {
    const text = recoveryCodesFileText(["AAAAA-BBBBB", "CCCCC-DDDDD"], { email: "staff@example.com", savedOn: "Nov 28, 2026, 9:00 AM" });

    expect(text).toContain("Account: staff@example.com");
    expect(text).toContain("Created: Nov 28, 2026, 9:00 AM");
    expect(text).toContain(" 1. AAAAA-BBBBB\n 2. CCCCC-DDDDD\n");
    expect(text).toContain("Each code works once.");
  });
});
