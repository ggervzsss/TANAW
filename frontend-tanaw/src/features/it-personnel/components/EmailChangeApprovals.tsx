import { ArrowRight, CircleCheck, MailWarning, X } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState, useSyncExternalStore, type FocusEvent, type RefObject } from "react";
import { createPortal } from "react-dom";
import { Badge, Button, cn, easeOut, popIn, useExclusivePopupDismissal } from "@/shared/ui-kit";
import { formatPhilippineDateAndTime } from "@/shared/utils/dateTime";
import { EMAIL_CHANGE_STATE, emailChangeCount, emailChangeSummary, focusAfterResolve, type DateTimeFormats, type EmailChangeCallout } from "../model";
import "../itPersonnel.css";

type Action = "approve" | "decline";

type Props = {
  callouts: EmailChangeCallout[];
  open: boolean;
  /** The request the list opened on, from the mark on that person's row; the first one otherwise. */
  focusAccountId: string | null;
  resolvingAccountId: string | null;
  formats: DateTimeFormats;
  onOpen: () => void;
  onClose: () => void;
  onResolve: (accountId: string, action: Action) => void;
  /** Takes focus when the list closes after its last request, since the Approvals button leaves with it. */
  fallbackFocus: RefObject<HTMLElement | null>;
};

const PHONE_QUERY = "(width < 40rem)";
const subscribePhone = (onChange: () => void) => {
  const media = window.matchMedia(PHONE_QUERY);
  media.addEventListener("change", onChange);
  return () => media.removeEventListener("change", onChange);
};

/** Phones (under 640px), where the list rises from the bottom of the screen instead of hanging from its button. */
function usePhone() {
  return useSyncExternalStore(
    subscribePhone,
    () => window.matchMedia(PHONE_QUERY).matches,
    () => false,
  );
}

/** The entry or button inside the list that takes focus, found by data attributes once React has drawn it. */
function focusInside(panel: HTMLElement | null, selector: string) {
  window.requestAnimationFrame(() => panel?.querySelector<HTMLElement>(selector)?.focus());
}

const rowSelector = (accountId: string) => `[data-email-change="${CSS.escape(accountId)}"]`;

/**
 * Sign-in email changes waiting on IT, kept out of the page's flow: an Approvals button beside Register
 * personnel, with a Seal Gold hairline and an amber count, opens a compact list anchored under it (a
 * bottom panel on phones). Each entry says whose email changes, from which address to which, whether the
 * new address is verified, who asked and when, and offers Approve (when this IT account may approve) and
 * Decline. With nothing waiting the button is not shown.
 */
