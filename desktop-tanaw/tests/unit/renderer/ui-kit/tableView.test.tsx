import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { Pagination } from "../../../../src/ui-kit/components/Pagination";
import { SortButton } from "../../../../src/ui-kit/components/SortButton";
import { DEFAULT_PAGE_SIZE, ariaSortFor, compareSortValues, nextSort, pageOf, pageSummary, sortRows, type SortAccessors } from "../../../../src/ui-kit/lib/tableView";

type Row = { id: string; name: string; visitors: number | null; sentAt: string | null };

const rows: Row[] = [
  { id: "a", name: "Unit 10", visitors: 30, sentAt: "2026-11-03T09:00:00Z" },
  { id: "b", name: "unit 2", visitors: null, sentAt: null },
  { id: "c", name: "Balon", visitors: 120, sentAt: "2026-11-01T09:00:00Z" },
  { id: "d", name: "Ásia", visitors: 30, sentAt: "2026-11-05T09:00:00Z" },
];

const accessors: SortAccessors<Row, "name" | "visitors" | "sentAt"> = {
  name: (row) => row.name,
  visitors: (row) => row.visitors,
  sentAt: (row) => (row.sentAt ? new Date(row.sentAt) : null),
};

describe("table sorting", () => {
  it("sorts text by the reader's alphabet, ignoring case and accents, with numbers in number order", () => {
    expect(sortRows(rows, accessors, { key: "name", direction: "ascending" }).map((row) => row.id)).toEqual(["d", "c", "b", "a"]);
    expect(sortRows(rows, accessors, { key: "name", direction: "descending" }).map((row) => row.id)).toEqual(["a", "b", "c", "d"]);
  });

  it("keeps empty values last in both directions and ties in their original order", () => {
    expect(sortRows(rows, accessors, { key: "visitors", direction: "ascending" }).map((row) => row.id)).toEqual(["a", "d", "c", "b"]);
    expect(sortRows(rows, accessors, { key: "visitors", direction: "descending" }).map((row) => row.id)).toEqual(["c", "a", "d", "b"]);
    expect(sortRows(rows, accessors, { key: "sentAt", direction: "descending" }).map((row) => row.id)).toEqual(["d", "a", "c", "b"]);
  });

  it("leaves the rows in their arriving order without a sort, and never changes the input", () => {
    const input = [...rows];
    expect(sortRows(input, accessors, null)).toEqual(rows);
    sortRows(input, accessors, { key: "name", direction: "ascending" });
    expect(input).toEqual(rows);
  });

  it("compares numbers and dates by size and booleans as yes after no", () => {
    expect(compareSortValues(9, 10)).toBeLessThan(0);
    expect(compareSortValues(new Date(2026, 0, 2), new Date(2026, 0, 1))).toBeGreaterThan(0);
    expect(compareSortValues(false, true)).toBeLessThan(0);
    expect(compareSortValues("", "a")).toBeGreaterThan(0);
  });

  it("turns the same column round and starts another in its first direction", () => {
    expect(nextSort(null, "name")).toEqual({ key: "name", direction: "ascending" });
    expect(nextSort({ key: "name", direction: "ascending" }, "name")).toEqual({ key: "name", direction: "descending" });
    expect(nextSort({ key: "name", direction: "descending" }, "name")).toEqual({ key: "name", direction: "ascending" });
    expect(nextSort({ key: "name", direction: "ascending" }, "sentAt", "descending")).toEqual({ key: "sentAt", direction: "descending" });
  });
});

describe("table pages", () => {
  const many = Array.from({ length: 12 }, (_, index) => index + 1);

  it("shows five rows a page by default", () => {
    expect(DEFAULT_PAGE_SIZE).toBe(5);
    const second = pageOf(many, 2);
    expect(second).toMatchObject({ page: 2, pageCount: 3, rows: [6, 7, 8, 9, 10], first: 6, last: 10, total: 12 });
  });

  it("shows the last page when a filter leaves fewer pages than the one open, and page one for bad input", () => {
    expect(pageOf(many, 9)).toMatchObject({ page: 3, rows: [11, 12], first: 11, last: 12 });
    expect(pageOf(many, 0).page).toBe(1);
    expect(pageOf(many, Number.NaN).page).toBe(1);
    expect(pageOf([], 4)).toMatchObject({ page: 1, pageCount: 1, rows: [], first: 0, last: 0, total: 0 });
  });

  it("summarises the range and the record total", () => {
    const noun = ["enterprise", "enterprises"] as const;
    expect(pageSummary(pageOf(many, 2), noun)).toBe("Showing 6–10 of 12 enterprises");
    expect(pageSummary(pageOf([1, 2, 3], 1), noun)).toBe("Showing 3 enterprises");
    expect(pageSummary(pageOf([1], 1), noun)).toBe("Showing 1 enterprise");
    expect(pageSummary(pageOf([], 1), noun)).toBe("Showing 0 enterprises");
    expect(pageSummary(pageOf(Array.from({ length: 1200 }, (_, index) => index), 3), noun)).toBe("Showing 11–15 of 1,200 enterprises");
  });
});

describe("table controls", () => {
  it("states the current page and the page total at every width", () => {
    const markup = renderToStaticMarkup(<Pagination page={2} pageCount={4} onChange={() => undefined} summary="Showing 6–10 of 18 reports" />);
    expect(markup).toContain("Showing 6–10 of 18 reports");
    expect(markup).toContain("Page 2 of 4");
    expect(markup).not.toMatch(/sm:hidden[^"]*">Page 2 of 4/);
  });

  it("marks only the sorted column and names its direction", () => {
    expect(ariaSortFor({ key: "name", direction: "descending" }, "name")).toBe("descending");
    expect(ariaSortFor({ key: "name", direction: "descending" }, "sentAt")).toBeUndefined();
    expect(ariaSortFor(null, "name")).toBeUndefined();

    const active = renderToStaticMarkup(
      <SortButton sortKey="name" sort={{ key: "name", direction: "descending" }} onSort={() => undefined}>
        Enterprise
      </SortButton>,
    );
    expect(active).toContain("rotate-180");
    expect(active).toContain("text-(--tanaw-accent-ink)");
    const idle = renderToStaticMarkup(
      <SortButton sortKey="sentAt" sort={{ key: "name", direction: "ascending" }} onSort={() => undefined} align="end">
        Sent on
      </SortButton>,
    );
    expect(idle).toContain("flex-row-reverse");
    expect(idle).not.toContain("rotate-180");
  });
});
