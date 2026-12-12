import type { MotionValue } from "motion/react";
import { useLayoutEffect, useRef } from "react";
import { DISPERSION_PX, LIQUID_GLASS_FILTER_ID, PRE_BLUR_PX, REFRACTION_PX, WOBBLE, channelMatrix, type LensSlices, type LiquidGlass } from "../lib/liquidGlassMap";

/**
 * The SVG filter a liquid glass pane refers to (lib/liquidGlassMap.ts), sized to its pane: the
 * floating unsaved-changes bar uses the default id, the phone tab bar its own (`id`).
 *
 * 1. The lens: the pane's displacement field, computed for its size and corners.
 * 2. A faint fractal-noise warp added to it, so the bend is liquid rather than perfectly even;
 *    it is fixed to the pane, so content moving beneath it seems to flow through the glass.
 * 3. The picture behind is softened a touch (the bend samples single pixels, so this keeps thin text
 *    from breaking into speckles), then displaced three times, once per colour channel, with red
 *    bending a little more and blue a little less than green, and put back together. Where the
 *    lens is flat the three agree exactly, so colour only separates along the bending rim.
 */
export function LiquidGlassFilter({
  glass,
  id = LIQUID_GLASS_FILTER_ID,
  refraction = REFRACTION_PX,
  dispersion = DISPERSION_PX,
  optics,
}: {
  glass: LiquidGlass;
  id?: string;
  /** The displacement scale; the rim moves what is behind it by up to half of this. */
  refraction?: number;
  /** How much more red and less blue bend than green: the colour split along the rim. */
  dispersion?: number;
  /** Thick glass (GlassOptics): a sharp bending rim around a softened middle, lit along its edge. */
  optics?: GlassOpticsProps;
}) {
  const { width, height, map } = glass;
  return (
    <svg aria-hidden="true" focusable="false" width="0" height="0" style={{ position: "absolute", width: 0, height: 0, overflow: "hidden" }}>
      <filter id={id} x="0" y="0" width={width} height={height} filterUnits="userSpaceOnUse" primitiveUnits="userSpaceOnUse" colorInterpolationFilters="sRGB">
        <feImage href={map} x="0" y="0" width={width} height={height} preserveAspectRatio="none" result="field" />
        <feTurbulence type="fractalNoise" baseFrequency="0.01 0.035" numOctaves="1" seed="7" result="noise" />
        <feComposite in="field" in2="noise" operator="arithmetic" k1="0" k2="1" k3={WOBBLE} k4={-WOBBLE / 2} result="lens" />
        <feGaussianBlur in="SourceGraphic" stdDeviation={optics ? optics.sharpen ?? 0.4 : PRE_BLUR_PX} result="soft" />
        <SplitDisplacement refraction={refraction} dispersion={dispersion} />
        {optics && <GlassOptics {...optics} />}
      </filter>
    </svg>
  );
}

export type GlassOpticsProps = {
  /** How much the flat middle is softened, in CSS px: enough for text on the glass to read. */
  frost: number;
  /** How far the sharp rim reaches in: the rim strength (blue, 0 to 1) is multiplied by this. */
  rimReach?: number;
  /** The light caught along the thick edge, as the opacity of white at its strongest. */
  rimLight?: number;
  /** The softening before the bend, which keeps single-pixel sampling from speckling text. */
  sharpen?: number;
  /**
   * Tones the softened middle into a narrow band of light (or, on dark glass, of dark) as [slope,
   * offset] applied to each colour channel, so text on the glass keeps its contrast over any page.
   * The rim is left as it is, so the bend stays vivid.
   */
  tone?: readonly [number, number];
};

/**
 * Thick glass, after the bend (`bent`): the flat middle is softened (`frost`) while the rim, where
 * the glass bends, stays sharp, so what passes the edge is seen bent and split into colour rather
 * than blurred away; and the edge catches a little light, strongest where it bends most. The rim is
 * read from the field's blue channel (lib/liquidGlassMap.ts displacementField).
 */
