import { expect, test, type Page } from "@playwright/test";
import type { components } from "../../src/contracts/generated/api";
import { json, mockEmptyCollections, mockPortalSession, portalUser, type PortalTheme } from "./support/session";

type Account = components["schemas"]["AccountSummary"];
type ChangeRequest = components["schemas"]["AccountProfileChangeRequest"];

const viewer = portalUser("it", { id: "it-e2e", displayName: "Ana Reyes", firstName: "Ana", lastName: "Reyes" });

function account(id: string, overrides: Partial<Account>): Account {
  return {
    id,
    email: `${id}@lgu.example.test`,
    phone: null,
    firstName: "Test",
    lastName: id,
    enterpriseName: null,
    category: null,
    managerName: null,
    barangay: null,
    address: null,
    latitude: null,
    longitude: null,
    locationUpdatedAt: null,
    enterpriseId: null,
    gatewayStatus: null,
    buildingCapacity: 0,
    displayName: `Test ${id}`,
    role: "staff",
    title: "LGU Staff",
    status: "active",
    isActivated: true,
    isProtectedDefault: false,
    hasDisplayImage: false,
    displayImageVersion: null,
    profileChangeRequests: [],
    createdAt: "2026-10-01T00:00:00Z",
    lastLoginAt: null,
    invitation: null,
    deactivatedAt: null,
    deactivatedByName: null,
    ...overrides,
  };
}

function emailChange(overrides: Partial<ChangeRequest>): ChangeRequest {
  return {
    type: "businessEmail",
    label: "Business email",
    requestedValue: "new@lgu.example.test",
    requestedAt: "2026-11-24T02:00:00Z",
    requestId: "change-1",
    status: "verified",
    isVerified: true,
    canApprove: true,
    expiresAt: null,
    requestedByName: null,
    requestedByAccountId: null,
    ...overrides,
  };
}

function seedAccounts(): Account[] {
  return [
    account("it-e2e", {
      displayName: "Ana Reyes",
      firstName: "Ana",
      lastName: "Reyes",
      email: "ana.reyes@lgu.example.test",
      role: "it",
      title: "IT Personnel",
      isProtectedDefault: true,
      lastLoginAt: "2026-11-26T01:00:00Z",
    }),
    account("carlo", {
      displayName: "Carlo Mendoza",
      firstName: "Carlo",
      lastName: "Mendoza",
      email: "c.mendoza@lgu.example.test",
      role: "it",
      title: "IT Personnel",
      lastLoginAt: "2026-11-25T07:38:00Z",
      profileChangeRequests: [emailChange({ requestedValue: "carlo.mendoza@lgu.example.test", requestedByAccountId: "carlo", requestedByName: "Carlo Mendoza" })],
    }),
    account("admin", {
      displayName: "Lea Admin",
      firstName: "Lea",
      lastName: "Admin",
      email: "lea.admin@lgu.example.test",
      role: "admin",
      title: "Admin",
      profileChangeRequests: [emailChange({ requestedValue: "lea@lgu.example.test", canApprove: false, requestedByAccountId: "it-e2e", requestedByName: "Ana Reyes" })],
    }),
    account("mark", { displayName: "Mark Dela Cruz", firstName: "Mark", lastName: "Dela Cruz", email: "mark.delacruz@lgu.example.test", role: "staff", lastLoginAt: "2026-11-24T08:47:00Z" }),
    account("grace", {
      displayName: "Grace Bautista",
      firstName: "Grace",
      lastName: "Bautista",
      email: "grace.bautista@lgu.example.test",
      isActivated: false,
      invitation: { sentAt: "2026-11-22T02:00:00Z", expiresAt: "2026-11-23T02:00:00Z", expired: true },
    }),
    account("paolo", {
      displayName: "Paolo Santos",
      firstName: "Paolo",
      lastName: "Santos",
      email: "paolo.santos@lgu.example.test",
      status: "inactive",
      lastLoginAt: "2026-10-30T02:00:00Z",
      deactivatedAt: "2026-10-31T03:00:00Z",
      deactivatedByName: "Carlo Mendoza",
    }),
  ];
}

