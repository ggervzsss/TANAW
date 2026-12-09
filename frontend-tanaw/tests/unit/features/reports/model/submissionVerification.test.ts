import { describe, expect, it } from "vitest";
import {
  VERIFICATION_NOT_RECORDED,
  hasSignedDeclaration,
  receivedAtOf,
  signatureDrawing,
  signatureImageSource,
  signatureMethodText,
  signatureStrokePath,
  staffActionText,
  verificationDateTime,
} from "@/features/reports/model/submissionVerification";

describe("submission verification", () => {
  it("loads more only for a report sent with a declaration or a signature", () => {
    expect(hasSignedDeclaration({ declaration: { version: "2026-12", acknowledgedAt: "2026-11-05T01:30:00Z" }, hasSignature: true })).toBe(true);
    expect(hasSignedDeclaration({ declaration: null, hasSignature: true })).toBe(true);
    expect(hasSignedDeclaration({ declaration: null, hasSignature: false })).toBe(false);
  });

  it("dates the report by when TANAW received it, in Philippine time", () => {
    expect(receivedAtOf({ receivedAt: "2026-11-05T01:30:00Z", submittedAt: "2026-11-05T01:29:00Z" })).toBe("2026-11-05T01:30:00Z");
    // Older reports kept only the time they were sent.
    expect(receivedAtOf({ receivedAt: null, submittedAt: "2026-11-05T01:29:00Z" })).toBe("2026-11-05T01:29:00Z");
    expect(verificationDateTime("2026-11-05T01:30:00Z", "MMM d, yyyy", "12-hour")).toBe("Nov 5, 2026, 9:30 AM");
    expect(verificationDateTime(null, "MMM d, yyyy", "12-hour")).toBe(VERIFICATION_NOT_RECORDED);
  });

  it("names the LGU account that acted, with its role and when", () => {
    expect(staffActionText({ name: " Jose Rizal ", role: "LGU Staff", at: "2026-11-10T07:40:00Z" }, "MMM d, yyyy", "24-hour")).toBe("Jose Rizal · LGU Staff · Nov 10, 2026, 15:40");
    expect(staffActionText({ name: "  ", role: "LGU Staff", at: "2026-11-10T07:40:00Z" }, "MMM d, yyyy", "12-hour")).toBeNull();
    expect(staffActionText(null, "MMM d, yyyy", "12-hour")).toBeNull();
  });

  it("draws a signature from its strokes in its own box", () => {
    expect(signatureStrokePath([[5, 6]])).toBe("M5 6h0.01");
    expect(signatureStrokePath([[5, 6], [7, 8], [9, 4]])).toBe("M5 6Q7 8 8 6L9 4");
    expect(signatureStrokePath([])).toBe("");
    expect(signatureDrawing({ kind: "drawn", width: 600, height: 180, strokes: [[[40, 120], [160, 60]], []] })).toEqual({ viewBox: "0 0 600 180", paths: ["M40 120L160 60"] });
    expect(signatureDrawing({ kind: "drawn", width: 600, height: 180, strokes: [] })).toBeNull();
    expect(signatureDrawing({ kind: "drawn", width: 0, height: 180, strokes: [[[1, 1]]] })).toBeNull();
    expect(signatureDrawing(null)).toBeNull();
  });
  it("shows an uploaded signature only as a PNG image", () => {
    const image = { kind: "image" as const, width: 240, height: 80, mediaType: "image/png" as const, data: "iVBORw0KGgo=" };
    expect(signatureImageSource(image)).toBe("data:image/png;base64,iVBORw0KGgo=");
    expect(signatureDrawing(image)).toBeNull();
    expect(signatureImageSource({ ...image, data: "javascript:alert(1)" })).toBeNull();
    expect(signatureImageSource({ ...image, mediaType: "image/svg+xml" as "image/png" })).toBeNull();
    expect(signatureImageSource({ kind: "drawn", width: 600, height: 180, strokes: [] })).toBeNull();
    expect(signatureMethodText(image)).toBe("Uploaded signature image");
    expect(signatureMethodText({ kind: "drawn", width: 600, height: 180, strokes: [] })).toBe("Drawn in TANAW");
    expect(signatureMethodText(null)).toBeNull();
  });
});
