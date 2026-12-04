import { describe, expect, it } from "vitest";
import { pageForTarget, pageParam, parsePageParam, parseTableSort, tableSortParams } from "@/features/reports/model/tableParams";
import type { TableSort } from "@/shared/ui-kit/lib/tableView";

type Key = "name" | "sent" | "status";
const KEYS: readonly Key[] = ["name", "sent", "status"];
const DEFAULT: TableSort<Key> = { key: "status", direction: "ascending" };

describe("report table order and page in the address", () => {
  it("reads the column and direction, and falls back to the table's own order", () => {
    expect(parseTableSort(new URLSearchParams("sort=name&dir=desc"), KEYS, DEFAULT)).toEqual({ key: "name", direction: "descending" });
    expect(parseTableSort(new URLSearchParams("sort=sent&dir=asc"), KEYS, DEFAULT)).toEqual({ key: "sent", direction: "ascending" });
    expect(parseTableSort(new URLSearchParams(""), KEYS, DEFAULT)).toEqual(DEFAULT);
    // A column this table does not sort by is ignored.
    expect(parseTableSort(new URLSearchParams("sort=visitors&dir=desc"), KEYS, DEFAULT)).toEqual(DEFAULT);
  });

  it("starts a column in its first direction when the address names no direction", () => {
    expect(parseTableSort(new URLSearchParams("sort=sent"), KEYS, DEFAULT, { sent: "descending" })).toEqual({ key: "sent", direction: "descending" });
    expect(parseTableSort(new URLSearchParams("sort=name&dir=sideways"), KEYS, DEFAULT, { sent: "descending" })).toEqual({ key: "name", direction: "ascending" });
  });

  it("leaves the table's own order and the first page out of the address", () => {
    expect(tableSortParams(DEFAULT, DEFAULT)).toEqual({ sort: null, dir: null });
    expect(tableSortParams({ key: "status", direction: "descending" }, DEFAULT)).toEqual({ sort: "status", dir: "desc" });
    expect(tableSortParams({ key: "name", direction: "ascending" }, DEFAULT)).toEqual({ sort: "name", dir: "asc" });
    expect(pageParam(1)).toBeNull();
    expect(pageParam(3)).toBe("3");
  });

  it("reads page 2 and later, and treats anything else as page 1", () => {
    expect(parsePageParam(new URLSearchParams("page=2"))).toBe(2);
    expect(parsePageParam(new URLSearchParams("page=40"))).toBe(40);
    for (const value of ["", "page=1", "page=0", "page=-2", "page=2.5", "page=two"]) expect(parsePageParam(new URLSearchParams(value))).toBe(1);
  });

  it("shows the page that holds a linked row, or the requested page without one", () => {
    const rows = Array.from({ length: 12 }, (_, index) => ({ id: `r${index + 1}` }));
    expect(pageForTarget(rows, (row) => row.id === "r1", 3)).toBe(1);
    expect(pageForTarget(rows, (row) => row.id === "r6", 1)).toBe(2);
    expect(pageForTarget(rows, (row) => row.id === "r12", 1)).toBe(3);
    expect(pageForTarget(rows, (row) => row.id === "missing", 2)).toBe(2);
    expect(pageForTarget(rows, null, 2)).toBe(2);
    expect(pageForTarget(rows, (row) => row.id === "r12", 1, 10)).toBe(2);
  });
});
