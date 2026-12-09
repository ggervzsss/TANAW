import { expect, test, type ElectronApplication } from "@playwright/test";
import { mkdtemp, rm, readFile, stat, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { FakeMlSidecar } from "./support/fake-ml-sidecar";
import { chooseReportingPeriod, openReportMonth, signAndDeclare, uploadSignatureImage } from "../support/reports";
import { signaturePhoto } from "../support/signature-photos";
import { rootFontSize } from "../support/type-scale";
import { FIXED_DISPLAY_SWITCHES } from "./support/display";

test("renders the Figma Create Reports arrangement in the actual desktop renderer", async ({ playwright }, testInfo) => {
  test.setTimeout(90_000);
  const directory = await mkdtemp(path.join(tmpdir(), "tanaw-reports-ui-"));
  const fixture = JSON.parse(await readFile(new URL("../../../ml-service/tests/fixtures/reports/entrance-exit-establishment-report.json", import.meta.url), "utf8"));
  const makeCounting = (period: string, unique = 617) => {
    const date = new Date(`${period} 1 00:00:00 GMT+0800`);
    const year = date.getUTCFullYear();
    const month = Number(new Intl.DateTimeFormat("en", { month: "numeric", timeZone: "Asia/Manila" }).format(date));
    const key = `${year}-${String(month).padStart(2, "0")}`;
    return {
      ...fixture.counting,
      enterprise_id: "enterprise-1",
      from_at: new Date(Date.UTC(year, month - 1, 1) - 8 * 3600000).toISOString(),
      to_at: new Date(Date.UTC(year, month, 1) - 8 * 3600000).toISOString(),
      unique_count: unique,
      confirmed_unique_count: unique,
      qualified_observations: unique,
      days: fixture.counting.days.map((day: Record<string, unknown>, index: number) => ({
        ...day,
        business_date: `${key}-${String(index + 1).padStart(2, "0")}`,
        unique_count: index === 0 ? unique : 0,
        // TANAW's male/female estimate splits the day's unique visitors.
        male_count: index === 0 ? Math.floor(unique / 2) - 8 : 0,
        female_count: index === 0 ? unique - Math.floor(unique / 2) + 8 : 0,
        confirmed_unique_count: index === 0 ? unique : 0,
        qualified_observations: index === 0 ? unique : 0,
      })),
    };
  };
  const records = ["September 2026", "August 2026", "July 2026"].map((period, index) => ({
    ...fixture,
    report_id: `E2E-SAVED-${index}`,
    period,
    submitted_at: `2026-${String(10 - index).padStart(2, "0")}-02T02:00:00Z`,
    sync_status: "synced",
    payload: { ...fixture.payload, counting: makeCounting(period, 2), status: index === 0 ? "Submitted" : "Consolidated" },
    counting: makeCounting(period, 2),
  }));
  const originalRecords = JSON.stringify(records);
  const submissions: Array<Record<string, unknown>> = [];
  const uploads: Array<Record<string, unknown>> = [];
  const drafts = new Map<string, unknown>();
  const sidecar = new FakeMlSidecar();
  sidecar.respond = async (request) => {
    const url = new URL(request.url ?? "/", "http://127.0.0.1");
    if (url.pathname === "/metrics/establishment/summary") return { status: 200, body: makeCounting(url.searchParams.get("period") ?? "November 2026") };
    if (url.pathname === "/metrics/establishment/periods")
      return {
        status: 200,
        body: [
          { period: "October 2026", metrics: { entries: fixture.entries, exits: fixture.exits, peak_occupancy: fixture.peak_occupancy, unique_count: 617 }, counting: makeCounting("October 2026") },
        ],
      };
    const readBody = async () => {
      const chunks: Buffer[] = [];
      for await (const chunk of request) chunks.push(Buffer.from(chunk));
      return JSON.parse(Buffer.concat(chunks).toString("utf8"));
    };
    if (url.pathname.startsWith("/reports/drafts/")) {
      if (request.method === "GET") return { status: 200, body: drafts.get(url.pathname) ?? null };
      if (request.method === "DELETE") {
        drafts.delete(url.pathname);
        return { status: 200, body: { updated: 1 } };
      }
      const body = await readBody();
      drafts.set(url.pathname, body);
      return { status: 200, body };
    }
    if (url.pathname === "/reports/local") return { status: 200, body: records };
    if (url.pathname === "/reports/local/pending") return { status: 200, body: { submissions: records.filter((record) => record.sync_status === "pending_cloud_sync"), next_after: null } };
    if (url.pathname === "/reports/local-submit") {
      const body = await readBody();
      submissions.push(body);
      const frozen = makeCounting(body.period);
      const demo = Object.fromEntries(
        ["thisProvMale", "thisProvFemale", "thisProvUnspecified", "otherProvMale", "otherProvFemale", "foreignMale", "foreignFemale"].map((key) => [key, body.payload.demo[key] || "0"]),
      );
      const record = {
        ...fixture,
        report_id: body.report_id,
        submission_id: body.request_id,
        period: body.period,
        unique_count: 617,
        submitted_at: "2026-11-14T02:00:00Z",
        sync_status: "pending_cloud_sync",
        submitted_by_name: body.submitted_by_name ?? `${body.submitted_by_first_name} ${body.submitted_by_last_name}`,
        submitted_by_first_name: body.submitted_by_first_name ?? null,
        submitted_by_last_name: body.submitted_by_last_name ?? null,
        submitted_by_position: body.submitted_by_position ?? null,
        verification: body.verification,
        counting: frozen,
        payload: { ...body.payload, demo, counting: frozen, metrics: { entries: fixture.entries, exits: fixture.exits, peak: fixture.peak_occupancy, unique: 617 } },
      };
      records.push(record);
      return { status: 200, body: record };
    }
    if (url.pathname.startsWith("/reports/local/")) {
      const [, , , reportId, , submissionId, action] = url.pathname.split("/").map(decodeURIComponent);
      const record = records.find((item) => item.report_id === reportId && item.submission_id === submissionId);
      if (request.method === "GET") return { status: 200, body: record ?? null };
      if (action !== "synced") return undefined;
      if (record) record.sync_status = "synced";
      return { status: 200, body: { updated: record ? 1 : 0 } };
    }
    return undefined;
  };
  await sidecar.start();
  let application: ElectronApplication | undefined;
  try {
    const env: Record<string, string> = Object.fromEntries(Object.entries(process.env).filter((entry): entry is [string, string] => entry[1] !== undefined && entry[0] !== "ELECTRON_RUN_AS_NODE"));
    Object.assign(env, { APPDATA: directory, LOCALAPPDATA: directory, TANAW_ML_SERVICE_PORT: String(sidecar.port) });
    application = await playwright._electron.launch({ args: [".", `--user-data-dir=${path.join(directory, "profile")}`, ...FIXED_DISPLAY_SWITCHES], env });
    const user = {
      id: "reports-ui-operator",
      name: "Reports UI Operator",
      email: "reports@example.test",
      role: "enterprise",
      enterpriseId: "enterprise-1",
      enterpriseName: "Tourism UI Preview",
      category: "Cultural Tourism",
    };
    await application.context().route("http://localhost:8000/**", (route) => {
      const pathname = new URL(route.request().url()).pathname;
      // The desktop also reads its own reports from this path; only POSTs are uploads.
      if (pathname === "/operational/desktop/report-submissions" && route.request().method() === "GET") return route.fulfill({ json: [] });
      if (pathname === "/operational/desktop/report-submissions") {
        uploads.push(route.request().postDataJSON());
        return route.fulfill({ status: 202, json: {} });
      }
      const body =
        pathname === "/auth/login" || pathname === "/auth/session"
          ? { token: "reports-ui-test-session", user }
          : pathname === "/auth/me"
            ? user
            : pathname === "/auth/system-settings"
              ? { values: { "display.timeFormat": "12-hour" } }
              : [];
      return route.fulfill({ json: body });
    });
    await application.context().routeWebSocket("**/realtime/ws", (socket) =>
      socket.onMessage((message) => {
        if (typeof message === "string" && JSON.parse(message).type === "auth") socket.send(JSON.stringify({ type: "realtime.ready", heartbeat_seconds: 120 }));
      }),
    );
    await expect.poll(() => application!.windows().some((page) => page.url().startsWith("tanaw-app://desktop"))).toBe(true);
    const page = application.windows().find((candidate) => candidate.url().startsWith("tanaw-app://desktop"))!;
    await page.setViewportSize({ width: 1440, height: 1024 });
    await page.clock.install({ time: new Date("2026-11-14T02:00:00Z") });
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.goto("tanaw-app://desktop/index.html#/login");
    await page.getByPlaceholder("Enter username or registered email").fill(user.email);
    await page.getByPlaceholder("Enter your password").fill("Reports test session password");
    await page.getByRole("button", { name: "Sign in", exact: true }).click();
    await application.evaluate(({ BrowserWindow }) => {
      const window = BrowserWindow.getAllWindows().find((candidate) => candidate.webContents.getURL().startsWith("tanaw-app://desktop"));
      window?.show();
    });
    await page.getByRole("button", { name: "Reports", exact: true }).click();
    await expect(page.getByRole("heading", { name: "Monthly DOT Visitor Report" })).toBeVisible();
    await expect(page.getByText("Report Workspace", { exact: true })).toHaveCount(0);
    await expect(page.getByRole("tab", { name: "Create Reports" })).toHaveAttribute("aria-selected", "true");
    await expect(page.getByRole("status", { name: "System visitor count" })).toHaveText("617");
    // TANAW fills This City for the day; it is not editable.
    await expect(page.getByLabel("This City Total", { exact: true })).toHaveText("617");
    await expect(page.getByLabel("This City Male", { exact: true })).toHaveText("300");
    await expect(page.getByLabel("This City Female", { exact: true })).toHaveText("317");
    await expect(page.getByRole("textbox", { name: "This City Male", exact: true })).toHaveCount(0);
    await expect(page.locator(".report-origin-table tfoot")).toContainText("617");
    // A day with visitors needs its visitor details: other origins, or All from This City.
    await expect(page.getByRole("button", { name: "All from This City", exact: true })).toBeVisible();
    await expect(page.getByText("Enter visitors from other origins, or confirm that all came from This City.", { exact: true })).toBeVisible();
    await expect(page.locator(".report-information")).toHaveCSS("display", "grid");
    const visitor = (await page.locator(".report-visitor-card").boundingBox())!;
    const steps = (await page.locator(".report-next-steps").boundingBox())!;
    expect(steps.x).toBeGreaterThan(visitor.x + visitor.width);
    expect(Math.abs(visitor.y - steps.y)).toBeLessThan(1);
    const mainCard = (await page.locator(".report-create-card").boundingBox())!;
    const createTab = (await page.getByRole("tab", { name: "Create Reports" }).boundingBox())!;
    expect(Math.abs(mainCard.x - 46)).toBeLessThanOrEqual(3);
    // The two views share the header row with the title, at its far right end, centred on the
    // title block. The report starts right under the header's own hairline, with no separate row
    // of tabs in between.
    const root = await rootFontSize(page);
    const heading = page.locator(".reports-heading");
    const headingBox = (await heading.boundingBox())!;
    const title = (await page.locator(".reports-title").boundingBox())!;
    const tablist = page.getByRole("tablist", { name: "Reports workspace", exact: true });
    const tabs = (await tablist.boundingBox())!;
    expect(tabs.x - (title.x + title.width)).toBeGreaterThan(tabs.width);
    expect(Math.abs(tabs.x + tabs.width - (headingBox.x + headingBox.width))).toBeLessThan(1);
    expect(Math.abs(createTab.x - tabs.x)).toBeLessThan(1);
    expect(Math.abs(tabs.y + tabs.height / 2 - (title.y + title.height / 2))).toBeLessThan(2);
    await expect(tablist).toHaveCSS("border-left-width", "0px");
    await expect(heading).toHaveCSS("border-bottom-width", "1px");
    expect(Math.abs(mainCard.y - (headingBox.y + headingBox.height))).toBeLessThan(1);
    // Each view is as wide as its label: 2.75rem tall, 0.375rem apart, following the window's fluid root size.
    const historyTab = (await page.getByRole("tab", { name: "Reports History" }).boundingBox())!;
    expect(createTab.height).toBeCloseTo(2.75 * root, 1);
    expect(createTab.width).toBeLessThan(13.5 * root);
    expect(historyTab.x - (createTab.x + createTab.width)).toBeCloseTo(0.375 * root, 1);
    expect(Math.abs(historyTab.y - createTab.y)).toBeLessThan(1);
    expect(visitor.x).toBeGreaterThanOrEqual(mainCard.x);
    expect(visitor.y).toBeGreaterThan(mainCard.y);
    // Create Reports fits the window without scrolling: the report details, TANAW's count, Visitor
    // Details with its All from This City prompt, Next Steps with both buttons and the note, and the
    // optional notes field. Checked at 1440 × 1024, a maximised 1080p window (1920 × 983) and 1440 × 900.
    for (const size of [
      { width: 1440, height: 1024 },
      { width: 1920, height: 983 },
      { width: 1440, height: 900 },
    ]) {
      await page.setViewportSize(size);
      const content = page.locator(".enterprise-content");
      await expect.poll(() => content.evaluate((element) => element.scrollHeight - element.clientHeight), { message: `${size.width} × ${size.height} scrolls` }).toBeLessThanOrEqual(1);
      const bottom = await content.evaluate((element) => element.getBoundingClientRect().bottom);
      for (const part of [
        page.getByRole("button", { name: "All from This City", exact: true }),
        page.getByRole("button", { name: "Review Report Form", exact: true }),
        // Both buttons and whatever note stands under Submit Report.
        page.locator(".report-workflow-actions"),
        page.getByRole("textbox", { name: "Report notes, Optional", exact: true }),
      ]) {
        const box = (await part.boundingBox())!;
        expect(box.y + box.height, `${size.width} × ${size.height}`).toBeLessThanOrEqual(bottom);
      }
    }
    await page.setViewportSize({ width: 1440, height: 1024 });
    await page.keyboard.press("Escape");
    await page.locator(".reports-heading h1").click();
    await page.screenshot({ path: testInfo.outputPath("reports-create-1440.png") });
    await page.getByRole("button", { name: "Review Report Form", exact: true }).click();
    const preview = page.getByRole("dialog", { name: "Review Report Form", exact: true });
    await expect(preview).toBeVisible();
    const canvas = preview.getByLabel("Scrollable VAR 1 report preview");
    await expect(preview.locator(".var1-official-table tbody tr")).toHaveCount(30);
    const initialZoom = Number(await canvas.getAttribute("data-report-zoom"));
    await preview.getByRole("button", { name: "Zoom In", exact: true }).click();
    await expect.poll(async () => Number(await canvas.getAttribute("data-report-zoom"))).toBeGreaterThan(initialZoom);
    await preview.getByRole("button", { name: "Zoom Out", exact: true }).click();
    await expect.poll(async () => Number(await canvas.getAttribute("data-report-zoom"))).toBeCloseTo(initialZoom, 1);
    await page.screenshot({ path: testInfo.outputPath("reports-review-1440.png") });
    await preview.getByRole("button", { name: "Fit to Page", exact: true }).click();
    await expect.poll(async () => Number(await canvas.getAttribute("data-report-zoom"))).toBeLessThan(initialZoom);
    // The draft being created is submitted from its form; a sent report is printed or downloaded.
    await expect(preview.getByRole("button", { name: "Submit Form", exact: true })).toBeVisible();
    // Edit sits beside Submit Form, to go back to the month in Create Reports.
    const edit = (await preview.getByRole("button", { name: "Edit", exact: true }).boundingBox())!;
    const submitForm = (await preview.getByRole("button", { name: "Submit Form", exact: true }).boundingBox())!;
    expect(Math.abs(edit.y - submitForm.y)).toBeLessThan(1);
    expect(edit.x + edit.width).toBeLessThan(submitForm.x);
    await expect(preview.getByRole("button", { name: "Download PDF", exact: true })).toHaveCount(0);
    await expect(preview.getByRole("button", { name: "Print", exact: true })).toHaveCount(0);
    await preview.getByRole("button", { name: "Close preview", exact: true }).click();
    await expect(page.getByRole("button", { name: "Review Report Form", exact: true })).toBeFocused();
    await page.getByRole("tab", { name: "Reports History" }).click();
    await expect(page.getByRole("heading", { name: "Report History", exact: true })).toBeVisible();
    const historyRows = page.locator(".report-history-table-scroll tbody tr");
    await expect(historyRows).toHaveCount(5);
    for (const row of await historyRows.all()) expect((await row.boundingBox())!.height).toBeLessThanOrEqual(65);
    // Five months fill one page of five; the count and page controls sit under the table.
    const ledgerPages = page.getByRole("navigation", { name: "Report history pages", exact: true });
    await expect(ledgerPages.getByRole("status")).toHaveText("Showing 5 reports");
    await expect(ledgerPages).toContainText("Page 1 of 1");
    await expect(page.getByRole("columnheader", { name: "Reporting Period", exact: true })).toHaveAttribute("aria-sort", "descending");
    await expect(page.getByRole("columnheader", { name: "Submitted by", exact: true })).toBeVisible();
    // Every column, Submitted by included, fits the page at 1440 and 1920 wide without scrolling sideways.
    for (const width of [1440, 1920]) {
      await page.setViewportSize({ width, height: 1024 });
      await expect
        .poll(() => page.locator(".report-history-table-scroll").evaluate((element) => element.scrollWidth - element.clientWidth), { message: `${width} wide scrolls sideways` })
        .toBeLessThanOrEqual(1);
    }
    await page.setViewportSize({ width: 1440, height: 1024 });
    await page.screenshot({ path: testInfo.outputPath("reports-history-1440.png") });
    await page.getByRole("combobox", { name: "Filter reports by status", exact: true }).click();
    await page.getByRole("option", { name: "Consolidated", exact: true }).click();
    await expect(historyRows).toHaveCount(2);
    await page.getByRole("combobox", { name: "Filter reports by status", exact: true }).click();
    await page.getByRole("option", { name: "All Statuses", exact: true }).click();
    await chooseReportingPeriod(page, "October 2026");
    await expect(historyRows).toHaveCount(1);
    await page.locator(".report-history-table-scroll tbody tr").filter({ hasText: "October 2026" }).click();
    await expect(preview).toBeVisible();
    await expect(preview.locator(".var1-document-information dd").first()).toHaveText("October 2026");
    await page.keyboard.press("Escape");
    await openReportMonth(page, "October 2026");
    await expect(page.getByRole("status", { name: "System visitor count" })).toHaveText("617");
    await expect(page.getByRole("button", { name: /Selected day: October 1, 2026/ })).toBeVisible();
    await page.getByRole("textbox", { name: "Other City Male", exact: true }).fill("5");
    await expect(page.getByLabel("This City Total", { exact: true })).toHaveText("612");
    await expect(page.getByLabel("This City Male", { exact: true })).toHaveText("295");
    await expect(page.locator(".report-origin-table tfoot td").last()).toHaveText("617");
    await page.getByRole("button", { name: "Review Report Form", exact: true }).click();
    await expect(page.locator(".var1-official-table tbody tr")).toHaveCount(31);
    await page.getByRole("button", { name: "Close preview", exact: true }).click();
    const reviewBeforeSubmission = (await page.getByRole("button", { name: "Review Report Form", exact: true }).boundingBox())!;
    await page.getByRole("button", { name: "Submit Report", exact: true }).click();
    const sendDialog = page.getByRole("dialog", { name: "Send your October 2026 report to the LGU?" });
    await sendDialog.getByLabel("Last name").fill("Reyes");
    await sendDialog.getByLabel("First name").fill("Ana");
    await sendDialog.getByLabel("Position (optional)").fill("Front desk officer");
    // An uploaded photo is cleaned by a background worker, which loads from the app's own protocol.
    await sendDialog.getByRole("radio", { name: "Upload signature" }).check();
    await uploadSignatureImage(sendDialog, await signaturePhoto(page, { gradient: 0.7, noise: 4 }));
    await expect(sendDialog.getByRole("img", { name: "Your signature, cleaned" })).toBeVisible({ timeout: 20_000 });
    await sendDialog.getByRole("radio", { name: "Draw signature" }).check();
    await signAndDeclare(page, sendDialog);
    await sendDialog.getByRole("button", { name: "Send report", exact: true }).click();
    await expect.poll(() => submissions.length).toBe(1);
    expect(submissions[0]).toMatchObject({ submitted_by_first_name: "Ana", submitted_by_last_name: "Reyes", submitted_by_position: "Front desk officer" });
    await expect.poll(() => uploads.find((item) => item.reportId === submissions[0].report_id)?.submittedBy).toEqual({ name: "Ana Reyes", firstName: "Ana", lastName: "Reyes", position: "Front desk officer" });
    await expect.poll(() => uploads.some((item) => item.reportId === submissions[0].report_id)).toBe(true);
    // The declaration and the signature travel with the exact report they were given for.
    expect(uploads.find((item) => item.reportId === submissions[0].report_id)).toMatchObject({ declaration: { version: "2026-12", accepted: true }, signature: { width: 600, height: 180 } });
    await expect(page.locator(".tanaw-toast--success").getByRole("status").filter({ hasText: "Report sent" })).toContainText(`Reference ${submissions[0].report_id}.`);
    expect(submissions[0].payload).toMatchObject({
      demo: { thisProvMale: "300", thisProvFemale: "317", thisProvUnspecified: "0" },
      var1: { thisCityMale: "295", thisCityFemale: "317", thisCityUnspecified: "0" },
      origins: { "2026-10-01": { otherCity: { male: 5, female: 0 } } },
    });
    await expect(page.getByRole("textbox", { name: "Other City Male", exact: true })).toHaveValue("5");
    await expect(page.getByRole("textbox", { name: "Other City Male", exact: true })).toBeDisabled();
    // The lasting confirmation replaces the subtitle under the report title, so nothing moves.
    const submittedInformation = page.locator(".report-status-line");
    await expect(submittedInformation).toContainText(`Reference ${submissions[0].report_id}`);
    await expect(submittedInformation).toContainText("Waiting for Staff review");
    const reviewAfterSubmission = (await page.getByRole("button", { name: "Review Report Form", exact: true }).boundingBox())!;
    expect(reviewAfterSubmission).toEqual(reviewBeforeSubmission);
    expect((await submittedInformation.boundingBox())!.y).toBeLessThan(reviewAfterSubmission.y);
    // The sent report's form offers Print and Download PDF in place of Submit Form.
    await page.getByRole("button", { name: "Review Report Form", exact: true }).click();
    await expect(preview).toBeVisible();
    await expect(preview.getByRole("button", { name: "Submit Form", exact: true })).toHaveCount(0);
    const exportPath = testInfo.outputPath("official-var1.pdf");
    await application.evaluate(({ BrowserWindow }, savePath) => {
      const window = BrowserWindow.getAllWindows().find((candidate) => candidate.webContents.getURL().startsWith("tanaw-app://desktop"));
      window!.webContents.session.once("will-download", (_event, item) => item.setSavePath(savePath));
    }, exportPath);
    await preview.getByRole("button", { name: "Download PDF", exact: true }).click();
    await expect.poll(async () => (await stat(exportPath).catch(() => null))?.size ?? 0).toBeGreaterThan(1000);
    expect((await readFile(exportPath, "utf8")).startsWith("%PDF-1.4")).toBe(true);
    // Print goes through the main process, which hands the window to the Windows print dialog.
    await application.evaluate(({ BrowserWindow }) => {
      const window = BrowserWindow.getAllWindows().find((candidate) => candidate.webContents.getURL().startsWith("tanaw-app://desktop"));
      window!.webContents.print = (_options, callback) => {
        Object.assign(globalThis, { __var1PrintRequested: true });
        callback?.(true, "");
      };
    });
    await preview.getByRole("button", { name: "Print", exact: true }).click();
    const electronApp = application;
    await expect.poll(() => electronApp.evaluate(() => (globalThis as unknown as { __var1PrintRequested?: boolean }).__var1PrintRequested ?? false)).toBe(true);
    await expect(page.getByText(/could not print the report/)).toHaveCount(0);
    const printed = await application.evaluate(async ({ BrowserWindow }) => {
      const window = BrowserWindow.getAllWindows().find((candidate) => candidate.webContents.getURL().startsWith("tanaw-app://desktop"));
      return (await window!.webContents.printToPDF({ printBackground: true, preferCSSPageSize: true })).toString("base64");
    });
    await writeFile(testInfo.outputPath("native-print-var1.pdf"), Buffer.from(printed, "base64"));
    await preview.getByRole("button", { name: "Close preview", exact: true }).click();
    expect(JSON.stringify(records.slice(0, 3))).toBe(originalRecords);
  } finally {
    if (application) await application.close();
    await sidecar.stop();
    await cleanTemporaryProfile(directory);
  }
});

async function cleanTemporaryProfile(directory: string) {
  const resolvedDirectory = path.resolve(directory);
  if (path.dirname(resolvedDirectory) !== path.resolve(tmpdir()) || !path.basename(resolvedDirectory).startsWith("tanaw-reports-ui-"))
    throw new Error("Refusing to clean an unexpected test directory");
  await rm(resolvedDirectory, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
}
