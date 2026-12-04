// Requests in the Admin's General Settings: five requests a page, open first and newest first until a
// column is chosen, sorting across the whole filtered list, and a link to one request showing its page.
import { expect, test, type Locator, type Page, type Route } from "@playwright/test";
import { json, mockPortalSession, portalUser } from "./support/session";

const base = {
  enterpriseId: null,
  enterpriseName: null,
  requesterName: "Maria Santos",
  requesterEmail: null,
  description: "Details of the request.",
  affectedArea: null,
  camera: null,
  attachments: [],
  accountChange: null,
  closedAt: null,
  handledBy: null,
  handledAt: null,
  seenByIt: false,
  unread: false,
  updated: false,
};

function request(id: string, code: string, title: string, overrides: Record<string, unknown>) {
  return { ...base, id, code, title, group: "Other", status: "In Progress", createdAt: "2026-11-20T05:00:00Z", updatedAt: "2026-11-20T05:00:00Z", ...overrides };
}

// Four open and three closed requests, sent Nov 17 to 23.
const requests = [
  request("r1", "REQ-000101", "Entrance camera is offline", { group: "Desktop app or camera problem", enterpriseId: "ENT-001", enterpriseName: "San Pedro Plaza", createdAt: "2026-11-23T05:00:00Z" }),
  request("r2", "REQ-000102", "Forgot the desktop password", { group: "Sign-in help", status: "Resolved", requesterName: "Joy Villanueva", requesterEmail: "joy@example.test", createdAt: "2026-11-22T05:00:00Z" }),
  request("r3", "REQ-000103", "Change of contact number", { group: "Account change", enterpriseId: "ENT-002", enterpriseName: "Laguna Lakeside Resort", createdAt: "2026-11-21T05:00:00Z" }),
  request("r4", "REQ-000104", "Report total looks low", { group: "Report problem", status: "Resolved", enterpriseId: "ENT-003", enterpriseName: "Cuyab Heritage Museum", createdAt: "2026-11-20T05:00:00Z" }),
  request("r5", "REQ-000105", "Map pin is in the wrong place", { enterpriseId: "ENT-004", enterpriseName: "Almeda Hall", createdAt: "2026-11-19T05:00:00Z" }),
  request("r6", "REQ-000106", "Second camera not counting", { group: "Desktop app or camera problem", enterpriseId: "ENT-005", enterpriseName: "Bagong Silang Park", createdAt: "2026-11-18T05:00:00Z" }),
  request("r7", "REQ-000107", "Change of manager", { group: "Account change", status: "Approved", enterpriseId: "ENT-006", enterpriseName: "City Plaza Shops", createdAt: "2026-11-17T05:00:00Z" }),
];

async function openRequestSettings(page: Page, path = "/admin/settings/support") {
  await page.setViewportSize({ width: 1600, height: 1000 });
  await page.emulateMedia({ reducedMotion: "reduce" });
  await mockPortalSession(page, portalUser("admin"));
  await page.route("**/operational/**", (route) => route.fulfill(json([])));
  await page.route("**/activity-logs", (route) => route.fulfill(json([])));
  await page.route("**/auth/system-settings", (route) => route.fulfill(json({ values: {} })));
  await page.route(/\/operational\/requests\/[^/]+$/, (route: Route) => {
    const id = new URL(route.request().url()).pathname.split("/").pop() ?? "";
    const found = requests.find((item) => item.id === id);
    return route.fulfill(found ? json({ ...found, messages: [] }) : json({ detail: "Request not found." }, 404));
  });
  await page.route("**/operational/requests", (route) => route.fulfill(json(requests)));
  await page.goto(path);
  return page.locator("table.support-tickets__table");
}

async function expectCodes(table: Locator, codes: readonly string[]) {
  const rows = table.locator("tbody tr");
  await expect(rows).toHaveCount(codes.length);
  for (const [index, code] of codes.entries()) await expect(rows.nth(index)).toContainText(code);
}

test("Requests in Settings show five a page and sort the whole filtered list", async ({ page }) => {
  const table = await openRequestSettings(page);
  const pager = page.getByRole("navigation", { name: "Request pages" });
  const header = (name: string) => table.getByRole("columnheader", { name, exact: true });

  // Open first, then newest; no column is marked because none gives that order.
  await expectCodes(table, ["REQ-000101", "REQ-000103", "REQ-000105", "REQ-000106", "REQ-000102"]);
  for (const name of ["Reference", "From", "Request", "Group", "Status", "Sent"]) await expect(header(name)).not.toHaveAttribute("aria-sort");
  await expect(pager.getByRole("status")).toHaveText("Showing 1–5 of 7 requests, open first, then newest");
  await expect(pager.getByText("Page 1 of 2", { exact: true })).toBeVisible();

  await pager.getByRole("button", { name: "Next" }).click();
  await expectCodes(table, ["REQ-000104", "REQ-000107"]);
  await expect(pager.getByRole("status")).toHaveText("Showing 6–7 of 7 requests, open first, then newest");
  await expect(pager.getByRole("button", { name: "Page 2" })).toHaveAttribute("aria-current", "page");

  // Sent starts newest first, whatever the status, and goes back to the first page.
  await header("Sent").getByRole("button").click();
  await expect(header("Sent")).toHaveAttribute("aria-sort", "descending");
  await expectCodes(table, ["REQ-000101", "REQ-000102", "REQ-000103", "REQ-000104", "REQ-000105"]);
  await expect(pager.getByRole("status")).toHaveText("Showing 1–5 of 7 requests");
  await header("Sent").getByRole("button").click();
  await expect(header("Sent")).toHaveAttribute("aria-sort", "ascending");
  await expectCodes(table, ["REQ-000107", "REQ-000106", "REQ-000105", "REQ-000104", "REQ-000103"]);

  // Status runs from open to closed, the Status filter's order.
  await header("Status").getByRole("button").click();
  await expect(header("Status")).toHaveAttribute("aria-sort", "ascending");
  await expect(header("Sent")).not.toHaveAttribute("aria-sort");

  // A search starts again on the first page.
  await pager.getByRole("button", { name: "Page 2" }).click();
  await expect(pager.getByText("Page 2 of 2", { exact: true })).toBeVisible();
  await page.getByPlaceholder("Search reference, place, person, request or group").fill("camera");
  await expectCodes(table, ["REQ-000101", "REQ-000106"]);
  await expect(pager.getByRole("status")).toHaveText("Showing 2 requests");
  await expect(pager.getByText("Page 1 of 1", { exact: true })).toBeVisible();

  // No match: the empty state, without page controls.
  await page.getByPlaceholder("Search reference, place, person, request or group").fill("no such request");
  await expect(table.getByText("No requests", { exact: true })).toBeVisible();
  await expect(pager).toHaveCount(0);
});

test("A link to a request on a later page shows that page", async ({ page }) => {
  const table = await openRequestSettings(page, "/admin/settings/support?request=r7");
  const dialog = page.getByRole("dialog", { name: "Change of manager" });
  await expect(dialog).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();
  await expect(page).not.toHaveURL(/request=/);
  await expectCodes(table, ["REQ-000104", "REQ-000107"]);
  await expect(page.getByRole("navigation", { name: "Request pages" }).getByText("Page 2 of 2", { exact: true })).toBeVisible();
});
