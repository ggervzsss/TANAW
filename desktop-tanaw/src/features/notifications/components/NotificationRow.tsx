import { AlertCircle, AlertTriangle, CheckCircle, ChevronRight, Info } from "lucide-react";
import type { EnterpriseNotification } from "../../../types/enterprise";
import { notificationTargetLabel } from "../model/notification-target";

type NotificationRowProps = {
  notification: EnterpriseNotification;
  onOpen: (notification: EnterpriseNotification) => void;
  /** The topbar menu's tighter row; the Notifications page uses the roomier one. */
  compact?: boolean;
  /** False where the row cannot go anywhere new, such as a notification the page itself holds. */
  showDestination?: boolean;
};

/**
 * One notification as a single button: its tone, message and time, and where it opens. Choosing
 * it marks it read and opens the page and item it is about (see `notificationTarget`).
 */
export function NotificationRow({ notification, onOpen, compact = false, showDestination = true }: NotificationRowProps) {
  const destination = showDestination ? notificationTargetLabel(notification.target) : null;
  return (
    <button
      type="button"
      data-notification-navigation={notification.target.view}
      onClick={() => onOpen(notification)}
      className={`group flex w-full items-start text-left transition-colors duration-150 ease-tanaw-out hover:bg-(--tanaw-control-hover) focus-visible:bg-(--tanaw-control-hover) focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-(--tanaw-focus-ring) active:bg-(--tanaw-interactive-pressed-bg) ${
        compact ? "gap-3 px-4 py-3.5" : "gap-4 px-5 py-4"
      } ${notification.read ? "" : "bg-(--tanaw-selected-bg)/60"}`}
    >
      <span
        aria-hidden="true"
        className={`flex shrink-0 items-center justify-center ${compact ? "mt-0.5 h-8 w-8 rounded-tanaw-sm" : "h-10 w-10 rounded-tanaw-md"} ${notificationToneClassName(notification.type)}`}
      >
        <NotificationIcon type={notification.type} size={compact ? 16 : 17} />
      </span>
      <span className="min-w-0 flex-1">
        <span className={`block text-sm ${compact ? "leading-snug" : "leading-relaxed"} ${notification.read ? "font-medium text-(--tanaw-text-secondary)" : "font-semibold text-(--tanaw-text)"}`}>
          {notification.message}
        </span>
        <span className="mt-1.5 flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
          <span className="text-xs text-(--tanaw-text-muted) tabular-nums">{notification.time}</span>
          {destination && (
            <span className="ml-auto inline-flex items-center gap-0.5 text-[0.8125rem] font-semibold text-(--tanaw-accent-ink)">
              {destination}
              <ChevronRight size={15} aria-hidden="true" className="transition-transform duration-150 ease-tanaw-out group-hover:translate-x-0.5 motion-reduce:transition-none" />
            </span>
          )}
        </span>
      </span>
      {/* The dot keeps its column when read, so every row's "Open" lines up. */}
      <span aria-hidden="true" className={`shrink-0 rounded-full bg-(--tanaw-accent-ink) ${compact ? "mt-1.5 h-2 w-2" : "mt-2 h-2.5 w-2.5"} ${notification.read ? "invisible" : ""}`} />
      {!notification.read && <span className="sr-only">Unread</span>}
    </button>
  );
}

function NotificationIcon({ type, size }: { type: EnterpriseNotification["type"]; size: number }) {
  if (type === "critical") return <AlertTriangle size={size} />;
  if (type === "warning") return <AlertCircle size={size} />;
  if (type === "success") return <CheckCircle size={size} />;
  return <Info size={size} />;
}

function notificationToneClassName(type: EnterpriseNotification["type"]) {
  if (type === "critical") return "bg-(--tanaw-danger-bg) text-(--tanaw-danger-text)";
  if (type === "warning") return "bg-(--tanaw-warning-bg) text-(--tanaw-warning-text)";
  if (type === "success") return "bg-(--tanaw-success-bg) text-(--tanaw-success-text)";
  return "bg-(--tanaw-info-bg) text-(--tanaw-info-text)";
}
