import { describe, expect, it } from "vitest";
import type { Camera } from "../../../../../../src/types/enterprise";
import { changedCameraIds } from "../../../../../../src/features/camera/hooks/useCameraChangeGlow";

describe("camera change glow", () => {
  const before = new Map([
    [1, "running"],
    [2, "running"],
  ]);

  it("glows nothing on the first reading, when the whole list arrives at once", () => {
    expect(changedCameraIds(null, [{ id: 1, status: "running" }])).toEqual([]);
  });

  it("glows a camera just added and one whose status changed, not one that stayed the same", () => {
    const cameras: Pick<Camera, "id" | "status">[] = [
      { id: 1, status: "running" },
      { id: 2, status: "offline" },
      { id: 3, status: "starting" },
    ];
    expect(changedCameraIds(before, cameras)).toEqual([2, 3]);
  });
});
