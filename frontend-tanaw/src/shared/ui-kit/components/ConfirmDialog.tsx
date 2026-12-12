import { AlertTriangle, Info } from "lucide-react";
import type { ReactNode } from "react";
import { Button } from "./Button";
import { Dialog } from "./Dialog";

export type ConfirmDialogProps = {
  title: string;
  /** What will happen and whether it can be undone. */
  children: ReactNode;
  confirmLabel: string;
  cancelLabel?: string;
  onConfirm: () => void;
  onCancel: () => void;
  /** "danger" for destructive or irreversible actions. */
  tone?: "default" | "danger";
  /** Shows a spinner on the confirm button and blocks closing. */
  busy?: boolean;
  icon?: ReactNode;
};

/**
 * Asks before an action that sends, deletes or cannot be undone: a tinted badge with the warning
 * above the question, what will happen, and Cancel offered first beside the one action.
 */
export function ConfirmDialog({ title, children, confirmLabel, cancelLabel = "Cancel", onConfirm, onCancel, tone = "default", busy = false, icon }: ConfirmDialogProps) {
  const close = () => {
    if (!busy) onCancel();
  };
  return (
    <Dialog
      size="sm"
      title={title}
      icon={icon ?? (tone === "danger" ? <AlertTriangle /> : <Info />)}
      accent={tone === "danger" ? "danger" : "thread"}
      onClose={close}
      closeOnBackdrop={!busy}
      // A confirmation is answered with its buttons, never put away by a stray swipe.
      dragToDismiss={false}
      className="tanaw-confirm-dialog"
      footer={
        <>
          <Button variant="secondary" onClick={close} disabled={busy}>
            {cancelLabel}
          </Button>
          <Button variant={tone === "danger" ? "destructive" : "primary"} onClick={onConfirm} loading={busy}>
            {confirmLabel}
          </Button>
        </>
      }
    >
      <div className="text-(length:--tanaw-fs-body) leading-relaxed text-(--tanaw-text-secondary)">{children}</div>
    </Dialog>
  );
}
