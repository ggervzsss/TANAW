import { writeFile } from "node:fs/promises";
import { readFileSync } from "node:fs";
import { expect, test, type Page } from "@playwright/test";
import { mlResponse, mockMlRequest, switchTheme } from "./support/preload";
import { declareAndUploadSignature, fillSubmitter, uploadSignatureImage, openReportMonth, signAndDeclare } from "../support/reports";
import { signaturePhoto, type SignaturePhotoOptions } from "../support/signature-photos";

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
      // The report names the person responsible for it, by last and first name, trimmed.
      expect([body.submitted_by_last_name, body.submitted_by_first_name]).toEqual(["Reyes", "Ana"]);
      // It carries the declaration the person ticked and the signature they drew, in the pad's units.
      expect(body.verification).toMatchObject({ declaration_version: "2026-12", declaration_accepted: true });
      // A drawn signature comes in the pad's box; an uploaded one as the PNG the app made.
      if (body.verification.signature.kind === "image") expect(body.verification.signature).toMatchObject({ mediaType: "image/png", data: expect.any(String) });
      else expect(body.verification.signature).toMatchObject({ kind: "drawn", width: 600, height: 180, strokes: expect.arrayContaining([expect.any(Array)]) });
      const reportPayload = { ...body.payload, counting, metrics: payloadMetrics };
      saved = {
        ...fixture,
        ...metrics,
        report_id: body.report_id,
        submission_id: body.request_id,
        notes: body.notes,
        // As the counting service does: the full name written from both parts, first name first.
        submitted_by_name: body.submitted_by_name ?? `${body.submitted_by_first_name} ${body.submitted_by_last_name}`,
        submitted_by_first_name: body.submitted_by_first_name ?? null,
        submitted_by_last_name: body.submitted_by_last_name ?? null,
        submitted_by_position: body.submitted_by_position,
        verification: body.verification,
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
  await expect(dialog.getByText("Enter the last name and first name of the person responsible for this report.", { exact: true })).toBeVisible();
  // Both parts are required: a first name alone is not enough, and the empty last name is marked.
  await dialog.getByLabel("First name").fill("  Ana ");
  await dialog.getByLabel("Last name").focus();
  await dialog.getByLabel("Last name").blur();
  await expect(send).toBeDisabled();
  await expect(dialog.getByLabel("Last name")).toHaveAttribute("aria-invalid", "true");
  await expect(dialog.getByLabel("First name")).not.toHaveAttribute("aria-invalid", "true");
  await expect(dialog.getByText("Enter the last name of the person responsible for this report.", { exact: true })).toBeVisible();
  await dialog.getByLabel("Last name").fill("  Reyes ");
  await dialog.getByLabel("First name").fill("   ");
  await expect(dialog.getByText("Enter the first name of the person responsible for this report.", { exact: true })).toBeVisible();
  await dialog.getByLabel("First name").fill("  Ana ");
  await expect(dialog.getByLabel("Last name")).not.toHaveAttribute("aria-invalid", "true");
  await dialog.getByLabel("Position (optional)").fill("Front desk officer");
  // Uploading the signature is offered first and already chosen.
  await expect(dialog.getByRole("radio", { name: "Upload signature" })).toBeChecked();
  const methods = await dialog.getByRole("radiogroup", { name: "How to sign" }).getByRole("radio").evaluateAll((radios) => radios.map((radio) => (radio as HTMLInputElement).value));
  expect(methods).toEqual(["upload", "draw"]);
  await dialog.getByRole("radio", { name: "Draw signature" }).check();
  // A name is not enough: the declaration must be ticked and the report signed.
  await expect(send).toBeDisabled();
  await expect(dialog.getByText("Declaration of Verification", { exact: true })).toBeVisible();
  await expect(dialog.getByText("Dated in Philippine Standard Time. TANAW records the exact time when it receives the report.", { exact: true })).toBeVisible();
  await expect(dialog.locator("[data-submission-date]")).toHaveText(/^[A-Z][a-z]+ \d{1,2}, \d{4}$/);
  await expect(dialog.getByRole("button", { name: "Undo", exact: true })).toBeDisabled();
  await signAndDeclare(page, dialog);
  await expect(send).toBeEnabled();
  // Undo takes back the last stroke; Clear starts again and Send waits for a new signature.
  await dialog.getByRole("button", { name: "Undo", exact: true }).click();
  await dialog.getByRole("button", { name: "Clear", exact: true }).click();
  await expect(send).toBeDisabled();
  await expect(dialog.getByText("Sign in the box with your mouse, touchpad, finger or stylus.", { exact: true })).toBeVisible();
  await signAndDeclare(page, dialog);
  await dialog.getByRole("checkbox", { name: /^I hereby certify/ }).uncheck();
  await expect(send).toBeDisabled();
  await dialog.getByRole("checkbox", { name: /^I hereby certify/ }).check();
  await expect(send).toBeEnabled();
  await dialog.screenshot({ path: testInfo.outputPath("submit-dialog-light.png") });
  await send.click();
  await expect.poll(() => state.submissions.length).toBe(1);
  expect(state.submissions[0].verification).toMatchObject({ signature: { strokes: [expect.any(Array), expect.any(Array)] } });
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
  // TANAW receives both parts; it writes the full name from them itself.
  expect(state.uploads[0].submittedBy).toEqual({ name: "Ana Reyes", firstName: "Ana", lastName: "Reyes", position: "Front desk officer" });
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

test("signs by drawing with a visible pen, or by uploading an image of the signature", async ({ page }, testInfo) => {
  const state = await setup(page);
  await openReportMonth(page, "October 2026");
  await page.getByRole("textbox", { name: "Other City Male", exact: true }).fill("1");
  await expect(page.getByRole("button", { name: "Submit Report", exact: true })).not.toHaveAttribute("aria-disabled");
  await page.getByRole("button", { name: "Submit Report", exact: true }).click();
  const dialog = page.getByRole("dialog", { name: "Send your October 2026 report to the LGU?" });
  const send = dialog.getByRole("button", { name: "Send report", exact: true });
  await fillSubmitter(dialog);
  await dialog.getByRole("radio", { name: "Draw signature" }).check();
  // The form fits beside the report: the signature and both actions are in view without scrolling.
  const body = dialog.locator("[data-dialog-body]");
  expect(await body.evaluate((element) => element.scrollHeight <= element.clientHeight + 1)).toBe(true);
  await expect(dialog.locator("[data-signature-pad]")).toBeInViewport();
  await expect(send).toBeInViewport();
  // The pad shows a pen cursor, not the system crosshair Windows can draw invisibly, and keeps it
  // while a stroke runs past the pad's edge.
  const pad = dialog.locator("[data-signature-pad]");
  expect(await pad.evaluate((element) => getComputedStyle(element).cursor)).toMatch(/^url\("data:image\/svg\+xml/);
  const box = (await pad.boundingBox())!;
  await page.mouse.move(box.x + box.width * 0.2, box.y + box.height * 0.5);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width * 0.6, box.y + box.height * 0.4, { steps: 8 });
  await expect(page.locator("html")).toHaveAttribute("data-signing", "");
  expect(await page.locator("body").evaluate((element) => getComputedStyle(element).cursor)).toMatch(/^url\(/);
  await page.mouse.move(box.x + box.width + 60, box.y + box.height * 0.4, { steps: 4 });
  await page.mouse.up();
  await expect(page.locator("html")).not.toHaveAttribute("data-signing", "");
  await expect(pad.locator(".signature-pad-ink")).toHaveCount(1);
  // Switching to an upload keeps the drawing for later; the upload alone is what is sent.
  await dialog.getByRole("radio", { name: "Upload signature" }).check();
  await expect(dialog.getByText("Upload a photo or scan of your signature", { exact: true })).toBeVisible();
  // The upload icon keeps its own small size beside the words, not stretched across the field.
  const icon = dialog.locator(".signature-upload-icon svg");
  expect(await icon.evaluate((element) => element.getBoundingClientRect().width)).toBeLessThanOrEqual(20);
  // Anything but a PNG, JPG or WebP image is refused, whatever its name, with a way to try again.
  await uploadSignatureImage(dialog, { name: "signature.png", mimeType: "image/png", buffer: Buffer.from("<svg xmlns='http://www.w3.org/2000/svg'/>") });
  await expect(dialog.getByRole("alert").filter({ hasText: "Choose a PNG, JPG or WebP image of your signature." })).toBeVisible();
  await expect(dialog.getByRole("button", { name: "Reupload signature", exact: true })).toBeVisible();
  await uploadSignatureImage(dialog, { name: "signature.gif", mimeType: "image/gif", buffer: Buffer.from("GIF89a") });
  await expect(dialog.getByRole("alert").filter({ hasText: "Choose a PNG, JPG or WebP image of your signature." })).toBeVisible();
  await expect(send).toBeDisabled();
  await declareAndUploadSignature(dialog);
  await expect(send).toBeEnabled();
  // The preview keeps the signature's shape: never stretched to the box.
  const preview = dialog.getByRole("img", { name: "Your signature, cleaned" });
  expect(await preview.evaluate((image: HTMLImageElement) => getComputedStyle(image).objectFit)).toBe("contain");
  await dialog.screenshot({ path: testInfo.outputPath("submit-dialog-upload-light.png") });
  // Remove starts again; Draw still has the earlier strokes.
  await dialog.getByRole("button", { name: "Remove", exact: true }).click();
  await expect(send).toBeDisabled();
  await dialog.getByRole("radio", { name: "Draw signature" }).check();
  await expect(dialog.locator("[data-signature-pad] .signature-pad-ink")).toHaveCount(1);
  await declareAndUploadSignature(dialog);
  await switchTheme(page, "dark");
  await page.waitForTimeout(600);
  await dialog.screenshot({ path: testInfo.outputPath("submit-dialog-upload-dark.png"), animations: "disabled" });
  await send.click();
  await expect.poll(() => state.submissions.length).toBe(1);
  const signature = (state.submissions[0].verification as { signature: { kind: string; mediaType: string; width: number; height: number; data: string } }).signature;
  expect(signature).toMatchObject({ kind: "image", mediaType: "image/png" });
  // What is sent is a fresh transparent PNG of the ink alone, trimmed and within TANAW's limits.
  const png = Buffer.from(signature.data, "base64");
  expect(png.subarray(0, 8)).toEqual(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]));
  expect(png.readUInt32BE(16)).toBe(signature.width);
  expect(png.readUInt32BE(20)).toBe(signature.height);
  expect(png[25]).toBe(6);
  expect(png.length).toBeLessThanOrEqual(400 * 1024);
  expect(signature.width).toBeLessThan(640);
  await writeFile(testInfo.outputPath("uploaded-signature.b64"), signature.data);
  await expect.poll(() => state.uploads.length).toBeGreaterThan(0);
  expect(state.uploads[0].signature).toEqual(signature);
});

test("cleans real photos and scans of a signature, and refuses those it cannot clean faithfully", async ({ page }, testInfo) => {
  test.setTimeout(180_000);
  const state = await setup(page);
  await openReportMonth(page, "October 2026");
  await page.getByRole("textbox", { name: "Other City Male", exact: true }).fill("1");
  // The name sent last time from this computer, with both parts, is offered to fill in.
  await page.evaluate(() => localStorage.setItem("tanaw-report-last-submitter", JSON.stringify({ name: "Ana Reyes", firstName: "Ana", lastName: "Reyes", position: "Front desk officer" })));
  await page.getByRole("button", { name: "Submit Report", exact: true }).click();
  const dialog = page.getByRole("dialog", { name: "Send your October 2026 report to the LGU?" });
  const send = dialog.getByRole("button", { name: "Send report", exact: true });
  const field = dialog.locator(".signature-upload");
  await expect(dialog.getByText("Sent last time by Ana Reyes.")).toBeVisible();
  await expect(dialog.getByLabel("Last name")).toHaveValue("");
  await dialog.getByRole("button", { name: "Use this name", exact: true }).click();
  await expect(dialog.getByLabel("Last name")).toHaveValue("Reyes");
  await expect(dialog.getByLabel("First name")).toHaveValue("Ana");
  await expect(dialog.getByLabel("Position (optional)")).toHaveValue("Front desk officer");
  await dialog.getByRole("checkbox", { name: /^I hereby certify that I am the person responsible/ }).check();
  // Uploading is already the chosen way to sign.
  await expect(dialog.getByRole("radio", { name: "Upload signature" })).toBeChecked();
  const outcome = async (options: SignaturePhotoOptions) => {
    await uploadSignatureImage(dialog, await signaturePhoto(page, options));
    await expect(field).toHaveAttribute("data-state", /^(review|error)$/, { timeout: 20_000 });
    return (await field.getAttribute("data-state")) === "review" ? "accepted" : await field.locator("[data-problem]").getAttribute("data-problem");
  };
  // Each photo is drawn and encoded by the browser itself, then cleaned by the real worker.
  const accepted: Array<[string, SignaturePhotoOptions]> = [
    ["a phone photo, lit from one side and slightly turned", { gradient: 0.7, noise: 4, rotate: 0.05 }],
    ["a phone photo saved at low JPEG quality", { gradient: 0.7, noise: 4, quality: 0.3 }],
    ["a scan saved as PNG", { type: "image/png", width: 1400, height: 600, noise: 2 }],
    ["a WebP image", { type: "image/webp", quality: 0.8, noise: 3 }],
    ["an already transparent PNG", { type: "image/png", transparent: true, width: 1200, height: 520 }],
    ["blue ink on yellow paper", { ink: "#2a3d9c", paper: "#f6e8a4", noise: 3 }],
    ["a thin pen", { pen: 2, noise: 3 }],
    ["a thick marker", { ink: "#111", pen: 14, noise: 3 }],
    ["light ink", { ink: "#7aa0d8", noise: 3 }],
    ["a soft shadow", { shadow: 0.55, noise: 4 }],
    ["ruled paper", { ruled: "#9bb6dc", noise: 3 }],
    ["a printed caption under the signature", { printedText: true, noise: 3 }],
  ];
  for (const [name, options] of accepted) expect(await outcome(options), name).toBe("accepted");
  const refused: Array<[string, SignaturePhotoOptions, string, string]> = [
    ["a blurry photo", { blur: 8, noise: 3 }, "blurry", "The signature appears blurry."],
    ["a deep shadow", { shadow: 0.22, noise: 4 }, "shadow", "shadow"],
    ["glare", { glare: 0.92 }, "glare", "Glare is washing out"],
    ["a grainy photo", { noise: 30 }, "noisy", ""],
    ["a cut-off signature", { crop: { x: 0, y: 0, width: 900, height: 1000 } }, "cut-off", "Part of your signature may be cut off."],
    ["a tiny image", { width: 200, height: 90, pen: 1.2 }, "low-resolution", ""],
  ];
  for (const [name, options, code, words] of refused) {
    expect(await outcome(options), name).toBe(code);
    // The reason is spoken and shown, with the way forward; nothing can be sent meanwhile.
    await expect(dialog.getByRole("alert")).toContainText(words);
    await expect(dialog.getByRole("button", { name: "Reupload signature", exact: true })).toBeVisible();
    await expect(send).toBeDisabled();
  }
  await dialog.screenshot({ path: testInfo.outputPath("signature-problem-light.png") });
  await switchTheme(page, "dark");
  await page.waitForTimeout(400);
  await dialog.screenshot({ path: testInfo.outputPath("signature-problem-dark.png"), animations: "disabled" });

  // A good photo: the cleaned signature is shown first, the original can be compared, and only a
  // confirmed signature lets the report go.
  expect(await outcome({ gradient: 0.7, noise: 4, rotate: 0.05 })).toBe("accepted");
  await expect(send).toBeDisabled();
  await expect(dialog.getByText("Check the cleaned signature.", { exact: true })).toBeVisible();
  await dialog.screenshot({ path: testInfo.outputPath("signature-review-dark.png"), animations: "disabled" });
  await dialog.getByRole("radio", { name: "Original" }).check();
  await expect(dialog.getByRole("img", { name: "The same part of your original image" })).toBeVisible();
  await dialog.getByRole("radio", { name: "Cleaned" }).check();
  await expect(dialog.getByRole("img", { name: "Your signature, cleaned" })).toBeVisible();
  await dialog.getByRole("button", { name: "Use this signature", exact: true }).click();
  await expect(field).toHaveAttribute("data-state", "confirmed");
  await expect(dialog.getByText("Confirmed", { exact: true })).toBeVisible();
  await expect(send).toBeEnabled();
  await dialog.screenshot({ path: testInfo.outputPath("signature-confirmed-dark.png"), animations: "disabled" });
  await switchTheme(page, "light");
  await page.waitForTimeout(400);
  await dialog.screenshot({ path: testInfo.outputPath("signature-confirmed-light.png"), animations: "disabled" });
  await send.click();
  await expect.poll(() => state.submissions.length).toBe(1);
  // What is sent is the cleaned ink as a transparent PNG; the original photo never leaves the app.
  const signature = (state.submissions[0].verification as { signature: { kind: string; mediaType: string; width: number; height: number; data: string } }).signature;
  expect(signature).toMatchObject({ kind: "image", mediaType: "image/png" });
  const png = Buffer.from(signature.data, "base64");
  expect(png[25]).toBe(6);
  expect(png.length).toBeLessThanOrEqual(400 * 1024);
  expect(signature.width).toBeLessThanOrEqual(1200);
  expect(signature.height).toBeLessThanOrEqual(400);
  expect(JSON.stringify(state.submissions[0])).not.toContain("image/jpeg");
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
  await fillSubmitter(page.getByRole("dialog", { name: "Send your October 2026 report to the LGU?" }));
  await signAndDeclare(page, page.getByRole("dialog", { name: "Send your October 2026 report to the LGU?" }));
  await page.getByRole("button", { name: "Send report", exact: true }).click();
  await expect.poll(() => state.uploads.length).toBe(1);
  // TANAW receives the declaration version and the signature; it keeps its own copy of the wording.
  expect(state.uploads[0]).toMatchObject({ declaration: { version: "2026-12", accepted: true }, signature: { width: 600, height: 180 } });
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
  // While a send works, the button names the stage it is in (saving here, then sending to TANAW).
  const confirm = dialog.getByRole("button", { name: /^(Send report|Try again|Saving on this computer…|Sending to TANAW…)$/ });
  await expect(dialog.getByText("Enter the last name and first name of the person responsible for this report.", { exact: true })).toBeVisible();
  await dialog.screenshot({ path: testInfo.outputPath("submit-dialog-dark-unsigned.png") });
  await fillSubmitter(dialog);
  await signAndDeclare(page, dialog);
  await dialog.screenshot({ path: testInfo.outputPath("submit-dialog-dark-signed.png") });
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
    // The report is saved here and the upload is held, so the button says it is sending, not that it is done.
    await expect(confirm).toHaveText("Sending to TANAW…");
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
