import { DEFAULT_REPORT_DUE_DAY } from "./systemSettings";

/*
 * The day of the following month a month's reports are due, as IT set it in System > Settings
 * ("Report due day", the 10th unless changed). The settings provider keeps it current; report
 * status helpers read it so every page works out Pending and Missing from the same day.
 */

let reportDueDay = DEFAULT_REPORT_DUE_DAY;

export function getReportDueDay() {
  return reportDueDay;
}

export function setReportDueDay(day: number) {
  reportDueDay = Number.isInteger(day) && day >= 1 && day <= 28 ? day : DEFAULT_REPORT_DUE_DAY;
}
