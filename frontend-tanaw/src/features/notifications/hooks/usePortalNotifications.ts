import { useCallback, useMemo, useState } from "react";
import { itEnterprisePath, routes } from "@/app/routers/routes";
import { monthKey, parseReportingPeriod } from "@/features/reports/model/reportingMonth";
import { useAuthStore } from "@/app/store/authStore";
import { useOperationalNotifications } from "@/app/hooks/useOperationalSync";
import { updateUserNotificationRead, type BackendNotification, type BackendNotificationSeverity } from "@/shared/services/operationalSync";
import type { UserRole } from "@/shared/types/role.types";
import { isStaffReportSubmissionNotification } from "@/shared/utils/notificationRules";
import { useSystemDisplayPreferences } from "@/shared/providers/systemDisplayPreferences";
import { formatPhilippineDateTime, type SystemTimeFormat } from "@/shared/utils/dateTime";

export type PortalNotificationTone = "critical" | "warning" | "success" | "info";

export type PortalNotification = {
  id: string;
  backendId?: string;
  title: string;
  message: string;
  time: string;
  source: string;
  statusLabel?: string;
  tone: PortalNotificationTone;
  targetPath?: string;
  read: boolean;
  sortTime: number;
};

type DraftNotification = Omit<PortalNotification, "read"> & { read?: boolean };

const MAX_VISIBLE_NOTIFICATIONS = 18;
const READ_STORAGE_LIMIT = 500;
const EMPTY_BACKEND_NOTIFICATIONS: BackendNotification[] = [];

const viewAllPathByRole: Record<UserRole, string | undefined> = {
  // The Admin has no notification bell; the topbar alert icon replaces it.
  admin: undefined,
  it: routes.it.notifications,
  staff: routes.staff.notifications,
  enterprise: undefined,
};

export function usePortalNotifications(role: UserRole) {
  const { timeFormat } = useSystemDisplayPreferences();
  const authUser = useAuthStore((state) => state.user);
  const backendNotificationsQuery = useOperationalNotifications();

  const storageKey = useMemo(() => `tanaw-notifications-read:${role}:${authUser?.id ?? "anonymous"}`, [authUser?.id, role]);
  const [readState, setReadState] = useState(() => ({
    storageKey,
    ids: readStoredNotificationIds(storageKey),
  }));
  const readIds = readState.storageKey === storageKey ? readState.ids : readStoredNotificationIds(storageKey);

  const backendNotifications = backendNotificationsQuery.data ?? EMPTY_BACKEND_NOTIFICATIONS;

  const drafts = useMemo(() => buildBackendNotifications(backendNotifications, role, timeFormat), [backendNotifications, role, timeFormat]);

  const allNotifications = useMemo(
    () =>
      [...drafts]
        .sort((left, right) => right.sortTime - left.sortTime)
        .map((notification) => ({
          ...notification,
          read: Boolean(notification.read) || readIds.has(notification.id),
        })),
    [drafts, readIds],
  );
  const notifications = useMemo(() => allNotifications.slice(0, MAX_VISIBLE_NOTIFICATIONS), [allNotifications]);

  const persistReadIds = useCallback(
    (nextIds: Set<string>) => {
      const limitedIds = Array.from(nextIds).slice(-READ_STORAGE_LIMIT);
      const limitedSet = new Set(limitedIds);
      setReadState({ storageKey, ids: limitedSet });
      writeStoredNotificationIds(storageKey, limitedIds);
    },
    [storageKey],
  );

  const markAsRead = useCallback(
    (notificationId: string) => {
      const backendId = allNotifications.find((notification) => notification.id === notificationId)?.backendId;
      if (backendId) {
        void updateUserNotificationRead(backendId, true);
      }
      persistReadIds(new Set(readIds).add(notificationId));
    },
    [allNotifications, persistReadIds, readIds],
  );

  const markAllAsRead = useCallback(() => {
    allNotifications
      .filter((notification): notification is PortalNotification & { backendId: string } => Boolean(notification.backendId) && !notification.read)
      .forEach((notification) => {
        void updateUserNotificationRead(notification.backendId, true);
      });
    persistReadIds(new Set([...readIds, ...allNotifications.map((notification) => notification.id)]));
  }, [allNotifications, persistReadIds, readIds]);

  return {
    notifications,
    allNotifications,
    unreadCount: allNotifications.filter((notification) => !notification.read).length,
    isLoading: backendNotificationsQuery.isLoading,
    viewAllPath: viewAllPathByRole[role],
    markAsRead,
    markAllAsRead,
  };
}

