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
 * The same lens draws the phone tab bar (app/layouts/portal/PortalTabBar.tsx). Each pane names its
 * own filter, so both can float on one screen: a page shows one unsaved-changes bar at a time
 * (LIQUID_GLASS_FILTER_ID) and one tab bar (TABBAR_GLASS_FILTER_ID).
 */

export const LIQUID_GLASS_FILTER_ID = "tanaw-liquid-glass";
export const TABBAR_GLASS_FILTER_ID = "tanaw-liquid-glass-tabbar";
/** The tab bar's moving lens: a smaller droplet of glass with its own bend. */
export const TABBAR_LENS_FILTER_ID = "tanaw-liquid-glass-tabbar-lens";

/**
 * Whether glass that is always on screen should stay clear instead of bending: the reader asked for
 * less transparency, the page is drawn without a GPU (lib/ambient-motion.ts), or the phone reports
 * 2GB of memory or less. Bending what scrolls beneath a pane costs a filter pass on every frame.
 */
export function prefersPlainGlass(): boolean {
  if (typeof window === "undefined") return true;
  if (document.documentElement.hasAttribute("data-software-rendering")) return true;
  if (window.matchMedia?.("(prefers-reduced-transparency: reduce)").matches) return true;
  const memory = (navigator as Navigator & { deviceMemory?: number }).deviceMemory;
  return typeof memory === "number" && memory <= 2;
}

/**
 * prefersPlainGlass as a live answer. The GPU check runs once the page is idle, which can be after
 * a pane has mounted, so the pane turns plain as soon as that check marks the page; it never turns
 * back while mounted.
 */
export function usePlainGlass(): boolean {
  const [plain, setPlain] = useState(prefersPlainGlass);
  useEffect(() => {
    if (plain || typeof MutationObserver === "undefined") return undefined;
    const observer = new MutationObserver(() => {
      if (prefersPlainGlass()) setPlain(true);
    });
    observer.observe(document.documentElement, { attributes: true, attributeFilter: ["data-software-rendering"] });
    return () => observer.disconnect();
  }, [plain]);
  return plain;
}

/** The filter's displacement scale: the rim moves what is behind it by up to half of this, in CSS px. */
export const REFRACTION_PX = 26;
/** Red bends this much more and blue this much less than green: about 1px of colour split, only where it bends. */
export const DISPERSION_PX = 2.5;
/** The faint liquid unevenness, as a share of the displacement range (well under 1px). */
export const WOBBLE = 0.025;

export type GlassSize = { width: number; height: number; radius: number };
export type RefractionMode = "backdrop" | "mirror" | null;
export type LiquidGlass = GlassSize & { mode: Exclude<RefractionMode, null>; map: string };

/**
 * Whether this browser applies SVG filters as a backdrop-filter. Only Blink does (Chrome, Edge,
 * Samsung Internet, Android WebView); WebKit (Safari and every iOS browser) and Gecko draw the pane
 * frosted. The engine is read from its brands, its user agent, or failing both from a property only
 * Blink parses: a Chromium window emulating an iPhone reports an iPhone user agent and no brands.
 */
export function supportsBackdropRefraction(): boolean {
  if (typeof navigator === "undefined" || typeof CSS === "undefined" || typeof CSS.supports !== "function") return false;
  if (!CSS.supports("backdrop-filter", "blur(1px)")) return false;
  const brands = (navigator as Navigator & { userAgentData?: { brands?: { brand: string }[] } }).userAgentData?.brands;
  if (brands?.length) return brands.some(({ brand }) => brand === "Chromium");
  if (/\bFirefox\//.test(navigator.userAgent)) return false;
  return /\b(?:Chrome|Chromium)\/\d/.test(navigator.userAgent) || CSS.supports("-webkit-app-region", "drag");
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
 * the vertical one, 128 meaning none; blue is how strongly the pixel bends (0 to 255), which the
 * glass filters use to keep the bending rim sharp while they soften the flat middle. For each pixel it finds how far inside the rounded pane it is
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
      field[index + 2] = Math.round(strength * 255);
      field[index + 3] = 255;
    }
  }
  return field;
}

/** The field as a PNG data URL for the filter's feImage (browser only). */
function fieldImage(size: GlassSize): string {
  return fieldToImage(displacementField(size), Math.max(1, Math.round(size.width)), Math.max(1, Math.round(size.height)));
}

function fieldToImage(field: Uint8ClampedArray, width: number, height: number): string {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext("2d");
  if (!context) return "";
  const image = context.createImageData(width, height);
  image.data.set(field);
  context.putImageData(image, 0, 0);
  return canvas.toDataURL("image/png");
}

/** The tab bar lens's field in three slices: its two rounded ends and one column of its middle. */
export type LensSlices = { left: string; middle: string; right: string; cap: number; height: number };

/**
 * The tab bar lens's field, cut so it can stretch: a capsule `height` tall bent over a shallow rim
 * (`rim` px), so the droplet's edge bends what is behind it while its middle stays true. The two
 * rounded ends keep their shape and the one-pixel middle column (which bends only up and down) is
 * stretched between them, so the field fits the lens at any width while it glides without being
 * drawn again (PortalTabBar.tsx moves the right end as the lens stretches).
 */
