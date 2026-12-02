import { CalendarDays, ChevronDown, ChevronLeft, ChevronRight, Clock } from "lucide-react";
import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState, type CSSProperties, type KeyboardEvent, type ReactNode } from "react";
import { Button } from "../components/Button";
import {
  addCalendarDays,
  calendarViewOf,
  clockHourOptions,
  clockOf,
  clockParts,
  formatCalendarDay,
  formatClockTime,
  isClock,
  isIsoDay,
  joinDateTime,
  monthTitle,
  monthWeeks,
  parseIsoDate,
  philippineTodayIso,
  shiftCalendarView,
  shownHour,
  splitDateTime,
  toIsoDate,
  withHour,
  withPeriod,
  type CalendarView,
  type PickerDateFormat,
  type PickerTimeFormat,
} from "../lib/calendarDate";
import { useExclusivePopupDismissal } from "../lib/popup-dismissal";
import { createPortal } from "react-dom";
import { useAnchoredPosition } from "../lib/anchoredPosition";
import "./DatePicker.css";

const WEEKDAYS = [
  ["Su", "Sunday"],
  ["Mo", "Monday"],
  ["Tu", "Tuesday"],
  ["We", "Wednesday"],
  ["Th", "Thursday"],
  ["Fr", "Friday"],
  ["Sa", "Saturday"],
] as const;
const MINUTES = Array.from({ length: 60 }, (_, minute) => minute);
const pad = (value: number) => String(value).padStart(2, "0");

export type DatePickerProps = {
  /** The field's id, so a `<label htmlFor>` names it. */
  id?: string;
  /** "" for none, `YYYY-MM-DD`, or `YYYY-MM-DDTHH:mm` with `withTime`. */
  value: string;
  onChange: (value: string) => void;
  /** Accessible name of the popover, such as "Choose the first closed day". */
  ariaLabel: string;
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
};

type Draft = { day: string; time: string };

