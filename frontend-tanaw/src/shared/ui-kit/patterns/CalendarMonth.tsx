import { ChevronLeft, ChevronRight } from "lucide-react";
import { useState, type CSSProperties } from "react";
import { cn } from "../lib/cn";
import type { CalendarView } from "../lib/calendarDate";
import { calendarDays, monthTitle, parseIsoDate, toIsoDate } from "../lib/dateRange";

export type { CalendarView };

export type CalendarMonthProps = {
  view: CalendarView;
  /** Move the shown month by `step` months. */
  onMove: (step: number) => void;
  canGoPrev?: boolean;
  canGoNext?: boolean;
  /** The chosen days; a single day has `start === end`, and nothing is chosen when null. */
  start: string | null;
  end: string | null;
  /** Today's ISO day, ringed in the grid. */
  todayIso: string;
  /** True for a day that cannot be picked. Days outside the shown month are never pickable. */
  isDisabled?: (iso: string) => boolean;
  onPick: (iso: string) => void;
};

/**
 * One month of the kit's calendar: the month title between previous and next, the weekday row, and
 * the days. The range picker and the date pickers all draw it, so every calendar in the portal
 * looks and behaves the same. Day states live in Controls.css (.tanaw-cal-day): a tint on hover, a
 * green ring for today, a solid Civic Green chip for the chosen day; a new month slides in from the
 * side it came from.
 */
export function CalendarMonth({ view, onMove, canGoPrev = true, canGoNext = true, start, end, todayIso, isDisabled, onPick }: CalendarMonthProps) {
  const [direction, setDirection] = useState<1 | -1>(1);
  const days = calendarDays(view.year, view.monthIndex);
  const title = monthTitle(view.year, view.monthIndex);
  const lastOfMonth = toIsoDate(new Date(view.year, view.monthIndex + 1, 0));
  const move = (step: 1 | -1) => {
    setDirection(step);
    onMove(step);
  };
  const swap = { "--tanaw-cal-direction": direction } as CSSProperties;

  return (
    <div>
      <div className="mb-2.5 flex items-center justify-between gap-2">
        <button type="button" aria-label="Previous month" disabled={!canGoPrev} onClick={() => move(-1)} className={calendarNavButtonClass} style={{ "--tanaw-cal-nudge": -1 } as CSSProperties}>
          <ChevronLeft size={17} aria-hidden="true" />
        </button>
        <p key={title} className="tanaw-cal-swap font-display text-(length:--tanaw-fs-lead) font-bold tracking-tight" style={swap} aria-live="polite">
          {title}
        </p>
        <button type="button" aria-label="Next month" disabled={!canGoNext} onClick={() => move(1)} className={calendarNavButtonClass}>
          <ChevronRight size={17} aria-hidden="true" />
        </button>
      </div>
      <div className="grid grid-cols-7 text-center text-(length:--tanaw-fs-caption) font-semibold text-(--tanaw-text-muted)" aria-hidden="true">
        {["Su", "Mo", "Tu", "We", "Th", "Fr", "Sa"].map((day) => (
          <span key={day} className="py-1.5">
            {day}
          </span>
        ))}
      </div>
      <div key={title} className="tanaw-cal-swap grid grid-cols-7 gap-y-1" style={swap} role="group" aria-label={title}>
        {days.map((cell) => {
          const disabled = !cell.inMonth || Boolean(isDisabled?.(cell.iso));
          const isEdge = cell.inMonth && (cell.iso === start || cell.iso === end);
          const inBand = start !== null && end !== null && cell.iso > start && cell.iso < end && cell.inMonth;
          const roundStart = inBand && (cell.weekday === 0 || cell.day === 1);
          const roundEnd = inBand && (cell.weekday === 6 || cell.iso === lastOfMonth);
          const today = cell.inMonth && cell.iso === todayIso;
          return (
            <button
              key={cell.iso}
              type="button"
              disabled={disabled}
              data-chosen={isEdge || undefined}
              data-today={today || undefined}
              aria-pressed={!disabled && (isEdge || inBand)}
              aria-current={today ? "date" : undefined}
              aria-label={parseIsoDate(cell.iso).toLocaleDateString("en-PH", { weekday: "long", month: "long", day: "numeric", year: "numeric" })}
              onClick={() => onPick(cell.iso)}
              className={cn(
                "tanaw-cal-day h-10 rounded-tanaw-sm text-(length:--tanaw-fs-meta) font-semibold tabular-nums pointer-coarse:h-11",
                disabled && "cursor-default",
                inBand && "rounded-none bg-(--tanaw-range-band)",
                roundStart && "rounded-l-tanaw-sm",
                roundEnd && "rounded-r-tanaw-sm",
              )}
            >
              {cell.inMonth ? cell.day : ""}
            </button>
          );
        })}
      </div>
    </div>
  );
}

/* Previous and next month: quiet tinted squares like the kit's other quiet controls, not bordered boxes. */
const calendarNavButtonClass =
  "tanaw-cal-nav grid size-9 place-items-center rounded-tanaw-sm pointer-coarse:size-11 bg-(--tanaw-control-bg) text-(--tanaw-text-secondary) transition-[background-color,color,scale] duration-150 ease-tanaw-out hover:bg-(--tanaw-control-bg-hover) hover:text-(--tanaw-accent-ink) active:scale-(--tanaw-press-scale) disabled:cursor-not-allowed disabled:opacity-40 disabled:hover:bg-(--tanaw-control-bg) disabled:active:scale-100 motion-reduce:transition-none";
