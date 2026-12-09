/**
 * Finding, checking and cleaning a handwritten signature in a photo or scan, using classic image
 * processing only: nothing here redraws, reconstructs or invents ink. Every kept pixel comes from
 * the image the person gave, and an image that cannot be cleaned faithfully is refused with the
 * reason, so the person can take a better one.
 *
 * The steps, on an RGBA image already reduced to a working size:
 *
 * 1. Lighting correction. Each colour channel's paper is estimated with a small opening, which
 *    takes out thin bright rims such as JPEG colour bleed, then a morphological closing
 *    (a maximum filter, then a minimum filter, wider than any pen stroke), which keeps shadows,
 *    gradients and coloured paper but not the ink. Dividing by it leaves the ink's own darkness,
 *    0 on paper and up to 1 for black ink, whatever the lighting.
 * 2. Ink detection with hysteresis: pixels clearly darker than the paper's own noise start the ink,
 *    and fainter pixels join only when they touch it, so thin and light strokes keep their
 *    continuity while paper grain stays behind.
 * 3. Ruled and printed lines are found with a small Hough search near the horizontal and vertical,
 *    and removed only where no stroke crosses them; a hand-drawn underline is not straight enough
 *    to be taken for one.
 * 4. Connected components are grouped by distance into clusters. The signature is the largest
 *    handwriting-like cluster; separate printed text, lines, objects and stray marks are dropped,
 *    and a second cluster of comparable size means another signature or other writing.
 * 5. Quality checks on the signature itself: size, darkness, shadow, glare, contrast, noise,
 *    compression, sharpness, and whether it runs off the edge of the image.
 * 6. The transparent result: each kept pixel's opacity follows its corrected darkness, so edges
 *    keep their natural anti-aliasing (no jagged or haloed outline), and the ink takes one colour,
 *    the median of its solid core. Tiny pinholes inside a stroke are closed; real gaps are not.
 * 7. A second check of that result against the corrected original: strokes kept, nothing added,
 *    no stray specks. A result that fails it is refused, not sent.
 *
 * These checks judge whether an image is usable, never whose signature it is.
 */

export type RgbaImage = { width: number; height: number; data: Uint8ClampedArray };

export type SignatureProblemCode =
  | "file-type"
  | "file-empty"
  | "file-too-large"
  | "too-many-pixels"
  | "unreadable"
  | "low-resolution"
  | "too-dark"
  | "faint"
  | "shadow"
  | "glare"
  | "noisy"
  | "compressed"
  | "blurry"
  | "cut-off"
  | "no-signature"
  | "complex-background"
  | "multiple"
  | "obstructed"
  | "damaged"
  | "timeout";

export type SignatureProblem = { code: SignatureProblemCode; title: string; message: string };

const PROBLEMS: Record<SignatureProblemCode, Omit<SignatureProblem, "code">> = {
  "file-type": { title: "File not supported", message: "Choose a PNG, JPG or WebP image of your signature." },
  "file-empty": { title: "Empty file", message: "This file is empty. Choose another image." },
  "file-too-large": { title: "File too large", message: "This image is larger than 5 MB. Choose a smaller one." },
  "too-many-pixels": { title: "Image too large", message: "This image has too many pixels. Crop it closer to your signature and try again." },
  unreadable: { title: "Image could not be opened", message: "This image could not be opened. It may be damaged; choose another file." },
  "low-resolution": { title: "Image too small", message: "This image is too small to show your signature clearly. Move closer, or scan it at a higher resolution." },
  "too-dark": { title: "Image too dark", message: "This image is too dark to find your signature. Sign on light, plain paper and take the photo in bright, even light." },
  faint: { title: "Signature too faint", message: "Your signature is too faint against the paper. Sign with a darker pen, or retake the photo in better light." },
  shadow: { title: "Shadow on the signature", message: "A strong shadow falls across your signature. Retake the photo in even light, without shadows." },
  glare: { title: "Glare on the signature", message: "Glare is washing out part of your signature. Tilt the paper away from the light and retake the photo." },
  noisy: { title: "Image too grainy", message: "This image is too grainy to separate your signature cleanly. Retake it in better light, or scan it instead." },
  compressed: { title: "Image heavily compressed", message: "This image has been compressed so much that the edges of your signature are lost. Upload the original photo or a higher-quality scan." },
  blurry: { title: "Blurry image", message: "The signature appears blurry. Hold the camera steady, let it focus, and retake the photo in better lighting." },
  "cut-off": { title: "Signature may be cut off", message: "Part of your signature may be cut off. Upload an image showing the complete signature, with some paper around it." },
  "no-signature": { title: "No signature found", message: "No clear signature could be detected. Upload a photo or scan of your signature on plain paper." },
  "complex-background": { title: "Background too busy", message: "The background is too complex to isolate your signature accurately. Sign on plain, light paper and retake the photo." },
  multiple: { title: "More than one signature or other writing", message: "This image has other writing or another signature beside yours. Crop it so only your signature shows." },
  obstructed: { title: "Something touches the signature", message: "Something is touching or covering your signature. Retake the photo with only the signature in view." },
  damaged: { title: "Couldn't separate the signature cleanly", message: "Your signature could not be separated from the background without damaging it. Upload a clearer image." },
  timeout: { title: "Taking too long", message: "Preparing this image took too long. Crop it closer to your signature and try again." },
};

export const signatureProblem = (code: SignatureProblemCode): SignatureProblem => ({ code, ...PROBLEMS[code] });

/** What the checks measured; kept with the result so the review can say why an image passed. */
export type SignatureQuality = {
  /** Typical stroke width, in working pixels. */
  strokeWidth: number;
  /** Estimated blur of the strokes' edges, in pixels at the size the signature is shown. */
  blur: number;
  /** The ink's darkness against its paper after lighting correction, 0 to 1. */
  contrast: number;
  /** The paper's brightness under the signature, 0 to 255. */
  paper: number;
  /** The darkest paper under the signature against the brightest paper, 0 to 1 (1 is even light). */
  lighting: number;
  /** The ink's darkness against the paper's grain. */
  signalToNoise: number;
  /** Ruled or printed lines taken out. */
  linesRemoved: number;
  /** Separate marks, text or objects left out. */
  marksRemoved: number;
  /** How closely the cleaned signature matches the corrected original, 0 to 1. */
  fidelity: number;
  /** The share of the original's solid strokes that the cleaned signature keeps, 0 to 1. */
  strokeRecall: number;
};

export type ExtractedSignature = {
  /** The crop, in the working image's pixels. */
  x: number;
  y: number;
  width: number;
  height: number;
  /** Opacity of each crop pixel, row by row. */
  alpha: Uint8ClampedArray;
  /** The ink's colour. */
  color: [number, number, number];
  quality: SignatureQuality;
};

export type ExtractionStage = "assessing" | "extracting" | "verifying";
export type ExtractionResult = { ok: true; signature: ExtractedSignature } | { ok: false; problem: SignatureProblem; quality?: Partial<SignatureQuality> };

