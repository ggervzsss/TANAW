import type { SystemSettingValue } from "../services/systemSettingsService";

/*
 * The system-wide settings IT saves in System > Settings, as every part of the portal reads them.
 * The backend accepts only these values (backend-tanaw/app/features/auth/system_settings.py), and
 * each reader falls back to the default when a value is missing or unknown.
 */

export const SYSTEM_SETTING_KEYS = {
  loginAttemptLimit: "security.loginAttemptLimit",
  loginLockMinutes: "security.loginLockMinutes",
  idleSignOutMinutes: "security.idleSignOutMinutes",
  cameraWaitMinutes: "monitoring.cameraWaitMinutes",
  busyAlertPercent: "monitoring.busyAlertPercent",
  cameraAlertRecipients: "notifications.cameraAlertRecipients",
  reportDueDay: "reports.dueDay",
  retentionDays: "logs.retentionDays",
  dateFormat: "display.dateFormat",
  timeFormat: "display.timeFormat",
  maintenanceEnabled: "maintenance.noticeEnabled",
  maintenanceMessage: "maintenance.noticeMessage",
  maintenanceStartsAt: "maintenance.startsAt",
  maintenanceEndsAt: "maintenance.endsAt",
} as const;

/** 0 means the portal never signs anyone out for being idle. */
export const IDLE_SIGN_OUT_MINUTE_OPTIONS = [0, 15, 30, 60, 120] as const;
export const DEFAULT_IDLE_SIGN_OUT_MINUTES = 0;
export const REPORT_DUE_DAY_OPTIONS = [5, 10, 15, 20] as const;
export const DEFAULT_REPORT_DUE_DAY = 10;
export const BUSY_ALERT_PERCENT_OPTIONS = [25, 50, 100] as const;
export const DEFAULT_BUSY_ALERT_PERCENT = 50;
export type CameraAlertRecipients = "admin" | "admin-it";
export const CAMERA_ALERT_RECIPIENT_OPTIONS: readonly CameraAlertRecipients[] = ["admin", "admin-it"];
export const DEFAULT_CAMERA_ALERT_RECIPIENTS: CameraAlertRecipients = "admin";
export const MAINTENANCE_MESSAGE_MAX_LENGTH = 240;

type SettingValues = Record<string, SystemSettingValue> | null | undefined;

export function allowedNumberSetting(value: SystemSettingValue | undefined, options: readonly number[], fallback: number) {
  const number = typeof value === "number" ? value : typeof value === "string" && value.trim() ? Number(value) : Number.NaN;
  return options.includes(number) ? number : fallback;
}

export function allowedTextSetting<T extends string>(value: SystemSettingValue | undefined, options: readonly T[], fallback: T): T {
  return options.find((option) => option === value) ?? fallback;
}

export function resolveIdleSignOutMinutes(values: SettingValues) {
  return allowedNumberSetting(values?.[SYSTEM_SETTING_KEYS.idleSignOutMinutes], IDLE_SIGN_OUT_MINUTE_OPTIONS, DEFAULT_IDLE_SIGN_OUT_MINUTES);
}

export function resolveReportDueDay(values: SettingValues) {
  return allowedNumberSetting(values?.[SYSTEM_SETTING_KEYS.reportDueDay], REPORT_DUE_DAY_OPTIONS, DEFAULT_REPORT_DUE_DAY);
}

export function resolveCameraAlertRecipients(values: SettingValues): CameraAlertRecipients {
  return allowedTextSetting(values?.[SYSTEM_SETTING_KEYS.cameraAlertRecipients], CAMERA_ALERT_RECIPIENT_OPTIONS, DEFAULT_CAMERA_ALERT_RECIPIENTS);
}

/** "the 10th", "the 5th", "the 20th" */
export function ordinalDay(day: number) {
  const tens = day % 100;
  const suffix = tens >= 11 && tens <= 13 ? "th" : day % 10 === 1 ? "st" : day % 10 === 2 ? "nd" : day % 10 === 3 ? "rd" : "th";
  return `${day}${suffix}`;
}

/* --- Maintenance notice -------------------------------------------------------------------- */

export type MaintenanceNotice = {
  message: string;
  startsAt: Date | null;
  endsAt: Date | null;
};

/** "scheduled" before it starts, "ongoing" from its start (or at once with no start). */
export type MaintenanceNoticeState = "scheduled" | "ongoing";

function parseDate(value: unknown) {
  if (typeof value !== "string" || !value.trim()) return null;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
}

/** The notice to show now: on, with a message, and not past its end. */
export function resolveMaintenanceNotice(values: SettingValues, now = new Date()): MaintenanceNotice | null {
  if (values?.[SYSTEM_SETTING_KEYS.maintenanceEnabled] !== true) return null;
  return activeNotice(values[SYSTEM_SETTING_KEYS.maintenanceMessage], values[SYSTEM_SETTING_KEYS.maintenanceStartsAt], values[SYSTEM_SETTING_KEYS.maintenanceEndsAt], now);
}

/** The same notice from the public `/auth/system-notice` answer the sign-in page reads. */
export function noticeFromPublicPayload(payload: { message?: string | null; startsAt?: string | null; endsAt?: string | null } | null | undefined, now = new Date()) {
  return activeNotice(payload?.message, payload?.startsAt, payload?.endsAt, now);
}

function activeNotice(message: unknown, startsAt: unknown, endsAt: unknown, now: Date): MaintenanceNotice | null {
  if (typeof message !== "string" || !message.trim()) return null;
  const ends = parseDate(endsAt);
  if (ends && ends.getTime() <= now.getTime()) return null;
  return { message: message.trim(), startsAt: parseDate(startsAt), endsAt: ends };
}

export function maintenanceNoticeState(notice: MaintenanceNotice, now = new Date()): MaintenanceNoticeState {
  return notice.startsAt && notice.startsAt.getTime() > now.getTime() ? "scheduled" : "ongoing";
}

/* --- Philippine date and time inputs ------------------------------------------------------- */

const PHILIPPINE_OFFSET = "+08:00";
const PHILIPPINE_OFFSET_MS = 8 * 60 * 60 * 1000;

/**
 * A `datetime-local` value ("2026-12-01T22:00") read as Philippine time, as the ISO string the
 * backend stores ("2026-12-01T22:00:00+08:00"). The Philippines keeps one offset all year.
 */
export function philippineInputToIso(value: string) {
  const match = /^(\d{4}-\d{2}-\d{2})T(\d{2}:\d{2})$/.exec(value.trim());
  return match ? `${match[1]}T${match[2]}:00${PHILIPPINE_OFFSET}` : "";
}

/** A saved ISO date and time as a `datetime-local` value in Philippine time; "" for none. */
export function isoToPhilippineInput(value: string | null | undefined) {
  const date = parseDate(value);
  if (!date) return "";
  return new Date(date.getTime() + PHILIPPINE_OFFSET_MS).toISOString().slice(0, 16);
}
