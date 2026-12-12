import { expect, test, type Page } from "@playwright/test";
import { configureAdminMapSession, transparentPng } from "./support/adminMap";
import { mapEnterprises, NOW, routeMobileApi, usersByRole, visitorInsightsFor } from "./support/mobileFixtures";
import { mockPortalSession, type PortalRole } from "./support/session";

// The web portal on phones: pages in a tab bar along the foot, the account menu as a sheet above it,
// sheets that rise over the whole page, and layouts that never scroll sideways.
test.use({ hasTouch: true, isMobile: true, timezoneId: "Asia/Manila" });

async function openDashboard(page: Page, width = 390, height = 844) {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.clock.setFixedTime(NOW);
  await page.route(/https:\/\/[abcd]\.basemaps\.cartocdn\.com\/.*/, (route) => route.fulfill({ status: 200, contentType: "image/png", body: transparentPng }));
  await configureAdminMapSession(page, {
    viewport: { width, height },
    enterprises: mapEnterprises,
    insights: visitorInsightsFor,
    extraRoutes: (target) => routeMobileApi(target, "admin"),
  });
  await expect(page.getByRole("heading", { name: "Most Visited" })).toBeVisible();
}

async function openPortalPage(page: Page, role: PortalRole, path: string, width: number) {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.clock.setFixedTime(NOW);
  await page.setViewportSize({ width, height: 780 });
  await routeMobileApi(page, role);
  await mockPortalSession(page, usersByRole[role]);
  await page.goto(path);
  await expect(page.getByRole("heading").first()).toBeVisible();
}

const scrollsSideways = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth);

test("keeps the pages in a floating tab bar and opens the account menu above it", async ({ page }) => {
  await openDashboard(page);
  const tabs = page.getByRole("navigation", { name: "Admin Portal pages" });
  await expect(tabs.getByRole("link", { name: "Dashboard" })).toHaveAttribute("aria-current", "page");
  // A capsule detached from the edges: 12px above the foot, inside the page gutter on both sides.
  const bar = (await tabs.boundingBox())!;
  expect(Math.round(bar.y + bar.height)).toBe(844 - 12);
  expect(bar.x).toBeGreaterThanOrEqual(14);
  expect(bar.x + bar.width).toBeLessThanOrEqual(390 - 14);
  expect(bar.height).toBeGreaterThanOrEqual(56);
  // The topbar's own menu button is for tablets; a phone opens the menu from the tab bar.
  await expect(page.locator("[data-topbar-menu-button]")).toBeHidden();

  const menuButton = page.getByRole("button", { name: "Open menu" });
  await menuButton.click();
  const sheet = page.getByRole("dialog", { name: "Admin Portal menu" });
  await expect(sheet.getByRole("region", { name: "Your account" }).getByRole("button")).toHaveText(["Edit profile", "General Settings", "Help Center", "Sign Out"]);
  const sheetBox = (await sheet.boundingBox())!;
  expect(sheetBox.y + sheetBox.height).toBeLessThanOrEqual(bar.y + 1);
  await expect(page.locator("[data-tabbar-menu-button]")).toHaveAttribute("aria-expanded", "true");

  await page.keyboard.press("Escape");
  await expect(sheet).toHaveCount(0);
  await expect(page.locator("[data-tabbar-menu-button]")).toBeFocused();
});

test("steps the tab bar aside while the keyboard is up", async ({ page }) => {
  await openDashboard(page);
  const tabs = page.getByRole("navigation", { name: "Admin Portal pages" });
  await expect(tabs).toBeVisible();
  await page.evaluate(() => document.documentElement.toggleAttribute("data-keyboard-open", true));
  await expect(tabs).toBeHidden();
  await page.evaluate(() => document.documentElement.toggleAttribute("data-keyboard-open", false));
  await expect(tabs).toBeVisible();
});

