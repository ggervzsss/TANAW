import { describe, expect, it } from "vitest";
import { extractSignature, jpegBlockiness, signatureProblem, type SignatureProblemCode } from "../../../../../../src/features/reports/model/signature-extraction";
import { cropScene, random, scene, score, type SceneOptions } from "./signature-scenes";

/*
 * Each scene is a synthetic photo or scan whose true ink is known pixel by pixel, so these tests
 * measure what the extraction kept (recall of solid ink, stroke cores without holes) and what it
 * let through (opacity away from any real ink), not only whether it answered.
 */

const accepted: Array<[string, SceneOptions]> = [
  ["a clean scan in black ink", {}],
  ["blue ballpoint", { ink: [30, 50, 150] }],
  ["a thin fine-liner", { strokeWidth: 1.6 }],
  ["a thick marker", { strokeWidth: 10 }],
  ["light-blue gel ink", { ink: [120, 160, 215] }],
  ["yellow paper", { paper: [246, 232, 160] }],
  ["light blue paper", { paper: [205, 225, 245] }],
  ["textured paper", { texture: 14, noise: 3 }],
  ["a phone photo lit from one side", { gradient: 0.6, noise: 4, texture: 6 }],
  ["a soft shadow across half the page", { shadow: 0.55, noise: 3 }],
  ["a slightly rotated photo", { rotate: 0.1, noise: 3 }],
  ["a slightly soft photo", { blur: 1 }],
  ["sensor noise", { noise: 6 }],
  ["ruled paper in light blue", { ruled: [150, 180, 220] }],
  ["ruled paper in dark grey", { ruled: [60, 60, 70] }],
  ["printed text under the signature", { printedText: true }],
  ["a pen lying beside the signature", { object: "beside" }],
  ["an already transparent cut-out", { transparent: true }],
  ["a small but clear scan", { width: 320, height: 120, box: { x: 20, y: 18, width: 280, height: 80 }, strokeWidth: 2 }],
];

const refused: Array<[string, SceneOptions, SignatureProblemCode]> = [
  ["a hard shadow", { shadow: 0.25, noise: 3 }, "shadow"],
  ["glare over the signature", { glare: 0.95 }, "glare"],
  ["a blurry photo", { blur: 3 }, "blurry"],
  ["a badly out-of-focus photo", { blur: 5 }, "blurry"],
  ["a grainy photo", { noise: 25 }, "noisy"],
  ["a very grainy photo", { noise: 45 }, "noisy"],
  ["a pen across the signature", { object: "touching" }, "obstructed"],
  ["two signatures side by side", { width: 1400, box: { x: 60, y: 80, width: 560, height: 200 }, second: true }, "multiple"],
  ["a dark photo", { exposure: 0.22 }, "too-dark"],
  ["ink barely darker than the paper", { ink: [215, 215, 210] }, "faint"],
  ["a tiny, low-resolution image", { width: 120, height: 48, box: { x: 10, y: 8, width: 100, height: 30 }, strokeWidth: 1.2 }, "low-resolution"],
];

