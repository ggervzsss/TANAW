import { Clock } from "lucide-react";
import { AnimatePresence } from "motion/react";
import { useCallback, useRef, useState } from "react";
import { Button } from "../components/Button";
import { formatClockTime, isClock, type PickerTimeFormat } from "../lib/calendarDate";
import { cn } from "../lib/cn";
import { useExclusivePopupDismissal } from "../lib/popup-dismissal";
import { PickerPopover } from "./PickerPopover";
import { TimeColumns } from "./TimeColumns";

export type TimePickerProps = {
  /** A 24-hour `HH:mm` time. */
  value: string;
  onChange: (clock: string) => void;
  /** Names the field and its popover, such as "Monday opening time 1". */
  ariaLabel: string;
  timeFormat?: PickerTimeFormat;
  invalid?: boolean;
  disabled?: boolean;
  align?: "left" | "right";
  /** Classes for the trigger, to size it for its row. */
  triggerClassName?: string;
  className?: string;
};

/**
 * A time of day from the same hour and minute columns the date-and-time picker shows, in the system
 * time format. Nothing changes until Apply; Escape or an outside click cancels.
 */
export function TimePicker({ value, onChange, ariaLabel, timeFormat = "12-hour", invalid = false, disabled = false, align = "left", triggerClassName, className }: TimePickerProps) {
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState(value);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const shown = isClock(value) ? formatClockTime(value, timeFormat) : "";

  const close = useCallback((restoreFocus = true) => {
    setOpen(false);
    if (restoreFocus) triggerRef.current?.focus();
  }, []);
  useExclusivePopupDismissal(open, close, triggerRef, panelRef);

  const apply = () => {
    onChange(draft);
    close();
  };

  return (
    <div className={cn("relative min-w-0", className)}>
      <button
        ref={triggerRef}
        type="button"
        disabled={disabled}
        data-exclusive-popup-trigger
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-invalid={invalid || undefined}
        aria-label={`${ariaLabel}: ${shown || "not set"}`}
        onClick={() => {
          if (open) return close();
          setDraft(isClock(value) ? value : "08:00");
          setOpen(true);
        }}
        className={cn(
          "tanaw-picker-trigger inline-flex h-10 min-w-0 items-center gap-2 rounded-tanaw-sm border border-(--tanaw-control-border) bg-(--tanaw-control-bg) px-2.5 text-(length:--tanaw-fs-body) font-medium text-(--tanaw-text) tabular-nums outline-hidden transition-[border-color,background-color,box-shadow,scale] duration-200 ease-tanaw-out hover:border-(--tanaw-control-border-hover) hover:bg-(--tanaw-control-bg-hover) focus-visible:border-(--tanaw-accent-ink) focus-visible:shadow-(--tanaw-field-ring) active:scale-[0.99] disabled:cursor-not-allowed disabled:bg-(--tanaw-control-disabled) disabled:text-(--tanaw-interactive-disabled-text) motion-reduce:transition-none motion-reduce:active:scale-100",
          invalid && "border-(--tanaw-error)",
          open && "border-(--tanaw-accent-ink) bg-(--tanaw-control-bg-focus) shadow-(--tanaw-field-ring)",
          triggerClassName,
        )}
      >
        <Clock size={15} className="shrink-0 text-(--tanaw-accent-ink)" aria-hidden="true" />
        <span className={cn("min-w-0 flex-1 truncate text-left", !shown && "font-normal text-(--tanaw-text-placeholder)")}>{shown || "--:--"}</span>
      </button>

      <AnimatePresence>
        {open && (
          <PickerPopover anchorRef={triggerRef} panelRef={panelRef} ariaLabel={ariaLabel} align={align} onClose={close} className="w-[min(17.5rem,calc(100vw-2rem))]">
            <div className="rounded-tanaw-md bg-(--tanaw-control-bg) px-1.5 pt-1 pb-1.5">
              <TimeColumns value={draft} timeFormat={timeFormat} label={ariaLabel} onChange={setDraft} className="justify-center" />
            </div>
            <div className="mt-3 flex items-center justify-between gap-3 border-t border-(--tanaw-border-soft) px-1 pt-3">
              <p className="text-[0.9375rem] font-semibold whitespace-nowrap tabular-nums" aria-live="polite">
                {formatClockTime(draft, timeFormat)}
              </p>
              <div className="flex gap-2">
                <Button variant="secondary" size="sm" onClick={() => close()}>
                  Cancel
                </Button>
                <Button size="sm" onClick={apply}>
                  Apply
                </Button>
              </div>
            </div>
          </PickerPopover>
        )}
      </AnimatePresence>
    </div>
  );
}
