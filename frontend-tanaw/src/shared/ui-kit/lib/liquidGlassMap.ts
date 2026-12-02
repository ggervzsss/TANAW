import { useEffect, useState, type RefObject } from "react";

/**
 * Liquid glass for the floating unsaved-changes bar (patterns/UnsavedChangesBar.tsx): the optics,
 * shared by both ways of drawing it.
 *
 * Frosted glass only blurs what is behind it. This pane behaves like a lens: what is seen through
 * it is bent along its rim, most along the long top and bottom edges and around the rounded ends,
 * and is nearly true along a thin middle line. Its colours split very slightly where it bends, and
 * a faint unevenness in the warp gives it a liquid rather than machined feel, which shows as the
 * page scrolls through it.
 *
 * The bending is an SVG filter (components/LiquidGlass.tsx): a displacement map computed here for
 * the pane's exact size and corners moves each pixel inward from the rim by up to REFRACTION_PX / 2,
 * and the red and blue channels move a little more and a little less than green.
 *
 * How the filter reaches what is behind the pane depends on the browser (refractionMode):
 *  - "backdrop": Chromium-based browsers apply it to the pane's backdrop-filter.
 *  - "mirror": Firefox cannot filter a backdrop, but it can paint a live copy of another element
 *    (-moz-element) and filter that; the pane shows a refracted, scroll-aligned copy of the content
 *    the page names as the mirror source.
 *  - null: elsewhere (Safari), or in Firefox when the page names no mirror source, the pane is
 *    clear glass with a light blur and the same rim.
 *
 * A page shows one unsaved-changes bar at a time, so the filter keeps one fixed id.
 */

export const LIQUID_GLASS_FILTER_ID = "tanaw-liquid-glass";

/** The filter's displacement scale: the rim moves what is behind it by up to half of this, in CSS px. */
export const REFRACTION_PX = 26;
/** Red bends this much more and blue this much less than green: about 1px of colour split, only where it bends. */
export const DISPERSION_PX = 2.5;
/** The faint liquid unevenness, as a share of the displacement range (well under 1px). */
export const WOBBLE = 0.025;

export type GlassSize = { width: number; height: number; radius: number };
export type RefractionMode = "backdrop" | "mirror" | null;
export type LiquidGlass = GlassSize & { mode: Exclude<RefractionMode, null>; map: string };

/** Whether this browser applies SVG filters as a backdrop-filter (Chromium-based browsers do). */
export function supportsBackdropRefraction(): boolean {
  if (typeof navigator === "undefined" || typeof CSS === "undefined" || typeof CSS.supports !== "function") return false;
  if (!CSS.supports("backdrop-filter", "blur(1px)")) return false;
  const brands = (navigator as Navigator & { userAgentData?: { brands?: { brand: string }[] } }).userAgentData?.brands;
  if (brands) return brands.some(({ brand }) => brand === "Chromium");
  return /\b(?:Chrome|Chromium)\/\d/.test(navigator.userAgent) && !/\bFirefox\//.test(navigator.userAgent);
}

/**
 * How this browser can show refraction: through the backdrop, through a live mirror (only when the
 * page names an element to mirror, `mirror`), or not at all.
 */
export function refractionMode(mirror = true): RefractionMode {
  if (supportsBackdropRefraction()) return "backdrop";
  if (mirror && typeof CSS !== "undefined" && typeof CSS.supports === "function" && CSS.supports("background-image", `-moz-element(#${LIQUID_GLASS_FILTER_ID})`)) return "mirror";
  return null;
}

/** How deep the bending reaches in from the rim: most of the way to the middle line on a slim pane. */
export function rimDepth(height: number) {
  return Math.max(6, Math.min(height * 0.42, 24));
}

/** The picture is softened this much before it is bent: the bend samples single pixels, so this keeps thin text from breaking into speckles. */
export const PRE_BLUR_PX = 1.1;

/**
 * The lens as a displacement field (RGBA bytes, row by row). Red is the horizontal push and green
 * the vertical one, 128 meaning none. For each pixel it finds how far inside the rounded pane it is
 * and which way the nearest edge faces, then pushes inward (the rim shows what is just inside it, as
 * a convex edge does, and never reaches outside the pane) by an amount that falls off with the
 * square of the depth: strongest right at the rim, gone by `rim` px in.
 */