/**
 * A single date, or a date and time, on the dashboard's calendar. The field shows the value; nothing
 * changes until Apply, and Escape or an outside click cancels.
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
}: DatePickerProps) {
  const todayIso = todayProp ?? philippineTodayIso();
  const current: Draft = withTime ? splitDateTime(value) : { day: isIsoDay(value) ? value : "", time: "" };
  const [draft, setDraft] = useState<Draft>({ day: current.day, time: current.time || defaultTime });
  const popup = usePopup();
  const valueId = useId();
  const startDay = current.day || clamp(todayIso, min, max);

  const openPicker = () => {
    setDraft({ day: current.day, time: current.time || defaultTime });
    popup.show();
  };
  const apply = () => {
    if (!draft.day) return;
    onChange(withTime ? joinDateTime(draft.day, draft.time) : draft.day);
    popup.close();
  };
  const clear = () => {
    onChange("");
    popup.close();
  };

  const shown = describe(current, withTime, dateFormat, timeFormat);
  const empty = withTime ? "Choose a date and time" : "Choose a date";

  return (
    <div className={["tanaw-cal", className].filter(Boolean).join(" ")}>
      <button
        ref={popup.triggerRef}
        id={id}
        type="button"
        className="tanaw-cal-trigger"
        disabled={disabled}
        data-exclusive-popup-trigger
        aria-haspopup="dialog"
        aria-expanded={popup.open}
        aria-invalid={invalid || undefined}
        aria-describedby={valueId}
        onClick={() => (popup.open ? popup.close() : openPicker())}
      >
        <CalendarDays size={16} aria-hidden="true" />
        <span id={valueId} className="tanaw-cal-value" data-empty={shown ? undefined : ""}>
          {shown || placeholder || empty}
        </span>
        <ChevronDown size={15} aria-hidden="true" className="tanaw-cal-chevron" />
      </button>
      {popup.open && (
        <Popover popup={popup} ariaLabel={ariaLabel} kind={withTime ? "date-time" : "date"} align={align}>
          <div className="tanaw-cal-body">
            <CalendarMonth
              initialView={calendarViewOf(startDay)}
              selected={draft.day}
              todayIso={todayIso}
              min={min}
              max={max}
              onPick={(day) => setDraft((shownDraft) => ({ ...shownDraft, day }))}
            />
            {withTime && <TimeColumns value={draft.time} timeFormat={timeFormat} label="Time of day" onChange={(time) => setDraft((shownDraft) => ({ ...shownDraft, time }))} />}
          </div>
          <div className="tanaw-cal-foot">
            <p className="tanaw-cal-draft" aria-live="polite">
              {draft.day ? describe(draft, withTime, dateFormat, timeFormat) : empty}
              {withTime && <span className="tanaw-cal-note block">Philippine time</span>}
            </p>
            <div className="tanaw-cal-actions">
              {clearable && value && (
                <Button variant="ghost" size="sm" onClick={clear}>
                  Clear
                </Button>
              )}
              <Button variant="ghost" size="sm" onClick={() => popup.close()}>
                Cancel
              </Button>
              <Button size="sm" onClick={apply} disabled={!draft.day}>
                Apply
              </Button>
            </div>
          </div>
        </Popover>
      )}
    </div>
  );
}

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
  className?: string;
};

/** A time of day from the same hour and minute columns the date-and-time picker shows. */
export function TimePicker({ value, onChange, ariaLabel, timeFormat = "12-hour", invalid = false, disabled = false, align = "left", className }: TimePickerProps) {
  const [draft, setDraft] = useState(value);
  const popup = usePopup();
  const shown = isClock(value) ? formatClockTime(value, timeFormat) : "";

  return (
    <div className={["tanaw-cal", className].filter(Boolean).join(" ")}>
      <button
        ref={popup.triggerRef}
        type="button"
        className="tanaw-cal-trigger"
        disabled={disabled}
        data-exclusive-popup-trigger
        aria-haspopup="dialog"
        aria-expanded={popup.open}
        aria-invalid={invalid || undefined}
        aria-label={`${ariaLabel}: ${shown || "not set"}`}
        onClick={() => {
          if (popup.open) return popup.close();
          setDraft(isClock(value) ? value : "08:00");
          popup.show();
        }}
      >
        <Clock size={15} aria-hidden="true" />
        <span className="tanaw-cal-value" data-empty={shown ? undefined : ""}>
          {shown || "--:--"}
        </span>
      </button>
      {popup.open && (
        <Popover popup={popup} ariaLabel={ariaLabel} kind="time" align={align}>
          <TimeColumns value={draft} timeFormat={timeFormat} label={ariaLabel} onChange={setDraft} />
          <div className="tanaw-cal-foot">
            <p className="tanaw-cal-draft" aria-live="polite">
              {formatClockTime(draft, timeFormat)}
            </p>
            <div className="tanaw-cal-actions">
              <Button variant="ghost" size="sm" onClick={() => popup.close()}>
                Cancel
              </Button>
              <Button
                size="sm"
                onClick={() => {
                  onChange(draft);
                  popup.close();
                }}
              >
                Apply
              </Button>
            </div>
          </div>
        </Popover>
      )}
    </div>
  );
}

type PopupState = ReturnType<typeof usePopup>;

function usePopup() {
  const [open, setOpen] = useState(false);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const close = useCallback((restoreFocus = true) => {
    setOpen(false);
    if (restoreFocus) triggerRef.current?.focus({ preventScroll: true });
  }, []);
  useExclusivePopupDismissal(open, close, triggerRef, panelRef);
  return { open, show: () => setOpen(true), close, triggerRef, panelRef };
}

function Popover({ popup, ariaLabel, kind, align, children }: { popup: PopupState; ariaLabel: string; kind: "date" | "date-time" | "time"; align: "left" | "right"; children: ReactNode }) {
  // Floats in a layer of its own beside the field: below or above, slid inside the window (anchoredPosition.ts).
  useAnchoredPosition(true, popup.triggerRef, popup.panelRef, align);
  // The chosen day (or the first choice) takes focus, so the keyboard starts inside the calendar.
  useEffect(() => {
    const panel = popup.panelRef.current;
    (panel?.querySelector<HTMLElement>('.tanaw-cal-grid [tabindex="0"]') ?? panel?.querySelector<HTMLElement>('[aria-pressed="true"]'))?.focus({ preventScroll: true });
  }, [popup.panelRef]);

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.key === "Escape") {
      event.stopPropagation();
      popup.close();
      return;
    }
    // Focus stays inside while it is open.
    if (event.key !== "Tab") return;
    const focusable = Array.from(event.currentTarget.querySelectorAll<HTMLElement>('button:not([disabled]):not([tabindex="-1"])'));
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

  return createPortal(
    <div ref={popup.panelRef} role="dialog" aria-modal="false" aria-label={ariaLabel} className="tanaw-cal-popover" data-kind={kind} onKeyDown={onKeyDown}>
      {children}
    </div>,
    document.body,
  );
}

