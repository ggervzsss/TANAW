import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { createElement } from "react";
import { validateOpenSpace, formatDwell } from "../../../../../../src/features/camera/utils/open-space";
import { centeredZone, insertZonePointAfter, MAX_ZONE_POINTS, moveZone } from "../../../../../../src/features/camera/utils/open-space-editor";
import { OpenSpaceOverlay } from "../../../../../../src/features/camera/components/OpenSpaceOverlay";
import { getCameraSaveRuntimeAction } from "../../../../../../src/features/camera/utils/camera-update";
import type { Camera, OpenSpaceSettings } from "../../../../../../src/types/enterprise";

const zone: OpenSpaceSettings = {
  zone_id: "main",
  zone_name: "Seats",
  polygon: [
    { x: 0.2, y: 0.2 },
    { x: 0.8, y: 0.2 },
    { x: 0.8, y: 0.8 },
    { x: 0.2, y: 0.8 },
  ],
};
describe("open-space geometry and measurement presentation", () => {
  it("validates simple polygons and rejects self-intersections, duplicate vertices, and nonfinite input", () => {
    expect(validateOpenSpace(zone)).toBeNull();
    expect(validateOpenSpace({ ...zone, polygon: zone.polygon.slice(0, 2) })).not.toBeNull();
    expect(validateOpenSpace({ ...zone, polygon: [zone.polygon[0], zone.polygon[2], zone.polygon[1], zone.polygon[3]] })).not.toBeNull();
    expect(validateOpenSpace({ ...zone, polygon: [...zone.polygon, zone.polygon[0]] })).not.toBeNull();
    expect(validateOpenSpace({ ...zone, polygon: [{ x: NaN, y: 0 }, ...zone.polygon.slice(1)] })).not.toBeNull();
  });
  it("keeps unknown dwell different from zero", () => {
    expect(formatDwell(null)).toBe("—");
    expect(formatDwell(0)).toBe("0s");
    expect(formatDwell(125000)).toBe("2m 5s");
  });
  it("does not fabricate a default zone before one is drawn", () => {
    const html = renderToStaticMarkup(createElement(OpenSpaceOverlay, { value: null, editable: true, onChange: () => {} }));
    expect(html).toContain('points=""');
  });
  it("starts a centered box and inserts a midpoint after the selected vertex", () => {
    const box = centeredZone({ ...zone, polygon: [] });
    const updated = insertZonePointAfter(box, 0);
    expect(updated).toEqual({
      ...zone,
      polygon: [
        { x: 0.25, y: 0.25 },
        { x: 0.5, y: 0.25 },
        { x: 0.75, y: 0.25 },
        { x: 0.75, y: 0.75 },
        { x: 0.25, y: 0.75 },
      ],
    });
  });
  it("splits the closing edge and keeps keyboard nudges in normalized video bounds", () => {
    const fullFrame = { ...zone, polygon: [{ x: 0, y: 0 }, { x: 1, y: 0 }, { x: 1, y: 1 }, { x: 0, y: 1 }] };
    const updated = insertZonePointAfter(fullFrame, 3)!;
    expect(updated.polygon).toEqual([...fullFrame.polygon, { x: 0, y: 0.5 }]);
    expect(moveZone(updated.polygon, { type: "point", index: 4 }, { x: -0.005, y: 0 })).toEqual(updated.polygon);
    expect(moveZone(updated.polygon, { type: "point", index: 2 }, { x: 0.005, y: 0.005 })).toEqual(updated.polygon);
  });
  it("blocks insertion into incomplete polygons, short edges and polygons at the vertex cap", () => {
    expect(insertZonePointAfter({ ...zone, polygon: [] }, 0)).toBeNull();
    expect(insertZonePointAfter({ ...zone, polygon: zone.polygon.slice(0, 2) }, 0)).toBeNull();
    const shortEdge = { ...zone, polygon: [zone.polygon[0], { x: 0.208, y: 0.2 }, ...zone.polygon.slice(1)] };
    expect(validateOpenSpace(shortEdge)).toBeNull();
    expect(insertZonePointAfter(shortEdge, 0)).toBeNull();
    const full = { ...zone, polygon: Array.from({ length: MAX_ZONE_POINTS }, (_, index) => {
      const angle = 2 * Math.PI * index / MAX_ZONE_POINTS;
      return { x: 0.5 + 0.4 * Math.cos(angle), y: 0.5 + 0.4 * Math.sin(angle) };
    }) };
    expect(validateOpenSpace(full)).toBeNull();
    expect(insertZonePointAfter(full, 0)).toBeNull();
  });
  it("restarts a running camera when its zone changes rather than hot-updating tripwires", () => {
    const camera = { analysisMode: "open_space", openSpace: zone, config: { roi: {} }, processingProfile: "auto" } as Camera;
    expect(getCameraSaveRuntimeAction(camera, { ...camera, analysisMode: "open_space", openSpace: { ...zone, zone_name: "Plaza" } }, { isRunning: true })).toBe("restart");
    expect(getCameraSaveRuntimeAction(camera, camera, { isRunning: true })).toBe("none");
  });
});
