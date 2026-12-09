import type { ExtractedSignature, RgbaImage } from "../../../../../../src/features/reports/model/signature-extraction";

/**
 * Synthetic photos and scans of a handwritten signature, with the true ink coverage of every pixel,
 * so the extraction can be scored on what it kept and what it left out. Each scene is built the way
 * a camera or scanner would form it: paper (coloured, textured, lit unevenly, shadowed), ink laid on
 * it with anti-aliased edges, then glare, blur and sensor noise on top.
 */

type Point = [number, number];
type Rgb = [number, number, number];

/** A small, repeatable random source. */
export function random(seed: number) {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * A cursive signature inside a box: a tall opening loop, two looping words, an i-dot and a
 * sweeping underline, like a real one has. Strokes are polylines in pixels.
 */
export function signatureStrokes(box: { x: number; y: number; width: number; height: number }, { rotate = 0, seed = 7 } = {}): Point[][] {
  const next = random(seed);
  const { x, y, width, height } = box;
  const strokes: Point[][] = [];
  const midline = y + height * 0.52;
  // A capital: a tall narrow loop.
  const capital: Point[] = [];
  for (let step = 0; step <= 80; step += 1) {
    const t = (step / 80) * Math.PI * 2.2;
    capital.push([x + width * 0.06 + Math.sin(t) * width * 0.04 + (step / 80) * width * 0.05, midline - Math.cos(t) * height * 0.38 + height * 0.04]);
  }
  // Two words of looping letters (a prolate cycloid with a wandering height).
  const word = (start: number, length: number, loops: number) => {
    const points: Point[] = [capital.length && start < 0.2 ? capital[capital.length - 1] : [x + width * start, midline]];
    const steps = loops * 36;
    const a = (width * length) / (loops * 2 * Math.PI);
    const phase = next() * 2;
    for (let step = 0; step <= steps; step += 1) {
      const theta = (step / steps) * loops * 2 * Math.PI;
      const b = a * (1.55 + 0.35 * Math.sin(theta * 0.37 + phase));
      const tall = 1 + 0.6 * Math.max(0, Math.sin(theta * 0.5 + phase));
      points.push([x + width * start + a * theta - b * Math.sin(theta), midline - b * Math.cos(theta) * tall * (height / width) * 2.4]);
    }
    return points;
  };
  strokes.push(capital);
  strokes.push(word(0.14, 0.38, 5));
  strokes.push(word(0.58, 0.36, 4));
  // An i-dot above the second word.
  const dot: Point[] = [];
  for (let step = 0; step <= 12; step += 1) dot.push([x + width * 0.7 + Math.cos((step / 12) * Math.PI * 2) * 1.2, y + height * 0.12 + Math.sin((step / 12) * Math.PI * 2) * 1.2]);
  strokes.push(dot);
  // A sweeping underline, curved as a hand draws it.
  const underline: Point[] = [];
  for (let step = 0; step <= 60; step += 1) {
    const t = step / 60;
    underline.push([x + width * (0.08 + 0.88 * t), y + height * (0.9 - 0.12 * t + 0.1 * Math.sin(t * Math.PI))]);
  }
  strokes.push(underline);
  if (!rotate) return strokes;
  const cx = x + width / 2;
  const cy = y + height / 2;
  const cos = Math.cos(rotate);
  const sin = Math.sin(rotate);
  return strokes.map((stroke) => stroke.map(([px, py]) => [cx + (px - cx) * cos - (py - cy) * sin, cy + (px - cx) * sin + (py - cy) * cos] as Point));
}

/** Anti-aliased coverage of thick polylines: each pixel keeps the most any stroke covers it. */
export function drawStrokes(coverage: Float32Array, width: number, height: number, strokes: Point[][], strokeWidth: number) {
  const half = strokeWidth / 2;
  for (const stroke of strokes) {
    for (let index = 0; index < stroke.length - 1; index += 1) {
      const [ax, ay] = stroke[index];
      const [bx, by] = stroke[index + 1];
      const x0 = Math.max(0, Math.floor(Math.min(ax, bx) - half - 1));
      const x1 = Math.min(width - 1, Math.ceil(Math.max(ax, bx) + half + 1));
      const y0 = Math.max(0, Math.floor(Math.min(ay, by) - half - 1));
      const y1 = Math.min(height - 1, Math.ceil(Math.max(ay, by) + half + 1));
      const dx = bx - ax;
      const dy = by - ay;
      const length = dx * dx + dy * dy || 1;
      for (let py = y0; py <= y1; py += 1) {
        for (let px = x0; px <= x1; px += 1) {
          const cx = px + 0.5;
          const cy = py + 0.5;
          const t = Math.max(0, Math.min(1, ((cx - ax) * dx + (cy - ay) * dy) / length));
          const distance = Math.hypot(cx - (ax + t * dx), cy - (ay + t * dy));
          const covered = Math.max(0, Math.min(1, half + 0.5 - distance));
          const at = py * width + px;
          if (covered > coverage[at]) coverage[at] = covered;
        }
      }
    }
  }
}

export type SceneOptions = {
  width?: number;
  height?: number;
  /** Where the signature sits. */
  box?: { x: number; y: number; width: number; height: number };
  strokeWidth?: number;
  ink?: Rgb;
  paper?: Rgb;
  /** Paper grain: amplitude of fine texture and of slow mottling, in levels. */
  texture?: number;
  /** Light falling off across the page: the darkest side keeps this share. */
  gradient?: number;
  /** A soft-edged shadow over the right part of the page, keeping this share of light. */
  shadow?: number;
  /** A glare hot spot over the signature, 0 to 1. */
  glare?: number;
  /** Gaussian blur, in pixels. */
  blur?: number;
  /** Sensor noise, in levels. */
  noise?: number;
  rotate?: number;
  seed?: number;
  /** Ruled lines across the page, in this colour. */
  ruled?: Rgb;
  /** A printed line of text under the signature. */
  printedText?: boolean;
  /** A pen lying on the paper: beside the signature, or across it. */
  object?: "beside" | "touching";
  /** A second, similar signature to the right. */
  second?: boolean;
  /** The image is transparent around the ink (a cut-out PNG). */
  transparent?: boolean;
  /** Overall exposure. */
  exposure?: number;
  /** Extra coverage drawn as printed glyphs or objects, not part of the signature. */
};

export type Scene = { image: RgbaImage; truth: Float32Array; width: number; height: number };

/** Simple printed glyphs on a baseline: bars, bowls and arches of even weight. */
function printedLine(x: number, baseline: number, glyphHeight: number, count: number, next: () => number): Point[][] {
  const glyphs: Point[][] = [];
  let cursor = x;
  for (let index = 0; index < count; index += 1) {
    const kind = Math.floor(next() * 3);
    const w = glyphHeight * 0.55;
    if (kind === 0) glyphs.push([[cursor + w / 2, baseline], [cursor + w / 2, baseline - glyphHeight]]);
    else if (kind === 1) {
      const bowl: Point[] = [];
      for (let step = 0; step <= 20; step += 1) bowl.push([cursor + w / 2 + Math.cos((step / 20) * Math.PI * 2) * w * 0.45, baseline - glyphHeight * 0.35 + Math.sin((step / 20) * Math.PI * 2) * glyphHeight * 0.35]);
      glyphs.push(bowl);
    } else {
      const arch: Point[] = [[cursor, baseline]];
      for (let step = 0; step <= 12; step += 1) arch.push([cursor + (w * step) / 12, baseline - glyphHeight * 0.7 * Math.sin((step / 12) * Math.PI)]);
      arch.push([cursor + w, baseline]);
      glyphs.push(arch);
    }
    cursor += w + glyphHeight * (index % 5 === 4 ? 0.9 : 0.25);
  }
  return glyphs;
}

function gaussianBlur(values: Float32Array, width: number, height: number, sigma: number) {
  const radius = Math.ceil(sigma * 3);
  const kernel = Array.from({ length: 2 * radius + 1 }, (_, index) => Math.exp(-((index - radius) ** 2) / (2 * sigma * sigma)));
  const sum = kernel.reduce((total, value) => total + value, 0);
  const temp = new Float32Array(values.length);
  for (let y = 0; y < height; y += 1)
    for (let x = 0; x < width; x += 1) {
      let total = 0;
      for (let k = -radius; k <= radius; k += 1) total += values[y * width + Math.min(width - 1, Math.max(0, x + k))] * kernel[k + radius];
      temp[y * width + x] = total / sum;
    }
  for (let y = 0; y < height; y += 1)
    for (let x = 0; x < width; x += 1) {
      let total = 0;
      for (let k = -radius; k <= radius; k += 1) total += temp[Math.min(height - 1, Math.max(0, y + k)) * width + x] * kernel[k + radius];
      values[y * width + x] = total / sum;
    }
}

/** Builds one scene. */
export function scene(options: SceneOptions = {}): Scene {
  const width = options.width ?? 900;
  const height = options.height ?? 420;
  const box = options.box ?? { x: width * 0.12, y: height * 0.18, width: width * 0.72, height: height * 0.5 };
  const next = random(options.seed ?? 11);
  const truth = new Float32Array(width * height);
  drawStrokes(truth, width, height, signatureStrokes(box, { rotate: options.rotate, seed: options.seed }), options.strokeWidth ?? 4);
  // Other ink on the page that is not the signature.
  const other = new Float32Array(width * height);
  const otherInk: Array<{ coverage: Float32Array; color: Rgb }> = [];
  if (options.second) drawStrokes(other, width, height, signatureStrokes({ x: box.x + box.width * 1.35, y: box.y, width: box.width * 0.9, height: box.height }, { seed: 99 }), options.strokeWidth ?? 4);
  if (options.printedText) drawStrokes(other, width, height, printedLine(box.x, box.y + box.height * 1.55, Math.max(10, box.height * 0.16), 22, next), 2);
  if (options.object === "beside") drawStrokes(other, width, height, [[[width * 0.04, height * 0.1], [width * 0.07, height * 0.95]]], 26);
  if (options.object === "touching") drawStrokes(other, width, height, [[[box.x + box.width * 0.4, box.y - 30], [box.x + box.width * 0.55, box.y + box.height + 40]]], 26);
  otherInk.push({ coverage: other, color: options.printedText ? [30, 30, 30] : [40, 40, 46] });
  if (options.ruled) {
    const ruled = new Float32Array(width * height);
    const lines: Point[][] = [];
    for (let line = 24; line < height; line += 44) lines.push([[0, line], [width, line + Math.tan(options.rotate ?? 0) * width]]);
    drawStrokes(ruled, width, height, lines, 2);
    otherInk.push({ coverage: ruled, color: options.ruled });
  }

  const paper = options.paper ?? [244, 243, 238];
  const ink = options.ink ?? [28, 30, 38];
  const channels = [new Float32Array(width * height), new Float32Array(width * height), new Float32Array(width * height)];
  const texture = options.texture ?? 0;
  const phases = [next() * 6, next() * 6, next() * 6];
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const at = y * width + x;
      let light = options.exposure ?? 1;
      if (options.gradient !== undefined) light *= 1 - (1 - options.gradient) * (x / width);
      if (options.shadow !== undefined) light *= 1 - (1 - options.shadow) / (1 + Math.exp(-(x - width * 0.55) / 6));
      const mottle = texture ? texture * 0.6 * (Math.sin(x * 0.021 + phases[0]) * Math.cos(y * 0.017 + phases[1]) + 0.5 * Math.sin((x + y) * 0.05 + phases[2])) + texture * (next() - 0.5) : 0;
      for (let channel = 0; channel < 3; channel += 1) {
        let value = paper[channel] + mottle;
        for (const mark of otherInk) value = value * (1 - mark.coverage[at]) + mark.color[channel] * mark.coverage[at];
        value = value * (1 - truth[at]) + ink[channel] * truth[at];
        channels[channel][at] = value * light;
      }
    }
  }
  if (options.glare) {
    const gx = box.x + box.width * 0.45;
    const gy = box.y + box.height * 0.5;
    const radius = box.height * 0.45;
    for (let y = 0; y < height; y += 1)
      for (let x = 0; x < width; x += 1) {
        const g = options.glare * Math.exp(-((x - gx) ** 2 + (y - gy) ** 2) / (2 * radius * radius));
        for (let channel = 0; channel < 3; channel += 1) {
          const at = y * width + x;
          channels[channel][at] = Math.min(255, channels[channel][at] + (255 - channels[channel][at]) * g * 1.15);
        }
      }
  }
  if (options.blur) for (const channel of channels) gaussianBlur(channel, width, height, options.blur);
  const data = new Uint8ClampedArray(width * height * 4);
  for (let at = 0; at < width * height; at += 1) {
    for (let channel = 0; channel < 3; channel += 1) {
      let value = channels[channel][at];
      if (options.noise) {
        const u = Math.max(1e-9, next());
        value += options.noise * Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * next());
      }
      data[at * 4 + channel] = value;
    }
    data[at * 4 + 3] = 255;
  }
  if (options.transparent) {
    for (let at = 0; at < width * height; at += 1) {
      data[at * 4] = ink[0];
      data[at * 4 + 1] = ink[1];
      data[at * 4 + 2] = ink[2];
      data[at * 4 + 3] = Math.round(255 * truth[at]);
    }
  }
  return { image: { width, height, data }, truth, width, height };
}

