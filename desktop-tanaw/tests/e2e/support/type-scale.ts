import { expect, type Locator, type Page } from "@playwright/test";

/**
 * The desktop root font size is fluid (index.css): it follows the window and is then multiplied by
 * the account's text size choice. These helpers assert type and rem-sized layout against that
 * root, so a spec holds at any window size instead of pinning the pixels of one viewport.
 */
export async function rootFontSize(page: Page) {
  return page.locator("html").evaluate((element) => Number.parseFloat(getComputedStyle(element).fontSize));
}

/** The fluid root size for this window before the text size choice multiplies it. */
export async function fluidRootSize(page: Page) {
  return page.locator("html").evaluate((element) => {
    const previous = element.style.getPropertyValue("--tanaw-text-scale");
    element.style.setProperty("--tanaw-text-scale", "1");
    const size = Number.parseFloat(getComputedStyle(element).fontSize);
    if (previous) element.style.setProperty("--tanaw-text-scale", previous);
    else element.style.removeProperty("--tanaw-text-scale");
    return size;
  });
}

/** The element's computed font size, in rem of the current root size. */
export async function remSize(locator: Locator) {
  return locator.evaluate((element) => {
    const root = Number.parseFloat(getComputedStyle(document.documentElement).fontSize);
    return Number.parseFloat(getComputedStyle(element).fontSize) / root;
  });
}

export async function expectRem(locator: Locator, rem: number) {
  await expect.poll(() => remSize(locator)).toBeCloseTo(rem, 3);
}
