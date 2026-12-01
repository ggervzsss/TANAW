import { MONTH_NAMES } from "@/features/reports/model/reportStatuses";
import type { SystemSettingValue } from "@/shared/services/systemSettingsService";
import { formatPhilippineDate, formatPhilippineTime, SYSTEM_DATE_FORMATS, type SystemDateFormat, type SystemTimeFormat } from "@/shared/utils/dateTime";
import {
  allowedNumberSetting,
  allowedTextSetting,
  BUSY_ALERT_PERCENT_OPTIONS,
  CAMERA_ALERT_RECIPIENT_OPTIONS,
  DEFAULT_BUSY_ALERT_PERCENT,
  DEFAULT_CAMERA_ALERT_RECIPIENTS,
  DEFAULT_IDLE_SIGN_OUT_MINUTES,
  DEFAULT_REPORT_DUE_DAY,
  IDLE_SIGN_OUT_MINUTE_OPTIONS,
  isoToPhilippineInput,
  MAINTENANCE_MESSAGE_MAX_LENGTH,
  philippineInputToIso,
  REPORT_DUE_DAY_OPTIONS,
  resolveCameraAlertRecipients,
  resolveIdleSignOutMinutes,
  resolveReportDueDay,
  SYSTEM_SETTING_KEYS,
  type CameraAlertRecipients,
} from "@/shared/utils/systemSettings";

/*
 * The Settings tab: one form for the rules every account follows. The backend accepts only the
 * listed values for each key, so the form offers only those.
 */

export const LOGIN_ATTEMPT_OPTIONS = [3, 5, 10] as const;
export const LOGIN_LOCK_MINUTE_OPTIONS = [5, 15, 30, 60] as const;
export const CAMERA_WAIT_MINUTE_OPTIONS = [5, 15, 30, 60] as const;
export const RETENTION_DAY_OPTIONS = [90, 180, 365] as const;
export const TIME_FORMATS: readonly SystemTimeFormat[] = ["12-hour", "24-hour"];
export { BUSY_ALERT_PERCENT_OPTIONS, CAMERA_ALERT_RECIPIENT_OPTIONS, IDLE_SIGN_OUT_MINUTE_OPTIONS, MAINTENANCE_MESSAGE_MAX_LENGTH, REPORT_DUE_DAY_OPTIONS };

export function reportDueDayExample(now: Date, dueDay: number, dateFormat: SystemDateFormat) {
  const [year, month] = isoToPhilippineInput(now.toISOString()).split("-", 2).map(Number);
  const reportingMonth = new Date(Date.UTC(year, month - 2, 1));
  // Midnight UTC is still the same calendar day in Manila.
  const dueDate = new Date(Date.UTC(year, month - 1, dueDay));
  return `${MONTH_NAMES[reportingMonth.getUTCMonth()]} ${reportingMonth.getUTCFullYear()} reports are due ${formatPhilippineDate(dueDate, dateFormat)}.`;
}

export type SystemSettingsForm = {
  loginAttemptLimit: number;
  loginLockMinutes: number;
  idleSignOutMinutes: number;
  cameraWaitMinutes: number;
  busyAlertPercent: number;
  cameraAlertRecipients: CameraAlertRecipients;
  reportDueDay: number;
  retentionDays: number;
  dateFormat: SystemDateFormat;
  timeFormat: SystemTimeFormat;
  maintenanceEnabled: boolean;
  maintenanceMessage: string;
  /** `datetime-local` values in Philippine time ("2026-12-01T22:00"), or "" for none. */
  maintenanceStartsAt: string;
  maintenanceEndsAt: string;
};

export const SETTING_KEYS: Record<keyof SystemSettingsForm, string> = SYSTEM_SETTING_KEYS;

