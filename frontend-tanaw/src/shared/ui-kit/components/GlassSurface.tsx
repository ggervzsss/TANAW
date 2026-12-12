import type { MotionValue } from "motion/react";
import { useId, useLayoutEffect, useRef, useState, useSyncExternalStore, type CSSProperties } from "react";
import { cn } from "../lib/cn";
import { panelSliceLayout, panelSlices, refractionMode, usePlainGlass } from "../lib/liquidGlassMap";
import type { GlassFrame } from "../lib/originMorph";
import { GlassOptics, SplitDisplacement, type GlassOpticsProps } from "./LiquidGlass";
import "./GlassSurface.css";

/**
 * The phone surfaces that float over the page (the account menu, alerts, notifications, pickers and
 * popovers) are one material: the tab bar's liquid glass (lib/liquidGlassMap.ts), frosted more in the
 * middle because text sits on it. What passes under the rim is bent up to 17px, sharp, and split
 * faintly into colour; the middle is softened so the page reads as colour and shape, never as words
 * competing with the surface's own, and toned into a band of light (dark glass: of dark) so the
 * surface's text holds AA contrast over anything, a dark button or a map included; the thick edge
 * catches a little light.
 */
type Optics = { refraction: number; dispersion: number; rim: number; optics: GlassOpticsProps };
const PANEL_OPTICS: Optics = { refraction: 28, dispersion: 2.5, rim: 20, optics: { frost: 8, rimReach: 2.2, rimLight: 0.16 } };
const PANEL_TONE = { light: [0.41, 0.58], dark: [0.42, 0.02] } as const;

const subscribeTheme = (onChange: () => void) => {
  const observer = new MutationObserver(onChange);
  observer.observe(document.documentElement, { attributes: true, attributeFilter: ["class"] });
  return () => observer.disconnect();
};
const readDark = () => document.documentElement.classList.contains("dark");

const SLICES = ["top", "bottom", "left", "right", "topLeft", "topRight", "bottomLeft", "bottomRight"] as const;
type SliceName = (typeof SLICES)[number];

/**
 * A pane of the shared glass behind a surface's content. At rest it fills its positioned parent and
 * takes its corners (`radius`, in px, also shapes the bend). Given a `frame` (lib/originMorph.ts) it
 * follows it instead, frame by frame, as the surface grows out of its control: the bend is laid out
 * again for every size from nine prepared slices, so the rim bends true the whole way, not only once
 * it is open. A frame is measured from the surface's outer edge, so the pane covers its border too.
 * With `fixed` the pane is placed on the screen rather than in its parent: for a popover that may
 * scroll its own content, where a pane inside would scroll away with it and, reaching past the
 * popover as it grows, would give the popover scrollbars.
 *
 * Chromium-based browsers bend the real backdrop ([data-refraction="backdrop"]). Safari, iOS and
 * Firefox cannot filter a backdrop through SVG: they get the same pane frosted, with its rim light
 * and depth. Slow devices, reduced transparency and more contrast get a solid surface
 * (GlassSurface.css).
 */
