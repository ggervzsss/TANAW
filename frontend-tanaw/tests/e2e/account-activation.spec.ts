import { readFile } from "node:fs/promises";
import process from "node:process";
import { expect, test, type Page } from "@playwright/test";

const validToken = "activation-token-with-more-than-twenty-characters";
const validPassword = "Browser activation integration passphrase 2026";

async function mockValidActivation(page: Page, role: "staff" | "enterprise" = "staff") {
  await page.route("**/auth/account-activation/validate", async (route) => {
    expect(route.request().postDataJSON()).toEqual({ token: validToken });
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        displayName: role === "enterprise" ? "Sample Enterprise" : "Sample Staff",
        role,
        expiresAt: "2030-01-01T00:00:00Z",
      }),
    });
  });
}

async function completeActivationForm(page: Page, password = validPassword) {
  await page.getByLabel("New Password", { exact: true }).fill(password);
  await page.getByLabel("Confirm Password", { exact: true }).fill(password);
  await page.getByRole("button", { name: "Activate Account" }).click();
}

test("reads the fragment token, removes it immediately, and only validates on open", async ({ page }) => {
  let completionRequests = 0;
  await mockValidActivation(page);
  await page.route("**/auth/account-activation/complete", async (route) => {
    completionRequests += 1;
    await route.fulfill({ status: 200, contentType: "application/json", body: "{}" });
  });

  await page.goto(`/activate-account#token=${validToken}`);

  await expect(page.getByText("Welcome, Sample Staff")).toBeVisible();
  await expect(page).toHaveURL(/\/activate-account$/);
  expect(await page.evaluate(() => window.location.hash)).toBe("");
  expect(await page.evaluate(() => document.referrer)).toBe("");
  expect(completionRequests).toBe(0);
});

test("opens a valid activation link in a clean browser without an existing session", async ({ page }) => {
  await page.route("**/auth/session", (route) =>
    route.fulfill({
      status: 401,
      contentType: "application/json",
      body: JSON.stringify({ detail: "Not authenticated" }),
    }),
  );
  await mockValidActivation(page);

  await page.goto(`/activate-account#token=${validToken}`);

  await expect(page.getByText("Welcome, Sample Staff")).toBeVisible();
  await expect(page).toHaveURL(/\/activate-account$/);
});

test("keeps the password fields, confirmation guidance, requirements, and action in the required order", async ({ page }) => {
  await mockValidActivation(page);
  await page.goto(`/activate-account#token=${validToken}`);

  const order = await page.locator("form").evaluate((form) => {
    const selectors = ["#newPassword", "#confirmPassword", '[aria-label^="Re-enter the new password"]', '[aria-label="Password requirements"]', 'button[type="submit"]'];
    return selectors.map((selector) => Array.from(form.querySelectorAll("input, li, section, button")).indexOf(form.querySelector(selector) as Element));
  });

  expect(order.every((position) => position >= 0)).toBe(true);
  expect(order).toEqual([...order].sort((left, right) => left - right));
  const requirements = page.getByRole("region", { name: "Password requirements" });
  await expect(requirements.getByRole("listitem")).toHaveCount(2);
  await expect(requirements.getByText(/password manager/)).toHaveCount(0);
  await expect(requirements.locator("+ p")).toContainText("Special characters are optional.");
  await expect(page.getByLabel("New Password", { exact: true })).toHaveAttribute("aria-describedby", "activation-password-tip");
  await expect(page.getByLabel("Confirm Password", { exact: true })).toHaveAttribute("aria-describedby", /confirm-password-guidance/);

  const spacing = await page.locator("form").evaluate((form) => {
    const newPasswordGroup = form.querySelector<HTMLElement>('[data-field-name="newPassword"]')!;
    const confirmPasswordGroup = form.querySelector<HTMLElement>('[data-field-name="confirmPassword"]')!;
    const confirmInput = form.querySelector<HTMLElement>("#confirmPassword")!;
    const guidance = form.querySelector<HTMLElement>("#confirm-password-guidance")!;
    const requirements = form.querySelector<HTMLElement>('[aria-label="Password requirements"]')!;
    const newPasswordRect = newPasswordGroup.getBoundingClientRect();
    const confirmPasswordRect = confirmPasswordGroup.getBoundingClientRect();
    const confirmInputRect = confirmInput.getBoundingClientRect();
    const guidanceRect = guidance.getBoundingClientRect();
    const requirementsRect = requirements.getBoundingClientRect();
    return {
      fieldGroupGap: confirmPasswordRect.top - newPasswordRect.bottom,
      guidanceGap: guidanceRect.top - confirmInputRect.bottom,
      requirementsGap: requirementsRect.top - guidanceRect.bottom,
    };
  });
  expect(spacing.fieldGroupGap).toBeGreaterThanOrEqual(12);
  expect(spacing.fieldGroupGap).toBeLessThanOrEqual(18);
  expect(spacing.guidanceGap).toBeGreaterThanOrEqual(5);
  expect(spacing.guidanceGap).toBeLessThanOrEqual(9);
  expect(spacing.requirementsGap).toBeGreaterThanOrEqual(10);
  expect(spacing.requirementsGap).toBeLessThanOrEqual(16);
});

