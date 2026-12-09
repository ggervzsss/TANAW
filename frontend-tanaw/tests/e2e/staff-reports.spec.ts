import { deflateSync } from "node:zlib";
import { expect, test, type Page } from "@playwright/test";
import { json, mockPortalSession, portalUser, waitForStillPage, type PortalTheme } from "./support/session";

test.use({ timezoneId: "Asia/Manila" });

const enterprises = [
  { id: "plaza", name: "City Plaza Shops", category: "Shopping", barangay: "Poblacion", complianceOwner: "Plaza Operator" },
  { id: "resort", name: "Laguna Lakeside Resort", category: "Resort", barangay: "Landayan", complianceOwner: "Resort Operator" },
];

function intakeReport(overrides: Record<string, unknown> = {}) {
  return {
    id: "plaza-oct",
    enterpriseId: "plaza",
    enterprise: "City Plaza Shops",
    category: "Shopping",
    attraction: { code: "205", typeCode: "2", type: "Shopping", category: "Mall", portfolioCategory: "Shopping Tourism", ntdpCode: "TD205" },
    barangay: "Poblacion",
    month: "October",
    period: "October 2026",
    submitted: "2026-11-09T09:00:00+08:00",
    submittedAt: "2026-11-09T09:00:00+08:00",
    status: "Pending Review",
    code: "RPT-2026-10-003",
    metrics: { entry: 40, exit: 38, unique: 35, peak: "12" },
    submittedBy: { name: "Joy Mercado", firstName: "Joy", lastName: "Mercado", position: "Front desk officer" },
    submittedByAccount: { accountId: "account-plaza", email: "plaza@example.test" },
    receivedAt: "2026-11-09T09:00:04+08:00",
    declaration: { version: "2026-12", acknowledgedAt: "2026-11-09T09:00:04+08:00" },
    hasSignature: true,
    ...overrides,
  };
}

const crcTable = Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});
function pngChunk(kind: string, body: Buffer) {
  const head = Buffer.alloc(8);
  head.writeUInt32BE(body.length, 0);
  head.write(kind, 4, "ascii");
  let c = 0xffffffff;
  for (const byte of Buffer.concat([head.subarray(4), body])) c = crcTable[(c ^ byte) & 0xff] ^ (c >>> 8);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE((c ^ 0xffffffff) >>> 0, 0);
  return Buffer.concat([head, body, crc]);
}

/** An uploaded signature as TANAW keeps it: a transparent PNG of blue-black ink alone. */
function uploadedSignature(width = 480, height = 140) {
  const rows = Buffer.alloc(height * (1 + width * 4));
  for (let y = 0; y < height; y += 1)
    for (let x = 0; x < width; x += 1) {
      const t = x / width;
      const curve = height * 0.55 + Math.sin(t * Math.PI * 4) * height * 0.28;
      if (Math.abs(y - curve) < 3) rows.set([24, 32, 88, 255], y * (1 + width * 4) + 1 + x * 4);
    }
  const header = Buffer.alloc(13);
  header.writeUInt32BE(width, 0);
  header.writeUInt32BE(height, 4);
  header.set([8, 6, 0, 0, 0], 8);
  const png = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), pngChunk("IHDR", header), pngChunk("IDAT", deflateSync(rows)), pngChunk("IEND", Buffer.alloc(0))]);
  return { kind: "image", width, height, mediaType: "image/png", data: png.toString("base64") };
}

const DECLARATION =
  "I hereby certify that I am the person responsible for submitting this report on behalf of the enterprise. I confirm that I have thoroughly reviewed and verified the information contained in this report and that, to the best of my knowledge, the submitted information is accurate and complete.";

/** What GET /reports/intake/{id}/verification returns for a report sent with a declaration and signature. */
function verificationOf(report: Record<string, unknown>) {
  return {
    id: report.id,
    code: report.code,
    enterprise: report.enterprise,
    period: report.period,
    status: report.status,
    submittedAt: report.submittedAt,
    receivedAt: report.receivedAt,
    submittedBy: report.submittedBy,
    submittedByAccount: report.submittedByAccount,
    notes: report.notes ?? null,
    declaration: report.declaration ? { ...(report.declaration as object), text: DECLARATION } : null,
    signature: !report.hasSignature
      ? null
      : report.signatureUploaded
        ? uploadedSignature()
        : {
          kind: "drawn",
          width: 600,
          height: 180,
          strokes: [
            [
              [60, 120],
              [110, 50],
              [160, 125],
              [210, 60],
              [260, 118],
            ],
            [
              [300, 110],
              [380, 70],
              [460, 112],
              [540, 80],
            ],
          ],
        },
    signatureSha256: report.hasSignature ? "a".repeat(64) : null,
    submissionSha256: report.hasSignature ? "b".repeat(64) : null,
    recordIntact: report.hasSignature ? true : null,
    reviewedBy: report.reviewedBy ?? null,
    consolidatedBy: report.consolidatedBy ?? null,
  };
}

const MONTH_NAMES = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

