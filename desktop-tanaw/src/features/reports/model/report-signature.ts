import type { ReportDrawnSignature, ReportImageSignature, ReportSignature, ReportVerification } from "../../../types/enterprise";

/**
 * The declaration of verification the person sending a report ticks. TANAW keeps its own copy of
 * each version's wording and stores that copy with the report; the app sends only the version.
 */
export const REPORT_DECLARATION_VERSION = "2026-12";
export const REPORT_DECLARATION_TEXT =
  "I hereby certify that I am the person responsible for submitting this report on behalf of the enterprise. I confirm that I have thoroughly reviewed and verified the information contained in this report and that, to the best of my knowledge, the submitted information is accurate and complete.";

/**
 * The box a signature is recorded in, in its own units: wide and short like the signature line on a
 * paper form. What is drawn on screen is scaled into this box, whatever the pad's size.
 */
export const SIGNATURE_BOX = { width: 600, height: 180 } as const;
export const SIGNATURE_MAX_STROKES = 80;
export const SIGNATURE_MAX_POINTS = 6000;
/** A signature is more than a dot or a tick: its strokes together run this share of the box's width. */
export const SIGNATURE_MIN_INK_SHARE = 0.15;

export type SignatureStroke = Array<[number, number]>;

/** How far the pen travelled across every stroke, in the box's units. */
export function signatureInkLength(strokes: readonly SignatureStroke[]) {
  let total = 0;
  for (const stroke of strokes) {
    for (let index = 1; index < stroke.length; index += 1) {
      const [x1, y1] = stroke[index - 1];
      const [x2, y2] = stroke[index];
      total += Math.hypot(x2 - x1, y2 - y1);
    }
  }
  return total;
}

export function signaturePointCount(strokes: readonly SignatureStroke[]) {
  return strokes.reduce((total, stroke) => total + stroke.length, 0);
}

/** Why the drawn signature cannot be sent yet, or null when it can. Mirrors TANAW's own check. */
export function signatureIssue(strokes: readonly SignatureStroke[], box: { width: number; height: number } = SIGNATURE_BOX) {
  if (strokes.length === 0) return "Sign in the box with your mouse, touchpad, finger or stylus.";
  if (strokes.length > SIGNATURE_MAX_STROKES) return "This signature has too many strokes. Clear it and sign again.";
  if (signaturePointCount(strokes) > SIGNATURE_MAX_POINTS) return "This signature is too detailed. Clear it and sign again.";
  if (signatureInkLength(strokes) < box.width * SIGNATURE_MIN_INK_SHARE) return "The signature is too short. Sign your name across the box.";
  return null;
}

/**
 * Converts a point on the pad, in screen pixels from its top left, to the signature box's whole
 * units, clamped to the box so a stroke that runs off the edge stays on it.
 */
export function signaturePoint(x: number, y: number, pad: { width: number; height: number }, box: { width: number; height: number } = SIGNATURE_BOX): [number, number] {
  const scaleX = pad.width > 0 ? box.width / pad.width : 0;
  const scaleY = pad.height > 0 ? box.height / pad.height : 0;
  const clamp = (value: number, max: number) => Math.min(max, Math.max(0, Math.round(value)));
  return [clamp(x * scaleX, box.width), clamp(y * scaleY, box.height)];
}

/** Adds a point to a stroke unless it repeats the last one, so a resting pen adds nothing. */
export function extendStroke(stroke: SignatureStroke, point: [number, number]): SignatureStroke {
  const last = stroke[stroke.length - 1];
  if (last && last[0] === point[0] && last[1] === point[1]) return stroke;
  return [...stroke, point];
}

const round = (value: number) => Math.round(value * 10) / 10;

/**
 * An SVG path for a stroke, smoothed: each recorded point bends the line through the midpoints on
 * either side of it, so a signature reads as one flowing line rather than joined straight segments.
 * A single point draws as a dot; the line still starts and ends exactly where the pen did.
 */
export function signatureStrokePath(stroke: readonly [number, number][]) {
  if (stroke.length === 0) return "";
  const [[x0, y0], ...rest] = stroke;
  if (rest.length === 0) return `M${x0} ${y0}h0.01`;
  if (rest.length === 1) return `M${x0} ${y0}L${rest[0][0]} ${rest[0][1]}`;
  let path = `M${x0} ${y0}`;
  for (let index = 1; index < stroke.length - 1; index += 1) {
    const [x, y] = stroke[index];
    const [nextX, nextY] = stroke[index + 1];
    path += `Q${x} ${y} ${round((x + nextX) / 2)} ${round((y + nextY) / 2)}`;
  }
  const [lastX, lastY] = stroke[stroke.length - 1];
  return `${path}L${lastX} ${lastY}`;
}

/** The drawn signature as it is saved and sent, in the box's units. */
export function reportSignature(strokes: readonly SignatureStroke[], box: { width: number; height: number } = SIGNATURE_BOX): ReportDrawnSignature {
  return { kind: "drawn", width: box.width, height: box.height, strokes: strokes.map((stroke) => stroke.map(([x, y]) => [x, y] as [number, number])) };
}

/** What a report is sent with once the declaration is ticked and the person has signed, by drawing or uploading. */
export function reportVerification(signature: ReportSignature): ReportVerification {
  return { declarationVersion: REPORT_DECLARATION_VERSION, signature };
}

/**
 * An uploaded signature TANAW will accept: a PNG within its size limits. The app makes that PNG
 * itself from the chosen image; TANAW checks the image again when the report reaches it.
 */
export const SIGNATURE_IMAGE_LIMITS = { minWidth: 60, maxWidth: 1600, minHeight: 20, maxHeight: 800, maxBytes: 400 * 1024 } as const;

/** Why an uploaded signature cannot be sent, or null when it can. */
export function imageSignatureIssue(signature: ReportImageSignature) {
  const { minWidth, maxWidth, minHeight, maxHeight, maxBytes } = SIGNATURE_IMAGE_LIMITS;
  if (signature.mediaType !== "image/png" || !signature.data) return "Upload an image of your signature.";
  if (signature.width < minWidth || signature.width > maxWidth || signature.height < minHeight || signature.height > maxHeight) return "This signature image is the wrong size. Upload it again.";
  if (Math.ceil(signature.data.length / 4) * 3 > maxBytes + 2) return "This signature image is too large. Upload it again.";
  return null;
}

/** Why a verification cannot be sent, or null when it can. */
export function reportVerificationIssue(verification: ReportVerification | null | undefined) {
  if (!verification || verification.declarationVersion !== REPORT_DECLARATION_VERSION) return "Tick the declaration of verification before sending the report.";
  const { signature } = verification;
  if (signature.kind === "image") return imageSignatureIssue(signature);
  return signatureIssue(signature.strokes, signature);
}

/** The signature as an image source, for showing an uploaded one. */
export function signatureImageSource(signature: ReportImageSignature) {
  return `data:${signature.mediaType};base64,${signature.data}`;
}

/** Today's date as the Philippine calendar shows it, the day a report sent now is dated. */
export function philippineSubmissionDate(now: Date = new Date()) {
  return new Intl.DateTimeFormat("en-PH", { dateStyle: "long", timeZone: "Asia/Manila" }).format(now);
}
