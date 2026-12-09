import { describe, expect, it } from "vitest";
import {
  REPORT_DECLARATION_TEXT,
  REPORT_DECLARATION_VERSION,
  SIGNATURE_BOX,
  extendStroke,
  SIGNATURE_IMAGE_LIMITS,
  imageSignatureIssue,
  philippineSubmissionDate,
  reportSignature,
  reportVerification,
  reportVerificationIssue,
  signatureInkLength,
  signatureIssue,
  signaturePoint,
  signatureImageSource,
  signatureStrokePath,
  type SignatureStroke,
} from "../../../../../../src/features/reports/model/report-signature";
import type { ReportImageSignature } from "../../../../../../src/types/enterprise";

const signed: SignatureStroke[] = [
  [
    [40, 120],
    [160, 60],
    [260, 130],
  ],
];

describe("report signature", () => {
  it("keeps the declaration wording TANAW stores for its version", () => {
    expect(REPORT_DECLARATION_VERSION).toBe("2026-12");
    expect(REPORT_DECLARATION_TEXT).toMatch(/^I hereby certify that I am the person responsible for submitting this report on behalf of the enterprise\./);
    expect(REPORT_DECLARATION_TEXT).toMatch(/accurate and complete\.$/);
  });

  it("measures the ink and refuses an empty, dotted or tick-sized signature", () => {
    expect(
      signatureInkLength([
        [
          [0, 0],
          [3, 4],
        ],
      ]),
    ).toBe(5);
    expect(signatureIssue([])).toBe("Sign in the box with your mouse, touchpad, finger or stylus.");
    expect(signatureIssue([[[10, 10]]])).toBe("The signature is too short. Sign your name across the box.");
    expect(
      signatureIssue([
        [
          [10, 10],
          [60, 10],
        ],
      ]),
    ).toBe("The signature is too short. Sign your name across the box.");
    expect(signatureIssue(signed)).toBeNull();
    const tooMany = Array.from(
      { length: 81 },
      (_, index) =>
        [
          [index, 0],
          [index, 100],
        ] as SignatureStroke,
    );
    expect(signatureIssue(tooMany)).toBe("This signature has too many strokes. Clear it and sign again.");
  });

  it("scales a point on the pad into the box's whole units and keeps it inside", () => {
    expect(signaturePoint(150, 45, { width: 300, height: 90 })).toEqual([300, 90]);
    expect(signaturePoint(-20, 500, { width: 300, height: 90 })).toEqual([0, SIGNATURE_BOX.height]);
    expect(signaturePoint(10, 10, { width: 0, height: 0 })).toEqual([0, 0]);
  });

  it("skips a repeated point and draws a lone point as a dot", () => {
    const stroke: SignatureStroke = [[1, 2]];
    expect(extendStroke(stroke, [1, 2])).toBe(stroke);
    expect(extendStroke(stroke, [3, 4])).toEqual([
      [1, 2],
      [3, 4],
    ]);
    expect(signatureStrokePath([[5, 6]])).toBe("M5 6h0.01");
    expect(
      signatureStrokePath([
        [5, 6],
        [7, 8],
      ]),
    ).toBe("M5 6L7 8");
  });

  it("sends the declaration version with the signature in the box's units", () => {
    const verification = reportVerification(reportSignature(signed));
    expect(verification).toEqual({ declarationVersion: "2026-12", signature: { kind: "drawn", width: 600, height: 180, strokes: signed } });
    expect(reportVerificationIssue(verification)).toBeNull();
    expect(reportVerificationIssue(null)).toBe("Tick the declaration of verification before sending the report.");
    expect(reportVerificationIssue({ ...verification, declarationVersion: "2020-01" })).toBe("Tick the declaration of verification before sending the report.");
    expect(reportVerificationIssue(reportVerification(reportSignature([])))).toBe("Sign in the box with your mouse, touchpad, finger or stylus.");
  });

  it("accepts an uploaded signature as a PNG within TANAW's limits", () => {
    const image: ReportImageSignature = { kind: "image", width: 240, height: 80, mediaType: "image/png", data: "iVBORw0KGgo=" };
    expect(reportVerificationIssue(reportVerification(image))).toBeNull();
    expect(signatureImageSource(image)).toBe("data:image/png;base64,iVBORw0KGgo=");
    expect(imageSignatureIssue({ ...image, data: "" })).toBe("Upload an image of your signature.");
    expect(imageSignatureIssue({ ...image, width: 30 })).toBe("This signature image is the wrong size. Upload it again.");
    expect(imageSignatureIssue({ ...image, height: SIGNATURE_IMAGE_LIMITS.maxHeight + 1 })).toBe("This signature image is the wrong size. Upload it again.");
    expect(imageSignatureIssue({ ...image, data: "A".repeat(600_000) })).toBe("This signature image is too large. Upload it again.");
  });

  it("smooths a stroke into curves that start and end where the pen did", () => {
    const path = signatureStrokePath([
      [0, 0],
      [10, 10],
      [20, 0],
      [30, 10],
    ]);
    expect(path).toBe("M0 0Q10 10 15 5Q20 0 25 5L30 10");
  });

  it("dates a submission by the Philippine calendar", () => {
    // 20:30 UTC on 9 December is already 10 December in Manila.
    expect(philippineSubmissionDate(new Date("2026-12-09T20:30:00Z"))).toBe("December 10, 2026");
  });
});
