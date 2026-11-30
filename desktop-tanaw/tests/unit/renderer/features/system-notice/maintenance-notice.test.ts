import { afterEach, describe, expect, it } from "vitest";
import { getReportDueDay, resolveReportDueDay, setReportDueDay } from "../../../../../src/features/reports/model/report-due-day";
import { formatReportingPeriodDueDate, isReportingPeriodOverdue } from "../../../../../src/features/reports/model/reporting-calendar";
import {
  maintenanceNoticeKey,
  maintenanceTitle,
  maintenanceWindowText,
  noticeFromPublicPayload,
  resolveMaintenanceNotice,
} from "../../../../../src/features/system-notice/model/maintenance-notice";

const values = {
  "maintenance.noticeEnabled": true,
  "maintenance.noticeMessage": " TANAW is updated tonight. ",
  "maintenance.startsAt": "2026-12-01T22:00:00+08:00",
  "maintenance.endsAt": "2026-12-01T23:30:00+08:00",
};

describe("maintenance notice", () => {
  it("shows while on and until its end", () => {
    const before = new Date("2026-12-01T03:00:00Z");
    expect(resolveMaintenanceNotice(values, before)?.message).toBe("TANAW is updated tonight.");
    expect(resolveMaintenanceNotice({ ...values, "maintenance.noticeEnabled": false }, before)).toBeNull();
    expect(resolveMaintenanceNotice(values, new Date("2026-12-01T15:31:00Z"))).toBeNull();
    expect(noticeFromPublicPayload({ message: "", startsAt: null, endsAt: null })).toBeNull();
  });

  it("says when, in Philippine time", () => {
    const before = new Date("2026-12-01T03:00:00Z");
    const during = new Date("2026-12-01T14:30:00Z");
    const notice = resolveMaintenanceNotice(values, before)!;
    expect(maintenanceTitle(notice, before)).toBe("Scheduled maintenance");
    expect(maintenanceWindowText(notice, before, "12-hour")).toMatch(/^Dec 1, 2026, 10:00\s?PM to 11:30\s?PM$/i);
    expect(maintenanceTitle(notice, during)).toBe("Maintenance under way");
    expect(maintenanceWindowText(notice, during, "24-hour")).toBe("Until 23:30 today");
    expect(maintenanceWindowText({ ...notice, startsAt: null, endsAt: null }, during, "12-hour")).toBeNull();
    expect(maintenanceNoticeKey(notice)).not.toBe(maintenanceNoticeKey({ ...notice, message: "Moved." }));
  });
});

describe("report due day", () => {
  afterEach(() => setReportDueDay(10));

  it("follows the City's setting and ignores days it does not allow", () => {
    expect(resolveReportDueDay(15)).toBe(15);
    expect(resolveReportDueDay(31)).toBe(10);
    expect(resolveReportDueDay("15")).toBe(10);
    setReportDueDay(15);
    expect(getReportDueDay()).toBe(15);
    expect(formatReportingPeriodDueDate("October 2026")).toBe("Nov 15, 2026");
    // Nov 12 in Manila: past the 10th, before the 15th.
    expect(isReportingPeriodOverdue("October 2026", new Date("2026-11-12T04:00:00Z"))).toBe(false);
    setReportDueDay(10);
    expect(isReportingPeriodOverdue("October 2026", new Date("2026-11-12T04:00:00Z"))).toBe(true);
  });
});
