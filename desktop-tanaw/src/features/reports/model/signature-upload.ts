import type { ReportImageSignature } from "../../../types/enterprise";
import { SIGNATURE_IMAGE_LIMITS, imageSignatureIssue } from "./report-signature";
import { extractSignature, jpegBlockiness, signatureProblem, type ExtractedSignature, type ExtractionStage, type SignatureProblem, type SignatureProblemCode, type SignatureQuality } from "./signature-extraction";

/**
 * Uploading a photo or scan of a signature. The file is never sent as it is: it is decoded, the
 * signature is found, checked and lifted off its background (see signature-extraction), and only
 * that clean, transparent PNG is kept. Whatever else the file carried (the rest of the photo,
 * location, camera details, hidden data) is left behind. Everything here runs in memory, in a
 * background worker: no file is written and nothing leaves the computer.
 */
export const SIGNATURE_UPLOAD_TYPES = ["image/png", "image/jpeg", "image/webp"] as const;
export type SignatureUploadType = (typeof SIGNATURE_UPLOAD_TYPES)[number];
/** What the file picker offers. */
export const SIGNATURE_UPLOAD_ACCEPT = ".png,.jpg,.jpeg,.webp,image/png,image/jpeg,image/webp";
/** The largest file accepted. */
export const SIGNATURE_UPLOAD_MAX_BYTES = 5 * 1024 * 1024;
/** Images with more pixels than this are refused before decoding, so a crafted file cannot exhaust memory. */
export const SIGNATURE_UPLOAD_MAX_PIXELS = 36_000_000;
/** The image is analysed at no more than this many pixels, and no longer side than this. */
const WORKING_PIXELS = 1_600_000;
const WORKING_SIDE = 2000;
/** The box the cleaned signature is scaled down to fit, keeping its shape; it is never enlarged. */
export const SIGNATURE_IMAGE_FIT = { width: 1200, height: 400 } as const;

export type SignatureUploadStage = "reading" | ExtractionStage;
export type ProcessedSignature = {
  signature: ReportImageSignature;
  /** The same part of the original image, at the same size, to compare against. Shown only; never sent. */
  original: Blob;
  quality: SignatureQuality;
};
export type SignatureUploadResult = { ok: true; processed: ProcessedSignature } | { ok: false; problem: SignatureProblem };

/** Why a chosen file cannot be used, judged by its name, type and size alone; null when it may be read. */
export function uploadFileIssue(file: { name: string; type: string; size: number }): SignatureProblemCode | null {
  const extension = file.name.toLowerCase().split(".").pop() ?? "";
  const typeAllowed = (SIGNATURE_UPLOAD_TYPES as readonly string[]).includes(file.type) || (!file.type && ["png", "jpg", "jpeg", "webp"].includes(extension));
  if (!typeAllowed) return "file-type";
  if (file.size === 0) return "file-empty";
  if (file.size > SIGNATURE_UPLOAD_MAX_BYTES) return "file-too-large";
  return null;
}

