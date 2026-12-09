import { describe, expect, it } from "vitest";
import type { BackendNotification } from "../../../../../../src/features/notifications/services/notifications";
import { buildEnterpriseNotifications, notificationText } from "../../../../../../src/features/notifications/model/enterprise-notifications";
import {
  FOCUS_WINDOW_MS,
  focusAttempt,
  focusSettles,
  NOTIFICATIONS_PAGE,
  notificationFocusState,
  notificationTarget,
  notificationTargetLabel,
  readNotificationFocus,
  reportNotificationTarget,
  reportingPeriodIn,
  withoutNotificationFocus,
} from "../../../../../../src/features/notifications/model/notification-target";
import type { NotificationTarget, ReportRecord } from "../../../../../../src/types/enterprise";

const backend = (fields: Partial<BackendNotification>): BackendNotification => ({
  id: "notification-1",
  recipientAccountId: "enterprise-1",
  title: "Notice",
  message: "Something happened.",
  type: "IT Notice",
  severity: "Info",
  sourceType: null,
  sourceId: null,
  createdBy: "IT Personnel",
  recipientRole: "enterprise",
  recipientEnterpriseId: "ENT-001",
  createdAt: "2026-11-28T08:00:00+00:00",
  readAt: null,
  ...fields,
});

describe("notificationTarget: every notification the desktop app receives", () => {
  it("opens the monthly report reminder on the form of the month it names", () => {
    const reminder = backend({
      type: "Staff Follow-up",
      title: "Monthly report reminder",
      message: "Please send your October 2026 monthly report. It was due Nov 10, 2026.",
      severity: "Warning",
      sourceType: "Reports",
      sourceId: "ENT-001",
    });
    expect(notificationTarget(reminder)).toEqual({ view: "reports", params: { tab: "history", period: "October 2026" } });
    expect(notificationTarget({ ...reminder, message: "Please send your November 2026 monthly report by Dec 10, 2026." })).toEqual({
      view: "reports",
      params: { tab: "history", period: "November 2026" },
    });
  });

  it("prefers the month the reminder carries over the one in its text", () => {
    const reminder = backend({ type: "Staff Follow-up", title: "Monthly report reminder", message: "Please send your report.", sourceType: "Reports", targetPeriod: "September 2026" });
    expect(notificationTarget(reminder)).toEqual({ view: "reports", params: { tab: "history", period: "September 2026" } });
  });

  it("opens a staff follow-up without a month in Create Reports", () => {
    expect(notificationTarget(backend({ type: "Staff Follow-up", title: "Please check your counts", message: "Call the tourism office.", sourceType: null }))).toEqual({
      view: "reports",
      params: { tab: "create" },
    });
  });

  it("opens a submitted report in Reports History with that report", () => {
    expect(notificationTarget(backend({ type: "Enterprise Report Submitted", title: "Enterprise Report Submitted", sourceType: "enterprise.report", sourceId: "REP-2026-07" }))).toEqual({
      view: "reports",
      params: { tab: "history", reportId: "REP-2026-07" },
    });
  });

  it("opens the request for each of IT's replies and status changes", () => {
    for (const title of ["IT replied to your request REQ-0042.", "Your request REQ-0042 is in progress.", "Your request REQ-0042 is resolved.", "IT reopened your request REQ-0042."]) {
      expect(notificationTarget(backend({ type: "Request Update", title, sourceType: "request", sourceId: "request-42" }))).toEqual({ view: "tickets", params: { requestId: "request-42" } });
    }
  });

  it("opens Requests for an IT notice, so the enterprise can answer IT", () => {
    expect(notificationTarget(backend({ type: "IT Notice", title: "Desktop app offline", message: "We have not heard from your desktop app." }))).toEqual({ view: "tickets", params: {} });
  });

  it("opens Profile Information for email, contact number and name change decisions", () => {
    expect(notificationTarget(backend({ type: "Account Email Change Request", title: "Email change request approved.", sourceType: "account.profile.email", sourceId: "change-1" }))).toEqual({
      view: "profile",
      params: {},
    });
    for (const sourceType of ["enterprise.profile.contact", "enterprise.profile.name", "enterprise.profile.email"]) {
      expect(notificationTarget(backend({ type: "Enterprise Profile Change Request", title: "Contact number change request declined.", sourceType }))).toEqual({ view: "profile", params: {} });
    }
  });

  it("opens Password & Security for password and security notices", () => {
    expect(notificationTarget(backend({ type: "Security Notice", title: "Your password was changed." }))).toEqual({ view: "security", params: {} });
  });

  it("opens Camera Setup on the camera a camera notice names", () => {
    expect(notificationTarget(backend({ type: "Camera Not Counting", title: "Gate A is not counting", sourceType: "camera", sourceId: "3" }))).toEqual({ view: "cameras", params: { cameraId: 3 } });
    expect(notificationTarget(backend({ type: "Camera Not Counting", title: "Gate A is not counting", sourceType: "camera.status", sourceId: "CAM-007" }))).toEqual({
      view: "cameras",
      params: { cameraId: 7 },
    });
    expect(notificationTarget(backend({ type: "Busier Than Usual", title: "The gateway lost a camera", sourceType: null }))).toEqual({ view: "cameras", params: {} });
  });

  it("falls back to the Notifications page for anything it cannot place", () => {
    expect(notificationTarget(backend({ type: "Maintenance", title: "TANAW maintenance on Sunday", message: "The portal pauses for an hour." }))).toEqual(NOTIFICATIONS_PAGE);
    expect(notificationTarget(backend({ type: "", title: "", message: "" }))).toEqual(NOTIFICATIONS_PAGE);
  });
});

