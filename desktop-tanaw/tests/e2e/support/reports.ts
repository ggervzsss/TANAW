import { deflateSync } from "node:zlib";
import { expect, type Locator, type Page } from "@playwright/test";

/** Opens Create Reports on a reporting month by stepping the Tourism Period picker back to it. */
export async function openReportMonth(page: Page, month: string) {
  await page.getByRole("tab", { name: "Create Reports", exact: true }).click();
  await page.locator(".report-day-picker > button").click();
  const calendar = page.locator(".report-day-calendar");
  const label = calendar.locator(".report-month-switch strong");
  await expect(label).toBeVisible();
  for (let step = 0; step < 24 && (await label.textContent()) !== month; step += 1) {
    const previous = calendar.getByRole("button", { name: /^Previous month, / });
    await expect(previous).toBeEnabled();
    const before = await label.textContent();
    await previous.click();
    await expect(label).not.toHaveText(before ?? "");
  }
  await expect(label).toHaveText(month);
  await page.keyboard.press("Escape");
  await expect(calendar).toBeHidden();
}

/**
 * Chooses a Report History reporting period from its month dropdown: a month such as "October 2026"
 * (the dropdown opens on the chosen period's year, and steps back a year when it must), "All of 2026"
 * or "All periods".
 */
export async function chooseReportingPeriod(page: Page, choice: string) {
  await page.getByRole("button", { name: "Filter reports by reporting period", exact: true }).click();
  const panel = page.getByRole("dialog", { name: "Filter reports by reporting period", exact: true });
  await expect(panel).toBeVisible();
  const option = panel.getByRole("button", { name: choice, exact: true });
  for (let step = 0; step < 5 && !(await option.isVisible()); step += 1) await panel.getByRole("button", { name: "Previous year", exact: true }).click();
  await option.click();
  await expect(panel).toHaveCount(0);
}

/**
 * Ticks the declaration of verification in the send dialog and signs the pad with a pointer, the
 * way a person signs with a mouse or touchpad: a few connected strokes across the box.
 */
export async function signAndDeclare(page: Page, dialog: Locator) {
  await dialog.getByRole("checkbox", { name: /^I hereby certify that I am the person responsible/ }).check();
  // Uploading is offered first; drawing is the other choice.
  await dialog.getByRole("radio", { name: "Draw signature" }).check();
  const pad = dialog.locator("[data-signature-pad]");
  await pad.scrollIntoViewIfNeeded();
  const box = (await pad.boundingBox())!;
  const at = ([x, y]: readonly [number, number]) => [box.x + box.width * x, box.y + box.height * y] as const;
  const strokes = [
    [
      [0.12, 0.6],
      [0.2, 0.35],
      [0.28, 0.65],
      [0.36, 0.4],
      [0.44, 0.62],
    ],
    [
      [0.5, 0.55],
      [0.62, 0.38],
      [0.74, 0.6],
      [0.86, 0.45],
    ],
  ] as const;
  for (const stroke of strokes) {
    const [first, ...rest] = stroke;
    await page.mouse.move(...at(first));
    await page.mouse.down();
    for (const point of rest) await page.mouse.move(...at(point), { steps: 6 });
    await page.mouse.up();
  }
  await expect(dialog.getByText("Signed. Use Undo or Clear to change it.", { exact: true })).toBeVisible();
}

const crcTable = Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});
function crc32(bytes: Buffer) {
  let c = 0xffffffff;
  for (const byte of bytes) c = crcTable[(c ^ byte) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}
function pngChunk(kind: string, body: Buffer) {
  const head = Buffer.alloc(8);
  head.writeUInt32BE(body.length, 0);
  head.write(kind, 4, "ascii");
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(Buffer.concat([head.subarray(4), body])), 0);
  return Buffer.concat([head, body, crc]);
}

/**
 * A photo-like scan of a signature: an opaque, slightly grey sheet of paper (RGB, no transparency)
 * with a blue-black looping scrawl across it, the kind of image a person uploads.
 */
export function scannedSignaturePng(width = 640, height = 240) {
  const rows = Buffer.alloc(height * (1 + width * 3));
  const ink = (x: number, y: number) => {
    const t = (x - 60) / (width - 120);
    if (t < 0 || t > 1) return false;
    const curve = height * 0.55 + Math.sin(t * Math.PI * 5) * height * 0.18 - t * height * 0.12;
    return Math.abs(y - curve) < 3.2 || (t > 0.1 && t < 0.9 && Math.abs(y - height * 0.8) < 1.6);
  };
  for (let y = 0; y < height; y += 1) {
    const row = y * (1 + width * 3);
    for (let x = 0; x < width; x += 1) {
      const at = row + 1 + x * 3;
      const shade = 236 + ((x * 7 + y * 13) % 9);
      if (ink(x, y)) rows.set([24, 32, 88], at);
      else rows.set([shade, shade, shade - 4], at);
    }
  }
  const header = Buffer.alloc(13);
  header.writeUInt32BE(width, 0);
  header.writeUInt32BE(height, 4);
  header.set([8, 2, 0, 0, 0], 8);
  return Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), pngChunk("IHDR", header), pngChunk("IDAT", deflateSync(rows)), pngChunk("IEND", Buffer.alloc(0))]);
}

/** Types the last and first name of the person responsible for the report. */
export async function fillSubmitter(dialog: Locator, lastName = "Reyes", firstName = "Ana") {
  await dialog.getByLabel("Last name").fill(lastName);
  await dialog.getByLabel("First name").fill(firstName);
}

/**
 * Ticks the declaration and signs by uploading an image of the signature instead of drawing it:
 * TANAW cleans the image in the background, then the cleaned signature is confirmed.
 */
export async function declareAndUploadSignature(dialog: Locator, file: { name: string; mimeType: string; buffer: Buffer } = { name: "my-signature.png", mimeType: "image/png", buffer: scannedSignaturePng() }) {
  await dialog.getByRole("checkbox", { name: /^I hereby certify that I am the person responsible/ }).check();
  await dialog.getByRole("radio", { name: "Upload signature" }).check();
  await uploadSignatureImage(dialog, file);
  await expect(dialog.getByRole("img", { name: "Your signature, cleaned" })).toBeVisible({ timeout: 20_000 });
  await dialog.getByRole("button", { name: "Use this signature", exact: true }).click();
  await expect(dialog.getByText("Signature confirmed. Replace or remove it before sending.", { exact: true })).toBeVisible();
}

/** Chooses an image in the upload field, whichever of its states is showing. */
export async function uploadSignatureImage(dialog: Locator, file: { name: string; mimeType: string; buffer: Buffer }) {
  await dialog.locator('input[type="file"][name="signature-image"]').setInputFiles(file);
}
