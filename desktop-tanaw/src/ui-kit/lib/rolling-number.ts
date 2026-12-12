/*
 * The arithmetic behind RollingNumber (components/RollingNumber.tsx), kept apart so the component file
 * exports only components. Each digit is a column over a strip of the figures 0-9 written three
 * times; the column rests on the middle run.
 */
export const RUNS = 3;
export const CELLS = RUNS * 10;
export const STRIP = Array.from({ length: CELLS }, (_, cell) => cell % 10).join("\n");
export const restingCell = (digit: number) => 10 + digit;
export const stripAt = (cell: number) => `translateY(${(-cell / CELLS) * 100}%)`;

export const defaultFormat = (value: number) => value.toLocaleString("en-US");

/** The number a formatted figure stands for, to tell whether it went up or down. */
export function figureValue(text: string): number | null {
  const cleaned = text.replace(/[^\d.-]/g, "");
  if (!/\d/.test(cleaned)) return null;
  const value = Number(cleaned);
  return Number.isFinite(value) ? value : null;
}

/**
 * Where the strip should roll to: the next cell showing `digit` going `direction` from where it
 * stands now (`from`, a cell, perhaps between two while a roll is under way). The start is first
 * moved onto the middle run, which looks the same, so the target stays on the strip.
 */
export function rollTarget(from: number, digit: number, direction: 1 | -1): { from: number; to: number } {
  let start = from;
  while (start >= 20) start -= 10;
  while (start < 10) start += 10;
  let to = restingCell(digit);
  if (direction > 0 && to <= start) to += 10;
  if (direction < 0 && to >= start) to -= 10;
  return { from: start, to };
}
