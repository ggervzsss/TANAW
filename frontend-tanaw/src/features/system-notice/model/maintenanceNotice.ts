import { formatPhilippineDate, formatPhilippineTime, type SystemDateFormat, type SystemTimeFormat } from "@/shared/utils/dateTime";
import { maintenanceNoticeState, type MaintenanceNotice } from "@/shared/utils/systemSettings";

/*
 * The words of the maintenance notice IT turns on in System > Settings. Every portal page, the
 * sign-in page and the settings preview use the same lines.
 */

type Formats = { dateFormat: SystemDateFormat; timeFormat: SystemTimeFormat };

function sameDay(left: Date, right: Date, dateFormat: SystemDateFormat) {
  return formatPhilippineDate(left, dateFormat) === formatPhilippineDate(right, dateFormat);
}

function at(date: Date, { dateFormat, timeFormat }: Formats) {
  return `${formatPhilippineDate(date, dateFormat)}, ${formatPhilippineTime(date, timeFormat)}`;
}

/** "Scheduled maintenance" before it starts, "Maintenance under way" from then on. */
export function maintenanceTitle(notice: MaintenanceNotice, now: Date) {
  return maintenanceNoticeState(notice, now) === "scheduled" ? "Scheduled maintenance" : "Maintenance under way";
}

/**
 * When it happens, in Philippine time:
 * "Dec 1, 2026, 10:00 PM to 11:30 PM", "From Dec 1, 2026, 10:00 PM", "Until 11:30 PM today", or
 * null when it is under way with no end.
 */
export function maintenanceWindowText(notice: MaintenanceNotice, now: Date, formats: Formats) {
  const { startsAt, endsAt } = notice;
  if (maintenanceNoticeState(notice, now) === "scheduled" && startsAt) {
    if (!endsAt) return `From ${at(startsAt, formats)}`;
    const end = sameDay(startsAt, endsAt, formats.dateFormat) ? formatPhilippineTime(endsAt, formats.timeFormat) : at(endsAt, formats);
    return `${at(startsAt, formats)} to ${end}`;
  }
  if (!endsAt) return null;
  return sameDay(now, endsAt, formats.dateFormat) ? `Until ${formatPhilippineTime(endsAt, formats.timeFormat)} today` : `Until ${at(endsAt, formats)}`;
}

/**
 * The notice's schedule as the sign-in dialog lists it, in Philippine time: whether it is under way
 * or still to come, and when it starts and ends. A notice with no start is on from the moment IT
 * saved it ("Now"); one with no end stays until IT turns it off ("No end time").
 */
export function maintenanceSchedule(notice: MaintenanceNotice, now: Date, formats: Formats) {
  const state = maintenanceNoticeState(notice, now);
  return {
    state,
    stateLabel: state === "scheduled" ? "Scheduled" : "Under way",
    starts: notice.startsAt ? at(notice.startsAt, formats) : "Now",
    ends: notice.endsAt ? at(notice.endsAt, formats) : "No end time",
  };
}

/** A key that changes whenever IT changes the notice, so a dismissed notice comes back when edited. */
export function maintenanceNoticeKey(notice: MaintenanceNotice) {
  return [notice.message, notice.startsAt?.toISOString() ?? "", notice.endsAt?.toISOString() ?? ""].join("|");
}
