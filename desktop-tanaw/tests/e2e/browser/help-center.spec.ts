import { expect, test, type Page } from "@playwright/test";
import { mlResponse, mockMlRequest } from "./support/preload";

const user = {
  id: "enterprise-help-user",
  name: "Help Enterprise",
  displayName: "Help Enterprise",
  email: "help@example.test",
  role: "enterprise",
  title: "Enterprise Account",
  enterpriseId: "help@tanaw.sanpedro",
  enterpriseName: "Help Enterprise",
  buildingCapacity: 100,
};

async function mockEnterprise(page: Page) {
  await page.addInitScript(
    (session) => {
      window.localStorage.setItem("tanaw-auth-session-remember", "true");
      window.tanawAuthSession = { load: async () => session, save: async () => true, clear: async () => undefined };
    },
    { token: "help-token", user },
  );
  await page.route("**/auth/session", (route) => route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ token: "help-token", user }) }));
  await page.route("**/auth/me", (route) => route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(user) }));
  await page.route("**/auth/preferences", (route) => route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ theme: "light", textSize: "default" }) }));
  await page.route("**/auth/system-settings", (route) => route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ values: {} }) }));
  await page.route("**/operational/notifications", (route) => route.fulfill({ status: 200, contentType: "application/json", body: "[]" }));
  await mockMlRequest(page, "*", () => mlResponse({ status: 503, body: JSON.stringify({ detail: "Unavailable in help test" }) }));
}

test("searches Enterprise guidance, opens related articles, and links to Requests", async ({ page }) => {
  await mockEnterprise(page);
  await page.goto("/#/enterprise/help");
  const search = page.getByRole("searchbox", { name: "Search help articles" });
  await search.fill("secure credential store");
  await expect(page.getByRole("button", { name: /Add a camera/ }).first()).toBeVisible();
  await search.fill("camera not connecting");
  await page
    .getByRole("button", { name: /A camera will not connect/ })
    .first()
    .click();
  await expect(page).toHaveURL(/article=camera-not-connecting/);
  await expect(page.getByRole("heading", { name: "What to check" })).toBeVisible();
  await page.getByRole("button", { name: "Open Requests" }).click();
  await expect(page).toHaveURL(/#\/enterprise\/settings\/support$/);
  await page.getByRole("button", { name: "Back from General Settings" }).click();
  await expect(page).toHaveURL(/#\/enterprise\/help\?article=camera-not-connecting$/);
});

test("returns from an article to the same search, and opens older article links", async ({ page }) => {
  await mockEnterprise(page);
  await page.goto("/#/enterprise/help");
  const search = page.getByRole("searchbox", { name: "Search help articles" });
  await search.fill("due date");
  await expect(page).toHaveURL(/q=due/);
  await page
    .getByRole("button", { name: /Report statuses and due dates/ })
    .first()
    .click();
  await expect(page.getByRole("heading", { level: 1, name: "Report statuses and due dates" })).toBeVisible();
  await page.getByRole("button", { name: "Back to Help Center" }).click();
  await expect(search).toHaveValue("due date");
  await page.goto("/#/enterprise/help?article=camera-troubleshooting");
  await expect(page.getByRole("heading", { level: 1, name: "A camera will not connect" })).toBeVisible();
});

test("browses from the home to a topic and an article, and back by the trail", async ({ page }) => {
  await mockEnterprise(page);
  await page.goto("/#/enterprise/help");
  // The home: Start here, each topic once with its line, the questions asked most; no topic rail yet.
  await expect(page.getByRole("heading", { name: "Start here" })).toBeVisible();
  await expect(page.getByRole("navigation", { name: "Topics" })).toHaveCount(0);
  // The topic index on the home; the topbar has its own Camera Setup button.
  await page.getByRole("region", { name: "Browse by topic" }).getByRole("button", { name: /^Camera Setup/ }).click();
  await expect(page).toHaveURL(/#\/enterprise\/help\?topic=camera-setup$/);
  await expect(page.getByRole("heading", { level: 2, name: "Camera Setup" })).toBeVisible();
  const topics = page.getByRole("navigation", { name: "Topics" });
  await expect(topics.getByRole("button", { name: /^Camera Setup/ })).toHaveAttribute("aria-current", "page");
  await topics.getByRole("button", { name: /^Frequently asked questions/ }).click();
  await expect(page).toHaveURL(/topic=questions$/);
  await page.goBack();
  await expect(page).toHaveURL(/topic=camera-setup$/);
  await page.getByRole("navigation", { name: "Breadcrumb" }).getByRole("button", { name: "Help Center" }).click();
  await expect(page).toHaveURL(/#\/enterprise\/help$/);

  await page.goto("/#/enterprise/help?article=camera-not-counting");
  const outline = page.getByRole("navigation", { name: "On this page" });
  await expect(outline.getByRole("button").first()).toHaveAttribute("aria-current", "location");
  // At the foot of the article the last section is marked, however short it is.
  await page.locator(".enterprise-page-scroller").evaluate((scroller) => scroller.scrollTo({ top: scroller.scrollHeight }));
  await expect(outline.getByRole("button").last()).toHaveAttribute("aria-current", "location");
  const pager = page.getByRole("navigation", { name: "More in Troubleshooting" });
  await pager.getByRole("button", { name: "All guides in Troubleshooting" }).click();
  await expect(page).toHaveURL(/topic=troubleshooting$/);
});