type Calls = { method: string; url: string; body: unknown }[];

async function openPersonnel(page: Page, options: { theme?: PortalTheme; viewer?: typeof viewer } = {}) {
  const accounts = seedAccounts();
  const calls: Calls = [];
  const record = (route: Parameters<Parameters<Page["route"]>[1]>[0]) => {
    const request = route.request();
    calls.push({ method: request.method(), url: request.url(), body: request.postDataJSON() as unknown });
  };
  const find = (url: string) => accounts.find((item) => url.includes(`/accounts/${item.id}/`) || url.endsWith(`/accounts/lgu/${item.id}`));

  const signedIn = options.viewer ?? viewer;
  await mockPortalSession(page, signedIn, { theme: options.theme ?? "light" });
  await mockEmptyCollections(page, ["**/operational/notifications", "**/operational/alerts", "**/operational/requests", "**/activity-logs", "**/mail/deliveries*"]);
  await page.route("**/auth/system-settings", (route) => route.fulfill(json({ values: { "display.dateFormat": "MMM d, yyyy", "display.timeFormat": "12-hour" } })));
  await page.route("**/accounts/lgu", async (route) => {
    if (route.request().method() === "POST") {
      record(route);
      const body = route.request().postDataJSON() as { firstName: string; lastName: string; email: string; role: string };
      const created = account("new-person", {
        ...body,
        displayName: `${body.firstName} ${body.lastName}`,
        isActivated: false,
        invitation: { sentAt: "2026-11-26T02:00:00Z", expiresAt: "2026-11-27T02:00:00Z", expired: false },
      });
      accounts.push(created);
      return route.fulfill(json(created, 201));
    }
    return route.fulfill(json(accounts));
  });
  await page.route("**/accounts/lgu/*", (route) => {
    record(route);
    const target = find(route.request().url());
    if (!target) return route.fulfill(json({ detail: "Not found" }, 404));
    const body = route.request().postDataJSON() as { firstName: string; lastName: string; role: string };
    Object.assign(target, { firstName: body.firstName, lastName: body.lastName, role: body.role, displayName: `${body.firstName} ${body.lastName}` });
    return route.fulfill(json(target));
  });
  await page.route("**/accounts/*/status", (route) => {
    record(route);
    const target = find(route.request().url());
    if (!target) return route.fulfill(json({ detail: "Not found" }, 404));
    const { status } = route.request().postDataJSON() as { status: "active" | "inactive" };
    Object.assign(
      target,
      status === "inactive" ? { status, deactivatedAt: "2026-11-26T03:00:00Z", deactivatedByName: signedIn.displayName } : { status, deactivatedAt: null, deactivatedByName: null },
    );
    return route.fulfill(json(target));
  });
  await page.route("**/accounts/*/activation", (route) => {
    record(route);
    const target = find(route.request().url());
    if (!target) return route.fulfill(json({ detail: "Not found" }, 404));
    target.invitation = { sentAt: "2026-11-26T02:00:00Z", expiresAt: "2026-11-27T02:00:00Z", expired: false };
    return route.fulfill(json(target));
  });
  await page.route("**/accounts/*/email-change-request", (route) => {
    record(route);
    const target = find(route.request().url());
    if (!target) return route.fulfill(json({ detail: "Not found" }, 404));
    const { action } = route.request().postDataJSON() as { action: "approve" | "decline" };
    const request = target.profileChangeRequests?.find((item) => item.type === "businessEmail");
    if (action === "approve" && request) target.email = request.requestedValue;
    target.profileChangeRequests = [];
    return route.fulfill(json(target));
  });

  await page.goto("/it/personnel");
  await expect(page.getByRole("heading", { level: 1, name: "LGU Personnel" })).toBeVisible();
  return { accounts, calls };
}

const table = (page: Page) => page.getByRole("table");
const row = (page: Page, name: string) =>
  table(page)
    .getByRole("row")
    .filter({ has: page.getByRole("rowheader", { name: new RegExp(name) }) });
const pager = (page: Page) => page.getByRole("navigation", { name: "Personnel pages" });
const header = (page: Page, name: string) => table(page).getByRole("columnheader", { name, exact: true });
const approvalsButton = (page: Page) => page.getByRole("button", { name: /^Approvals, / });
const approvals = (page: Page) => page.getByRole("dialog", { name: "Sign-in email changes" });