export function GlassOptics({ frost, rimReach = 2.4, rimLight = 0.14, tone }: GlassOpticsProps) {
  return (
    <>
      <feGaussianBlur in="bent" stdDeviation={frost} result={tone ? "blurred" : "frosted"} />
      {tone && (
        <feComponentTransfer in="blurred" result="frosted">
          <feFuncR type="linear" slope={tone[0]} intercept={tone[1]} />
          <feFuncG type="linear" slope={tone[0]} intercept={tone[1]} />
          <feFuncB type="linear" slope={tone[0]} intercept={tone[1]} />
        </feComponentTransfer>
      )}
      <feColorMatrix in="field" type="matrix" values={`0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 0 ${rimReach} 0 0`} result="rim" />
      <feComposite in="bent" in2="rim" operator="in" result="sharpRim" />
      <feComposite in="sharpRim" in2="frosted" operator="over" result="glass" />
      <feFlood floodColor="#ffffff" floodOpacity={rimLight} result="light" />
      <feComposite in="light" in2="rim" operator="in" result="edgeLight" />
      <feComposite in="edgeLight" in2="glass" operator="over" />
    </>
  );
}

/** The picture (`soft`) bent by the field (`lens`) once per colour channel and put back together as `bent`. */
export function SplitDisplacement({ refraction, dispersion, lens = "lens" }: { refraction: number; dispersion: number; lens?: string }) {
  const displace = (scale: number, result: string) => (
    <feDisplacementMap in="soft" in2={lens} scale={scale} xChannelSelector="R" yChannelSelector="G" result={result} />
  );
  return (
    <>
      {displace(refraction + dispersion, "bentRed")}
      <feColorMatrix in="bentRed" type="matrix" values={channelMatrix(0)} result="red" />
      {displace(refraction, "bentGreen")}
      <feColorMatrix in="bentGreen" type="matrix" values={channelMatrix(1)} result="green" />
      {displace(refraction - dispersion, "bentBlue")}
      <feColorMatrix in="bentBlue" type="matrix" values={channelMatrix(2)} result="blue" />
      <feBlend in="red" in2="green" mode="screen" result="redGreen" />
      <feBlend in="redGreen" in2="blue" mode="screen" result="bent" />
    </>
  );
}

/**
 * The tab bar lens's filter. Its field (lib/liquidGlassMap.ts lensSlices) is put together from the
 * lens's two rounded ends and one stretched middle column, and the right end follows the lens's
 * `width` as it stretches and gathers between tabs, so the rim bends true at every width without
 * the field being drawn again. Positions are whole pixels with a pixel of overlap, so no seam of
 * empty field (which would read as a hard push) opens between the slices. No noise warp: the
 * droplet is small and always on the move, so the bend alone reads as glass.
 */
export function LensGlassFilter({ id, slices, width, refraction, dispersion }: { id: string; slices: LensSlices; width: MotionValue<number>; refraction: number; dispersion: number }) {
  const filterRef = useRef<SVGFilterElement>(null);
  const middleRef = useRef<SVGFEImageElement>(null);
  const rightRef = useRef<SVGFEImageElement>(null);
  const { cap, height } = slices;

  useLayoutEffect(() => {
    const fit = (value: number) => {
      const whole = Math.max(cap * 2, Math.round(value));
      filterRef.current?.setAttribute("width", String(whole + 2));
      middleRef.current?.setAttribute("width", String(whole - cap * 2 + 1));
      rightRef.current?.setAttribute("x", String(whole - cap));
    };
    fit(width.get());
    return width.on("change", fit);
  }, [width, cap]);

  return (
    <svg aria-hidden="true" focusable="false" width="0" height="0" style={{ position: "absolute", width: 0, height: 0, overflow: "hidden" }}>
      <filter ref={filterRef} id={id} x="0" y="0" width={cap * 2 + 2} height={height} filterUnits="userSpaceOnUse" primitiveUnits="userSpaceOnUse" colorInterpolationFilters="sRGB">
        <feImage href={slices.left} x="0" y="0" width={cap} height={height} preserveAspectRatio="none" result="leftEnd" />
        <feImage ref={middleRef} href={slices.middle} x={cap} y="0" width="1" height={height} preserveAspectRatio="none" result="middle" />
        <feImage ref={rightRef} href={slices.right} x={cap} y="0" width={cap} height={height} preserveAspectRatio="none" result="rightEnd" />
        <feMerge result="lens">
          <feMergeNode in="leftEnd" />
          <feMergeNode in="middle" />
          <feMergeNode in="rightEnd" />
        </feMerge>
        <feGaussianBlur in="SourceGraphic" stdDeviation={0.6} result="soft" />
        <SplitDisplacement refraction={refraction} dispersion={dispersion} />
      </filter>
    </svg>
  );
}
