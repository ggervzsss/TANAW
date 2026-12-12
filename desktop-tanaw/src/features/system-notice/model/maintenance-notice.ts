import { formatPhilippineDateTime, type SystemTimeFormat } from "../../../utils/date-time";

/*
 * The maintenance notice the City's IT turns on in the LGU portal (System > Settings). The
 * desktop app shows it under the top bar and on the sign-in page until its end time passes.
 */

export type MaintenanceNotice = { message: string; startsAt: Date | null; endsAt: Date | null };

type SettingValues = Record<string, string | boolean | number> | null | undefined;
type PublicNotice = { message?: string | null; startsAt?: string | null; endsAt?: string | null } | null | undefined;

function parseDate(value: unknown) {
  if (typeof value !== "string" || !value.trim()) return null;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
}

function activeNotice(message: unknown, startsAt: unknown, endsAt: unknown, now: Date): MaintenanceNotice | null {
  if (typeof message !== "string" || !message.trim()) return null;
  const ends = parseDate(endsAt);
  if (ends && ends.getTime() <= now.getTime()) return null;
  return { message: message.trim(), startsAt: parseDate(startsAt), endsAt: ends };
}

/** From the signed-in system settings: on, with a message, and not past its end. */
export function resolveMaintenanceNotice(values: SettingValues, now = new Date()) {
  if (values?.["maintenance.noticeEnabled"] !== true) return null;
  return activeNotice(values["maintenance.noticeMessage"], values["maintenance.startsAt"], values["maintenance.endsAt"], now);
}

/** From the public notice the sign-in page reads before anyone signs in. */
export function noticeFromPublicPayload(payload: PublicNotice, now = new Date()) {
  return activeNotice(payload?.message, payload?.startsAt, payload?.endsAt, now);
}

function isScheduled(notice: MaintenanceNotice, now: Date) {
  return Boolean(notice.startsAt && notice.startsAt.getTime() > now.getTime());
}

export function maintenanceTitle(notice: MaintenanceNotice, now: Date) {
  return isScheduled(notice, now) ? "Scheduled maintenance" : "Maintenance under way";
}

const dateKey = (date: Date) => formatPhilippineDateTime(date, "12-hour", { dateStyle: "medium" });
const at = (date: Date, timeFormat: SystemTimeFormat) => formatPhilippineDateTime(date, timeFormat);
const time = (date: Date, timeFormat: SystemTimeFormat) => formatPhilippineDateTime(date, timeFormat, { timeStyle: "short" });

/** "Dec 1, 2026, 10:00 PM to 11:30 PM", "From …", "Until 11:30 PM today", or null. Philippine time. */
export function maintenanceWindowText(notice: MaintenanceNotice, now: Date, timeFormat: SystemTimeFormat) {
  const { startsAt, endsAt } = notice;
  if (isScheduled(notice, now) && startsAt) {
    if (!endsAt) return `From ${at(startsAt, timeFormat)}`;
    return `${at(startsAt, timeFormat)} to ${dateKey(startsAt) === dateKey(endsAt) ? time(endsAt, timeFormat) : at(endsAt, timeFormat)}`;
  }
  if (!endsAt) return null;
  return dateKey(now) === dateKey(endsAt) ? `Until ${time(endsAt, timeFormat)} today` : `Until ${at(endsAt, timeFormat)}`;
}

/**
 * The notice's schedule as the launch dialog lists it, in Philippine time: whether it is under way or
 * still to come, and when it starts and ends. A notice with no start is on from the moment IT saved it
 * ("Now"); one with no end stays until IT turns it off ("No end time").
 */
export function maintenanceSchedule(notice: MaintenanceNotice, now: Date, timeFormat: SystemTimeFormat) {
  const scheduled = isScheduled(notice, now);
  return {
    state: scheduled ? ("scheduled" as const) : ("ongoing" as const),
    stateLabel: scheduled ? "Scheduled" : "Under way",
    starts: notice.startsAt ? at(notice.startsAt, timeFormat) : "Now",
    ends: notice.endsAt ? at(notice.endsAt, timeFormat) : "No end time",
  };
}

export function maintenanceNoticeKey(notice: MaintenanceNotice) {
  return [notice.message, notice.startsAt?.toISOString() ?? "", notice.endsAt?.toISOString() ?? ""].join("|");
}
