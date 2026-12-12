import { appendFileSync, mkdirSync } from "node:fs";
import path from "node:path";
import process from "node:process";
import { expect, test, type Browser, type Locator, type Page } from "@playwright/test";
import { configureAdminMapSession, transparentPng } from "./support/adminMap";
import { mapEnterprises, NOW, routeMobileApi, usersByRole, visitorInsightsFor } from "./support/mobileFixtures";
import { json, mockPortalSession, waitForStillPage, type PortalRole } from "./support/session";

// Phone and tablet captures of the web portal for the mobile redesign, tagged @design-capture so normal
// runs skip them. Every API call is answered from support/mobileFixtures.ts with the page clock fixed,
// so a run against the old build and one against the new build draw the same data side by side:
//
//   TANAW_DESIGN_CAPTURE=<folder> npx playwright test tests/e2e/mobile-screens.spec.ts --grep @design-capture
//
// Files are named m-{width}-{theme}-{role}-{page}.png. A screen that fails is logged to
// capture-failures.log in the folder (with a _failed-*.png of where it got to) and the run moves on.
const folder = process.env.TANAW_DESIGN_CAPTURE ? path.resolve(process.env.TANAW_DESIGN_CAPTURE) : undefined;
/** Device pixels per CSS pixel in the saved files; 1 keeps long pages small. */
const scale = Number(process.env.TANAW_CAPTURE_SCALE ?? 1) || 1;

type Theme = "light" | "dark";
type Role = PortalRole | "public";
type Viewport = { width: number; height: number; theme: Theme };

type Screen = {
  /** The page part of the file name. */
  name: string;
  path: string;
  /** Sign in as the Admin through the form and wait for the dashboard map (configureAdminMapSession). */
  dashboard?: boolean;
  /** Only what fits the window, for sheets and popovers. */
  viewportOnly?: boolean;
  /** A window-sized shot as well as the whole page. */
  alsoViewport?: boolean;
  /** Text the mocked data puts on the page, to tell a working screen from an empty one. */
  expectText?: string;
  /** Opens a sheet or popover before the shot. */
  open?: (page: Page) => Promise<void>;
  /** Taken at 390 wide only. */
  phoneOnly?: boolean;
};

const viewports: Viewport[] = [
  { width: 360, height: 780, theme: "light" },
  { width: 390, height: 844, theme: "light" },
  { width: 768, height: 1024, theme: "light" },
  { width: 390, height: 844, theme: "dark" },
];

const ACTIVATION_TOKEN = "mobile-capture-activation-token-0001";
/** Terminal colour codes in Playwright's error messages, kept out of the failure log. */
const ANSI_COLOURS = new RegExp(`${String.fromCharCode(27)}\\[[0-9;]*m`, "g");

async function openNavigation(page: Page) {
  // Phones open the account menu from the tab bar; tablets open the pages panel from the topbar.
  await page.getByRole("button", { name: /^Open (navigation|menu)$/ }).click();
  await expect(page.getByRole("dialog").first()).toBeVisible();
}

async function openPopover(page: Page, trigger: Locator) {
  await trigger.first().scrollIntoViewIfNeeded();
  await trigger.first().click();
  await expect(page.getByRole("dialog").first()).toBeVisible();
}

