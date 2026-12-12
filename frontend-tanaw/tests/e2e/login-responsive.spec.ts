import { expect, test } from "@playwright/test";

const staffUser = {
  id: "staff-theme-test",
  email: "staff-theme@example.com",
  displayName: "Theme Test Staff",
  role: "staff",
  title: "LGU Staff",
  phone: null,
  firstName: "Theme",
  lastName: "Test",
  enterpriseId: null,
  enterpriseName: null,
  category: null,
  managerName: null,
  barangay: null,
  address: null,
  displayImageDataUrl: null,
};

const desktopViewports = [
  { width: 1280, height: 640 },
  { width: 1280, height: 720 },
  { width: 1366, height: 768 },
  { width: 1440, height: 900 },
  { width: 1536, height: 864 },
  { width: 1920, height: 1080 },
  { width: 2560, height: 1440 },
];

test("keeps the shared portal login card controlled across desktop viewports", async ({ page }) => {
  await page.addInitScript(() => window.localStorage.setItem("tanaw-web-theme", "dark"));

  for (const viewport of desktopViewports) {
    await page.setViewportSize(viewport);
    await page.goto("/login");

    const card = page.locator(".tanaw-auth-card");
    const hero = page.getByRole("heading", { name: "Welcome to San Pedro" });
    const box = await card.boundingBox();

    expect(box).not.toBeNull();
    // A compact floating panel: 26rem to 31.5rem wide, as tall as its content, centred on the window.
    // The root size is fluid, so the card grows a little on larger screens.
    const rem = await page.locator("html").evaluate((element) => Number.parseFloat(getComputedStyle(element).fontSize));
    expect(box!.width).toBeGreaterThanOrEqual(26 * rem - 0.5);
    expect(box!.width).toBeLessThanOrEqual(31.5 * rem + 0.5);
    expect(box!.x + box!.width).toBeLessThanOrEqual(viewport.width);
    expect(box!.y).toBeGreaterThanOrEqual(0);
    expect(box!.y + box!.height).toBeLessThanOrEqual(viewport.height);
    expect(Math.abs(box!.y + box!.height / 2 - viewport.height / 2)).toBeLessThanOrEqual(2);
    await expect(hero).toBeVisible();
  }
});

test("sizes the login logo to span the portal title and subtitle", async ({ page }) => {
  for (const theme of ["light", "dark"]) {
    await page.addInitScript((initialTheme) => window.localStorage.setItem("tanaw-web-theme", initialTheme), theme);
    for (const viewport of [desktopViewports[1], desktopViewports[3], desktopViewports[6]]) {
      await page.setViewportSize(viewport);
      await page.goto("/login");
      await expect(page.locator(".tanaw-auth-brand-logo")).toBeVisible();
      const logo = await page.evaluate(async () => {
        await document.fonts.ready;
        const title = document.querySelector<HTMLElement>(".tanaw-auth-brand-title")!;
        const subtitle = document.querySelector<HTMLElement>(".tanaw-auth-brand-subtitle")!;
        const baseline = (element: HTMLElement) => {
          const probe = document.createElement("span");
          probe.style.display = "inline-block";
          element.append(probe);
          const y = probe.getBoundingClientRect().bottom;
          probe.remove();
          return y;
        };
        // Canvas glyph bounds come back in whole pixels on Linux, which alone can put the measured caps
        // a pixel off at title sizes. Measure the cap height at 1000px and scale it to the title instead.
        const context = document.createElement("canvas").getContext("2d")!;
        const titleStyle = getComputedStyle(title);
        context.font = `${titleStyle.fontWeight} 1000px ${titleStyle.fontFamily}`;
        const capHeight = (context.measureText("H").actualBoundingBoxAscent / 1000) * parseFloat(titleStyle.fontSize);
        const box = document.querySelector(".tanaw-auth-brand-logo")!.getBoundingClientRect();
        return { top: box.top, bottom: box.bottom, ratio: box.width / box.height, capTop: baseline(title) - capHeight, subtitleBaseline: baseline(subtitle) };
      });
      // The plate's top meets the caps of TANAW PORTAL and its foot the subtitle's baseline, at 3:2.
      expect(Math.abs(logo.top - logo.capTop)).toBeLessThanOrEqual(1.5);
      expect(Math.abs(logo.bottom - logo.subtitleBaseline)).toBeLessThanOrEqual(1.5);
      expect(logo.ratio).toBeCloseTo(1.5, 2);
    }
  }
});