/** What TANAW uses until someone changes a setting; the same defaults as the backend. */
export const DEFAULT_SETTINGS_FORM: SystemSettingsForm = {
  loginAttemptLimit: 3,
  loginLockMinutes: 5,
  idleSignOutMinutes: DEFAULT_IDLE_SIGN_OUT_MINUTES,
  cameraWaitMinutes: 15,
  busyAlertPercent: DEFAULT_BUSY_ALERT_PERCENT,
  cameraAlertRecipients: DEFAULT_CAMERA_ALERT_RECIPIENTS,
  reportDueDay: DEFAULT_REPORT_DUE_DAY,
  retentionDays: 180,
  dateFormat: "MMM d, yyyy",
  timeFormat: "12-hour",
  maintenanceEnabled: false,
  maintenanceMessage: "",
  maintenanceStartsAt: "",
  maintenanceEndsAt: "",
};

/** The form values from the saved settings, keeping only values the backend allows. */
export function settingsFormFromValues(values: Record<string, SystemSettingValue> | null | undefined): SystemSettingsForm {
  const saved = values ?? {};
  const defaults = DEFAULT_SETTINGS_FORM;
  const message = saved[SETTING_KEYS.maintenanceMessage];
  return {
    loginAttemptLimit: allowedNumberSetting(saved[SETTING_KEYS.loginAttemptLimit], LOGIN_ATTEMPT_OPTIONS, defaults.loginAttemptLimit),
    loginLockMinutes: allowedNumberSetting(saved[SETTING_KEYS.loginLockMinutes], LOGIN_LOCK_MINUTE_OPTIONS, defaults.loginLockMinutes),
    idleSignOutMinutes: resolveIdleSignOutMinutes(saved),
    cameraWaitMinutes: allowedNumberSetting(saved[SETTING_KEYS.cameraWaitMinutes], CAMERA_WAIT_MINUTE_OPTIONS, defaults.cameraWaitMinutes),
    busyAlertPercent: allowedNumberSetting(saved[SETTING_KEYS.busyAlertPercent], BUSY_ALERT_PERCENT_OPTIONS, defaults.busyAlertPercent),
    cameraAlertRecipients: resolveCameraAlertRecipients(saved),
    reportDueDay: resolveReportDueDay(saved),
    retentionDays: allowedNumberSetting(saved[SETTING_KEYS.retentionDays], RETENTION_DAY_OPTIONS, defaults.retentionDays),
    dateFormat: allowedTextSetting(saved[SETTING_KEYS.dateFormat], SYSTEM_DATE_FORMATS, defaults.dateFormat),
    timeFormat: allowedTextSetting(saved[SETTING_KEYS.timeFormat], TIME_FORMATS, defaults.timeFormat),
    maintenanceEnabled: saved[SETTING_KEYS.maintenanceEnabled] === true,
    maintenanceMessage: typeof message === "string" ? message : "",
    maintenanceStartsAt: isoToPhilippineInput(stringValue(saved[SETTING_KEYS.maintenanceStartsAt])),
    maintenanceEndsAt: isoToPhilippineInput(stringValue(saved[SETTING_KEYS.maintenanceEndsAt])),
  };
}

function stringValue(value: SystemSettingValue | undefined) {
  return typeof value === "string" ? value : "";
}

/** A form value as the backend stores it: trimmed text, and Philippine times as ISO strings. */
function storedValue(field: keyof SystemSettingsForm, draft: SystemSettingsForm): SystemSettingValue {
  if (field === "maintenanceStartsAt" || field === "maintenanceEndsAt") return philippineInputToIso(draft[field]);
  if (field === "maintenanceMessage") return draft.maintenanceMessage.trim();
  return draft[field];
}

function comparable(field: keyof SystemSettingsForm, form: SystemSettingsForm) {
  return field === "maintenanceMessage" ? form.maintenanceMessage.trim() : form[field];
}

/** Only the settings that changed, keyed as the backend stores them. */
export function changedSettingsPayload(saved: SystemSettingsForm, draft: SystemSettingsForm) {
  const payload: Record<string, SystemSettingValue> = {};
  for (const field of Object.keys(SETTING_KEYS) as (keyof SystemSettingsForm)[]) {
    if (comparable(field, saved) !== comparable(field, draft)) payload[SETTING_KEYS[field]] = storedValue(field, draft);
  }
  return payload;
}

export type SettingsFormErrors = Partial<Record<"maintenanceMessage" | "maintenanceStartsAt" | "maintenanceEndsAt", string>>;

