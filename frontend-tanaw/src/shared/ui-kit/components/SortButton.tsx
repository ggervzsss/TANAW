import { ArrowUp, ChevronsUpDown } from "lucide-react";
import type { ReactNode } from "react";
import { cn } from "../lib/cn";
import { ariaSortFor, type TableSort } from "../lib/tableView";

export type SortButtonProps<Key extends string> = {
  /** The column this header sorts by. */
  sortKey: Key;
  sort: TableSort<Key> | null | undefined;
  onSort: (key: Key) => void;
  children: ReactNode;
  /** Where the header text sits: an end-aligned (number) column puts the arrow before its text, a centred one balances it. */
  align?: "start" | "center" | "end";
  /**
   * Say the sort in the button's name (", sorted descending"). Use it when the header is not a real column
   * header that carries `aria-sort`, such as the label row above a list of row buttons.
   */
  describeState?: boolean;
  className?: string;
};

/**
 * The button inside a sortable column header. Put `aria-sort={ariaSortFor(sort, key)}` on the header cell
 * itself. The column the table is sorted by shows a small green arrow that turns over between ascending and
 * descending; other sortable columns show a faint up-and-down mark that firms up under the pointer.
 */
export function SortButton<Key extends string>({ sortKey, sort, onSort, children, align = "start", describeState = false, className }: SortButtonProps<Key>) {
  const direction = ariaSortFor(sort, sortKey);
  const active = direction !== undefined;
  // A plain-text title names the button "Sent on, sorted descending" in one piece; a hidden span would be
  // read as a separate block and leave a stray space before the comma.
  const stateName = describeState && direction && typeof children === "string" ? `${children}, sorted ${direction}` : undefined;
  const mark = (
    <span aria-hidden="true" className="relative inline-flex size-3.5 shrink-0 items-center justify-center">
      <ChevronsUpDown
        size={13}
        strokeWidth={2.2}
        className={cn(
          "absolute transition-opacity duration-200 ease-tanaw-out motion-reduce:transition-none",
          active ? "opacity-0" : "opacity-45 group-hover/sort:opacity-90 group-focus-visible/sort:opacity-90",
        )}
      />
      <ArrowUp
        size={13}
        strokeWidth={2.4}
        className={cn(
          "absolute transition-[opacity,rotate] duration-240 ease-tanaw-out motion-reduce:transition-none",
          active ? "opacity-100" : "opacity-0",
          direction === "descending" && "rotate-180",
        )}
      />
    </span>
  );
  return (
    <button
      type="button"
      aria-label={stateName}
      onClick={() => onSort(sortKey)}
      className={cn(
        "group/sort -mx-1 inline-flex max-w-full items-center gap-1 rounded-md px-1 [text-transform:inherit] transition-colors duration-150 ease-tanaw-out hover:text-(--tanaw-accent-ink) focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-(--tanaw-focus-ring) motion-reduce:transition-none",
        active && "text-(--tanaw-accent-ink)",
        align === "end" && "flex-row-reverse",
        className,
      )}
    >
      {/* A centred title is balanced by a spacer the arrow's width; a narrow column may drop it (data-sort-spacer). */}
      {align === "center" && <span aria-hidden="true" data-sort-spacer="" className="size-3.5 shrink-0" />}
      <span className="min-w-0">
        {children}
        {describeState && direction && !stateName && <span className="sr-only">, sorted {direction}</span>}
      </span>
      {mark}
    </button>
  );
}
