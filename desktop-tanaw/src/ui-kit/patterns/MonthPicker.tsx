import { CalendarDays, ChevronDown, ChevronLeft, ChevronRight } from "lucide-react";
import { useCallback, useId, useRef, useState, type KeyboardEvent } from "react";
import { cn } from "../lib/cn";
import { useExclusivePopupDismissal } from "../lib/popup-dismissal";

/** One month: its year and its index (0 is January). */
export type PickerMonth = { year: number; monthIndex: number };

/** What a month dropdown can choose: one month, a whole year, or every period. */
export type MonthChoice = { kind: "month"; year: number; monthIndex: number } | { kind: "year"; year: number } | { kind: "all" };

export type MonthPickerProps = {
  value: MonthChoice;
  onChange: (value: MonthChoice) => void;
  /** The control's accessible name, such as "Filter reports by reporting period". */
  ariaLabel: string;
  /** The text the trigger shows for the value. */
  formatValue: (value: MonthChoice) => string;
  /** The first and last months that can be chosen. */
  min?: PickerMonth | null;
  max?: PickerMonth | null;
  /** Offer the shown year as a whole, such as "All of 2025". */
  allowWholeYear?: boolean;
  /** Offer every period at once, with this label (such as "All periods"). */
  allLabel?: string;
  /** Which edge of the control the dropdown lines up with. */
  align?: "left" | "right";
  className?: string;
  triggerClassName?: string;
  panelClassName?: string;
};

const MONTHS_SHORT = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"] as const;
const MONTHS_LONG = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"] as const;

function ordinal(month: PickerMonth) {
  return month.year * 12 + month.monthIndex;
}

function inRange(month: PickerMonth, min?: PickerMonth | null, max?: PickerMonth | null) {
  return (!min || ordinal(month) >= ordinal(min)) && (!max || ordinal(month) <= ordinal(max));
}

/**
 * Chooses a month from a dropdown showing a year of months, with arrows to change the year, like
 * the web portal's reporting month. It can also offer the shown year as a whole and every period.
 * A choice applies at once. Opening it closes the other report popups, and Escape or an outside
 * click closes it.
 */
