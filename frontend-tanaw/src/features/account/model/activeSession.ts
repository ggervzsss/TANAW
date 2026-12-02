import type { ApiSchemas } from "@/contracts/api";
import { formatPhilippineDate, formatPhilippineTime, type SystemDateFormat, type SystemTimeFormat } from "@/shared/utils/dateTime";

/** A signed-in device, as the server read it from the browser or app at sign-in. */
export type ActiveSession = ApiSchemas["ActiveSession"];
type SessionDevice = Pick<ActiveSession, "clientKind" | "deviceType" | "osName" | "browserName">;
export type SessionDeviceIcon = "app" | "phone" | "tablet" | "computer";

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
/** Last-active is saved at most once a minute and the list refreshes every 30 seconds. */
const ACTIVE_NOW_WITHIN = 2 * MINUTE;

function platformLabel(osName: string) {
  if (osName === "iOS") return "iPhone";
  if (osName === "iPadOS") return "iPad";
  return osName;
}

/** "Chrome on Windows", "Safari on iPhone", "TANAW desktop app on Windows", or "Unknown device". */
export function sessionDeviceLabel({ clientKind, osName, browserName }: SessionDevice): string {
  if (clientKind === "desktop_app") return osName ? `TANAW desktop app on ${osName}` : "TANAW desktop app";
  const platform = osName ? platformLabel(osName) : null;
  if (browserName && platform) return `${browserName} on ${platform}`;
  if (browserName) return browserName;
  return platform ? `Browser on ${platform}` : "Unknown device";
}

export function sessionDeviceIcon({ clientKind, deviceType }: SessionDevice): SessionDeviceIcon {
  if (clientKind === "desktop_app") return "app";
  if (deviceType === "mobile") return "phone";
  if (deviceType === "tablet") return "tablet";
  return "computer";
}

function parseTime(value: string | null | undefined) {
  if (!value) return null;
  const time = new Date(value).getTime();
  return Number.isNaN(time) ? null : time;
}

/** "Signed in Nov 26, 2026 · 8:15 AM" in the system date and time formats. */
export function signedInLabel(value: string | null | undefined, dateFormat: SystemDateFormat, timeFormat: SystemTimeFormat): string {
  if (parseTime(value) === null) return "Sign-in time unavailable";
  return `Signed in ${formatPhilippineDate(value, dateFormat)} · ${formatPhilippineTime(value, timeFormat)}`;
}

/** "Active now", "5 min ago", "3 hr ago", or "Active Nov 28, 2026"; null when unknown. */
export function lastActiveLabel(value: string | null | undefined, now: number, dateFormat: SystemDateFormat): string | null {
  const time = parseTime(value);
  if (time === null) return null;
  const elapsed = now - time;
  if (elapsed < ACTIVE_NOW_WITHIN) return "Active now";
  if (elapsed < HOUR) return `${Math.floor(elapsed / MINUTE)} min ago`;
  if (elapsed < 24 * HOUR) return `${Math.floor(elapsed / HOUR)} hr ago`;
  return `Active ${formatPhilippineDate(value, dateFormat)}`;
}

/** "Signed in Dec 2, 2026 · 7:01 PM · 5 min ago". This device is always active now. */
export function sessionDetailLabel(session: Pick<ActiveSession, "current" | "signedInAt" | "lastActiveAt">, now: number, dateFormat: SystemDateFormat, timeFormat: SystemTimeFormat): string {
  const signedIn = signedInLabel(session.signedInAt, dateFormat, timeFormat);
  const active = session.current ? "Active now" : lastActiveLabel(session.lastActiveAt, now, dateFormat);
  return active ? `${signedIn} · ${active}` : signedIn;
}