export type ExtractionOptions = {
  /** Source pixels per working pixel, for judging the original resolution. */
  sourceScale?: number;
  /** JPEG block-artefact strength of the source, from `jpegBlockiness`; 1 means none. */
  blockiness?: number;
  onStage?: (stage: ExtractionStage) => void;
};

/* Thresholds. Each was set from the synthetic photos in the unit tests and the real encodes in the
   browser tests; see those for the conditions they separate. */
const LIMITS = {
  /** The signature's size in the source image, in pixels. */
  minSourceHeight: 45,
  minSourceWidth: 110,
  /** Paper luminance below this is too dark to work with. */
  minPaper: 70,
  /** The darkest paper under the signature must keep this share of the brightest paper's light. */
  minLighting: 0.4,
  /** Across the whole image: a shadow this deep over a tenth of it hides whatever is under it. */
  minImageLighting: 0.3,
  /** Share of the signature's area that may be washed-out glare. */
  maxGlare: 0.05,
  /** The ink's corrected darkness must reach this. */
  minContrast: 0.2,
  /** The ink's darkness against the paper's grain. */
  minSignalToNoise: 7,
  /** JPEG block artefacts stronger than this are too heavy. */
  maxBlockiness: 8,
  /** Edge blur, in pixels at display size. */
  maxDisplayBlur: 1.5,
  /** Share of the image that may look like ink before the background counts as too busy. */
  maxCoverage: 0.38,
  /** A separate cluster at least this share of the signature's ink is another signature or writing. */
  rivalShare: 0.3,
  /** The cleaned result must keep this share of the original's solid strokes... */
  minStrokeRecall: 0.95,
  /** ...and match the corrected original this closely overall. */
  minFidelity: 0.82,
} as const;

/** How large the shown signature is, in pixels: the preview and report signature box. */
const DISPLAY = { width: 560, height: 160 };

const clamp01 = (value: number) => (value < 0 ? 0 : value > 1 ? 1 : value);

/** Quantiles of values between 0 and 1. */
class Histogram {
  private readonly bins: Uint32Array;
  total = 0;
  constructor(private readonly size = 2048) {
    this.bins = new Uint32Array(size);
  }
  add(value: number) {
    const index = value <= 0 ? 0 : value >= 1 ? this.size - 1 : Math.floor(value * (this.size - 1));
    this.bins[index] += 1;
    this.total += 1;
  }
  quantile(fraction: number) {
    if (this.total === 0) return 0;
    const target = fraction * this.total;
    let seen = 0;
    for (let index = 0; index < this.size; index += 1) {
      seen += this.bins[index];
      if (seen >= target) return (index + 0.5) / (this.size - 1);
    }
    return 1;
  }
}

/**
 * A running maximum or minimum over a window of 2r + 1 along one line of an image (van Herk /
 * Gil-Werman): three comparisons per pixel whatever the window's width.
 */
function morphLine(source: Float32Array, target: Float32Array, start: number, step: number, length: number, radius: number, max: boolean, scratch: Float32Array[]) {
  const [padded, forward, backward] = scratch;
  const size = 2 * radius + 1;
  const total = length + 2 * radius;
  const fill = max ? -Infinity : Infinity;
  for (let index = 0; index < radius; index += 1) {
    padded[index] = fill;
    padded[radius + length + index] = fill;
  }
  for (let index = 0; index < length; index += 1) padded[radius + index] = source[start + index * step];
  for (let index = 0; index < total; index += 1) {
    const value = padded[index];
    forward[index] = index % size === 0 ? value : max ? (forward[index - 1] > value ? forward[index - 1] : value) : forward[index - 1] < value ? forward[index - 1] : value;
  }
  for (let index = total - 1; index >= 0; index -= 1) {
    const value = padded[index];
    backward[index] = index % size === size - 1 || index === total - 1 ? value : max ? (backward[index + 1] > value ? backward[index + 1] : value) : backward[index + 1] < value ? backward[index + 1] : value;
  }
  for (let index = 0; index < length; index += 1) {
    const left = backward[index];
    const right = forward[index + 2 * radius];
    target[start + index * step] = max ? (left > right ? left : right) : left < right ? left : right;
  }
}

function morph(source: Float32Array, width: number, height: number, radius: number, max: boolean) {
  const longest = Math.max(width, height) + 2 * radius;
  const scratch = [new Float32Array(longest), new Float32Array(longest), new Float32Array(longest)];
  const rows = new Float32Array(source.length);
  const out = new Float32Array(source.length);
  for (let y = 0; y < height; y += 1) morphLine(source, rows, y * width, 1, width, radius, max, scratch);
  for (let x = 0; x < width; x += 1) morphLine(rows, out, x, width, height, radius, max, scratch);
  return out;
}

/**
 * The paper under the ink: a closing wider than any stroke keeps lighting, shadows and paper colour.
 * A small opening first takes away thin bright rims, such as the colour JPEG bleeds beside blue ink
 * on yellow paper; left in, the closing would bridge between them and lift the paper to their level.
 * The opening stays small beside the closing: it also fills the paper inside tight loops, and the
 * closing must still span the blob that leaves.
 */
const paperEstimate = (channel: Float32Array, width: number, height: number, radius: number) => {
  const rim = Math.max(1, Math.min(4, Math.floor(radius / 8)));
  const opened = morph(morph(channel, width, height, rim, false), width, height, rim, true);
  return morph(morph(opened, width, height, radius, true), width, height, radius, false);
};

/** Chamfer (3-4) distance of each ink pixel to the nearest paper, in thirds of a pixel. */
function distanceToPaper(mask: Uint8Array, width: number, height: number) {
  const distance = new Uint16Array(mask.length);
  const big = 60000;
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const index = y * width + x;
      if (!mask[index]) continue;
      let best = big;
      const up = y > 0;
      best = Math.min(best, x > 0 ? distance[index - 1] + 3 : 3, up ? distance[index - width] + 3 : 3);
      best = Math.min(best, up && x > 0 ? distance[index - width - 1] + 4 : 4, up && x < width - 1 ? distance[index - width + 1] + 4 : 4);
      distance[index] = best;
    }
  }
  for (let y = height - 1; y >= 0; y -= 1) {
    for (let x = width - 1; x >= 0; x -= 1) {
      const index = y * width + x;
      if (!mask[index]) continue;
      const down = y < height - 1;
      let best = distance[index];
      best = Math.min(best, x < width - 1 ? distance[index + 1] + 3 : 3, down ? distance[index + width] + 3 : 3);
      best = Math.min(best, down && x < width - 1 ? distance[index + width + 1] + 4 : 4, down && x > 0 ? distance[index + width - 1] + 4 : 4);
      distance[index] = best;
    }
  }
  return distance;
}

/** Ridge pixels: the middle of a stroke, where the distance to paper peaks. */
function isRidge(distance: Uint16Array, width: number, height: number, x: number, y: number) {
  const value = distance[y * width + x];
  if (value === 0) return false;
  for (let dy = -1; dy <= 1; dy += 1) {
    for (let dx = -1; dx <= 1; dx += 1) {
      const nx = x + dx;
      const ny = y + dy;
      if ((dx || dy) && nx >= 0 && ny >= 0 && nx < width && ny < height && distance[ny * width + nx] > value) return false;
    }
  }
  return true;
}

