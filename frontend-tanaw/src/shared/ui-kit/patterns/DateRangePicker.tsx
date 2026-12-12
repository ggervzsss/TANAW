import { CalendarDays, ChevronDown } from "lucide-react";
import { AnimatePresence } from "motion/react";
import { useId, useRef, useState, type ReactNode } from "react";
import { Button } from "../components/Button";
import { cn } from "../lib/cn";
import { DATE_RANGE_PRESETS, customRange, formatRangeLabel, formatRangeText, presetRange, rangeNote, toIsoDate, type DateRange, type DateRangePreset } from "../lib/dateRange";
import { useExclusivePopupDismissal } from "../lib/popup-dismissal";
import { useScrollFade } from "../lib/scroll-fade";
import { PickerPopover } from "./PickerPopover";
import { calendarViewOf as monthOf, shiftCalendarView } from "../lib/calendarDate";
import { CalendarMonth } from "./CalendarMonth";

export type DateRangePickerProps = {
  value: DateRange;
  onChange: (range: DateRange) => void;
  /** Accessible name of the popover, such as "Choose a date range for Most Visited". */
  ariaLabel: string;
  /** "pill" for compact headings, "field" for toolbars beside other 44px fields. */
  variant?: "pill" | "field";
  /** A visible label above a field trigger. */
  label?: string;
  /** Presets to offer; all five by default. */
  presets?: readonly DateRangePreset[];
  /** Today's date; days after it cannot be picked. */
  today?: Date;
  /** Override the trigger text, for example "October 2026" for a reporting month. */
  triggerLabel?: string;
  align?: "left" | "right";
  className?: string;
};

type Draft = { range: DateRange; picking: string | null };

/**
 * A date range popover: quick ranges on the left, a month calendar on the right, and Cancel / Apply.
 * Nothing changes until Apply. Escape or an outside click cancels.
 */