export function EmailChangeApprovals({ callouts, open, focusAccountId, resolvingAccountId, formats, onOpen, onClose, onResolve, fallbackFocus }: Props) {
  const wrapperRef = useRef<HTMLDivElement | null>(null);
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const panelRef = useRef<HTMLDivElement | null>(null);
  const liveRef = useRef<HTMLParagraphElement | null>(null);
  const returnFocusRef = useRef<HTMLElement | null>(null);
  const resolvedRef = useRef<{ accountId: string; action: Action; index: number } | null>(null);
  const previousResolvingRef = useRef<string | null>(resolvingAccountId);
  const [pendingAction, setPendingAction] = useState<Action | null>(null);
  const panelId = useId();
  const titleId = useId();
  const summaryId = useId();
  const count = callouts.length;
  const phone = usePhone();

  // Focus goes back to what opened the list (the button or a row's mark); with nothing left, to Register personnel.
  const close = useCallback(
    (restoreFocus = false) => {
      onClose();
      if (!restoreFocus) return;
      const opener = returnFocusRef.current;
      window.setTimeout(() => {
        const target = count === 0 ? fallbackFocus.current : opener?.isConnected ? opener : (triggerRef.current ?? fallbackFocus.current);
        target?.focus();
      }, 0);
    },
    [onClose, count, fallbackFocus],
  );
  useExclusivePopupDismissal(open, close, wrapperRef, panelRef);

  // On opening, remember the opener and focus the request asked for (or the first one), so it is read out whole.
  useEffect(() => {
    if (!open) return;
    const active = document.activeElement;
    if (active instanceof HTMLElement && !panelRef.current?.contains(active)) returnFocusRef.current = active;
    const target = focusAccountId ?? callouts[0]?.accountId;
    focusInside(panelRef.current, target ? rowSelector(target) : "[data-approvals-done]");
    // Only a new opening (or a new request to open on) moves focus, not every refresh of the list.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, focusAccountId]);

  // Hanging from its button, the list stops 16px above the bottom of the window and scrolls inside (up to 36rem tall).
  useLayoutEffect(() => {
    if (!open || phone) return undefined;
    const fit = () => {
      const node = panelRef.current;
      if (!node) return;
      const rem = parseFloat(getComputedStyle(document.documentElement).fontSize) || 16;
      const room = window.innerHeight - node.getBoundingClientRect().top - 16;
      node.style.maxHeight = `${Math.min(36 * rem, Math.max(18 * rem, room))}px`;
    };
    fit();
    window.addEventListener("resize", fit);
    return () => window.removeEventListener("resize", fit);
  }, [open, phone]);

  // Once Approve or Decline settles: on success the next request takes focus and the new count is announced;
  // on failure (the request is still listed) focus returns to the button that was pressed. Toasts say the rest.
  useEffect(() => {
    const was = previousResolvingRef.current;
    previousResolvingRef.current = resolvingAccountId;
    const resolved = resolvedRef.current;
    if (!was || resolvingAccountId || !resolved || resolved.accountId !== was) return;
    resolvedRef.current = null;
    const panel = panelRef.current;
    if (callouts.some((callout) => callout.accountId === resolved.accountId)) {
      focusInside(panel, `${rowSelector(resolved.accountId)} [data-action="${resolved.action}"]`);
      return;
    }
    if (liveRef.current) liveRef.current.textContent = count ? `${emailChangeCount(count)} still waiting for approval.` : "No email changes are waiting for approval.";
    const next = focusAfterResolve(callouts, resolved.index);
    focusInside(panel, next ? rowSelector(next) : "[data-approvals-done]");
  }, [resolvingAccountId, callouts, count]);

  const resolve = (callout: EmailChangeCallout, action: Action) => {
    resolvedRef.current = { accountId: callout.accountId, action, index: callouts.indexOf(callout) };
    setPendingAction(action);
    onResolve(callout.accountId, action);
  };

  // Tabbing out of the list closes it; a blur with nowhere to go (a pressed button turning busy) does not.
  const onBlur = (event: FocusEvent<HTMLDivElement>) => {
    const next = event.relatedTarget;
    if (next instanceof Node && !wrapperRef.current?.contains(next) && !panelRef.current?.contains(next)) close();
  };

  const showTrigger = count > 0 || open;

  const panel = open && (
    <motion.div
      key="approvals-panel"
      ref={panelRef}
      id={panelId}
      role="dialog"
      aria-modal="false"
      aria-labelledby={titleId}
      aria-describedby={summaryId}
      tabIndex={-1}
      onBlur={onBlur}
      {...(phone ? riseIn : popIn)}
      className="it-personnel__approvals shadow-tanaw-raised flex flex-col overflow-hidden border border-(--tanaw-border-soft) bg-(--tanaw-surface-raised) outline-none"
    >
      <header className="flex shrink-0 items-start gap-3 px-5 pt-4 pb-3 max-sm:px-4">
        <div className="min-w-0 flex-1">
          <h2 id={titleId} className="text-(length:--tanaw-fs-lead,1.0625rem) leading-snug font-[650] text-(--tanaw-text)">
            Sign-in email changes
          </h2>
          <p id={summaryId} className="mt-0.5 text-(length:--tanaw-fs-meta,0.875rem) text-(--tanaw-text-muted)">
            {emailChangeSummary(callouts)}
          </p>
        </div>
        <button
          type="button"
          aria-label="Close sign-in email changes"
          onClick={() => close(true)}
          className="ease-tanaw-out -mt-1 -mr-2 flex size-9 shrink-0 items-center justify-center rounded-full text-(--tanaw-text-muted) transition-colors duration-150 hover:bg-(--tanaw-control-bg-hover) hover:text-(--tanaw-text) focus-visible:outline-2 focus-visible:outline-(--tanaw-focus-ring) motion-reduce:transition-none pointer-coarse:size-11"
        >
          <X size={18} aria-hidden="true" />
        </button>
      </header>

      {count > 0 ? (
        <ul className="min-h-0 overflow-y-auto overscroll-contain px-2 pb-2" aria-label="Email changes waiting">
          <AnimatePresence initial={false}>
            {callouts.map((callout) => (
              <ApprovalEntry
                key={callout.accountId}
                callout={callout}
                highlighted={callout.accountId === focusAccountId}
                busy={resolvingAccountId === callout.accountId}
                pendingAction={resolvingAccountId === callout.accountId ? pendingAction : null}
                formats={formats}
                onResolve={resolve}
              />
            ))}
          </AnimatePresence>
        </ul>
      ) : (
        <div className="flex items-center justify-between gap-4 px-5 pt-1 pb-4 max-sm:px-4">
          <p className="inline-flex items-center gap-2 text-(length:--tanaw-fs-body,1rem) font-medium text-(--tanaw-text)">
            <CircleCheck size={18} aria-hidden="true" className="text-(--tanaw-accent-ink)" />
            All caught up
          </p>
          <Button variant="secondary" size="sm" data-approvals-done="" onClick={() => close(true)}>
            Done
          </Button>
        </div>
      )}
    </motion.div>
  );

  return (
    <>
      <p ref={liveRef} role="status" aria-live="polite" className="sr-only" />
      <AnimatePresence initial={false}>
        {showTrigger && (
          <motion.div
            key="approvals"
            ref={wrapperRef}
            className="relative max-sm:basis-full!"
            initial={{ opacity: 0, scale: 0.97 }}
            animate={{ opacity: 1, scale: 1, transition: { duration: 0.22, ease: easeOut } }}
            exit={{ opacity: 0, scale: 0.97, transition: { duration: 0.14, ease: easeOut } }}
          >
            <button
              ref={triggerRef}
              type="button"
              aria-haspopup="dialog"
              aria-expanded={open}
              aria-controls={open ? panelId : undefined}
              aria-label={`Approvals, ${emailChangeCount(count)} waiting`}
              data-exclusive-popup-trigger=""
              data-open={open || undefined}
              onClick={() => (open ? close() : onOpen())}
              className="it-personnel__approvals-trigger rounded-tanaw-md inline-flex h-12 w-full items-center justify-center gap-2.5 pr-2.5 pl-4 text-(length:--tanaw-fs-body,1rem) font-semibold whitespace-nowrap text-(--tanaw-text)"
            >
              <MailWarning size={18} aria-hidden="true" className="shrink-0 text-(--tanaw-warn-ink)" />
              Approvals
              <span aria-hidden="true" className="it-personnel__approvals-count">
                <AnimatePresence initial={false} mode="popLayout">
                  <motion.span
                    key={count}
                    className="block"
                    initial={{ opacity: 0, y: 6 }}
                    animate={{ opacity: 1, y: 0, transition: { duration: 0.2, ease: easeOut } }}
                    exit={{ opacity: 0, y: -6, transition: { duration: 0.14, ease: easeOut } }}
                  >
                    {count}
                  </motion.span>
                </AnimatePresence>
              </span>
            </button>

            {/* The page fades in on a transform, which would pin a fixed panel to it, so phones render the list at the root. */}
            {phone ? createPortal(<AnimatePresence>{panel}</AnimatePresence>, document.body) : <AnimatePresence>{panel}</AnimatePresence>}
          </motion.div>
        )}
      </AnimatePresence>
    </>
  );
}

/** On phones the list rises a few pixels from the bottom edge, growing from 97%, and drops back faster. */
const riseIn = {
  initial: { opacity: 0, y: 8, scale: 0.97 },
  animate: { opacity: 1, y: 0, scale: 1, transition: { duration: 0.2, ease: easeOut } },
  exit: { opacity: 0, y: 8, scale: 0.97, transition: { duration: 0.14, ease: easeOut } },
} as const;

type EntryProps = {
  callout: EmailChangeCallout;
  highlighted: boolean;
  busy: boolean;
  pendingAction: Action | null;
  formats: DateTimeFormats;
  onResolve: (callout: EmailChangeCallout, action: Action) => void;
};

/** One request: whose email, who asked and when, old to new, the verification chip, then Decline and Approve. */
function ApprovalEntry({ callout, highlighted, busy, pendingAction, formats, onResolve }: EntryProps) {
  const state = EMAIL_CHANGE_STATE[callout.state];
  const when = callout.requestedAt ? formatPhilippineDateAndTime(callout.requestedAt, formats.dateFormat, formats.timeFormat) : null;
  return (
    <motion.li
      layout="position"
      initial={{ opacity: 0, y: 4 }}
      animate={{ opacity: 1, y: 0, transition: { duration: 0.2, ease: easeOut } }}
      exit={{ opacity: 0, height: 0, transition: { duration: 0.2, ease: easeOut } }}
      className="it-personnel__approval overflow-hidden"
    >
      <article
        aria-label={callout.title}
        tabIndex={-1}
        data-email-change={callout.accountId}
        data-highlight={highlighted || undefined}
        className="it-personnel__approval-body rounded-concentric px-3 py-3"
      >
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="text-(length:--tanaw-fs-body,1rem) leading-snug font-semibold text-(--tanaw-text)">{callout.personName}</p>
            <p className="mt-0.5 text-(length:--tanaw-fs-meta,0.875rem) text-(--tanaw-text-muted)">
              {callout.requestedBy}
              {when && (
                <>
                  <span aria-hidden="true" className="max-sm:hidden">
                    {" · "}
                  </span>
                  <span className="max-sm:block">{when}</span>
                </>
              )}
            </p>
          </div>
          <Badge tone={state.tone} size="sm" dot className="mt-0.5 shrink-0">
            {state.chip}
          </Badge>
        </div>

        {/* Old address, then the arrow and the new one; when both do not fit one line, the arrow leads the new address onto the next. */}
        <p className="mt-2.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-(length:--tanaw-fs-meta,0.875rem) leading-relaxed">
          <span className="sr-only">From </span>
          <span className="min-w-0 wrap-anywhere text-(--tanaw-text-muted)">{callout.from}</span>
          <span className="inline-flex min-w-0 items-center gap-2">
            <ArrowRight size={15} aria-hidden="true" className="shrink-0 text-(--tanaw-gold-ink)" />
            <span className="sr-only"> to </span>
            <span className="min-w-0 font-semibold wrap-anywhere text-(--tanaw-text)">{callout.to}</span>
          </span>
        </p>

        <div className="mt-3 flex flex-wrap items-center justify-between gap-x-4 gap-y-2.5">
          {state.note ? <p className="min-w-0 flex-[1_1_12rem] text-(length:--tanaw-fs-meta,0.875rem) text-(--tanaw-text-secondary)">{state.note}</p> : <span aria-hidden="true" />}
          <div className={cn("ml-auto flex gap-2", "max-sm:w-full max-sm:*:flex-1")}>
            <Button
              variant="danger"
              size="sm"
              data-action="decline"
              loading={busy && pendingAction === "decline"}
              disabled={busy}
              onClick={() => onResolve(callout, "decline")}
              aria-label={`Decline ${callout.personName}'s new email ${callout.to}`}
            >
              Decline
            </Button>
            {callout.canApprove && (
              <Button
                size="sm"
                data-action="approve"
                loading={busy && pendingAction === "approve"}
                disabled={busy}
                onClick={() => onResolve(callout, "approve")}
                aria-label={`Approve ${callout.personName}'s new email ${callout.to}`}
              >
                Approve
              </Button>
            )}
          </div>
        </div>
      </article>
    </motion.li>
  );
}