const screens: Record<Role, Screen[]> = {
  public: [
    { name: "login", path: "/login", alsoViewport: true },
    // The activation link carries its token after #, which the page reads and removes.
    { name: "activate-account", path: `/activate-account#token=${ACTIVATION_TOKEN}`, alsoViewport: true, expectText: "Grace Bautista" },
    // A link without that token (?token=x) shows the page's error state.
    { name: "activate-account-invalid", path: "/activate-account?token=x", alsoViewport: true },
  ],
  admin: [
    { name: "dashboard", path: "/admin/dashboard", dashboard: true, expectText: "San Pedro Apostol Parish" },
    { name: "nav-menu", path: "/admin/dashboard", dashboard: true, viewportOnly: true, open: openNavigation },
    {
      name: "dashboard-range-picker",
      path: "/admin/dashboard",
      dashboard: true,
      viewportOnly: true,
      phoneOnly: true,
      open: (page) => openPopover(page, page.getByRole("button", { name: "Today", exact: true })),
    },
    {
      name: "dashboard-place-picker",
      path: "/admin/dashboard",
      dashboard: true,
      viewportOnly: true,
      phoneOnly: true,
      open: (page) => openPopover(page, page.getByRole("button", { name: /^Place:/ })),
    },
    { name: "enterprises", path: "/admin/enterprises", expectText: "Cuyab Heritage Museum" },
    { name: "enterprise-details", path: "/admin/enterprises/ENT-PACITA", expectText: "Pacita Complex Mall" },
    { name: "reports", path: "/admin/reports", expectText: "Laguna Lakeside Resort" },
    { name: "activity", path: "/admin/activity" },
    { name: "requests", path: "/admin/requests", expectText: "Court Entrance camera keeps disconnecting" },
    { name: "settings-profile", path: "/admin/settings/profile" },
    { name: "help", path: "/admin/help" },
  ],
  it: [
    { name: "requests", path: "/it/requests", expectText: "Court Entrance camera keeps disconnecting" },
    { name: "nav-menu", path: "/it/requests", viewportOnly: true, open: openNavigation },
    { name: "enterprises", path: "/it/enterprises" },
    { name: "personnel", path: "/it/personnel" },
    { name: "system", path: "/it/system" },
    { name: "system-tab-email", path: "/it/system?tab=email" },
    { name: "system-tab-settings", path: "/it/system?tab=settings" },
    { name: "settings-security", path: "/it/settings/security" },
    { name: "settings-appearance", path: "/it/settings/appearance" },
    { name: "help", path: "/it/help" },
  ],
  staff: [
    { name: "reports", path: "/staff/reports", expectText: "Laguna Lakeside Resort" },
    { name: "nav-menu", path: "/staff/reports", viewportOnly: true, open: openNavigation },
    { name: "consolidated-reports", path: "/staff/consolidated-reports", expectText: "October 2026" },
    { name: "notifications", path: "/staff/notifications", expectText: "Sampaguita Gardens submitted RPT-2026-11-008" },
    { name: "settings-profile", path: "/staff/settings/profile" },
  ],
};

/** Mocks the session and every API call, then opens the screen. */
async function openScreen(page: Page, role: Role, theme: Theme, screen: Screen, viewport: Viewport) {
  if (screen.dashboard) {
    await configureAdminMapSession(page, {
      theme,
      viewport: { width: viewport.width, height: viewport.height },
      enterprises: mapEnterprises,
      insights: visitorInsightsFor,
      extraRoutes: (target) => routeMobileApi(target, "admin"),
    });
    return;
  }
  const sessionRole: PortalRole = role === "public" ? "staff" : role;
  await routeMobileApi(page, sessionRole);
  await mockPortalSession(page, usersByRole[sessionRole], { theme, signedIn: role !== "public" });
  await page.route("**/auth/account-activation/validate", (route) => route.fulfill(json({ displayName: "Grace Bautista", role: "staff", expiresAt: "2026-12-12T10:00:00+08:00" })));
  await page.goto(screen.path);
}

/** Waits for the page's data, fonts and motion to finish. A page that never stops moving is shot anyway. */
async function settle(page: Page, screen: Screen) {
  await expect(page.getByRole("heading").first()).toBeVisible({ timeout: 20_000 });
  if (screen.expectText) await expect(page.getByText(screen.expectText).first()).toBeVisible({ timeout: 15_000 });
  await page.waitForLoadState("networkidle", { timeout: 8_000 }).catch(() => undefined);
  // Placeholders on screen; a hidden tab may keep its own until it opens.
  await expect(page.locator(".tanaw-skeleton:visible")).toHaveCount(0, { timeout: 15_000 });
  // Toasts time out by the clock, which is fixed, so "Login successful" would stay over the title.
  for (const dismiss of await page.getByRole("button", { name: "Dismiss notification" }).all()) await dismiss.click().catch(() => undefined);
  await expect(page.getByRole("button", { name: "Dismiss notification" }))
    .toHaveCount(0, { timeout: 5_000 })
    .catch(() => undefined);
  await page.evaluate(() => document.fonts.ready.then(() => undefined));
  await waitForStillPage(page).catch(() => console.warn(`[mobile-capture] ${page.url()} kept animating; shot as it stood`));
}

