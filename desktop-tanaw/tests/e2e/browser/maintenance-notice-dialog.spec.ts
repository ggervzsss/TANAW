import { expect, test, type Page } from "@playwright/test";
import { mlResponse, mockMlRequest } from "./support/preload";
import { defaultEnterpriseUser, json, signIn } from "./support/session";

/*
 * The maintenance dialog: once when the app opens with a saved session, and once after each sign-in,
 * while the City's IT has a notice on. It sits beside the notice under the top bar, which closing the
 * dialog leaves in place, and a window reload is not a new launch.
 */

// 4:30 PM in Manila, half an hour into the window below.
const NOW = new Date("2026-12-10T08:30:00Z");
const MESSAGE = "TANAW is being updated. Counts keep running on this computer.";
const underWay = {
  "maintenance.noticeEnabled": true,
  "maintenance.noticeMessage": MESSAGE,
  "maintenance.startsAt": "2026-12-10T16:00:00+08:00",
  "maintenance.endsAt": "2026-12-10T18:00:00+08:00",
};

type SettingValues = Record<string, unknown>;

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

/** Answers the system settings with `values`, or with what the function returns at the time. */
async function mockSystemSettings(page: Page, values: SettingValues | (() => SettingValues)) {
  await fixDate(page);
  await page.route("**/auth/system-notice", (route) => route.fulfill(json({ message: null, startsAt: null, endsAt: null })));
  await page.route("**/auth/system-settings", (route) => route.fulfill(json({ values: typeof values === "function" ? values() : values })));
}

/** Opens the app the way a launch does: a remembered session restored from this computer. */
async function launchWithSavedSession(page: Page, values: SettingValues | (() => SettingValues)) {
  const user = defaultEnterpriseUser;
  const token = "enterprise-maintenance-token";
  await mockSystemSettings(page, values);
  await page.addInitScript(
    (session) => {
      window.localStorage.setItem("tanaw-auth-session-remember", "true");
      window.tanawAuthSession = { load: async () => session, save: async () => true, clear: async () => undefined };
    },
    { token, user },
  );
  await page.route("**/auth/session", (route) => route.fulfill(json({ token, user })));
  await page.route("**/auth/me", (route) => route.fulfill(json(user)));
  await page.route("**/auth/logout", (route) => route.fulfill(json({ status: "ok" })));
  await page.route("**/operational/notifications", (route) => route.fulfill(json([])));
  await mockMlRequest(page, "*", (request) => {
    if (new URL(request.url).pathname === "/context/enterprise") {
      return mlResponse({ status: 200, body: JSON.stringify({ enterprise_id: user.enterpriseId, enterprise_name: user.enterpriseName }) });
    }
    return mlResponse({ status: 503, body: JSON.stringify({ detail: "ML service unavailable in renderer acceptance test" }) });
  });
  await page.goto("/#/enterprise/dashboard");
}

const maintenanceDialog = (page: Page) => page.getByRole("dialog", { name: /maintenance/i });
const banner = (page: Page) => page.locator("[data-maintenance-notice]");

test("shows the maintenance notice once per launch and keeps the banner", async ({ page }) => {
  await launchWithSavedSession(page, underWay);

  const dialog = maintenanceDialog(page);
  await expect(dialog).toBeVisible();
  await expect(dialog.getByRole("heading", { name: "Maintenance under way" })).toBeVisible();
  await expect(dialog.locator("[data-maintenance-message]")).toHaveText(MESSAGE);
  await expect(dialog.getByRole("definition")).toHaveText(["Under way", /^Dec 10, 2026, 4:00\sPM$/, /^Dec 10, 2026, 6:00\sPM$/]);
  await expect(dialog).toContainText("Philippine Standard Time");
  await expect(banner(page)).toContainText(MESSAGE);

  await dialog.getByRole("button", { name: "Close the maintenance notice" }).click();
  await expect(dialog).toBeHidden();
  await expect(banner(page)).toBeVisible();

  // Moving between pages and reloading the window keep it closed; the banner stays throughout.
  await page.getByRole("button", { name: "Reports", exact: true }).click();
  await expect(page).toHaveURL(/#\/enterprise\/reports$/);
  await expect(banner(page)).toBeVisible();
  await expect(maintenanceDialog(page)).toHaveCount(0);

  await page.reload();
  await expect(banner(page)).toBeVisible();
  await expect(page.getByRole("button", { name: "Open account menu" })).toBeVisible();
  await expect(maintenanceDialog(page)).toHaveCount(0);

  // A new launch (a fresh window session) shows it again.
  await page.evaluate(() => window.sessionStorage.clear());
  await page.reload();
  await expect(maintenanceDialog(page)).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(maintenanceDialog(page)).toBeHidden();
  await expect(banner(page)).toBeVisible();
});

test("shows the maintenance notice after each sign-in", async ({ page }) => {
  await mockSystemSettings(page, underWay);
  await page.route("**/auth/logout", (route) => route.fulfill(json({ status: "ok" })));
  await signIn(page);
  await expect(maintenanceDialog(page)).toBeVisible();
  await maintenanceDialog(page).getByRole("button", { name: "Got it" }).click();
  await expect(maintenanceDialog(page)).toBeHidden();
  await expect(banner(page)).toBeVisible();

  await page.getByRole("button", { name: "Open account menu" }).click();
  await page.getByRole("button", { name: "Sign Out", exact: true }).click();
  await expect(page).toHaveURL(/#\/login$/);
  await page.getByPlaceholder("Enter username or registered email").fill(defaultEnterpriseUser.email);
  await page.getByPlaceholder("Enter your password").fill("Enterprise interaction password 2026");
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page).toHaveURL(/#\/enterprise\/dashboard$/);
  await expect(maintenanceDialog(page)).toBeVisible();
});

test("names a window that has not started as scheduled, and an open one as starting now", async ({ page }) => {
  let values: SettingValues = { ...underWay, "maintenance.startsAt": "2026-12-10T22:00:00+08:00", "maintenance.endsAt": "2026-12-11T01:30:00+08:00" };
  await launchWithSavedSession(page, () => values);
  const dialog = maintenanceDialog(page);
  await expect(dialog.getByRole("heading", { name: "Scheduled maintenance" })).toBeVisible();
  await expect(dialog.getByRole("definition")).toHaveText(["Scheduled", /^Dec 10, 2026, 10:00\sPM$/, /^Dec 11, 2026, 1:30\sAM$/]);

  // A new launch (a fresh window session) reads the notice IT has on by then.
  values = { "maintenance.noticeEnabled": true, "maintenance.noticeMessage": MESSAGE };
  await page.evaluate(() => window.sessionStorage.clear());
  await page.reload();
  await expect(maintenanceDialog(page).getByRole("definition")).toHaveText(["Under way", "Now", "No end time"]);
});

test("does not open the maintenance dialog when the notice is off or over", async ({ page }) => {
  const settingsRead = page.waitForResponse("**/auth/system-settings");
  await launchWithSavedSession(page, { ...underWay, "maintenance.endsAt": "2026-12-10T16:15:00+08:00" });
  await settingsRead;
  await expect(page.getByRole("button", { name: "Open account menu" })).toBeVisible();
  await page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))));
  await expect(maintenanceDialog(page)).toHaveCount(0);
  await expect(banner(page)).toHaveCount(0);
});
