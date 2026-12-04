import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { useLinkedActivityPage } from "../../../../src/features/system-logs/hooks/useLinkedActivityPage";
import { useTableView, type SortAccessors, type TableSort } from "../../../../src/shared/ui-kit";

type Row = { id: string; name: string };

const rows: Row[] = Array.from({ length: 12 }, (_, index) => ({ id: `row-${index}`, name: `Name ${String.fromCharCode(108 - index)}` }));
const accessors: SortAccessors<Row, "name"> = { name: (row) => row.name };

/** A list that opens on the page holding `linked`, in the given order, as the activity screens do. */
function LinkedList({ linked, sort = null }: { linked: string | null; sort?: TableSort<"name"> | null }) {
  const view = useTableView({ rows, accessors, initialSort: sort });
  const index = linked ? view.sorted.findIndex((row) => row.id === linked) : -1;
  useLinkedActivityPage({ id: linked, index, page: view.current.page, setPage: view.setPage });
  return <p>{`Page ${view.current.page}: ${view.current.rows.map((row) => row.id).join(" ")}`}</p>;
}

describe("linked activity page", () => {
  it("opens on the first page when nothing is linked or the linked record is not in the list", () => {
    expect(renderToStaticMarkup(<LinkedList linked={null} />)).toContain("Page 1");
    expect(renderToStaticMarkup(<LinkedList linked="gone" />)).toContain("Page 1");
  });

  it("opens on the page that holds the linked record", () => {
    const markup = renderToStaticMarkup(<LinkedList linked="row-7" />);
    expect(markup).toContain("Page 2");
    expect(markup).toContain("row-5 row-6 row-7 row-8 row-9");
    expect(renderToStaticMarkup(<LinkedList linked="row-11" />)).toContain("Page 3");
  });

  it("finds the record in the sorted order, not the order the list arrived in", () => {
    // Sorted by name A to Z, row-11 ("Name a") comes first and row-0 ("Name l") last.
    expect(renderToStaticMarkup(<LinkedList linked="row-11" sort={{ key: "name", direction: "ascending" }} />)).toContain("Page 1");
    expect(renderToStaticMarkup(<LinkedList linked="row-0" sort={{ key: "name", direction: "ascending" }} />)).toContain("Page 3");
  });
});