describe("report alerts this computer raises", () => {
  const report = (fields: Partial<ReportRecord>): ReportRecord => ({ id: "REP-2026-10", date: "2026-11-01", status: "Draft", entries: 10, unique: 8, period: "October 2026", ...fields });

  it("opens a month still to send in Create Reports and a sent report in Reports History", () => {
    expect(reportNotificationTarget(report({}), "send")).toEqual({ view: "reports", params: { tab: "create", period: "October 2026" } });
    expect(reportNotificationTarget(report({ period: undefined, date: "September 2026" }), "send")).toEqual({ view: "reports", params: { tab: "create", period: "September 2026" } });
    expect(reportNotificationTarget(report({ period: undefined, date: "2026-11-01" }), "send")).toEqual({ view: "reports", params: { tab: "create" } });
    expect(reportNotificationTarget(report({ status: "Submitted" }), "sent")).toEqual({ view: "reports", params: { tab: "history", reportId: "REP-2026-10" } });
  });

  it("gives each report notification its own target", () => {
    const now = Date.now();
    const notifications = buildEnterpriseNotifications(
      [
        report({ id: "REP-DRAFT", status: "Draft", period: "October 2026" }),
        report({ id: "REP-SENT", status: "Submitted", period: "July 2026" }),
        report({ id: "REP-LATE", status: "Pending", period: "September 2026", submissionDeadline: new Date(now - 86_400_000 * 2).toISOString() }),
      ],
      new Set(),
      [backend({ id: "backend-1", type: "Request Update", title: "IT replied to your request REQ-0042.", sourceType: "request", sourceId: "request-42" })],
      "12-hour",
    );
    const targetOf = (text: string) => notifications.find((notification) => notification.message.includes(text))?.target;
    expect(targetOf("REP-DRAFT is still a draft")).toEqual({ view: "reports", params: { tab: "create", period: "October 2026" } });
    expect(targetOf("REP-SENT was submitted")).toEqual({ view: "reports", params: { tab: "history", reportId: "REP-SENT" } });
    expect(targetOf("REP-LATE is overdue")).toEqual({ view: "reports", params: { tab: "create", period: "September 2026" } });
    expect(targetOf("IT replied")).toEqual({ view: "tickets", params: { requestId: "request-42" } });
  });

  it("says submitted only once TANAW has the report", () => {
    const notifications = buildEnterpriseNotifications(
      [
        report({ id: "REP-WAIT", status: "Submitted", period: "July 2026", syncStatus: "pending_cloud_sync" }),
        report({ id: "REP-REFUSED", status: "Submitted", period: "August 2026", syncStatus: "upload_rejected" }),
        report({ id: "REP-SYNCED", status: "Submitted", period: "September 2026", syncStatus: "synced" }),
      ],
      new Set(),
      [],
      "12-hour",
    );
    const about = (id: string) => notifications.filter((notification) => notification.message.startsWith(id) || notification.message.includes(` ${id} `));

    expect(about("REP-WAIT").map(({ type, message }) => ({ type, message }))).toEqual([
      { type: "info", message: "REP-WAIT for July 2026 is saved on this computer and waiting to send. TANAW sends it when the connection is back." },
    ]);
    expect(about("REP-REFUSED").map(({ type, message }) => ({ type, message }))).toEqual([
      { type: "warning", message: "TANAW did not accept REP-REFUSED for August 2026. Open it to see why and send a corrected report." },
    ]);
    expect(about("REP-SYNCED").map(({ type, message }) => ({ type, message }))).toEqual([{ type: "success", message: "REP-SYNCED was submitted for September 2026." }]);
    expect(notifications.some((notification) => notification.message.includes("REP-WAIT was submitted"))).toBe(false);
  });

  it("keeps the waiting notification apart from the submitted one, so reading one does not read the other", () => {
    const waiting = buildEnterpriseNotifications([report({ id: "REP-1", status: "Submitted", syncStatus: "pending_cloud_sync" })], new Set(), [], "12-hour")[0];
    const sent = buildEnterpriseNotifications([report({ id: "REP-1", status: "Submitted", syncStatus: "synced" })], new Set([waiting.id]), [], "12-hour")[0];
    expect(sent.id).not.toBe(waiting.id);
    expect(sent.read).toBe(false);
  });
});

