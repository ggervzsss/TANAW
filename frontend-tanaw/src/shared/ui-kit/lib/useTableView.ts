import { useCallback, useMemo, useState } from "react";
import { DEFAULT_PAGE_SIZE, nextSort, pageOf, sortRows, type SortAccessors, type SortDirection, type TablePage, type TableSort } from "./tableView";

export type TableViewOptions<Row, Key extends string> = {
  /** The filtered rows, in the table's default order. */
  rows: readonly Row[];
  /** How to read each sortable column. Keep it stable (a module constant or a memo), or the sort reruns every render. */
  accessors: SortAccessors<Row, Key>;
  /** The order the table opens in, matching how its rows arrive, so the header shows it. Leave out for no column. */
  initialSort?: TableSort<Key> | null;
  pageSize?: number;
  /**
   * A plain value that changes when the reader narrows or widens the list, such as the search and filters
   * joined into one string. When it changes the table returns to its first page. Pass a string or number,
   * never a fresh object, which would differ on every render.
   */
  resetKey?: string | number | boolean | null;
};

export type TableView<Row, Key extends string> = {
  sort: TableSort<Key> | null;
  /** Sort by a column (turning it round if it is already the one), and go back to the first page. */
  toggleSort: (key: Key, firstDirection?: SortDirection) => void;
  /** Set the sort outright (a "Sort by" menu, say), and go back to the first page. */
  setSort: (sort: TableSort<Key> | null) => void;
  /** Every row in the chosen order, across all pages. */
  sorted: Row[];
  /** The page shown, its rows and the counts for the page controls. */
  current: TablePage<Row>;
  setPage: (page: number) => void;
};

/** Sort and page state for a table that keeps them on the screen rather than in the address. */
export function useTableView<Row, Key extends string>({ rows, accessors, initialSort = null, pageSize = DEFAULT_PAGE_SIZE, resetKey }: TableViewOptions<Row, Key>): TableView<Row, Key> {
  const [sort, setSortState] = useState<TableSort<Key> | null>(initialSort);
  const [page, setPage] = useState(1);
  // A new search or filter starts again at page one (adjusting state while rendering, as React suggests).
  const [seenKey, setSeenKey] = useState(resetKey);
  if (!Object.is(seenKey, resetKey)) {
    setSeenKey(resetKey);
    setPage(1);
  }

  const sorted = useMemo(() => sortRows(rows, accessors, sort), [rows, accessors, sort]);
  const current = useMemo(() => pageOf(sorted, page, pageSize), [sorted, page, pageSize]);
  const toggleSort = useCallback((key: Key, firstDirection?: SortDirection) => {
    setSortState((previous) => nextSort(previous, key, firstDirection));
    setPage(1);
  }, []);
  const setSort = useCallback((next: TableSort<Key> | null) => {
    setSortState(next);
    setPage(1);
  }, []);

  return { sort, toggleSort, setSort, sorted, current, setPage };
}
