import { Clock } from "lucide-react";
import { useCallback } from "react";
import { Button, Dialog } from "@/shared/ui-kit";
import { useIdleSignOut } from "../hooks/useIdleSignOut";
import { countdownLabel, idleSignOutMessage } from "../model/idleSignOut";

type IdleSignOutGuardProps = {
  /** IT's "Automatic sign-out" setting; 0 turns it off. */
  timeoutMinutes: number;
  /** Signs out the way the account menu does, with the reason to show afterwards. */
  onSignOut: (message?: string) => void;
};

/**
 * Signs the person out after the idle time IT chose. In the last minute a small dialog asks
 * whether they are still there, counting down; Stay signed in (or Escape) keeps the session.
 */
export function IdleSignOutGuard({ timeoutMinutes, onSignOut }: IdleSignOutGuardProps) {
  const expire = useCallback(() => onSignOut(idleSignOutMessage(timeoutMinutes)), [onSignOut, timeoutMinutes]);
  const { phase, stayActive } = useIdleSignOut(timeoutMinutes, expire);
  if (phase.phase !== "warning") return null;
  return (
    <Dialog
      size="sm"
      accent="thread"
      title={
        <span className="flex items-center gap-3">
          <span aria-hidden="true" className="flex size-10 shrink-0 items-center justify-center rounded-full bg-(--tanaw-selected-bg) text-(--tanaw-accent-ink)">
            <Clock size={20} />
          </span>
          Are you still there?
        </span>
      }
      ariaLabel="Are you still there?"
      onClose={stayActive}
      closeLabel="Stay signed in"
      footer={
        <>
          <Button variant="secondary" onClick={() => onSignOut()}>
            Sign out now
          </Button>
          <Button variant="primary" onClick={stayActive}>
            Stay signed in
          </Button>
        </>
      }
    >
      <p className="text-(length:--tanaw-fs-body) leading-relaxed text-(--tanaw-text-secondary)">
        For your security, TANAW signs you out after a while without activity. You will be signed out in{" "}
        <strong className="font-semibold text-(--tanaw-text) tabular-nums" aria-live="off">
          {countdownLabel(phase.secondsLeft)}
        </strong>
        .
      </p>
    </Dialog>
  );
}
