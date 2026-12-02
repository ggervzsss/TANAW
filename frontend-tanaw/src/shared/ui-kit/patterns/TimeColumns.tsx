import { useEffect, useLayoutEffect, useRef, type KeyboardEvent } from "react";
import { cn } from "../lib/cn";
import { clockHourOptions, clockOf, clockParts, shownHour, withHour, withPeriod, type PickerTimeFormat } from "../lib/calendarDate";

export type TimeColumnsProps = {
  /** A 24-hour `HH:mm` time. */
  value: string;
  onChange: (clock: string) => void;
  timeFormat?: PickerTimeFormat;
  /** Accessible name prefix, such as "Start time". */
  label?: string;
  className?: string;
};

const MINUTES = Array.from({ length: 60 }, (_, minute) => minute);
const pad = (value: number) => String(value).padStart(2, "0");
/** How long the wheel must rest before the value in the middle is chosen. */
const SETTLE_MS = 140;

/**
 * Hour, minute and (on a 12-hour clock) AM / PM as wheels: each column scrolls without a visible
 * scrollbar, snaps a value to the middle band, and the value resting there is the chosen one, whether
 * it got there by the wheel, a touch swipe, a click or the arrow keys. Each column is one Tab stop.
 */
export function TimeColumns({ value, onChange, timeFormat = "12-hour", label = "Time", className }: TimeColumnsProps) {
  const parts = clockParts(value);
  return (
    <div className={cn("flex gap-1", className)} role="group" aria-label={label}>
      <TimeWheel
        label="Hour"
        heading="Hour"
        options={clockHourOptions(timeFormat)}
        chosen={shownHour(parts, timeFormat)}
        format={(option) => (timeFormat === "24-hour" ? pad(option) : String(option))}
        onPick={(option) => onChange(clockOf(withHour(parts, option, timeFormat)))}
      />
      <TimeWheel label="Minute" heading="Min" options={MINUTES} chosen={parts.minute} format={pad} onPick={(minute) => onChange(clockOf({ ...parts, minute }))} />
      {timeFormat === "12-hour" && (
        <TimeWheel
          label="AM or PM"
          heading=""
          options={[0, 1]}
          chosen={parts.hour < 12 ? 0 : 1}
          format={(half) => (half === 0 ? "AM" : "PM")}
          onPick={(half) => onChange(clockOf(withPeriod(parts, half === 0 ? "AM" : "PM")))}
        />
      )}
    </div>
  );
}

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
    <div className="flex w-14 flex-col">
      <span className="h-7 text-center text-(length:--tanaw-fs-caption) leading-7 font-semibold text-(--tanaw-text-muted)" aria-hidden="true">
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
                className={cn("tanaw-time-wheel-option", selected && "is-chosen")}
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
