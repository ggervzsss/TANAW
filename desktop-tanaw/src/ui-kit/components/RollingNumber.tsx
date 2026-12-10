import { useReducedMotion } from "motion/react";
import { useLayoutEffect, useRef, useState } from "react";
import { cn } from "../lib/cn";
import { ROLL_MS, easeOutCss } from "../lib/motion";
import { CELLS, STRIP, defaultFormat, figureValue, restingCell, rollTarget, stripAt } from "../lib/rolling-number";

export type RollingNumberProps = {
  /** A count, or a figure already formatted ("1,284", "+12", "98%"). Only its digits roll. */
  value: number | string;
  /** How a number is written; thousands separators by default. Ignored for strings. */
  format?: (value: number) => string;
  className?: string;
};

/*
 * Each digit is a column: its own figure, laid out invisibly so the column keeps the exact width,
 * height and baseline of plain text, and over it a strip of the figures 0-9 written three times,
 * clipped to one line. The column rests on the middle run; a roll that passes 9 going up (or 0 going
 * down) carries on into the run above or below, then quietly settles back onto the middle run.
 */
function DigitColumn({ digit, from, direction }: { digit: number; from: number | null; direction: 1 | -1 }) {
  const strip = useRef<HTMLSpanElement>(null);
  // The digit it last rolled to; null for a column that has just appeared (a figure that grew a place).
  const shown = useRef<number | null>(from);

  useLayoutEffect(() => {
    const element = strip.current;
    const previous = shown.current;
    shown.current = digit;
    if (!element || typeof element.animate !== "function" || previous === digit) return;
    const running = element.getAnimations();
    if (previous === null && running.length === 0) {
      // A new leading place rises into view.
      element.animate(
        [
          { transform: stripAt(restingCell(digit) + 0.6 * direction), opacity: 0 },
          { transform: stripAt(restingCell(digit)), opacity: 1 },
        ],
        { duration: ROLL_MS, easing: easeOutCss },
      );
      return;
    }
    // A new reading during a roll carries on from wherever the strip is, never from a jump.
    let current = restingCell(previous ?? digit);
    if (running.length > 0) {
      const cell = element.offsetHeight / CELLS;
      const transform = getComputedStyle(element).transform;
      if (cell > 0 && transform && transform !== "none") current = -new DOMMatrixReadOnly(transform).m42 / cell;
      for (const animation of running) animation.cancel();
    }
    const { from: start, to } = rollTarget(current, digit, direction);
    const column = element.parentElement;
    column?.setAttribute("data-rolling", "");
    const animation = element.animate([{ transform: stripAt(start) }, { transform: stripAt(to) }], { duration: ROLL_MS, easing: easeOutCss });
    animation.onfinish = () => column?.removeAttribute("data-rolling");
  }, [digit, direction]);

  return (
    <span className="tanaw-digit">
      <span className="tanaw-digit__sizer">{digit}</span>
      <span ref={strip} className="tanaw-digit__strip" style={{ transform: stripAt(restingCell(digit)) }}>
        {STRIP}
      </span>
    </span>
  );
}

const isDigit = (character: string | undefined) => character !== undefined && character >= "0" && character <= "9";

/**
 * A figure whose digits roll to a new reading: only the places that change move, up when the
 * figure rises and down when it falls, so the eye catches what changed without the number
 * blinking. The first reading shows as plain text, and so does every reading under reduced motion.
 * A new reading arriving mid-roll retargets the roll from where it is, so quick live updates never
 * queue up or show a stale figure. Screen readers and copying read the plain figure.
 */
export function RollingNumber({ value, format = defaultFormat, className }: RollingNumberProps) {
  const text = typeof value === "number" ? format(value) : value;
  const reduceMotion = useReducedMotion();
  const [reading, setReading] = useState({ text, previous: null as string | null, direction: 1 as 1 | -1 });
  if (reading.text !== text) {
    const before = figureValue(reading.text);
    const after = figureValue(text);
    setReading({ text, previous: reading.text, direction: before !== null && after !== null && after < before ? -1 : 1 });
  }

  if (reading.previous === null || reduceMotion) return <span className={cn("tanaw-rolling-number", className)}>{text}</span>;

  const previous = reading.previous;
  const characters = Array.from(text);
  const before = Array.from(previous);
  return (
    <span className={cn("tanaw-rolling-number", className)}>
      <span className="sr-only">{text}</span>
      <span aria-hidden="true" className="tanaw-rolling-number__figure">
        {characters.map((character, index) => {
          // Places are matched from the right, so the ones stay the ones when the figure grows.
          const place = characters.length - 1 - index;
          const was = before[before.length - 1 - place];
          if (!isDigit(character)) return <span key={`s${place}`}>{character}</span>;
          return <DigitColumn key={`d${place}`} digit={Number(character)} from={isDigit(was) ? Number(was) : null} direction={reading.direction} />;
        })}
      </span>
    </span>
  );
}