function CalendarMonth({ initialView, selected, todayIso, min, max, onPick }: { initialView: CalendarView; selected: string; todayIso: string; min?: string; max?: string; onPick: (day: string) => void }) {
  const [view, setView] = useState(initialView);
  // Which way the last month change went, so the new month slides in from that side.
  const [direction, setDirection] = useState<1 | -1>(1);
  const [focusDay, setFocusDay] = useState(selected || toIsoDate(new Date(initialView.year, initialView.monthIndex, 1)));
  const grid = useRef<HTMLDivElement>(null);
  const moveFocus = useRef(false);
  const blocked = (day: string) => Boolean((min && day < min) || (max && day > max));

  useEffect(() => {
    if (!moveFocus.current) return;
    moveFocus.current = false;
    grid.current?.querySelector<HTMLElement>(`[data-date="${focusDay}"]`)?.focus({ preventScroll: true });
  }, [focusDay, view]);

  const weeks = monthWeeks(view);
  const enabled = weeks.flat().filter((day): day is string => day !== null && !blocked(day));
  const tabStop = enabled.includes(focusDay) ? focusDay : (enabled.find((day) => day === selected) ?? enabled.find((day) => day === todayIso) ?? enabled[0]);
  const lastOfPrev = toIsoDate(new Date(view.year, view.monthIndex, 0));
  const firstOfNext = toIsoDate(new Date(view.year, view.monthIndex + 1, 1));
  const title = monthTitle(view);

  const onGridKey = (event: KeyboardEvent<HTMLDivElement>) => {
    const steps: Record<string, number> = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 };
    if (!(event.key in steps)) return;
    event.preventDefault();
    let next = addCalendarDays(focusDay, steps[event.key]);
    if (min && next < min) next = min;
    if (max && next > max) next = max;
    moveFocus.current = true;
    setFocusDay(next);
    const nextView = calendarViewOf(next);
    if (nextView.year !== view.year || nextView.monthIndex !== view.monthIndex) setDirection(next > focusDay ? 1 : -1);
    setView(nextView);
  };
  const turn = (step: 1 | -1) => {
    setDirection(step);
    setView((shownView) => shiftCalendarView(shownView, step));
  };
  const swap = { "--tanaw-cal-direction": direction } as CSSProperties;

  return (
    <div className="tanaw-cal-month">
      <div className="tanaw-cal-head">
        <button type="button" className="tanaw-cal-nav" aria-label="Previous month" disabled={Boolean(min && lastOfPrev < min)} onClick={() => turn(-1)} style={{ "--tanaw-cal-nudge": -1 } as CSSProperties}>
          <ChevronLeft size={18} aria-hidden="true" />
        </button>
        <span key={title} className="tanaw-cal-title tanaw-cal-swap" style={swap} aria-live="polite">
          {title}
        </span>
        <button type="button" className="tanaw-cal-nav" aria-label="Next month" disabled={Boolean(max && firstOfNext > max)} onClick={() => turn(1)}>
          <ChevronRight size={18} aria-hidden="true" />
        </button>
      </div>
      <div className="tanaw-cal-weekdays" aria-hidden="true">
        {WEEKDAYS.map(([short, long]) => (
          <abbr key={long} title={long}>
            {short}
          </abbr>
        ))}
      </div>
      <div ref={grid} key={title} className="tanaw-cal-grid tanaw-cal-swap" style={swap} role="group" aria-label={`Days of ${title}`} onKeyDown={onGridKey}>
        {weeks.flatMap((week, row) =>
          week.map((day, column) => {
            if (!day) return <span key={`blank-${row}-${column}`} className="tanaw-cal-blank" aria-hidden="true" />;
            return (
              <button
                key={day}
                type="button"
                data-date={day}
                className="tanaw-cal-day"
                disabled={blocked(day)}
                tabIndex={day === tabStop ? 0 : -1}
                aria-pressed={day === selected}
                aria-current={day === todayIso ? "date" : undefined}
                aria-label={parseIsoDate(day).toLocaleDateString("en-PH", { weekday: "long", month: "long", day: "numeric", year: "numeric" })}
                onClick={() => {
                  setFocusDay(day);
                  onPick(day);
                }}
                onFocus={() => setFocusDay(day)}
              >
                <span>{Number(day.slice(8, 10))}</span>
              </button>
            );
          }),
        )}
      </div>
    </div>
  );
}