/** The typical stroke width of a mask's ink, in pixels, from its ridges. */
function strokeWidthOf(mask: Uint8Array, width: number, height: number) {
  const distance = distanceToPaper(mask, width, height);
  const histogram = new Histogram(512);
  for (let y = 0; y < height; y += 1) for (let x = 0; x < width; x += 1) if (mask[y * width + x] && isRidge(distance, width, height, x, y)) histogram.add(distance[y * width + x] / 300);
  if (histogram.total === 0) return { width: 2, distance };
  return { width: Math.max(1, (2 * histogram.quantile(0.5) * 300) / 3 - 1), distance };
}

/** Ink pixels connected to clearly dark ones: thin and faint strokes keep their continuity, paper grain does not. */
function hysteresis(darkness: Float32Array, width: number, height: number, low: number, high: number) {
  const mask = new Uint8Array(darkness.length);
  const stack = new Int32Array(darkness.length);
  let top = 0;
  for (let index = 0; index < darkness.length; index += 1) {
    if (darkness[index] >= high && !mask[index]) {
      mask[index] = 1;
      stack[top++] = index;
      while (top > 0) {
        const current = stack[--top];
        const x = current % width;
        const y = (current - x) / width;
        for (let dy = -1; dy <= 1; dy += 1) {
          const ny = y + dy;
          if (ny < 0 || ny >= height) continue;
          for (let dx = -1; dx <= 1; dx += 1) {
            const nx = x + dx;
            if (nx < 0 || nx >= width) continue;
            const next = ny * width + nx;
            if (!mask[next] && darkness[next] >= low) {
              mask[next] = 1;
              stack[top++] = next;
            }
          }
        }
      }
    }
  }
  return mask;
}

type Component = {
  area: number;
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
  /** Mean ridge distance, in thirds of a pixel, and how many ridge pixels it came from. */
  ridgeSum: number;
  ridgeCount: number;
  /** Share of its pixels inside a removed line's band. */
  lineShare: number;
  /** Pixels deeper inside the ink than any pen stroke reaches: the body of an object, not a stroke. */
  deep: number;
};

/** 8-connected components of a mask: labels (0 for paper, else index + 1) and each one's extent. */
function labelComponents(mask: Uint8Array, width: number, height: number, distance: Uint16Array, lineZone: Uint8Array, limit: number, deepDistance: number) {
  const labels = new Int32Array(mask.length);
  const components: Component[] = [];
  const stack = new Int32Array(mask.length);
  for (let start = 0; start < mask.length; start += 1) {
    if (!mask[start] || labels[start]) continue;
    if (components.length >= limit) return null;
    const label = components.length + 1;
    const component: Component = { area: 0, minX: width, minY: height, maxX: -1, maxY: -1, ridgeSum: 0, ridgeCount: 0, lineShare: 0, deep: 0 };
    let inLine = 0;
    let top = 0;
    stack[top++] = start;
    labels[start] = label;
    while (top > 0) {
      const current = stack[--top];
      const x = current % width;
      const y = (current - x) / width;
      component.area += 1;
      if (x < component.minX) component.minX = x;
      if (x > component.maxX) component.maxX = x;
      if (y < component.minY) component.minY = y;
      if (y > component.maxY) component.maxY = y;
      if (lineZone[current]) inLine += 1;
      if (distance[current] >= deepDistance) component.deep += 1;
      if (isRidge(distance, width, height, x, y)) {
        component.ridgeSum += distance[current];
        component.ridgeCount += 1;
      }
      for (let dy = -1; dy <= 1; dy += 1) {
        const ny = y + dy;
        if (ny < 0 || ny >= height) continue;
        for (let dx = -1; dx <= 1; dx += 1) {
          const nx = x + dx;
          if (nx < 0 || nx >= width) continue;
          const next = ny * width + nx;
          if (mask[next] && !labels[next]) {
            labels[next] = label;
            stack[top++] = next;
          }
        }
      }
    }
    component.lineShare = inLine / component.area;
    components.push(component);
  }
  return { labels, components };
}

/**
 * Straight lines across most of the image (ruled paper, a form's signature line, a printed rule),
 * near horizontal, found with a Hough search over small angles. A line is taken out only where it
 * runs alone: wherever a stroke crosses it, touches it or runs along it, the run of ink there is
 * thicker than the line and is kept whole, and a line lighter than the ink gives up only its own
 * light pixels. Returns how many lines were taken out.
 */
