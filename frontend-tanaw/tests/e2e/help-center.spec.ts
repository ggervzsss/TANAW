import { expect, test, type Page } from "@playwright/test";

function userFor(role: "admin" | "staff" | "it") {
  return {
    id: `${role}-help-user`,
    email: `${role}-help@example.test`,
    displayName: `${role} Help User`,
    role,
    title: "TANAW Account",
    phone: null,
    firstName: "Help",
    lastName: "User",
    enterpriseId: null,
    enterpriseName: null,
    category: null,
    managerName: null,
    barangay: null,
    address: null,
    buildingCapacity: 100,
    displayImageDataUrl: null,
  };
}

async function mockPortal(page: Page, role: "admin" | "staff" | "it") {
  const user = userFor(role);
  await page.route("**/auth/session", (route) => route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ token: `${role}-token`, user }) }));
  await page.route("**/auth/me", (route) => route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(user) }));
  await page.route("**/auth/preferences", (route) =>
    route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ theme: "light", textSize: "default" }) }),
  );
  await page.route("**/auth/system-settings", (route) => route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ values: {} }) }));
  await page.route("**/operational/alerts", (route) => route.fulfill({ status: 200, contentType: "application/json", body: "[]" }));
  await page.route("**/operational/notifications", (route) => route.fulfill({ status: 200, contentType: "application/json", body: "[]" }));
}

test("filters Staff guidance and supports title, keyword, content, empty, article, and related flows", async ({ page }) => {
  await mockPortal(page, "staff");
  await page.goto("/staff/help");
  await expect(page.getByRole("heading", { name: "Help Center" })).toBeVisible();
  // The home leads with Start here, then each topic once, then the questions asked most.
  await expect(page.getByRole("list", { name: "Start here" }).getByText("Review submissions for a reporting period")).toBeVisible();
  await expect(page.getByRole("heading", { name: "Browse by topic" })).toBeVisible();
  await expect(page.getByRole("link", { name: /^Report management/ })).toContainText(/\d+ guides/);
  await expect(page.getByRole("navigation", { name: "Topics" })).toHaveCount(0);
  await expect(page.getByText("Navigate enterprises on the city map")).toHaveCount(0);

  const search = page.getByRole("searchbox", { name: "Search help articles" });
  // Questions that answer the search link the same guide, so look for it among the matching guides.
  const matchingGuides = page.getByRole("region", { name: "Matching guides" });
  await search.focus();
  await search.fill("DOT reports");
  await expect(matchingGuides.getByText("Generate and download DOT reports")).toBeVisible();
  // Results are grouped under their topics.
  await expect(matchingGuides.getByRole("heading", { name: "Report management", level: 3 })).toBeVisible();
  await search.fill("VAR 3M");
  await expect(matchingGuides.getByText("Generate and download DOT reports")).toBeVisible();
  await search.fill("finalize it");
  await expect(matchingGuides.getByText("Generate and download DOT reports")).toBeVisible();
  await search.fill("quantum pineapple");
  await expect(page.getByText("No help articles found")).toBeVisible();
  await expect(page.getByRole("region", { name: "Common problems" }).getByRole("link").first()).toBeVisible();
  await page.getByRole("button", { name: "Clear help search" }).click();

  await page.getByRole("list", { name: "Start here" }).getByText("Review submissions for a reporting period").click();
  await expect(page).toHaveURL(/\/staff\/help\/staff-submit-reports$/);
  await expect(page.getByRole("heading", { name: "Review submissions", exact: true })).toBeVisible();
  // The topic's guides beside the article and its previous and next links name guides too; follow the related one.
  await page.getByRole("region", { name: "Related guides" }).getByRole("link", { name: /Generate and download DOT reports/ }).click();
  await expect(page).toHaveURL(/\/staff\/help\/staff-final-reports$/);
  await page.goBack();
  await expect(page).toHaveURL(/\/staff\/help\/staff-submit-reports$/);
  // The foot of an article leads on through its topic, and back to the whole topic.
  const pager = page.getByRole("navigation", { name: "More in Report management" });
  await expect(pager.getByRole("link", { name: /^Next/ })).toBeVisible();
  await pager.getByRole("link", { name: "All guides in Report management" }).click();
  await expect(page).toHaveURL(/\/staff\/help\?topic=report-management$/);
  await expect(page.getByRole("heading", { name: "Report management", level: 2 })).toBeVisible();
});

test("offers the Requests path from Admin help", async ({ page }) => {
  await mockPortal(page, "admin");
  await page.goto("/admin/help/admin-operations-center");
  await expect(page.getByRole("heading", { name: "Follow up a request in Requests" })).toBeVisible();
  await page.getByRole("region", { name: "Still stuck?" }).getByRole("link", { name: "Open Requests" }).click();
  await expect(page).toHaveURL(/\/admin\/requests$/);
  await page.goBack();
  await expect(page).toHaveURL(/\/admin\/help\/admin-operations-center$/);
});

test("browses Admin topics, opens a question from the keyboard and highlights search matches", async ({ page }) => {
  await mockPortal(page, "admin");
  await page.goto("/admin/help");
  await expect(page.getByRole("heading", { name: "Start here" })).toBeVisible();
  await page.getByRole("link", { name: /^Troubleshooting/ }).click();
  await expect(page).toHaveURL(/\/admin\/help\?topic=troubleshooting$/);
  await expect(page.getByRole("heading", { name: "Troubleshooting", level: 2 })).toBeVisible();
  // A topic has a trail back and the other topics beside it.
  await expect(page.getByRole("navigation", { name: "Breadcrumb" })).toContainText("Help Center");
  await expect(page.getByRole("navigation", { name: "Topics" }).getByRole("link", { name: /^Troubleshooting/ })).toHaveAttribute("aria-current", "page");
  const question = page.getByRole("button", { name: "When does a place show as offline?" });
  await expect(question).toHaveAttribute("aria-expanded", "false");
  await question.press("Enter");
  await expect(question).toHaveAttribute("aria-expanded", "true");
  await expect(page.getByRole("region", { name: "When does a place show as offline?" })).toContainText("about 10 minutes");

  await page.getByRole("searchbox", { name: "Search help articles" }).fill("recovery code");
  await expect(page.getByRole("heading", { name: "Results for “recovery code”" })).toBeVisible();
  await expect(page.locator("mark.help-mark").first()).toBeVisible();
  await page
    .getByRole("link", { name: /Turn on two-step verification/ })
    .first()
    .click();
  await expect(page).toHaveURL(/\/admin\/help\/account-two-step$/);
  const outline = page.getByRole("navigation", { name: "On this page" });
  await expect(outline).toBeVisible();
  await expect(outline.getByRole("link").first()).toHaveAttribute("aria-current", "location");
  // At the foot of the article the last section is marked, however short it is.
  await page.evaluate(() => {
    const scroller = document.querySelector("[data-page-scroller]");
    scroller?.scrollTo({ top: scroller.scrollHeight });
    window.scrollTo({ top: document.documentElement.scrollHeight });
  });
  await expect(outline.getByRole("link").last()).toHaveAttribute("aria-current", "location");
  await page.goBack();
  await expect(page.getByRole("searchbox", { name: "Search help articles" })).toHaveValue("recovery code");
});
