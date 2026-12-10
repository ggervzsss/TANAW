import { describe, expect, it } from "vitest";
import { countdownLabel, idlePhase, idleSignOutMessage, latestActivity } from "@/features/system-notice/model/idleSignOut";
import { requestMaintenanceDialog, settleMaintenanceDialogRequest, useMaintenanceDialogRequest } from "@/features/system-notice/model/maintenanceDialogRequest";
import { maintenanceNoticeKey, maintenanceSchedule, maintenanceTitle, maintenanceWindowText } from "@/features/system-notice/model/maintenanceNotice";
import { getReportDueDay, setReportDueDay } from "@/shared/utils/reportDueDay";
import { reportDueDate, submissionNote, submissionStatus } from "@/features/reports/model/reportStatuses";
import {
  isoToPhilippineInput,
  noticeFromPublicPayload,
  ordinalDay,
  philippineInputToIso,
  resolveCameraAlertRecipients,
  resolveIdleSignOutMinutes,
  resolveMaintenanceNotice,
  resolveReportDueDay,
} from "@/shared/utils/systemSettings";

const formats = { dateFormat: "MMM d, yyyy" as const, timeFormat: "12-hour" as const };

describe("System settings readers", () => {
  it("fall back to the defaults for missing or unknown values", () => {
    expect(resolveIdleSignOutMinutes({})).toBe(0);
    expect(resolveIdleSignOutMinutes({ "security.idleSignOutMinutes": 60 })).toBe(60);
    expect(resolveReportDueDay({ "reports.dueDay": 3 })).toBe(10);
    expect(resolveReportDueDay({ "reports.dueDay": 15 })).toBe(15);
    expect(resolveCameraAlertRecipients({ "notifications.cameraAlertRecipients": "admin-it" })).toBe("admin-it");
    expect(resolveCameraAlertRecipients(null)).toBe("admin");
  });

  it("names due days as ordinals", () => {
    expect([1, 2, 3, 5, 10, 11, 12, 13, 21, 22].map(ordinalDay)).toEqual(["1st", "2nd", "3rd", "5th", "10th", "11th", "12th", "13th", "21st", "22nd"]);
  });

  it("reads and writes maintenance times in Philippine time", () => {
    expect(philippineInputToIso("2026-12-01T22:00")).toBe("2026-12-01T22:00:00+08:00");
    expect(philippineInputToIso("tomorrow")).toBe("");
    expect(isoToPhilippineInput("2026-12-01T14:00:00Z")).toBe("2026-12-01T22:00");
    expect(isoToPhilippineInput("")).toBe("");
  });
});

