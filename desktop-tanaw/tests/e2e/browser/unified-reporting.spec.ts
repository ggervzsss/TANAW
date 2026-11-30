import { readFileSync } from "node:fs";
import { expect, test, type Page } from "@playwright/test";
import { mlResponse, mockMlRequest, switchTheme } from "./support/preload";

const parkClassification = { code: "411", typeCode: "4", type: "Sports and Recreational Facilities", category: "Parks", portfolioCategory: "Leisure and Entertainment Tourism", ntdpCode: "TD409" };

test.describe.configure({ timeout: 60_000 });
const fixtures = Object.fromEntries(
  ["open-space", "entrance-exit", "mixed", "corrected-open-space"].map((mode) => [
    mode,
    JSON.parse(readFileSync(new URL(`../../../ml-service/tests/fixtures/reports/${mode}-establishment-report.json`, import.meta.url), "utf8")),
  ]),
);
const user = { id: "report-operator", email: "reports@example.test", role: "enterprise", name: "Park Operator", enterpriseId: "park-fixture", enterpriseName: "Park", attraction: parkClassification };

async function setup(page: Page, mode: "open_space" | "entrance_exit" | "mixed", revision = false, recoverBackup = false) {
  let signedIn = false;
  const frozen = fixtures[mode.replaceAll("_", "-")];
  const fixture = revision ? fixtures["corrected-open-space"] : frozen;
  const counting = structuredClone(fixture.counting);
  const checkpoint = { version: 1, businessDate: "2026-11-02", balance: 2, throughAt: "2026-11-02T01:45:00Z" };
  const affectedDay = counting.days[0];
  if (recoverBackup) affectedDay.business_date = checkpoint.businessDate;
  let backupRevision: number | null = null;
  let restoreRequests = 0;
  const metrics = { entries: fixture.entries, exits: fixture.exits, peak_occupancy: fixture.peak_occupancy, unique_count: fixture.unique_count };
  const payloadMetrics = { entries: metrics.entries, exits: metrics.exits, peak: metrics.peak_occupancy, unique: metrics.unique_count };
  const profile = (id: number, analysisMode: string) => ({
    id,
    name: `Camera ${id}`,
    zone: "Park",
    analysisMode,
    status: "stopped",
    rtsp: "rtsp://192.168.1.10/stream2",
    cameraHost: "192.168.1.10",
    confidence: 0.35,
    processingProfile: "auto",
    config: { tripwire: 50, reverse: false, roi: { top: 0, left: 0, width: 100, height: 100 } },
    openSpace: null,
  });
  let saved: Record<string, unknown> | null = revision ? { ...frozen, sync_status: "synced" } : null;
  const submissions: Record<string, unknown>[] = [];
  const uploads: Record<string, unknown>[] = [];
  const drafts = new Map<string, unknown>();
  let uploadAvailable = false;
  let uploadWait = Promise.resolve();
  let localSaveAvailable = true;
  let sampleRequests = 0;
  await page.clock.install({ time: new Date("2026-11-02T02:00:00Z") });
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.route("**/auth/login", (route) => {
    signedIn = true;
    return route.fulfill({ json: { token: "report-token", user } });
  });
  await page.route("**/auth/session", (route) => route.fulfill({ status: signedIn ? 200 : 401, json: signedIn ? { token: "report-token", user } : { detail: "Sign in" } }));
  await page.route("**/auth/me", (route) => route.fulfill({ json: user }));
  await page.route("**/operational/**", async (route) => {
    const path = new URL(route.request().url()).pathname;
    if (recoverBackup && path.endsWith("/desktop/backup")) {
      return route.request().method() === "GET"
        ? route.fulfill({ json: {
          schemaVersion: 2, enterpriseId: user.enterpriseId, revision: 1, deviceId: "previous-desktop",
          capturedAt: checkpoint.throughAt, receivedAt: checkpoint.throughAt, doorwayCheckpoint: checkpoint,
          days: [{ businessDate: checkpoint.businessDate, finalized: false, metrics: affectedDay }],
        } })
        : route.fulfill({ status: 503, json: { detail: "Offline test upload" } });
    }
    if (path.endsWith("/desktop/report-submissions")) {
      uploads.push(route.request().postDataJSON());
      await uploadWait;
      return route.fulfill({ status: uploadAvailable ? 202 : 503, json: uploadAvailable ? {} : { detail: "Offline test" } });
    }
    if (revision && path.endsWith("/reports/intake"))
      return route.fulfill({
        json: [
          {
            id: "cloud-one",
            enterpriseId: user.enterpriseId,
            enterprise: "Park",
            category: "Parks",
            attraction: parkClassification,
            barangay: "Poblacion",
            month: "October",
            period: frozen.period,
            submitted: frozen.submitted_at,
            submittedAt: frozen.submitted_at,
            status: "Returned",
            code: frozen.report_id,
            metrics: { entry: frozen.entries, exit: frozen.exits, peak: frozen.peak_occupancy, unique: frozen.unique_count },
            payload: frozen.payload,
            remarks: "Review additional qualifying observation",
          },
        ],
      });
    if (path.endsWith("/desktop/sample-preparation")) return route.fulfill({ json: null });
    return route.fulfill({ json: [] });
  });
  await mockMlRequest(page, "*", (request) => {
    const path = new URL(request.url).pathname;
    const reply = (body: unknown, status = 200) => mlResponse({ status, body: JSON.stringify(body) });
    // Without a backend sample dataset, nothing synthetic may enter the local ledger.
    if (path === "/sample/prepare") sampleRequests += 1;
    if (path === "/context/enterprise") return reply({ enterprise_id: user.enterpriseId, enterprise_name: user.enterpriseName });
    if (path === "/cameras") return reply(mode === "mixed" ? [profile(1, "entrance_exit"), profile(2, "open_space")] : [profile(1, mode)]);
    if (path === "/cameras/runtime")
      return reply({ enterprise_id: user.enterpriseId, cameras: [], pending_camera_ids: [], active_camera_count: 0, max_configured_cameras: 6, max_concurrent_cameras: 6, enterprise_occupancy: 0 });
    if (path === "/health")
      return reply({
        status: "ok",
        service_version: "fixture",
        api_contract_version: 7,
        reid_tasks_completed: 0,
        reid_tasks_failed: 0,
        reid_tasks_empty: 0,
        reid_evidence_degraded: false,
        quality_reid_tasks_completed: 0,
        quality_reid_tasks_failed: 0,
        quality_reid_tasks_empty: 0,
        quality_reid_evidence_degraded: false,
        tripwire_hot_update: true,
        running: false,
        active_camera_count: 0,
        max_configured_cameras: 6,
        max_concurrent_cameras: 6,
      });
    if (recoverBackup && path === "/backup/local") {
      return reply({
        schema_version: 2, enterprise_id: user.enterpriseId, ledger_id: "0".repeat(32), pending_upload: null,
        doorway_checkpoint: null, days: [], drafts: [], submissions: [], cameras: [],
        state: { reconciled: backupRevision !== null, server_revision: backupRevision },
      });
    }
    if (recoverBackup && path === "/backup/local/ledger/restore") {
      const { server_revision, days } = JSON.parse(request.body!);
      backupRevision = server_revision;
      restoreRequests += 1;
      Object.assign(affectedDay, days[0].metrics, { dedup_restarted_after_restore: true });
      return reply({ restored: true, days: 1, drafts: 0, submissions: 0, cameras: 0, custom_cameras: 0 });
    }
    if (path === "/metrics/establishment/summary") return reply(counting);
    if (path === "/metrics/telemetry-snapshot")
      return reply({
        watermark: { enterprise_id: user.enterpriseId, ledger_id: "fixture-ledger", event_id_through: "0" },
        summary: counting,
        current_occupancy: 2,
        unsubmitted_events: 0,
        unsynced_events: 0,
      });
    if (path === "/metrics/mark-synced") return reply({ updated: 0 });
    if (path === "/metrics/establishment/live")
      return reply({ enterprise_id: user.enterpriseId, occupancy: 2, partial_occupancy: 2, state: "estimated", contributions: [], missing_camera_ids: [], excluded_camera_ids: [] });
    if (path === "/metrics/establishment/periods") return reply([{ period: "October 2026", metrics, counting }]);
    if (path.startsWith("/reports/drafts/")) {
      if (request.method === "GET") return reply(drafts.get(path) ?? null);
      if (request.method === "DELETE") {
        drafts.delete(path);
        return reply({ updated: 1 });
      }
      const body = JSON.parse(request.body!);
      drafts.set(path, body);
      return reply(body);
    }
    if (path === "/reports/local-submit") {
      const body = JSON.parse(request.body!);
      submissions.push(body);
      if (!localSaveAvailable) return reply({ detail: "Local save unavailable" }, 503);
      expect(body.expected_snapshot_version).toBe(counting.snapshot_version);
      expect(body.payload.attractionCode).toBe("411");
      expect(body.metrics).toEqual(metrics);
      const reportPayload = { ...body.payload, counting, metrics: payloadMetrics };
      saved = { ...fixture, ...metrics, report_id: body.report_id, submission_id: body.request_id, notes: body.notes, payload: reportPayload, counting, synced_at: null };
      return reply(saved);
    }
    if (path === "/reports/local") return reply(saved ? [saved] : []);
    if (path === "/reports/local/pending") return reply({ submissions: saved?.sync_status === "pending_cloud_sync" ? [saved] : [], next_after: null });
    if (request.method === "GET" && path.startsWith("/reports/local/")) {
      const [, , , reportId, , submissionId] = path.split("/").map(decodeURIComponent);
      return reply(saved?.report_id === reportId && saved?.submission_id === submissionId ? saved : null);
    }
    if (path.endsWith("/synced")) {
      saved = { ...saved, sync_status: "synced" };
      return reply({ updated: 1 });
    }
    return reply({ detail: `Unconfigured ${path}` }, 503);
  });
  await page.goto("/#/login");
  await page.getByPlaceholder("Enter username or registered email").fill(user.email);
  await page.getByPlaceholder("Enter your password").fill("Report fixture password");
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page).toHaveURL(/#\/enterprise\/dashboard$/);
  await page.getByRole("button", { name: "Reports", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Reports", exact: true })).toBeVisible({ timeout: 20_000 });
  await page.getByRole("tab", { name: "Reports History", exact: true }).click();
  return {
    counting,
    submissions,
    uploads,
    getSaved: () => saved,
    getSampleRequests: () => sampleRequests,
    getRestoreRequests: () => restoreRequests,
    enableUpload: () => {
      uploadAvailable = true;
    },
    setLocalSaveAvailable: (available: boolean) => { localSaveAvailable = available; },
    holdUpload: (until: Promise<void>) => { uploadWait = until; },
  };
}

test("shows the restore disclosure on the affected Reports day in both themes", async ({ page }, testInfo) => {
  const state = await setup(page, "mixed", false, true);
  await expect.poll(state.getRestoreRequests).toBe(1);
  await page.getByRole("tab", { name: "Create Reports", exact: true }).click();
  const note = page.getByText(/TANAW restarted same-day visitor matching/);
  for (const theme of ["light", "dark"] as const) {
    await switchTheme(page, theme);
    await expect(note).toBeVisible();
    await page.locator(".report-visitor-heading").screenshot({ path: testInfo.outputPath(`restore-disclosure-${theme}.png`) });
  }
  await page.getByRole("button", { name: /Selected day: November 2, 2026/ }).click();
  await page.getByRole("button", { name: /November 1, 2026, no visitors recorded/ }).click();
  await expect(note).toHaveCount(0);
});

for (const mode of ["open_space", "entrance_exit", "mixed"] as const) {
  test(`${mode} uses one form, frozen preview and offline report upload`, async ({ page }, testInfo) => {
    const state = await setup(page, mode);
    const row = page.locator("tbody tr").filter({ hasText: "October 2026" });
    await row.click();
    await expect(page.getByRole("dialog", { name: "Review Report Form", exact: true })).toBeVisible();
    await page.keyboard.press("Escape");
    await page.getByRole("tab", { name: "Create Reports", exact: true }).click();
    await page.getByText("Report details, notes and camera evidence", { exact: true }).click();
    const basis = page.getByRole("region", { name: "Establishment counting basis" });
    await expect(basis).toContainText("One establishment total from both camera modes");
    await expect(basis).toContainText("someone returning on another day can contribute again");
    await expect(basis).toContainText(mode === "open_space" ? "Not measured" : "4");
    await expect(page.getByRole("status", { name: "System unique visitor count" })).toHaveText("2");
    // TANAW fills This City; visitors entered for other origins are deducted from it.
    await expect(page.getByRole("button", { name: /Selected day: October 10, 2026/ })).toBeVisible();
    await expect(page.getByLabel("This City Total", { exact: true })).toHaveText("2");
    // TANAW's male/female estimate of the day's unique visitors fills This City.
    await expect(page.getByLabel("This City Male", { exact: true })).toHaveText("1");
    await expect(page.getByLabel("This City Female", { exact: true })).toHaveText("1");
    await expect(page.getByRole("button", { name: "Submit Report", exact: true })).toBeDisabled();
    await page.getByRole("textbox", { name: "Other City Male", exact: true }).fill("1");
    await expect(page.getByLabel("This City Total", { exact: true })).toHaveText("1");
    await expect(page.getByLabel("This City Male", { exact: true })).toHaveText("0");
    await expect(page.getByLabel("This City Female", { exact: true })).toHaveText("1");
    await expect(page.locator(".report-origin-table tfoot td").last()).toHaveText("2");
    await page.getByRole("button", { name: "Submit Report", exact: true }).click();
    await page.getByRole("button", { name: "Yes, Submit", exact: true }).click();
    await expect.poll(() => state.submissions.length).toBe(1);
    await expect.poll(() => state.getSaved()?.sync_status).toBe("pending_cloud_sync");
    await expect(page.getByRole("button", { name: "Yes, Submit", exact: true })).toHaveCount(0);
    await expect(page.locator(".tanaw-toast--warning")).toContainText("was saved on this device");
    await expect(page.locator(".tanaw-toast--success").filter({ hasText: "Report submitted successfully" })).toHaveCount(0);
    expect(state.uploads.length).toBeGreaterThan(0);
    expect(state.uploads[0].payload).toMatchObject({
      counting: { snapshot_version: state.counting.snapshot_version },
      metrics: { unique: 2 },
      demo: { thisProvMale: "1", thisProvFemale: "1", thisProvUnspecified: "0" },
      var1: { thisCityMale: "0", thisCityFemale: "1", thisCityUnspecified: "0" },
      origins: { "2026-10-10": { otherCity: { male: 1, female: 0 } } },
    });
    expect(state.uploads[0].entries).toBe(mode === "open_space" ? null : 3);
    expect(state.uploads[0].exits).toBe(mode === "open_space" ? null : 4);
    await expect(page.getByText("Open Space reporting is not available")).toHaveCount(0);
    const savedRow = page.locator("tbody tr").filter({ hasText: String(state.getSaved()!.report_id) });
    await page.getByRole("tab", { name: "Reports History", exact: true }).click();
    await savedRow.getByRole("button", { name: /View/ }).click();
    const preview = page.getByRole("dialog", { name: "Review Report Form", exact: true });
    await expect(preview.getByText("411 - Parks", { exact: true })).toBeVisible();
    await preview.getByText("Report details and camera evidence", { exact: true }).click();
    await expect(preview.getByRole("region", { name: "Establishment counting basis" })).toContainText(mode === "open_space" ? "Not measured" : "4");
    const downloadEvent = page.waitForEvent("download");
    await preview.getByRole("button", { name: /Download/ }).click();
    const download = await downloadEvent;
    await download.saveAs(testInfo.outputPath(`${mode}-unified-report.pdf`));
    await page.screenshot({ path: testInfo.outputPath(`${mode}-unified-preview.png`) });
    await preview.getByRole("button", { name: "Close preview", exact: true }).click();
    const firstUpload = state.uploads[0];
    state.enableUpload();
    await page.evaluate(() => window.dispatchEvent(new Event("tanaw:desktop-report-submitted")));
    await expect.poll(() => state.getSaved()?.sync_status, { timeout: 20_000 }).toBe("synced");
    expect(state.uploads.at(-1)?.submissionId).toBe(firstUpload.submissionId);
    expect(state.uploads.at(-1)?.uniqueCount).toBe(2);
    expect(state.submissions).toHaveLength(1);
    expect(state.getSampleRequests()).toBe(0);
  });
}

test("returned reports keep the old snapshot until counts are explicitly refreshed", async ({ page }) => {
  const state = await setup(page, "open_space", true);
  await page.locator("tbody tr").filter({ hasText: "REP-FIXTURE" }).click();
  await expect(page.getByRole("dialog", { name: "Review Report Form", exact: true })).toBeVisible();
  await page.keyboard.press("Escape");
  await page.getByRole("tab", { name: "Create Reports", exact: true }).click();
  await expect(page.getByRole("button", { name: "Resubmit Report", exact: true })).toBeVisible();
  await expect(page.getByRole("status", { name: "System unique visitor count" })).toHaveText("2");
  await expect(page.locator(".report-origin-table tfoot td").last()).toHaveText("2");
  await page.getByRole("button", { name: "Refresh reconciled counts for this revision", exact: true }).click();
  await expect(page.getByRole("status", { name: "System unique visitor count" })).toHaveText("3");
  await expect(page.getByRole("button", { name: "Resubmit Report", exact: true })).toBeDisabled();
  await page.getByRole("button", { name: "All from This City", exact: true }).click();
  await expect(page.getByLabel("This City Total", { exact: true })).toHaveText("3");
  await expect(page.locator(".report-origin-table tfoot td").last()).toHaveText("3");
  await page.getByRole("button", { name: "Resubmit Report", exact: true }).click();
  await page.getByRole("button", { name: "Yes, Submit", exact: true }).click();
  await expect.poll(() => state.submissions.length).toBe(1);
  expect(state.submissions[0].report_id).toBe("REP-FIXTURE");
  expect(state.submissions[0].request_id).not.toBe(fixtures["open-space"].submission_id);
  expect(state.submissions[0].payload).toMatchObject({ status: "Resubmitted" });
  expect(state.submissions[0].metrics).toMatchObject({ unique_count: 3 });
  expect(state.submissions[0].expected_snapshot_version).toBe(fixtures["corrected-open-space"].counting.snapshot_version);
  expect(state.getSaved()?.unique_count).toBe(3);
});

test("reports validation, failed saving and confirmed upload without duplicate feedback", async ({ page }) => {
  const state = await setup(page, "open_space");
  await page.setViewportSize({ width: 1050, height: 760 });
  await switchTheme(page, "dark");
  await page.locator("tbody tr").filter({ hasText: "October 2026" }).click();
  await expect(page.getByRole("dialog", { name: "Review Report Form", exact: true })).toBeVisible();
  await page.keyboard.press("Escape");
  await page.getByRole("tab", { name: "Create Reports", exact: true }).click();
  const submit = page.getByRole("button", { name: "Submit Report", exact: true });
  const success = page.locator(".tanaw-toast--success").filter({ hasText: "Report submitted successfully" });
  const warning = page.locator(".tanaw-toast--warning");
  const failure = page.locator(".tanaw-toast--error").filter({ hasText: "Report submission failed" });
  await expect(submit).toHaveAttribute("aria-disabled", "true");
  await submit.press("Enter");
  await submit.press("Enter");
  await expect(warning).toHaveCount(1);
  await expect(warning.getByRole("status")).toBeVisible();
  await expect(page.getByRole("dialog", { name: "Confirm Submission" })).toHaveCount(0);
  expect(state.submissions).toHaveLength(0);
  await warning.getByRole("button", { name: "Dismiss notification" }).click();
  await expect(warning).toHaveCount(0);

  await page.getByRole("textbox", { name: "Other City Male", exact: true }).fill("1");
  state.setLocalSaveAvailable(false);
  await submit.click();
  const confirm = page.getByRole("button", { name: "Yes, Submit", exact: true });
  await confirm.click();
  await expect(failure.getByRole("alert")).toHaveText("Report submission failed. Please try again.");
  await expect(success).toHaveCount(0);
  expect(state.uploads).toHaveLength(0);
  expect(state.submissions).toHaveLength(1);

  state.setLocalSaveAvailable(true);
  state.enableUpload();
  let releaseUpload!: () => void;
  state.holdUpload(new Promise<void>((resolve) => { releaseUpload = resolve; }));
  try {
    await confirm.evaluate((button: HTMLButtonElement) => {
      button.click();
      button.click();
    });
    await expect.poll(() => state.uploads.length).toBe(1);
    await expect(success).toHaveCount(0);
    await expect(page.getByRole("button", { name: "Submitting…" })).toBeDisabled();
  } finally {
    releaseUpload();
  }
  await expect(success.getByRole("status")).toHaveText(`Report submitted successfully. Reference ${state.getSaved()!.report_id}.`);
  await expect(success).toHaveCount(1);
  expect(state.submissions).toHaveLength(2);
  expect(state.submissions[0].request_id).toBe(state.submissions[1].request_id);
  await expect(success).toHaveCSS("pointer-events", "none");
  await switchTheme(page, "light");
  await expect(success.getByRole("button", { name: "Dismiss notification" })).toBeEnabled();
});

test("report filters, preview and responsive workspace retain the existing layout", async ({ page }, testInfo) => {
  await setup(page, "mixed", true);
  await switchTheme(page, "light");
  const search = page.getByRole("searchbox", { name: "Search reports" });
  await page.locator(".report-history-search > button").click();
  await search.fill("not-a-report");
  await expect(page.getByText("No matching reports found.", { exact: true })).toBeVisible();
  await search.fill("REP-FIXTURE");
  await expect(page.locator("tbody tr").filter({ hasText: "REP-FIXTURE" })).toHaveCount(1);
  await search.fill("");
  await page.getByRole("combobox", { name: "Filter reports by status" }).click();
  await page.getByRole("option", { name: "Returned for Revision", exact: true }).click();
  await expect(page.locator("tbody tr").filter({ hasText: "REP-FIXTURE" })).toHaveCount(1);
  await page.getByRole("combobox", { name: "Filter reports by status" }).click();
  await page.getByRole("option", { name: "All Statuses", exact: true }).click();
  await page.screenshot({ path: testInfo.outputPath("reports-desktop.png"), fullPage: true });
  for (const width of [1024, 760, 430]) {
    await page.setViewportSize({ width, height: 900 });
    const workspace = page.locator("[data-reports-surface='var1-workspace']");
    await expect.poll(() => workspace.evaluate((element) => element.scrollWidth <= element.clientWidth + 1)).toBe(true);
    await page.screenshot({ path: testInfo.outputPath("reports-" + width + ".png"), fullPage: true });
  }
});

// Design review capture (DESIGN.md), tagged @design-capture: run it with `npm run capture:design`.
test("captures Reports for design review", { tag: "@design-capture" }, async ({ page }) => {
  const folder = process.env.TANAW_DESIGN_CAPTURE;
  test.skip(!folder, "Run design captures with npm run capture:design.");
  test.setTimeout(120_000);
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.setViewportSize({ width: 1440, height: 1000 });
  await setup(page, "mixed", true);
  for (const theme of ["light", "dark"] as const) {
    await switchTheme(page, theme);
    await expect(page.getByRole("heading", { name: "Reports", exact: true })).toBeVisible({ timeout: 20_000 });
    await page.getByRole("tab", { name: "Reports History", exact: true }).click();
    await page.screenshot({ path: `${folder}/reports-history-${theme}.png`, fullPage: true });
    await page.getByRole("tab", { name: "Create Reports", exact: true }).click();
    await page.screenshot({ path: `${folder}/reports-create-${theme}.png`, fullPage: true });
  }
});