test("centers every standalone authentication card when it fits", async ({ page }) => {
  test.setTimeout(60_000);
  await page.route("**/auth/account-activation/validate", (route) =>
    route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        displayName: "Responsive Test User",
        role: "staff",
        expiresAt: "2030-01-01T00:00:00Z",
      }),
    }),
  );

  const authPages = [
    { path: "/login", readyText: "TANAW PORTAL" },
    {
      path: "/activate-account#token=activation-token-with-more-than-twenty-characters",
      readyText: "Welcome, Responsive Test User",
    },
    { path: "/verify-email-change", readyText: "Verification link unavailable" },
    { path: "/activate-account", readyText: "Activation link unavailable" },
  ];

  for (const viewport of [
    { width: 1280, height: 640 },
    { width: 1366, height: 768 },
    { width: 1440, height: 900 },
  ]) {
    await page.setViewportSize(viewport);
    for (const authPage of authPages) {
      await page.goto(authPage.path);
      await expect(page.getByText(authPage.readyText, { exact: false }).first()).toBeVisible();

      const card = page.locator(".tanaw-auth-card");
      const box = await card.boundingBox();
      expect(box).not.toBeNull();
      expect(box!.y).toBeGreaterThanOrEqual(0);
      expect(box!.y + box!.height).toBeLessThanOrEqual(viewport.height);
      expect(Math.abs(box!.y + box!.height / 2 - viewport.height / 2)).toBeLessThanOrEqual(4);
    }
  }
});

test("keeps login recovery and support dialogs centered and scrollable", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 640 });
  await page.goto("/login");

  for (const [dialogTrigger, initialField] of [
    ["Forgot password?", "Enter registered email"],
    ["Contact support", "Your name"],
  ]) {
    const trigger = page.getByRole("button", { name: dialogTrigger });
    await trigger.press("Enter");
    const dialog = page.getByRole("dialog");
    await expect(dialog).toBeVisible();
    await expect(dialog.getByPlaceholder(initialField)).toBeFocused();
    await expect
      .poll(async () => {
        const box = await dialog.boundingBox();
        return box ? Math.abs(box.y + box.height / 2 - 320) : Number.POSITIVE_INFINITY;
      })
      .toBeLessThanOrEqual(2);

    const box = await dialog.boundingBox();
    expect(box).not.toBeNull();
    expect(box!.y).toBeGreaterThanOrEqual(0);
    expect(box!.y + box!.height).toBeLessThanOrEqual(640);

    await page.keyboard.press("Escape");
    await expect(dialog).toBeHidden();
    await expect(trigger).toBeFocused();
  }
});

test("keeps authentication actions reachable on compact mobile viewports", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 640 });
  await page.goto("/login");

  const loginCard = await page.locator(".tanaw-auth-card").boundingBox();
  const themeToggle = await page.getByRole("button", { name: /Switch to .* mode/ }).boundingBox();
  const authMain = await page.locator(".tanaw-auth-main").boundingBox();
  expect(loginCard).not.toBeNull();
  // On a phone the card sits under the theme toggle and rises from the foot of the screen, where a thumb reaches.
  expect(loginCard!.y).toBeGreaterThanOrEqual(themeToggle!.y + themeToggle!.height);
  expect(loginCard!.y + loginCard!.height).toBeLessThanOrEqual(640);
  expect(Math.abs(loginCard!.y + loginCard!.height - (authMain!.y + authMain!.height))).toBeLessThanOrEqual(1);

  await page.route("**/auth/account-activation/validate", (route) =>
    route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        displayName: "Responsive Test User",
        role: "staff",
        expiresAt: "2030-01-01T00:00:00Z",
      }),
    }),
  );
  await page.goto("/activate-account#token=activation-token-with-more-than-twenty-characters");
  await expect(page.getByText("Welcome, Responsive Test User")).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollHeight)).toBeGreaterThan(640);

  const activationAction = page.getByRole("button", { name: "Activate Account" });
  await activationAction.scrollIntoViewIfNeeded();
  await expect(activationAction).toBeVisible();
  const actionBox = await activationAction.boundingBox();
  expect(actionBox).not.toBeNull();
  expect(actionBox!.y + actionBox!.height).toBeLessThanOrEqual(640);
});

