import type { ReactNode } from "react";
import { SortButton, ariaSortFor, type TableSort } from "@/shared/ui-kit";

type SortableHeaderProps<Key extends string> = {
  sortKey: Key;
  sort: TableSort<Key>;
  onSort: (key: Key) => void;
  /** The column's own class ("tanaw-num", "tanaw-hide-sm"). */
  className?: string;
  /** Number columns are right-aligned, so their arrow sits before the name. */
  align?: "start" | "end";
  children: ReactNode;
};

/**
 * A report table's column header that sorts the whole list when clicked. The header cell says how the
 * table is sorted (aria-sort); the button inside keeps the column's plain name.
 */
export function SortableHeader<Key extends string>({ sortKey, sort, onSort, className, align, children }: SortableHeaderProps<Key>) {
  return (
    <th scope="col" className={className} aria-sort={ariaSortFor(sort, sortKey)}>
      <SortButton sortKey={sortKey} sort={sort} onSort={onSort} align={align}>
        {children}
      </SortButton>
    </th>
  );
}
