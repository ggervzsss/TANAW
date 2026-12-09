import { readFileSync } from "node:fs";
import { expect, test, type Page } from "@playwright/test";
import { mlResponse, mockMlRequest, switchTheme } from "./support/preload";
import { openReportMonth } from "../support/reports";

const parkClassification = { code: "411", typeCode: "4", type: "Sports and Recreational Facilities", category: "Parks", portfolioCategory: "Leisure and Entertainment Tourism", ntdpCode: "TD409" };

test.describe.configure({ timeout: 60_000 });
const fixture = JSON.parse(readFileSync(new URL("../../../ml-service/tests/fixtures/reports/entrance-exit-establishment-report.json", import.meta.url), "utf8"));
const user = { id: "report-operator", email: "reports@example.test", role: "enterprise", name: "Park Operator", enterpriseId: "park-fixture", enterpriseName: "Park", attraction: parkClassification };

const ONE_REPORT_PER_MONTH = "A report for October 2026 has already been submitted. An enterprise sends one report per reporting month, and a submitted report cannot be replaced.";

/**
 * `submitted` starts with October 2026 already reported, both on this device and in TANAW.
 * `recoverBackup` starts from an empty device with a format-2 backup of today on the server.
 * `notifications` are the ones TANAW sends this enterprise, such as a staff reminder.
 */
