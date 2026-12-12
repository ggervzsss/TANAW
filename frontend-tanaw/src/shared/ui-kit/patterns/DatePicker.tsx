import { CalendarDays, ChevronDown } from "lucide-react";
import { AnimatePresence } from "motion/react";
import { useCallback, useId, useRef, useState } from "react";
import { Button } from "../components/Button";
import { calendarViewOf, formatCalendarDay, formatClockTime, isIsoDay, joinDateTime, philippineTodayIso, shiftCalendarView, splitDateTime, type PickerDateFormat, type PickerTimeFormat } from "../lib/calendarDate";
import { cn } from "../lib/cn";
import { toIsoDate } from "../lib/dateRange";
import { useExclusivePopupDismissal } from "../lib/popup-dismissal";
import { CalendarMonth } from "./CalendarMonth";
import { PickerPopover } from "./PickerPopover";
import { TimeColumns } from "./TimeColumns";

export type DatePickerProps = {
  /** The trigger's id, so a `<label htmlFor>` names it. */
  id?: string;
  /** "" for none, `YYYY-MM-DD`, or `YYYY-MM-DDTHH:mm` with `withTime`. */
  value: string;
  onChange: (value: string) => void;
  /** Accessible name of the popover, such as "Choose when maintenance starts". */
  ariaLabel: string;
  /** Pick a time of day too; the value becomes `YYYY-MM-DDTHH:mm`. */
  withTime?: boolean;
  /** First and last days that can be picked, inclusive. */
  min?: string;
  max?: string;
  dateFormat?: PickerDateFormat;
  timeFormat?: PickerTimeFormat;
  placeholder?: string;
  invalid?: boolean;
  /** Offer Clear, for an optional date. */
  clearable?: boolean;
  disabled?: boolean;
  /** The time a new date starts at, `HH:mm`. */
  defaultTime?: string;
  /** Today's ISO day; Philippine today by default. */
  todayIso?: string;
  align?: "left" | "right";
  className?: string;
  "aria-describedby"?: string;
};

type Draft = { day: string; time: string };

/**
 * A single date, or a date and time, picked from the same calendar as the range picker. The field
 * shows the value in the system date and time formats; nothing changes until Apply, and Escape or an
 * outside click cancels.
 */
