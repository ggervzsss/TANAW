import { normalizeGeoJson, SAN_PEDRO_BARANGAYS_URL, type GeoJsonFeatureCollection } from "./enterpriseMapUtils";

let loadedBoundary: GeoJsonFeatureCollection | null = null;
let pendingBoundary: Promise<GeoJsonFeatureCollection> | null = null;

/** The San Pedro barangay boundaries once they have loaded in this tab, or null. */
export function loadedSanPedroBoundary() {
  return loadedBoundary;
}

/**
 * The San Pedro barangay boundaries, downloaded and prepared once per tab: every map (the
 * dashboard, the map view, each location picker) shares them instead of fetching and parsing the
 * same file again. A failed download is not kept, so the next map tries again.
 */
export function loadSanPedroBoundary(fetchBoundary: typeof fetch = fetch): Promise<GeoJsonFeatureCollection> {
  if (loadedBoundary) return Promise.resolve(loadedBoundary);
  pendingBoundary ??= fetchBoundary(SAN_PEDRO_BARANGAYS_URL)
    .then((response) => {
      if (!response.ok) throw new Error("Unable to load San Pedro barangay boundaries.");
      return response.json() as Promise<GeoJsonFeatureCollection>;
    })
    .then((payload) => {
      loadedBoundary = normalizeGeoJson(payload);
      return loadedBoundary;
    })
    .finally(() => {
      pendingBoundary = null;
    });
  return pendingBoundary;
}

/** Forget the loaded boundaries (tests). */
export function resetSanPedroBoundaryForTests() {
  loadedBoundary = null;
  pendingBoundary = null;
}
