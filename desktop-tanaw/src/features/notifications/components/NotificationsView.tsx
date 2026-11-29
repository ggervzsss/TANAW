import { CheckCheck, Inbox } from "lucide-react";
import { Button } from "../../../ui-kit";
import type { EnterpriseNotification } from "../../../types/enterprise";
import { NotificationRow } from "./NotificationRow";

type NotificationsViewProps = {
  notifications: EnterpriseNotification[];
  unreadCount: number;
  onMarkAllRead: () => void;
  onSelectNotification: (notification: EnterpriseNotification) => void;
};

export function NotificationsView({ notifications, unreadCount, onMarkAllRead, onSelectNotification }: NotificationsViewProps) {
  return (
    <div className="animate-in fade-in mx-auto w-full max-w-290 space-y-6 pt-1 font-sans">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h2 className="font-display text-2xl leading-tight font-bold text-(--tanaw-text)">Notifications</h2>
          <p className="mt-1.5 max-w-2xl text-sm leading-relaxed text-(--tanaw-text-secondary)">
            Report, request, account and camera updates for this enterprise. Choose one to open the report, request or setting it is about.
          </p>
        </div>
        <div className="flex items-center gap-3">
          <span role="status" className="text-[0.8125rem] text-(--tanaw-text-muted) tabular-nums">
            {unreadCount === 0 ? "All caught up" : `${unreadCount} unread`}
          </span>
          <Button variant="secondary" size="sm" disabled={unreadCount === 0} onClick={onMarkAllRead} leadingIcon={<CheckCheck size={15} aria-hidden="true" />}>
            Mark all read
          </Button>
        </div>
      </div>

      {notifications.length > 0 ? (
        <ul aria-label="All notifications" className="tanaw-stagger divide-y divide-(--tanaw-border-soft) border-y border-(--tanaw-border-soft)">
          {notifications.map((notification) => (
            <li key={notification.id}>
              {/* Here, a notification TANAW cannot place only marks itself read. */}
              <NotificationRow notification={notification} onOpen={onSelectNotification} showDestination={notification.target.view !== "notifications"} />
            </li>
          ))}
        </ul>
      ) : (
        <div className="flex min-h-80 flex-col items-center justify-center border-y border-(--tanaw-border-soft) px-6 py-14 text-center">
          <div className="flex h-12 w-12 items-center justify-center rounded-tanaw-lg bg-(--tanaw-selected-bg) text-(--tanaw-accent-ink)">
            <Inbox size={22} aria-hidden="true" />
          </div>
          <p className="mt-4 text-sm font-semibold text-(--tanaw-text)">No notifications</p>
          <p className="mt-1 max-w-80 text-[0.8125rem] leading-relaxed text-(--tanaw-text-muted)">Account, security, report, and monitoring updates will appear here when TANAW records matching activity.</p>
        </div>
      )}
    </div>
  );
}