function TimeColumns({ value, onChange, timeFormat, label }: { value: string; onChange: (clock: string) => void; timeFormat: PickerTimeFormat; label: string }) {
  const parts = clockParts(value);
  return (
    <div className="tanaw-cal-time" role="group" aria-label={label}>
      <TimeWheel heading="Hour" label="Hour" options={clockHourOptions(timeFormat)} chosen={shownHour(parts, timeFormat)} format={(hour) => (timeFormat === "24-hour" ? pad(hour) : String(hour))} onPick={(hour) => onChange(clockOf(withHour(parts, hour, timeFormat)))} />
      <TimeWheel heading="Min" label="Minute" options={MINUTES} chosen={parts.minute} format={pad} onPick={(minute) => onChange(clockOf({ ...parts, minute }))} />
      {timeFormat === "12-hour" && (
        <TimeWheel heading="" label="AM or PM" options={[0, 1]} chosen={parts.hour < 12 ? 0 : 1} format={(half) => (half === 0 ? "AM" : "PM")} onPick={(half) => onChange(clockOf(withPeriod(parts, half === 0 ? "AM" : "PM")))} />
      )}
    </div>
  );
}

/** How long the wheel must rest before the value in the middle is chosen. */
const SETTLE_MS = 140;

function prefersReducedMotion() {
  return typeof window !== "undefined" && window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
}

/** Scrolls a wheel so its chosen value sits in the middle band. */
function centerChoice(wheel: HTMLElement | null, behavior: ScrollBehavior) {
  const item = wheel?.querySelector<HTMLElement>('[aria-pressed="true"]');
  if (!wheel || !item) return;
  wheel.scrollTo({ top: item.offsetTop - wheel.clientHeight / 2 + item.offsetHeight / 2, behavior });
}

