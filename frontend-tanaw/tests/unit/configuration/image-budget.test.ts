import { statSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { LOGIN_PHOTOS } from "@/features/login/utils/loginAssets";

const appRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../..");
const kib = (file: string) => statSync(path.join(appRoot, file)).size / 1024;
const publicFile = (url: string) => path.join("public", url);

/*
 * Size budgets from the web portal performance plan. The artwork itself (crop, grade, brand) is
 * reviewed by eye; these keep a heavier export from slipping back in unnoticed.
 */
describe("image budgets", () => {
  it("keeps the logo the topbar and sign-in header load small", () => {
    expect(kib("assets/tanaw-logo-192.webp")).toBeLessThan(35);
  });

  it("keeps the photo a phone downloads on sign-in under 200 KiB", () => {
    expect(kib(publicFile(LOGIN_PHOTOS.light.narrowSrc ?? LOGIN_PHOTOS.light.src))).toBeLessThan(200);
    expect(kib(publicFile(LOGIN_PHOTOS.dark.src))).toBeLessThan(200);
  });

  it("keeps each theme's topbar artwork within 150 KiB", () => {
    for (const theme of ["it-topbar-building", "it-topbar-building-night"]) {
      expect(kib(`public/images/optimized/${theme}.webp`)).toBeLessThanOrEqual(150);
    }
  });
});