/** What must be fixed before the settings can be saved, by field; the backend checks the same. */
export function settingsFormErrors(draft: SystemSettingsForm): SettingsFormErrors {
  const errors: SettingsFormErrors = {};
  const message = draft.maintenanceMessage.trim();
  if (draft.maintenanceEnabled && !message) errors.maintenanceMessage = "Write the message people will see.";
  else if (message.length > MAINTENANCE_MESSAGE_MAX_LENGTH) errors.maintenanceMessage = `Keep the message to ${MAINTENANCE_MESSAGE_MAX_LENGTH} characters or fewer.`;
  if (draft.maintenanceStartsAt && !philippineInputToIso(draft.maintenanceStartsAt)) errors.maintenanceStartsAt = "Choose a date and time.";
  if (draft.maintenanceEndsAt && !philippineInputToIso(draft.maintenanceEndsAt)) errors.maintenanceEndsAt = "Choose a date and time.";
  else if (draft.maintenanceStartsAt && draft.maintenanceEndsAt && draft.maintenanceEndsAt <= draft.maintenanceStartsAt) errors.maintenanceEndsAt = "The end must be after the start.";
  return errors;
}

export function isSettingsDirty(saved: SystemSettingsForm, draft: SystemSettingsForm) {
  return Object.keys(changedSettingsPayload(saved, draft)).length > 0;
}

/** A sign-in lockout change applies to every account, so the form asks before saving it. */
export function changesLockout(saved: SystemSettingsForm, draft: SystemSettingsForm) {
  return saved.loginAttemptLimit !== draft.loginAttemptLimit || saved.loginLockMinutes !== draft.loginLockMinutes;
}

export function retentionLabel(days: number) {
  return days === 365 ? "1 year" : `${days} days`;
}

/** "Off", "15 minutes", "1 hour", "2 hours" */
export function idleSignOutLabel(minutes: number) {
  if (minutes === 0) return "Off";
  if (minutes % 60 === 0) return minutes === 60 ? "1 hour" : `${minutes / 60} hours`;
  return `${minutes} minutes`;
}

/** Each date format, shown as today's date in that format. */
export function dateFormatOptions(now: Date) {
  return SYSTEM_DATE_FORMATS.map((format) => ({ value: format, label: formatPhilippineDate(now, format) }));
}

/** Each time format, shown as the time now: "3:51 PM (12-hour)". */
export function timeFormatOptions(now: Date) {
  return TIME_FORMATS.map((format) => ({ value: format, label: `${formatPhilippineTime(now, format)} (${format})` }));
}

export type ActivityCleanup = { lastRunAt?: string | null; deletedCount?: number | null };

/** "Last cleanup Nov 25, 2026 at 2:00 AM removed 312 entries." or "No cleanup yet." */
export function cleanupText(cleanup: ActivityCleanup | null | undefined, dateFormat: SystemDateFormat, timeFormat: SystemTimeFormat) {
  if (!cleanup?.lastRunAt) return "No cleanup yet.";
  const when = `${formatPhilippineDate(cleanup.lastRunAt, dateFormat)} at ${formatPhilippineTime(cleanup.lastRunAt, timeFormat)}`;
  const count = cleanup.deletedCount;
  if (count === null || count === undefined) return `Last cleanup ${when}.`;
  return `Last cleanup ${when} removed ${count.toLocaleString("en-US")} ${count === 1 ? "entry" : "entries"}.`;
}

/** "Last changed Nov 12, 2026 by Carlo Mendoza. Every change is recorded in Activity." */
export function lastChangedText(updatedAt: string | null | undefined, updatedBy: string | null | undefined, dateFormat: SystemDateFormat) {
  const audit = "Every change is recorded in Activity.";
  const date = updatedAt ? formatPhilippineDate(updatedAt, dateFormat) : null;
  if (date && updatedBy) return `Last changed ${date} by ${updatedBy}. ${audit}`;
  if (date) return `Last changed ${date}. ${audit}`;
  if (updatedBy) return `Last changed by ${updatedBy}. ${audit}`;
  return `TANAW is using the default settings. ${audit}`;
}
