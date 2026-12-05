import { ArrowUp, ChevronsUpDown } from "lucide-react";
import type { ReactNode } from "react";
import { DEFAULT_PAGE_SIZE, Skeleton, cn, type TableSort } from "@/shared/ui-kit";
import "../reports.css";

/** One column of the table that is loading, as its header declares it. */
export type StaffTableSkeletonColumn = {
  /** The column's real header, shown while the rows load. */
  header: ReactNode;
  /** The header and cell class of the real column ("tanaw-num", "tanaw-hide-sm"). */
  className?: string;
  /** The placeholder's width ("w-24"); ignored for a status pill. */
  width?: string;
  /** The cell holds a StatusPill. */
  pill?: boolean;
  /**
   * Where the cell goes when a phone stacks the row (reports.css): "meta" joins the secondary line,
   * "stat" is a labelled figure under the pills. Without it a middle column keeps its table place.
   */
  cell?: "meta" | "stat";
  /** The figure's label on a phone, for a "stat" cell. */
  label?: string;
  /** The real header sorts by this column, so its header shows the same sort mark. */
  sortKey?: string;
};

type StaffTableSkeletonProps = {
  /** Read by screen readers while the table loads. */
  label: string;
  columns: readonly StaffTableSkeletonColumn[];
  /** The order the table will open in, so the sorted column's arrow is already in place. */
  sort?: TableSort<string> | null;
  /** The first cell has a second, 13px line under its name (an enterprise's barangay). */
  subline?: boolean;
  rows?: number;
};

function cellRole(column: StaffTableSkeletonColumn, index: number, count: number) {
  if (index === 0) return "name";
  if (index === count - 1) return "action";
  if (column.pill) return "pill";
  return column.cell;
}

/** A sortable header's name and mark, drawn as SortButton draws them but not a control. */
function HeaderLabel({ column, sort }: { column: StaffTableSkeletonColumn; sort: TableSort<string> | null | undefined }) {
  if (!column.sortKey) return column.header;
  const direction = sort?.key === column.sortKey ? sort.direction : undefined;
  return (
    <span className={cn("-mx-1 inline-flex max-w-full items-center gap-1 px-1", direction && "text-(--tanaw-accent-ink)", column.className?.includes("tanaw-num") && "flex-row-reverse")}>
      <span className="min-w-0">{column.header}</span>
      <span className="inline-flex size-3.5 shrink-0 items-center justify-center">
        {direction ? <ArrowUp size={13} strokeWidth={2.4} className={cn(direction === "descending" && "rotate-180")} /> : <ChevronsUpDown size={13} strokeWidth={2.2} className="opacity-45" />}
      </span>
    </span>
  );
}

/**
 * A report table's rows in their own shape, with the shared calm shimmer, while the reports load:
 * the real column headers with their sort marks, the same columns hidden on narrow screens, a page
 * of rows and the page controls under them, each bar in a box of its line's height so what replaces
 * it keeps its place. On a phone the rows stack like the real ones.
 */
export function StaffTableSkeleton({ label, columns, sort, subline = false, rows = DEFAULT_PAGE_SIZE }: StaffTableSkeletonProps) {
  return (
    <div className="tanaw-staff-rise">
      <p role="status" className="sr-only">
        {label}
      </p>
      <div className="overflow-x-auto overscroll-x-contain">
        <table className="tanaw-staff-table tanaw-staff-table--stack" aria-hidden="true">
          <thead>
            <tr>
              {columns.map((column, index) => (
                <th key={index} scope="col" className={column.className}>
                  <HeaderLabel column={column} sort={sort} />
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {Array.from({ length: rows }, (_, row) => (
              <tr key={row} data-skeleton="">
                {columns.map((column, index) => {
                  const end = column.className?.includes("tanaw-num") || index === columns.length - 1;
                  return (
                    <td key={index} className={column.className} data-cell={cellRole(column, index, columns.length)} data-label={column.cell === "stat" ? column.label : undefined}>
                      {column.pill ? (
                        <Skeleton shape="pill" className="h-6.5 w-24" />
                      ) : (
                        <span className={cn("flex h-[1.5em] items-center", end && "justify-end")}>
                          <Skeleton className={cn("h-4", column.width ?? "w-20")} />
                        </span>
                      )}
                      {index === 0 && subline && (
                        <span className="mt-0.5 flex h-5.25 items-center">
                          <Skeleton className="h-3 w-1/3" />
                        </span>
                      )}
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {/* The page controls: the summary on the left, "Page 1 of 2" and the buttons on the right (a line each on a phone). */}
      <div aria-hidden="true" className="mt-4 flex flex-wrap items-center justify-between gap-3 max-sm:flex-col max-sm:items-stretch max-sm:gap-2">
        <span className="flex h-5.25 items-center">
          <Skeleton className="h-3.5 w-44" />
        </span>
        <span className="flex h-11 items-center justify-end gap-3 max-sm:justify-between">
          <Skeleton className="h-3.5 w-20 max-sm:order-2" />
          <Skeleton className="h-8 w-52 max-sm:order-1 max-sm:w-24" />
          <Skeleton className="hidden h-8 w-24 max-sm:order-3 max-sm:block" />
        </span>
      </div>
    </div>
  );
}
