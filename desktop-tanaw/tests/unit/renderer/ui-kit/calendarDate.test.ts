import { describe, expect, it } from "vitest";
import {
  addCalendarDays,
  calendarViewOf,
  clockHourOptions,
  clockOf,
  clockParts,
  formatCalendarDay,
  formatClockTime,
  joinDateTime,
  monthWeeks,
  philippineTodayIso,
  shiftCalendarView,
  shownHour,
  splitDateTime,
  withHour,
  withPeriod,
} from "../../../../src/ui-kit/lib/calendarDate";

describe("calendar days", () => {
  it("formats a day in every system date format", () => {
    expect(formatCalendarDay("2026-12-02")).toBe("Dec 2, 2026");
    expect(formatCalendarDay("2026-12-02", "d MMM yyyy")).toBe("2 Dec 2026");
    expect(formatCalendarDay("2026-12-02", "MM/dd/yyyy")).toBe("12/02/2026");
    expect(formatCalendarDay("2026-12-02", "yyyy-MM-dd")).toBe("2026-12-02");
    expect(formatCalendarDay("")).toBe("");
  });

  it("reads today in Philippine time, not the computer's zone", () => {
    // 17:30 UTC on Dec 1 is already 01:30 on Dec 2 in Manila.
    expect(philippineTodayIso(new Date("2026-12-01T17:30:00Z"))).toBe("2026-12-02");
    expect(philippineTodayIso(new Date("2026-12-01T15:59:00Z"))).toBe("2026-12-01");
  });

  it("moves the shown month across years", () => {
    expect(calendarViewOf("2026-12-02")).toEqual({ year: 2026, monthIndex: 11 });
    expect(shiftCalendarView({ year: 2026, monthIndex: 11 }, 1)).toEqual({ year: 2027, monthIndex: 0 });
    expect(shiftCalendarView({ year: 2026, monthIndex: 0 }, -1)).toEqual({ year: 2025, monthIndex: 11 });
  });
});

describe("dates with a time", () => {
  it("splits and joins datetime-local values", () => {
    expect(splitDateTime("2026-12-02T17:51")).toEqual({ day: "2026-12-02", time: "17:51" });
    expect(splitDateTime("")).toEqual({ day: "", time: "" });
    expect(splitDateTime("2026-12-02T25:00")).toEqual({ day: "", time: "" });
    expect(joinDateTime("2026-12-02", "08:05")).toBe("2026-12-02T08:05");
    expect(joinDateTime("", "08:05")).toBe("");
  });
});

describe("clock times", () => {
  it("formats in the system time format", () => {
    expect(formatClockTime("17:51")).toBe("5:51 PM");
    expect(formatClockTime("00:05")).toBe("12:05 AM");
    expect(formatClockTime("12:00")).toBe("12:00 PM");
    expect(formatClockTime("17:51", "24-hour")).toBe("17:51");
    expect(formatClockTime("nope")).toBe("");
  });

  it("keeps the half of the day when the hour changes on a 12-hour clock", () => {
    const evening = clockParts("17:51");
    expect(shownHour(evening, "12-hour")).toBe(5);
    expect(clockOf(withHour(evening, 9, "12-hour"))).toBe("21:51");
    expect(clockOf(withHour(evening, 12, "12-hour"))).toBe("12:51");
    expect(clockOf(withHour(clockParts("09:00"), 12, "12-hour"))).toBe("00:00");
    expect(clockOf(withHour(evening, 9, "24-hour"))).toBe("09:51");
  });

  it("switches AM and PM without changing the shown hour", () => {
    expect(clockOf(withPeriod(clockParts("05:30"), "PM"))).toBe("17:30");
    expect(clockOf(withPeriod(clockParts("12:15"), "AM"))).toBe("00:15");
    expect(clockOf(withPeriod(clockParts("00:15"), "PM"))).toBe("12:15");
  });

  it("lists 12 then 1–11 on a 12-hour clock and 0–23 on a 24-hour one", () => {
    expect(clockHourOptions("12-hour")).toEqual([12, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11]);
    expect(clockHourOptions("24-hour")).toHaveLength(24);
  });
});

describe("month weeks", () => {
  it("starts on Sunday and leaves the neighbouring months blank", () => {
    const weeks = monthWeeks({ year: 2026, monthIndex: 11 });
    expect(weeks).toHaveLength(5);
    expect(weeks[0]).toEqual([null, null, "2026-12-01", "2026-12-02", "2026-12-03", "2026-12-04", "2026-12-05"]);
    expect(weeks[4].slice(0, 5)).toEqual(["2026-12-27", "2026-12-28", "2026-12-29", "2026-12-30", "2026-12-31"]);
    expect(weeks[4][5]).toBeNull();
  });

  it("steps days across month and year ends", () => {
    expect(addCalendarDays("2026-12-31", 1)).toBe("2027-01-01");
    expect(addCalendarDays("2026-03-01", -1)).toBe("2026-02-28");
  });
});
