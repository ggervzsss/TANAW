import { afterEach, describe, expect, it, vi } from "vitest";
import { loadedSanPedroBoundary, loadSanPedroBoundary, resetSanPedroBoundaryForTests } from "../../../../src/features/mapview/utils/sanPedroBoundary";

// The map helpers import Leaflet, which needs a browser window; loading boundaries does not use it.
vi.mock("leaflet", () => ({ default: {} }));

const boundary = {
  type: "FeatureCollection",
  features: [
    {
      type: "Feature",
      properties: { name: "Poblacion" },
      geometry: {
        type: "Polygon",
        coordinates: [
          [
            [121.05, 14.36],
            [121.06, 14.36],
            [121.06, 14.37],
            [121.05, 14.36],
          ],
        ],
      },
    },
  ],
};

function respond(ok: boolean) {
  return vi.fn(async () => new Response(JSON.stringify(boundary), { status: ok ? 200 : 503 }));
}

describe("San Pedro boundary loading", () => {
  afterEach(() => resetSanPedroBoundaryForTests());

  it("downloads the boundaries once for every map in the tab", async () => {
    const fetchBoundary = respond(true);

    const [first, second] = await Promise.all([loadSanPedroBoundary(fetchBoundary), loadSanPedroBoundary(fetchBoundary)]);
    const later = await loadSanPedroBoundary(fetchBoundary);

    expect(fetchBoundary).toHaveBeenCalledTimes(1);
    expect(first).toBe(second);
    expect(later).toBe(first);
    expect(loadedSanPedroBoundary()).toBe(first);
    expect(first.features).toHaveLength(1);
  });

  it("does not keep a failed download, so the next map tries again", async () => {
    await expect(loadSanPedroBoundary(respond(false))).rejects.toThrow("Unable to load San Pedro barangay boundaries.");
    expect(loadedSanPedroBoundary()).toBeNull();

    const retry = respond(true);
    await expect(loadSanPedroBoundary(retry)).resolves.toMatchObject({ type: "FeatureCollection" });
    expect(retry).toHaveBeenCalledTimes(1);
  });
});