/** Serves the reporting API's month filter and month list from a fixture list, as the backend would. */
function intakeResponse(url: URL, intake: readonly Record<string, unknown>[]) {
  if (url.pathname.endsWith("/reports/intake/months")) {
    const counts = new Map<string, number>();
    for (const report of intake) counts.set(String(report.period), (counts.get(String(report.period)) ?? 0) + 1);
    return [...counts]
      .map(([period, reportCount]) => {
        const [name, year] = period.split(" ");
        return { period, month: `${year}-${String(MONTH_NAMES.indexOf(name) + 1).padStart(2, "0")}`, reportCount };
      })
      .sort((left, right) => right.month.localeCompare(left.month));
  }
  const period = url.searchParams.get("period");
  return period ? intake.filter((report) => report.period === period) : intake;
}

async function mockReports(
  page: Page,
  options: {
    theme?: PortalTheme;
    now: string;
    enterprises?: Record<string, unknown>[];
    intake?: Record<string, unknown>[];
    final?: Record<string, unknown>[];
    notifications?: Record<string, unknown>[];
  },
) {
  const state = { intake: options.intake ?? [intakeReport()], updates: [] as unknown[], verificationReads: [] as string[] };
  await page.clock.setFixedTime(new Date(options.now));
  await mockPortalSession(page, portalUser("staff"), { theme: options.theme });
  await page.route("**/operational/**", (route) => {
    const request = route.request();
    const path = new URL(request.url()).pathname;
    if (path.endsWith("/reports/enterprises")) return route.fulfill(json(options.enterprises ?? enterprises));
    const status = /\/reports\/intake\/([^/]+)\/status$/.exec(path);
    if (status && request.method() === "PATCH") {
      state.updates.push(request.postDataJSON());
      // TANAW records the signed-in account that accepted the report, and when.
      const reviewedBy = { name: "Portal Tester", role: "LGU Staff", at: options.now };
      state.intake = state.intake.map((report) => (report.id === status[1] ? { ...report, ...request.postDataJSON(), reviewedBy } : report));
      return route.fulfill(json(state.intake.find((report) => report.id === status[1])));
    }
    const verification = /\/reports\/intake\/([^/]+)\/verification$/.exec(path);
    if (verification) {
      state.verificationReads.push(verification[1]);
      const report = state.intake.find((item) => item.id === verification[1]);
      return report ? route.fulfill(json(verificationOf(report))) : route.fulfill({ status: 404, json: { detail: "Report not found." } });
    }
    if (path.endsWith("/reports/intake") || path.endsWith("/reports/intake/months")) return route.fulfill(json(intakeResponse(new URL(request.url()), state.intake)));
    if (path.endsWith("/reports/final")) return route.fulfill(json(options.final ?? []));
    if (path.endsWith("/notifications")) return route.fulfill(json(options.notifications ?? []));
    const read = /\/notifications\/([^/]+)$/.exec(path);
    if (read && request.method() === "PATCH") return route.fulfill(json({ ...options.notifications?.find((item) => item.id === read[1]), readAt: options.now }));
    return route.fulfill(json([]));
  });
  return state;
}

