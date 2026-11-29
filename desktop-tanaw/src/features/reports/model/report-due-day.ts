/*
 * The day of the following month a month's report is due, as the City's IT set it ("Report due
 * day" in the LGU portal's System settings; the 10th unless changed). The display preferences
 * provider keeps it current from the system settings, so every status uses the same day.
 */

export const DEFAULT_REPORT_DUE_DAY = 10;
const ALLOWED_REPORT_DUE_DAYS = [5, 10, 15, 20];

let reportDueDay = DEFAULT_REPORT_DUE_DAY;

export function getReportDueDay() {
  return reportDueDay;
}

export function setReportDueDay(day: number) {
  reportDueDay = ALLOWED_REPORT_DUE_DAYS.includes(day) ? day : DEFAULT_REPORT_DUE_DAY;
}

/** The saved setting, or the 10th when it is missing or not one of the allowed days. */
export function resolveReportDueDay(value: unknown) {
  return typeof value === "number" && ALLOWED_REPORT_DUE_DAYS.includes(value) ? value : DEFAULT_REPORT_DUE_DAY;
}