function removeLines(mask: Uint8Array, darkness: Float32Array, span: number, across: number, strokeWidth: number, inkLevel: number, lineZone: Uint8Array) {
  const at = (x: number, y: number) => y * span + x;
  const xs: number[] = [];
  const ys: number[] = [];
  for (let y = 0; y < across; y += 1) for (let x = 0; x < span; x += 1) if (mask[at(x, y)]) xs.push(x), ys.push(y);
  if (xs.length === 0) return 0;
  // A sample is enough to find a line that long; a dense image is not walked in full at every angle.
  const stride = Math.max(1, Math.ceil(xs.length / 60000));
  const maxThickness = Math.max(5, Math.round(2.5 * strokeWidth + 2));
  const minLength = 0.6 * span;
  const candidates: Array<{ slope: number; offset: number; count: number }> = [];
  for (let degrees = -7; degrees <= 7; degrees += 0.5) {
    const slope = Math.tan((degrees * Math.PI) / 180);
    const shift = Math.ceil(Math.abs(slope) * span) + 1;
    const bins = new Uint32Array(across + 2 * shift);
    for (let index = 0; index < xs.length; index += stride) bins[Math.round(ys[index] - xs[index] * slope) + shift] += 1;
    for (let bin = 1; bin < bins.length - 1; bin += 1) {
      const count = bins[bin] * stride;
      if (count >= minLength * 0.5 && bins[bin] >= bins[bin - 1] && bins[bin] >= bins[bin + 1]) candidates.push({ slope, offset: bin - shift, count });
    }
  }
  candidates.sort((a, b) => b.count - a.count);
  const found: Array<{ slope: number; offset: number }> = [];
  for (const candidate of candidates.slice(0, 40)) {
    const middle = candidate.offset + (candidate.slope * span) / 2;
    if (found.some((line) => Math.abs(line.offset + (line.slope * span) / 2 - middle) < maxThickness + 2 && Math.abs(line.slope - candidate.slope) < 0.03)) continue;
    // Walk along the line: where it is covered, the run of ink across it there.
    const runs: Array<[number, number, number]> = [];
    for (let x = 0; x < span; x += 1) {
      const expected = Math.round(candidate.offset + x * candidate.slope);
      let hit = -1;
      for (const delta of [0, -1, 1, -2, 2]) {
        const y = expected + delta;
        if (y >= 0 && y < across && mask[at(x, y)]) {
          hit = y;
          break;
        }
      }
      if (hit < 0) continue;
      let top = hit;
      let bottom = hit;
      while (top > 0 && mask[at(x, top - 1)] && hit - top < maxThickness * 3) top -= 1;
      while (bottom < across - 1 && mask[at(x, bottom + 1)] && bottom - hit < maxThickness * 3) bottom += 1;
      runs.push([x, top, bottom]);
    }
    if (runs.length < minLength) continue;
    const first = runs[0][0];
    const last = runs[runs.length - 1][0];
    if (last - first < minLength || runs.length < 0.8 * (last - first)) continue;
    // Straight and even, as printed or ruled lines are; a hand-drawn stroke wanders more than this.
    const thin = runs.filter(([, top, bottom]) => bottom - top + 1 <= maxThickness);
    if (thin.length < 0.7 * runs.length) continue;
    let sx = 0;
    let sy = 0;
    let sxx = 0;
    let sxy = 0;
    for (const [x, top, bottom] of thin) {
      const centre = (top + bottom) / 2;
      sx += x;
      sy += centre;
      sxx += x * x;
      sxy += x * centre;
    }
    const count = thin.length;
    const slope = (count * sxy - sx * sy) / Math.max(1e-9, count * sxx - sx * sx);
    const intercept = (sy - slope * sx) / count;
    let residual = 0;
    for (const [x, top, bottom] of thin) residual += ((top + bottom) / 2 - (intercept + slope * x)) ** 2;
    if (Math.sqrt(residual / count) > Math.max(1.1, 0.0025 * (last - first))) continue;
    // The line's own thickness and darkness, from where it runs alone.
    const thicknesses = thin.map(([, top, bottom]) => bottom - top + 1).sort((a, b) => a - b);
    const lineThickness = thicknesses[Math.floor(thicknesses.length / 2)];
    const tones: number[] = [];
    for (const [x, top, bottom] of thin) for (let y = top; y <= bottom; y += 1) tones.push(darkness[at(x, y)]);
    tones.sort((a, b) => a - b);
    const lineLevel = tones[Math.floor(tones.length / 2)] ?? inkLevel;
    // Ink clearly darker than the line survives inside it.
    const inkCut = inkLevel > lineLevel * 1.35 + 0.05 ? lineLevel + 0.45 * (inkLevel - lineLevel) : Infinity;
    found.push({ slope: candidate.slope, offset: candidate.offset });
    for (const [x, top, bottom] of runs) {
      const expected = intercept + slope * x;
      for (let y = Math.max(0, Math.floor(expected - lineThickness)); y <= Math.min(across - 1, Math.ceil(expected + lineThickness)); y += 1) lineZone[at(x, y)] = 1;
      if (bottom - top + 1 > lineThickness + 1) {
        // Where a stroke crosses the line, the line's own lighter pixels beside it still go.
        if (inkCut === Infinity) continue;
        const reach = lineThickness / 2 + 0.5;
        for (let y = Math.max(top, Math.ceil(expected - reach)); y <= Math.min(bottom, Math.floor(expected + reach)); y += 1) if (darkness[at(x, y)] < inkCut) mask[at(x, y)] = 0;
        continue;
      }
      for (let y = top; y <= bottom; y += 1) if (darkness[at(x, y)] < inkCut) mask[at(x, y)] = 0;
    }
  }
  return found.length;
}

/** JPEG 8x8 block artefacts in a grey image: how much stronger pixel steps are on the block grid than off it. */
export function jpegBlockiness(gray: Float32Array, width: number, height: number) {
  const phase = (horizontal: boolean) => {
    const sums = new Float64Array(8);
    const counts = new Float64Array(8);
    for (let y = 1; y < height - 1; y += 1) {
      for (let x = 1; x < width - 1; x += 1) {
        const index = y * width + x;
        const step = horizontal ? Math.abs(gray[index + 1] - gray[index]) : Math.abs(gray[index + width] - gray[index]);
        // Only smooth areas: at the ink's edges the steps are the image's own, not the encoder's.
        const across = horizontal ? Math.abs(gray[index + width] - gray[index - width]) : Math.abs(gray[index + 1] - gray[index - 1]);
        if (step > 24 || across > 24) continue;
        const position = (horizontal ? x : y) % 8;
        sums[position] += step;
        counts[position] += 1;
      }
    }
    const means = [...sums].map((sum, index) => (counts[index] ? sum / counts[index] : 0));
    const sorted = [...means].sort((a, b) => a - b);
    const typical = (sorted[3] + sorted[4]) / 2;
    const peak = sorted[7];
    return peak < 0.6 ? 1 : peak / Math.max(0.25, typical);
  };
  return Math.max(phase(true), phase(false));
}

type Cluster = { members: number[]; mass: number; minX: number; minY: number; maxX: number; maxY: number; text: boolean; line: boolean; object: boolean };

/** Rows of similar, small marks sharing a baseline, as printed or typed text has. */
function looksLikeText(members: Component[]) {
  if (members.length < 5) return false;
  const heights = members.map((member) => member.maxY - member.minY + 1).sort((a, b) => a - b);
  const median = heights[Math.floor(heights.length / 2)];
  const mean = heights.reduce((total, value) => total + value, 0) / heights.length;
  const spread = Math.sqrt(heights.reduce((total, value) => total + (value - mean) ** 2, 0) / heights.length) / Math.max(1, mean);
  const bottoms = members.map((member) => member.maxY).sort((a, b) => a - b);
  const baseline = bottoms[Math.floor(bottoms.length / 2)];
  const aligned = members.filter((member) => Math.abs(member.maxY - baseline) <= Math.max(2, 0.2 * median)).length / members.length;
  return spread <= 0.4 && aligned >= 0.7;
}

/**
 * Finds, checks and cleans the signature in an image. The image should already be at working size
 * (about two megapixels at most); `sourceScale` says how much larger the original was.
 */
