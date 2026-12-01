export function isSameReportingMonth(first: string, second: string) {
  return reportingMonthKey(first) === reportingMonthKey(second);
}

export function formatReportingPeriodLabel(value: string) {
  const reportingMonth = parseReportingMonth(value);
  if (!reportingMonth) return value;

  return `${MONTH_LABELS[reportingMonth.monthIndex]} ${reportingMonth.year}`;
}

export function reportingMonthKey(value: string) {
  const normalizedValue = value.trim();
  const reportingMonth = parseReportingMonth(normalizedValue);
  if (!reportingMonth) return normalizedValue.toLowerCase();
  return `${reportingMonth.year}-${String(reportingMonth.monthIndex + 1).padStart(2, "0")}`;
}

export function reportingMonthSortValue(value: string) {
  const reportingMonth = parseReportingMonth(value);
  if (!reportingMonth) return Number.NEGATIVE_INFINITY;
  return reportingMonth.year * 12 + reportingMonth.monthIndex;
}

function parseReportingMonth(value: string) {
  const normalizedValue = value.trim();
  const monthYearMatch = /^(January|February|March|April|May|June|July|August|September|October|November|December)\s+(\d{4})$/.exec(normalizedValue);
  if (monthYearMatch) {
    return monthValue(monthYearMatch[1], monthYearMatch[2]);
  }

  return null;
}

function monthValue(monthLabel: string, yearLabel: string) {
  const monthIndex = MONTH_INDEX_BY_LABEL[monthLabel.slice(0, 3).toLowerCase()];
  const year = Number(yearLabel);
  if (typeof monthIndex !== "number" || !Number.isInteger(year)) return null;
  return { monthIndex, year };
}

const MONTH_LABELS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"] as const;

const MONTH_INDEX_BY_LABEL: Partial<Record<string, number>> = {
  jan: 0,
  feb: 1,
  mar: 2,
  apr: 3,
  may: 4,
  jun: 5,
  jul: 6,
  aug: 7,
  sep: 8,
  oct: 9,
  nov: 10,
  dec: 11,
};

/** A reporting period choice in the Report History filter: one month, a whole year, or every period. */
export type ReportingPeriodChoice = { kind: "month"; year: number; monthIndex: number } | { kind: "year"; year: number } | { kind: "all" };

/** The month and year of a "June 2026" label, or null for anything else. */
export function reportingMonthOf(value: string) {
  return parseReportingMonth(value);
}

/** True when a report's period falls in the chosen month or year, or always for every period. */
export function matchesReportingPeriodChoice(period: string, choice: ReportingPeriodChoice) {
  if (choice.kind === "all") return true;
  const month = parseReportingMonth(period);
  if (!month) return false;
  return month.year === choice.year && (choice.kind === "year" || month.monthIndex === choice.monthIndex);
}

/** "June 2026", "This year (2026)", "All of 2025" or "All periods". */
export function formatReportingPeriodChoice(choice: ReportingPeriodChoice, thisYear: number) {
  if (choice.kind === "all") return "All periods";
  if (choice.kind === "year") return choice.year === thisYear ? `This year (${choice.year})` : `All of ${choice.year}`;
  return `${MONTH_LABELS[choice.monthIndex]} ${choice.year}`;
}

/** The earliest and latest months among the periods, or null when none is a month. */
export function reportingMonthBounds(periods: readonly string[]) {
  const months = periods.map(parseReportingMonth).filter((month): month is { monthIndex: number; year: number } => month !== null);
  if (months.length === 0) return null;
  const sorted = [...months].sort((left, right) => left.year * 12 + left.monthIndex - (right.year * 12 + right.monthIndex));
  return { first: sorted[0], last: sorted[sorted.length - 1] };
}