test("draws each Most Visited bar under its place on a phone", async ({ page }) => {
  await openDashboard(page);
  const first = page.getByRole("list", { name: "Most visited enterprises" }).locator(".tanaw-rank-row").first();
  await first.scrollIntoViewIfNeeded();
  const row = (await first.boundingBox())!;
  const label = (await first.locator(".tanaw-rank-label").boundingBox())!;
  const bar = (await first.locator(".tanaw-rank-bar").boundingBox())!;
  expect(bar.y).toBeGreaterThanOrEqual(label.y + label.height - 1);
  expect(bar.width).toBeGreaterThan(row.width * 0.7);
});

test("floats the place picker between the topbar and the tab bar without the keyboard", async ({ page }) => {
  await openDashboard(page);
  const trigger = page.getByRole("button", { name: /^Place:/ });
  await trigger.scrollIntoViewIfNeeded();
  await trigger.click();
  const picker = page.getByRole("dialog", { name: "Choose where to show peak occupancy" });
  await expect(picker).toBeVisible();
  await expect(picker.getByRole("combobox", { name: "Search enterprise or barangay" })).not.toBeFocused();
  await expect(picker).toBeFocused();
  // A floating panel, not a sheet: inside the screen's side margins, under the topbar and clear of the tab bar.
  const box = (await picker.boundingBox())!;
  const topbar = await page.evaluate(() => {
    const probe = document.body.appendChild(document.createElement("div"));
    probe.style.cssText = "position:absolute;height:var(--tanaw-topbar-height)";
    const height = probe.getBoundingClientRect().height;
    probe.remove();
    return height;
  });
  const bar = (await page.locator("nav[data-portal-tabbar]").boundingBox())!;
  expect(box.x).toBeGreaterThanOrEqual(12 - 1);
  expect(box.x + box.width).toBeLessThanOrEqual(page.viewportSize()!.width - 12 + 1);
  expect(box.y).toBeGreaterThanOrEqual(topbar);
  expect(box.y + box.height).toBeLessThanOrEqual(bar.y);
  // It is above the page: the middle of the panel is the panel's own.
  const onTop = await page.evaluate(({ x, y }) => Boolean(document.elementFromPoint(x, y)?.closest(".tanaw-dashboard-popover")), { x: box.x + box.width / 2, y: box.y + box.height / 2 });
  expect(onTop).toBe(true);
  await picker.getByRole("option", { name: /Pacita Complex Mall/ }).click();
  await expect(picker).toHaveCount(0);
  await expect(trigger).toHaveAccessibleName(/^Place: Pacita Complex Mall/);
});

test("holds the centred place picker still on a short phone, in its glass", async ({ page }) => {
  await openDashboard(page, 320, 640);
  const trigger = page.getByRole("button", { name: /^Place:/ });
  await trigger.scrollIntoViewIfNeeded();
  await trigger.click();
  const picker = page.getByRole("dialog", { name: "Choose where to show peak occupancy" });
  await expect(picker).toBeVisible();
  // Too tall for either side of its pill, it is capped in the middle of the screen, and stays that
  // size frame after frame (a list that shrinks to fit must not lift the cap), with no scrollbars
  // from the glass behind it.
  const frames = await picker.evaluate(async (panel) => {
    const heights: number[] = [];
    for (let frame = 0; frame < 8; frame += 1) {
      await new Promise((resolve) => requestAnimationFrame(resolve));
      heights.push(panel.getBoundingClientRect().height);
    }
    return { heights, overflow: [panel.scrollWidth - panel.clientWidth, panel.scrollHeight - panel.clientHeight] };
  });
  expect(new Set(frames.heights).size).toBe(1);
  expect(frames.heights[0]).toBeLessThanOrEqual(640);
  expect(frames.overflow).toEqual([0, 0]);
  await expect(picker).toHaveAttribute("data-side", "center");
});

for (const width of [320, 360, 414]) {
  test(`never scrolls sideways at ${width}px`, async ({ page }) => {
    await openDashboard(page, width, 780);
    expect(await scrollsSideways(page)).toBe(false);
    await openPortalPage(page, "it", "/it/requests", width);
    expect(await scrollsSideways(page)).toBe(false);
    await openPortalPage(page, "staff", "/staff/reports", width);
    expect(await scrollsSideways(page)).toBe(false);
  });
}