export function lensSliceFields(height: number, rim: number) {
  const h = Math.max(2, Math.round(height));
  const cap = Math.ceil(h / 2);
  const width = cap * 2 + 1;
  const field = displacementField({ width, height: h, radius: h / 2 }, rim);
  const slice = (from: number, to: number) => {
    const columns = to - from;
    const part = new Uint8ClampedArray(columns * h * 4);
    for (let y = 0; y < h; y += 1) part.set(field.subarray((y * width + from) * 4, (y * width + to) * 4), y * columns * 4);
    return part;
  };
  return { left: slice(0, cap), middle: slice(cap, cap + 1), right: slice(cap + 1, width), cap, height: h };
}

const lensImages = new Map<string, LensSlices>();

/** lensSliceFields as PNG data URLs, kept per height and rim: the tab bar draws them once. */
export function lensSlices(height: number, rim: number): LensSlices {
  const key = [Math.round(height), rim].join(":");
  const cached = lensImages.get(key);
  if (cached) return cached;
  const fields = lensSliceFields(height, rim);
  const slices = {
    left: fieldToImage(fields.left, fields.cap, fields.height),
    middle: fieldToImage(fields.middle, 1, fields.height),
    right: fieldToImage(fields.right, fields.cap, fields.height),
    cap: fields.cap,
    height: fields.height,
  };
  lensImages.set(key, slices);
  return slices;
}

/**
 * A panel's field cut into nine, so one filter can follow a panel of any size, even one that changes
 * size on every frame as it grows out of the control that opened it (components/GlassSurface.tsx):
 * four corners `size` px square, holding the rounded corner and the rim on either side of it, four
 * edges one pixel thick (the top and bottom ones bend only up and down, the side ones only sideways),
 * and a flat middle that does not bend at all. Built from a square `2 * size + 1` across, so every
 * slice is exact for a panel with these corners at its resting size.
 */
export function panelSliceFields(radius: number, rim: number) {
  const r = Math.max(0, Math.round(radius));
  const size = Math.ceil(Math.max(r, rim)) + 1;
  const across = size * 2 + 1;
  const field = displacementField({ width: across, height: across, radius: r }, rim);
  const cut = (left: number, top: number, width: number, height: number) => {
    const part = new Uint8ClampedArray(width * height * 4);
    for (let y = 0; y < height; y += 1) part.set(field.subarray(((top + y) * across + left) * 4, ((top + y) * across + left + width) * 4), y * width * 4);
    return part;
  };
  const far = size + 1;
  return {
    size,
    topLeft: cut(0, 0, size, size),
    topRight: cut(far, 0, size, size),
    bottomLeft: cut(0, far, size, size),
    bottomRight: cut(far, far, size, size),
    top: cut(size, 0, 1, size),
    bottom: cut(size, far, 1, size),
    left: cut(0, size, size, 1),
    right: cut(far, size, size, 1),
  };
}

/** panelSliceFields as PNG data URLs. */
export type PanelSlices = { size: number; topLeft: string; topRight: string; bottomLeft: string; bottomRight: string; top: string; bottom: string; left: string; right: string };

const panelImages = new Map<string, PanelSlices>();

/** panelSliceFields as PNG data URLs, kept per corner and rim: each kind of panel draws them once. */
export function panelSlices(radius: number, rim: number): PanelSlices {
  const key = [Math.round(radius), rim].join(":");
  const cached = panelImages.get(key);
  if (cached) return cached;
  const fields = panelSliceFields(radius, rim);
  const { size } = fields;
  const slices = {
    size,
    topLeft: fieldToImage(fields.topLeft, size, size),
    topRight: fieldToImage(fields.topRight, size, size),
    bottomLeft: fieldToImage(fields.bottomLeft, size, size),
    bottomRight: fieldToImage(fields.bottomRight, size, size),
    top: fieldToImage(fields.top, 1, size),
    bottom: fieldToImage(fields.bottom, 1, size),
    left: fieldToImage(fields.left, size, 1),
    right: fieldToImage(fields.right, size, 1),
  };
  panelImages.set(key, slices);
  return slices;
}

/**
 * Where each slice of a panel's field goes for a panel `width` by `height`: whole pixels, the edges
 * overlapping the corners by a pixel so no seam of flat field opens between them. A panel smaller
 * than two corners across (early in its growth) shrinks the corners to fit.
 */
export function panelSliceLayout(width: number, height: number, size: number) {
  const w = Math.max(2, Math.ceil(width));
  const h = Math.max(2, Math.ceil(height));
  const k = Math.max(1, Math.min(size, Math.floor(w / 2), Math.floor(h / 2)));
  const across = Math.max(1, w - k * 2 + 2);
  const down = Math.max(1, h - k * 2 + 2);
  return {
    width: w,
    height: h,
    topLeft: { x: 0, y: 0, width: k, height: k },
    topRight: { x: w - k, y: 0, width: k, height: k },
    bottomLeft: { x: 0, y: h - k, width: k, height: k },
    bottomRight: { x: w - k, y: h - k, width: k, height: k },
    top: { x: k - 1, y: 0, width: across, height: k },
    bottom: { x: k - 1, y: h - k, width: across, height: k },
    left: { x: 0, y: k - 1, width: k, height: down },
    right: { x: w - k, y: k - 1, width: k, height: down },
  };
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
export function useLiquidGlass(element: HTMLElement | null, { mirror = true, enabled = true }: { mirror?: boolean; enabled?: boolean } = {}): LiquidGlass | null {
  const [glass, setGlass] = useState<LiquidGlass | null>(null);
  useEffect(() => {
    const mode = enabled ? refractionMode(mirror) : null;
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
  }, [element, mirror, enabled]);
  return enabled && glass?.map ? glass : null;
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