test.describe("IT LGU Personnel", () => {
  test.use({ viewport: { width: 1440, height: 1000 } });

  test("lists people with their tags, access, last sign-in and lock notes", async ({ page }) => {
    await openPersonnel(page);

    await expect(row(page, "Ana Reyes")).toContainText("You · First IT account");
    await expect(row(page, "Ana Reyes")).toContainText("Protected");
    await expect(row(page, "Ana Reyes").getByRole("button", { name: /Edit|Deactivate/ })).toHaveCount(0);

    await expect(row(page, "Carlo Mendoza")).toContainText("Active");
    await expect(row(page, "Carlo Mendoza")).toContainText("Can sign in");
    await expect(row(page, "Carlo Mendoza")).toContainText("Nov 25, 2026, 3:38 PM");
    await expect(row(page, "Carlo Mendoza").getByRole("button", { name: "Deactivate Carlo Mendoza" })).toBeVisible();

    await expect(row(page, "Lea Admin")).toContainText("Last active Admin account");
    await expect(row(page, "Mark Dela Cruz").getByRole("button", { name: "Deactivate Mark Dela Cruz" })).toBeVisible();

    await expect(row(page, "Grace Bautista")).toContainText("Invitation sent");
    await expect(row(page, "Grace Bautista")).toContainText("Invitation expired");
    await expect(row(page, "Grace Bautista")).toContainText("Never");
    await expect(row(page, "Grace Bautista").getByRole("button", { name: /Send a new link/ })).toBeVisible();

    await expect(row(page, "Paolo Santos")).toHaveCount(0);
    const role = page.getByRole("combobox", { name: "Role" });
    const roles = page.getByRole("listbox", { name: "Role" });
    await expect(role).toContainText("All");
    await expect(role).toContainText("5");
    await role.click();
    await expect(roles.getByRole("option")).toHaveText([/^All\s*5$/, /^Admin\s*1$/, /^IT\s*2$/, /^Staff\s*2$/]);
    await expect(roles.getByRole("option", { name: /^All/ })).toHaveAttribute("aria-selected", "true");
    await page.keyboard.press("Escape");
    await expect(roles).toBeHidden();

    // Five people fit one page, in the order the accounts arrive (newest first), with no column marked.
    await expect(pager(page).getByRole("status")).toHaveText("Showing 5 people");
    await expect(pager(page)).toContainText("Page 1 of 1");
    await expect(header(page, "Person")).not.toHaveAttribute("aria-sort");

    // Paolo, the sixth account, is on the second page of five.
    await page.getByRole("checkbox", { name: "Show deactivated accounts" }).check();
    await expect(role).toContainText("6");
    await expect(pager(page).getByRole("status")).toHaveText("Showing 1–5 of 6 people");
    await expect(row(page, "Paolo Santos")).toHaveCount(0);
    await pager(page).getByRole("button", { name: "Next" }).click();
    await expect(pager(page)).toContainText("Page 2 of 2");
    await expect(table(page).getByRole("rowheader")).toHaveCount(1);
    await expect(row(page, "Paolo Santos")).toContainText("Turned off Oct 31, 2026 by Carlo Mendoza");
    await expect(row(page, "Paolo Santos").getByRole("button", { name: "Activate Paolo Santos" })).toBeVisible();

    // A new role filter starts again at the first page.
    await role.click();
    await roles.getByRole("option", { name: /^IT/ }).click();
    await expect(role).toContainText("IT");
    await expect(pager(page)).toContainText("Page 1 of 1");
    await expect(table(page).getByRole("rowheader")).toHaveCount(2);
    await role.click();
    await roles.getByRole("option", { name: /^All/ }).click();
    await page.getByRole("searchbox", { name: "Search" }).fill("dela cruz");
    await expect(table(page).getByRole("rowheader")).toHaveCount(1);
    await expect(row(page, "Mark Dela Cruz")).toBeVisible();
  });

  test("approves or declines a sign-in email change from Approvals", async ({ page }) => {
    const { calls } = await openPersonnel(page);

    // No banner over the list: the changes wait behind Approvals, beside Register personnel.
    await expect(page.getByRole("article")).toHaveCount(0);
    const trigger = approvalsButton(page);
    await expect(trigger).toHaveAccessibleName("Approvals, 2 email changes waiting");
    await expect(trigger).toHaveAttribute("aria-expanded", "false");
    await trigger.click();
    await expect(trigger).toHaveAttribute("aria-expanded", "true");

    const panel = approvals(page);
    await expect(panel).toContainText("2 email changes waiting, 1 ready for you to approve");
    const carlo = panel.getByRole("article", { name: "Carlo Mendoza asked to change the sign-in email" });
    await expect(carlo).toBeFocused();
    await expect(carlo).toContainText("Their own request · Nov 24, 2026, 10:00 AM");
    await expect(carlo).toContainText("c.mendoza@lgu.example.test");
    await expect(carlo).toContainText("carlo.mendoza@lgu.example.test");
    await expect(carlo).toContainText("Verified");
    const lea = panel.getByRole("article", { name: "Ana Reyes asked to change Lea Admin's sign-in email" });
    await expect(lea).toContainText("Asked by you");
    await expect(lea).toContainText("Another IT account has to approve it.");
    await expect(lea.getByRole("button", { name: /Approve/ })).toHaveCount(0);

    await carlo.getByRole("button", { name: "Approve Carlo Mendoza's new email carlo.mendoza@lgu.example.test" }).click();
    await expect(page.getByText("Email change approved")).toBeVisible();
    await expect(carlo).toHaveCount(0);
    expect(calls.find((call) => call.url.endsWith("/accounts/carlo/email-change-request"))?.body).toEqual({ action: "approve" });
    // The next request takes focus, the count follows, and the row's mark is gone with the new email in place.
    await expect(lea).toBeFocused();
    await expect(trigger).toHaveAccessibleName("Approvals, 1 email change waiting");
    await expect(page.getByRole("status").filter({ hasText: "1 email change still waiting for approval." })).toBeAttached();
    await expect(row(page, "Carlo Mendoza")).toContainText("carlo.mendoza@lgu.example.test");
    await expect(row(page, "Carlo Mendoza").getByRole("button", { name: /Email change pending/ })).toHaveCount(0);

    await lea.getByRole("button", { name: "Decline Lea Admin's new email lea@lgu.example.test" }).click();
    await expect(page.getByText("Email change declined")).toBeVisible();
    await expect(lea).toHaveCount(0);
    expect(calls.find((call) => call.url.endsWith("/accounts/admin/email-change-request"))?.body).toEqual({ action: "decline" });

    // With nothing left the list says so; closing it removes Approvals and hands focus to Register personnel.
    await expect(panel).toContainText("All caught up");
    await expect(panel.getByRole("button", { name: "Done" })).toBeFocused();
    await page.keyboard.press("Enter");
    await expect(panel).toBeHidden();
    await expect(trigger).toHaveCount(0);
    await expect(page.getByRole("button", { name: "Register personnel" })).toBeFocused();
  });

  test("opens Approvals on a person's request from the mark on their row", async ({ page }) => {
    await openPersonnel(page);

    const mark = row(page, "Lea Admin").getByRole("button", { name: "Email change pending for Lea Admin. Review it in Approvals" });
    await expect(row(page, "Mark Dela Cruz").getByRole("button", { name: /Email change pending/ })).toHaveCount(0);
    await mark.click();
    const lea = approvals(page).getByRole("article", { name: "Ana Reyes asked to change Lea Admin's sign-in email" });
    await expect(lea).toBeFocused();
    // The mark did not also open Edit for the row.
    await expect(page.getByRole("dialog", { name: /Edit/ })).toHaveCount(0);

    // Escape closes the list and returns focus to the mark that opened it.
    await page.keyboard.press("Escape");
    await expect(approvals(page)).toBeHidden();
    await expect(mark).toBeFocused();

    // From the keyboard, Approvals opens on the first request and Tab reaches its buttons.
    await approvalsButton(page).focus();
    await page.keyboard.press("Enter");
    await expect(approvals(page).getByRole("article").first()).toBeFocused();
    await page.keyboard.press("Tab");
    await expect(approvals(page).getByRole("button", { name: /^Decline Carlo Mendoza/ })).toBeFocused();
    await page.keyboard.press("Tab");
    await expect(approvals(page).getByRole("button", { name: /^Approve Carlo Mendoza/ })).toBeFocused();
  });

  test("invites personnel from the Register personnel dialog", async ({ page }) => {
    const { calls } = await openPersonnel(page);

    await page.getByRole("button", { name: "Register personnel" }).click();
    const sheet = page.getByRole("dialog", { name: "Register personnel" });
    await expect(sheet.getByRole("textbox", { name: "First name" })).toBeFocused();
    await sheet.getByRole("button", { name: "Send invitation" }).click();
    await expect(sheet.getByText("First name is required.")).toBeVisible();
    await expect(sheet.getByRole("textbox", { name: "First name" })).toBeFocused();

    await sheet.getByRole("textbox", { name: "First name" }).fill("Rosa");
    await sheet.getByRole("textbox", { name: /Middle initial/ }).fill("m");
    await sheet.getByRole("textbox", { name: "Last name" }).fill("Villanueva");
    await sheet.getByRole("textbox", { name: "Work email" }).fill("Rosa.Villanueva@lgu.example.test");
    await sheet.getByRole("textbox", { name: /Phone/ }).fill("9171234567");
    await sheet.getByRole("radio", { name: /^IT/ }).check();
    await sheet.getByRole("button", { name: "Send invitation" }).click();

    await expect(sheet).toBeHidden();
    await expect(page.getByText("Rosa M Villanueva will get a link at rosa.villanueva@lgu.example.test.")).toBeVisible();
    expect(calls.find((call) => call.method === "POST" && call.url.endsWith("/accounts/lgu"))?.body).toEqual({
      firstName: "Rosa",
      lastName: "M Villanueva",
      email: "rosa.villanueva@lgu.example.test",
      phone: "+639171234567",
      role: "it",
    });
    // The mock lists the new person last, the sixth account, so the list turns to the page that holds them.
    await expect(pager(page).getByRole("button", { name: "Page 2" })).toHaveAttribute("aria-current", "page");
    await expect(row(page, "Rosa M Villanueva")).toContainText("Send invitation again");
  });

  test("sorts the whole list by a column header and pages through it", async ({ page }) => {
    await openPersonnel(page);
    await page.getByRole("checkbox", { name: "Show deactivated accounts" }).check();
    const names = table(page).getByRole("rowheader");
    await expect(names).toHaveCount(5);

    await header(page, "Person").getByRole("button").click();
    await expect(header(page, "Person")).toHaveAttribute("aria-sort", "ascending");
    await expect(names).toHaveText([/^Ana Reyes/, /^Carlo Mendoza/, /^Grace Bautista/, /^Lea Admin/, /^Mark Dela Cruz/]);
    await header(page, "Person").getByRole("button").click();
    await expect(header(page, "Person")).toHaveAttribute("aria-sort", "descending");
    await expect(names).toHaveText([/^Paolo Santos/, /^Mark Dela Cruz/, /^Lea Admin/, /^Grace Bautista/, /^Carlo Mendoza/]);

    // Last signed in starts with the most recent sign-in; people who never signed in come last.
    await header(page, "Last signed in").getByRole("button").click();
    await expect(header(page, "Last signed in")).toHaveAttribute("aria-sort", "descending");
    await expect(header(page, "Person")).not.toHaveAttribute("aria-sort");
    await expect(names).toHaveText([/^Ana Reyes/, /^Carlo Mendoza/, /^Mark Dela Cruz/, /^Paolo Santos/, /^Lea Admin/]);
    await pager(page).getByRole("button", { name: "Page 2" }).click();
    await expect(pager(page).getByRole("button", { name: "Page 2" })).toHaveAttribute("aria-current", "page");
    await expect(names).toHaveText([/^Grace Bautista/]);

    // Access sorts active, invited, then deactivated, and a new sort starts at the first page.
    await header(page, "Access").getByRole("button").click();
    await expect(header(page, "Access")).toHaveAttribute("aria-sort", "ascending");
    await expect(pager(page).getByRole("button", { name: "Page 1" })).toHaveAttribute("aria-current", "page");
    await expect(names).toHaveText([/^Ana Reyes/, /^Carlo Mendoza/, /^Lea Admin/, /^Mark Dela Cruz/, /^Grace Bautista/]);

    // Role sorts Admin, IT, then Staff.
    await header(page, "Role").getByRole("button").click();
    await expect(names).toHaveText([/^Lea Admin/, /^Ana Reyes/, /^Carlo Mendoza/, /^Mark Dela Cruz/, /^Grace Bautista/]);

    // A search keeps the sort and goes back to the first page.
    await pager(page).getByRole("button", { name: "Page 2" }).click();
    await expect(names).toHaveText([/^Paolo Santos/]);
    await page.getByRole("searchbox", { name: "Search" }).fill("lgu.example");
    await expect(pager(page).getByRole("button", { name: "Page 1" })).toHaveAttribute("aria-current", "page");
    await expect(header(page, "Role")).toHaveAttribute("aria-sort", "ascending");
    await expect(names.first()).toHaveText(/^Lea Admin/);
  });

  test("edits a person after reviewing the changes", async ({ page }) => {
    const { calls } = await openPersonnel(page);

    await row(page, "Mark Dela Cruz").getByRole("button", { name: "Edit Mark Dela Cruz" }).click();
    const sheet = page.getByRole("dialog", { name: "Edit Mark Dela Cruz" });
    await expect(sheet.getByText(/sends a verification link to the new address/)).toBeVisible();
    await sheet.getByRole("button", { name: "Save changes" }).click();
    await expect(sheet.getByText("Nothing has changed yet.")).toBeVisible();

    await sheet.getByRole("radio", { name: /^Admin/ }).check();
    await sheet.getByRole("button", { name: "Save changes" }).click();
    await expect(sheet.getByText("Save these changes?")).toBeVisible();
    await expect(sheet).toContainText("Role: Staff");
    await sheet.getByRole("button", { name: "Confirm and save" }).click();

    await expect(sheet).toBeHidden();
    await expect(page.getByText("Mark Dela Cruz is now Admin.")).toBeVisible();
    expect(calls.find((call) => call.method === "PATCH" && call.url.endsWith("/accounts/lgu/mark"))?.body).toMatchObject({ role: "admin", email: "mark.delacruz@lgu.example.test" });
  });

  test("locks your own IT role in the edit sheet and closes on Escape", async ({ page }) => {
    await openPersonnel(page, { viewer: portalUser("it", { id: "carlo", displayName: "Carlo Mendoza", firstName: "Carlo", lastName: "Mendoza" }) });
    await expect(row(page, "Carlo Mendoza")).toContainText("You");
    await expect(row(page, "Carlo Mendoza").getByRole("button", { name: "Deactivate Carlo Mendoza" })).toHaveCount(0);
    await expect(row(page, "Ana Reyes")).toContainText("First IT account");
    await row(page, "Carlo Mendoza").getByRole("button", { name: "Edit Carlo Mendoza" }).click();
    const sheet = page.getByRole("dialog", { name: "Edit Carlo Mendoza" });
    await expect(sheet.getByText("You cannot remove your own IT access.")).toBeVisible();
    await expect(sheet.getByRole("radio", { name: /^Staff/ })).toBeDisabled();
    await page.keyboard.press("Escape");
    await expect(sheet).toBeHidden();
    await expect(row(page, "Carlo Mendoza").getByRole("button", { name: "Edit Carlo Mendoza" })).toBeFocused();
  });

  test("deactivates after confirming, then activates again", async ({ page }) => {
    const { calls } = await openPersonnel(page);

    await row(page, "Mark Dela Cruz").getByRole("button", { name: "Deactivate Mark Dela Cruz" }).click();
    const confirm = page.getByRole("alertdialog", { name: "Deactivate Mark Dela Cruz?" });
    await expect(confirm).toContainText("They are signed out now and cannot sign in until an IT account activates them again.");
    await expect(confirm.getByRole("button", { name: "Cancel" })).toBeFocused();
    await confirm.getByRole("button", { name: "Deactivate" }).click();

    await expect(confirm).toBeHidden();
    await expect(page.getByText("Mark Dela Cruz is deactivated")).toBeVisible();
    await expect(page.getByRole("checkbox", { name: "Show deactivated accounts" })).toBeChecked();
    await expect(row(page, "Mark Dela Cruz")).toContainText("Turned off Nov 26, 2026 by Ana Reyes");
    expect(calls.find((call) => call.url.endsWith("/accounts/mark/status"))?.body).toEqual({ status: "inactive" });

    await row(page, "Mark Dela Cruz").getByRole("button", { name: "Activate Mark Dela Cruz" }).click();
    await expect(page.getByText("Mark Dela Cruz can sign in again")).toBeVisible();
    await expect(row(page, "Mark Dela Cruz")).toContainText("Can sign in");
  });

  test("sends a new invitation link", async ({ page }) => {
    const { calls } = await openPersonnel(page);
    await row(page, "Grace Bautista")
      .getByRole("button", { name: /Send a new link/ })
      .click();
    await expect(page.getByText("A new link went to grace.bautista@lgu.example.test.")).toBeVisible();
    expect(calls.some((call) => call.method === "POST" && call.url.endsWith("/accounts/grace/activation"))).toBe(true);
    await expect(row(page, "Grace Bautista")).toContainText("Sent Nov 26, 2026, expires Nov 27, 2026");
  });

  test("works in dark mode", async ({ page }) => {
    await openPersonnel(page, { theme: "dark" });
    await expect(page.locator("html")).toHaveClass(/dark/);
    await expect(row(page, "Mark Dela Cruz")).toBeVisible();
    await approvalsButton(page).click();
    await expect(approvals(page).getByRole("article", { name: /asked to change the sign-in email/ })).toBeVisible();
  });
});