test("shows a specific missing-token state without calling the backend", async ({ page }) => {
  let validationRequests = 0;
  await page.route("**/auth/account-activation/validate", async (route) => {
    validationRequests += 1;
    await route.abort();
  });

  await page.goto("/activate-account");

  await expect(page.getByRole("heading", { name: "Activation link unavailable" })).toBeVisible();
  await expect(page.getByText("This activation link is missing its security token.")).toBeVisible();
  expect(validationRequests).toBe(0);
});

// The backend gives invalid, expired, superseded, and used links one generic answer, and its own
// tests cover each of those states. The portal only needs to render that answer once.
test("shows the generic unavailable state when the backend rejects an activation link", async ({ page }) => {
  await page.route("**/auth/account-activation/validate", async (route) => {
    await route.fulfill({
      status: 400,
      contentType: "application/json",
      body: JSON.stringify({ detail: "Activation link is invalid or expired." }),
    });
  });

  await page.goto(`/activate-account#token=${validToken}-rejected`);

  await expect(page.getByRole("heading", { name: "Activation link unavailable" })).toBeVisible();
  await expect(page.getByText("Activation link is invalid or expired.")).toBeVisible();
  await expect(page).toHaveURL(/\/activate-account$/);
  await expect(page.getByLabel("New Password", { exact: true })).toHaveCount(0);
});

test("shows password-policy feedback and safe backend activation errors", async ({ page }) => {
  let completionRequests = 0;
  await mockValidActivation(page);
  await page.route("**/auth/account-activation/complete", async (route) => {
    completionRequests += 1;
    await route.fulfill({
      status: 400,
      contentType: "application/json",
      body: JSON.stringify({ detail: "Activation link is invalid or expired." }),
    });
  });
  await page.goto(`/activate-account#token=${validToken}`);
  await expect(page.getByText("Welcome, Sample Staff")).toBeVisible();

  const lengthRequirement = page.locator("li", {
    hasText: "Between 15 and 128 characters",
  });
  const commonPasswordRequirement = page.locator("li", {
    hasText: "Not a common or easily guessed password",
  });
  await expect(lengthRequirement).toHaveAttribute("data-state", "idle");
  await expect(commonPasswordRequirement).toHaveAttribute("data-state", "idle");

  await page.getByLabel("New Password", { exact: true }).fill("too short");
  await page.getByLabel("Confirm Password", { exact: true }).fill("too short");
  await expect(lengthRequirement).toHaveAttribute("data-state", "unmet");
  await expect(commonPasswordRequirement).toHaveAttribute("data-state", "met");
  await expect(page.locator("li", { hasText: "Passwords match" })).toHaveAttribute("data-state", "met");
  await page.getByRole("button", { name: "Activate Account" }).click();
  await expect(page.getByLabel("New Password", { exact: true })).toBeFocused();
  await expect(page.getByText("Please complete the highlighted required field.")).toHaveCount(1);
  await expect(page.getByText("Password must contain at least 15 characters.")).toBeVisible();
  expect(completionRequests).toBe(0);

  await page.getByLabel("New Password", { exact: true }).fill(validPassword);
  await expect(lengthRequirement).toHaveAttribute("data-state", "met");
  await expect(page.locator("li", { hasText: "Passwords do not match" })).toHaveAttribute("data-state", "unmet");
  await page.getByLabel("Confirm Password", { exact: true }).fill(validPassword);
  await expect(page.locator("li", { hasText: "Passwords match" })).toHaveAttribute("data-state", "met");
  await page.getByRole("button", { name: "Activate Account" }).click();
  await expect(page.getByText("Activation link is invalid or expired.")).toBeVisible();
  expect(completionRequests).toBe(1);
});

