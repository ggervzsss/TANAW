import type { BackendNotification } from "../services/notifications";
import type { EnterpriseNotification, ReportRecord } from "../../../types/enterprise";
import { formatPhilippineDateTime, type SystemTimeFormat } from "../../../utils/date-time";
import { notificationTarget, reportNotificationTarget } from "./notification-target";
import { isUploadRejected } from "../../reports/model/report-lifecycle";
import { wasReceivedByTanaw } from "../../reports/model/report-status";

export function buildEnterpriseNotifications(reportsHistory: ReportRecord[], readNotificationIds: Set<number>, backendNotifications: BackendNotification[], timeFormat: SystemTimeFormat) {
  const persistedNotifications = backendNotifications.map((notification) => backendNotificationToEnterpriseNotification(notification, readNotificationIds, timeFormat));
  return [...persistedNotifications, ...reportsHistory.flatMap((report) => buildReportNotifications(report, timeFormat))]
    .sort((left, right) => getNotificationSortValue(right) - getNotificationSortValue(left))
    .map((notification) => ({
      ...notification,
      read: notification.read || readNotificationIds.has(notification.id),
    }));
}

function backendNotificationToEnterpriseNotification(notification: BackendNotification, readNotificationIds: Set<number>, timeFormat: SystemTimeFormat): EnterpriseNotification {
  const id = stableNotificationId(`backend-notification:${notification.id}`);
  return {
    id,
    backendId: notification.id,
    type: notificationTypeFromSeverity(notification.severity),
    message: notificationText(notification.title, notification.message),
    time: formatNotificationDate(notification.createdAt, timeFormat),
    sortTime: toTimestamp(notification.createdAt),
    read: Boolean(notification.readAt) || readNotificationIds.has(id),
    target: notificationTarget(notification),
  };
}

function buildReportNotifications(report: ReportRecord, timeFormat: SystemTimeFormat): EnterpriseNotification[] {
  const notifications: EnterpriseNotification[] = [];
  const deadline = getReportDeadline(report);
  const isSubmitted = ["Submitted", "Consolidated"].includes(report.status);

  if (deadline && !isSubmitted) {
    const deadlineDate = Date.parse(deadline);
    if (Number.isFinite(deadlineDate)) {
      const daysUntilDeadline = Math.ceil((deadlineDate - Date.now()) / 86_400_000);
      if (daysUntilDeadline < 0) {
        notifications.push(createReportNotification(report, "critical", `${report.id} is overdue for ${formatNotificationDate(deadline, timeFormat)}.`, timeFormat, "send", deadline));
      } else if (daysUntilDeadline <= 3) {
        notifications.push(
          createReportNotification(
            report,
            "warning",
            `${report.id} is due ${daysUntilDeadline === 0 ? "today" : `in ${daysUntilDeadline} day${daysUntilDeadline === 1 ? "" : "s"}`}.`,
            timeFormat,
            "send",
            deadline,
          ),
        );
      }
    }
  }

  if (report.status === "Draft") {
    notifications.push(createReportNotification(report, "warning", `${report.id} is still a draft for ${report.period ?? report.date}.`, timeFormat, "send", getLatestAuditTime(report)));
  }

  // "Submitted" only once TANAW has the report: a report saved on this computer is still waiting
  // to send, and one TANAW refused was never received.
  if (report.status === "Submitted") {
    const period = report.period ?? report.date;
    const time = getLatestAuditTime(report);
    if (isUploadRejected(report)) {
      notifications.push(createReportNotification(report, "warning", `TANAW did not accept ${report.id} for ${period}. Open it to see why and send a corrected report.`, timeFormat, "sent", time, "rejected"));
    } else if (wasReceivedByTanaw(report)) {
      notifications.push(createReportNotification(report, "success", `${report.id} was submitted for ${period}.`, timeFormat, "sent", time));
    } else {
      notifications.push(createReportNotification(report, "info", `${report.id} for ${period} is saved on this computer and waiting to send. TANAW sends it when the connection is back.`, timeFormat, "sent", time, "waiting"));
    }
  }

  return notifications;
}

/**
 * `kind`: "send" when the month still has to be sent, "sent" once its report is made.
 * `stage` keeps a waiting or refused upload's notification apart from the later "submitted" one,
 * so reading one does not mark the next as read.
 */
function createReportNotification(report: ReportRecord, type: EnterpriseNotification["type"], message: string, timeFormat: SystemTimeFormat, kind: "send" | "sent", timeSource?: string, stage?: "waiting" | "rejected"): EnterpriseNotification {
  const source = `report:${report.id}:${report.status}${stage ? `:${stage}` : ""}:${timeSource ?? report.date}`;
  return {
    id: stableNotificationId(source),
    type,
    message,
    time: formatNotificationDate(timeSource ?? report.date, timeFormat),
    sortTime: toTimestamp(timeSource ?? report.date),
    read: false,
    target: reportNotificationTarget(report, kind),
  };
}

/** The title and message as one line: "IT replied to your request REQ-0042. IT replied about …". */
export function notificationText(title: string, message: string) {
  const heading = String(title ?? "").trim();
  const body = String(message ?? "").trim();
  if (!body) return heading;
  if (!heading) return body;
  return /[.!?]$/.test(heading) ? `${heading} ${body}` : `${heading}: ${body}`;
}

function notificationTypeFromSeverity(severity: BackendNotification["severity"]) {
  if (severity === "Critical") return "critical";
  if (severity === "Warning") return "warning";
  if (severity === "Success") return "success";
  return "info";
}

function getReportDeadline(report: ReportRecord) {
  return report.submissionDeadline ?? report.deadline ?? report.dueDate ?? null;
}

function getLatestAuditTime(report: ReportRecord) {
  const auditTrail = report.auditTrail ?? [];
  return auditTrail.length > 0 ? auditTrail[auditTrail.length - 1].time : report.date;
}

function getNotificationSortValue(notification: EnterpriseNotification) {
  return notification.sortTime ?? notification.id;
}

function formatNotificationDate(value: string, timeFormat: SystemTimeFormat) {
  return formatPhilippineDateTime(value, timeFormat);
}

function toTimestamp(value: string) {
  const timestamp = Date.parse(value);
  return Number.isFinite(timestamp) ? timestamp : 0;
}

function stableNotificationId(value: string) {
  let hash = 0;
  for (let index = 0; index < value.length; index += 1) {
    hash = (hash << 5) - hash + value.charCodeAt(index);
    hash |= 0;
  }
  return Math.abs(hash);
}

export function upsertBackendNotification(notifications: BackendNotification[], nextNotification: BackendNotification) {
  if (notifications.some((notification) => notification.id === nextNotification.id)) {
    return notifications.map((notification) => (notification.id === nextNotification.id ? nextNotification : notification));
  }
  return [nextNotification, ...notifications].slice(0, 100);
}

export function readStoredNotificationIds(key: string) {
  if (typeof window === "undefined") return new Set<number>();

  try {
    const stored = window.localStorage.getItem(key);
    const parsed = stored ? (JSON.parse(stored) as unknown) : [];
    return new Set(Array.isArray(parsed) ? parsed.filter((item): item is number => typeof item === "number") : []);
  } catch {
    return new Set<number>();
  }
}

export function writeStoredNotificationIds(key: string, ids: Set<number>) {
  if (typeof window === "undefined") return;
  window.localStorage.setItem(key, JSON.stringify(Array.from(ids).slice(-500)));
}
