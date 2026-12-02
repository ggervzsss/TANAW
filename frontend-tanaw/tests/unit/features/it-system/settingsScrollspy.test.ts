import { describe, expect, it } from "vitest";
import { activeSection, SCROLLSPY_MIN_OFFSET, scrollspyLead, sectionActivations, type ScrollspySection } from "@/features/it-system/model/settingsScrollspy";

type Id = "security" | "monitoring" | "reports" | "data" | "display" | "maintenance";

/**
 * A settings page like the real one: a header, six sections of these heights one after another, and
 * some space at the end, read in an area under a 68px topbar.
 */
function page({ heights, visible = 832, header = 180, footer = 48 }: { heights: Record<Id, number>; visible?: number; header?: number; footer?: number }) {
  const ids = Object.keys(heights) as Id[];
  const tops: number[] = [];
  let y = header;
  for (const id of ids) {
    tops.push(y);
    y += heights[id];
  }
  const range = Math.max(0, y + footer - visible);
  const at = (scrolled: number) => {
    const view = { top: 68, bottom: 68 + visible, scrolled, remaining: range - scrolled };
    const sections: ScrollspySection<Id>[] = ids.map((id, index) => ({ id, top: 68 + tops[index] - scrolled, height: heights[id] }));
    return { view, sections, active: activeSection(sections, view) };
  };
  return { range, at, ids };
}

const realistic = page({ heights: { security: 352, monitoring: 548, reports: 236, data: 237, display: 280, maintenance: 330 } });

/** The sections in the order they become current while scrolling in `step` pixel notches. */
function walk(subject: ReturnType<typeof page>, step: number, direction: "down" | "up") {
  const order: Id[] = [];
  const positions: number[] = [];
  for (let scrolled = 0; scrolled <= subject.range; scrolled += step) positions.push(scrolled);
  if (positions[positions.length - 1] !== subject.range) positions.push(subject.range);
  if (direction === "up") positions.reverse();
  for (const scrolled of positions) {
    const active = subject.at(scrolled).active as Id;
    if (order[order.length - 1] !== active) order.push(active);
  }
  return order;
}

describe("scrollspyLead", () => {
  it("puts the reading line a quarter of the way down, never closer than the minimum", () => {
    expect(scrollspyLead({ top: 68, bottom: 868 })).toBe(200);
    expect(scrollspyLead({ top: 0, bottom: 100 })).toBe(SCROLLSPY_MIN_OFFSET);
  });
});

describe("activeSection", () => {
  it("marks every section, in order, scrolling down and up in whole wheel notches", () => {
    for (const step of [40, 100, 120, 160]) {
      expect(walk(realistic, step, "down")).toEqual(realistic.ids);
      expect(walk(realistic, step, "up")).toEqual([...realistic.ids].reverse());
    }
  });

  it("keeps Date and time current while scrolling up from Maintenance, before Activity and data", () => {
    const { range, at } = realistic;
    expect(at(range).active).toBe("maintenance");
    expect(at(range - 100).active).toBe("display");
  });

  it("only marks the last section at the bottom of the page", () => {
    const { range, at } = realistic;
    expect(at(range).active).toBe("maintenance");
    expect(at(range - 0.6).active).toBe("maintenance");
    expect(at(range - 2).active).not.toBe("maintenance");
  });

  it("gives each section near the end a stretch of scrolling in proportion to its height", () => {
    const { range, at } = realistic;
    const activations = sectionActivations(at(0).sections, at(0).view);
    const display = activations.find((item) => item.id === "display")!.at;
    const maintenance = activations.find((item) => item.id === "maintenance")!.at;
    expect(maintenance).toBe(range);
    expect(maintenance - display).toBeGreaterThanOrEqual(150);
  });

  it("marks a section as soon as its top passes the reading line when it can reach it", () => {
    const { at } = realistic;
    const lead = scrollspyLead({ top: 68, bottom: 68 + 832 });
    // Monitoring's top is 180 + 352 = 532 down the page; Reports' is 532 + 548 = 1080.
    expect(at(532 - lead - 1).active).toBe("security");
    expect(at(532 - lead + 1).active).toBe("monitoring");
    expect(at(1080 - lead - 1).active).toBe("monitoring");
    expect(at(1080 - lead + 1).active).toBe("reports");
  });

  it("keeps a section chosen in the list current where its jump lands", () => {
    const { at } = realistic;
    // A jump puts the section's top at the reading top.
    expect(at(180).active).toBe("security");
    expect(at(532).active).toBe("monitoring");
  });

  it("pulls a section forward only as far as the end of the page needs", () => {
    const { range, at } = realistic;
    const activations = sectionActivations(at(0).sections, at(0).view);
    const lead = scrollspyLead({ top: 68, bottom: 68 + 832 });
    const reports = activations.find((item) => item.id === "reports")!.at;
    // Reports, mid-page, keeps its own crossing of the reading line.
    expect(reports).toBe(1080 - lead);
    expect(activations.at(-1)!.at).toBe(range);
  });

  it("works the same on short and tall windows", () => {
    for (const visible of [480, 640, 1100, 1400]) {
      const subject = page({ heights: { security: 352, monitoring: 548, reports: 236, data: 237, display: 280, maintenance: 330 }, visible });
      expect(walk(subject, 100, "down")).toEqual(subject.ids);
      expect(walk(subject, 100, "up")).toEqual([...subject.ids].reverse());
    }
  });

  it("shows the first section while the page cannot scroll, and skips sections with no layout", () => {
    const flat = page({ heights: { security: 100, monitoring: 100, reports: 100, data: 100, display: 100, maintenance: 100 }, visible: 2000 });
    expect(flat.at(0).active).toBe("security");
    const view = { top: 68, bottom: 868, scrolled: 300, remaining: 500 };
    expect(activeSection<Id>([{ id: "security", top: null, height: 0 }, { id: "display", top: 100, height: 300 }], view)).toBe("display");
    expect(activeSection<Id>([{ id: "security", top: null, height: 0 }], view)).toBeNull();
  });
});