function buildBackendNotifications(notifications: BackendNotification[], role: UserRole, timeFormat: SystemTimeFormat): DraftNotification[] {
  return notifications
    .filter((notification) => role !== "staff" || isStaffReportSubmissionNotification(notification))
    .map((notification) => ({
      id: `backend-notification:${notification.id}`,
      backendId: notification.id,
      title: notification.title,
      message: notification.message,
      time: formatTimestamp(notification.createdAt, timeFormat),
      source: notificationSourceLabel(notification, role),
      statusLabel: notificationStatusLabel(notification.severity, role),
      tone: toneFromNotificationSeverity(notification.severity),
      targetPath: getBackendNotificationTargetPath(role, notification),
      read: Boolean(notification.readAt),
      sortTime: toSortTime(notification.createdAt),
    }));
}

function toneFromNotificationSeverity(severity: BackendNotificationSeverity): PortalNotificationTone {
  if (severity === "Critical") return "critical";
  if (severity === "Warning") return "warning";
  if (severity === "Success") return "success";
  return "info";
}

function notificationSourceLabel(notification: BackendNotification, role: UserRole) {
  if (role === "it") {
    if (notification.sourceType === "request") return "Request";
    if (notification.sourceType === "email.delivery") return "Email Problem";
    if (notification.sourceType === "enterprise.offline") return "Desktop App Offline";
    if (notification.sourceType?.startsWith("enterprise.profile")) return "Account Change";
    return notification.type;
  }
  return notification.type;
}

function notificationStatusLabel(severity: BackendNotificationSeverity, role: UserRole) {
  if (role === "it" || role === "admin") {
    if (severity === "Critical") return "Urgent";
    if (severity === "Warning") return "Important";
    if (severity === "Success") return "Completed";
    return undefined;
  }
  return severity;
}

export function getBackendNotificationTargetPath(role: UserRole, notification: BackendNotification) {
  const text = `${notification.type} ${notification.sourceType ?? ""} ${notification.title}`.toLowerCase();
  // The Admin has no bell any more; these links only matter for notifications already stored.
  if (role === "admin") return notification.sourceType === "request" ? requestPath(routes.admin.requests, notification.sourceId) : routes.admin.dashboard;
  if (role === "it") {
    if (notification.sourceType === "email.delivery") return `${routes.it.system}?tab=email`;
    if (notification.sourceType === "request") return requestPath(routes.it.requests, notification.targetId ?? notification.sourceId);
    // An account change opens its request; the target is the request the change opened.
    if (text.includes("enterprise.profile") || text.includes("profile change request")) return requestPath(routes.it.requests, notification.targetId);
    if (notification.sourceType === "enterprise.offline") return notification.targetId ? itEnterprisePath(notification.targetId, "connection") : routes.it.enterprises;
    return text.includes("security") || text.includes("password") || text.includes("startup") ? `${routes.it.system}?tab=activity` : routes.it.requests;
  }
  if (role === "staff") {
    if (notification.sourceType === "enterprise.report") return staffReportPath(notification);
    if (text.includes("consolidated") || text.includes("final report")) return routes.staff.consolidatedReports;
    if (text.includes("report") || text.includes("batch")) return routes.staff.reports;
    if (text.includes("security") || text.includes("password")) return routes.staff.security;
    return routes.staff.notifications;
  }
  return undefined;
}

const PERIOD_IN_TEXT = /\b(January|February|March|April|May|June|July|August|September|October|November|December)\s+(\d{4})\b/;

/**
 * A submitted report opens on Staff Reports in its own month with the report open:
 * `/staff/reports?month=2026-09&report=<intake report id>`. Older notices without a stored month
 * name it in the message ("… for September 2026.").
 */
function staffReportPath(notification: BackendNotification) {
  const reportId = notification.targetId ?? notification.sourceId;
  const period = parseReportingPeriod(notification.targetPeriod) ?? parseReportingPeriod(PERIOD_IN_TEXT.exec(notification.message)?.[0]);
  const params = new URLSearchParams();
  if (period) params.set("month", monthKey(period));
  if (reportId) params.set("report", reportId);
  const query = params.toString();
  return query ? `${routes.staff.reports}?${query}` : routes.staff.reports;
}

/** Requests deep link: `?request=<id>` selects that request. */
function requestPath(base: string, requestId?: string | null) {
  return requestId ? `${base}?${new URLSearchParams({ request: requestId }).toString()}` : base;
}


function toSortTime(value: string) {
  const timestamp = Date.parse(value);
  return Number.isFinite(timestamp) ? timestamp : 0;
}

function formatTimestamp(value: string, timeFormat: SystemTimeFormat) {
  return formatPhilippineDateTime(value, timeFormat);
}

function readStoredNotificationIds(key: string) {
  if (typeof window === "undefined") return new Set<string>();

  try {
    const stored = window.localStorage.getItem(key);
    const parsed = stored ? (JSON.parse(stored) as unknown) : [];
    return new Set(Array.isArray(parsed) ? parsed.filter((item): item is string => typeof item === "string") : []);
  } catch {
    return new Set<string>();
  }
}

function writeStoredNotificationIds(key: string, ids: string[]) {
  if (typeof window === "undefined") return;
  window.localStorage.setItem(key, JSON.stringify(ids));
}