/** Crops a scene, as a person cropping their photo would. */
export function cropScene(source: Scene, x: number, y: number, width: number, height: number): Scene {
  const data = new Uint8ClampedArray(width * height * 4);
  const truth = new Float32Array(width * height);
  for (let row = 0; row < height; row += 1) {
    data.set(source.image.data.subarray(((y + row) * source.width + x) * 4, ((y + row) * source.width + x + width) * 4), row * width * 4);
    truth.set(source.truth.subarray((y + row) * source.width + x, (y + row) * source.width + x + width), row * width);
  }
  return { image: { width, height, data }, truth, width, height };
}

/**
 * How faithfully a result kept the signature: the share of its solid ink kept opaque (recall), the
 * share of its stroke cores left without holes, and the share of the result's opacity that lies
 * away from any real ink (residue).
 */
export function score(result: ExtractedSignature, scene: Scene) {
  const { width, height, truth } = scene;
  const alphaAt = (x: number, y: number) => {
    const cx = x - result.x;
    const cy = y - result.y;
    return cx < 0 || cy < 0 || cx >= result.width || cy >= result.height ? 0 : result.alpha[cy * result.width + cx] / 255;
  };
  let solid = 0;
  let kept = 0;
  let cores = 0;
  let filled = 0;
  for (let y = 0; y < height; y += 1)
    for (let x = 0; x < width; x += 1) {
      const t = truth[y * width + x];
      if (t >= 0.5) {
        solid += 1;
        if (alphaAt(x, y) >= 0.5) kept += 1;
      }
      if (t >= 0.99) {
        cores += 1;
        if (alphaAt(x, y) >= 0.9) filled += 1;
      }
    }
  let opacity = 0;
  let residue = 0;
  for (let cy = 0; cy < result.height; cy += 1)
    for (let cx = 0; cx < result.width; cx += 1) {
      const value = result.alpha[cy * result.width + cx] / 255;
      if (!value) continue;
      opacity += value;
      const x = cx + result.x;
      const y = cy + result.y;
      let nearInk = false;
      for (let dy = -2; dy <= 2 && !nearInk; dy += 1)
        for (let dx = -2; dx <= 2 && !nearInk; dx += 1) {
          const nx = x + dx;
          const ny = y + dy;
          if (nx >= 0 && ny >= 0 && nx < width && ny < height && truth[ny * width + nx] > 0.05) nearInk = true;
        }
      if (!nearInk) residue += value;
    }
  return { recall: kept / solid, cores: cores ? filled / cores : 1, residue: residue / Math.max(1, opacity) };
}