function TimeWheel({ label, heading, options, chosen, format, onPick }: { label: string; heading: string; options: number[]; chosen: number; format: (option: number) => string; onPick: (option: number) => void }) {
  const list = useRef<HTMLDivElement>(null);
  const settle = useRef(0);
  // True while the person swipes or drags the wheel; the wheel's own glides to a
  // chosen value never choose anything themselves.
  const turning = useRef(false);
  const startTurning = () => {
    turning.current = true;
  };

  // In the middle the moment the picker opens, then glide there whenever the choice changes.
  // Block bodies: a scroll call can return a value, and React would run it as the clean-up.
  useLayoutEffect(() => {
    centerChoice(list.current, "auto");
  }, []);
  useEffect(() => {
    centerChoice(list.current, prefersReducedMotion() ? "auto" : "smooth");
  }, [chosen]);
  useEffect(() => () => window.clearTimeout(settle.current), []);

  // A mouse wheel moves one value per notch, and a trackpad one value per row of travel, rather than
  // however far the page would scroll. Touch swipes scroll natively and settle on the middle value.
  const latest = useRef({ options, chosen, onPick });
  useEffect(() => {
    latest.current = { options, chosen, onPick };
  });
  useEffect(() => {
    const wheel = list.current;
    if (!wheel) return undefined;
    let travel = 0;
    // Notches can arrive faster than the choice re-renders, so count on from the last value picked.
    let cursor: number | null = null;
    let rest = 0;
    const onWheel = (event: WheelEvent) => {
      if (event.ctrlKey || Math.abs(event.deltaY) < Math.abs(event.deltaX)) return;
      event.preventDefault();
      const row = wheel.querySelector<HTMLElement>("[data-option]")?.offsetHeight || 40;
      // Mouse wheels report whole notches (lines, pages, or about 100px each); trackpads report small
      // pixel deltas that add up.
      const notches = event.deltaMode === 1 ? Math.abs(event.deltaY) / 3 : event.deltaMode === 2 ? Math.abs(event.deltaY) * 5 : Math.abs(event.deltaY) >= 50 ? Math.abs(event.deltaY) / 100 : 0;
      travel = notches > 0 ? Math.sign(event.deltaY) * Math.max(1, Math.round(notches)) * row : travel + event.deltaY;
      if (Math.abs(travel) < row) return;
      const step = Math.trunc(travel / row);
      travel -= step * row;
      const { options: values, chosen, onPick: pick } = latest.current;
      const current = cursor ?? chosen;
      const next = values[Math.min(values.length - 1, Math.max(0, values.indexOf(current) + step))];
      window.clearTimeout(rest);
      rest = window.setTimeout(() => {
        cursor = null;
      }, 300);
      if (next === undefined || next === current) return;
      cursor = next;
      pick(next);
    };
    wheel.addEventListener("wheel", onWheel, { passive: false });
    return () => {
      window.clearTimeout(rest);
      wheel.removeEventListener("wheel", onWheel);
    };
  }, []);

  // Once a turned wheel rests, the value in the middle band is the choice.
  const onScroll = () => {
    if (!turning.current) return;
    window.clearTimeout(settle.current);
    settle.current = window.setTimeout(() => {
      const wheel = list.current;
      turning.current = false;
      if (!wheel) return;
      const middle = wheel.scrollTop + wheel.clientHeight / 2;
      let nearest = chosen;
      let distance = Infinity;
      for (const item of wheel.querySelectorAll<HTMLElement>("[data-option]")) {
        const gap = Math.abs(item.offsetTop + item.offsetHeight / 2 - middle);
        if (gap < distance) {
          distance = gap;
          nearest = Number(item.dataset.option);
        }
      }
      if (nearest !== chosen) onPick(nearest);
    }, SETTLE_MS);
  };

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const index = options.indexOf(chosen);
    const targets: Record<string, number> = { ArrowUp: index - 1, ArrowDown: index + 1, Home: 0, End: options.length - 1, PageUp: index - 5, PageDown: index + 5 };
    if (!(event.key in targets)) return;
    event.preventDefault();
    const next = options[Math.min(options.length - 1, Math.max(0, targets[event.key]))];
    if (next === undefined || next === chosen) return;
    onPick(next);
    requestAnimationFrame(() => list.current?.querySelector<HTMLElement>(`[data-option="${next}"]`)?.focus({ preventScroll: true }));
  };

  return (
    <div className="tanaw-cal-time-column">
      <span className="tanaw-cal-time-heading" aria-hidden="true">
        {heading}
      </span>
      <div className="tanaw-time-wheel-frame relative">
        <span className="tanaw-time-wheel-band" aria-hidden="true" />
        <div ref={list} role="group" aria-label={label} className="tanaw-time-wheel" onScroll={onScroll} onKeyDown={onKeyDown} onTouchStart={startTurning} onPointerDown={startTurning}>
          {options.map((option) => {
            const selected = option === chosen;
            return (
              <button
                key={option}
                type="button"
                data-option={option}
                tabIndex={selected ? 0 : -1}
                aria-pressed={selected}
                aria-label={`${label} ${format(option)}`}
                onClick={() => {
                  turning.current = false;
                  onPick(option);
                }}
                className="tanaw-time-wheel-option"
              >
                {format(option)}
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}

function describe(draft: Draft, withTime: boolean, dateFormat: PickerDateFormat, timeFormat: PickerTimeFormat) {
  if (!draft.day) return "";
  const day = formatCalendarDay(draft.day, dateFormat);
  return withTime && draft.time ? `${day}, ${formatClockTime(draft.time, timeFormat)}` : day;
}

function clamp(day: string, min?: string, max?: string) {
  if (min && day < min) return min;
  if (max && day > max) return max;
  return day;
}
