import type { BackendNotification } from "../services/notifications";
import type { NotificationTarget } from "../../../types/enterprise";

/**
 * Where each notification opens.
 *
 * | Notification (backend type, source)                         | Opens                                              |
 * | ----------------------------------------------------------- | -------------------------------------------------- |
 * | Request Update (`request`): IT replied, changed, reopened   | Settings › Requests with that request open         |
 * | Account Email / Enterprise Profile Change Request           | Settings › Profile Information                     |
 * | Password or security notices                                | Settings › Password & Security                     |
 * | Monthly report reminder (month in `targetPeriod` or text)   | Reports History with that month's form open        |
 * | Other staff follow-ups, without a month                     | Reports › Create Reports                           |
 * | A submitted report (`enterprise.report`)                    | Reports › Reports History with that report open    |
 * | Camera notices (`camera…`, counting, gateway, thresholds)   | Camera Setup with that camera selected             |
 * | IT Notice                                                   | Settings › Requests, to answer IT                  |
 * | Anything else                                               | The Notifications page                             |
 *
 * Report alerts this computer raises itself use `reportNotificationTarget`.
 */
export function notificationTarget(notification: Pick<BackendNotification, "type" | "sourceType" | "sourceId" | "title" | "message" | "targetId" | "targetPeriod">): NotificationTarget {
  // A notification from an older or newer server may lack a field; it still opens somewhere.
  const type = String(notification.type ?? "").trim().toLowerCase();
  const source = String(notification.sourceType ?? "").trim().toLowerCase();
  const sourceId = notification.sourceId ? String(notification.sourceId).trim() || undefined : undefined;
  const targetId = notification.targetId ? String(notification.targetId).trim() || undefined : undefined;
  const text = `${type} ${source} ${notification.title ?? ""}`.toLowerCase();

  if (source === "request" || type === "request update" || type === "request" || text.includes("support") || text.includes("ticket")) {
    return { view: "tickets", params: source === "request" && sourceId ? { requestId: sourceId } : {} };
  }
  if (source.startsWith("account.profile") || source.startsWith("enterprise.profile") || text.includes("profile") || text.includes("email change")) {
    return { view: "profile", params: {} };
  }
  if (text.includes("password") || text.includes("security")) {
    return { view: "security", params: {} };
  }
  if (source === "enterprise.report") {
    const reportId = targetId ?? sourceId;
    return { view: "reports", params: reportId ? { tab: "history", reportId } : { tab: "history" } };
  }
  if (source.startsWith("camera") || /\b(camera|cameras|gateway|threshold|counting)\b/.test(text)) {
    const cameraId = source.startsWith("camera") ? cameraIdFrom(sourceId) : undefined;
    return { view: "cameras", params: cameraId === undefined ? {} : { cameraId } };
  }
  if (source === "reports" || type === "staff follow-up" || text.includes("report")) {
    // A reminder opens that month's report form, where Submit Form sends it.
    const period = reportingPeriodIn(notification.targetPeriod ?? "") ?? reportingPeriodIn(`${notification.title ?? ""} ${notification.message ?? ""}`);
    return { view: "reports", params: period ? { tab: "history", period } : { tab: "create" } };
  }
  if (type === "it notice") {
    return { view: "tickets", params: {} };
  }
  if (text.includes("sync")) {
    return { view: "cameras", params: {} };
  }
  return NOTIFICATIONS_PAGE;
}

/** The Notifications page, where a notification TANAW cannot place opens. */
export const NOTIFICATIONS_PAGE: NotificationTarget = { view: "notifications", params: {} };

/**
 * Report alerts this computer raises from its own report history: a month still to send opens in
 * Create Reports; a sent report opens in Reports History with its form previewed.
 */
export function reportNotificationTarget(report: { id: string; period?: string; date: string }, kind: "send" | "sent"): NotificationTarget {
  if (kind === "sent") return { view: "reports", params: { tab: "history", reportId: report.id } };
  const period = report.period ?? reportingPeriodIn(report.date) ?? undefined;
  return { view: "reports", params: period ? { tab: "create", period } : { tab: "create" } };
}

/** The words on a notification's "Open" affordance, naming where it goes. */
export function notificationTargetLabel(target: NotificationTarget): string {
  switch (target.view) {
    case "reports":
      if (target.params.tab === "history") return target.params.reportId ? "View report" : target.params.period ? `Open ${target.params.period} report` : "Open Reports History";
      return target.params.period ? `Open ${target.params.period} report` : "Open Create Reports";
    case "cameras":
      return target.params.cameraId === undefined ? "Open Camera Setup" : "Open camera";
    case "tickets":
      return target.params.requestId ? "Open request" : "Open Requests";
    case "profile":
      return "Open profile";
    case "security":
      return "Open Password & Security";
    case "dashboard":
      return "Open Dashboard";
    case "notifications":
      return "View in Notifications";
  }
}