test("keeps the tablet and desktop navigation as they were", async ({ page }) => {
  await openDashboard(page, 768, 1024);
  await expect(page.locator("nav[data-portal-tabbar]")).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Open navigation" })).toBeVisible();
  await page.setViewportSize({ width: 1280, height: 800 });
  await expect(page.locator("nav[data-portal-tabbar]")).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Open navigation" })).toBeHidden();
});

test("rests the request reply as one field over the tab bar and opens it on a tap", async ({ page }) => {
  await openPortalPage(page, "it", "/it/requests?request=req-158", 390);
  await expect(page.getByRole("heading", { name: "Court Entrance camera keeps disconnecting" })).toBeVisible();
  const reply = page.getByRole("textbox", { name: "Your reply" });
  const quick = page.getByRole("group", { name: "Quick replies" });
  await expect(reply).toHaveAttribute("placeholder", "Reply to Nora Dizon");
  await expect(quick).toBeHidden();
  await expect(page.getByRole("button", { name: "Send reply" })).toBeHidden();

  // At rest the box is a 44px field plus its frame, floating over the tab bar inside the gutter.
  const composer = page.locator(".it-requests__composer");
  const tabs = (await page.locator("nav[data-portal-tabbar]").boundingBox())!;
  const box = (await composer.boundingBox())!;
  expect(box.height).toBeLessThanOrEqual(64);
  expect(box.y + box.height).toBeLessThanOrEqual(tabs.y);
  expect(box.x).toBeGreaterThanOrEqual(14);

  await reply.click();
  await expect(quick).toBeVisible();
  await expect(page.getByRole("button", { name: "Send reply" })).toBeVisible();
  await quick.getByRole("button").first().click();
  await expect(reply).not.toHaveValue("");

  // A draft keeps it open after a tap elsewhere; an empty box folds back.
  await page.getByRole("heading", { name: "What happened" }).click();
  await expect(quick).toBeVisible();
  await reply.fill("");
  await page.getByRole("heading", { name: "What happened" }).click();
  await expect(quick).toBeHidden();
});

test("shows every request action whole on a phone", async ({ page }) => {
  await openPortalPage(page, "it", "/it/requests?request=req-157", 360);
  const actions = page.getByRole("group", { name: "Actions for REQ-000157" });
  for (const name of ["Start on it", "Approve change", "Decline"]) {
    const button = actions.getByRole("button", { name });
    await expect(button).toBeVisible();
    expect(await button.evaluate((element) => element.scrollWidth <= element.clientWidth + 1)).toBe(true);
  }
});

test("floats the sign-in panel inside the gutter on a phone", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/login");
  const card = page.locator(".tanaw-auth-card");
  await expect(card).toBeVisible();
  const box = (await card.boundingBox())!;
  expect(box.x).toBeGreaterThanOrEqual(14);
  expect(box.x + box.width).toBeLessThanOrEqual(390 - 14);
  expect(844 - (box.y + box.height)).toBeGreaterThanOrEqual(14);
  // Fields keep 16px text, so iOS never zooms into them.
  expect(await page.locator("#login-identifier").evaluate((element) => getComputedStyle(element).fontSize)).toBe("16px");
});

test("keeps the settings sections in view under the topbar and follows the scroll", async ({ page }) => {
  await openPortalPage(page, "it", "/it/system?tab=settings", 390);
  const sections = page.getByRole("navigation", { name: "Settings sections" });
  await expect(sections).toBeVisible();
  const links = sections.getByRole("link");
  const last = links.last();
  const target = (await last.getAttribute("href"))!;
  await page.evaluate((selector) => document.querySelector(selector)?.scrollIntoView({ block: "start" }), target);
  await expect(last).toHaveAttribute("aria-current", "location");

  // The strip sticks under the topbar, and the current chip is scrolled into the strip's view.
  // The phone topbar is 56px tall (no status bar in the test browser).
  const strip = (await page.locator(".it-settings__rail-bar").boundingBox())!;
  expect(Math.abs(strip.y - 56)).toBeLessThanOrEqual(1);
  const chip = (await last.boundingBox())!;
  expect(chip.x).toBeGreaterThanOrEqual(0);
  expect(chip.x + chip.width).toBeLessThanOrEqual(390);
});