test("uses application-controlled login input states in dark and light mode", async ({ page }) => {
  await page.addInitScript(() => window.localStorage.setItem("tanaw-web-theme", "dark"));
  await page.goto("/login");

  const email = page.getByLabel("Email", { exact: true });
  const password = page.getByLabel("Password", { exact: true });
  const emailShell = email.locator("..");

  await expect(emailShell).toHaveAttribute("data-state", "empty");
  await email.fill("admin@example.com");
  await expect(emailShell).toHaveAttribute("data-state", "valid");
  await email.focus();
  await expect(emailShell).toHaveCSS("background-color", "rgb(19, 32, 43)");
  await expect(email).toHaveCSS("caret-color", "rgb(52, 211, 153)");

  await password.fill("A readable portal passphrase");
  await page.getByRole("button", { name: "Show password" }).click();
  await expect(password).toHaveAttribute("type", "text");

  await email.fill("");
  await password.fill("");
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(emailShell).toHaveAttribute("data-state", "invalid");

  await page.getByRole("button", { name: "Switch to light mode" }).click();
  await expect(page.getByLabel("Email", { exact: true }).locator("..")).toHaveCSS("background-color", "rgba(18, 52, 35, 0.055)");
});

test("shows a usable sign-in form at once and requests only the active theme's photo", async ({ page }) => {
  const photoRequests: string[] = [];
  page.on("request", (request) => {
    if (request.url().includes("/images/")) photoRequests.push(new URL(request.url()).pathname);
  });
  // Hold the night photo so the form is checked while its artwork is still on the way.
  let releaseNight: () => void = () => undefined;
  const nightHeld = new Promise<void>((resolve) => {
    releaseNight = resolve;
  });
  await page.route("**/images/optimized/dsc00386-night.webp", async (route) => {
    await nightHeld;
    await route.continue();
  });
  await page.addInitScript(() => window.localStorage.setItem("tanaw-web-theme", "dark"));
  await page.goto("/login");

  const card = page.locator(".tanaw-auth-card");
  const email = page.getByLabel("Email", { exact: true });
  const submit = page.getByRole("button", { name: "Sign in" });
  await expect(card).toBeVisible();
  await expect(email).toBeVisible();
  await expect(submit).toBeVisible();
  await expect(card).toHaveCSS("opacity", "1");
  await email.fill("staff-theme@example.com");
  await expect(email).toHaveValue("staff-theme@example.com");
  await expect(page.locator("[data-auth-background-theme]")).toHaveCount(1);
  await expect(page.locator("[data-auth-background-theme='dark']")).toHaveCSS("opacity", "0");
  expect(photoRequests).toEqual(["/images/optimized/dsc00386-night.webp"]);

  // Once it arrives, the night photo fades in on its own.
  releaseNight();
  await expect(page.locator("[data-auth-background-theme='dark']")).toHaveAttribute("data-loaded", "true");
  await expect(page.locator("[data-auth-background-theme='dark']")).toHaveCSS("opacity", "1");

  // The day photo is requested the first time the theme changes, and the pane does not move.
  await expect(card).toHaveCSS("transform", "none");
  const before = await card.boundingBox();
  await page.getByRole("button", { name: "Switch to light mode" }).click();
  await expect(page.locator("[data-auth-background-theme='light']")).toHaveCSS("opacity", "1");
  await expect(page.locator("[data-auth-background-theme='dark']")).toHaveCSS("opacity", "0");
  expect(photoRequests).toContain("/images/optimized/dsc00386.webp");
  const after = await card.boundingBox();
  expect(after?.x).toBeCloseTo(before?.x ?? 0, 0);
  expect(after?.y).toBeCloseTo(before?.y ?? 0, 0);
  expect(after?.width).toBeCloseTo(before?.width ?? 0, 0);
  expect(after?.height).toBeCloseTo(before?.height ?? 0, 0);
});