test("A submitted report is Reviewing and can only be accepted; an enterprise yet to send one is Waiting", async ({ page }) => {
  const state = await mockReports(page, { now: "2026-11-24T10:00:00+08:00" });
  await page.goto("/staff/reports?month=2026-10&report=plaza-oct");
  const dialog = page.getByRole("dialog", { name: "Enterprise report", exact: true });
  // The header says whose report it is and where it stands; TANAW's green thread runs along the top.
  await expect(dialog.getByText("October 2026 · Waiting for your review", { exact: true })).toBeVisible();
  await expect(dialog.locator("header").getByText("City Plaza Shops", { exact: true })).toBeVisible();
  await expect(dialog.locator('[data-dialog-accent="thread"]')).toBeVisible();
  await expect(dialog.getByText("No notes were sent with this report.")).toBeVisible();
  // The report opens on its VAR 2M sheet, with no status or report number above it.
  await expect(dialog.getByRole("table", { name: "City Plaza Shops VAR 2M" })).toBeVisible();
  await expect(dialog.getByText("Reviewing", { exact: true })).toHaveCount(0);
  // Under the sheet: who vouched for the report, read only.
  const verification = dialog.getByRole("region", { name: "Submission verification" });
  const sheetBox = (await dialog.getByRole("table", { name: "City Plaza Shops VAR 2M" }).boundingBox())!;
  const railBox = (await verification.boundingBox())!;
  // The sheet keeps the dialog's full width and the record reads as a band under it.
  expect(railBox.y).toBeGreaterThan(sheetBox.y + sheetBox.height - 1);
  await expect(dialog.getByRole("table", { name: "City Plaza Shops VAR 2M" })).toBeInViewport({ ratio: 1 });
  const value = (label: string) => verification.locator("dt", { hasText: new RegExp(`^${label}$`) }).locator("+ dd");
  await expect(verification.locator("dt")).toHaveText(["Submitted by", "Position", "Date and time submitted", "Declaration of Verification", "Electronic signature", "Submission notes"]);
  await expect(value("Submitted by")).toContainText("Joy Mercado");
  await expect(value("Submitted by")).toContainText("Sent from the plaza@example.test account");
  await expect(value("Position")).toHaveText("Front desk officer");
  await expect(value("Date and time submitted")).toContainText("Nov 9, 2026, 9:00 AM");
  await expect(value("Declaration of Verification")).toContainText(DECLARATION);
  await expect(value("Declaration of Verification")).toContainText("Acknowledged by the submitter");
  await expect(value("Electronic signature").getByRole("img", { name: "Electronic signature of Joy Mercado" })).toBeVisible();
  await expect(verification).toContainText("Unchanged since TANAW received it.");
  await expect(verification.locator("input, textarea, select")).toHaveCount(0);
  expect(state.verificationReads).toEqual(["plaza-oct"]);
  // The enterprise report has no download or print.
  await expect(dialog.getByRole("button", { name: "Download PDF" })).toHaveCount(0);
  await expect(dialog.getByRole("button", { name: "Print" })).toHaveCount(0);
  await expect(dialog.getByRole("button", { name: "Accept report" })).toBeVisible();
  // What accepting records sits beside the button.
  await expect(dialog.locator("footer")).toContainText("Accepting records your name and the time with this report.");
  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();

  await expect(page.getByText("Reports for October 2026, due November 10. Accept each submitted report, then generate the consolidated report.")).toBeVisible();
  // Missing first, then Submitted (the table opens sorted by Submission); the submitted report is Reviewing, the missing one Waiting.
  const rows = page.locator("tbody tr");
  await expect(rows.nth(0)).toContainText("Laguna Lakeside Resort");
  await expect(rows.nth(1)).toContainText("City Plaza Shops");
  await expect(page.getByRole("columnheader", { name: "Submission" })).toHaveAttribute("aria-sort", "ascending");
  const pager = page.getByRole("navigation", { name: "Report pages" });
  await expect(pager.getByRole("status")).toHaveText("Showing 2 enterprises");
  await expect(pager.getByText("Page 1 of 1", { exact: true })).toBeVisible();
  const plaza = page.getByRole("row", { name: /City Plaza Shops/ });
  const resort = page.getByRole("row", { name: /Laguna Lakeside Resort/ });
  await expect(plaza.getByText("Submitted", { exact: true })).toBeVisible();
  await expect(plaza.getByText("Reviewing", { exact: true })).toBeVisible();
  // The Submitted by column names the person with their position beneath; the account stays in the report.
  await expect(page.getByRole("columnheader", { name: "Submitted by" })).toBeVisible();
  await expect(plaza.getByText("Joy Mercado", { exact: true })).toBeVisible();
  await expect(plaza.getByText("Front desk officer", { exact: true })).toBeVisible();
  await expect(plaza).not.toContainText("plaza@example.test");
  await expect(resort.getByText("Missing", { exact: true })).toBeVisible();
  await expect(resort.getByText("Waiting", { exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: "Generate consolidated report" })).toBeDisabled();
  // No progress summary line sits beside the filters.
  await expect(page.locator("#staff-reports-status")).toHaveCount(0);
  await expect(page.getByText(/received reports? consolidated/)).toHaveCount(0);

  // Waiting lists the enterprise that has not sent a report; the filter is kept in the address.
  await page.getByRole("combobox", { name: "Staff review" }).click();
  await expect(page.getByRole("option")).toHaveText(["All reviews", "Waiting", "Reviewing", "Accepted", "Consolidated"]);
  await page.getByRole("option", { name: "Waiting", exact: true }).click();
  await expect(page).toHaveURL(/review=waiting/);
  await expect(resort).toBeVisible();
  await expect(plaza).toHaveCount(0);
  // One summary under the table says what the filters left.
  await expect(pager.getByRole("status")).toHaveText("Showing 1 matching enterprise");
  await expect(page.getByText(/Showing \d+ of \d+ enterprises/)).toHaveCount(0);

  await page.getByRole("combobox", { name: "Staff review" }).click();
  await page.getByRole("option", { name: "Reviewing", exact: true }).click();
  await expect(page).toHaveURL(/review=reviewing/);
  await expect(resort).toHaveCount(0);
  await page.getByRole("button", { name: "Review the report from City Plaza Shops" }).click();
  await dialog.getByRole("button", { name: "Accept report" }).click();
  await expect.poll(() => state.updates).toEqual([{ status: "Ready to Consolidate", remarks: "Accepted for consolidation." }]);
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(page).not.toHaveURL(/report=/);

  await page.getByRole("button", { name: "Clear filters" }).click();
  // Accepted until it is in the month's consolidated report.
  await expect(plaza.getByText("Accepted", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "View the report from City Plaza Shops" }).click();
  await expect(dialog.getByRole("button", { name: "Accept report" })).toHaveCount(0);
  // The decision names the signed-in account that made it.
  await expect(dialog.getByRole("region", { name: "Submission verification" })).toContainText("Accepted byPortal Tester · LGU Staff · Nov 24, 2026, 10:00 AM");
  await expect(dialog.getByRole("button", { name: "Download PDF" })).toHaveCount(0);
  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();
});