export function DatePicker({
  id,
  value,
  onChange,
  ariaLabel,
  withTime = false,
  min,
  max,
  dateFormat = "MMM d, yyyy",
  timeFormat = "12-hour",
  placeholder,
  invalid = false,
  clearable = false,
  disabled = false,
  defaultTime = "08:00",
  todayIso: todayProp,
  align = "left",
  className,
  "aria-describedby": describedBy,
}: DatePickerProps) {
  const todayIso = todayProp ?? philippineTodayIso();
  const current = readValue(value, withTime);
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState<Draft>({ day: current.day, time: current.time || defaultTime });
  const [view, setView] = useState(() => calendarViewOf(current.day || clampDay(todayIso, min, max)));
  const triggerRef = useRef<HTMLButtonElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const valueId = useId();

  const close = useCallback((restoreFocus = true) => {
    setOpen(false);
    if (restoreFocus) triggerRef.current?.focus();
  }, []);
  useExclusivePopupDismissal(open, close, triggerRef, panelRef);

  const openPicker = () => {
    setDraft({ day: current.day, time: current.time || defaultTime });
    setView(calendarViewOf(current.day || clampDay(todayIso, min, max)));
    setOpen(true);
  };

  const apply = () => {
    if (!draft.day) return;
    onChange(withTime ? joinDateTime(draft.day, draft.time) : draft.day);
    close();
  };

  const clear = () => {
    onChange("");
    close();
  };

  const shown = describe(current, withTime, dateFormat, timeFormat);
  const draftText = draft.day ? describe(draft, withTime, dateFormat, timeFormat) : withTime ? "Choose a date and time" : "Choose a date";
  // The previous month can open while its last day is pickable, the next while its first day is.
  const lastOfPrev = toIsoDate(new Date(view.year, view.monthIndex, 0));
  const firstOfNext = toIsoDate(new Date(view.year, view.monthIndex + 1, 1));

  return (
    <div className={cn("relative min-w-0", className)}>
      <button
        ref={triggerRef}
        id={id}
        type="button"
        disabled={disabled}
        data-exclusive-popup-trigger
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-invalid={invalid || undefined}
        aria-describedby={[valueId, describedBy].filter(Boolean).join(" ")}
        onClick={() => (open ? close() : openPicker())}
        className={cn(
          "tanaw-picker-trigger inline-flex h-11 w-full max-w-full min-w-0 items-center gap-2 rounded-tanaw-md border border-(--tanaw-control-border) bg-(--tanaw-control-bg) px-3.5 text-(length:--tanaw-fs-body) font-medium text-(--tanaw-text) outline-hidden transition-[border-color,background-color,box-shadow,scale] duration-200 ease-tanaw-out hover:border-(--tanaw-control-border-hover) hover:bg-(--tanaw-control-bg-hover) focus-visible:border-(--tanaw-accent-ink) focus-visible:shadow-(--tanaw-field-ring) active:scale-[0.99] disabled:cursor-not-allowed disabled:border-transparent disabled:bg-(--tanaw-control-disabled) disabled:text-(--tanaw-interactive-disabled-text) motion-reduce:transition-none motion-reduce:active:scale-100",
          invalid && "border-(--tanaw-error)",
          open && "border-(--tanaw-accent-ink) bg-(--tanaw-control-bg-focus) shadow-(--tanaw-field-ring)",
        )}
      >
        <CalendarDays size={17} className="shrink-0 text-(--tanaw-accent-ink)" aria-hidden="true" />
        <span id={valueId} className={cn("min-w-0 flex-1 truncate text-left tabular-nums", !shown && "font-normal text-(--tanaw-text-placeholder)")}>
          {shown || placeholder || (withTime ? "Choose a date and time" : "Choose a date")}
        </span>
        <ChevronDown size={15} className={cn("tanaw-select-chevron shrink-0 text-(--tanaw-text-muted)", open && "rotate-180")} aria-hidden="true" />
      </button>

      <AnimatePresence>
        {open && (
          <PickerPopover anchorRef={triggerRef} panelRef={panelRef} ariaLabel={ariaLabel} align={align} onClose={close} className={withTime ? "w-[min(33rem,calc(100vw-2rem))]" : "w-[min(21rem,calc(100vw-2rem))]"}>
            <div className={cn(withTime && "grid grid-cols-[minmax(0,1fr)_auto] items-start gap-3 max-sm:grid-cols-1")}>
              <CalendarMonth
                view={view}
                onMove={(step) => setView((shownView) => shiftCalendarView(shownView, step))}
                canGoPrev={!min || lastOfPrev >= min}
                canGoNext={!max || firstOfNext <= max}
                start={draft.day || null}
                end={draft.day || null}
                todayIso={todayIso}
                isDisabled={(iso) => Boolean((min && iso < min) || (max && iso > max))}
                onPick={(day) => setDraft((shownDraft) => ({ ...shownDraft, day }))}
              />
              {withTime && (
                <div className="rounded-tanaw-md bg-(--tanaw-control-bg) px-1.5 pt-1 pb-1.5">
                  <TimeColumns value={draft.time} timeFormat={timeFormat} label="Time of day" onChange={(time) => setDraft((shownDraft) => ({ ...shownDraft, time }))} className="justify-center" />
                </div>
              )}
            </div>
  
            <div className="mt-3 flex flex-wrap items-center justify-between gap-3 border-t border-(--tanaw-border-soft) px-1 pt-3">
              <div className="min-w-0">
                <p className="text-[0.9375rem] font-semibold tabular-nums" aria-live="polite">
                  {draftText}
                </p>
                {withTime && <p className="mt-0.5 text-(length:--tanaw-fs-meta) text-(--tanaw-text-muted)">Philippine time</p>}
              </div>
              <div className="flex gap-2 max-sm:w-full">
                {clearable && value && (
                  <Button variant="ghost" size="sm" onClick={clear} className="max-sm:flex-1">
                    Clear
                  </Button>
                )}
                <Button variant="secondary" size="sm" onClick={() => close()} className="max-sm:flex-1">
                  Cancel
                </Button>
                <Button size="sm" onClick={apply} disabled={!draft.day} className="max-sm:flex-1">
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

function readValue(value: string, withTime: boolean): Draft {
  if (withTime) return splitDateTime(value);
  return { day: isIsoDay(value) ? value : "", time: "" };
}

function describe(draft: Draft, withTime: boolean, dateFormat: PickerDateFormat, timeFormat: PickerTimeFormat) {
  if (!draft.day) return "";
  const day = formatCalendarDay(draft.day, dateFormat);
  return withTime && draft.time ? `${day}, ${formatClockTime(draft.time, timeFormat)}` : day;
}

function clampDay(day: string, min?: string, max?: string) {
  if (min && day < min) return min;
  if (max && day > max) return max;
  return day;
}