test.describe("IT LGU Personnel on a phone", () => {
  test.use({ viewport: { width: 375, height: 812 } });

  test("stacks the records without a sideways scroll", async ({ page }) => {
    await openPersonnel(page);
    const list = page.getByRole("list", { name: "LGU personnel" });
    await expect(list.getByRole("listitem")).toHaveCount(5);
    await expect(list.getByRole("button", { name: "Deactivate Mark Dela Cruz" })).toBeVisible();
    await expect(pager(page)).toContainText("Page 1 of 1");

    // The column headers are not shown here, so Sort by orders the records.
    const sortBy = page.getByRole("combobox", { name: "Sort by" });
    await expect(sortBy).toContainText("Recently added");
    await sortBy.click();
    await page.getByRole("listbox", { name: "Sort by" }).getByRole("option", { name: "Person" }).click();
    await expect(list.getByRole("listitem").first()).toContainText("Ana Reyes");
    await page.getByRole("button", { name: "Person, ascending. Reverse the order" }).click();
    await expect(list.getByRole("listitem").first()).toContainText("Mark Dela Cruz");

    // With the deactivated account the records run to a second page, still Z to A.
    await page.getByRole("checkbox", { name: "Show deactivated accounts" }).check();
    await expect(pager(page)).toContainText("Page 1 of 2");
    await expect(list.getByRole("listitem").first()).toContainText("Paolo Santos");
    await pager(page).getByRole("button", { name: "Next" }).click();
    await expect(list.getByRole("listitem")).toHaveCount(1);
    await expect(list.getByRole("listitem")).toContainText("Ana Reyes");

    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(overflow).toBeLessThanOrEqual(0);

    // Approvals rises as a panel inside the screen, with its buttons a thumb's width apart.
    await approvalsButton(page).click();
    const panel = approvals(page);
    await expect(panel.getByRole("article")).toHaveCount(2);
    const box = await panel.boundingBox();
    expect(box).not.toBeNull();
    expect(box!.x).toBeGreaterThanOrEqual(0);
    expect(box!.x + box!.width).toBeLessThanOrEqual(375);
    expect(box!.y + box!.height).toBeLessThanOrEqual(812);
  });
});
