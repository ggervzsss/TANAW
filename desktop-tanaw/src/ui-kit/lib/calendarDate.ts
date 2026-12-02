/*
 * Calendar days and clock times for the kit's date and time pickers. Days are ISO `YYYY-MM-DD`
 * strings, times are 24-hour `HH:mm` strings, and a date with a time is `YYYY-MM-DDTHH:mm`, the
 * value a `datetime-local` field would hold. They are wall-clock values: whatever reads them decides
 * the time zone (TANAW reads them as Philippine time).
 */

export type PickerDateFormat = "MMM d, yyyy" | "d MMM yyyy" | "MM/dd/yyyy" | "yyyy-MM-dd";
export type PickerTimeFormat = "12-hour" | "24-hour";

const SHORT_MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const ISO_DAY = /^(\d{4})-(\d{2})-(\d{2})$/;
const CLOCK = /^([01]\d|2[0-3]):([0-5]\d)$/;
const DATE_TIME = /^(\d{4}-\d{2}-\d{2})T(\d{2}:\d{2})$/;

/** Today's calendar day in the Philippines, whatever the computer's own time zone. */
export function philippineTodayIso(now: Date = new Date()) {
  return new Intl.DateTimeFormat("en-CA", { year: "numeric", month: "2-digit", day: "2-digit", timeZone: "Asia/Manila" }).format(now);
}

export function isIsoDay(value: string) {
  return ISO_DAY.test(value);
}

export function isClock(value: string) {
  return CLOCK.test(value);
}

/** An ISO day in the system date format: "Dec 2, 2026", "2 Dec 2026", "12/02/2026" or "2026-12-02". */
export function formatCalendarDay(iso: string, dateFormat: PickerDateFormat = "MMM d, yyyy") {
  const match = ISO_DAY.exec(iso);
  if (!match) return "";
  const [, year, month, day] = match;
  const monthName = SHORT_MONTHS[Number(month) - 1];
  if (dateFormat === "d MMM yyyy") return `${Number(day)} ${monthName} ${year}`;
  if (dateFormat === "MM/dd/yyyy") return `${month}/${day}/${year}`;
  if (dateFormat === "yyyy-MM-dd") return iso;
  return `${monthName} ${Number(day)}, ${year}`;
}

/** A 24-hour `HH:mm` time in the system time format: "5:51 PM" or "17:51". */
export function formatClockTime(clock: string, timeFormat: PickerTimeFormat = "12-hour") {
  const match = CLOCK.exec(clock);
  if (!match) return "";
  if (timeFormat === "24-hour") return clock;
  const hour = Number(match[1]);
  return `${hour % 12 || 12}:${match[2]} ${hour < 12 ? "AM" : "PM"}`;
}

/** `YYYY-MM-DDTHH:mm` → its day and time; an empty or malformed value has neither. */
export function splitDateTime(value: string): { day: string; time: string } {
  const match = DATE_TIME.exec(value.trim());
  if (!match || !isIsoDay(match[1]) || !isClock(match[2])) return { day: "", time: "" };
  return { day: match[1], time: match[2] };
}

export function joinDateTime(day: string, time: string) {
  return isIsoDay(day) && isClock(time) ? `${day}T${time}` : "";
}

export type ClockParts = { hour: number; minute: number };

export function clockParts(clock: string, fallback = "08:00"): ClockParts {
  const match = CLOCK.exec(clock) ?? CLOCK.exec(fallback);
  return match ? { hour: Number(match[1]), minute: Number(match[2]) } : { hour: 8, minute: 0 };
}

export function clockOf({ hour, minute }: ClockParts) {
  return `${String(hour).padStart(2, "0")}:${String(minute).padStart(2, "0")}`;
}

/** The hours a time column lists: 12, 1 … 11 on a 12-hour clock, 00 … 23 on a 24-hour one. */
export function clockHourOptions(timeFormat: PickerTimeFormat) {
  return timeFormat === "24-hour" ? Array.from({ length: 24 }, (_, hour) => hour) : [12, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11];
}

/** The 24-hour hour for a column choice, keeping the current half of the day on a 12-hour clock. */
export function withHour(parts: ClockParts, shownHour: number, timeFormat: PickerTimeFormat): ClockParts {
  if (timeFormat === "24-hour") return { ...parts, hour: shownHour };
  const afternoon = parts.hour >= 12;
  return { ...parts, hour: (shownHour % 12) + (afternoon ? 12 : 0) };
}

export function withPeriod(parts: ClockParts, period: "AM" | "PM"): ClockParts {
  const hour = parts.hour % 12;
  return { ...parts, hour: period === "PM" ? hour + 12 : hour };
}

/** The hour a time column shows as chosen: 1–12 on a 12-hour clock, 0–23 on a 24-hour one. */
export function shownHour(parts: ClockParts, timeFormat: PickerTimeFormat) {
  return timeFormat === "24-hour" ? parts.hour : parts.hour % 12 || 12;
}

/** A month the calendar shows. */
export type CalendarView = { year: number; monthIndex: number };

export function calendarViewOf(iso: string): CalendarView {
  const date = parseIsoDate(iso);
  return { year: date.getFullYear(), monthIndex: date.getMonth() };
}

export function shiftCalendarView(view: CalendarView, step: number): CalendarView {
  const next = new Date(view.year, view.monthIndex + step, 1);
  return { year: next.getFullYear(), monthIndex: next.getMonth() };
}

/** Local midnight of an ISO day. */
export function parseIsoDate(value: string) {
  const [year, month, day] = value.split("-").map(Number);
  return new Date(year, (month ?? 1) - 1, day ?? 1);
}

export function toIsoDate(date: Date) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}

const LONG_MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

export function monthTitle(view: CalendarView) {
  return `${LONG_MONTHS[view.monthIndex]} ${view.year}`;
}

/** Sunday-first weeks of a month; days of the neighbouring months are null. */
export function monthWeeks(view: CalendarView): (string | null)[][] {
  const offset = new Date(view.year, view.monthIndex, 1).getDay();
  const days = new Date(view.year, view.monthIndex + 1, 0).getDate();
  const cells = Array.from({ length: Math.ceil((offset + days) / 7) * 7 }, (_, index) => {
    const day = index - offset + 1;
    return day >= 1 && day <= days ? toIsoDate(new Date(view.year, view.monthIndex, day)) : null;
  });
  return Array.from({ length: cells.length / 7 }, (_, week) => cells.slice(week * 7, week * 7 + 7));
}

/** The day `step` days from an ISO day. */
export function addCalendarDays(iso: string, step: number) {
  const date = parseIsoDate(iso);
  date.setDate(date.getDate() + step);
  return toIsoDate(date);
}