export function MonthPicker({
  value,
  onChange,
  ariaLabel,
  formatValue,
  min,
  max,
  allowWholeYear = false,
  allLabel,
  align = "left",
  className,
  triggerClassName,
  panelClassName,
}: MonthPickerProps) {
  const fallbackYear = max?.year ?? new Date().getFullYear();
  const valueYear = value.kind === "all" ? fallbackYear : value.year;
  const [open, setOpen] = useState(false);
  const [year, setYear] = useState(valueYear);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const gridRef = useRef<HTMLDivElement>(null);
  const valueId = useId();

  const close = useCallback((restoreFocus = true) => {
    setOpen(false);
    if (restoreFocus) triggerRef.current?.focus({ preventScroll: true });
  }, []);
  useExclusivePopupDismissal(open, close, triggerRef, panelRef);

  const canYearBack = !min || year > min.year;
  const canYearForward = !max || year < max.year;

  const openPanel = () => {
    setYear(valueYear);
    setOpen(true);
    requestAnimationFrame(() => panelRef.current?.querySelector<HTMLButtonElement>('[aria-current="true"], [data-month]:not(:disabled), button:not(:disabled)')?.focus());
  };

  const choose = (next: MonthChoice) => {
    onChange(next);
    close();
  };

  // Arrow keys move between months in the grid (four to a row).
  const moveFocus = (event: KeyboardEvent<HTMLDivElement>) => {
    const steps: Record<string, number> = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -4, ArrowDown: 4 };
    const step = steps[event.key];
    if (step === undefined) return;
    const buttons = [...(gridRef.current?.querySelectorAll<HTMLButtonElement>("button") ?? [])];
    const index = buttons.indexOf(document.activeElement as HTMLButtonElement);
    if (index === -1) return;
    event.preventDefault();
    for (let position = index + step; position >= 0 && position < buttons.length; position += step) {
      if (!buttons[position].disabled) {
        buttons[position].focus();
        return;
      }
    }
  };

  const wholeYearSelected = value.kind === "year" && value.year === year;

  return (
    <div className={cn("relative min-w-0", className)}>
      <button
        ref={triggerRef}
        type="button"
        data-exclusive-popup-trigger=""
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-label={ariaLabel}
        aria-describedby={valueId}
        onClick={() => (open ? close() : openPanel())}
        className={cn(
          "tanaw-month-picker-trigger flex w-full items-center gap-2 border border-(--tanaw-control-border) bg-(--tanaw-control-bg) text-left text-(--tanaw-text) outline-none transition duration-150 ease-tanaw-out hover:border-(--tanaw-control-border-hover) focus-visible:border-(--tanaw-accent-ink) focus-visible:ring-4 focus-visible:ring-emerald-600/15",
          "min-h-10 rounded-tanaw-md px-3 py-2 text-sm",
          open && "border-(--tanaw-accent-ink)",
          triggerClassName,
        )}
      >
        <CalendarDays size={17} aria-hidden="true" className="shrink-0 text-(--tanaw-accent-ink)" />
        <span id={valueId} className="min-w-0 flex-1 truncate tabular-nums">
          {formatValue(value)}
        </span>
        <ChevronDown size={15} aria-hidden="true" className={cn("tanaw-month-picker-chevron shrink-0 text-(--tanaw-text-muted) transition-transform duration-200 ease-tanaw-out", open && "rotate-180")} />
      </button>

      {open && (
        <div
          ref={panelRef}
          role="dialog"
          aria-label={ariaLabel}
          // Tabbing out of the dropdown (past its last choice, or back past its trigger) closes it.
          onBlur={(event) => {
            const next = event.relatedTarget as Node | null;
            if (next && !panelRef.current?.contains(next) && !triggerRef.current?.contains(next)) close(false);
          }}
          className={cn(
            "tanaw-month-picker-panel absolute top-full z-1600 mt-2 w-76 max-w-[calc(100vw-2rem)] rounded-tanaw-lg border border-(--tanaw-border) bg-(--tanaw-surface-raised) p-3.5 text-(--tanaw-text) shadow-tanaw-raised",
            align === "right" ? "right-0" : "left-0",
            panelClassName,
          )}
        >
          <div className="mb-2.5 flex items-center justify-between gap-2">
            <button type="button" aria-label="Previous year" disabled={!canYearBack} onClick={() => setYear(year - 1)} className={navButtonClass}>
              <ChevronLeft size={17} aria-hidden="true" />
            </button>
            <p className="m-0 font-display text-lg font-bold tabular-nums" aria-live="polite">
              {year}
            </p>
            <button type="button" aria-label="Next year" disabled={!canYearForward} onClick={() => setYear(year + 1)} className={navButtonClass}>
              <ChevronRight size={17} aria-hidden="true" />
            </button>
          </div>
          <div ref={gridRef} role="group" aria-label={`Months of ${year}`} className="grid grid-cols-4 gap-1.5" onKeyDown={moveFocus}>
            {MONTHS_SHORT.map((short, monthIndex) => {
              const month = { year, monthIndex };
              const selected = value.kind === "month" && value.year === year && value.monthIndex === monthIndex;
              return (
                <button
                  key={short}
                  type="button"
                  data-month=""
                  disabled={!inRange(month, min, max)}
                  aria-current={selected ? "true" : undefined}
                  aria-label={`${MONTHS_LONG[monthIndex]} ${year}`}
                  onClick={() => choose({ kind: "month", year, monthIndex })}
                  className={cn(
                    "h-10 rounded-lg text-sm font-semibold transition-colors disabled:cursor-not-allowed disabled:text-(--tanaw-interactive-disabled-text) disabled:opacity-60",
                    selected ? "bg-(--tanaw-action) text-(--tanaw-on-action)" : "hover:bg-(--tanaw-control-hover) disabled:hover:bg-transparent",
                  )}
                >
                  {short}
                </button>
              );
            })}
          </div>
          {(allowWholeYear || allLabel) && (
            <div className="mt-3 flex flex-wrap gap-1.5 border-t border-(--tanaw-border-soft) pt-3">
              {allowWholeYear && (
                <button
                  type="button"
                  aria-current={wholeYearSelected ? "true" : undefined}
                  onClick={() => choose({ kind: "year", year })}
                  className={cn(choiceButtonClass, wholeYearSelected ? "bg-(--tanaw-action) text-(--tanaw-on-action)" : "bg-(--tanaw-control-bg) hover:bg-(--tanaw-control-hover)")}
                >
                  All of {year}
                </button>
              )}
              {allLabel && (
                <button
                  type="button"
                  aria-current={value.kind === "all" ? "true" : undefined}
                  onClick={() => choose({ kind: "all" })}
                  className={cn(choiceButtonClass, value.kind === "all" ? "bg-(--tanaw-action) text-(--tanaw-on-action)" : "bg-(--tanaw-control-bg) hover:bg-(--tanaw-control-hover)")}
                >
                  {allLabel}
                </button>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

/* Previous and next year: quiet tinted squares like the kit's other quiet controls, not bordered boxes. */
const navButtonClass =
  "grid size-9 place-items-center rounded-tanaw-sm bg-(--tanaw-control-hover) text-(--tanaw-text-secondary) transition-[background-color,color,scale] duration-150 ease-tanaw-out hover:bg-(--tanaw-selected-bg) hover:text-(--tanaw-accent-ink) active:scale-(--tanaw-press-scale) disabled:cursor-not-allowed disabled:opacity-40 disabled:hover:bg-(--tanaw-control-hover) disabled:active:scale-100 motion-reduce:transition-none";

const choiceButtonClass = "min-h-9 flex-1 rounded-tanaw-sm border border-(--tanaw-border) px-3 text-sm font-semibold whitespace-nowrap transition-colors duration-150 ease-tanaw-out";