export function extractSignature(image: RgbaImage, options: ExtractionOptions = {}): ExtractionResult {
  const { width, height, data } = image;
  const sourceScale = options.sourceScale ?? 1;
  const n = width * height;
  // In a very small image strokes break apart, so what looks like stray marks is often the signature.
  const small = Math.min(width, height) * sourceScale < 100;
  const fail = (code: SignatureProblemCode, quality?: Partial<SignatureQuality>): ExtractionResult => ({
    ok: false,
    problem: signatureProblem(small && (code === "multiple" || code === "no-signature" || code === "complex-background" || code === "noisy") ? "low-resolution" : code),
    quality,
  });
  if (width < 16 || height < 8) return fail("low-resolution");
  options.onStage?.("assessing");

  // Transparent images are read as if on white paper, so one path serves photos, scans and cut-outs.
  const channels = [new Float32Array(n), new Float32Array(n), new Float32Array(n)];
  const luminance = new Float32Array(n);
  for (let index = 0; index < n; index += 1) {
    const alpha = data[index * 4 + 3] / 255;
    const paper = 255 * (1 - alpha);
    const r = data[index * 4] * alpha + paper;
    const g = data[index * 4 + 1] * alpha + paper;
    const b = data[index * 4 + 2] * alpha + paper;
    channels[0][index] = r;
    channels[1][index] = g;
    channels[2][index] = b;
    luminance[index] = 0.2126 * r + 0.7152 * g + 0.0722 * b;
  }

  // A first, rough look for the ink, only to learn how wide the strokes are.
  const luminanceHistogram = new Histogram(256);
  for (let index = 0; index < n; index += 1) luminanceHistogram.add(luminance[index] / 255);
  const roughPaper = luminanceHistogram.quantile(0.9) * 255;
  if (roughPaper < LIMITS.minPaper) return fail("too-dark", { paper: roughPaper });
  const rough = new Uint8Array(n);
  for (let index = 0; index < n; index += 1) rough[index] = luminance[index] < roughPaper * 0.72 ? 1 : 0;
  const roughStroke = strokeWidthOf(rough, width, height).width;

  // 1. Lighting correction.
  const shortSide = Math.min(width, height);
  const radius = Math.min(64, Math.max(6, Math.round(0.05 * shortSide), Math.ceil(1.6 * roughStroke) + 3));
  const globalPaper = radius * 3 > shortSide;
  const darkness = new Float32Array(n);
  // The same darkness before it is clipped at the paper: the paper's grain is measured on both sides of it.
  const signedDarkness = new Float32Array(n).fill(-1);
  const paperLuminance = new Float32Array(n);
  const corrected = new Uint8ClampedArray(n * 3);
  const weights = [0.2126, 0.7152, 0.0722];
  for (let channel = 0; channel < 3; channel += 1) {
    const values = channels[channel];
    let background: Float32Array;
    if (globalPaper) {
      // Too small an image for a local estimate: the paper is its light end, everywhere.
      const histogram = new Histogram(256);
      for (let index = 0; index < n; index += 1) histogram.add(values[index] / 255);
      background = new Float32Array(n).fill(Math.max(1, histogram.quantile(0.9) * 255));
    } else {
      background = paperEstimate(values, width, height, radius);
    }
    for (let index = 0; index < n; index += 1) {
      const paper = Math.max(1, background[index]);
      const ratio = Math.min(1, values[index] / paper);
      const ink = 1 - ratio;
      if (ink > darkness[index]) darkness[index] = ink;
      const signed = 1 - values[index] / paper;
      if (signed > signedDarkness[index]) signedDarkness[index] = signed;
      paperLuminance[index] += weights[channel] * paper;
      corrected[index * 3 + channel] = Math.round(255 * ratio);
    }
  }

  // A deep shadow over part of the page is judged first: in it the grain is magnified many times and
  // the ink falls apart, so nothing found afterwards would describe the photo's real problem.
  const imagePaper = new Histogram(256);
  for (let index = 0; index < n; index += 4) imagePaper.add(paperLuminance[index] / 255);
  const brightPaper = imagePaper.quantile(0.95) * 255;
  const typicalPaper = imagePaper.quantile(0.5) * 255;
  if ((imagePaper.quantile(0.1) * 255) / Math.max(1, brightPaper) < LIMITS.minImageLighting) return fail("shadow", { lighting: (imagePaper.quantile(0.1) * 255) / Math.max(1, brightPaper) });
  // Glare: paper blown out to white where the page is otherwise greyer under the camera's light.
  const hotPaper = Math.max(250, typicalPaper + 6);

  // 2. Ink detection: the paper's level and grain, then hysteresis between noise and the ink's own darkness.
  const signedHistogram = new Histogram(4096);
  for (let index = 0; index < n; index += 1) signedHistogram.add((signedDarkness[index] + 1) / 2);
  const signedLevel = 2 * signedHistogram.quantile(0.5) - 1;
  const paperLevel = Math.max(0, signedLevel);
  const deviation = new Histogram();
  for (let index = 0; index < n; index += 1) deviation.add(Math.abs(signedDarkness[index] - signedLevel));
  const grain = Math.max(0.003, 1.4826 * deviation.quantile(0.5));
  if (grain > 0.07) return fail("noisy", { signalToNoise: 0 });
  const clearThreshold = Math.max(paperLevel + 8 * grain, 0.12);
  const clear = new Histogram();
  let darkest = 0;
  for (let index = 0; index < n; index += 1) {
    if (darkness[index] >= clearThreshold) clear.add(darkness[index]);
    if (darkness[index] > darkest) darkest = darkness[index];
  }
  if (clear.total < Math.max(30, 0.0002 * n)) return fail(darkest > paperLevel + 4 * grain + 0.04 ? "faint" : "no-signature", { contrast: darkest });
  const inkLevel = clear.quantile(0.9);
  const high = Math.max(paperLevel + 5 * grain, 0.5 * inkLevel, 0.1);
  const low = Math.max(paperLevel + 3 * grain, 0.25 * inkLevel, 0.06);
  const mask = hysteresis(darkness, width, height, low, high);
  let coverage = 0;
  for (let index = 0; index < n; index += 1) coverage += mask[index];
  if (coverage / n > LIMITS.maxCoverage) return fail("complex-background");
  {
    // Glare over the writing washes part of it away; measured where the ink is.
    let minX = width;
    let minY = height;
    let maxX = -1;
    let maxY = -1;
    for (let y = 0; y < height; y += 1)
      for (let x = 0; x < width; x += 1)
        if (mask[y * width + x]) {
          if (x < minX) minX = x;
          if (x > maxX) maxX = x;
          if (y < minY) minY = y;
          if (y > maxY) maxY = y;
        }
    let hot = 0;
    for (let y = minY; y <= maxY; y += 1) for (let x = minX; x <= maxX; x += 1) if (paperLuminance[y * width + x] >= hotPaper) hot += 1;
    if (hot / Math.max(1, (maxX - minX + 1) * (maxY - minY + 1)) > LIMITS.maxGlare) return fail("glare");
  }

  // 3. Ruled and printed lines.
  const lineZone = new Uint8Array(n);
  const inkStroke = strokeWidthOf(mask, width, height).width;
  let linesRemoved = removeLines(mask, darkness, width, height, inkStroke, inkLevel, lineZone);
  {
    // Vertical lines (a margin rule): the same search on the transposed image.
    const transposedMask = new Uint8Array(n);
    const transposedDarkness = new Float32Array(n);
    const transposedZone = new Uint8Array(n);
    for (let y = 0; y < height; y += 1)
      for (let x = 0; x < width; x += 1) {
        transposedMask[x * height + y] = mask[y * width + x];
        transposedDarkness[x * height + y] = darkness[y * width + x];
      }
    const vertical = removeLines(transposedMask, transposedDarkness, height, width, inkStroke, inkLevel, transposedZone);
    if (vertical) {
      linesRemoved += vertical;
      for (let y = 0; y < height; y += 1) {
        for (let x = 0; x < width; x += 1) {
          mask[y * width + x] = transposedMask[x * height + y];
          if (transposedZone[x * height + y]) lineZone[y * width + x] = 1;
        }
      }
    }
  }

  // 4. Components and clusters, with the stroke width measured once the lines are out.
  const { width: strokeWidth, distance } = strokeWidthOf(mask, width, height);
  const objectThickness = Math.max(3.5 * strokeWidth, strokeWidth + 8);
  const labelled = labelComponents(mask, width, height, distance, lineZone, 6000, Math.round((objectThickness / 2) * 3));
  if (!labelled) return fail("complex-background");
  const { labels, components } = labelled;
  if (components.length === 0) return fail("no-signature");
  const speckArea = Math.max(4, 0.6 * strokeWidth * strokeWidth);
  const objectDepth = Math.max(30, 0.5 * objectThickness * objectThickness);
  const isObject = (component: Component) => component.deep >= objectDepth;
  const parts = components.map((component, index) => ({ component, index })).filter(({ component }) => component.area >= speckArea && component.lineShare < 0.6);
  if (parts.length === 0) return fail("no-signature");
  if (parts.length > 3000) return fail("complex-background");
  const writing = parts.filter(({ component }) => !isObject(component));
  const heightsByArea = (writing.length ? writing : parts).map(({ component }) => [component.maxY - component.minY + 1, component.area] as const).sort((a, b) => a[0] - b[0]);
  const totalArea = heightsByArea.reduce((total, [, area]) => total + area, 0);
  let typicalHeight = heightsByArea[heightsByArea.length - 1][0];
  for (let index = 0, seen = 0; index < heightsByArea.length; index += 1) {
    seen += heightsByArea[index][1];
    if (seen >= totalArea / 2) {
      typicalHeight = heightsByArea[index][0];
      break;
    }
  }
  // Words of one signature sit side by side; anything further, or above or below, is something else.
  const gapX = Math.max(1.0 * typicalHeight, 8 * strokeWidth);
  const gapY = Math.max(0.4 * typicalHeight, 4 * strokeWidth);
  const parent = parts.map((_, index) => index);
  const find = (index: number): number => {
    while (parent[index] !== index) index = parent[index] = parent[parent[index]];
    return index;
  };
  const order = parts.map((_, index) => index).sort((a, b) => parts[a].component.minX - parts[b].component.minX);
  for (let i = 0; i < order.length; i += 1) {
    const a = parts[order[i]].component;
    if (isObject(a)) continue;
    for (let j = i + 1; j < order.length; j += 1) {
      const b = parts[order[j]].component;
      if (b.minX - a.maxX > gapX) break;
      // An object touching the signature is one component with it; one merely nearby stays apart.
      if (isObject(b)) continue;
      const dy = Math.max(0, Math.max(a.minY, b.minY) - Math.min(a.maxY, b.maxY));
      if (dy <= gapY) parent[find(order[i])] = find(order[j]);
    }
  }
  const byRoot = new Map<number, Cluster>();
  parts.forEach(({ component }, index) => {
    const root = find(index);
    const cluster = byRoot.get(root) ?? { members: [], mass: 0, minX: width, minY: height, maxX: -1, maxY: -1, text: false, line: false, object: false };
    cluster.members.push(index);
    cluster.mass += component.area;
    cluster.minX = Math.min(cluster.minX, component.minX);
    cluster.minY = Math.min(cluster.minY, component.minY);
    cluster.maxX = Math.max(cluster.maxX, component.maxX);
    cluster.maxY = Math.max(cluster.maxY, component.maxY);
    byRoot.set(root, cluster);
  });
  const clusters = [...byRoot.values()];
  for (const cluster of clusters) {
    const members = cluster.members.map((index) => parts[index].component);
    cluster.text = looksLikeText(members);
    const objectMass = members.filter(isObject).reduce((total, member) => total + member.area, 0);
    cluster.object = objectMass > 0.6 * cluster.mass;
    const clusterHeight = cluster.maxY - cluster.minY + 1;
    const clusterWidth = cluster.maxX - cluster.minX + 1;
    cluster.line = (clusterHeight <= 3 * strokeWidth + 2 && clusterWidth >= 0.3 * width) || (clusterWidth <= 3 * strokeWidth + 2 && clusterHeight >= 0.3 * height);
  }
  // Cut off: writing that meets the image's edge and carries on inward, rather than only touching it.
  const cutByEdge = (ink: Uint8Array) => {
    const depth = Math.max(2, Math.round(1.5 * strokeWidth));
    const minimumContact = Math.max(2, Math.ceil(0.6 * strokeWidth));
    if (depth >= Math.min(width, height)) return false;
    const edges: Array<{ length: number; at: (step: number, inward: number) => number }> = [
      { length: width, at: (step, inward) => inward * width + step },
      { length: width, at: (step, inward) => (height - 1 - inward) * width + step },
      { length: height, at: (step, inward) => step * width + inward },
      { length: height, at: (step, inward) => step * width + (width - 1 - inward) },
    ];
    for (const edge of edges) {
      let runStart = -1;
      for (let step = 0; step <= edge.length; step += 1) {
        const touching = step < edge.length && ink[edge.at(step, 0)];
        if (touching && runStart < 0) runStart = step;
        if (touching || runStart < 0) continue;
        if (step - runStart >= minimumContact) {
          // A loop that only grazes the edge curves away from it; a cut stroke is still there further in.
          for (let probe = Math.max(0, runStart - depth); probe < Math.min(edge.length, step + depth); probe += 1) if (ink[edge.at(probe, depth)] && ink[edge.at(probe, Math.ceil(depth / 2))]) return true;
        }
        runStart = -1;
      }
    }
    return false;
  };
  // Sharpness: how quickly the ink's edges rise. A blurred edge spreads its rise over more pixels.
  function blurOf(ink: Uint8Array, box: { minX: number; minY: number; maxX: number; maxY: number }, inkContrast: number) {
    const edgeSlopes = new Histogram();
    for (let y = Math.max(2, box.minY); y <= Math.min(height - 3, box.maxY); y += 1) {
      for (let x = Math.max(2, box.minX); x <= Math.min(width - 3, box.maxX); x += 1) {
        const index = y * width + x;
        if (!ink[index] || (ink[index - 1] && ink[index + 1] && ink[index - width] && ink[index + width])) continue;
        let steepest = 0;
        for (let dy = -1; dy <= 1; dy += 1) {
          for (let dx = -1; dx <= 1; dx += 1) {
            const c = index + dy * width + dx;
            const gx = darkness[c - width + 1] + 2 * darkness[c + 1] + darkness[c + width + 1] - darkness[c - width - 1] - 2 * darkness[c - 1] - darkness[c + width - 1];
            const gy = darkness[c + width - 1] + 2 * darkness[c + width] + darkness[c + width + 1] - darkness[c - width - 1] - 2 * darkness[c - width] - darkness[c - width + 1];
            const slope = Math.hypot(gx, gy) / 8;
            if (slope > steepest) steepest = slope;
          }
        }
        edgeSlopes.add(steepest);
      }
    }
    const edgeSpread = inkContrast / (Math.sqrt(2 * Math.PI) * Math.max(1e-3, edgeSlopes.quantile(0.5)));
    const displayScale = Math.min(1, DISPLAY.width / (box.maxX - box.minX + 1), DISPLAY.height / (box.maxY - box.minY + 1));
    return edgeSpread * displayScale;
  }
  // When no single signature can be picked out, the photo's own condition is usually why: say that.
  const diagnose = (fallback: SignatureProblemCode) => {
    const ink = new Uint8Array(n);
    const box = { minX: width, minY: height, maxX: -1, maxY: -1 };
    const inkTones = new Histogram();
    const wanted = new Uint8Array(components.length + 1);
    // The writing alone where it can be told from objects, so a pen running out of the frame is not "cut off".
    const writingOnly = clusters.some((cluster) => !cluster.line && !cluster.text && !cluster.object);
    for (const cluster of clusters) {
      if (cluster.line || cluster.text || (writingOnly && cluster.object)) continue;
      for (const index of cluster.members) wanted[parts[index].index + 1] = 1;
      box.minX = Math.min(box.minX, cluster.minX);
      box.minY = Math.min(box.minY, cluster.minY);
      box.maxX = Math.max(box.maxX, cluster.maxX);
      box.maxY = Math.max(box.maxY, cluster.maxY);
    }
    for (let index = 0; index < n; index += 1)
      if (labels[index] && wanted[labels[index]]) {
        ink[index] = 1;
        inkTones.add(darkness[index]);
      }
    if (box.maxX < 0) return fail(fallback);
    if (blurOf(ink, box, inkTones.quantile(0.9)) > LIMITS.maxDisplayBlur) return fail("blurry");
    if (cutByEdge(ink)) return fail("cut-off");
    return fail(fallback);
  };
  const handwriting = clusters.filter((cluster) => !cluster.text && !cluster.object && !cluster.line);
  const pool = handwriting.length ? handwriting : clusters.filter((cluster) => !cluster.object && !cluster.line);
  if (pool.length === 0) return clusters.some((cluster) => cluster.object) ? diagnose("obstructed") : fail("no-signature");
  const main = pool.reduce((best, cluster) => (cluster.mass > best.mass ? cluster : best));
  // An object (a pen, a finger, a clip) over or touching the signature cannot be taken apart from it.
  const overlaps = (box: { minX: number; minY: number; maxX: number; maxY: number }) => box.minX <= main.maxX && box.maxX >= main.minX && box.minY <= main.maxY && box.maxY >= main.minY;
  if (parts.some(({ component }) => isObject(component) && overlaps(component))) return diagnose("obstructed");
  let marksRemoved = 0;
  let removedMass = 0;
  for (const cluster of clusters) {
    if (cluster === main) continue;
    // Writing sliced by the image's edge, or blurred, falls apart into pieces: say so, not that there are two.
    if (!cluster.text && !cluster.line && !cluster.object && cluster.mass >= LIMITS.rivalShare * main.mass) return diagnose("multiple");
    marksRemoved += 1;
    removedMass += cluster.mass;
  }
  if (marksRemoved > 25 && removedMass > 0.5 * main.mass) return fail("complex-background");

  // The signature's own pixels: its components, and small details (dots, short marks) close to them.
  const keepLabel = new Uint8Array(components.length + 1);
  for (const index of main.members) keepLabel[parts[index].index + 1] = 1;
  const mainHeight = main.maxY - main.minY + 1;
  const near = { x: Math.max(0.25 * mainHeight, 4 * strokeWidth), y: Math.max(0.3 * mainHeight, 4 * strokeWidth) };
  const mainBoxes = main.members.map((index) => parts[index].component);
  let specksKept = 0;
  let speckMass = 0;
  components.forEach((component, index) => {
    if (keepLabel[index + 1] || component.area >= speckArea || component.lineShare >= 0.5) return;
    const close = mainBoxes.some((box) => Math.max(0, Math.max(box.minX, component.minX) - Math.min(box.maxX, component.maxX)) <= near.x && Math.max(0, Math.max(box.minY, component.minY) - Math.min(box.maxY, component.maxY)) <= near.y);
    if (!close) return;
    keepLabel[index + 1] = 1;
    specksKept += 1;
    speckMass += component.area;
    main.minX = Math.min(main.minX, component.minX);
    main.minY = Math.min(main.minY, component.minY);
    main.maxX = Math.max(main.maxX, component.maxX);
    main.maxY = Math.max(main.maxY, component.maxY);
  });
  if (specksKept > 40 && speckMass > 0.04 * main.mass) return fail("noisy");

  // 5. Quality of the signature itself.
  const boxWidth = main.maxX - main.minX + 1;
  const boxHeight = main.maxY - main.minY + 1;
  if (boxHeight * sourceScale < LIMITS.minSourceHeight || boxWidth * sourceScale < LIMITS.minSourceWidth) {
    // A dot beside a much larger mark that could not be read as writing is not a small signature.
    return clusters.some((cluster) => cluster.object && cluster.mass > 4 * main.mass) ? diagnose("obstructed") : fail("low-resolution");
  }
  const keep = new Uint8Array(n);
  const inkHistogram = new Histogram();
  for (let y = main.minY; y <= main.maxY; y += 1) {
    for (let x = main.minX; x <= main.maxX; x += 1) {
      const index = y * width + x;
      if (labels[index] && keepLabel[labels[index]]) {
        keep[index] = 1;
        inkHistogram.add(darkness[index]);
      }
    }
  }
  const contrast = inkHistogram.quantile(0.9);
  const pad = Math.ceil(2 * strokeWidth);
  const region = { x0: Math.max(0, main.minX - pad), y0: Math.max(0, main.minY - pad), x1: Math.min(width - 1, main.maxX + pad), y1: Math.min(height - 1, main.maxY + pad) };
  const regionPaper = new Histogram(256);
  let hotSpot = 0;
  let regionArea = 0;
  let centres = 0;
  let washedCentres = 0;
  for (let y = region.y0; y <= region.y1; y += 1) {
    for (let x = region.x0; x <= region.x1; x += 1) {
      const index = y * width + x;
      regionPaper.add(paperLuminance[index] / 255);
      regionArea += 1;
      if (paperLuminance[index] >= hotPaper) hotSpot += 1;
      // Stroke centres faded to a fraction of the ink's darkness, on blown-out paper.
      if (keep[index] && isRidge(distance, width, height, x, y)) {
        centres += 1;
        if (darkness[index] < 0.45 * contrast && paperLuminance[index] >= Math.min(250, typicalPaper + 10)) washedCentres += 1;
      }
    }
  }
  const paper = regionPaper.quantile(0.5) * 255;
  const lighting = (regionPaper.quantile(0.05) * 255) / Math.max(1, brightPaper);
  const signalToNoise = contrast / grain;
  const measured: Partial<SignatureQuality> = { strokeWidth, contrast, paper, lighting, signalToNoise, linesRemoved, marksRemoved };
  if (paper < LIMITS.minPaper) return fail("too-dark", measured);
  if (lighting < LIMITS.minLighting) return fail("shadow", measured);
  if (hotSpot / regionArea > LIMITS.maxGlare || (centres && washedCentres / centres > 0.1)) return fail("glare", measured);
  if (contrast < LIMITS.minContrast) return fail("faint", measured);
  if ((options.blockiness ?? 1) > LIMITS.maxBlockiness) return fail("compressed", measured);
  if (signalToNoise < LIMITS.minSignalToNoise) return fail("noisy", measured);

  const blur = blurOf(keep, main, contrast);
  measured.blur = blur;
  if (blur > LIMITS.maxDisplayBlur) return fail("blurry", measured);

  if (cutByEdge(keep)) return fail("cut-off", measured);

  // 6. The transparent signature.
  options.onStage?.("extracting");
  const margin = Math.max(4, Math.round(0.03 * Math.max(boxWidth, boxHeight)) + Math.ceil(strokeWidth));
  const crop = { x: Math.max(0, main.minX - margin), y: Math.max(0, main.minY - margin), x1: Math.min(width - 1, main.maxX + margin), y1: Math.min(height - 1, main.maxY + margin) };
  const cropWidth = crop.x1 - crop.x + 1;
  const cropHeight = crop.y1 - crop.y + 1;
  const opaqueFrom = Math.max(paperLevel + 2 * grain, 0.5 * low);
  const opaqueAt = Math.max(opaqueFrom + 0.05, 0.85 * contrast);
  const ramp = (value: number) => clamp01((value - opaqueFrom) / (opaqueAt - opaqueFrom));
  const alpha = new Uint8ClampedArray(cropWidth * cropHeight);
  // The kept strokes and the soft pixels along their edges (one pixel out), never anything further.
  for (let y = crop.y; y <= crop.y1; y += 1) {
    for (let x = crop.x; x <= crop.x1; x += 1) {
      const index = y * width + x;
      let edge = keep[index] === 1;
      if (!edge && darkness[index] >= 0.5 * low) {
        for (let dy = -1; dy <= 1 && !edge; dy += 1) for (let dx = -1; dx <= 1 && !edge; dx += 1) if (y + dy >= 0 && y + dy < height && x + dx >= 0 && x + dx < width && keep[(y + dy) * width + x + dx]) edge = true;
      }
      if (edge) alpha[(y - crop.y) * cropWidth + (x - crop.x)] = Math.round(255 * ramp(darkness[index]));
    }
  }
  // Pinholes inside a stroke (a glint on wet ink, a skip of the pen narrower than the stroke) are closed;
  // larger openings, such as a loop's inside, are real and stay open.
  const holeLimit = Math.max(3, Math.round(0.6 * strokeWidth * strokeWidth));
  {
    const seen = new Uint8Array(cropWidth * cropHeight);
    const stack = new Int32Array(cropWidth * cropHeight);
    const region: number[] = [];
    for (let start = 0; start < seen.length; start += 1) {
      if (seen[start] || alpha[start] >= 128) continue;
      let top = 0;
      let touchesBorder = false;
      region.length = 0;
      stack[top++] = start;
      seen[start] = 1;
      while (top > 0) {
        const current = stack[--top];
        region.push(current);
        const x = current % cropWidth;
        const y = (current - x) / cropWidth;
        if (x === 0 || y === 0 || x === cropWidth - 1 || y === cropHeight - 1) touchesBorder = true;
        const neighbours = [x > 0 ? current - 1 : -1, x < cropWidth - 1 ? current + 1 : -1, y > 0 ? current - cropWidth : -1, y < cropHeight - 1 ? current + cropWidth : -1];
        for (const next of neighbours) {
          if (next >= 0 && !seen[next] && alpha[next] < 128) {
            seen[next] = 1;
            stack[top++] = next;
          }
        }
      }
      if (!touchesBorder && region.length <= holeLimit) for (const index of region) alpha[index] = Math.max(alpha[index], 230);
    }
  }
  // The ink's colour: the median of its solid core, on corrected (white) paper. Very light ink is
  // deepened, keeping its hue, so it stays legible on the report.
  const core = [new Histogram(256), new Histogram(256), new Histogram(256)];
  for (let y = crop.y; y <= crop.y1; y += 1) {
    for (let x = crop.x; x <= crop.x1; x += 1) {
      const index = y * width + x;
      if (alpha[(y - crop.y) * cropWidth + (x - crop.x)] < 250) continue;
      for (let channel = 0; channel < 3; channel += 1) core[channel].add(corrected[index * 3 + channel] / 255);
    }
  }
  let color: [number, number, number] = core[0].total >= 10 ? [0, 1, 2].map((channel) => Math.round(core[channel].quantile(0.5) * 255)) as [number, number, number] : [20, 24, 40];
  const inkLuminance = 0.2126 * color[0] + 0.7152 * color[1] + 0.0722 * color[2];
  if (inkLuminance > 135) color = color.map((value) => Math.round((value * 135) / inkLuminance)) as [number, number, number];

  // 7. Checking the result against the corrected original, inside the crop, ignoring removed lines
  // and the marks deliberately left out.
  options.onStage?.("verifying");
  let solid = 0;
  let solidKept = 0;
  let expected = 0;
  let difference = 0;
  let total = 0;
  for (let y = crop.y; y <= crop.y1; y += 1) {
    for (let x = crop.x; x <= crop.x1; x += 1) {
      const index = y * width + x;
      const local = (y - crop.y) * cropWidth + (x - crop.x);
      const value = alpha[local] / 255;
      total += value;
      const label = labels[index];
      const excluded = lineZone[index] || (label && !keepLabel[label]);
      if (excluded) continue;
      const original = darkness[index] >= low ? ramp(darkness[index]) : 0;
      expected += original;
      difference += Math.abs(original - value);
      if (darkness[index] >= Math.max(high, 0.6 * contrast)) {
        solid += 1;
        if (value >= 0.5) solidKept += 1;
      }
    }
  }
  // Residue: faint islands of opacity with no solid ink in them.
  let stray = 0;
  {
    const seen = new Uint8Array(alpha.length);
    const stack = new Int32Array(alpha.length);
    for (let start = 0; start < alpha.length; start += 1) {
      if (seen[start] || !alpha[start]) continue;
      let top = 0;
      let peak = 0;
      let mass = 0;
      stack[top++] = start;
      seen[start] = 1;
      while (top > 0) {
        const current = stack[--top];
        peak = Math.max(peak, alpha[current]);
        mass += alpha[current] / 255;
        const x = current % cropWidth;
        const y = (current - x) / cropWidth;
        for (let dy = -1; dy <= 1; dy += 1)
          for (let dx = -1; dx <= 1; dx += 1) {
            const nx = x + dx;
            const ny = y + dy;
            if (nx < 0 || ny < 0 || nx >= cropWidth || ny >= cropHeight) continue;
            const next = ny * cropWidth + nx;
            if (!seen[next] && alpha[next]) {
              seen[next] = 1;
              stack[top++] = next;
            }
          }
      }
      if (peak < 128) stray += mass;
    }
  }
  const strokeRecall = solid ? solidKept / solid : 0;
  const fidelity = expected ? 1 - difference / expected : 0;
  const quality: SignatureQuality = { strokeWidth, blur, contrast, paper, lighting, signalToNoise, linesRemoved, marksRemoved, fidelity, strokeRecall };
  if (total < 40) return fail("no-signature", quality);
  if (strokeRecall < LIMITS.minStrokeRecall || fidelity < LIMITS.minFidelity || stray / total > 0.03) return fail("damaged", quality);
  return { ok: true, signature: { x: crop.x, y: crop.y, width: cropWidth, height: cropHeight, alpha, color, quality } };
}