test("keeps the sign-in form usable when the photo fails to load", async ({ page }) => {
  await page.route("**/images/optimized/**", (route) => route.abort());
  await page.addInitScript(() => window.localStorage.setItem("tanaw-web-theme", "light"));
  await page.goto("/login");

  await expect(page.locator(".tanaw-auth-card")).toHaveCSS("opacity", "1");
  await page.getByLabel("Email", { exact: true }).fill("staff-theme@example.com");
  await expect(page.getByRole("button", { name: "Sign in" })).toBeEnabled();
  // The failed photo stays hidden and the stage keeps its canopy green behind the form.
  await expect(page.locator("[data-auth-background-theme='light']")).toHaveCSS("opacity", "0");
  await expect(page.locator(".tanaw-login-photo")).toHaveCSS("background-color", /rgb\(/);
});

test("keeps every web login card corner rounded in light and dark responsive layouts", async ({ page }) => {
  await page.setViewportSize({ width: 700, height: 827 });
  await page.addInitScript(() => window.localStorage.setItem("tanaw-web-theme", "light"));
  await page.goto("/login");

  const card = page.locator(".tanaw-auth-card");
  await expect(card).toBeVisible();
  await expect(card).toHaveCSS("overflow", "hidden");
  const assertUniformCorners = async () => {
    const radii = await card.evaluate((element) => {
      const style = getComputedStyle(element);
      return [style.borderTopLeftRadius, style.borderTopRightRadius, style.borderBottomRightRadius, style.borderBottomLeftRadius];
    });
    expect(new Set(radii).size).toBe(1);
    expect(Number.parseFloat(radii[0])).toBeGreaterThanOrEqual(24);
    const box = await card.boundingBox();
    expect(box).not.toBeNull();
    expect(box!.x).toBeGreaterThan(0);
    expect(box!.x + box!.width).toBeLessThan(page.viewportSize()!.width);
  };

  await assertUniformCorners();
  await page.getByRole("button", { name: "Switch to dark mode" }).click();
  await assertUniformCorners();
  await page.setViewportSize({ width: 1280, height: 720 });
  await assertUniformCorners();
});

test("keeps the cursor-following glow isolated without interfering with login controls", async ({ page }) => {
  await page.goto("/login");

  const stage = page.locator(".tanaw-login-stage");
  const cursor = page.locator(".tanaw-stage-glow__cursor");
  await expect(page.locator(".tanaw-stage-glow")).toHaveCount(1);
  await expect(page.locator("[data-swarm-cursor='true'], .swarm-cursor__canvas")).toHaveCount(0);
  const stageBox = await stage.boundingBox();
  expect(stageBox).not.toBeNull();
  const target = { x: stageBox!.x + stageBox!.width * 0.35, y: stageBox!.y + stageBox!.height * 0.45 };
  // The hero and card entrance animations write inline styles for up to 0.65 s.
  // Record only after both settle, so the check covers what pointer movement changes.
  for (const entrance of await page.locator(".tanaw-auth-hero > div, .tanaw-auth-card").all()) {
    await expect(entrance).toHaveCSS("opacity", "1");
    await expect(entrance).toHaveCSS("transform", "none");
  }
  await stage.evaluate(
    (element) =>
      new Promise<void>((resolve, reject) => {
        const mutations: string[] = [];
        let recording = false;
        let quietTimer = window.setTimeout(startRecording, 300);
        const giveUp = window.setTimeout(() => {
          observer.disconnect();
          reject(new Error(`Login styles never settled before the pointer moved: ${mutations.join(", ")}`));
        }, 5_000);
        function startRecording() {
          window.clearTimeout(giveUp);
          mutations.length = 0;
          recording = true;
          resolve();
        }
        const observer = new MutationObserver((records) => {
          for (const record of records) {
            if (record.target instanceof Element && !record.target.closest(".tanaw-stage-glow")) {
              mutations.push(record.target.className);
              if (!recording) {
                window.clearTimeout(quietTimer);
                quietTimer = window.setTimeout(startRecording, 300);
              }
            }
          }
        });
        observer.observe(element, { attributes: true, attributeFilter: ["style"], subtree: true });
        Object.assign(window, { authGlowMutations: mutations, authGlowObserver: observer });
      }),
  );
  await page.mouse.move(target.x, target.y);
  await expect
    .poll(async () => {
      const box = await cursor.boundingBox();
      return box ? Math.max(Math.abs(box.x + box.width / 2 - target.x), Math.abs(box.y + box.height / 2 - target.y)) : Number.POSITIVE_INFINITY;
    })
    .toBeLessThan(2);
  const mutations = await page.evaluate(() => {
    const tracking = window as typeof window & { authGlowMutations: string[]; authGlowObserver: MutationObserver };
    tracking.authGlowObserver.disconnect();
    return tracking.authGlowMutations;
  });
  expect(mutations).toEqual([]);
  expect(await cursor.evaluate((element) => getComputedStyle(element, "::after").animationName)).toBe("tanaw-cursor-ripple");
  await expect(page.locator(".tanaw-auth-card")).toHaveCSS("backdrop-filter", "blur(24px) saturate(1.4)");

  const email = page.getByLabel("Email", { exact: true });
  const password = page.getByLabel("Password", { exact: true });
  await email.fill("admin@example.com");
  await password.fill("Interactive password 2026");
  await page.getByRole("button", { name: "Show password" }).click();
  await expect(password).toHaveAttribute("type", "text");
  await page.getByRole("checkbox", { name: "Remember me" }).check();
  await page.getByRole("button", { name: /Switch to (?:light|dark) mode/ }).click();
  await page.getByRole("button", { name: "Forgot password?" }).click();
  await expect(page.getByRole("dialog")).toBeVisible();
  await page.getByRole("button", { name: "Close password recovery" }).click();

  await expect(email).toHaveValue("admin@example.com");

  await page.goto("/activate-account");
  await expect(page.locator(".tanaw-stage-glow")).toHaveCount(1);
});

test("respects reduced motion and resumes cursor tracking when it is disabled", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/login");
  const cursor = page.locator(".tanaw-stage-glow__cursor");
  const initialTransform = await cursor.evaluate((element) => getComputedStyle(element).transform);
  await page.mouse.move(300, 200);
  await cursor.evaluate(() => new Promise<void>((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve()))));
  await expect(cursor).toHaveCSS("transform", initialTransform);
  expect(await cursor.evaluate((element) => getComputedStyle(element, "::after").animationName)).toBe("none");

  await page.emulateMedia({ reducedMotion: "no-preference" });
  // Let the browser deliver the media change before the next pointer event.
  await cursor.evaluate(() => new Promise<void>((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve()))));
  await page.mouse.move(450, 300);
  await expect
    .poll(async () => {
      const box = await cursor.boundingBox();
      return box ? Math.max(Math.abs(box.x + box.width / 2 - 450), Math.abs(box.y + box.height / 2 - 300)) : Number.POSITIVE_INFINITY;
    })
    .toBeLessThan(2);
  expect(await cursor.evaluate((element) => getComputedStyle(element, "::after").animationName)).toBe("tanaw-cursor-ripple");
});

