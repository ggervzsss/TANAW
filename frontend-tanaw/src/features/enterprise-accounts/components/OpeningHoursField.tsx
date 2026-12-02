import { ChevronDown, Plus, X } from "lucide-react";
import { useSystemDisplayPreferences } from "@/shared/providers/systemDisplayPreferences";
import { TimePicker, cn, controlClassName } from "@/shared/ui-kit";
import { MAX_PERIODS_PER_DAY, WEEKDAYS, dayHours, setDayHours, weekdayLabels, type DayMode, type OpeningHours, type Weekday } from "../model/openingHours";

/** The kit's soft tinted field, compact for a row of times. */
const control = cn(controlClassName, "rounded-tanaw-sm h-10 w-auto px-2.5 text-(length:--tanaw-fs-body,1rem) tabular-nums");
/** On phones each time takes half the row, at a full thumb's height. */
const timeOnPhone = "max-sm:min-w-0 max-sm:flex-1";
const timeTrigger = "w-32 max-sm:h-11 max-sm:w-full pointer-coarse:h-11";

/**
 * Opening hours, day by day: closed, open 24 hours, or one or more opening periods. TANAW only
 * shows a place as offline during these hours.
 */
export function OpeningHoursField({ value, onChange, error }: { value: OpeningHours; onChange: (value: OpeningHours) => void; error?: string }) {
  const { timeFormat } = useSystemDisplayPreferences();
  const update = (day: Weekday, mode: DayMode, periods = dayHours(value, day).periods ?? []) =>
    onChange(setDayHours(value, { day, mode, periods: mode === "hours" ? (periods.length ? periods : [{ open: "08:00", close: "17:00" }]) : [] }));

  return (
    <fieldset data-field-name="openingHours" className="m-0 min-w-0 border-0 p-0 md:col-span-2">
      <legend className="mb-1 p-0 text-(length:--tanaw-fs-meta,0.875rem) font-medium text-(--tanaw-text-secondary)">Opening hours</legend>
      <p className="text-(length:--tanaw-fs-meta,0.875rem) text-(--tanaw-text-secondary)">TANAW shows a place as offline only while it is open. A midday break is two opening times on the same day.</p>
      <div className="mt-2 divide-y divide-(--tanaw-border-soft) border-y border-(--tanaw-border-soft)">
        {WEEKDAYS.map((day) => {
          const entry = dayHours(value, day);
          const periods = entry.periods ?? [];
          return (
            <div
              key={day}
              className="grid gap-2 py-2.5 max-sm:grid-cols-[minmax(0,1fr)_minmax(0,10.5rem)] max-sm:items-center max-sm:gap-y-2.5 max-sm:py-3.5 sm:grid-cols-[7.5rem_11rem_minmax(0,1fr)] sm:items-center"
            >
              <span className="text-(length:--tanaw-fs-body,1rem) font-semibold text-(--tanaw-text)">{weekdayLabels[day]}</span>
              <span className="group relative flex items-center">
                <select
                  aria-label={`${weekdayLabels[day]} hours`}
                  value={entry.mode}
                  onChange={(event) => update(day, event.target.value as DayMode)}
                  className={cn(control, "w-full cursor-pointer appearance-none pr-8 font-medium max-sm:h-11")}
                >
                  <option value="hours">Open</option>
                  <option value="open24h">Open 24 hours</option>
                  <option value="closed">Closed</option>
                </select>
                <ChevronDown
                  size={14}
                  aria-hidden="true"
                  className="ease-tanaw-out pointer-events-none absolute right-2.5 text-(--tanaw-text-muted) transition-[translate,color] duration-200 group-focus-within:text-(--tanaw-accent-ink) group-hover:translate-y-px group-hover:text-(--tanaw-text) motion-reduce:transition-none motion-reduce:group-hover:translate-y-0"
                />
              </span>
              {entry.mode === "hours" ? (
                <div className="flex flex-wrap items-center gap-2 max-sm:col-span-2">
                  {periods.map((period, index) => (
                    <span key={index} className="inline-flex items-center gap-1.5 max-sm:flex max-sm:w-full max-sm:gap-2">
                      <TimePicker
                        ariaLabel={`${weekdayLabels[day]} opening time ${index + 1}`}
                        value={period.open}
                        timeFormat={timeFormat}
                        className={timeOnPhone}
                        triggerClassName={timeTrigger}
                        onChange={(clock) =>
                          update(
                            day,
                            "hours",
                            periods.map((item, at) => (at === index ? { ...item, open: clock } : item)),
                          )
                        }
                      />
                      <span className="text-(length:--tanaw-fs-meta,0.875rem) text-(--tanaw-text-muted)">to</span>
                      <TimePicker
                        ariaLabel={`${weekdayLabels[day]} closing time ${index + 1}`}
                        value={period.close}
                        timeFormat={timeFormat}
                        align="right"
                        className={timeOnPhone}
                        triggerClassName={timeTrigger}
                        onChange={(clock) =>
                          update(
                            day,
                            "hours",
                            periods.map((item, at) => (at === index ? { ...item, close: clock } : item)),
                          )
                        }
                      />
                      {periods.length > 1 && (
                        <button
                          type="button"
                          aria-label={`Remove ${weekdayLabels[day]} opening time ${index + 1}`}
                          onClick={() =>
                            update(
                              day,
                              "hours",
                              periods.filter((_, at) => at !== index),
                            )
                          }
                          className="ease-tanaw-out flex shrink-0 items-center justify-center rounded-full p-1 text-(--tanaw-text-muted) transition-[background-color,color,scale] duration-200 hover:bg-(--tanaw-tonal-danger) hover:text-(--tanaw-danger) active:scale-90 motion-reduce:transition-none max-sm:size-11 pointer-coarse:size-11"
                        >
                          <X size={14} aria-hidden="true" />
                        </button>
                      )}
                    </span>
                  ))}
                  {periods.length < MAX_PERIODS_PER_DAY && (
                    <button
                      type="button"
                      onClick={() => update(day, "hours", [...periods, { open: "13:00", close: "17:00" }])}
                      className="group/add rounded-tanaw-sm ease-tanaw-out -mx-1.5 inline-flex min-h-8 items-center gap-1 px-1.5 text-(length:--tanaw-fs-meta,0.875rem) font-semibold text-(--tanaw-accent-ink) transition-colors duration-200 hover:bg-(--tanaw-control-bg) focus-visible:outline-2 focus-visible:outline-(--tanaw-focus-ring) max-sm:min-h-11 pointer-coarse:min-h-11"
                    >
                      <Plus size={13} aria-hidden="true" className="ease-tanaw-out transition-transform duration-200 group-hover/add:rotate-90 motion-reduce:transition-none" />
                      Add a break
                    </button>
                  )}
                </div>
              ) : (
                <span className="text-(length:--tanaw-fs-meta,0.875rem) text-(--tanaw-text-secondary) max-sm:hidden">{entry.mode === "closed" ? "Closed all day" : "Open all day"}</span>
              )}
            </div>
          );
        })}
      </div>
      {error && <p className="mt-2 text-(length:--tanaw-fs-meta,0.875rem) font-medium text-(--tanaw-error)">{error}</p>}
    </fieldset>
  );
}
