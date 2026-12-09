import type { Page } from "@playwright/test";

/**
 * Photos and scans of a handwritten signature, drawn and encoded by the browser itself, so the
 * upload is tested on real JPEG, WebP and PNG files from a real encoder: paper with grain and
 * uneven light, ink laid with a round pen, then shadow, glare, blur, sensor noise and compression.
 */
export type SignaturePhotoOptions = {
  width?: number;
  height?: number;
  type?: "image/jpeg" | "image/webp" | "image/png";
  /** Encoder quality for JPEG and WebP, 0 to 1. */
  quality?: number;
  paper?: string;
  ink?: string;
  pen?: number;
  /** The darkest side of the page keeps this share of the light. */
  gradient?: number;
  /** A soft shadow over the right part of the page, keeping this share of the light. */
  shadow?: number;
  glare?: number;
  blur?: number;
  noise?: number;
  rotate?: number;
  ruled?: string;
  printedText?: boolean;
  /** Only the ink, on a transparent background (PNG). */
  transparent?: boolean;
  /** Keep only this part of the drawn page, as a person cropping the photo would. */
  crop?: { x: number; y: number; width: number; height: number };
};

export async function signaturePhoto(page: Page, options: SignaturePhotoOptions = {}) {
  const base64 = await page.evaluate(async (o: SignaturePhotoOptions) => {
    const width = o.width ?? 1600;
    const height = o.height ?? 1000;
    const canvas = new OffscreenCanvas(width, height);
    const g = canvas.getContext("2d")!;
    if (!o.transparent) {
      g.fillStyle = o.paper ?? "#f4f3ee";
      g.fillRect(0, 0, width, height);
    }
    if (o.ruled) {
      g.strokeStyle = o.ruled;
      g.lineWidth = 2.5;
      for (let y = 60; y < height; y += 90) {
        g.beginPath();
        g.moveTo(0, y);
        g.lineTo(width, y + Math.tan(o.rotate ?? 0) * width);
        g.stroke();
      }
    }
    // The signature: a tall capital loop, two looping words, an i-dot and an underline flourish.
    const box = { x: width * 0.16, y: height * 0.3, w: width * 0.66, h: height * 0.34 };
    g.save();
    g.translate(box.x + box.w / 2, box.y + box.h / 2);
    g.rotate(o.rotate ?? 0);
    g.translate(-(box.x + box.w / 2), -(box.y + box.h / 2));
    g.strokeStyle = o.ink ?? "#1c2a6b";
    g.fillStyle = o.ink ?? "#1c2a6b";
    g.lineWidth = o.pen ?? Math.max(2, width / 260);
    g.lineCap = "round";
    g.lineJoin = "round";
    const mid = box.y + box.h * 0.52;
    g.beginPath();
    for (let step = 0; step <= 80; step += 1) {
      const t = (step / 80) * Math.PI * 2.2;
      const x = box.x + box.w * 0.06 + Math.sin(t) * box.w * 0.04 + (step / 80) * box.w * 0.05;
      const y = mid - Math.cos(t) * box.h * 0.38 + box.h * 0.04;
      if (step === 0) g.moveTo(x, y);
      else g.lineTo(x, y);
    }
    g.stroke();
    const word = (start: number, length: number, loops: number, phase: number) => {
      const a = (box.w * length) / (loops * 2 * Math.PI);
      g.beginPath();
      for (let step = 0; step <= loops * 36; step += 1) {
        const theta = (step / (loops * 36)) * loops * 2 * Math.PI;
        const b = a * (1.55 + 0.35 * Math.sin(theta * 0.37 + phase));
        const tall = 1 + 0.6 * Math.max(0, Math.sin(theta * 0.5 + phase));
        const x = box.x + box.w * start + a * theta - b * Math.sin(theta);
        const y = mid - b * Math.cos(theta) * tall * (box.h / box.w) * 2.4;
        if (step === 0) g.moveTo(x, y);
        else g.lineTo(x, y);
      }
      g.stroke();
    };
    word(0.14, 0.38, 5, 0.4);
    word(0.58, 0.36, 4, 1.3);
    g.beginPath();
    g.arc(box.x + box.w * 0.7, box.y + box.h * 0.1, g.lineWidth * 0.8, 0, Math.PI * 2);
    g.fill();
    g.beginPath();
    for (let step = 0; step <= 60; step += 1) {
      const t = step / 60;
      const x = box.x + box.w * (0.08 + 0.88 * t);
      const y = box.y + box.h * (0.9 - 0.12 * t + 0.1 * Math.sin(t * Math.PI));
      if (step === 0) g.moveTo(x, y);
      else g.lineTo(x, y);
    }
    g.stroke();
    g.restore();
    if (o.printedText) {
      g.fillStyle = "#222";
      g.font = `${Math.round(height * 0.035)}px Arial`;
      g.fillText("Signature over printed name of the authorised representative", box.x, box.y + box.h * 1.45);
    }
    let out = canvas;
    if (o.blur) {
      out = new OffscreenCanvas(width, height);
      const blurred = out.getContext("2d")!;
      // Paper under the blur, so its edges fade into paper rather than into transparent black.
      if (!o.transparent) {
        blurred.fillStyle = o.paper ?? "#f4f3ee";
        blurred.fillRect(0, 0, width, height);
      }
      blurred.filter = `blur(${o.blur}px)`;
      blurred.drawImage(canvas, 0, 0);
    }
    const shade = out.getContext("2d")!;
    if (!o.transparent && (o.gradient !== undefined || o.shadow !== undefined)) {
      shade.globalCompositeOperation = "multiply";
      if (o.gradient !== undefined) {
        const level = Math.round(255 * o.gradient);
        const light = shade.createLinearGradient(0, 0, width, 0);
        light.addColorStop(0, "#ffffff");
        light.addColorStop(1, `rgb(${level},${level},${level})`);
        shade.fillStyle = light;
        shade.fillRect(0, 0, width, height);
      }
      if (o.shadow !== undefined) {
        const level = Math.round(255 * o.shadow);
        const edge = shade.createLinearGradient(width * 0.5, 0, width * 0.56, 0);
        edge.addColorStop(0, "#ffffff");
        edge.addColorStop(1, `rgb(${level},${level},${level})`);
        shade.fillStyle = edge;
        shade.fillRect(0, 0, width, height);
      }
      shade.globalCompositeOperation = "source-over";
    }
    if (o.glare) {
      const spot = shade.createRadialGradient(box.x + box.w * 0.45, mid, 0, box.x + box.w * 0.45, mid, box.h * 0.9);
      spot.addColorStop(0, `rgba(255,255,255,${o.glare})`);
      spot.addColorStop(0.55, `rgba(255,255,255,${o.glare * 0.8})`);
      spot.addColorStop(1, "rgba(255,255,255,0)");
      shade.fillStyle = spot;
      shade.fillRect(0, 0, width, height);
    }
    if (o.noise) {
      const image = shade.getImageData(0, 0, width, height);
      let seed = 12345;
      const next = () => ((seed = (seed * 1103515245 + 12345) >>> 0) / 4294967296);
      for (let index = 0; index < image.data.length; index += 4) {
        const n = (next() + next() + next() - 1.5) * 2 * o.noise;
        image.data[index] += n;
        image.data[index + 1] += n;
        image.data[index + 2] += n;
      }
      shade.putImageData(image, 0, 0);
    }
    if (o.crop) {
      const cropped = new OffscreenCanvas(o.crop.width, o.crop.height);
      cropped.getContext("2d")!.drawImage(out, o.crop.x, o.crop.y, o.crop.width, o.crop.height, 0, 0, o.crop.width, o.crop.height);
      out = cropped;
    }
    const blob = await out.convertToBlob({ type: o.type ?? "image/jpeg", quality: o.quality ?? 0.88 });
    const bytes = new Uint8Array(await blob.arrayBuffer());
    let binary = "";
    for (let index = 0; index < bytes.length; index += 0x8000) binary += String.fromCharCode(...bytes.subarray(index, index + 0x8000));
    return btoa(binary);
  }, options);
  const type = options.type ?? "image/jpeg";
  const extension = type === "image/png" ? "png" : type === "image/webp" ? "webp" : "jpg";
  return { name: `signature-photo.${extension}`, mimeType: type, buffer: Buffer.from(base64, "base64") };
}