test("Before the due date an enterprise without a report is Pending, not Missing", async ({ page }) => {
  await mockReports(page, { now: "2026-11-05T10:00:00+08:00", intake: [] });
  await page.goto("/staff/reports");
  await expect(page.getByRole("button", { name: "Reporting month October 2026" })).toBeVisible();
  // Both enterprises are Pending, not Missing, so the Pending filter lists them. Options carry no counts.
  await page.getByRole("combobox", { name: "Submission" }).click();
  await expect(page.getByRole("option")).toHaveText(["All submissions", "Missing", "Pending", "Submitted"]);
  await page.getByRole("option", { name: "Pending", exact: true }).click();
  await expect(page).toHaveURL(/submission=pending/);
  await expect(page.getByRole("row", { name: /City Plaza Shops/ })).toBeVisible();
  await expect(page.getByRole("row", { name: /Laguna Lakeside Resort/ })).toBeVisible();
  await page.getByRole("button", { name: "Clear filters" }).click();
  await expect(page).not.toHaveURL(/submission=/);

  // Search narrows the list, and Clear filters brings everyone back.
  await page.getByRole("searchbox", { name: "Search reports" }).fill("lakeside");
  await expect(page).toHaveURL(/q=lakeside/);
  await expect(page.getByRole("row", { name: /City Plaza Shops/ })).toHaveCount(0);
  await page.getByRole("button", { name: "Clear filters" }).click();
  await expect(page.getByRole("row", { name: /City Plaza Shops/ })).toBeVisible();
  await expect(page).not.toHaveURL(/q=/);
  const row = page.getByRole("row", { name: /Laguna Lakeside Resort/ });
  await expect(row.getByText("Due Nov 10")).toBeVisible();
  await expect(row.getByText("Pending", { exact: true })).toBeVisible();
});

test("A report-submitted notification opens that report in its own month", async ({ page }) => {
  const notification = {
    id: "n-1",
    recipientAccountId: "staff-1",
    title: "Enterprise Report Submitted",
    message: "City Plaza Shops submitted RPT-2026-10-003 for October 2026.",
    type: "Enterprise Report Submitted",
    severity: "Info",
    sourceType: "enterprise.report",
    sourceId: "plaza-oct",
    targetId: "plaza-oct",
    targetPeriod: "October 2026",
    createdBy: "City Plaza Shops",
    recipientRole: "staff",
    recipientEnterpriseId: null,
    createdAt: "2026-12-01T05:22:00Z",
    readAt: null,
  };
  // December 1: the page opens on November, the month before.
  await mockReports(page, { now: "2026-12-01T13:30:00+08:00", notifications: [notification] });
  await page.goto("/staff/reports");
  await expect(page.getByRole("button", { name: /November 2026/ }).first()).toBeVisible();

  await page.getByRole("button", { name: "1 unread notifications" }).click();
  await page.getByRole("button", { name: /City Plaza Shops submitted RPT-2026-10-003/ }).click();

  await expect(page).toHaveURL(/\/staff\/reports\?month=2026-10&report=plaza-oct$/);
  const dialog = page.getByRole("dialog");
  await expect(dialog).toContainText("City Plaza Shops");
  await expect(dialog.getByRole("button", { name: "Accept report" })).toBeVisible();
});

test("A draft whose month is now complete is finalized, not generated again", async ({ page }) => {
  const draft = {
    id: "CON-OCT-2026-0002",
    title: "Citywide Tourism Aggregation",
    period: "October 2026",
    generatedOn: "2026-11-12",
    preparedBy: "LGU Staff",
    preparedRole: "Staff Processing Division",
    status: "Draft",
    enterpriseCount: 1,
    enterpriseTotal: 2,
    generatedAt: "2026-11-12T08:00:00+08:00",
    updatedAt: "2026-11-12T08:00:00+08:00",
    totalEntry: null,
    totalExit: null,
    totalUnique: 50,
    sources: [{ id: "x", enterpriseProfileId: "resort", attractionCode: "301", enterprise: "Laguna Lakeside Resort", code: "RPT-2026-10-011", unique: 50, entry: null, exit: null }],
  };
  const intake = [
    intakeReport({ status: "Ready to Consolidate" }),
    intakeReport({ id: "x", enterpriseId: "resort", enterprise: "Laguna Lakeside Resort", status: "Consolidated", code: "RPT-2026-10-011" }),
  ];
  await mockReports(page, { now: "2026-11-24T10:00:00+08:00", final: [draft], intake });
  await page.goto("/staff/reports?month=2026-10");

  await expect(page.getByRole("row", { name: /City Plaza Shops/ }).getByText("Accepted", { exact: true })).toBeVisible();
  await expect(page.getByRole("row", { name: /Laguna Lakeside Resort/ }).getByText("Consolidated", { exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: "Update draft consolidated report" })).toHaveCount(0);
  await page.getByRole("button", { name: "Finalize consolidated report" }).click();
  const confirm = page.getByRole("dialog", { name: "Finalize consolidated report?" });
  await expect(confirm).toContainText("Add the 1 accepted report to the October 2026 draft and finalize the monthly report (VAR 2M).");
  await expect(confirm.getByRole("button", { name: "Finalize report" })).toBeVisible();
});