async function capture(browser: Browser, baseURL: string, viewport: Viewport, role: Role, screen: Screen, failures: string[]) {
  const file = `m-${viewport.width}-${viewport.theme}-${role}-${screen.name}`;
  const context = await browser.newContext({
    baseURL,
    viewport: { width: viewport.width, height: viewport.height },
    screen: { width: viewport.width, height: viewport.height },
    deviceScaleFactor: scale,
    isMobile: true,
    hasTouch: true,
    colorScheme: viewport.theme,
    reducedMotion: "reduce",
    timezoneId: "Asia/Manila",
  });
  const page = await context.newPage();
  page.setDefaultTimeout(20_000);
  page.setDefaultNavigationTimeout(30_000);
  try {
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.clock.setFixedTime(NOW);
    // Map tiles answer locally, so no capture waits on the network.
    await page.route(/https:\/\/[abcd]\.basemaps\.cartocdn\.com\/.*/, (route) => route.fulfill({ status: 200, contentType: "image/png", body: transparentPng }));
    await openScreen(page, role, viewport.theme, screen, viewport);
    const expected = new URL(screen.path, baseURL).pathname;
    await expect.poll(() => new URL(page.url()).pathname, { message: `${file} should stay on ${expected}` }).toBe(expected);
    await settle(page, screen);
    if (screen.open) {
      await screen.open(page);
      await waitForStillPage(page).catch(() => undefined);
    }
    const size = await page.evaluate(() => ({ width: document.documentElement.scrollWidth, height: document.documentElement.scrollHeight }));
    const overflow = size.width > viewport.width ? ` (scrolls sideways: ${size.width}px wide)` : "";
    if (!screen.viewportOnly) await page.screenshot({ path: path.join(folder!, `${file}.png`), fullPage: true, animations: "disabled" });
    if (screen.viewportOnly || screen.alsoViewport) await page.screenshot({ path: path.join(folder!, `${file}${screen.viewportOnly ? "" : "-viewport"}.png`), animations: "disabled" });
    console.log(`[mobile-capture] ${file} ${size.width}x${size.height}${overflow}`);
  } catch (error) {
    const reason = (error instanceof Error ? error.message : String(error)).replace(ANSI_COLOURS, "").split("\n")[0];
    failures.push(`${file}: ${reason}`);
    console.warn(`[mobile-capture] FAILED ${file}: ${reason}`);
    appendFileSync(path.join(folder!, "capture-failures.log"), `${new Date().toISOString()} ${file} (${page.url()}): ${reason}\n`);
    await page.screenshot({ path: path.join(folder!, `_failed-${file}.png`) }).catch(() => undefined);
  } finally {
    await context.close();
  }
}

test.describe.configure({ mode: "parallel", timeout: 15 * 60_000 });

for (const viewport of viewports) {
  for (const role of Object.keys(screens) as Role[]) {
    test(`captures ${role} screens at ${viewport.width}x${viewport.height} in ${viewport.theme} mode`, { tag: "@design-capture" }, async ({ browser, baseURL }) => {
      test.skip(!folder, "Set TANAW_DESIGN_CAPTURE to the folder for the screenshots.");
      mkdirSync(folder!, { recursive: true });
      const failures: string[] = [];
      for (const screen of screens[role]) {
        if (screen.phoneOnly && viewport.width !== 390) continue;
        await capture(browser, baseURL!, viewport, role, screen, failures);
      }
      // Every screen was tried; report the ones that failed without hiding the rest.
      expect.soft(failures, "screens that could not be captured").toEqual([]);
    });
  }
}