test("pauses decorative effects and pointer updates while the page is hidden", async ({ page }) => {
  await page.goto("/login");
  const stage = page.locator(".tanaw-login-stage");
  const cursor = page.locator(".tanaw-stage-glow__cursor");
  await expect(page.locator(".tanaw-auth-card")).toBeVisible();
  await page.mouse.move(300, 200);
  await expect.poll(() => cursor.evaluate((element) => (element as HTMLElement).style.transform)).not.toBe("");
  await page.evaluate(() => {
    Object.defineProperty(document, "hidden", { configurable: true, value: true });
    document.dispatchEvent(new Event("visibilitychange"));
  });
  await expect(stage).toHaveAttribute("data-auth-effects-paused", "");
  const pausedTransform = await cursor.evaluate((element) => (element as HTMLElement).style.transform);
  await page.mouse.move(450, 300);
  await cursor.evaluate(() => new Promise<void>((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve()))));
  expect(await cursor.evaluate((element) => (element as HTMLElement).style.transform)).toBe(pausedTransform);
  for (const selector of [".tanaw-stage-glow", ".tanaw-hero-particle", ".tanaw-sampaguita-glow"]) {
    await expect(page.locator(selector).first()).toHaveCSS("animation-play-state", "paused");
  }
  expect(await cursor.evaluate((element) => getComputedStyle(element, "::after").animationPlayState)).toBe("paused");

  await page.evaluate(() => {
    Reflect.deleteProperty(document, "hidden");
    document.dispatchEvent(new Event("visibilitychange"));
  });
  await expect(stage).not.toHaveAttribute("data-auth-effects-paused", "");
  await page.mouse.move(500, 350);
  await expect.poll(() => cursor.evaluate((element) => (element as HTMLElement).style.transform)).not.toBe(pausedTransform);
  await expect(page.locator(".tanaw-stage-glow")).toHaveCSS("animation-play-state", "running");
});

