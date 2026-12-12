import { useEffect, useState, type KeyboardEvent, type ReactNode, type RefObject } from "react";
import { createPortal } from "react-dom";
import { GlassMorph } from "../components/GlassMorph";
import { useAnchoredPosition } from "../lib/anchoredPosition";
import { cn } from "../lib/cn";
import { useIsPhone } from "../lib/media";

export type PickerPopoverProps = {
  /** The trigger it opens from. */
  anchorRef: RefObject<HTMLElement | null>;
  panelRef: RefObject<HTMLDivElement | null>;
  ariaLabel: string;
  /** The trigger edge it prefers to line up with; it slides from there to stay in the window. */
  align?: "left" | "right";
  onClose: (restoreFocus?: boolean) => void;
  /** Width and any other look of the panel. */
  className?: string;
  children: ReactNode;
};

const FOCUSABLE = 'button:not([disabled]):not([tabindex="-1"]), [href], input:not([disabled]), select:not([disabled]), [tabindex="0"]';

/**
 * The panel every picker opens (dates, date ranges, months and times). It floats over the page in
 * a layer of its own, so it never stretches the page or gets cut off by it, and stays beside its
 * trigger: below when it fits, above when only that fits, slid back inside the window near an
 * edge, and scrolling inside only when the window is too short for it either way. On phones it is a
 * pane of the shared glass that grows out of its trigger and goes back into it (GlassMorph); render
 * it in an AnimatePresence so the close plays out. Focus starts on the chosen value and stays inside
 * until it closes.
 */
export function PickerPopover({ anchorRef, panelRef, ariaLabel, align = "left", onClose, className, children }: PickerPopoverProps) {
  useAnchoredPosition(true, anchorRef, panelRef, align);
  const isPhone = useIsPhone();
  const [glassy] = useState(isPhone);

  useEffect(() => {
    const panel = panelRef.current;
    // The first chosen value or today, in reading order (the calendar before the time), else the first control.
    const start = panel?.querySelector<HTMLElement>('[aria-pressed="true"]:not(:disabled), [aria-current="date"]:not(:disabled)') ?? panel?.querySelector<HTMLElement>(FOCUSABLE);
    start?.focus({ preventScroll: true });
  }, [panelRef]);

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.key === "Escape") {
      event.stopPropagation();
      onClose();
      return;
    }
    if (event.key !== "Tab") return;
    const focusable = Array.from(event.currentTarget.querySelectorAll<HTMLElement>(FOCUSABLE));
    if (focusable.length === 0) return;
    const first = focusable[0];
    const last = focusable[focusable.length - 1];
    if (event.shiftKey && document.activeElement === first) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault();
      first.focus();
    }
  };

  return (
    <GlassMorph panelRef={panelRef} origin={() => anchorRef.current} radius={24} enabled={glassy}>
      {(glass, host) =>
        createPortal(
          <div
            ref={panelRef}
            role="dialog"
            aria-label={ariaLabel}
            onKeyDown={onKeyDown}
            className={cn(
              "tanaw-picker-panel",
              !host && "tanaw-enter",
              "fixed top-0 left-0 z-1100 rounded-tanaw-2xl border border-(--tanaw-border-soft) bg-(--tanaw-surface-raised) p-3 text-(--tanaw-text) shadow-tanaw-dialog",
              host,
              className,
            )}
          >
            {glass}
            {children}
          </div>,
          document.body,
        )
      }
    </GlassMorph>
  );
}