describe("Maintenance notice", () => {
  const values = {
    "maintenance.noticeEnabled": true,
    "maintenance.noticeMessage": " TANAW is updated tonight. ",
    "maintenance.startsAt": "2026-12-01T22:00:00+08:00",
    "maintenance.endsAt": "2026-12-01T23:30:00+08:00",
  };

  it("shows while it is on and until its end", () => {
    const before = new Date("2026-12-01T03:00:00Z");
    const notice = resolveMaintenanceNotice(values, before);
    expect(notice?.message).toBe("TANAW is updated tonight.");
    expect(resolveMaintenanceNotice({ ...values, "maintenance.noticeEnabled": false }, before)).toBeNull();
    expect(resolveMaintenanceNotice(values, new Date("2026-12-01T15:31:00Z"))).toBeNull();
    expect(noticeFromPublicPayload({ message: null })).toBeNull();
  });

  it("says when it happens, before and during", () => {
    const notice = resolveMaintenanceNotice(values, new Date("2026-12-01T03:00:00Z"))!;
    const before = new Date("2026-12-01T03:00:00Z");
    const during = new Date("2026-12-01T14:30:00Z");
    expect(maintenanceTitle(notice, before)).toBe("Scheduled maintenance");
    expect(maintenanceWindowText(notice, before, formats)).toBe("Dec 1, 2026, 10:00 PM to 11:30 PM");
    expect(maintenanceTitle(notice, during)).toBe("Maintenance under way");
    expect(maintenanceWindowText(notice, during, formats)).toBe("Until 11:30 PM today");
    expect(maintenanceWindowText({ ...notice, endsAt: null }, before, formats)).toBe("From Dec 1, 2026, 10:00 PM");
    expect(maintenanceWindowText({ ...notice, startsAt: null, endsAt: null }, during, formats)).toBeNull();
  });

  it("changes its key when IT edits it, so a hidden notice comes back", () => {
    const notice = resolveMaintenanceNotice(values, new Date("2026-12-01T03:00:00Z"))!;
    expect(maintenanceNoticeKey(notice)).not.toBe(maintenanceNoticeKey({ ...notice, message: "Moved to Friday." }));
  });

  it("lists the status and times the sign-in dialog shows", () => {
    const before = new Date("2026-12-01T03:00:00Z");
    const during = new Date("2026-12-01T14:30:00Z");
    const notice = resolveMaintenanceNotice(values, before)!;
    expect(maintenanceSchedule(notice, before, formats)).toEqual({ state: "scheduled", stateLabel: "Scheduled", starts: "Dec 1, 2026, 10:00 PM", ends: "Dec 1, 2026, 11:30 PM" });
    expect(maintenanceSchedule(notice, during, formats)).toMatchObject({ state: "ongoing", stateLabel: "Under way" });
    expect(maintenanceSchedule(notice, during, { dateFormat: "yyyy-MM-dd", timeFormat: "24-hour" })).toMatchObject({ starts: "2026-12-01, 22:00", ends: "2026-12-01, 23:30" });
    expect(maintenanceSchedule({ ...notice, startsAt: null, endsAt: null }, during, formats)).toEqual({ state: "ongoing", stateLabel: "Under way", starts: "Now", ends: "No end time" });
  });
});

describe("Maintenance dialog request", () => {
  it("is asked for by a sign-in and answered once by the portal", () => {
    expect(useMaintenanceDialogRequest.getState().requested).toBe(false);
    requestMaintenanceDialog();
    expect(useMaintenanceDialogRequest.getState().requested).toBe(true);
    settleMaintenanceDialogRequest();
    expect(useMaintenanceDialogRequest.getState().requested).toBe(false);
  });
});

describe("Automatic sign-out", () => {
  const start = Date.parse("2026-12-01T01:00:00Z");

  it("warns in the last minute and ends at the idle time", () => {
    expect(idlePhase(start, start + 28 * 60_000, 30)).toEqual({ phase: "active" });
    expect(idlePhase(start, start + 29 * 60_000 + 15_000, 30)).toEqual({ phase: "warning", secondsLeft: 45 });
    expect(idlePhase(start, start + 30 * 60_000, 30)).toEqual({ phase: "expired" });
    expect(idlePhase(start, start + 999 * 60_000, 0)).toEqual({ phase: "active" });
  });

  it("follows activity in other tabs", () => {
    expect(latestActivity(100, "250")).toBe(250);
    expect(latestActivity(300, "250")).toBe(300);
    expect(latestActivity(300, null)).toBe(300);
    expect(latestActivity(300, "garbage")).toBe(300);
  });

  it("counts down and explains the sign-out", () => {
    expect(countdownLabel(45)).toBe("0:45");
    expect(countdownLabel(60)).toBe("1:00");
    expect(idleSignOutMessage(30)).toBe("You were signed out after 30 minutes without activity.");
    expect(idleSignOutMessage(120)).toBe("You were signed out after 2 hours without activity.");
  });
});

describe("Report due day", () => {
  it("moves the due date, Pending and Missing with IT's setting", () => {
    const today = new Date(2026, 10, 12, 9, 0);
    expect(reportDueDate("October", 2026, 15).getDate()).toBe(15);
    expect(submissionStatus(undefined, "October", 2026, today, 10)).toBe("Missing");
    expect(submissionStatus(undefined, "October", 2026, today, 15)).toBe("Pending");
    expect(submissionNote(undefined, "October", 2026, today, 15)).toBe("Due Nov 15");
  });

  it("uses the day the settings provider set, and ignores impossible days", () => {
    const previous = getReportDueDay();
    setReportDueDay(20);
    expect(reportDueDate("October", 2026).getDate()).toBe(20);
    setReportDueDay(31);
    expect(getReportDueDay()).toBe(10);
    setReportDueDay(previous);
  });
});
