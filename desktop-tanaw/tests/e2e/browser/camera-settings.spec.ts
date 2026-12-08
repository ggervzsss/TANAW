// Camera Settings: tabs, drafts, Entry and Exit line editing, Add Camera, counting, and unsaved changes.
import { expect, test } from "@playwright/test";
import { camera, openSettings, settings, setup } from "./support/cameraSetup";
import { switchTheme } from "./support/preload";
import type { Camera, TripwireLine } from "../../../src/types/enterprise";

/** Each line's anchor points, however the saved profile spells them. */
function lineAnchors(profile: Camera) {
  const anchors = (line: TripwireLine) => line.points ?? [line.start, line.end];
  return { entry: anchors(profile.config.tripwires.entry), exit: anchors(profile.config.tripwires.exit) };
}
import { expectRem, rootFontSize } from "../support/type-scale";

test.describe.configure({ timeout: 60_000 });

test("Camera Settings keeps its actions visible while the active tab scrolls", async ({ page }) => {
  await setup(page);
  await openSettings(page);
  const cameraSettings = settings(page);
  const cancel = cameraSettings.getByRole("button", { name: "Cancel", exact: true });
  const save = cameraSettings.getByRole("button", { name: "Save Changes", exact: true });
  const panel = cameraSettings.getByRole("tabpanel");

  await expect(page.getByRole("region", { name: "My Cameras" })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Add Camera", exact: true })).toHaveCount(0);
  await expect(cameraSettings.getByRole("heading", { name: "Tapo Camera" })).toBeVisible();

  for (const size of [
    { width: 1920, height: 960 },
    { width: 800, height: 500 },
    { width: 640, height: 400 },
  ]) {
    await page.setViewportSize(size);
    const tabs = [
      ["Information", panel.getByRole("textbox", { name: "Camera Location" })],
      ["Connection", panel.getByRole("button", { name: "Test Camera Connection" })],
      ["Counting Area", panel.getByRole("button", { name: "Edit Counting Area" })],
      ["Display", panel.getByRole("switch", { name: "Show Counting Area" })],
      ["Maintenance", panel.getByRole("button", { name: "Remove Camera" })],
    ] as const;
    for (const [name, lastControl] of tabs) {
      await cameraSettings.getByRole("tab", { name, exact: true }).click();
      await expect(cameraSettings).toBeInViewport({ ratio: 1 });
      await expect(cancel).toBeInViewport({ ratio: 1 });
      await expect(save).toBeInViewport({ ratio: 1 });
      await panel.press("End");
      const scrollContainer = size.height <= 450 ? cameraSettings : panel;
      await expect.poll(() => scrollContainer.evaluate((element) => element.scrollHeight - element.clientHeight - element.scrollTop)).toBeLessThanOrEqual(1);
      if (name === "Maintenance" && size.height <= 500) {
        await expect.poll(() => scrollContainer.evaluate((element) => element.scrollTop)).toBeGreaterThan(0);
      }
      await lastControl.evaluate((element) => element.scrollIntoView({ block: "center", inline: "nearest" }));
      await expect(lastControl).toBeInViewport({ ratio: 1 });
      await expect
        .poll(async () => {
          const control = (await lastControl.boundingBox())!;
          const action = (await cancel.boundingBox())!;
          return control.y + control.height <= action.y;
        })
        .toBe(true);
      await expect(cancel).toBeInViewport({ ratio: 1 });
      await expect(save).toBeInViewport({ ratio: 1 });
    }
  }

  await cancel.click();
  await expect(cameraSettings).toHaveCount(0);
  await expect(page.getByRole("region", { name: "My Cameras" }).getByRole("button", { name: /Tapo Camera/, pressed: true })).toBeVisible();
  await expect(page.getByRole("button", { name: "Add Camera", exact: true })).toBeVisible();
});

test("all settings tabs keep drafts, test real bridge requests and save only the selected camera", async ({ page }, info) => {
  const state = await setup(page);
  await page.setViewportSize({ width: 1440, height: 1209 });
  await openSettings(page);
  await expect(settings(page).getByRole("tab")).toHaveCount(5);
  await page.screenshot({ path: info.outputPath("camera-information.png"), fullPage: true });
  await page.getByRole("textbox", { name: "Camera Name", exact: true }).fill("Updated Tapo");
  await page.getByRole("tab", { name: "Connection", exact: true }).click();
  await page.getByLabel("Camera Username", { exact: true }).fill("draft-user");
  await page.getByLabel("Camera Password", { exact: true }).fill("draft-secret");
  // While the connection is tested, its fields hold their values.
  let releaseSettingsTest = () => {};
  state.holdTest(new Promise<void>((resolve) => (releaseSettingsTest = resolve)));
  await page.getByRole("button", { name: "Test Camera Connection", exact: true }).click();
  await expect(page.getByRole("button", { name: "Testing connection…", exact: true })).toBeDisabled();
  for (const label of ["Camera IP Address", "Camera Username", "Camera Password"]) await expect(page.getByLabel(label, { exact: true })).not.toBeEditable();
  state.holdTest(null);
  releaseSettingsTest();
  await expect(page.getByText("Camera connection verified with these settings.", { exact: false })).toBeVisible();
  await expect(page.getByLabel("Camera Username", { exact: true })).toBeEditable();
  expect(state.requests.find((value) => value.path === "/camera/test")!.body).toMatchObject({ camera_id: 1, username: "draft-user", password: "draft-secret" });
  expect(state.profiles()[0].name).toBe("Tapo Camera");
  await page.getByRole("tab", { name: "Display", exact: true }).click();
  await page.getByRole("switch", { name: "Show Detected People", exact: true }).click();
  await page.getByRole("tab", { name: "Information", exact: true }).click();
  await expect(page.getByLabel("Camera Name", { exact: true })).toHaveValue("Updated Tapo");
  await page.getByRole("button", { name: "Save Changes", exact: true }).click();
  await expect(settings(page)).toHaveCount(0);
  expect(state.profiles()[0]).toMatchObject({ name: "Updated Tapo" });
  expect(state.profiles()[0]).not.toHaveProperty("autoReconnect");
  expect(state.profiles()[1].name).toBe("Dahua Camera");
  expect(state.profiles()[0]).not.toHaveProperty("password");
  await openSettings(page);
  await page.getByRole("tab", { name: "Display", exact: true }).click();
  await expect(page.getByRole("switch", { name: "Show Detected People", exact: true })).not.toBeChecked();
  await page.getByRole("button", { name: "Cancel", exact: true }).click();
  await page
    .getByRole("region", { name: "My Cameras" })
    .getByRole("button", { name: /^Dahua Camera/ })
    .click();
  await openSettings(page);
  await page.getByRole("tab", { name: "Display", exact: true }).click();
  await expect(page.getByRole("switch", { name: "Show Detected People", exact: true })).toBeChecked();
});

test("line editing, Undo, cancel and resize keep the saved Entry and Exit lines until Save", async ({ page }, info) => {
  const state = await setup(page);
  await page.setViewportSize({ width: 1440, height: 1209 });
  await openSettings(page);
  await page.getByRole("tab", { name: "Counting Area", exact: true }).click();
  await page.getByRole("button", { name: "Edit Counting Area", exact: true }).click();
  const dialog = page.getByRole("dialog", { name: "Edit Counting Area", exact: true });
  const tools = dialog.getByRole("group", { name: "Counting area tools" });
  const undo = tools.getByRole("button", { name: "Undo", exact: true });
  await expect(dialog.getByTestId("counting-lines")).toBeVisible();
  await expect(undo).toBeDisabled();
  await tools.getByRole("button", { name: "Exit", exact: true }).click();
  await tools.getByRole("button", { name: "Add point", exact: true }).click();
  await expect(tools.getByRole("button", { name: "Delete point", exact: true })).toBeEnabled();
  await expect(undo).toBeEnabled();
  await undo.click();
  await expect(tools.getByRole("button", { name: "Delete point", exact: true })).toBeDisabled();
  await tools.getByRole("button", { name: "Add point", exact: true }).click();
  await dialog.getByRole("button", { name: "Use this Area", exact: true }).click();
  // The new point waits in the draft until Save.
  expect(lineAnchors(state.profiles()[0])).toEqual(lineAnchors(camera(1)));
  await page.getByRole("button", { name: "Edit Counting Area", exact: true }).click();
  await page.setViewportSize({ width: 1024, height: 768 });
  await expect(dialog.getByTestId("counting-lines")).toBeVisible();
  await page.screenshot({ path: info.outputPath("counting-area-1024.png"), fullPage: true });
  await tools.getByRole("button", { name: "Entry", exact: true }).click();
  await tools.getByRole("button", { name: "Add point", exact: true }).click();
  await dialog.getByRole("button", { name: "Close Edit Counting Area", exact: true }).click();
  await page.getByRole("dialog", { name: "Discard unsaved changes?" }).getByRole("button", { name: "Discard Changes", exact: true }).click();
  await page.getByRole("button", { name: "Save Changes", exact: true }).click();
  await expect(settings(page)).toHaveCount(0);
  // A running camera takes the new lines straight away, without a restart; the discarded Entry point is not sent.
  const update = state.requests.find(({ path }) => path === "/camera/1/counting-config")!.body as Record<string, { points: unknown[] }>;
  expect(update.exit_line.points).toHaveLength(3);
  expect(update.entry_line.points).toHaveLength(2);
  expect(state.requests.filter(({ path }) => path === "/camera/start" || path.startsWith("/camera/2"))).toHaveLength(0);
});

test("dropdowns and unsaved dialogs dismiss predictably, and maintenance uses real responses", async ({ page }, info) => {
  const state = await setup(page);
  await page.setViewportSize({ width: 1440, height: 1000 });
  await openSettings(page);
  await page.getByRole("combobox", { name: "Camera brand / type" }).click();
  await expect(page.getByRole("listbox")).toHaveCount(1);
  await expect(page.getByRole("listbox", { name: "Camera brand / type" })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("listbox")).toHaveCount(0);
  await expect(settings(page)).toBeVisible();
  await page.getByLabel("Camera Name", { exact: true }).fill("Draft");
  await page.keyboard.press("Escape");
  await page.getByRole("dialog", { name: "Discard unsaved changes?" }).getByRole("button", { name: "Keep Editing" }).click();
  await page.getByRole("tab", { name: "Maintenance", exact: true }).click();
  await page.getByRole("button", { name: "Run Diagnostics", exact: true }).click();
  await expect(page.getByRole("list", { name: "Camera diagnostics" })).toContainText("Raw frame age: 50 ms");
  await page.getByRole("button", { name: "Restore Camera Defaults", exact: true }).click();
  await page.getByRole("dialog", { name: "Restore Camera Defaults", exact: true }).getByRole("button", { name: "Cancel", exact: true }).click();
  expect(lineAnchors(state.profiles()[0])).toEqual(lineAnchors(camera(1)));
  await page.screenshot({ path: info.outputPath("camera-maintenance.png"), fullPage: true });
  await page.getByRole("button", { name: "Remove Camera", exact: true }).click();
  const remove = page.getByRole("dialog", { name: "Remove Camera", exact: true });
  await remove.getByRole("button", { name: "Keep Camera", exact: true }).click();
  expect(state.profiles()).toHaveLength(2);
  await page.getByRole("button", { name: "Reconnect Camera", exact: true }).click();
  await expect.poll(() => state.requests.filter((request) => request.path === "/camera/start").length).toBe(1);
  await page.getByRole("button", { name: "Remove Camera", exact: true }).click();
  await remove.getByRole("button", { name: "Remove Camera", exact: true }).click();
  await expect.poll(() => state.profiles().length).toBe(1);
  expect(state.profiles()[0].id).toBe(2);
});

test("Add Camera keeps the reference form and verifies connection before persisting", async ({ page }, info) => {
  const state = await setup(page);
  await page.setViewportSize({ width: 1440, height: 1024 });
  await page.getByRole("button", { name: "Add Camera", exact: true }).click();
  const modal = page.getByRole("dialog", { name: "Camera Information", exact: true });
  await modal.getByRole("button", { name: "Add Camera", exact: true }).click();
  await expect(modal.getByRole("alert")).toContainText("Camera name");
  await modal.getByLabel("Camera Name", { exact: false }).fill("Gate Camera");
  await expect(modal.getByText("TANAW counts people who cross this camera's Entry and Exit lines.", { exact: false })).toBeVisible();
  await page.screenshot({ path: info.outputPath("add-camera-information.png"), fullPage: true });
  await modal.getByRole("button", { name: "Add Camera", exact: true }).click();
  const connection = page.getByRole("dialog", { name: "Camera Connection", exact: true });
  const ip = connection.getByLabel("Camera IP Address");
  const defaultDark = await page.locator("html").evaluate((element) => element.classList.contains("dark"));
  for (const dark of [false, true]) {
    await page.locator("html").evaluate((element, dark) => element.classList.toggle("dark", dark), dark);
    await page.keyboard.press("Tab");
    for (const label of ["Camera IP Address", "Camera Username", "Camera Password"]) {
      const field = connection.getByLabel(label, { exact: false }).first();
      await field.focus();
      await expect(field).toHaveCSS("outline-width", "2px");
      await expect(field).toHaveCSS("outline-style", "solid");
      await expect(field).toHaveCSS("outline-offset", "-2px");
    }
  }
  await page.locator("html").evaluate((element, dark) => element.classList.toggle("dark", dark), defaultDark);
  await ip.fill("192.168.1.11");
  await expect(connection.getByText("A camera with this IP address is already configured", { exact: false })).toBeVisible();
  await expect(connection.getByRole("button", { name: "Test & Add Camera" })).toBeDisabled();
  await connection.getByLabel("Camera IP Address").fill("192.168.1.30");
  await connection.getByLabel("Camera Username", { exact: false }).fill("operator");
  await connection.getByLabel("Camera Password", { exact: false }).fill("camera-secret");
  state.setFailTest(true);
  await connection.getByRole("button", { name: "Test & Add Camera" }).click();
  await expect(connection.getByText("Camera unreachable")).toBeVisible();
  expect(state.profiles()).toHaveLength(2);
  state.setFailTest(false);
  state.setFailWrite(true);
  await connection.getByRole("button", { name: "Test & Add Camera" }).click();
  await expect(connection.getByText("Camera storage unavailable")).toBeVisible();
  expect(state.profiles()).toHaveLength(2);
  state.setFailWrite(false);
  // While the camera is tested and added, the connection fields cannot change.
  let releaseAddTest = () => {};
  state.holdTest(new Promise<void>((resolve) => (releaseAddTest = resolve)));
  await connection.getByRole("button", { name: "Test & Add Camera" }).click();
  await expect(connection.getByRole("button", { name: "Testing Camera…" })).toBeDisabled();
  for (const label of ["Camera IP Address", "Camera Username", "Camera Password"]) await expect(connection.getByLabel(label, { exact: false })).not.toBeEditable();
  state.holdTest(null);
  releaseAddTest();
  await expect(connection).toHaveCount(0);
  await expect.poll(() => state.profiles().length).toBe(3);
  expect(state.profiles()[2]).toMatchObject({ name: "Gate Camera", zone: "", config: { tripwire: 50 } });
  expect(JSON.stringify(state.profiles())).not.toContain("camera-secret");
});

test("Add Camera text and actions fit in a compact window in both themes", async ({ page }) => {
  await setup(page);
  await page.setViewportSize({ width: 800, height: 500 });
  await page.getByRole("button", { name: "Add Camera", exact: true }).click();
  const modal = page.getByRole("dialog", { name: "Camera Information" });
  const input = modal.getByLabel("Camera Name");
  const brand = modal.getByRole("combobox", { name: "Camera brand / type" });
  const label = modal.locator("label[for='camera-name']");
  const hint = modal.getByText("Example: Main Gate, Lobby, or Park");
  for (const dark of [false, true]) {
    await page.locator("html").evaluate((element, dark) => element.classList.toggle("dark", dark), dark);
    // Type is in rem of the fluid root, which settles at its 15px floor in this compact window.
    expect(await rootFontSize(page)).toBeCloseTo(15, 3);
    await expectRem(label, 0.9375);
    await expectRem(input, 1);
    await expectRem(brand, 1);
    await expectRem(hint, 0.875);
    // DESIGN.md keeps 13px as the smallest text.
    expect(await hint.evaluate((element) => Number.parseFloat(getComputedStyle(element).fontSize))).toBeGreaterThanOrEqual(13);
    await brand.click();
    await expectRem(page.getByRole("option", { name: "Dahua", exact: true }), 1);
    await brand.press("Escape");
    await expect(modal.getByRole("button", { name: "Cancel" })).toBeInViewport({ ratio: 1 });
    await expect(modal.getByRole("button", { name: "Add Camera" })).toBeInViewport({ ratio: 1 });
  }
  await input.fill("Gate Camera");
  await modal.getByRole("button", { name: "Add Camera" }).click();
  const connection = page.getByRole("dialog", { name: "Camera Connection" });
  await expectRem(connection.getByLabel("Camera IP Address"), 1);
  await expect(connection.getByRole("button", { name: "Test & Add Camera" })).toBeInViewport({ ratio: 1 });
});

test("Counting Area has no counting switch and saving keeps the camera counting", async ({ page }) => {
  const state = await setup(page);
  await openSettings(page);
  await page.getByRole("tab", { name: "Counting Area", exact: true }).click();
  await expect(settings(page).getByRole("switch")).toHaveCount(0);
  await expect(settings(page).getByRole("button", { name: "Edit Counting Area" })).toBeVisible();
  await page.getByRole("tab", { name: "Information", exact: true }).click();
  await page.getByLabel("Camera Name", { exact: true }).fill("Front Door");
  await page.getByRole("button", { name: "Save Changes", exact: true }).click();
  await expect(settings(page)).toHaveCount(0);
  expect(state.profiles()[0].name).toBe("Front Door");
  expect(state.requests.filter((value) => value.path.endsWith("/stop"))).toHaveLength(0);
  expect(lineAnchors(state.profiles()[0])).toEqual(lineAnchors(camera(1)));
  expect(lineAnchors(state.profiles()[1])).toEqual(lineAnchors(camera(2)));
});

test("unsaved navigation can be cancelled without retaining a stale navigation action", async ({ page }) => {
  const state = await setup(page);
  await openSettings(page);
  await page.getByLabel("Camera Name", { exact: true }).fill("Unsaved camera");
  await page.locator('[data-topbar-navigation="dashboard"]').click();
  const confirm = page.getByRole("dialog", { name: "Discard unsaved changes?" });
  await expect(confirm).toBeVisible();
  await expect(page).toHaveURL(/enterprise\/cameras/);
  await confirm.getByRole("button", { name: "Keep Editing" }).click();
  await page.getByRole("button", { name: "Cancel", exact: true }).click();
  await confirm.getByRole("button", { name: "Discard Changes" }).click();
  await expect(settings(page)).toHaveCount(0);
  await expect(page).toHaveURL(/enterprise\/cameras/);
  expect(state.profiles()[0].name).toBe("Tapo Camera");
  await openSettings(page);
  await page.getByLabel("Camera Name", { exact: true }).fill("Another draft");
  await page.locator('[data-topbar-navigation="reports"]').click();
  await confirm.getByRole("button", { name: "Discard Changes" }).click();
  await expect(page).toHaveURL(/enterprise\/reports/);
  expect(state.profiles()[0].name).toBe("Tapo Camera");
});

test("camera settings tabs, scoped display saves, cancellation, editor undo and responsive layout", async ({ page }, testInfo) => {
  test.setTimeout(90_000);
  const state = await setup(page);
  await page.setViewportSize({ width: 1440, height: 1024 });
  await switchTheme(page, "light");
  await page.goto("/#/enterprise/cameras");
  await page.getByRole("button", { name: "Edit configuration" }).click();
  const cameraSettings = settings(page);
  await expect(cameraSettings).toBeVisible();
  await expect(cameraSettings.getByRole("tab")).toHaveCount(5);
  await page.screenshot({ path: testInfo.outputPath("camera-information.png"), fullPage: true });
  await cameraSettings.getByRole("textbox", { name: "Camera Name", exact: true }).fill("");
  await cameraSettings.getByRole("button", { name: "Save Changes", exact: true }).click();
  await expect(cameraSettings.getByRole("alert")).toContainText("Enter a camera name between 2 and 120 characters.");
  await expect(cameraSettings.getByRole("textbox", { name: "Camera Name", exact: true })).toBeFocused();
  await cameraSettings.getByRole("textbox", { name: "Camera Name", exact: true }).fill("Unsaved name");
  await cameraSettings.getByRole("button", { name: "Cancel", exact: true }).click();
  await page.getByRole("dialog", { name: "Discard unsaved changes?" }).getByRole("button", { name: "Discard Changes", exact: true }).click();
  expect(state.profiles()[0].name).toBe("Tapo Camera");
  await page.getByRole("button", { name: "Edit configuration" }).click();
  await expect(cameraSettings.getByRole("textbox", { name: "Camera Name", exact: true })).toHaveValue("Tapo Camera");
  for (const tab of ["Connection", "Counting Area", "Display", "Maintenance"]) {
    await cameraSettings.getByRole("tab", { name: tab, exact: true }).click();
    await expect(cameraSettings.getByRole("tab", { name: tab, exact: true })).toHaveAttribute("aria-selected", "true");
    await page.screenshot({ path: testInfo.outputPath("camera-" + tab.replaceAll(" ", "-") + ".png"), fullPage: true });
  }
  await cameraSettings.getByRole("button", { name: "Reconnect Camera", exact: true }).click();
  await expect.poll(() => state.requests.filter(({ path }) => path === "/camera/start").length).toBe(1);
  await expect(cameraSettings.getByRole("button", { name: "Run Diagnostics", exact: true })).toBeEnabled();
  await cameraSettings.getByRole("button", { name: "Run Diagnostics", exact: true }).click();
  await expect(cameraSettings.getByRole("list", { name: "Camera diagnostics" })).toBeVisible();
  await cameraSettings.getByRole("button", { name: "Restore Camera Defaults", exact: true }).click();
  const reset = page.getByRole("dialog", { name: "Restore Camera Defaults", exact: true });
  await expect(reset).toBeVisible();
  await reset.getByRole("button", { name: "Cancel", exact: true }).click();
  await cameraSettings.getByRole("tab", { name: "Display", exact: true }).click();
  const people = cameraSettings.getByRole("switch", { name: "Show Detected People" });
  await people.click();
  await expect(people).toHaveAttribute("aria-checked", "false");
  await cameraSettings.getByRole("button", { name: "Save Changes", exact: true }).click();
  await expect(page.getByRole("button", { name: "Edit configuration" })).toBeVisible();
  await page.getByRole("button", { name: "Edit configuration" }).click();
  await cameraSettings.getByRole("tab", { name: "Display", exact: true }).click();
  await expect(people).toHaveAttribute("aria-checked", "false");
  await people.click();
  await cameraSettings.getByRole("button", { name: "Cancel", exact: true }).click();
  await page.getByRole("dialog", { name: "Discard unsaved changes?" }).getByRole("button", { name: "Discard Changes", exact: true }).click();
  await page.getByRole("button", { name: "Edit configuration" }).click();
  await cameraSettings.getByRole("tab", { name: "Display", exact: true }).click();
  await expect(people).toHaveAttribute("aria-checked", "false");
  await cameraSettings.getByRole("tab", { name: "Counting Area", exact: true }).click();
  await cameraSettings.getByRole("button", { name: "Edit Counting Area", exact: true }).click();
  const editor = page.getByRole("dialog", { name: "Edit Counting Area", exact: true });
  await expect(editor).toBeVisible();
  const undo = editor.getByRole("button", { name: "Undo", exact: true });
  await expect(undo).toBeDisabled();
  await editor.getByRole("button", { name: "Add point", exact: true }).click();
  await expect(undo).toBeEnabled();
  await undo.click();
  await expect(undo).toBeDisabled();
  await expect(editor.getByRole("button", { name: "Use this Area", exact: true })).toBeEnabled();
  await page.screenshot({ path: testInfo.outputPath("camera-counting-editor.png"), fullPage: true });
  await editor.press("Escape");
  await expect(editor).toHaveCount(0);
  for (const width of [1024, 760, 430]) {
    await page.setViewportSize({ width, height: 900 });
    await expect(cameraSettings.getByRole("button", { name: "Save Changes", exact: true })).toBeVisible();
    await expect.poll(() => cameraSettings.evaluate((el) => el.scrollWidth <= el.clientWidth + 1)).toBe(true);
    await page.screenshot({ path: testInfo.outputPath("camera-settings-" + width + ".png"), fullPage: true });
  }
});

// Design review capture (DESIGN.md), tagged @design-capture: run it with `npm run capture:design`.
test("captures Dashboard and Camera Setup for design review", { tag: "@design-capture" }, async ({ page }) => {
  const folder = process.env.TANAW_DESIGN_CAPTURE;
  test.skip(!folder, "Run design captures with npm run capture:design.");
  test.setTimeout(120_000);
  await page.setViewportSize({ width: 1440, height: 1000 });
  await setup(page);
  for (const theme of ["light", "dark"] as const) {
    await switchTheme(page, theme);
    await page.goto("/#/enterprise/dashboard");
    await expect(page.getByRole("heading", { name: "Dashboard", exact: true })).toBeVisible({ timeout: 20_000 });
    await page.screenshot({ path: `${folder}/dashboard-${theme}.png`, fullPage: true });
    await page.goto("/#/enterprise/cameras");
    await expect(page.getByRole("heading", { name: "Live Metrics", exact: true })).toBeVisible({ timeout: 20_000 });
    // Wait for live video and counts, so the capture shows the running camera.
    await expect(page.locator(".camera-preview-state")).toHaveClass(/is-hidden/);
    await expect(page.getByRole("region", { name: "Live Metrics" }).getByText("12", { exact: true })).toBeVisible();
    await page.screenshot({ path: `${folder}/cameras-${theme}.png` });
    await page.getByRole("button", { name: "Edit configuration" }).click();
    await expect(settings(page)).toBeVisible();
    await page.screenshot({ path: `${folder}/camera-settings-${theme}.png` });
    await settings(page).getByRole("tab", { name: "Counting Area", exact: true }).click();
    await page.screenshot({ path: `${folder}/camera-counting-area-${theme}.png` });
    await page.goto("/#/enterprise/developer-settings");
    await expect(page.getByRole("heading", { name: "Developer Settings", exact: true })).toBeVisible();
    await page.screenshot({ path: `${folder}/developer-settings-${theme}.png`, fullPage: true });
  }
});
