import { afterEach, describe, expect, it, vi } from "vitest";
import { getReportDueDay, resolveReportDueDay, setReportDueDay } from "../../../../../src/features/reports/model/report-due-day";
import { formatReportingPeriodDueDate, isReportingPeriodOverdue } from "../../../../../src/features/reports/model/reporting-calendar";
import {
  requestMaintenanceDialog,
  requestMaintenanceDialogOnLaunch,
  settleMaintenanceDialogRequest,
  useMaintenanceDialogRequest,
} from "../../../../../src/features/system-notice/model/maintenance-dialog-request";
import {
  maintenanceNoticeKey,
  maintenanceSchedule,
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

  it("lists the status and times the launch dialog shows", () => {
    const before = new Date("2026-12-01T03:00:00Z");
    const during = new Date("2026-12-01T14:30:00Z");
    const notice = resolveMaintenanceNotice(values, before)!;
    const scheduled = maintenanceSchedule(notice, before, "12-hour");
    expect(scheduled).toMatchObject({ state: "scheduled", stateLabel: "Scheduled" });
    expect(scheduled.starts).toMatch(/^Dec 1, 2026, 10:00\s?PM$/i);
    expect(scheduled.ends).toMatch(/^Dec 1, 2026, 11:30\s?PM$/i);
    expect(maintenanceSchedule(notice, during, "24-hour")).toMatchObject({ state: "ongoing", stateLabel: "Under way", ends: "Dec 1, 2026, 23:30" });
    expect(maintenanceSchedule({ ...notice, startsAt: null, endsAt: null }, during, "12-hour")).toEqual({ state: "ongoing", stateLabel: "Under way", starts: "Now", ends: "No end time" });
  });
});

describe("maintenance dialog request", () => {
  function stubWindowSession() {
    const store = new Map<string, string>();
    vi.stubGlobal("window", { sessionStorage: { getItem: (key: string) => store.get(key) ?? null, setItem: (key: string, value: string) => void store.set(key, value) } });
    return store;
  }

  afterEach(() => {
    settleMaintenanceDialogRequest();
    vi.unstubAllGlobals();
  });

  it("asks once per launch, however often the window reloads", () => {
    const session = stubWindowSession();
    requestMaintenanceDialogOnLaunch();
    expect(useMaintenanceDialogRequest.getState().requested).toBe(true);
    settleMaintenanceDialogRequest();

    // A reload keeps the window's session storage, so the restored session does not ask again.
    requestMaintenanceDialogOnLaunch();
    expect(useMaintenanceDialogRequest.getState().requested).toBe(false);

    // A new launch starts with empty session storage.
    session.clear();
    requestMaintenanceDialogOnLaunch();
    expect(useMaintenanceDialogRequest.getState().requested).toBe(true);
  });

  it("asks on every sign-in, and a sign-in counts as this launch's ask", () => {
    stubWindowSession();
    requestMaintenanceDialog();
    expect(useMaintenanceDialogRequest.getState().requested).toBe(true);
    settleMaintenanceDialogRequest();
    requestMaintenanceDialog();
    expect(useMaintenanceDialogRequest.getState().requested).toBe(true);
    settleMaintenanceDialogRequest();
    requestMaintenanceDialogOnLaunch();
    expect(useMaintenanceDialogRequest.getState().requested).toBe(false);
  });

  it("still asks when session storage is blocked", () => {
    vi.stubGlobal("window", {
      sessionStorage: {
        getItem: () => {
          throw new Error("blocked");
        },
        setItem: () => {
          throw new Error("blocked");
        },
      },
    });
    requestMaintenanceDialogOnLaunch();
    expect(useMaintenanceDialogRequest.getState().requested).toBe(true);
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
