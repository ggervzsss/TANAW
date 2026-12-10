import { useLayoutEffect, useRef, type RefObject } from "react";
import type { Camera } from "../../../types/enterprise";
import { flashChange } from "../../../ui-kit";

/**
 * The cameras whose row should glow: one that was not in the list before (just added) or whose
 * status changed (went offline, started counting). Nothing glows on the first reading, when the
 * whole list arrives at once.
 */
export function changedCameraIds(previous: ReadonlyMap<number, string> | null, cameras: readonly Pick<Camera, "id" | "status">[]): number[] {
  if (!previous) return [];
  return cameras.filter((camera) => previous.get(camera.id) !== camera.status).map((camera) => camera.id);
}

/**
 * Change blindness: in a list that otherwise looks the same, a camera just added or one whose
 * status changes glows once where it is (.tanaw-changed), so the change is seen. Routine updates
 * that leave the status as it was do not glow.
 */
export function useCameraChangeGlow(root: RefObject<HTMLElement | null>, cameras: readonly Pick<Camera, "id" | "status">[], loading: boolean) {
  const seen = useRef<Map<number, string> | null>(null);
  useLayoutEffect(() => {
    if (loading) return;
    const changed = new Set(changedCameraIds(seen.current, cameras));
    if (changed.size > 0) {
      // The list draws one .camera-list-row per camera, in the cameras' order (CameraList).
      const rows = root.current?.querySelectorAll<HTMLElement>(".camera-list-items > .camera-list-row");
      cameras.forEach((camera, index) => {
        if (changed.has(camera.id)) flashChange(rows?.[index]);
      });
    }
    seen.current = new Map(cameras.map((camera) => [camera.id, camera.status]));
  }, [cameras, loading, root]);
}