/** The image type a file's first bytes show, whatever its name says; null for anything else. */
export function sniffImageType(bytes: Uint8Array): SignatureUploadType | null {
  const starts = (signature: number[], offset = 0) => signature.every((value, index) => bytes[offset + index] === value);
  if (starts([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) return "image/png";
  if (starts([0xff, 0xd8, 0xff])) return "image/jpeg";
  if (starts([0x52, 0x49, 0x46, 0x46]) && starts([0x57, 0x45, 0x42, 0x50], 8)) return "image/webp";
  return null;
}

/**
 * The size an image's header declares, read before it is decoded: a PNG's IHDR, a JPEG's frame
 * header, a WebP's VP8, VP8L or VP8X header. Null when the header does not say (or is not there).
 */
export function declaredImageSize(bytes: Uint8Array): { width: number; height: number } | null {
  const kind = sniffImageType(bytes);
  const u16be = (at: number) => (bytes[at] << 8) | bytes[at + 1];
  const u16le = (at: number) => bytes[at] | (bytes[at + 1] << 8);
  const u24le = (at: number) => bytes[at] | (bytes[at + 1] << 8) | (bytes[at + 2] << 16);
  if (kind === "image/png") {
    if (bytes.length < 24) return null;
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    return { width: view.getUint32(16), height: view.getUint32(20) };
  }
  if (kind === "image/jpeg") {
    let at = 2;
    while (at + 9 < bytes.length) {
      if (bytes[at] !== 0xff) return null;
      const marker = bytes[at + 1];
      if (marker === 0xff) {
        at += 1;
        continue;
      }
      if (marker === 0xd8 || marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) {
        at += 2;
        continue;
      }
      // Start of frame (baseline, progressive, lossless, ...), not the tables that share its range.
      if (marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc) return { width: u16be(at + 7), height: u16be(at + 5) };
      at += 2 + u16be(at + 2);
    }
    return null;
  }
  if (kind === "image/webp" && bytes.length >= 30) {
    const chunk = String.fromCharCode(bytes[12], bytes[13], bytes[14], bytes[15]);
    if (chunk === "VP8 ") return { width: u16le(26) & 0x3fff, height: u16le(28) & 0x3fff };
    if (chunk === "VP8L") return { width: 1 + (((bytes[22] & 0x3f) << 8) | bytes[21]), height: 1 + (((bytes[24] & 0x0f) << 10) | (bytes[23] << 2) | ((bytes[22] & 0xc0) >> 6)) };
    if (chunk === "VP8X") return { width: 1 + u24le(24), height: 1 + u24le(27) };
  }
  return null;
}

/** A size scaled down to fit `box`, keeping its shape; a size that already fits is kept. */
export function fitWithin(size: { width: number; height: number }, box: { width: number; height: number }) {
  const scale = Math.min(1, box.width / size.width, box.height / size.height);
  return { width: Math.max(1, Math.round(size.width * scale)), height: Math.max(1, Math.round(size.height * scale)) };
}

/** The scale that brings an image within the working size. */
export function workingScale(width: number, height: number) {
  return Math.min(1, Math.sqrt(WORKING_PIXELS / (width * height)), WORKING_SIDE / Math.max(width, height));
}

/** The base64 text of a blob, without the data URL prefix. */
async function blobBase64(blob: Blob) {
  const bytes = new Uint8Array(await blob.arrayBuffer());
  let binary = "";
  for (let index = 0; index < bytes.length; index += 0x8000) binary += String.fromCharCode(...bytes.subarray(index, index + 0x8000));
  return btoa(binary);
}

function canvasOf(width: number, height: number) {
  const canvas = new OffscreenCanvas(width, height);
  const context = canvas.getContext("2d", { willReadFrequently: true });
  if (!context) throw new Error("Canvas is not available.");
  context.imageSmoothingEnabled = true;
  context.imageSmoothingQuality = "high";
  return { canvas, context };
}

/** Frees a canvas's pixels now rather than whenever it is collected. */
function release(...canvases: OffscreenCanvas[]) {
  for (const canvas of canvases) {
    canvas.width = 0;
    canvas.height = 0;
  }
}

/** A region of the bitmap, scaled to the given size, as RGBA pixels. */
function readRegion(bitmap: ImageBitmap, region: { x: number; y: number; width: number; height: number }, size: { width: number; height: number }) {
  const { canvas, context } = canvasOf(size.width, size.height);
  context.drawImage(bitmap, region.x, region.y, region.width, region.height, 0, 0, size.width, size.height);
  const image = context.getImageData(0, 0, size.width, size.height);
  release(canvas);
  return image;
}

/** How strongly JPEG blocks show, from a piece of the source at full resolution around its middle. */
function sourceBlockiness(bitmap: ImageBitmap) {
  const width = Math.min(768, bitmap.width);
  const height = Math.min(768, bitmap.height);
  const region = { x: Math.floor((bitmap.width - width) / 2), y: Math.floor((bitmap.height - height) / 2), width, height };
  const { data } = readRegion(bitmap, region, { width, height });
  const gray = new Float32Array(width * height);
  for (let index = 0; index < gray.length; index += 1) gray[index] = 0.2126 * data[index * 4] + 0.7152 * data[index * 4 + 1] + 0.0722 * data[index * 4 + 2];
  return jpegBlockiness(gray, width, height);
}

type Region = { x: number; y: number; width: number; height: number };
type Located = { result: ExtractedSignature; scale: number; offset: { x: number; y: number } };

/** Finds and cleans the signature in one region of the bitmap, analysed at working size. */
function extractRegion(bitmap: ImageBitmap, region: Region, blockiness: number, onStage?: (stage: ExtractionStage) => void) {
  const scale = workingScale(region.width, region.height);
  const size = { width: Math.max(1, Math.round(region.width * scale)), height: Math.max(1, Math.round(region.height * scale)) };
  const image = readRegion(bitmap, region, size);
  const outcome = extractSignature({ width: size.width, height: size.height, data: image.data }, { sourceScale: region.width / size.width, blockiness, onStage });
  return { outcome, scale: size.width / region.width, offset: { x: region.x, y: region.y } };
}

/** The cleaned signature as a transparent PNG, scaled down to fit and never enlarged. */
async function encodeSignature({ result }: Located) {
  const pixels = new Uint8ClampedArray(result.width * result.height * 4);
  for (let index = 0; index < result.alpha.length; index += 1) {
    pixels[index * 4] = result.color[0];
    pixels[index * 4 + 1] = result.color[1];
    pixels[index * 4 + 2] = result.color[2];
    pixels[index * 4 + 3] = result.alpha[index];
  }
  const source = canvasOf(result.width, result.height);
  source.context.putImageData(new ImageData(pixels, result.width, result.height), 0, 0);
  let size = fitWithin(result, SIGNATURE_IMAGE_FIT);
  try {
    for (let attempt = 0; attempt < 5; attempt += 1) {
      const outWidth = Math.max(size.width, SIGNATURE_IMAGE_LIMITS.minWidth);
      const outHeight = Math.max(size.height, SIGNATURE_IMAGE_LIMITS.minHeight);
      const out = canvasOf(outWidth, outHeight);
      const placement = { x: Math.round((outWidth - size.width) / 2), y: Math.round((outHeight - size.height) / 2), width: size.width, height: size.height };
      out.context.drawImage(source.canvas, placement.x, placement.y, placement.width, placement.height);
      const blob = await out.canvas.convertToBlob({ type: "image/png" });
      release(out.canvas);
      if (blob.size <= SIGNATURE_IMAGE_LIMITS.maxBytes) {
        const signature: ReportImageSignature = { kind: "image", width: outWidth, height: outHeight, mediaType: "image/png", data: await blobBase64(blob) };
        return { signature, placement };
      }
      size = { width: Math.round(size.width * 0.75), height: Math.round(size.height * 0.75) };
    }
    return null;
  } finally {
    release(source.canvas);
  }
}

/** The same part of the original image, framed exactly like the cleaned signature, for comparing the two. */
async function originalPreview(bitmap: ImageBitmap, located: Located, signature: ReportImageSignature, placement: Region) {
  const { canvas, context } = canvasOf(signature.width, signature.height);
  context.fillStyle = "#ffffff";
  context.fillRect(0, 0, signature.width, signature.height);
  const { result, scale, offset } = located;
  context.drawImage(bitmap, offset.x + result.x / scale, offset.y + result.y / scale, result.width / scale, result.height / scale, placement.x, placement.y, placement.width, placement.height);
  const blob = await canvas.convertToBlob({ type: "image/jpeg", quality: 0.9 });
  release(canvas);
  return blob;
}

/**
 * Reads a chosen image and turns it into the signature a report is sent with, or says why it
 * cannot be used. Reports each stage as it starts, for the progress shown while it works.
 */
export async function prepareSignatureUpload(file: File, onStage?: (stage: SignatureUploadStage) => void): Promise<SignatureUploadResult> {
  const fail = (code: SignatureProblemCode): SignatureUploadResult => ({ ok: false, problem: signatureProblem(code) });
  onStage?.("reading");
  const fileIssue = uploadFileIssue(file);
  if (fileIssue) return fail(fileIssue);
  const head = new Uint8Array(await file.slice(0, 512 * 1024).arrayBuffer());
  const kind = sniffImageType(head);
  if (!kind) return fail("file-type");
  const declared = declaredImageSize(head);
  if (declared && declared.width * declared.height > SIGNATURE_UPLOAD_MAX_PIXELS) return fail("too-many-pixels");
  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(file, { imageOrientation: "from-image" });
  } catch {
    return fail("unreadable");
  }
  try {
    const { width, height } = bitmap;
    if (width * height > SIGNATURE_UPLOAD_MAX_PIXELS) return fail("too-many-pixels");
    if (width < SIGNATURE_IMAGE_LIMITS.minWidth || height < SIGNATURE_IMAGE_LIMITS.minHeight) return fail("low-resolution");
    const blockiness = kind === "image/jpeg" ? sourceBlockiness(bitmap) : 1;
    const first = extractRegion(bitmap, { x: 0, y: 0, width, height }, blockiness, onStage);
    if (!first.outcome.ok) return { ok: false, problem: first.outcome.problem };
    let located: Located = { result: first.outcome.signature, scale: first.scale, offset: first.offset };
    // A large photo was analysed reduced. Look again at the signature's own region at a finer
    // scale, so its edges come out as sharp as the photo allows; keep the first result if the
    // closer look does not pass every check.
    const found = located.result;
    const span = { width: found.width / first.scale, height: found.height / first.scale };
    if (first.scale < 0.8 && workingScale(span.width * 1.3, span.height * 1.3) > first.scale * 1.25) {
      const x = Math.max(0, Math.floor(found.x / first.scale - span.width * 0.15));
      const y = Math.max(0, Math.floor(found.y / first.scale - span.height * 0.15));
      const region = { x, y, width: Math.min(width - x, Math.ceil(span.width * 1.3)), height: Math.min(height - y, Math.ceil(span.height * 1.3)) };
      const closer = extractRegion(bitmap, region, blockiness);
      if (closer.outcome.ok) located = { result: closer.outcome.signature, scale: closer.scale, offset: closer.offset };
    }
    const encoded = await encodeSignature(located);
    if (!encoded) return fail("too-many-pixels");
    if (imageSignatureIssue(encoded.signature)) return fail("damaged");
    const original = await originalPreview(bitmap, located, encoded.signature, encoded.placement);
    return { ok: true, processed: { signature: encoded.signature, original, quality: located.result.quality } };
  } finally {
    bitmap.close();
  }
}