describe("notificationTargetLabel", () => {
  it("names where each notification opens", () => {
    const cases: [NotificationTarget, string][] = [
      [{ view: "reports", params: { tab: "create", period: "October 2026" } }, "Open October 2026 report"],
      [{ view: "reports", params: { tab: "create" } }, "Open Create Reports"],
      [{ view: "reports", params: { tab: "history", reportId: "REP-1" } }, "View report"],
      [{ view: "reports", params: { tab: "history" } }, "Open Reports History"],
      [{ view: "reports", params: { tab: "history", period: "October 2026" } }, "Open October 2026 report"],
      [{ view: "cameras", params: { cameraId: 2 } }, "Open camera"],
      [{ view: "cameras", params: {} }, "Open Camera Setup"],
      [{ view: "tickets", params: { requestId: "request-42" } }, "Open request"],
      [{ view: "tickets", params: {} }, "Open Requests"],
      [{ view: "profile", params: {} }, "Open profile"],
      [{ view: "security", params: {} }, "Open Password & Security"],
      [{ view: "dashboard", params: {} }, "Open Dashboard"],
      [NOTIFICATIONS_PAGE, "View in Notifications"],
    ];
    for (const [target, label] of cases) expect(notificationTargetLabel(target)).toBe(label);
  });
});

