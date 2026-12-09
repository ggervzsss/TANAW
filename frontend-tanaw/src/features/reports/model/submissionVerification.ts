import type { ApiReportSignature, ApiReportStaffAction } from "@/contracts/api";
import type { IntakeReport } from "@/shared/types";
import { formatPhilippineDateAndTime, type SystemDateFormat, type SystemTimeFormat } from "@/shared/utils/dateTime";

/*
 * What an establishment provided to vouch for a monthly report, as the Staff portal shows it: who
 * submitted it, the declaration of verification they ticked, their handwritten electronic
 * signature, and when TANAW received it. The signature acknowledges the declaration; it is not a
 * certificate-based digital signature, and nothing here calls it one. Reports sent before TANAW
 * asked for these read "Not recorded" rather than show anything made up.
 */

export const VERIFICATION_NOT_RECORDED = "Not recorded";

/** Only reports sent with a declaration or a signature have anything more to load. */
export function hasSignedDeclaration(report: Pick<IntakeReport, "declaration" | "hasSignature">) {
  return Boolean(report.declaration) || report.hasSignature === true;
}

/** When TANAW received the report, by its own clock; older reports fall back to when it was sent. */
export function receivedAtOf(report: Pick<IntakeReport, "receivedAt" | "submittedAt">) {
  return report.receivedAt ?? report.submittedAt ?? null;
}

/** "Dec 9, 2026, 3:40 PM" in Philippine time, in the system's formats. */
export function verificationDateTime(value: string | null | undefined, dateFormat: SystemDateFormat, timeFormat: SystemTimeFormat) {
  return value ? formatPhilippineDateAndTime(value, dateFormat, timeFormat) : VERIFICATION_NOT_RECORDED;
}

/** "Maria Santos · LGU Staff · Dec 9, 2026, 3:40 PM"; null when nobody acted yet or TANAW kept no name. */
export function staffActionText(action: ApiReportStaffAction | null | undefined, dateFormat: SystemDateFormat, timeFormat: SystemTimeFormat) {
  const name = action?.name?.trim();
  if (!action || !name) return null;
  return [name, action.role?.trim() || null, formatPhilippineDateAndTime(action.at, dateFormat, timeFormat)].filter(Boolean).join(" · ");
}

const roundPoint = (value: number) => Math.round(value * 10) / 10;

/**
 * An SVG path for one stroke of a signature, smoothed the way the desktop app draws it while the
 * person signs: each point bends the line through the midpoints beside it. A single point is a dot.
 */
export function signatureStrokePath(stroke: readonly (readonly number[])[]) {
  const points = stroke.filter((point) => point.length === 2 && point.every(Number.isFinite));
  if (points.length === 0) return "";
  const [[x0, y0], ...rest] = points;
  if (rest.length === 0) return `M${x0} ${y0}h0.01`;
  if (rest.length === 1) return `M${x0} ${y0}L${rest[0][0]} ${rest[0][1]}`;
  let path = `M${x0} ${y0}`;
  for (let index = 1; index < points.length - 1; index += 1) {
    const [x, y] = points[index];
    const [nextX, nextY] = points[index + 1];
    path += `Q${x} ${y} ${roundPoint((x + nextX) / 2)} ${roundPoint((y + nextY) / 2)}`;
  }
  const [lastX, lastY] = points[points.length - 1];
  return `${path}L${lastX} ${lastY}`;
}

/** A drawn signature's strokes as SVG paths, inside its own box; null for an uploaded one or nothing to draw. */
export function signatureDrawing(signature: ApiReportSignature | null | undefined) {
  if (!signature || signature.kind === "image" || !(signature.width > 0) || !(signature.height > 0)) return null;
  const paths = signature.strokes.map(signatureStrokePath).filter(Boolean);
  if (paths.length === 0) return null;
  return { viewBox: `0 0 ${signature.width} ${signature.height}`, paths };
}

const BASE64 = /^[A-Za-z0-9+/]+={0,2}$/;

/**
 * An uploaded signature as an image source: only ever a PNG, as TANAW accepted it, so nothing but
 * an image can load from it. Null for a drawn signature or anything else.
 */
export function signatureImageSource(signature: ApiReportSignature | null | undefined) {
  if (!signature || signature.kind !== "image" || signature.mediaType !== "image/png" || !BASE64.test(signature.data)) return null;
  return `data:image/png;base64,${signature.data}`;
}

/** How the submitter signed, in a few words for the signature's caption. */
export function signatureMethodText(signature: ApiReportSignature | null | undefined) {
  if (!signature) return null;
  return signature.kind === "image" ? "Uploaded signature image" : "Drawn in TANAW";
}