export function DateRangePicker({ value, onChange, ariaLabel, variant = "pill", label, presets, today: todayProp, triggerLabel, align = "right", className }: DateRangePickerProps) {
  const [now] = useState(() => new Date());
  const today = todayProp ?? now;
  const todayIso = toIsoDate(today);
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState<Draft>({ range: value, picking: null });
  const [view, setView] = useState(() => monthOf(value.end));
  const triggerRef = useRef<HTMLButtonElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const titleId = useId();
  const labelId = useId();
  const presetOptions = DATE_RANGE_PRESETS.filter((preset) => !presets || presets.includes(preset.value));

  const close = (restoreFocus = true) => {
    setOpen(false);
    if (restoreFocus) triggerRef.current?.focus();
  };
  useExclusivePopupDismissal(open, close, triggerRef, panelRef);

  const openPicker = () => {
    setDraft({ range: value, picking: null });
    setView(monthOf(value.end));
    setOpen(true);
  };

  const choosePreset = (preset: DateRangePreset) => {
    const range = preset === "custom" ? { ...draft.range, preset } : presetRange(preset, today, preset === "month" ? view : undefined);
    setDraft({ range, picking: null });
    if (preset !== "month" && preset !== "custom") setView(monthOf(range.end));
  };

  const moveMonth = (step: number) => {
    const nextView = shiftCalendarView(view, step);
    setView(nextView);
    if (draft.range.preset === "month") setDraft({ range: presetRange("month", today, nextView), picking: null });
  };

  const pickDay = (iso: string) => {
    if (draft.picking) setDraft({ range: customRange(draft.picking, iso), picking: null });
    else setDraft({ range: { preset: "custom", start: iso, end: iso }, picking: iso });
  };

  const apply = () => {
    onChange(draft.range);
    close();
  };

  const canGoNext = new Date(view.year, view.monthIndex + 1, 1) <= today;
  const range = draft.range;

  return (
    <div className={cn("relative", className)}>
      {label && (
        <span id={labelId} className="mb-1.5 block text-(length:--tanaw-fs-meta) font-semibold text-(--tanaw-text-secondary)">
          {label}
        </span>
      )}
      <button
        ref={triggerRef}
        type="button"
        data-exclusive-popup-trigger
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-labelledby={label ? `${labelId} ${titleId}-value` : undefined}
        onClick={() => (open ? close() : openPicker())}
        className={cn(
          "tanaw-picker-trigger inline-flex max-w-full items-center gap-2 border font-medium text-(--tanaw-text) outline-hidden transition-[border-color,background-color,box-shadow,scale] duration-200 ease-tanaw-out focus-visible:border-(--tanaw-accent-ink) focus-visible:shadow-(--tanaw-field-ring) active:scale-[0.99] motion-reduce:transition-none motion-reduce:active:scale-100",
          variant === "pill"
            ? "h-10 max-w-64 rounded-full border-transparent pointer-coarse:h-11 bg-(--tanaw-control-bg) px-4 text-(length:--tanaw-fs-meta) hover:bg-(--tanaw-control-bg-hover)"
            : "h-11 w-full min-w-0 rounded-tanaw-md sm:min-w-56 border-(--tanaw-control-border) bg-(--tanaw-control-bg) px-3.5 text-(length:--tanaw-fs-body) hover:border-(--tanaw-control-border-hover) hover:bg-(--tanaw-control-bg-hover)",
          open && "border-(--tanaw-accent-ink) bg-(--tanaw-control-bg-focus) shadow-(--tanaw-field-ring)",
        )}
      >
        <CalendarDays size={17} className="shrink-0 text-(--tanaw-accent-ink)" aria-hidden="true" />
        <span id={`${titleId}-value`} className="min-w-0 flex-1 truncate text-left">
          {triggerLabel ?? formatRangeLabel(value)}
        </span>
        <ChevronDown size={15} className={cn("tanaw-select-chevron shrink-0 text-(--tanaw-text-muted)", open && "rotate-180")} aria-hidden="true" />
      </button>

      <AnimatePresence>
        {open && (
          <PickerPopover anchorRef={triggerRef} panelRef={panelRef} ariaLabel={ariaLabel} align={align} onClose={close} className="w-[min(32rem,calc(100vw-2rem))]">
            <div className="grid grid-cols-[8.5rem_minmax(0,1fr)] gap-3.5 max-sm:grid-cols-1">
              <QuickRanges chosen={range.preset}>
                {presetOptions.map((preset) => (
                  <button
                    key={preset.value}
                    type="button"
                    aria-pressed={range.preset === preset.value}
                    onClick={() => choosePreset(preset.value)}
                    className={cn(
                      "h-10 rounded-tanaw-sm px-2.5 text-left text-[0.9375rem] font-semibold transition-colors duration-150 ease-tanaw-out pointer-coarse:h-11 max-sm:shrink-0 max-sm:px-3.5 max-sm:whitespace-nowrap",
                      range.preset === preset.value ? "bg-(--tanaw-action) text-(--tanaw-on-action)" : "text-(--tanaw-text-secondary) hover:bg-(--tanaw-control-hover) hover:text-(--tanaw-text)",
                    )}
                  >
                    {preset.label}
                  </button>
                ))}
              </QuickRanges>
  
              <div>
                <CalendarMonth
                  view={view}
                  onMove={moveMonth}
                  canGoNext={canGoNext}
                  start={range.start}
                  end={range.end}
                  todayIso={todayIso}
                  isDisabled={(iso) => iso > todayIso}
                  onPick={pickDay}
                />
                {draft.picking && (
                  <p className="mt-1.5 text-(length:--tanaw-fs-meta) font-semibold text-(--tanaw-accent-ink)" role="status">
                    Now select an end date
                  </p>
                )}
              </div>
            </div>
  
            <div className="mt-3 flex flex-wrap items-center justify-between gap-3 border-t border-(--tanaw-border-soft) pt-3">
              <div className="min-w-0">
                <p className="text-[0.9375rem] font-semibold">Showing {formatRangeText(range)}</p>
                <p className="mt-0.5 text-(length:--tanaw-fs-meta) text-(--tanaw-text-muted)">{rangeNote(range, today)}</p>
              </div>
              <div className="flex gap-2 max-sm:w-full">
                <Button variant="secondary" size="sm" onClick={() => close()} className="max-sm:flex-1">
                  Cancel
                </Button>
                <Button size="sm" onClick={apply} className="max-sm:flex-1">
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

/**
 * The quick ranges: a column beside the calendar, or on phones one row that scrolls sideways under
 * the sheet's edge (faded where more ranges wait), so "Custom range" never sits alone on a line.
 */
function QuickRanges({ chosen, children }: { chosen: DateRangePreset | undefined; children: ReactNode }) {
  const row = useRef<HTMLDivElement>(null);
  useScrollFade(row, chosen, '[aria-pressed="true"]');
  return (
    <div
      ref={row}
      className="tanaw-scroll-x flex flex-col gap-1 border-r border-(--tanaw-border-soft) pr-3 max-sm:flex-row max-sm:overflow-x-auto max-sm:border-r-0 max-sm:pr-0"
      role="group"
      aria-label="Quick ranges"
    >
      {children}
    </div>
  );
}