export function displacementField({ width, height, radius }: GlassSize, rim = rimDepth(height)): Uint8ClampedArray {
  const w = Math.max(1, Math.round(width));
  const h = Math.max(1, Math.round(height));
  const r = Math.max(0, Math.min(radius, w / 2, h / 2));
  const halfX = w / 2 - r;
  const halfY = h / 2 - r;
  const field = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y += 1) {
    for (let x = 0; x < w; x += 1) {
      const px = x + 0.5 - w / 2;
      const py = y + 0.5 - h / 2;
      const qx = Math.abs(px) - halfX;
      const qy = Math.abs(py) - halfY;
      let normalX: number;
      let normalY: number;
      let outside: number;
      if (qx > 0 && qy > 0) {
        const length = Math.hypot(qx, qy);
        outside = length - r;
        normalX = qx / length;
        normalY = qy / length;
      } else if (qx > qy) {
        outside = qx - r;
        normalX = 1;
        normalY = 0;
      } else {
        outside = qy - r;
        normalX = 0;
        normalY = 1;
      }
      normalX *= px < 0 ? -1 : 1;
      normalY *= py < 0 ? -1 : 1;
      const falloff = Math.max(0, 1 - Math.max(0, -outside) / rim);
      const strength = falloff * falloff;
      const index = (y * w + x) * 4;
      field[index] = Math.round(128 - normalX * strength * 127);
      field[index + 1] = Math.round(128 - normalY * strength * 127);
      field[index + 2] = 128;
      field[index + 3] = 255;
    }
  }
  return field;
}

/** The field as a PNG data URL for the filter's feImage (browser only). */
function fieldImage(size: GlassSize): string {
  const w = Math.max(1, Math.round(size.width));
  const h = Math.max(1, Math.round(size.height));
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const context = canvas.getContext("2d");
  if (!context) return "";
  const image = context.createImageData(w, h);
  image.data.set(displacementField(size));
  context.putImageData(image, 0, 0);
  return canvas.toDataURL("image/png");
}

/** Keeps only one colour channel (red, green or blue) of the displaced picture, at full alpha. */
export function channelMatrix(keep: 0 | 1 | 2) {
  const rows = [0, 1, 2].map((row) => [0, 1, 2, 3, 4].map((column) => (row === keep && column === keep ? 1 : 0)).join(" "));
  return [...rows, "0 0 0 1 0"].join("  ");
}

/**
 * Measures the pane (`element`) and keeps a lens computed for its size: the bar grows and shrinks
 * as its status line changes, so the lens follows its shape. Null where the browser cannot refract;
 * Firefox's mirror is used only when the page names an element to mirror (`mirror`).
 */
export function useLiquidGlass(element: HTMLElement | null, { mirror = true }: { mirror?: boolean } = {}): LiquidGlass | null {
  const [glass, setGlass] = useState<LiquidGlass | null>(null);
  useEffect(() => {
    const mode = refractionMode(mirror);
    if (!element || !mode || typeof ResizeObserver === "undefined") return undefined;
    const observer = new ResizeObserver(() => {
      const width = element.offsetWidth;
      const height = element.offsetHeight;
      const radius = Number.parseFloat(getComputedStyle(element).borderTopLeftRadius) || 0;
      if (width < 1 || height < 1) return;
      setGlass((current) =>
        current && current.width === width && current.height === height && current.radius === radius && current.mode === mode
          ? current
          : { width, height, radius, mode, map: fieldImage({ width, height, radius }) },
      );
    });
    observer.observe(element);
    return () => observer.disconnect();
  }, [element, mirror]);
  return glass?.map ? glass : null;
}

/**
 * Firefox's mirror: keeps the live copy of the content (the element `sourceId` names) in the mirror
 * layer lined up with what is really behind the pane, as the page scrolls or resizes, while the
 * pane floats.
 */
export function useGlassMirror(mirrorRef: RefObject<HTMLElement | null>, active: boolean, sourceId: string | undefined) {
  useEffect(() => {
    if (!active || !sourceId) return undefined;
    let frame = 0;
    const align = () => {
      frame = 0;
      const mirror = mirrorRef.current;
      const source = document.getElementById(sourceId);
      if (!mirror || !source) return;
      const from = source.getBoundingClientRect();
      const to = mirror.getBoundingClientRect();
      mirror.style.backgroundPosition = `${from.left - to.left}px ${from.top - to.top}px`;
    };
    const schedule = () => {
      if (!frame) frame = requestAnimationFrame(align);
    };
    align();
    window.addEventListener("scroll", schedule, { capture: true, passive: true });
    window.addEventListener("resize", schedule);
    return () => {
      if (frame) cancelAnimationFrame(frame);
      window.removeEventListener("scroll", schedule, { capture: true });
      window.removeEventListener("resize", schedule);
    };
  }, [active, mirrorRef, sourceId]);
}