test("keeps an explicit login theme through authentication, reload, and logout", async ({ page }) => {
  let synchronizedTheme = "";
  let signedIn = false;
  await page.addInitScript(() => window.localStorage.setItem("tanaw-web-theme", "dark"));
  await page.route("**/auth/login", (route) => {
    signedIn = true;
    return route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({ token: "theme-test-token", user: staffUser }),
    });
  });
  await page.route("**/auth/session", (route) => {
    if (!signedIn) {
      return route.fulfill({ status: 401, contentType: "application/json", body: JSON.stringify({ detail: "Not authenticated" }) });
    }
    return route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({ token: "theme-test-token", user: staffUser }),
    });
  });
  await page.route("**/auth/me", (route) => route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(staffUser) }));
  await page.route("**/auth/preferences", async (route) => {
    if (route.request().method() === "PATCH") {
      const payload = route.request().postDataJSON() as { theme: string };
      synchronizedTheme = payload.theme;
      await route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(payload) });
      return;
    }
    await route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ theme: "light" }) });
  });
  await page.route("**/auth/logout", (route) => route.fulfill({ status: 204, body: "" }));
  await page.goto("/login");

  await page.getByLabel("Email", { exact: true }).fill(staffUser.email);
  await page.getByLabel("Password", { exact: true }).fill("Theme continuity passphrase 2026");
  await page.getByRole("button", { name: "Sign in" }).click();

  await expect(page).toHaveURL(/\/staff\/reports$/);
  await expect(page.locator("html")).toHaveClass(/dark/);
  await expect.poll(() => synchronizedTheme).toBe("dark");
  expect(await page.evaluate(() => window.localStorage.getItem("tanaw-web-theme"))).toBe("dark");

  await page.reload();
  await expect(page.locator("html")).toHaveClass(/dark/);

  await page.getByRole("button", { name: "Open account menu" }).click();
  await page.getByRole("button", { name: "Sign Out" }).click();
  await expect(page).toHaveURL(/\/login$/);
  await expect(page.locator("html")).toHaveClass(/dark/);
  expect(await page.evaluate(() => window.localStorage.getItem("tanaw-web-theme"))).toBe("dark");
});
