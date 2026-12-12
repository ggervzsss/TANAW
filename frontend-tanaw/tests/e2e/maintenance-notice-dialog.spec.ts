import { expect, test, type Page } from "@playwright/test";
import { json, mockPortalSession, portalUser, type PortalRole } from "./support/session";

/*
 * The maintenance dialog: once after each sign-in to the Admin, Staff and IT portals while IT has a
 * notice on, beside the notice under the top bar, which closing the dialog leaves in place.
 */

// 4:30 PM in Manila, half an hour into the window below.
const NOW = new Date("2026-12-10T08:30:00Z");
const MESSAGE = "TANAW is being updated. Reports you save now are kept.";
const underWay = {
  "maintenance.noticeEnabled": true,
  "maintenance.noticeMessage": MESSAGE,
  "maintenance.startsAt": "2026-12-10T16:00:00+08:00",
  "maintenance.endsAt": "2026-12-10T18:00:00+08:00",
};

const portals: ReadonlyArray<{ role: PortalRole; landing: RegExp; link: string; next: RegExp }> = [
  { role: "admin", landing: /\/admin\/dashboard$/, link: "Reports", next: /\/admin\/reports$/ },
  { role: "staff", landing: /\/staff\/reports$/, link: "Consolidated Reports", next: /\/staff\/consolidated-reports$/ },
  { role: "it", landing: /\/it\/requests$/, link: "LGU Personnel", next: /\/it\/personnel$/ },
];

/**
 * Fixes `Date` at NOW for the page without Playwright's clock. The page clock also fakes
 * `performance.now()` and carries it across reloads, while the animation timeline restarts on each
 * load, so Motion would schedule every dialog animation seconds into the future after a reload and
 * a closed dialog would linger. Only the dates matter here.
 */
async function fixDate(page: Page) {
  await page.addInitScript((fixed) => {
    const RealDate = Date;
    class FixedDate extends RealDate {
      constructor(...args: unknown[]) {
        super(...((args.length ? args : [fixed]) as [number]));
      }
      static override now() {
        return fixed;
      }
    }
    globalThis.Date = FixedDate as DateConstructor;
  }, NOW.getTime());
}

async function preparePortal(page: Page, role: PortalRole, values: Record<string, unknown>, options: { signedIn?: boolean } = {}) {
  await fixDate(page);
  await mockPortalSession(page, portalUser(role), { signedIn: options.signedIn ?? false });
  await page.route("**/auth/logout", (route) => route.fulfill(json({ status: "ok" })));
  await page.route("**/auth/system-notice", (route) => route.fulfill(json({ message: null, startsAt: null, endsAt: null })));
  await page.route("**/auth/system-settings", (route) => route.fulfill(json({ updatedAt: null, updatedBy: null, values })));
  await page.route("**/operational/notifications", (route) => route.fulfill(json([])));
}

async function signIn(page: Page, role: PortalRole) {
  if (!page.url().endsWith("/login")) await page.goto("/login");
  await page.getByLabel("Email", { exact: true }).fill(portalUser(role).email);
  await page.getByLabel("Password", { exact: true }).fill("Valid login passphrase 2026");
  await page.getByRole("button", { name: "Sign in" }).click();
}

const maintenanceDialog = (page: Page) => page.getByRole("dialog", { name: /maintenance/i });
const banner = (page: Page) => page.locator("[data-maintenance-notice]");

for (const portal of portals) {
  test(`${portal.role} portal shows the maintenance notice once after sign-in and keeps the banner`, async ({ page }) => {
    await preparePortal(page, portal.role, underWay);
    await signIn(page, portal.role);
    await expect(page).toHaveURL(portal.landing);

    const dialog = maintenanceDialog(page);
    await expect(dialog).toBeVisible();
    await expect(dialog.getByRole("heading", { name: "Maintenance under way" })).toBeVisible();
    await expect(dialog.locator("[data-maintenance-message]")).toHaveText(MESSAGE);
    await expect(dialog.getByRole("definition")).toHaveText(["Under way", "Dec 10, 2026, 4:00 PM", "Dec 10, 2026, 6:00 PM"]);
    await expect(dialog).toContainText("Philippine Standard Time");
    await expect(banner(page)).toContainText(MESSAGE);

    await dialog.getByRole("button", { name: "Close the maintenance notice" }).click();
    await expect(dialog).toBeHidden();
    await expect(banner(page)).toBeVisible();

    // Moving to another page and reloading keep it closed; the banner stays throughout.
    await page.getByRole("link", { name: portal.link, exact: true }).first().click();
    await expect(page).toHaveURL(portal.next);
    await expect(banner(page)).toBeVisible();
    await expect(maintenanceDialog(page)).toHaveCount(0);

    await page.reload();
    await expect(banner(page)).toBeVisible();
    await expect(maintenanceDialog(page)).toHaveCount(0);
  });
}

