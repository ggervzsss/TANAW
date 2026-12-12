import { TriangleAlert, X } from "lucide-react";
import { AnimatePresence } from "motion/react";
import { useId, useRef, useState, type ReactNode } from "react";
import { useAlerts } from "@/shared/hooks/useAlerts";
import { Dialog, FloatingPanel, cn } from "@/shared/ui-kit";
import { useDialogFocus } from "@/shared/ui-kit/lib/focus-trap";
import { useIsPhone } from "@/shared/ui-kit/lib/media";
import { alertCountLabel } from "../model/liveAlerts";
import { LiveAlertList } from "./LiveAlertList";

/**
 * The topbar alert icon: a warning triangle with the number of live alerts. It opens a dialog
 * listing them. For the Admin it replaces the notification bell.
 */
export function AlertsButton({ dashboardPath, className }: { dashboardPath: string | null; className?: string }) {
  const { alerts, isLoading } = useAlerts();
  const [open, setOpen] = useState(false);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const isPhone = useIsPhone();
  const count = alerts.length;
  const camera = alerts.some((alert) => alert.type === "Camera Not Counting");
  const description = isLoading ? "Checking for alerts." : `${alertCountLabel(count)}. Alerts end by themselves when the problem clears.`;
  const list = <LiveAlertList alerts={alerts} dashboardPath={dashboardPath} onNavigate={() => setOpen(false)} />;
  return (
    <>
      <button
        ref={buttonRef}
        type="button"
        aria-label={`Alerts: ${alertCountLabel(count)}`}
        aria-haspopup="dialog"
        onClick={() => setOpen(true)}
        className={cn("relative flex h-11 w-11 items-center justify-center rounded-full border shadow-sm backdrop-blur-md transition hover:-translate-y-0.5 motion-reduce:hover:translate-y-0 hover:shadow-lg", className)}
      >
        <TriangleAlert size={18} aria-hidden="true" />
        {count > 0 && (
          <span
            aria-hidden="true"
            data-alert-count={count}
            className={cn("absolute -top-1 -right-1 inline-flex min-w-5 items-center justify-center rounded-full px-1 text-(length:--tanaw-fs-caption,0.8125rem) leading-5 font-bold text-white", camera ? "bg-(--tanaw-danger)" : "bg-(--tanaw-warn-ink)")}
          >
            {count > 99 ? "99+" : count}
          </span>
        )}
      </button>
      <AnimatePresence>
        {open &&
          (isPhone ? (
            <PhoneAlertsPanel key="phone" origin={() => buttonRef.current} description={description} onClose={() => setOpen(false)}>
              {list}
            </PhoneAlertsPanel>
          ) : (
            <Dialog key="dialog" title="Alerts" description={description} onClose={() => setOpen(false)} size="md">
              {list}
            </Dialog>
          ))}
      </AnimatePresence>
    </>
  );
}

/**
 * On phones the alerts open in a pane of glass that grows out of the alert icon, under the topbar,
 * and goes back into it on close (FloatingPanel), rather than a sheet rising from the foot of the
 * screen. It is still a dialog: named by its heading, focus kept inside, Escape or a press outside
 * closes it, and focus returns to the icon.
 */
function PhoneAlertsPanel({ origin, description, onClose, children }: { origin: () => Element | null; description: string; onClose: () => void; children: ReactNode }) {
  const panelRef = useRef<HTMLDivElement>(null);
  const titleId = useId();
  const descriptionId = useId();
  useDialogFocus(panelRef, onClose);
  return (
    <FloatingPanel origin={origin} onDismiss={onClose} panelRef={panelRef} role="dialog" aria-modal="true" aria-labelledby={titleId} aria-describedby={descriptionId} tabIndex={-1}>
      <header className="flex shrink-0 items-start justify-between gap-3 border-b border-(--tanaw-border-soft) px-4 pt-3.5 pb-3">
        <div className="min-w-0">
          <h2 id={titleId} className="font-display text-(length:--tanaw-fs-heading) leading-tight font-bold tracking-[-0.015em] text-(--tanaw-text)">
            Alerts
          </h2>
          <p id={descriptionId} className="mt-1.5 text-(length:--tanaw-fs-sub) leading-normal text-(--tanaw-text-muted)">
            {description}
          </p>
        </div>
        <button
          type="button"
          aria-label="Close dialog"
          onClick={onClose}
          className="-mt-1 -mr-1.5 flex size-11 shrink-0 items-center justify-center rounded-full bg-(--tanaw-control-bg) text-(--tanaw-text-muted) transition-[background-color,color,scale] duration-200 ease-tanaw-out hover:bg-(--tanaw-control-bg-hover) hover:text-(--tanaw-text) focus-visible:outline-2 focus-visible:outline-(--tanaw-focus-ring) active:scale-90 motion-reduce:transition-none"
        >
          <X size={20} aria-hidden="true" />
        </button>
      </header>
      <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 pb-1">{children}</div>
    </FloatingPanel>
  );
}