for (const theme of ["light", "dark"] as const) {
  test(`An uploaded signature shows as the image on paper, under the full-width sheet, in ${theme} mode`, async ({ page }, testInfo) => {
    await page.setViewportSize({ width: 1680, height: 960 });
    await mockReports(page, { theme, now: "2026-11-24T10:00:00+08:00", intake: [intakeReport({ signatureUploaded: true, notes: "Two days closed for repairs." })] });
    await page.goto("/staff/reports?month=2026-10&report=plaza-oct");
    const dialog = page.getByRole("dialog", { name: "Enterprise report", exact: true });
    const verification = dialog.getByRole("region", { name: "Submission verification" });
    const signature = verification.getByRole("img", { name: "Electronic signature of Joy Mercado" });
    await expect(signature).toBeVisible();
    // The image itself, scaled to fit without stretching, on a light sheet in either theme.
    expect(await signature.evaluate((element) => [element.tagName, getComputedStyle(element).objectFit])).toEqual(["IMG", "contain"]);
    expect(await signature.evaluate((image: HTMLImageElement) => image.complete && image.naturalWidth)).toBe(480);
    await expect(verification).toContainText("Front desk officer · Uploaded signature image");
    await expect(verification.getByText("Two days closed for repairs.", { exact: true })).toBeVisible();
    // Even on a wide screen the record sits under the sheet, which keeps the dialog's full width.
    const sheet = (await dialog.getByRole("table", { name: "City Plaza Shops VAR 2M" }).boundingBox())!;
    const band = (await verification.boundingBox())!;
    expect(band.y).toBeGreaterThan(sheet.y + sheet.height - 1);
    expect(await dialog.locator(".tanaw-var-scroll").first().evaluate((element) => element.scrollWidth <= element.clientWidth + 1)).toBe(true);
    // One scroll area: the dialog body. The band reads in three rows: who and when; the declaration
    // beside the signature; the notes.
    await expect(dialog.locator(".tanaw-report-review-rail")).toHaveCSS("overflow-y", "visible");
    await expect(dialog.locator("[data-dialog-body]")).toHaveCSS("overflow-y", "auto");
    const box = async (area: string) => (await verification.locator(`[data-area="${area}"]`).boundingBox())!;
    const [submitter, position, date, declaration, signed, notes] = await Promise.all(["submitter", "position", "date", "declaration", "signature", "notes"].map(box));
    expect(Math.abs(position.y - submitter.y)).toBeLessThan(2);
    expect(Math.abs(date.y - submitter.y)).toBeLessThan(2);
    expect(Math.abs(signed.y - declaration.y)).toBeLessThan(2);
    expect(signed.x).toBeGreaterThan(declaration.x + declaration.width);
    expect(declaration.y).toBeGreaterThan(submitter.y + submitter.height);
    expect(notes.y).toBeGreaterThan(declaration.y + declaration.height - 1);
    await signature.scrollIntoViewIfNeeded();
    await expect(dialog.getByRole("button", { name: "Accept report" })).toBeInViewport();
    await waitForStillPage(page);
    await page.screenshot({ path: testInfo.outputPath(`staff-report-uploaded-signature-${theme}.png`), animations: "disabled" });
  });

  test(`Staff reports and consolidated reports read clearly in ${theme} mode`, async ({ page }, testInfo) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    const final = [
      {
        id: "CON-SEP-2026-0001",
        title: "Citywide Tourism Aggregation",
        period: "September 2026",
        generatedOn: "2026-10-09",
        preparedBy: "LGU Staff",
        preparedRole: "Staff Processing Division",
        status: "Finalized",
        enterpriseCount: 2,
        enterpriseTotal: 2,
        generatedAt: "2026-10-09T08:00:00+08:00",
        updatedAt: "2026-10-09T08:00:00+08:00",
        totalEntry: null,
        totalExit: null,
        totalUnique: 70552,
        sources: [{ id: "s1", enterpriseProfileId: "plaza", attractionCode: "205", enterprise: "City Plaza Shops", code: "RPT-2026-09-003", unique: 70552, entry: null, exit: null }],
      },
    ];
    // The resort's report was sent before TANAW recorded who submitted it, or asked for a declaration.
    const legacy = intakeReport({
      id: "x",
      enterpriseId: "resort",
      enterprise: "Laguna Lakeside Resort",
      status: "Ready to Consolidate",
      code: "RPT-2026-10-011",
      submittedBy: null,
      submittedByAccount: null,
      receivedAt: null,
      declaration: null,
      hasSignature: false,
    });
    await mockReports(page, { theme, now: "2026-11-24T10:00:00+08:00", final, intake: [intakeReport(), legacy] });
    await page.goto("/staff/reports?month=2026-10");
    await expect(page.getByRole("button", { name: "Review the report from City Plaza Shops" })).toBeVisible();
    await expect(page.getByRole("row", { name: /City Plaza Shops/ })).toContainText("Joy Mercado");
    await expect(page.getByRole("row", { name: /Laguna Lakeside Resort/ }).getByText("Not recorded", { exact: true })).toBeVisible();
    await waitForStillPage(page);
    await page.screenshot({ path: testInfo.outputPath(`staff-reports-${theme}.png`), animations: "disabled" });

    // A report sent before TANAW asked says Not recorded rather than show anything made up.
    await page.getByRole("button", { name: "View the report from Laguna Lakeside Resort" }).click();
    const dialog = page.getByRole("dialog", { name: "Enterprise report", exact: true });
    await expect(dialog.getByRole("table", { name: "Laguna Lakeside Resort VAR 2M" })).toBeVisible();
    const legacyVerification = dialog.getByRole("region", { name: "Submission verification" });
    await expect(legacyVerification.getByText("Not recorded", { exact: true })).toHaveCount(4);
    await expect(legacyVerification.getByRole("img")).toHaveCount(0);
    await page.keyboard.press("Escape");
    await expect(dialog).toBeHidden();
    await page.getByRole("button", { name: "Review the report from City Plaza Shops" }).click();
    await expect(dialog.getByRole("table", { name: "City Plaza Shops VAR 2M" })).toBeVisible();
    const signature = dialog.getByRole("img", { name: "Electronic signature of Joy Mercado" });
    await expect(signature).toBeVisible();
    await signature.scrollIntoViewIfNeeded();
    await waitForStillPage(page);
    await page.screenshot({ path: testInfo.outputPath(`staff-report-dialog-${theme}.png`), animations: "disabled" });
    await page.keyboard.press("Escape");
    await expect(dialog).toBeHidden();

    await page.goto("/staff/consolidated-reports");
    const row = page.getByRole("table", { name: "Monthly reports for 2026" }).getByRole("row", { name: /September 2026/ });
    await expect(row).toContainText("2 of 2");
    await expect(row).toContainText("70,552");
    await expect(row).toContainText("Oct 9, 2026");
    await waitForStillPage(page);
    await page.screenshot({ path: testInfo.outputPath(`consolidated-reports-${theme}.png`), animations: "disabled" });
  });
}

