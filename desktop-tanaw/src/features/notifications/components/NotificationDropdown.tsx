import { Bell, Inbox } from "lucide-react";
import { useRef } from "react";
import { RollingNumber, useCountBump } from "../../../ui-kit";
import type { EnterpriseNotification } from "../../../types/enterprise";
import { NotificationRow } from "./NotificationRow";

type NotificationDropdownProps = {
  isOpen: boolean;
  notifications: EnterpriseNotification[];
  unreadCount: number;
  onToggleOpen: () => void;
  onMarkAllRead: () => void;
  onSelectNotification: (notification: EnterpriseNotification) => void;
  onViewAll: () => void;
  triggerVariant?: "default" | "topbar" | "topbar-dark";
};

export function NotificationDropdown({ isOpen, notifications, unreadCount, onToggleOpen, onMarkAllRead, onSelectNotification, onViewAll, triggerVariant = "default" }: NotificationDropdownProps) {
  const countLabel = unreadCount > 99 ? "99+" : String(unreadCount);
  // A new arrival bumps the badge once and rolls its count, so it is seen from across the window.
  const badgeRef = useRef<HTMLSpanElement>(null);
  useCountBump(badgeRef, unreadCount);
  const triggerClassName =
    triggerVariant === "topbar-dark"
      ? "tanaw-topbar-compact-control relative flex h-11 w-11 items-center justify-center rounded-full border border-emerald-100/14 bg-black/18 text-white/88 shadow-sm backdrop-blur-md transition-[background-color,border-color,color,box-shadow,transform] duration-200 hover:-translate-y-0.5 hover:border-emerald-100/24 hover:bg-emerald-200/9 hover:shadow-[0_10px_24px_rgba(0,0,0,0.4)] active:translate-y-0"
      : triggerVariant === "topbar"
        ? "tanaw-topbar-compact-control relative flex h-11 w-11 items-center justify-center rounded-full border border-emerald-100/28 bg-white/8 text-white shadow-sm backdrop-blur-md transition-[background-color,border-color,color,box-shadow,transform] duration-200 hover:-translate-y-0.5 hover:bg-white/15 hover:shadow-[0_10px_24px_rgba(3,38,16,0.34)] active:translate-y-0"
        : `relative rounded-full p-2.5 transition-colors ${isOpen ? "bg-gray-100 text-tanaw-ledger" : "border border-gray-100 bg-white text-gray-500 shadow-sm hover:bg-gray-50"}`;

  return (
    <div className={triggerVariant === "default" ? "relative" : "sm:relative"}>
      <button onClick={onToggleOpen} className={triggerClassName} aria-label="Notifications" aria-expanded={isOpen}>
        <Bell size={18} />
        {unreadCount > 0 && (
          <span
            ref={badgeRef}
            className={`bg-tanaw-red absolute flex min-h-5 min-w-5 items-center justify-center rounded-full border-2 px-1 text-[10px] leading-none font-black text-white shadow-sm ${
              triggerVariant === "topbar" || triggerVariant === "topbar-dark" ? "border-tanaw-green -top-1 -right-1" : "-top-1 -right-1 border-white"
            }`}
          >
            <RollingNumber value={countLabel} />
          </span>
        )}
      </button>

      {isOpen && (
        <div className="enterprise-notification-menu animate-in slide-in-from-top-2 absolute top-full right-0 z-1003 mt-4 flex max-h-136 w-[min(26rem,calc(100vw-2rem))] flex-col overflow-hidden rounded-tanaw-lg border border-(--tanaw-border-soft) bg-(--tanaw-surface) shadow-tanaw-raised duration-200">
          <div className="enterprise-notification-menu__header flex shrink-0 items-center justify-between gap-3 border-b border-(--tanaw-border-soft) px-4 py-3">
            <h3 className="flex items-center gap-2 text-[0.9375rem] font-semibold text-(--tanaw-text)">
              Notifications
              {unreadCount > 0 && <span className="rounded-full bg-(--tanaw-danger-bg) px-2 py-0.5 text-xs font-semibold text-(--tanaw-danger-text) tabular-nums">{countLabel} unread</span>}
            </h3>
            <button
              type="button"
              disabled={unreadCount === 0}
              onClick={onMarkAllRead}
              className="rounded-tanaw-sm px-2 py-1 text-[0.8125rem] font-semibold text-(--tanaw-accent-ink) transition-colors hover:bg-(--tanaw-control-hover) focus-visible:outline-2 focus-visible:outline-(--tanaw-focus-ring) disabled:cursor-not-allowed disabled:text-(--tanaw-text-muted) disabled:hover:bg-transparent"
            >
              Mark all read
            </button>
          </div>

          {notifications.length > 0 ? (
            <ul aria-label="Recent notifications" className="enterprise-notification-menu__body tanaw-stagger flex-1 divide-y divide-(--tanaw-border-soft) overflow-y-auto overscroll-contain">
              {notifications.map((notification) => (
                <li key={notification.id}>
                  <NotificationRow compact notification={notification} onOpen={onSelectNotification} />
                </li>
              ))}
            </ul>
          ) : (
            <div className="enterprise-notification-menu__body flex min-h-52 flex-1 flex-col items-center justify-center px-6 py-10 text-center">
              <div className="flex h-12 w-12 items-center justify-center rounded-tanaw-lg bg-(--tanaw-selected-bg) text-(--tanaw-accent-ink)">
                <Inbox size={20} aria-hidden="true" />
              </div>
              <p className="mt-4 text-sm font-semibold text-(--tanaw-text)">No notifications</p>
              <p className="mt-1 max-w-68 text-[0.8125rem] leading-relaxed text-(--tanaw-text-muted)">Report, request and account updates will appear here. Choose one to open what it is about.</p>
            </div>
          )}
          <div className="enterprise-notification-menu__footer shrink-0 border-t border-(--tanaw-border-soft) p-1.5 text-center">
            <button
              type="button"
              onClick={onViewAll}
              className="w-full rounded-tanaw-sm px-3 py-2 text-[0.8125rem] font-semibold text-(--tanaw-text-secondary) transition-colors hover:bg-(--tanaw-control-hover) hover:text-(--tanaw-accent-ink) focus-visible:outline-2 focus-visible:outline-(--tanaw-focus-ring)"
            >
              View all notifications
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