export function GlassSurface({ radius, frame, fixed = false, className }: { radius: number; frame?: MotionValue<GlassFrame>; fixed?: boolean; className?: string }) {
  const plain = usePlainGlass();
  const dark = useSyncExternalStore(subscribeTheme, readDark, () => false);
  const [bends] = useState(() => refractionMode(false) === "backdrop");
  const slices = bends && !plain ? panelSlices(radius, PANEL_OPTICS.rim) : null;
  const id = `tanaw-glass-${useId().replace(/[^a-zA-Z0-9_-]/g, "")}`;
  const surfaceRef = useRef<HTMLSpanElement>(null);
  const filterRef = useRef<SVGFilterElement>(null);
  const images = useRef<Partial<Record<SliceName, SVGFEImageElement | null>>>({});

  useLayoutEffect(() => {
    const surface = surfaceRef.current;
    if (!surface) return undefined;
    let size = "";
    const fit = (width: number, height: number) => {
      if (!slices) return;
      const layout = panelSliceLayout(width, height, slices.size);
      const key = `${layout.width}x${layout.height}`;
      if (key === size) return;
      size = key;
      filterRef.current?.setAttribute("width", String(layout.width + 1));
      filterRef.current?.setAttribute("height", String(layout.height + 1));
      for (const name of SLICES) {
        const image = images.current[name];
        const box = layout[name];
        if (!image) continue;
        image.setAttribute("x", String(box.x));
        image.setAttribute("y", String(box.y));
        image.setAttribute("width", String(box.width));
        image.setAttribute("height", String(box.height));
      }
    };
    if (frame) {
      // Placed from the parent's padding edge; the frame counts from its outer edge.
      const parent = surface.parentElement;
      const borderLeft = parent?.clientLeft ?? 0;
      const borderTop = parent?.clientTop ?? 0;
      const place = (value: GlassFrame) => {
        surface.style.transform = fixed ? `translate(${value.left + value.x}px, ${value.top + value.y}px)` : `translate(${value.x - borderLeft}px, ${value.y - borderTop}px)`;
        surface.style.width = `${value.width}px`;
        surface.style.height = `${value.height}px`;
        surface.style.borderRadius = `${value.radius}px ${value.radius}px ${value.radiusBottom}px ${value.radiusBottom}px`;
        surface.style.opacity = value.opacity >= 1 ? "" : String(value.opacity);
        fit(value.width, value.height);
      };
      place(frame.get());
      return frame.on("change", place);
    }
    fit(surface.offsetWidth, surface.offsetHeight);
    if (typeof ResizeObserver === "undefined") return undefined;
    const observer = new ResizeObserver(() => fit(surface.offsetWidth, surface.offsetHeight));
    observer.observe(surface);
    return () => observer.disconnect();
  }, [frame, fixed, slices]);

  return (
    <>
      <span
        ref={surfaceRef}
        aria-hidden="true"
        data-glass-surface=""
        data-refraction={slices ? "backdrop" : undefined}
        className={cn("tanaw-glass", frame && "tanaw-glass--framed", frame && fixed && "tanaw-glass--fixed", className)}
        style={slices ? ({ "--glass-url": `url(#${id})`, borderRadius: frame ? undefined : `${radius}px` } as CSSProperties) : { borderRadius: frame ? undefined : `${radius}px` }}
      />
      {slices && (
        <svg aria-hidden="true" focusable="false" width="0" height="0" style={{ position: "absolute", width: 0, height: 0, overflow: "hidden" }}>
          <filter ref={filterRef} id={id} x="0" y="0" width="2" height="2" filterUnits="userSpaceOnUse" primitiveUnits="userSpaceOnUse" colorInterpolationFilters="sRGB">
            <feFlood floodColor="rgb(128, 128, 0)" result="flat" />
            {SLICES.map((name) => (
              <feImage
                key={name}
                ref={(node) => {
                  images.current[name] = node;
                }}
                href={slices[name]}
                x="0"
                y="0"
                width="0"
                height="0"
                preserveAspectRatio="none"
                result={name}
              />
            ))}
            <feMerge result="field">
              <feMergeNode in="flat" />
              {SLICES.map((name) => (
                <feMergeNode key={name} in={name} />
              ))}
            </feMerge>
            <feGaussianBlur in="SourceGraphic" stdDeviation={PANEL_OPTICS.optics.sharpen ?? 0.4} result="soft" />
            <SplitDisplacement refraction={PANEL_OPTICS.refraction} dispersion={PANEL_OPTICS.dispersion} lens="field" />
            <GlassOptics {...PANEL_OPTICS.optics} tone={dark ? PANEL_TONE.dark : PANEL_TONE.light} />
          </filter>
        </svg>
      )}
    </>
  );
}

/**
 * A solid surface's shape while it grows out of its control (lib/originMorph.ts): a phone dialog's
 * sheet, drawn in the sheet's own surface, border and shadow, following the frame on screen. The sheet
 * itself fades in over it, clipped to it, and the shape steps aside (hidden) once the sheet is open,
 * so the two never draw their shadows twice. It sits outside the sheet, since it starts at the
 * control, which is often nowhere near where the sheet ends up.
 */
export function MorphShape({ frame, className }: { frame: MotionValue<GlassFrame>; className?: string }) {
  const shapeRef = useRef<HTMLSpanElement>(null);
  useLayoutEffect(() => {
    const shape = shapeRef.current;
    if (!shape) return undefined;
    const place = (value: GlassFrame) => {
      shape.style.visibility = value.rest ? "hidden" : "";
      shape.style.transform = `translate(${value.left + value.x}px, ${value.top + value.y}px)`;
      shape.style.width = `${value.width}px`;
      shape.style.height = `${value.height}px`;
      shape.style.borderRadius = `${value.radius}px ${value.radius}px ${value.radiusBottom}px ${value.radiusBottom}px`;
      shape.style.opacity = value.opacity >= 1 ? "" : String(value.opacity);
    };
    place(frame.get());
    return frame.on("change", place);
  }, [frame]);
  return <span ref={shapeRef} aria-hidden="true" data-morph-shape="" className={cn("tanaw-morph-shape", className)} />;
}