// Seven enterprises for October 2026: more than one page of five. Three have sent nothing (Missing).
const manyEnterprises = [
  ...enterprises,
  { id: "museum", name: "Cuyab Heritage Museum", category: "Museum", barangay: "Cuyab", complianceOwner: "Museum Operator" },
  { id: "market", name: "San Pedro Public Market", category: "Shopping", barangay: "Poblacion", complianceOwner: "Market Operator" },
  { id: "park", name: "Bagong Silang Park", category: "Park", barangay: "Bagong Silang", complianceOwner: "Park Operator" },
  { id: "chapel", name: "Riverside Chapel", category: "Heritage", barangay: "Landayan", complianceOwner: "Chapel Operator" },
  { id: "hall", name: "Almeda Hall", category: "Events", barangay: "Nueva", complianceOwner: "Hall Operator" },
];
const sentOn = (day: string) => ({ submitted: `2026-11-${day}T09:00:00+08:00`, submittedAt: `2026-11-${day}T09:00:00+08:00` });
// City Plaza Shops and Bagong Silang Park name who submitted; the museum and the chapel sent theirs before that was recorded.
const unrecorded = { submittedBy: null, submittedByAccount: null };
const manyIntake = [
  intakeReport(),
  intakeReport({ id: "museum-oct", enterpriseId: "museum", enterprise: "Cuyab Heritage Museum", barangay: "Cuyab", status: "Ready to Consolidate", code: "RPT-2026-10-005", ...sentOn("05"), ...unrecorded }),
  intakeReport({
    id: "park-oct",
    enterpriseId: "park",
    enterprise: "Bagong Silang Park",
    barangay: "Bagong Silang",
    code: "RPT-2026-10-007",
    ...sentOn("12"),
    submittedBy: { name: "Ramon Bautista", position: null },
    submittedByAccount: { accountId: "account-park", email: "park@example.test" },
  }),
  intakeReport({ id: "chapel-oct", enterpriseId: "chapel", enterprise: "Riverside Chapel", barangay: "Landayan", status: "Consolidated", code: "RPT-2026-10-002", ...sentOn("03"), ...unrecorded }),
];
// Missing (by name), then Reviewing, Accepted and Consolidated.
const defaultPageOne = ["Almeda Hall", "Laguna Lakeside Resort", "San Pedro Public Market", "Bagong Silang Park", "City Plaza Shops"];
const defaultPageTwo = ["Cuyab Heritage Museum", "Riverside Chapel"];

async function expectRows(page: Page, names: readonly string[]) {
  const rows = page.locator("tbody tr");
  await expect(rows).toHaveCount(names.length);
  for (const [index, name] of names.entries()) await expect(rows.nth(index)).toContainText(name);
}

