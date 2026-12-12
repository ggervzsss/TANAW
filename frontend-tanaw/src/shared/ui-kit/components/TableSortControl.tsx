import { ArrowUp } from "lucide-react";
import { cn } from "../lib/cn";
import type { SortDirection, TableSort } from "../lib/tableView";
import { Select } from "./Select";

export type TableSortControlProps<Key extends string> = {
  /** The sortable columns as [key, header text], in table order. */
  columns: readonly (readonly [Key, string])[];
  sort: TableSort<Key> | null | undefined;
  onChange: (sort: TableSort<Key>) => void;
  /** Each column's first direction when chosen here, as its header would start (newest first for dates, say). */
  firstDirections?: Partial<Record<Key, SortDirection>>;
  /** What the menu says while the table keeps its own default order. */
  defaultLabel?: string;
  /**
   * Return to the table's own default order (one no single column gives, such as "Open first"). When set, the
   * menu lists that order first, so a reader who tried another column can go back to it.
   */
  onReset?: () => void;
  className?: string;
};

/**
 * "Sort by" for a table whose column headers are hidden, such as the stacked records a table turns into on
 * tablets and phones. A menu picks the column and the arrow beside it turns the order round, matching what a
 * click on the column header does on wider screens. Show it only where the header row is hidden.
 * On phones "Sort by" moves into the menu's button, so the control takes one row.
 */
export function TableSortControl<Key extends string>({ columns, sort, onChange, firstDirections, defaultLabel = "Default order", onReset, className }: TableSortControlProps<Key>) {
  const direction = sort?.direction ?? "ascending";
  const options = [...(onReset ? [{ value: "", label: defaultLabel }] : []), ...columns.map(([value, label]) => ({ value, label }))];
  const current = columns.find(([key]) => key === sort?.key)?.[1];
  return (
    <div className={cn("flex items-end gap-2", className)}>
      <Select
        label="Sort by"
        inlineLabelOnPhones
        value={sort?.key ?? ""}
        placeholder={defaultLabel}
        options={options}
        onChange={(value) => (value === "" ? onReset?.() : onChange({ key: value as Key, direction: firstDirections?.[value as Key] ?? "ascending" }))}
        className="min-w-0 flex-1"
      />
      <button
        type="button"
        disabled={!sort}
        onClick={() => sort && onChange({ key: sort.key, direction: direction === "ascending" ? "descending" : "ascending" })}
        aria-label={sort ? `${current ?? "Column"}, ${direction}. Reverse the order` : "Reverse the order"}
        className="inline-flex size-11 shrink-0 items-center justify-center rounded-tanaw-md bg-(--tanaw-control-bg) text-(--tanaw-accent-ink) transition-[background-color,scale] duration-200 ease-tanaw-out hover:bg-(--tanaw-control-hover) focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-(--tanaw-focus-ring) active:scale-[0.95] disabled:cursor-not-allowed disabled:text-(--tanaw-text-muted) disabled:opacity-60 motion-reduce:transition-none"
      >
        <ArrowUp size={17} strokeWidth={2.3} aria-hidden="true" className={cn("transition-[rotate] duration-240 ease-tanaw-out motion-reduce:transition-none", direction === "descending" && "rotate-180")} />
      </button>
    </div>
  );
}
