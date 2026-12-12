/**
 * Axis labels that fit the width a chart has. A chart of `count` periods drawn across `plotWidth`
 * pixels labels every period while each label has `minGap` pixels to itself, and otherwise every
 * second, third, fourth... period, always on a whole step from the first one, so the gaps between
 * labels stay equal and say the same thing everywhere on the axis (no "1 PM, 7 PM" jump at the
 * end). The data is never thinned: every period is still drawn and can be pointed at.
 *
 * Steps come from a list of round numbers for the period ("every 3 hours", "every 7 days"); past
 * the list, the step is just large enough.
 */

/** Round steps for hourly axes: every 1, 2, 3, 4, 6 or 12 hours. */
export const HOUR_STEPS = [1, 2, 3, 4, 6, 12] as const;
/** Round steps for daily axes: every 1, 2 or 3 days, every 5, weekly, fortnightly. */
export const DAY_STEPS = [1, 2, 3, 5, 7, 14] as const;
/** Round steps for monthly axes: every month, two, quarter, half year. */
export const MONTH_STEPS = [1, 2, 3, 6] as const;

export type TickOptions = {
  /** The least room one label needs, label and breathing space together (pixels). */
  minGap?: number;
  /** The round steps to choose from, smallest first. */
  steps?: readonly number[];
};

/** How many periods apart the labels sit: the smallest round step that leaves each label `minGap`. */
export function tickStep(count: number, plotWidth: number, { minGap = 52, steps = [1, 2, 3, 4, 5, 6, 10, 12] }: TickOptions = {}): number {
  if (count <= 1 || plotWidth <= 0) return 1;
  const spacing = plotWidth / (count - 1);
  const needed = Math.max(1, Math.ceil(minGap / spacing - 1e-9));
  return steps.find((step) => step >= needed) ?? needed;
}

/** The indices of the periods that carry a label: 0, step, 2 x step... up to the last period. */
export function evenTickIndices(count: number, plotWidth: number, options: TickOptions = {}): number[] {
  if (count <= 0) return [];
  const step = tickStep(count, plotWidth, options);
  const indices: number[] = [];
  for (let index = 0; index < count; index += step) indices.push(index);
  return indices;
}
