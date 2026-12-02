import { DISPERSION_PX, LIQUID_GLASS_FILTER_ID, PRE_BLUR_PX, REFRACTION_PX, WOBBLE, channelMatrix, type LiquidGlass } from "../lib/liquidGlassMap";

/**
 * The SVG filter the floating unsaved-changes bar refers to (lib/liquidGlassMap.ts), sized to its pane.
 *
 * 1. The lens: the pane's displacement field, computed for its size and corners.
 * 2. A faint fractal-noise warp added to it, so the bend is liquid rather than perfectly even;
 *    it is fixed to the pane, so content moving beneath it seems to flow through the glass.
 * 3. The picture behind is softened a touch (the bend samples single pixels, so this keeps thin text
 *    from breaking into speckles), then displaced three times, once per colour channel, with red
 *    bending a little more and blue a little less than green, and put back together. Where the
 *    lens is flat the three agree exactly, so colour only separates along the bending rim.
 */
export function LiquidGlassFilter({ glass }: { glass: LiquidGlass }) {
  const { width, height, map } = glass;
  const displace = (scale: number, result: string) => (
    <feDisplacementMap in="soft" in2="lens" scale={scale} xChannelSelector="R" yChannelSelector="G" result={result} />
  );
  return (
    <svg aria-hidden="true" focusable="false" width="0" height="0" style={{ position: "absolute", width: 0, height: 0, overflow: "hidden" }}>
      <filter id={LIQUID_GLASS_FILTER_ID} x="0" y="0" width={width} height={height} filterUnits="userSpaceOnUse" primitiveUnits="userSpaceOnUse" colorInterpolationFilters="sRGB">
        <feImage href={map} x="0" y="0" width={width} height={height} preserveAspectRatio="none" result="field" />
        <feTurbulence type="fractalNoise" baseFrequency="0.01 0.035" numOctaves="1" seed="7" result="noise" />
        <feComposite in="field" in2="noise" operator="arithmetic" k1="0" k2="1" k3={WOBBLE} k4={-WOBBLE / 2} result="lens" />
        <feGaussianBlur in="SourceGraphic" stdDeviation={PRE_BLUR_PX} result="soft" />
        {displace(REFRACTION_PX + DISPERSION_PX, "bentRed")}
        <feColorMatrix in="bentRed" type="matrix" values={channelMatrix(0)} result="red" />
        {displace(REFRACTION_PX, "bentGreen")}
        <feColorMatrix in="bentGreen" type="matrix" values={channelMatrix(1)} result="green" />
        {displace(REFRACTION_PX - DISPERSION_PX, "bentBlue")}
        <feColorMatrix in="bentBlue" type="matrix" values={channelMatrix(2)} result="blue" />
        <feBlend in="red" in2="green" mode="screen" result="redGreen" />
        <feBlend in="redGreen" in2="blue" mode="screen" />
      </filter>
    </svg>
  );
}
