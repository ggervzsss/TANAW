import { describe, expect, it } from "vitest";
import {
  SIGNATURE_IMAGE_FIT,
  SIGNATURE_UPLOAD_MAX_BYTES,
  declaredImageSize,
  fitWithin,
  sniffImageType,
  uploadFileIssue,
  workingScale,
} from "../../../../../../src/features/reports/model/signature-upload";

describe("uploading a signature image", () => {
  it("takes PNG, JPG and WebP files up to the size limit", () => {
    expect(uploadFileIssue({ name: "sign.png", type: "image/png", size: 2048 })).toBeNull();
    expect(uploadFileIssue({ name: "sign.JPG", type: "image/jpeg", size: 2048 })).toBeNull();
    expect(uploadFileIssue({ name: "sign.webp", type: "", size: 2048 })).toBeNull();
    expect(uploadFileIssue({ name: "sign.gif", type: "image/gif", size: 2048 })).toBe("file-type");
    expect(uploadFileIssue({ name: "sign.svg", type: "image/svg+xml", size: 2048 })).toBe("file-type");
    expect(uploadFileIssue({ name: "sign.png", type: "image/png", size: 0 })).toBe("file-empty");
    expect(uploadFileIssue({ name: "sign.png", type: "image/png", size: SIGNATURE_UPLOAD_MAX_BYTES + 1 })).toBe("file-too-large");
  });

  it("knows an image by its first bytes, not its name", () => {
    expect(sniffImageType(Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))).toBe("image/png");
    expect(sniffImageType(Uint8Array.from([0xff, 0xd8, 0xff, 0xe0]))).toBe("image/jpeg");
    expect(sniffImageType(Uint8Array.from([0x52, 0x49, 0x46, 0x46, 0, 0, 0, 0, 0x57, 0x45, 0x42, 0x50]))).toBe("image/webp");
    expect(sniffImageType(new TextEncoder().encode("<svg xmlns="))).toBeNull();
    expect(sniffImageType(new TextEncoder().encode("GIF89a"))).toBeNull();
  });

  it("reads the declared size of a PNG, JPEG or WebP before decoding it", () => {
    const png = new Uint8Array(32);
    png.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13, 0x49, 0x48, 0x44, 0x52]);
    new DataView(png.buffer).setUint32(16, 50_000);
    new DataView(png.buffer).setUint32(20, 40_000);
    expect(declaredImageSize(png)).toEqual({ width: 50_000, height: 40_000 });
    // A JPEG with an APP0 segment, then a baseline frame header: 3000 wide, 2000 high.
    const jpeg = Uint8Array.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x04, 0x4a, 0x46, 0xff, 0xc0, 0x00, 0x11, 0x08, 0x07, 0xd0, 0x0b, 0xb8, 0x03, 0, 0, 0, 0]);
    expect(declaredImageSize(jpeg)).toEqual({ width: 3000, height: 2000 });
    // A Huffman table (0xC4) shares the frame markers' range and is skipped.
    const jpegWithTable = Uint8Array.from([0xff, 0xd8, 0xff, 0xc4, 0x00, 0x03, 0x00, 0xff, 0xc2, 0x00, 0x11, 0x08, 0x00, 0x64, 0x00, 0xc8, 0x03, 0, 0, 0, 0, 0]);
    expect(declaredImageSize(jpegWithTable)).toEqual({ width: 200, height: 100 });
    const webp = new Uint8Array(30);
    webp.set([0x52, 0x49, 0x46, 0x46, 0, 0, 0, 0, 0x57, 0x45, 0x42, 0x50, 0x56, 0x50, 0x38, 0x58]);
    webp.set([0x3f, 0x1f, 0x00, 0x9f, 0x0f, 0x00], 24);
    expect(declaredImageSize(webp)).toEqual({ width: 8000, height: 4000 });
    expect(declaredImageSize(new TextEncoder().encode("GIF89a"))).toBeNull();
  });

  it("scales a signature down to fit without changing its shape, and never enlarges it", () => {
    expect(fitWithin({ width: 2400, height: 400 }, SIGNATURE_IMAGE_FIT)).toEqual({ width: 1200, height: 200 });
    expect(fitWithin({ width: 900, height: 900 }, SIGNATURE_IMAGE_FIT)).toEqual({ width: 400, height: 400 });
    expect(fitWithin({ width: 300, height: 90 }, SIGNATURE_IMAGE_FIT)).toEqual({ width: 300, height: 90 });
  });

  it("analyses a large photo at a reduced working size and a small one as it is", () => {
    expect(workingScale(800, 400)).toBe(1);
    const scale = workingScale(4000, 3000);
    expect(4000 * 3000 * scale * scale).toBeLessThanOrEqual(1_600_000 + 1);
    expect(workingScale(6000, 500) * 6000).toBeLessThanOrEqual(2000);
  });
});