test("completes LGU activation and navigates to portal sign-in", async ({ page }) => {
  await mockValidActivation(page, "staff");
  await page.route("**/auth/account-activation/complete", async (route) => {
    expect(route.request().postDataJSON()).toEqual({
      token: validToken,
      newPassword: validPassword,
    });
    await route.fulfill({ status: 200, contentType: "application/json", body: "{}" });
  });
  await page.goto(`/activate-account#token=${validToken}`);

  await completeActivationForm(page);

  await expect(page.getByRole("heading", { name: "Account activated" })).toBeVisible();
  await page.getByRole("link", { name: "Continue to sign in" }).click();
  await expect(page).toHaveURL(/\/login$/);
});

test("completes Enterprise activation with browser-to-desktop instructions", async ({ page }) => {
  await mockValidActivation(page, "enterprise");
  await page.route("**/auth/account-activation/complete", async (route) => {
    await route.fulfill({ status: 200, contentType: "application/json", body: "{}" });
  });
  await page.goto(`/activate-account#token=${validToken}`);

  await completeActivationForm(page);

  await expect(page.getByRole("heading", { name: "Account activated" })).toBeVisible();
  await expect(page.getByText(/Return to the TANAW Enterprise desktop application/)).toBeVisible();
  await expect(page.getByText("You may safely close this browser tab.")).toBeVisible();
  await expect(page.getByRole("link", { name: "Continue to sign in" })).toHaveCount(0);
});

test("activates and signs in an LGU account through a real backend and PostgreSQL", async ({ page, request }) => {
  // The integration job sets TANAW_E2E_REQUIRE_REAL_BACKEND so a missing backend fails instead of skipping.
  const required = process.env.TANAW_E2E_REQUIRE_REAL_BACKEND === "true";
  if (required && process.env.TANAW_E2E_REAL_BACKEND !== "true") throw new Error("TANAW_E2E_REQUIRE_REAL_BACKEND=true but TANAW_E2E_REAL_BACKEND is not true.");
  test.skip(process.env.TANAW_E2E_REAL_BACKEND !== "true", "Set TANAW_E2E_REAL_BACKEND=true with a disposable migrated PostgreSQL backend.");
  const apiUrl = process.env.TANAW_E2E_API_URL;
  const itUsername = process.env.TANAW_E2E_IT_USERNAME;
  const itPassword = process.env.TANAW_E2E_IT_PASSWORD;
  // In log mode the backend prints each email to its log instead of sending it.
  const backendLog = process.env.TANAW_E2E_BACKEND_LOG;
  if (!apiUrl || !itUsername || !itPassword || !backendLog) {
    throw new Error("Real E2E requires TANAW_E2E_API_URL, TANAW_E2E_IT_* credentials and TANAW_E2E_BACKEND_LOG.");
  }

  const loginResponse = await request.post(`${apiUrl}/auth/login`, {
    data: { username: itUsername, password: itPassword, loginScope: "web" },
  });
  expect(loginResponse.ok()).toBe(true);
  const { token: itToken } = (await loginResponse.json()) as { token: string };
  const email = `tanaw-playwright-${Date.now()}@example.com`;
  const authorization = { Authorization: `Bearer ${itToken}` };
  const creationResponse = await request.post(`${apiUrl}/accounts/lgu`, {
    headers: authorization,
    data: {
      firstName: "Browser",
      lastName: "Activation",
      email,
      phone: "+639123456789",
      role: "staff",
    },
  });
  expect(creationResponse.status()).toBe(201);

  let activationToken = "";
  await expect
    .poll(
      async () => {
        const log = await readFile(backendLog, "utf8").catch(() => "");
        const start = log.lastIndexOf(`to=${email} `);
        if (start < 0) return "";
        const next = log.indexOf("Email (log mode, not sent)", start);
        const message = log.slice(start, next < 0 ? undefined : next);
        const match = message.match(/\/activate-account#token=([A-Za-z0-9_-]+)/);
        activationToken = match?.[1] ?? "";
        return activationToken;
      },
      { timeout: 15_000 },
    )
    .not.toBe("");

  await page.goto(`/activate-account#token=${activationToken}`);
  await expect(page.getByText("Welcome, Browser Activation")).toBeVisible();
  await completeActivationForm(page, "Real browser activation passphrase 2026");
  await page.getByRole("link", { name: "Continue to sign in" }).click();
  await page.getByLabel("Email", { exact: true }).fill(email);
  await page.getByLabel("Password", { exact: true }).fill("Real browser activation passphrase 2026");
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page).toHaveURL(/\/staff\/analytics$/);
});