const MONTHS = "January|February|March|April|May|June|July|August|September|October|November|December";
const PERIOD_PATTERN = new RegExp(`\\b(${MONTHS})\\s+(\\d{4})\\b`);

/** The first reporting month written out in full, such as "October 2026", or null. */
export function reportingPeriodIn(text: string): string | null {
  const match = PERIOD_PATTERN.exec(text);
  return match ? `${match[1]} ${match[2]}` : null;
}

/** A camera's number from a source id such as "3" or "CAM-003". */
function cameraIdFrom(sourceId: string | undefined): number | undefined {
  const match = sourceId ? /(\d+)$/.exec(sourceId) : null;
  if (!match) return undefined;
  const id = Number(match[1]);
  return Number.isSafeInteger(id) && id > 0 ? id : undefined;
}

// Opening the item ------------------------------------------------------------------------------

/**
 * The shell carries a notification's item to its page in the navigation state, the way other
 * screens already hand Requests a prepared draft; the page selects the item once and clears it.
 */
const FOCUS_KEY = "notificationFocus";

type FocusableView = "reports" | "cameras" | "tickets";
export type NotificationFocus<V extends FocusableView> = Extract<NotificationTarget, { view: V }>["params"];

/** The navigation state that asks a page to open a notification's item, or null for a page alone. */
export function notificationFocusState(target: NotificationTarget): Record<string, unknown> | null {
  if (target.view !== "reports" && target.view !== "cameras" && target.view !== "tickets") return null;
  return { [FOCUS_KEY]: target };
}

/** The item a notification asked `view` to open, when the navigation state carries one for it. */
export function readNotificationFocus<V extends FocusableView>(state: unknown, view: V): NotificationFocus<V> | null {
  const target = parseNotificationFocus(state);
  return target?.view === view ? (target.params as NotificationFocus<V>) : null;
}

/** The target in a navigation state, rebuilt field by field: history state can hold anything. */
function parseNotificationFocus(state: unknown): NotificationTarget | null {
  if (!isRecord(state)) return null;
  const focus = state[FOCUS_KEY];
  if (!isRecord(focus) || !isRecord(focus.params)) return null;
  const params = focus.params;
  if (focus.view === "reports") {
    if (params.tab === "create") return { view: "reports", params: typeof params.period === "string" ? { tab: "create", period: params.period } : { tab: "create" } };
    if (params.tab === "history") {
      return {
        view: "reports",
        params: {
          tab: "history",
          ...(typeof params.reportId === "string" ? { reportId: params.reportId } : {}),
          ...(typeof params.period === "string" ? { period: params.period } : {}),
        },
      };
    }
    return null;
  }
  if (focus.view === "cameras") {
    return { view: "cameras", params: typeof params.cameraId === "number" && Number.isSafeInteger(params.cameraId) ? { cameraId: params.cameraId } : {} };
  }
  if (focus.view === "tickets") {
    return { view: "tickets", params: typeof params.requestId === "string" && params.requestId ? { requestId: params.requestId } : {} };
  }
  return null;
}

/** One request to open an item, by the navigation entry that carried it. */
export type FocusAttempt = { key: string; startedAt: number; settled: boolean };

/** How long a page keeps looking for a notification's item while its data loads. */
export const FOCUS_WINDOW_MS = 10_000;

/**
 * Where a page stands with the request carried by navigation entry `key`: whether this is the
 * first try (for steps that happen once, such as choosing a tab) and whether to try at all. A
 * request that was opened or gave up is never tried again, even while the navigation that clears
 * it is still landing, so a closed item does not reopen.
 */
export function focusAttempt(previous: FocusAttempt | null, key: string, now: number): { attempt: FocusAttempt; first: boolean; tryOpen: boolean } {
  const first = previous?.key !== key;
  const attempt = first || !previous ? { key, startedAt: now, settled: false } : previous;
  return { attempt, first, tryOpen: !attempt.settled };
}

/** Whether the request is finished: its item opened, or it did not appear in time (it gave up). */
export function focusSettles(attempt: FocusAttempt, opened: boolean, now: number) {
  return opened || now - attempt.startedAt > FOCUS_WINDOW_MS;
}

/** The navigation state without a notification's item, so Back and reload don't reopen it. */
export function withoutNotificationFocus(state: unknown): Record<string, unknown> | null {
  if (!isRecord(state)) return null;
  const rest = { ...state };
  delete rest[FOCUS_KEY];
  return Object.keys(rest).length > 0 ? rest : null;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
