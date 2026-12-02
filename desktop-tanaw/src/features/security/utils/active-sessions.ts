import { PHILIPPINE_TIME_ZONE, type SystemTimeFormat } from "../../../utils/date-time";

type SessionDevice = {
  clientKind: "browser" | "desktop_app" | "unknown";
  deviceType: "desktop" | "mobile" | "tablet" | "unknown";
  osName?: string | null;
  browserName?: string | null;
};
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

/** "TANAW desktop app on Windows", "Chrome on Windows", or "Unknown device". */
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

function philippineDate(time: number) {
  return new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: PHILIPPINE_TIME_ZONE }).format(time);
}

function philippineTime(time: number, timeFormat: SystemTimeFormat) {
  return new Intl.DateTimeFormat("en-US", { hour: "numeric", minute: "2-digit", hourCycle: timeFormat === "24-hour" ? "h23" : "h12", timeZone: PHILIPPINE_TIME_ZONE }).format(time);
}

/** "Active now", "5 min ago", "3 hr ago", or "Active Nov 28, 2026"; null when unknown. */
export function lastActiveLabel(value: string | null | undefined, now: number): string | null {
  const time = parseTime(value);
  if (time === null) return null;
  const elapsed = now - time;
  if (elapsed < ACTIVE_NOW_WITHIN) return "Active now";
  if (elapsed < HOUR) return `${Math.floor(elapsed / MINUTE)} min ago`;
  if (elapsed < 24 * HOUR) return `${Math.floor(elapsed / HOUR)} hr ago`;
  return `Active ${philippineDate(time)}`;
}

/** "Signed in Dec 2, 2026 · 7:01 PM · 5 min ago", Philippine time. This device is always active now. */
export function sessionDetailLabel(session: { current: boolean; signedInAt: string; lastActiveAt: string }, now: number, timeFormat: SystemTimeFormat): string {
  const signedInTime = parseTime(session.signedInAt);
  const signedIn = signedInTime === null ? "Sign-in time unavailable" : `Signed in ${philippineDate(signedInTime)} · ${philippineTime(signedInTime, timeFormat)}`;
  const active = session.current ? "Active now" : lastActiveLabel(session.lastActiveAt, now);
  return active ? `${signedIn} · ${active}` : signedIn;
}