test("shows the maintenance notice again on the next sign-in, and Got it or Escape close it", async ({ page }) => {
  await preparePortal(page, "admin", underWay);
  await signIn(page, "admin");
  await expect(maintenanceDialog(page)).toBeVisible();
  await maintenanceDialog(page).getByRole("button", { name: "Got it" }).click();
  await expect(maintenanceDialog(page)).toBeHidden();

  await page.getByRole("button", { name: /^Open account menu/ }).click();
  await page.getByRole("button", { name: "Sign Out", exact: true }).click();
  await expect(page).toHaveURL(/\/login$/);

  await signIn(page, "admin");
  await expect(page).toHaveURL(/\/admin\/dashboard$/);
  await expect(maintenanceDialog(page)).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(maintenanceDialog(page)).toBeHidden();
  await expect(banner(page)).toBeVisible();
});

test("names a maintenance window that has not started yet as scheduled", async ({ page }) => {
  await preparePortal(page, "staff", { ...underWay, "maintenance.startsAt": "2026-12-10T22:00:00+08:00", "maintenance.endsAt": "2026-12-11T01:30:00+08:00" });
  await signIn(page, "staff");
  const dialog = maintenanceDialog(page);
  await expect(dialog.getByRole("heading", { name: "Scheduled maintenance" })).toBeVisible();
  await expect(dialog.getByRole("definition")).toHaveText(["Scheduled", "Dec 10, 2026, 10:00 PM", "Dec 11, 2026, 1:30 AM"]);
});

test("reads an open-ended notice as starting now with no end time", async ({ page }) => {
  await preparePortal(page, "it", { "maintenance.noticeEnabled": true, "maintenance.noticeMessage": MESSAGE });
  await signIn(page, "it");
  await expect(maintenanceDialog(page).getByRole("definition")).toHaveText(["Under way", "Now", "No end time"]);
});

test("does not open the maintenance dialog for a restored session", async ({ page }) => {
  await preparePortal(page, "admin", underWay, { signedIn: true });
  await page.goto("/admin/dashboard");
  await expect(banner(page)).toBeVisible();
  await expect(maintenanceDialog(page)).toHaveCount(0);
});

/** Signs in and waits until the portal has read the system settings and drawn the result. */
async function signInAndReadSettings(page: Page, role: PortalRole) {
  const settingsRead = page.waitForResponse("**/auth/system-settings");
  await signIn(page, role);
  await settingsRead;
  await expect(page.locator("[data-portal-role-label]")).toBeVisible();
  await page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))));
}

test("does not open the maintenance dialog when the notice is off or over", async ({ page }) => {
  let values: Record<string, unknown> = { ...underWay, "maintenance.noticeEnabled": false };
  await preparePortal(page, "staff", {});
  await page.route("**/auth/system-settings", (route) => route.fulfill(json({ updatedAt: null, updatedBy: null, values })));

  await signInAndReadSettings(page, "staff");
  await expect(maintenanceDialog(page)).toHaveCount(0);
  await expect(banner(page)).toHaveCount(0);

  values = { ...underWay, "maintenance.endsAt": "2026-12-10T16:15:00+08:00" };
  await page.getByRole("button", { name: /^Open account menu/ }).click();
  await page.getByRole("button", { name: "Sign Out", exact: true }).click();
  await expect(page).toHaveURL(/\/login$/);
  await signInAndReadSettings(page, "staff");
  await expect(maintenanceDialog(page)).toHaveCount(0);
  await expect(banner(page)).toHaveCount(0);
});
