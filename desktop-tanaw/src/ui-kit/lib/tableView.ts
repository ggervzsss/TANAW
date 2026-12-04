/*
 * Sorting and paging for the desktop app's record tables. Every table sorts the whole filtered list and then
 * shows one page of it, so the order a reader picks holds across pages and survives a new search.
 */

/** Rows per page unless a table has a reason to show more. Five keeps a table, its header and its filters in one screen. */
export const DEFAULT_PAGE_SIZE = 5;

export type SortDirection = "ascending" | "descending";

/** The column a table is sorted by, and which way. */
export type TableSort<Key extends string = string> = { key: Key; direction: SortDirection };

/** A value a column sorts by. Empty values (null, undefined, "", NaN) always sort last, whichever way. */
export type SortValue = string | number | boolean | Date | null | undefined;

/** How to read each sortable column's value from a row. */
export type SortAccessors<Row, Key extends string> = Record<Key, (row: Row) => SortValue>;

const collator = new Intl.Collator("en", { numeric: true, sensitivity: "base" });

function isEmpty(value: SortValue): value is null | undefined {
  if (value === null || value === undefined) return true;
  if (typeof value === "string") return value.trim() === "";
  if (typeof value === "number") return Number.isNaN(value);
  if (value instanceof Date) return Number.isNaN(value.getTime());
  return false;
}

function comparable(value: Exclude<SortValue, null | undefined>): string | number {
  if (value instanceof Date) return value.getTime();
  if (typeof value === "boolean") return value ? 1 : 0;
  return value;
}

/**
 * Compares two column values ascending: numbers and dates by size, text by the reader's alphabet with
 * numbers inside text in number order ("Unit 2" before "Unit 10"). Mixed kinds compare as text.
 */
export function compareSortValues(left: SortValue, right: SortValue): number {
  const leftEmpty = isEmpty(left);
  const rightEmpty = isEmpty(right);
  if (leftEmpty || rightEmpty) return Number(leftEmpty) - Number(rightEmpty);
  const a = comparable(left);
  const b = comparable(right);
  if (typeof a === "number" && typeof b === "number") return a - b;
  return collator.compare(String(a), String(b));
}

/**
 * The rows in the chosen order. The sort is stable, so rows that tie keep the order they came in (the
 * table's own default order), and empty values stay at the end in both directions.
 */
export function sortRows<Row, Key extends string>(rows: readonly Row[], accessors: SortAccessors<Row, Key>, sort: TableSort<Key> | null | undefined): Row[] {
  if (!sort) return [...rows];
  const read = accessors[sort.key];
  if (!read) return [...rows];
  const sign = sort.direction === "ascending" ? 1 : -1;
  return rows
    .map((row, index) => ({ row, index, value: read(row) }))
    .sort((left, right) => {
      const leftEmpty = isEmpty(left.value);
      const rightEmpty = isEmpty(right.value);
      if (leftEmpty !== rightEmpty) return leftEmpty ? 1 : -1;
      return sign * compareSortValues(left.value, right.value) || left.index - right.index;
    })
    .map((entry) => entry.row);
}

/** The `aria-sort` for a column header: its direction when the table is sorted by it, otherwise nothing. */
export function ariaSortFor<Key extends string>(sort: TableSort<Key> | null | undefined, key: Key): SortDirection | undefined {
  return sort?.key === key ? sort.direction : undefined;
}

/**
 * The sort after a click on a column header: the same column turns around; another column starts in its
 * first direction (ascending unless the column says otherwise, such as newest first for dates).
 */
export function nextSort<Key extends string>(current: TableSort<Key> | null | undefined, key: Key, firstDirection: SortDirection = "ascending"): TableSort<Key> {
  if (current?.key === key) return { key, direction: current.direction === "ascending" ? "descending" : "ascending" };
  return { key, direction: firstDirection };
}

export type TablePage<Row> = {
  /** The page shown, 1-based and never past the last page. */
  page: number;
  pageCount: number;
  /** The rows on this page. */
  rows: Row[];
  /** 1-based position of the first and last row on this page; both 0 when there are no rows. */
  first: number;
  last: number;
  total: number;
};

/** One page of rows. A page past the end (after a filter narrowed the list) shows the last page instead. */
export function pageOf<Row>(rows: readonly Row[], page: number, pageSize: number = DEFAULT_PAGE_SIZE): TablePage<Row> {
  const size = Math.max(1, Math.floor(pageSize));
  const pageCount = Math.max(1, Math.ceil(rows.length / size));
  const current = Math.min(Math.max(1, Math.floor(page) || 1), pageCount);
  const start = (current - 1) * size;
  const pageRows = rows.slice(start, start + size);
  return { page: current, pageCount, rows: pageRows, first: pageRows.length ? start + 1 : 0, last: start + pageRows.length, total: rows.length };
}

/**
 * The line beside the page controls: "Showing 6–10 of 23 enterprises", or "Showing 3 enterprises" when they
 * fit on one page. `noun` is the singular and plural of what the table lists.
 */
export function pageSummary(page: Pick<TablePage<unknown>, "first" | "last" | "total" | "pageCount">, noun: readonly [singular: string, plural: string]): string {
  const total = page.total.toLocaleString("en-US");
  const name = page.total === 1 ? noun[0] : noun[1];
  if (page.total === 0) return `Showing 0 ${noun[1]}`;
  if (page.pageCount === 1) return `Showing ${total} ${name}`;
  return `Showing ${page.first.toLocaleString("en-US")}–${page.last.toLocaleString("en-US")} of ${total} ${name}`;
}
