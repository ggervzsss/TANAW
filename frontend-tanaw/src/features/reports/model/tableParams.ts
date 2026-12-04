import { DEFAULT_PAGE_SIZE, type SortDirection, type TableSort } from "@/shared/ui-kit/lib/tableView";

/*
 * A report table's order and page live in the address beside its filters: `?sort=sent&dir=desc&page=2`.
 * The table's own order and the first page are left out, so a plain address opens the plain table and a
 * shared link opens the same rows in the same order.
 */

/** The sort the address asks for, or the table's own order when it names no column this table sorts by. */
export function parseTableSort<Key extends string>(params: URLSearchParams, keys: readonly Key[], fallback: TableSort<Key>, firstDirections: Partial<Record<Key, SortDirection>> = {}): TableSort<Key> {
  const key = keys.find((item) => item === params.get("sort"));
  if (!key) return fallback;
  const dir = params.get("dir");
  const direction: SortDirection = dir === "asc" ? "ascending" : dir === "desc" ? "descending" : (firstDirections[key] ?? "ascending");
  return { key, direction };
}

/** The address params for a sort; the table's own order leaves both out. */
export function tableSortParams<Key extends string>(sort: TableSort<Key>, fallback: TableSort<Key>): { sort: string | null; dir: string | null } {
  if (sort.key === fallback.key && sort.direction === fallback.direction) return { sort: null, dir: null };
  return { sort: sort.key, dir: sort.direction === "ascending" ? "asc" : "desc" };
}

/** `?page=2`. A missing, first or unreadable page is page 1; a page past the end shows the last one (pageOf). */
export function parsePageParam(params: URLSearchParams): number {
  const page = Number(params.get("page"));
  return Number.isInteger(page) && page > 1 ? page : 1;
}

/** The `page` param for a page; the first page leaves it out. */
export function pageParam(page: number): string | null {
  return page > 1 ? String(page) : null;
}

/**
 * The page to show: the one that holds the row a link opened (a report in its dialog, say), so the row is
 * in view when the dialog closes; otherwise the page the address names. `rows` are in the table's order.
 */
export function pageForTarget<Row>(rows: readonly Row[], isTarget: ((row: Row) => boolean) | null, page: number, pageSize = DEFAULT_PAGE_SIZE): number {
  const index = isTarget ? rows.findIndex(isTarget) : -1;
  return index >= 0 ? Math.floor(index / pageSize) + 1 : page;
}