async function setup(page: Page, submitted = false, recoverBackup = false, notifications: Record<string, unknown>[] = []) {
  let signedIn = false;
  const counting = structuredClone(fixture.counting);
  const checkpoint = { version: 1, businessDate: "2026-11-02", balance: 2, throughAt: "2026-11-02T01:45:00Z" };
  const affectedDay = counting.days[0];
  if (recoverBackup) affectedDay.business_date = checkpoint.businessDate;
  let backupRevision: number | null = null;
  let restoreRequests = 0;
  const metrics = { entries: fixture.entries, exits: fixture.exits, peak_occupancy: fixture.peak_occupancy, unique_count: fixture.unique_count };
  const payloadMetrics = { entries: metrics.entries, exits: metrics.exits, peak: metrics.peak_occupancy, unique: metrics.unique_count };
  const profile = (id: number) => ({
    id,
    name: `Camera ${id}`,
    zone: "Park",
    status: "stopped",
    rtsp: "rtsp://192.168.1.10/stream2",
    cameraHost: "192.168.1.10",
    confidence: 0.35,
    processingProfile: "auto",
    config: { tripwire: 50, reverse: false, roi: { top: 0, left: 0, width: 100, height: 100 } },
  });
  let saved: Record<string, unknown> | null = submitted ? { ...fixture, sync_status: "synced" } : null;
  // TANAW's copy of the already-reported month, waiting for Staff review.
  const cloudReport = {
    id: "cloud-one",
    enterpriseId: user.enterpriseId,
    enterprise: "Park",
    category: "Parks",
    attraction: parkClassification,
    barangay: "Poblacion",
    month: "October",
    period: fixture.period,
    submitted: fixture.submitted_at,
    submittedAt: fixture.submitted_at,
    status: "Pending Review",
    code: fixture.report_id,
    metrics: { entry: fixture.entries, exit: fixture.exits, peak: fixture.peak_occupancy, unique: fixture.unique_count },
    payload: fixture.payload,
    remarks: null,
  };
  const submissions: Record<string, unknown>[] = [];
  const uploads: Record<string, unknown>[] = [];
  const drafts = new Map<string, unknown>();
  // Origins a saved draft already holds, for days that need fixing before submitting.
  let seededOrigins: Record<string, unknown> | null = null;
  let uploadAvailable = false;
  let uploadRefusal: string | null = null;
  let uploadWait = Promise.resolve();
  let localSaveAvailable = true;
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
    if (path.endsWith("/desktop/report-submissions") && route.request().method() === "GET") return route.fulfill({ json: submitted ? [cloudReport] : [] });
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
      if (uploadRefusal) return route.fulfill({ status: 409, json: { detail: uploadRefusal } });
      return route.fulfill({ status: uploadAvailable ? 202 : 503, json: uploadAvailable ? {} : { detail: "Offline test" } });
    }
    if (submitted && path.endsWith("/reports/intake")) return route.fulfill({ json: [cloudReport] });
    if (path.endsWith("/notifications")) return route.fulfill({ json: notifications });
    const read = /\/notifications\/([^/]+)$/.exec(path);
    if (read) return route.fulfill({ json: { ...notifications.find((item) => item.id === read[1]), readAt: "2026-11-02T02:05:00Z" } });
    return route.fulfill({ json: [] });
  });
  await mockMlRequest(page, "*", (request) => {
    const path = new URL(request.url).pathname;
    const reply = (body: unknown, status = 200) => mlResponse({ status, body: JSON.stringify(body) });
    if (path === "/context/enterprise") return reply({ enterprise_id: user.enterpriseId, enterprise_name: user.enterpriseName });
    if (path === "/cameras") return reply([profile(1)]);
    if (path === "/cameras/runtime")
      return reply({ enterprise_id: user.enterpriseId, cameras: [], pending_camera_ids: [], active_camera_count: 0, max_configured_cameras: 6, max_concurrent_cameras: 6, enterprise_occupancy: 0 });
    if (path === "/health")
      return reply({
        status: "ok",
        service_version: "fixture",
        api_contract_version: 8,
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
      if (request.method === "GET") return reply(drafts.get(path) ?? (seededOrigins ? { payload: { origins: seededOrigins } } : null));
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
      // The report names the person responsible for it, trimmed.
      expect(body.submitted_by_name).toBe("Ana Reyes");
      const reportPayload = { ...body.payload, counting, metrics: payloadMetrics };
      saved = {
        ...fixture,
        ...metrics,
        report_id: body.report_id,
        submission_id: body.request_id,
        notes: body.notes,
        submitted_by_name: body.submitted_by_name,
        submitted_by_position: body.submitted_by_position,
        payload: reportPayload,
        counting,
        synced_at: null,
      };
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
    // Like the local service: a refused upload is marked with TANAW's reason, so background sync never retries it.
    if (path.endsWith("/upload-rejected")) {
      saved = { ...saved, sync_status: "upload_rejected", rejection_reason: (JSON.parse(request.body ?? "{}") as { reason?: string | null }).reason ?? null };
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
    getRestoreRequests: () => restoreRequests,
    enableUpload: () => {
      uploadAvailable = true;
    },
    setLocalSaveAvailable: (available: boolean) => { localSaveAvailable = available; },
    seedDraftOrigins: (origins: Record<string, unknown>) => { seededOrigins = origins; },
    refuseUpload: (detail: string) => { uploadRefusal = detail; },
    holdUpload: (until: Promise<void>) => { uploadWait = until; },
  };
}

test("shows the restore disclosure on the affected Reports day in both themes", async ({ page }, testInfo) => {
  const state = await setup(page, false, true);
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

test("uses one form, frozen preview and offline report upload", async ({ page }, testInfo) => {
  const state = await setup(page);
  const row = page.locator("tbody tr").filter({ hasText: "October 2026" });
  await row.click();
  await expect(page.getByRole("dialog", { name: "Review Report Form", exact: true })).toBeVisible();
  await page.keyboard.press("Escape");
  // Previewing a report in Reports History leaves Create Reports on its own month.
  await page.getByRole("tab", { name: "Create Reports", exact: true }).click();
  await expect(page.getByRole("button", { name: /Selected day: November/ })).toBeVisible();
  await openReportMonth(page, "October 2026");
  // Notes and the audit trail sit open under Visitor Details; there is nothing to expand.
  await expect(page.getByRole("region", { name: "Report notes and audit trail" })).toBeVisible();
  await expect(page.getByRole("textbox", { name: "Report notes, Optional", exact: true })).toBeVisible();
  await expect(page.getByRole("region", { name: "Establishment counting basis" })).toHaveCount(0);
  await expect(page.getByRole("status", { name: "System visitor count" })).toHaveText("2");
  // TANAW fills This City; visitors entered for other origins are deducted from it.
  await expect(page.getByRole("button", { name: /Selected day: October 10, 2026/ })).toBeVisible();
  await expect(page.getByLabel("This City Total", { exact: true })).toHaveText("2");
  // TANAW's male/female estimate of the day's unique visitors fills This City.
  await expect(page.getByLabel("This City Male", { exact: true })).toHaveText("1");
  await expect(page.getByLabel("This City Female", { exact: true })).toHaveText("1");
  // A day with visitors needs its visitor details before the report can be submitted.
  await expect(page.getByText("Enter visitors from other origins, or confirm that all came from This City.", { exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: "All from This City", exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: "Submit Report", exact: true })).toHaveAttribute("aria-disabled", "true");
  await expect(page.locator(".report-submit-note")).toContainText("Enter the visitor details for 1 day, or choose All from This City.");
  await page.getByRole("textbox", { name: "Other City Male", exact: true }).fill("1");
  await expect(page.getByRole("button", { name: "All from This City", exact: true })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Submit Report", exact: true })).not.toHaveAttribute("aria-disabled");
  await expect(page.getByLabel("This City Total", { exact: true })).toHaveText("1");
  await expect(page.getByLabel("This City Male", { exact: true })).toHaveText("0");
  await expect(page.getByLabel("This City Female", { exact: true })).toHaveText("1");
  await expect(page.locator(".report-origin-table tfoot td").last()).toHaveText("2");
  await page.getByRole("button", { name: "Submit Report", exact: true }).click();
  const dialog = page.getByRole("dialog", { name: "Send your October 2026 report to the LGU?" });
  await expect(dialog.getByText("Visitors counted", { exact: true })).toBeVisible();
  // Cancel is the safe first choice.
  await expect(dialog.getByRole("button", { name: "Cancel", exact: true })).toBeFocused();
  // The report cannot go until someone names themselves as responsible for it.
  const send = dialog.getByRole("button", { name: "Send report", exact: true });
  await expect(send).toBeDisabled();
  await expect(dialog.getByText("Enter the full name of the person responsible for this report.", { exact: true })).toBeVisible();
  await dialog.getByLabel("Full name").fill("A");
  await expect(send).toBeDisabled();
  await dialog.getByLabel("Full name").fill("  Ana   Reyes ");
  await dialog.getByLabel("Position (optional)").fill("Front desk officer");
  await expect(send).toBeEnabled();
  await dialog.screenshot({ path: testInfo.outputPath("submit-dialog-light.png") });
  await send.click();
  await expect.poll(() => state.submissions.length).toBe(1);
  await expect.poll(() => state.getSaved()?.sync_status).toBe("pending_cloud_sync");
  await expect(dialog).toHaveCount(0);
  await expect(page.locator(".tanaw-toast--warning")).toContainText("Report saved on this computer");
  await expect(page.locator(".tanaw-toast--success").filter({ hasText: "Report sent" })).toHaveCount(0);
  // The panel keeps the outcome in view after the toast is gone.
  await expect(page.locator(".report-status-line")).toContainText(`Reference ${state.getSaved()!.report_id}`);
  await expect(page.locator(".report-status-line")).toContainText("Waiting to send");
  // Notifications say the report waits to send; "submitted" only once TANAW has it.
  const notificationsButton = page.getByRole("button", { name: "Notifications", exact: true });
  const recentNotifications = page.getByRole("list", { name: "Recent notifications" });
  await notificationsButton.click();
  await expect(recentNotifications).toContainText("is saved on this computer and waiting to send");
  await expect(recentNotifications).not.toContainText("was submitted");
  await page.keyboard.press("Escape");
  await expect(recentNotifications).toHaveCount(0);
  expect(state.uploads.length).toBeGreaterThan(0);
  expect(state.uploads[0].payload).toMatchObject({
    counting: { snapshot_version: state.counting.snapshot_version },
    metrics: { unique: 2 },
    demo: { thisProvMale: "1", thisProvFemale: "1", thisProvUnspecified: "0" },
    var1: { thisCityMale: "0", thisCityFemale: "1", thisCityUnspecified: "0" },
    origins: { "2026-10-10": { otherCity: { male: 1, female: 0 } } },
  });
  expect(state.uploads[0].submittedBy).toEqual({ name: "Ana Reyes", position: "Front desk officer" });
  await expect(page.locator(".report-status-line")).toContainText("Submitted by Ana Reyes · Front desk officer");
  expect(state.uploads[0].entries).toBe(3);
  expect(state.uploads[0].exits).toBe(4);
  const savedRow = page.locator("tbody tr").filter({ hasText: String(state.getSaved()!.report_id) });
  await page.getByRole("tab", { name: "Reports History", exact: true }).click();
  await expect(savedRow.locator(".report-history-submitter")).toHaveText("Ana ReyesFront desk officer");
  await savedRow.click();
  const preview = page.getByRole("dialog", { name: "Review Report Form", exact: true });
  await expect(preview.getByText("411 - Parks", { exact: true })).toBeVisible();
  await expect(preview.locator(".var1-viewer-submitter")).toHaveText("Submitted by Ana Reyes · Front desk officer");
  // The form shows the report alone, without the counting basis or camera evidence.
  await expect(preview.getByText("Report details and camera evidence", { exact: true })).toHaveCount(0);
  await expect(preview.getByRole("region", { name: "Establishment counting basis" })).toHaveCount(0);
  // TANAW does not hold the report until it uploads: no Print or Download PDF yet, and Submit Form
  // says why the month cannot be sent again.
  await expect(preview.getByRole("button", { name: /Download PDF|Print/ })).toHaveCount(0);
  const waitingSubmit = preview.getByRole("button", { name: "Submit Form", exact: true });
  await expect(waitingSubmit).toHaveAttribute("aria-disabled", "true");
  await expect(waitingSubmit).toHaveAccessibleDescription(/waits to upload/);
  await preview.getByRole("button", { name: "Close preview", exact: true }).click();
  await expect(preview).toHaveCount(0);
  const firstUpload = state.uploads[0];
  state.enableUpload();
  await page.evaluate(() => window.dispatchEvent(new Event("tanaw:desktop-report-submitted")));
  await expect.poll(() => state.getSaved()?.sync_status, { timeout: 20_000 }).toBe("synced");
  // Opening Reports again reads the uploaded report (otherwise its 15-second refresh would).
  await page.getByRole("button", { name: "Dashboard", exact: true }).click();
  await page.getByRole("button", { name: "Reports", exact: true }).click();
  await page.getByRole("tab", { name: "Reports History", exact: true }).click();
  await expect(savedRow).not.toContainText("Waiting to send");
  await notificationsButton.click();
  await expect(recentNotifications).toContainText(`${state.getSaved()!.report_id} was submitted`);
  await expect(recentNotifications).not.toContainText("waiting to send");
  await page.keyboard.press("Escape");
  await expect(recentNotifications).toHaveCount(0);
  // Once uploaded, the same preview offers Print and Download PDF.
  await savedRow.click();
  await expect(preview.getByRole("button", { name: "Submit Form", exact: true })).toHaveCount(0);
  await expect(preview.getByRole("button", { name: "Print", exact: true })).toBeEnabled();
  const downloadEvent = page.waitForEvent("download");
  await preview.getByRole("button", { name: "Download PDF", exact: true }).click();
  const download = await downloadEvent;
  expect(download.suggestedFilename()).toMatch(/DOT-Visitor-Attraction\.pdf$/);
  await download.saveAs(testInfo.outputPath("unified-report.pdf"));
  await page.screenshot({ path: testInfo.outputPath("unified-preview.png") });
  await preview.getByRole("button", { name: "Close preview", exact: true }).click();
  expect(state.uploads.at(-1)?.submissionId).toBe(firstUpload.submissionId);
  expect(state.uploads.at(-1)?.uniqueCount).toBe(2);
  expect(state.submissions).toHaveLength(1);
});

test("a submitted month is complete and offers no way to submit it again", async ({ page }) => {
  const state = await setup(page, true);
  await page.locator("tbody tr").filter({ hasText: "REP-FIXTURE" }).click();
  await expect(page.getByRole("dialog", { name: "Review Report Form", exact: true })).toBeVisible();
  await page.keyboard.press("Escape");
  await openReportMonth(page, "October 2026");
  // A lasting confirmation, with Staff's review state from TANAW.
  await expect(page.locator(".report-status-line")).toContainText("Sent on ");
  await expect(page.locator(".report-status-line")).toContainText("Reference REP-FIXTURE");
  await expect(page.locator(".report-status-line")).toContainText("Waiting for Staff review");
  await expect(page.getByRole("button", { name: /Submit Report/ })).toHaveCount(0);
  await expect(page.getByRole("button", { name: /Resubmit/ })).toHaveCount(0);
  // A report TANAW accepted is final: nothing reopens it.
  await expect(page.getByRole("button", { name: "Fix and send again" })).toHaveCount(0);

  // The month no longer appears as a period waiting for a report.
  await page.getByRole("tab", { name: "Reports History", exact: true }).click();
  await expect(page.locator("tbody tr").filter({ hasText: "October 2026" })).toHaveCount(1);
  await expect(page.locator("tbody tr").filter({ hasText: "October 2026" })).toContainText("REP-FIXTURE");
  await expect(page.locator("tbody tr").filter({ hasText: "October 2026" }).locator(".report-status")).toHaveText("Submitted");
  expect(state.submissions).toHaveLength(0);
  expect(state.uploads).toHaveLength(0);
});

test("a report TANAW refuses shows the backend's reason, a fix and a way to ask IT", async ({ page }) => {
  const state = await setup(page);
  state.enableUpload();
  state.refuseUpload(ONE_REPORT_PER_MONTH);
  await page.locator("tbody tr").filter({ hasText: "October 2026" }).click();
  await page.keyboard.press("Escape");
  await openReportMonth(page, "October 2026");
  await page.getByRole("textbox", { name: "Other City Male", exact: true }).fill("1");
  await page.getByRole("button", { name: "Submit Report", exact: true }).click();
  await page.getByLabel("Full name").fill("Ana Reyes");
  await page.getByRole("button", { name: "Send report", exact: true }).click();
  await expect.poll(() => state.uploads.length).toBe(1);
  // The refusal stays on the report, with TANAW's reason and the way forward, not in a passing toast.
  const refused = page.getByRole("region", { name: "TANAW did not accept this report" });
  await expect(refused).toBeVisible();
  await expect(refused).toContainText(ONE_REPORT_PER_MONTH);
  await expect(refused).toContainText(`Reference ${state.getSaved()!.report_id}`);
  await expect(refused.getByRole("button", { name: "Fix and send again", exact: true })).toBeVisible();
  await expect(page.locator(".tanaw-toast--error")).toHaveCount(0);
  await expect(page.locator(".tanaw-toast--success").filter({ hasText: "Report sent" })).toHaveCount(0);
  expect(state.submissions).toHaveLength(1);
  // Nothing is sent again on its own.
  expect(state.uploads).toHaveLength(1);
  // The bell names the refusal too, and never calls the refused report submitted.
  const recentNotifications = page.getByRole("list", { name: "Recent notifications" });
  await page.getByRole("button", { name: "Notifications", exact: true }).click();
  await expect(recentNotifications).toContainText("TANAW did not accept");
  await expect(recentNotifications).not.toContainText("was submitted");
  await page.keyboard.press("Escape");
  await expect(recentNotifications).toHaveCount(0);
  await refused.getByRole("button", { name: "Ask IT for help", exact: true }).click();
  await expect(page).toHaveURL(/#\/enterprise\/settings\/support$/);
  await expect(page.getByRole("textbox", { name: "Title", exact: true })).toHaveValue("TANAW did not accept the October 2026 report");
});

test("reports validation, failed saving and confirmed upload without duplicate feedback", async ({ page }, testInfo) => {
  const state = await setup(page);
  await page.setViewportSize({ width: 1050, height: 760 });
  await switchTheme(page, "dark");
  await page.locator("tbody tr").filter({ hasText: "October 2026" }).click();
  await expect(page.getByRole("dialog", { name: "Review Report Form", exact: true })).toBeVisible();
  await page.keyboard.press("Escape");
  // A saved draft whose origins add up to more than the day's 2 visitors (after a recount) blocks submitting.
  state.seedDraftOrigins({ "2026-10-10": { otherCity: { male: 3, female: 0 } } });
  await openReportMonth(page, "October 2026");
  const submit = page.getByRole("button", { name: "Submit Report", exact: true });
  const success = page.locator(".tanaw-toast--success").filter({ hasText: "Report sent" });
  const blocker = page.locator(".report-submit-note");
  const dialog = page.getByRole("dialog", { name: "Send your October 2026 report to the LGU?" });
  await expect(submit).toHaveAttribute("aria-disabled", "true");
  // What blocks the report sits beside the button, and a blocked press points to it again.
  await expect(blocker).toContainText("Lower the visitor origins for 1 day");
  await submit.press("Enter");
  await submit.press("Enter");
  await expect(blocker).toHaveAttribute("role", "alert");
  await expect(page.locator(".tanaw-toast--warning")).toHaveCount(0);
  await expect(dialog).toHaveCount(0);
  expect(state.submissions).toHaveLength(0);

  await page.getByRole("textbox", { name: "Other City Male", exact: true }).fill("1");
  await expect(blocker).toHaveCount(0);
  state.setLocalSaveAvailable(false);
  await submit.click();
  const confirm = dialog.getByRole("button", { name: /^(Send report|Try again)$/ });
  await expect(dialog.getByText("Enter the full name of the person responsible for this report.", { exact: true })).toBeVisible();
  await dialog.screenshot({ path: testInfo.outputPath("submit-dialog-dark-unsigned.png") });
  await dialog.getByLabel("Full name").fill("Ana Reyes");
  await confirm.click();
  // A failed send is explained where the person is, and can be tried again.
  await expect(dialog.getByRole("alert")).toHaveText("Report not sent. Something went wrong on this computer. Try again.");
  await expect(confirm).toHaveText("Try again");
  await expect(page.locator(".tanaw-toast--error")).toHaveCount(0);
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
    await expect(confirm).toBeDisabled();
    await expect(confirm).toHaveAttribute("aria-busy", "true");
    // While sending, the dialog cannot be dismissed by accident.
    await page.keyboard.press("Escape");
    await expect(dialog).toBeVisible();
  } finally {
    releaseUpload();
  }
  await expect(success.getByRole("status")).toHaveText(`Report sent. Reference ${state.getSaved()!.report_id}.`);
  await expect(page.locator(".report-status-line")).toContainText(`Reference ${state.getSaved()!.report_id}`);
  await expect(success).toHaveCount(1);
  expect(state.submissions).toHaveLength(2);
  expect(state.submissions[0].request_id).toBe(state.submissions[1].request_id);
  await expect(success).toHaveCSS("pointer-events", "none");
  await switchTheme(page, "light");
  await expect(success.getByRole("button", { name: "Dismiss notification" })).toBeEnabled();
});

test("report filters, preview and responsive workspace retain the existing layout", async ({ page }, testInfo) => {
  await setup(page, true);
  await switchTheme(page, "light");
  const search = page.getByRole("searchbox", { name: "Search reports" });
  await page.locator(".report-history-search > button").click();
  await search.fill("not-a-report");
  await expect(page.getByText("No matching reports found.", { exact: true })).toBeVisible();
  await search.fill("REP-FIXTURE");
  await expect(page.locator("tbody tr").filter({ hasText: "REP-FIXTURE" })).toHaveCount(1);
  await search.fill("");
  await page.getByRole("combobox", { name: "Filter reports by status" }).click();
  await page.getByRole("option", { name: "Submitted", exact: true }).click();
  await expect(page.locator("tbody tr").filter({ hasText: "REP-FIXTURE" })).toHaveCount(1);
  await page.getByRole("combobox", { name: "Filter reports by status" }).click();
  await page.getByRole("option", { name: "All Statuses", exact: true }).click();
  await page.screenshot({ path: testInfo.outputPath("reports-desktop.png"), fullPage: true });
  // 800 is the desktop window's minimum width; the narrower widths check that the history table
  // scrolls inside its own region rather than widening the workspace.
  for (const width of [1024, 800, 760, 430]) {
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
  await setup(page, true);
  for (const theme of ["light", "dark"] as const) {
    await switchTheme(page, theme);
    await expect(page.getByRole("heading", { name: "Reports", exact: true })).toBeVisible({ timeout: 20_000 });
    await page.getByRole("tab", { name: "Reports History", exact: true }).click();
    await page.screenshot({ path: `${folder}/reports-history-${theme}.png`, fullPage: true });
    await page.getByRole("tab", { name: "Create Reports", exact: true }).click();
    await page.screenshot({ path: `${folder}/reports-create-${theme}.png`, fullPage: true });
  }
});

/** A staff reminder, as the portal's Remind button sends it. */
function staffReminder(period: string, due: string) {
  return {
    id: `reminder-${period}`,
    recipientAccountId: user.id,
    title: "Monthly report reminder",
    message: `Please send your ${period} monthly report by ${due}.`,
    type: "Staff Follow-up",
    severity: "Info",
    sourceType: "Reports",
    sourceId: user.enterpriseId,
    targetId: null,
    targetPeriod: period,
    createdBy: "LGU Staff",
    recipientRole: "enterprise",
    recipientEnterpriseId: user.enterpriseId,
    createdAt: "2026-11-02T01:00:00Z",
    readAt: null,
  };
}

test("a staff reminder opens the month's report form, ready to send", async ({ page }, testInfo) => {
  await setup(page, false, false, [staffReminder("October 2026", "Nov 10, 2026")]);
  await page.getByRole("button", { name: "Dashboard", exact: true }).click();
  await expect(page).toHaveURL(/#\/enterprise\/dashboard$/);

  await page.getByRole("button", { name: "Notifications", exact: true }).click();
  const reminder = page.getByRole("list", { name: "Recent notifications" }).getByRole("button", { name: /Please send your October 2026 monthly report/ });
  await expect(reminder).toContainText("Open October 2026 report");
  await reminder.click();

  await expect(page).toHaveURL(/#\/enterprise\/reports$/);
  await expect(page.getByRole("tab", { name: "Reports History", exact: true })).toHaveAttribute("aria-selected", "true");
  const form = page.getByRole("dialog", { name: "Review Report Form", exact: true });
  await expect(form).toBeVisible();
  await expect(form).toContainText("October 2026");
  await expect(form.getByRole("button", { name: "Submit Form" })).toBeVisible();
  await expect(form.getByRole("button", { name: "Edit", exact: true })).toBeVisible();
  for (const theme of ["light", "dark"] as const) {
    await switchTheme(page, theme);
    await page.screenshot({ path: testInfo.outputPath(`reminder-opens-form-${theme}.png`), animations: "disabled" });
  }

  // Edit closes the form and opens its month in Create Reports, with the Tourism Period chosen.
  await form.getByRole("button", { name: "Edit", exact: true }).click();
  await expect(form).toHaveCount(0);
  await expect(page.getByRole("tab", { name: "Create Reports", exact: true })).toHaveAttribute("aria-selected", "true");
  const picker = page.getByRole("button", { name: /Selected day: October 10, 2026/ });
  await expect(picker).toBeVisible();
  await expect(page.getByRole("textbox", { name: "Other City Male", exact: true })).toBeEditable();

  // The calendar marks the day still without visitor details with a red dot, and its legend says what each mark means.
  await expect(picker).toHaveAccessibleName(/1 day needs visitor details/);
  await picker.click();
  const calendar = page.getByRole("group", { name: "Days of October 2026" });
  await expect(calendar.getByRole("button", { name: "October 10, 2026, visitor details not entered yet" })).toBeVisible();
  await expect(page.getByText("1 day needs visitor details", { exact: true })).toBeVisible();
  const legend = page.getByRole("list", { name: "Legend" });
  await expect(legend.getByRole("listitem")).toHaveText(["Visitor details entered", "Visitor details not entered yet", "No visitors counted (date in grey)"]);
  for (const theme of ["light", "dark"] as const) {
    await switchTheme(page, theme);
    await page.locator(".report-day-popover").screenshot({ path: testInfo.outputPath(`calendar-legend-${theme}.png`), animations: "disabled" });
  }

  // All from This City enters the day's details: its red dot gives way to a check.
  await page.keyboard.press("Escape");
  await page.getByRole("button", { name: "All from This City", exact: true }).click();
  await picker.click();
  await expect(calendar.getByRole("button", { name: "October 10, 2026, visitor details entered" })).toBeVisible();
  await expect(page.getByText("All visitor details entered", { exact: true })).toBeVisible();
});

test("a reminder for a month this computer has no counts for says so", async ({ page }) => {
  await setup(page, false, false, [staffReminder("August 2026", "Sep 10, 2026")]);
  await page.getByRole("button", { name: "Notifications", exact: true }).click();
  await page.getByRole("list", { name: "Recent notifications" }).getByRole("button", { name: /Please send your August 2026 monthly report/ }).click();
  await expect(page).toHaveURL(/#\/enterprise\/reports$/);
  await expect(page.getByText("The August 2026 report could not be opened. This computer has no counts for that month.")).toBeVisible({ timeout: 15_000 });
  await expect(page.getByRole("dialog", { name: "Review Report Form", exact: true })).toHaveCount(0);
});
