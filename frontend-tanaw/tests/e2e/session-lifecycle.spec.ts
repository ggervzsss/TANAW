import { expect, test, type Page, type Route } from "@playwright/test";

const webPortals = [
  { role: "it", path: "/it/requests", label: "IT Portal" },
  { role: "admin", path: "/admin/requests", label: "Admin Portal" },
  { role: "staff", path: "/staff/reports", label: "Staff Portal" },
] as const;

type WebPortalRole = (typeof webPortals)[number]["role"];

function createPortalUser(role: WebPortalRole) {
  return {
    id: `${role}-session-test`,
    email: `${role}-session@example.test`,
    displayName: `Session Test ${role}`,
    role,
    title: "LGU Admin",
    phone: null,
    firstName: "Session",
    lastName: "Admin",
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

async function mockAuthenticatedPortal(page: Page, role: WebPortalRole, onLogout: () => void) {
  const user = createPortalUser(role);
  await page.route("**/auth/session", (route) => route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ token: `${role}-session-token`, user }) }));
  await page.route("**/auth/logout", (route) => {
    onLogout();
    return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ status: "ok" }) });
  });
  await page.route("**/auth/me", (route) => route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(user) }));
  await page.route("**/auth/preferences", (route) => route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ theme: "dark" }) }));
  await page.route("**/operational/alerts", (route) => route.fulfill({ status: 200, contentType: "application/json", body: "[]" }));
  await page.route("**/operational/notifications", (route) => route.fulfill({ status: 200, contentType: "application/json", body: "[]" }));
  await page.route(/\/activity-logs(\?.*)?$/, (route) => route.fulfill({ status: 200, contentType: "application/json", body: "[]" }));
}

for (const portal of webPortals) {
  test(`keeps a valid ${portal.label} session active without user activity`, async ({ page }) => {
    let logoutCalls = 0;
    await page.clock.install({ time: new Date("2026-07-18T12:00:00Z") });
    await mockAuthenticatedPortal(page, portal.role, () => {
      logoutCalls += 1;
    });
    await page.goto(portal.path);
    await expect(page.locator("[data-portal-role-label]")).toHaveText(portal.label);

    await page.clock.fastForward(10 * 60 * 1000);

    await expect(page.getByRole("alertdialog", { name: "Session Expiring" })).toHaveCount(0);
    await expect(page.getByText("Stay Signed In", { exact: true })).toHaveCount(0);
    await expect(page.getByText("Signing out in", { exact: false })).toHaveCount(0);
    await expect(page).toHaveURL(new RegExp(`${portal.path}$`));
    await expect(page.locator("[data-portal-role-label]")).toHaveText(portal.label);
    expect(logoutCalls).toBe(0);

    await page.reload();
    await expect(page.locator("[data-portal-role-label]")).toHaveText(portal.label);
  });
}

test("redirects to login when session restoration is rejected", async ({ page }) => {
  await page.route("**/auth/session", (route) => route.fulfill({ status: 401, contentType: "application/json", body: JSON.stringify({ detail: "Session expired or revoked" }) }));

  await page.goto("/admin/requests");

  await expect(page).toHaveURL(/\/login$/);
});

test("synchronizes explicit logout to another browser tab", async ({ context, page }) => {
  let logoutCalls = 0;
  await context.addInitScript(() => {
    Object.defineProperty(window, "BroadcastChannel", { configurable: true, value: undefined });
  });
  await mockAuthenticatedPortal(page, "admin", () => {
    logoutCalls += 1;
  });
  await page.goto("/admin/requests");
  await expect(page.getByRole("heading", { name: "Requests", exact: true })).toBeVisible();

  const secondTab = await context.newPage();
  await mockAuthenticatedPortal(secondTab, "admin", () => undefined);
  await secondTab.goto("/admin/requests");
  await expect(secondTab.getByRole("heading", { name: "Requests", exact: true })).toBeVisible();

  await page.bringToFront();
  await page.getByRole("button", { name: "Open account menu" }).click();
  await page.getByRole("button", { name: "Sign Out", exact: true }).click();

  await expect.poll(() => logoutCalls).toBe(1);
  await expect(page).toHaveURL(/\/login$/);
  await expect(secondTab).toHaveURL(/\/login$/);
});