test("Staff Reports show five enterprises a page and sort the whole list", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await mockReports(page, { now: "2026-11-24T10:00:00+08:00", enterprises: manyEnterprises, intake: manyIntake });
  await page.goto("/staff/reports?month=2026-10");
  const pager = page.getByRole("navigation", { name: "Report pages" });
  const header = (name: string) => page.getByRole("columnheader", { name, exact: true });

  // The table opens sorted by Submission, Missing first, five to a page.
  await expectRows(page, defaultPageOne);
  await expect(header("Submission")).toHaveAttribute("aria-sort", "ascending");
  await expect(header("Enterprise")).not.toHaveAttribute("aria-sort");
  await expect(page.getByRole("columnheader", { name: "Action" })).not.toHaveAttribute("aria-sort");
  await expect(page.getByRole("columnheader", { name: "Action" }).getByRole("button")).toHaveCount(0);
  await expect(pager.getByRole("status")).toHaveText("Showing 1–5 of 7 enterprises");
  await expect(pager.getByText("Page 1 of 2", { exact: true })).toBeVisible();
  await expect(pager.getByRole("button", { name: "Previous" })).toBeDisabled();

  // The next page carries on in the same order.
  await pager.getByRole("button", { name: "Next" }).click();
  await expect(page).toHaveURL(/[?&]page=2/);
  await expectRows(page, defaultPageTwo);
  await expect(pager.getByRole("status")).toHaveText("Showing 6–7 of 7 enterprises");
  await expect(pager.getByRole("button", { name: "Page 2" })).toHaveAttribute("aria-current", "page");
  await expect(pager.getByRole("button", { name: "Next" })).toBeDisabled();

  // A column sorts the whole list, A to Z first, and goes back to the first page.
  await header("Enterprise").getByRole("button").click();
  await expect(page).toHaveURL(/sort=enterprise&dir=asc/);
  await expect(page).not.toHaveURL(/page=/);
  await expect(header("Enterprise")).toHaveAttribute("aria-sort", "ascending");
  await expect(header("Submission")).not.toHaveAttribute("aria-sort");
  await expectRows(page, ["Almeda Hall", "Bagong Silang Park", "City Plaza Shops", "Cuyab Heritage Museum", "Laguna Lakeside Resort"]);
  await header("Enterprise").getByRole("button").click();
  await expect(page).toHaveURL(/sort=enterprise&dir=desc/);
  await expect(header("Enterprise")).toHaveAttribute("aria-sort", "descending");
  await expectRows(page, ["San Pedro Public Market", "Riverside Chapel", "Laguna Lakeside Resort", "Cuyab Heritage Museum", "City Plaza Shops"]);

  // Submitted by sorts by the person's name, A to Z; reports that do not record one, and enterprises
  // that sent nothing, come last whichever way it runs.
  await header("Submitted by").getByRole("button").click();
  await expect(page).toHaveURL(/sort=submittedBy&dir=asc/);
  await expect(header("Submitted by")).toHaveAttribute("aria-sort", "ascending");
  await expectRows(page, ["City Plaza Shops", "Bagong Silang Park", "Almeda Hall", "Laguna Lakeside Resort", "San Pedro Public Market"]);
  await header("Submitted by").getByRole("button").click();
  await expect(page).toHaveURL(/sort=submittedBy&dir=desc/);
  await expectRows(page, ["Bagong Silang Park", "City Plaza Shops", "Almeda Hall", "Laguna Lakeside Resort", "San Pedro Public Market"]);
  await pager.getByRole("button", { name: "Next" }).click();
  await expectRows(page, ["Cuyab Heritage Museum", "Riverside Chapel"]);
  await expect(page.getByRole("row", { name: /Cuyab Heritage Museum/ }).getByText("Not recorded", { exact: true })).toBeVisible();
  await expect(page.getByRole("row", { name: /Riverside Chapel/ }).getByText("Not recorded", { exact: true })).toBeVisible();

  // Sent starts newest first; enterprises that sent nothing come last.
  await header("Sent").getByRole("button").click();
  await expect(page).toHaveURL(/sort=sent&dir=desc/);
  await expect(header("Sent")).toHaveAttribute("aria-sort", "descending");
  await expectRows(page, ["Bagong Silang Park", "City Plaza Shops", "Cuyab Heritage Museum", "Riverside Chapel", "Almeda Hall"]);

  // A search starts again on the first page and keeps the order.
  await pager.getByRole("button", { name: "Page 2" }).click();
  await expect(page).toHaveURL(/[?&]page=2/);
  await page.getByRole("searchbox", { name: "Search reports" }).fill("Landayan");
  await expect(page).toHaveURL(/q=Landayan/);
  await expect(page).not.toHaveURL(/page=/);
  await expectRows(page, ["Riverside Chapel", "Laguna Lakeside Resort"]);
  await expect(pager.getByRole("status")).toHaveText("Showing 2 matching enterprises");
  await expect(pager.getByText("Page 1 of 1", { exact: true })).toBeVisible();
  await expect(header("Sent")).toHaveAttribute("aria-sort", "descending");

  // The row still opens its report.
  await page.getByRole("button", { name: "View the report from Riverside Chapel" }).click();
  await expect(page).toHaveURL(/report=chapel-oct/);
  await expect(page.getByRole("dialog", { name: "Enterprise report", exact: true })).toContainText("Riverside Chapel");
});

test("A link to a report on a later page shows that page, and closing the report keeps it", async ({ page }) => {
  await mockReports(page, { now: "2026-11-24T10:00:00+08:00", enterprises: manyEnterprises, intake: manyIntake });
  await page.goto("/staff/reports?month=2026-10&report=museum-oct");
  const dialog = page.getByRole("dialog", { name: "Enterprise report", exact: true });
  await expect(dialog.locator("header").first()).toContainText("Cuyab Heritage Museum");
  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();
  await expect(page).toHaveURL(/\/staff\/reports\?month=2026-10&page=2$/);
  await expectRows(page, defaultPageTwo);
  await expect(page.getByRole("navigation", { name: "Report pages" }).getByText("Page 2 of 2", { exact: true })).toBeVisible();
});

test("On a phone Staff Reports sort from a menu and keep the page controls above the Generate bar", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await mockReports(page, { now: "2026-11-24T10:00:00+08:00", enterprises: manyEnterprises, intake: manyIntake });
  await page.goto("/staff/reports?month=2026-10");
  await expectRows(page, defaultPageOne);

  // The stacked rows have no column headers, so "Sort by" picks the column and the arrow turns it round.
  const sortBy = page.getByRole("combobox", { name: "Sort by" });
  await expect(sortBy).toBeVisible();
  await sortBy.click();
  await page.getByRole("option", { name: "Enterprise", exact: true }).click();
  await expect(page).toHaveURL(/sort=enterprise&dir=asc/);
  await expectRows(page, ["Almeda Hall", "Bagong Silang Park", "City Plaza Shops", "Cuyab Heritage Museum", "Laguna Lakeside Resort"]);
  await page.getByRole("button", { name: "Enterprise, ascending. Reverse the order" }).click();
  await expect(page).toHaveURL(/sort=enterprise&dir=desc/);
  await expectRows(page, ["San Pedro Public Market", "Riverside Chapel", "Laguna Lakeside Resort", "Cuyab Heritage Museum", "City Plaza Shops"]);

  // Scrolled to the end, the page controls sit above the Generate bar along the foot of the screen.
  const pager = page.getByRole("navigation", { name: "Report pages" });
  const bar = page.locator(".tanaw-staff-generate[data-ready]");
  await expect(bar).toBeVisible();
  await expect(pager.getByText("Page 1 of 2", { exact: true })).toBeVisible();
  await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
  await expect
    .poll(async () => {
      const [pagerBox, barBox] = await Promise.all([pager.boundingBox(), bar.boundingBox()]);
      return pagerBox && barBox ? barBox.y - (pagerBox.y + pagerBox.height) : -1;
    })
    .toBeGreaterThanOrEqual(0);
  await pager.getByRole("button", { name: "Next" }).click();
  await expectRows(page, ["Bagong Silang Park", "Almeda Hall"]);
});