describe("extracting a signature from a photo or scan", () => {
  it.each(accepted)("keeps every stroke of %s, and nothing else", (_, options) => {
    const subject = scene(options);
    const result = extractSignature(subject.image);
    if (!result.ok) throw new Error(`Refused as ${result.problem.code}`);
    const measured = score(result.signature, subject);
    expect(measured.recall).toBeGreaterThanOrEqual(0.99);
    // A blurred stroke is genuinely lighter at its middle; everything else keeps a solid core.
    expect(measured.cores).toBeGreaterThanOrEqual(options.blur ? 0.9 : 0.98);
    expect(measured.residue).toBeLessThanOrEqual(0.002);
    expect(result.signature.quality.strokeRecall).toBeGreaterThanOrEqual(0.95);
    expect(result.signature.quality.fidelity).toBeGreaterThanOrEqual(0.85);
  });

  it.each(refused)("refuses %s, and says why", (_, options, code) => {
    const result = extractSignature(scene(options).image);
    expect(result.ok ? "accepted" : result.problem).toEqual(signatureProblem(code));
  });

  it("refuses a blank page and a page with no ink at all", () => {
    const blank = scene({ width: 400, height: 200, box: { x: -500, y: -500, width: 10, height: 10 } });
    expect(extractSignature(blank.image)).toMatchObject({ ok: false, problem: { code: "no-signature" } });
    const noisyBlank = scene({ width: 400, height: 200, box: { x: -500, y: -500, width: 10, height: 10 }, texture: 6, noise: 3 });
    expect(extractSignature(noisyBlank.image)).toMatchObject({ ok: false });
  });

  it("refuses a signature cut off by the image's edge, but not one cropped tightly around it", () => {
    const full = scene({});
    expect(extractSignature(cropScene(full, 0, 0, 560, 420).image)).toMatchObject({ ok: false, problem: { code: "cut-off" } });
    expect(extractSignature(cropScene(full, 0, 0, 900, 200).image)).toMatchObject({ ok: false, problem: { code: "cut-off" } });
    const tight = cropScene(full, 100, 70, 670, 220);
    const result = extractSignature(tight.image);
    if (!result.ok) throw new Error(`Refused as ${result.problem.code}`);
    expect(score(result.signature, tight).recall).toBeGreaterThanOrEqual(0.99);
  });

  it("takes out ruled lines without breaking the strokes that cross them", () => {
    const subject = scene({ ruled: [60, 60, 70] });
    const result = extractSignature(subject.image);
    if (!result.ok) throw new Error(`Refused as ${result.problem.code}`);
    expect(result.signature.quality.linesRemoved).toBeGreaterThan(0);
    // Away from the signature the lines are gone: the crop's corners are clear.
    const { alpha, width, height } = result.signature;
    expect([alpha[0], alpha[width - 1], alpha[(height - 1) * width], alpha[height * width - 1]]).toEqual([0, 0, 0, 0]);
  });

  it("makes the paper transparent and keeps the ink's own colour", () => {
    const result = extractSignature(scene({ ink: [30, 50, 150], paper: [246, 232, 160], gradient: 0.7 }).image);
    if (!result.ok) throw new Error(`Refused as ${result.problem.code}`);
    const [r, g, b] = result.signature.color;
    expect(b).toBeGreaterThan(r + 60);
    expect(b).toBeGreaterThan(g + 40);
    // Paper is fully transparent; the ink's edges keep soft, partial opacity rather than a jagged cut.
    const values = [...result.signature.alpha];
    expect(values.filter((value) => value === 0).length / values.length).toBeGreaterThan(0.6);
    expect(values.some((value) => value > 0 && value < 255)).toBe(true);
  });

  it("deepens very light ink so it stays legible, keeping its hue", () => {
    const result = extractSignature(scene({ ink: [150, 190, 235] }).image);
    if (!result.ok) throw new Error(`Refused as ${result.problem.code}`);
    const [r, g, b] = result.signature.color;
    expect(0.2126 * r + 0.7152 * g + 0.0722 * b).toBeLessThanOrEqual(136);
    expect(b).toBeGreaterThan(g);
    expect(g).toBeGreaterThan(r);
  });

  it("judges resolution by the original image, not the reduced working copy", () => {
    const small = scene({ width: 160, height: 64, box: { x: 12, y: 10, width: 136, height: 40 }, strokeWidth: 1.4 });
    expect(extractSignature(small.image)).toMatchObject({ ok: false, problem: { code: "low-resolution" } });
    const reduced = scene({ width: 450, height: 210, box: { x: 54, y: 38, width: 324, height: 105 }, strokeWidth: 2 });
    expect(extractSignature(reduced.image, { sourceScale: 4 }).ok).toBe(true);
  });

  it("refuses an image whose JPEG compression has destroyed its edges", () => {
    expect(extractSignature(scene({}).image, { blockiness: 9 })).toMatchObject({ ok: false, problem: { code: "compressed" } });
  });

  it("reports its stages in order", () => {
    const stages: string[] = [];
    extractSignature(scene({}).image, { onStage: (stage) => stages.push(stage) });
    expect(stages).toEqual(["assessing", "extracting", "verifying"]);
  });

  it("works through a phone-sized image quickly enough for a background worker", () => {
    const subject = scene({ width: 1600, height: 1000, box: { x: 300, y: 300, width: 1000, height: 360 }, strokeWidth: 6, gradient: 0.7, noise: 4, texture: 6 });
    extractSignature(subject.image);
    const started = performance.now();
    const result = extractSignature(subject.image);
    const elapsed = performance.now() - started;
    expect(result.ok).toBe(true);
    // Measured near 0.6 s here; the bound only catches a pathological slowdown.
    expect(elapsed).toBeLessThan(4000);
  }, 20_000);
});

describe("measuring JPEG block artefacts", () => {
  it("finds the 8-pixel grid of a heavily compressed image and nothing in a smooth one", () => {
    const width = 256;
    const height = 256;
    const next = random(3);
    const blocky = new Float32Array(width * height);
    const smooth = new Float32Array(width * height);
    const levels = Array.from({ length: (width / 8) * (height / 8) }, () => 200 + next() * 12);
    for (let y = 0; y < height; y += 1)
      for (let x = 0; x < width; x += 1) {
        blocky[y * width + x] = levels[Math.floor(y / 8) * (width / 8) + Math.floor(x / 8)] + (x % 8) * 0.2;
        smooth[y * width + x] = 200 + 10 * Math.sin(x / 40) + 6 * Math.cos(y / 30) + (next() - 0.5) * 3;
      }
    expect(jpegBlockiness(blocky, width, height)).toBeGreaterThan(3);
    expect(jpegBlockiness(smooth, width, height)).toBeLessThan(1.5);
  });
});