test("synchronizes a server-rejected authenticated session to another browser tab", async ({ context, page }) => {
  await context.addInitScript(() => {
    Object.defineProperty(window, "BroadcastChannel", { configurable: true, value: undefined });
  });
  await mockAuthenticatedPortal(page, "admin", () => undefined);
  await page.goto("/admin/requests");
  await expect(page.getByRole("heading", { name: "Requests", exact: true })).toBeVisible();

  const secondTab = await context.newPage();
  await mockAuthenticatedPortal(secondTab, "admin", () => undefined);
  await secondTab.goto("/admin/requests");
  await expect(secondTab.getByRole("heading", { name: "Requests", exact: true })).toBeVisible();

  // The server accepts the session restore but rejects the next signed-in read, as it would right
  // after revoking the session (the profile itself now comes with the restore, not from /auth/me).
  const revoked = (route: Route) => route.fulfill({ status: 401, contentType: "application/json", body: JSON.stringify({ detail: "Session revoked" }) });
  await page.route("**/auth/me", revoked);
  await page.route("**/auth/preferences", revoked);
  await page.reload();

  await expect(page).toHaveURL(/\/login$/);
  await expect(secondTab).toHaveURL(/\/login$/);
});

test("keeps sign-in usable while the session check is slow, and a late 401 cannot undo the new sign-in", async ({ page }) => {
  const user = createPortalUser("admin");
  let answerRestore: () => void = () => undefined;
  const restoreHeld = new Promise<void>((resolve) => {
    answerRestore = resolve;
  });
  await mockAuthenticatedPortal(page, "admin", () => undefined);
  // Registered after the portal mocks, so it wins: the check hangs, then answers 401.
  await page.route("**/auth/session", async (route) => {
    await restoreHeld;
    await route.fulfill({ status: 401, contentType: "application/json", body: JSON.stringify({ detail: "Not authenticated" }) }).catch(() => undefined);
  });
  await page.route("**/auth/login", (route) => route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ token: "admin-new-token", user }) }));
  await page.route("**/operational/**", (route) => route.fulfill({ status: 200, contentType: "application/json", body: "[]" }));

  await page.goto("/");
  await expect(page).toHaveURL(/\/login$/);
  await page.getByLabel("Email", { exact: true }).fill(user.email);
  await page.getByLabel("Password", { exact: true }).fill("Session ordering passphrase 2026");
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page).toHaveURL(/\/admin\/dashboard$/);

  answerRestore();
  await page.waitForTimeout(500);
  await expect(page).toHaveURL(/\/admin\/dashboard$/);
  await expect(page.locator("[data-portal-role-label]")).toHaveText("Admin Portal");
});

test("keeps a protected deep link behind the guard while the session check is pending", async ({ page }) => {
  let answerRestore: () => void = () => undefined;
  const restoreHeld = new Promise<void>((resolve) => {
    answerRestore = resolve;
  });
  const privateRequests: string[] = [];
  await mockAuthenticatedPortal(page, "admin", () => undefined);
  await page.route("**/auth/session", async (route) => {
    await restoreHeld;
    await route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ token: "admin-session-token", user: createPortalUser("admin") }) });
  });
  await page.route("**/operational/**", (route) => {
    privateRequests.push(route.request().url());
    return route.fulfill({ status: 200, contentType: "application/json", body: "[]" });
  });

  await page.goto("/admin/requests");
  await expect(page.getByText("Restoring your TANAW session...")).toBeVisible();
  await expect(page.getByRole("heading", { name: "Requests", exact: true })).toHaveCount(0);
  expect(privateRequests).toEqual([]);

  answerRestore();
  await expect(page.getByRole("heading", { name: "Requests", exact: true })).toBeVisible();
});

test("shows the sign-in form at once when the session check fails", async ({ page }) => {
  await page.route("**/auth/session", (route) => route.abort());
  await page.goto("/login");
  await expect(page.getByLabel("Email", { exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: "Sign in" })).toBeEnabled();
});