describe("carrying the item to its page", () => {
  it("puts the target in the navigation state only for pages that select an item", () => {
    const report: NotificationTarget = { view: "reports", params: { tab: "history", reportId: "REP-1" } };
    expect(notificationFocusState(report)).toEqual({ notificationFocus: report });
    expect(notificationFocusState({ view: "profile", params: {} })).toBeNull();
    expect(notificationFocusState(NOTIFICATIONS_PAGE)).toBeNull();
  });

  it("reads the item back only on the page it is for, and only in a valid shape", () => {
    const state = { returnTo: "/enterprise/dashboard", ...notificationFocusState({ view: "tickets", params: { requestId: "request-42" } }) };
    expect(readNotificationFocus(state, "tickets")).toEqual({ requestId: "request-42" });
    expect(readNotificationFocus(state, "reports")).toBeNull();
    expect(readNotificationFocus(notificationFocusState({ view: "reports", params: { tab: "create", period: "October 2026" } }), "reports")).toEqual({ tab: "create", period: "October 2026" });
    expect(readNotificationFocus(notificationFocusState({ view: "reports", params: { tab: "history", period: "October 2026" } }), "reports")).toEqual({ tab: "history", period: "October 2026" });
    expect(readNotificationFocus(notificationFocusState({ view: "cameras", params: { cameraId: 4 } }), "cameras")).toEqual({ cameraId: 4 });
    expect(readNotificationFocus({ notificationFocus: { view: "reports", params: { tab: "elsewhere" } } }, "reports")).toBeNull();
    expect(readNotificationFocus({ notificationFocus: { view: "cameras", params: { cameraId: "4" } } }, "cameras")).toEqual({});
    expect(readNotificationFocus(null, "tickets")).toBeNull();
    expect(readNotificationFocus("state", "tickets")).toBeNull();
  });

  it("clears the item and keeps the rest of the navigation state", () => {
    const state = { returnTo: "/enterprise/reports", ...notificationFocusState({ view: "tickets", params: { requestId: "request-42" } }) };
    expect(withoutNotificationFocus(state)).toEqual({ returnTo: "/enterprise/reports" });
    expect(withoutNotificationFocus(notificationFocusState({ view: "cameras", params: {} }))).toBeNull();
    expect(withoutNotificationFocus(undefined)).toBeNull();
  });
});

describe("opening a notification's item once", () => {
  it("tries on each render until the item opens, then never again for that navigation", () => {
    const start = focusAttempt(null, "entry-1", 1_000);
    expect(start).toMatchObject({ first: true, tryOpen: true });
    expect(focusSettles(start.attempt, false, 1_500)).toBe(false);
    const retry = focusAttempt(start.attempt, "entry-1", 2_000);
    expect(retry).toMatchObject({ first: false, tryOpen: true });
    expect(focusSettles(retry.attempt, true, 2_000)).toBe(true);
    retry.attempt.settled = true;
    // The clearing navigation has not landed yet: the closed item must not reopen.
    expect(focusAttempt(retry.attempt, "entry-1", 2_100)).toMatchObject({ first: false, tryOpen: false });
    // A new notification click is a new navigation entry and opens its item.
    expect(focusAttempt(retry.attempt, "entry-2", 3_000)).toMatchObject({ first: true, tryOpen: true });
  });

  it("gives up when the item has not appeared in time", () => {
    const { attempt } = focusAttempt(null, "entry-1", 0);
    expect(focusSettles(attempt, false, FOCUS_WINDOW_MS)).toBe(false);
    expect(focusSettles(attempt, false, FOCUS_WINDOW_MS + 1)).toBe(true);
  });
});

describe("notificationText", () => {
  it("joins a title and message without doubling punctuation", () => {
    expect(notificationText("IT replied to your request REQ-0042.", "IT replied about Camera feed freezes.")).toBe("IT replied to your request REQ-0042. IT replied about Camera feed freezes.");
    expect(notificationText("Monthly report reminder", "Please send your October 2026 monthly report.")).toBe("Monthly report reminder: Please send your October 2026 monthly report.");
    expect(notificationText("Email change request approved.", "")).toBe("Email change request approved.");
  });
});

describe("reportingPeriodIn", () => {
  it("finds the first month written out in full", () => {
    expect(reportingPeriodIn("Please send your October 2026 monthly report. It was due November 10, 2026.")).toBe("October 2026");
    expect(reportingPeriodIn("REP-1 was submitted for July 2026.")).toBe("July 2026");
    expect(reportingPeriodIn("Due Nov 10, 2026")).toBeNull();
  });
});