function monthlyReport(month: string, visitors: number, year = 2026) {
  const index = MONTH_NAMES.indexOf(month);
  const code = `${month.slice(0, 3).toUpperCase()}-${year}`;
  // Generated on the 9th of the month after.
  const generated = new Date(Date.UTC(year, index + 1, 9)).toISOString().slice(0, 10);
  return {
    id: `CON-${code}-0001`,
    title: "Citywide Tourism Aggregation",
    period: `${month} ${year}`,
    generatedOn: generated,
    preparedBy: "LGU Staff",
    preparedRole: "Staff Processing Division",
    status: "Finalized",
    enterpriseCount: 2,
    enterpriseTotal: 2,
    generatedAt: `${generated}T08:00:00+08:00`,
    updatedAt: `${generated}T08:00:00+08:00`,
    totalEntry: null,
    totalExit: null,
    totalUnique: visitors,
    sources: [{ id: `${code}-s1`, enterpriseProfileId: "plaza", attractionCode: "205", enterprise: "City Plaza Shops", code: `RPT-${code}-003`, unique: visitors, entry: null, exit: null }],
  };
}

test("Consolidated monthly reports show five a page, newest first, and sort the whole year", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  const final = [
    monthlyReport("March", 500),
    monthlyReport("April", 300),
    monthlyReport("May", 700),
    monthlyReport("June", 100),
    monthlyReport("July", 900),
    monthlyReport("August", 200),
    monthlyReport("September", 600),
    monthlyReport("December", 400, 2025),
  ];
  await mockReports(page, { now: "2026-11-24T10:00:00+08:00", final });
  await page.goto("/staff/consolidated-reports");
  const table = page.getByRole("table", { name: "Monthly reports for 2026" });
  const pager = page.getByRole("navigation", { name: "Monthly report pages" });
  const header = (name: string) => table.getByRole("columnheader", { name, exact: true });
  const expectMonths = async (months: readonly string[]) => {
    const rows = table.locator("tbody tr");
    await expect(rows).toHaveCount(months.length);
    for (const [index, month] of months.entries()) await expect(rows.nth(index)).toContainText(`${month} 2026`);
  };

  // Latest month first, five to a page.
  await expectMonths(["September", "August", "July", "June", "May"]);
  await expect(header("Month")).toHaveAttribute("aria-sort", "descending");
  await expect(pager.getByRole("status")).toHaveText("Showing 1–5 of 7 monthly reports");
  await expect(pager.getByText("Page 1 of 2", { exact: true })).toBeVisible();
  await pager.getByRole("button", { name: "Page 2" }).click();
  await expect(page).toHaveURL(/[?&]page=2/);
  await expectMonths(["April", "March"]);
  await expect(pager.getByRole("status")).toHaveText("Showing 6–7 of 7 monthly reports");

  // Visitors sorts the whole year, fewest first, and goes back to the first page.
  await header("Visitors").getByRole("button").click();
  await expect(page).toHaveURL(/sort=visitors&dir=asc/);
  await expect(page).not.toHaveURL(/page=/);
  await expect(header("Visitors")).toHaveAttribute("aria-sort", "ascending");
  await expect(header("Month")).not.toHaveAttribute("aria-sort");
  await expectMonths(["June", "August", "April", "March", "September"]);
  await header("Visitors").getByRole("button").click();
  await expect(header("Visitors")).toHaveAttribute("aria-sort", "descending");
  await expectMonths(["July", "May", "September", "March", "April"]);
  await pager.getByRole("button", { name: "Next" }).click();
  await expectMonths(["August", "June"]);

  // Another year starts on its first page.
  await page.getByRole("combobox", { name: "Year" }).click();
  await page.getByRole("option", { name: "2025", exact: true }).click();
  await expect(page).toHaveURL(/year=2025/);
  await expect(page).not.toHaveURL(/page=/);
  await expect(page.getByRole("table", { name: "Monthly reports for 2025" }).locator("tbody tr")).toHaveCount(1);
  await expect(pager.getByRole("status")).toHaveText("Showing 1 monthly report");

  // A link to an older month shows the page that holds it, and closing the report keeps that page.
  await page.goto("/staff/consolidated-reports?year=2026&report=CON-MAR-2026-0001");
  const viewer = page.getByRole("dialog", { name: "Monthly report (VAR 2M)" });
  await expect(viewer).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(viewer).toBeHidden();
  await expect(page).toHaveURL(/\/staff\/consolidated-reports\?year=2026&page=2$/);
  await expectMonths(["April", "March"]);
  await expect(table.getByRole("button", { name: "View the March 2026 report" })).toBeVisible();
});
