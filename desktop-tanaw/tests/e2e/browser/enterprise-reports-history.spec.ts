// Enterprise Reports workspace and the unified daily history.
import { selectDashboardPeriod } from "./support/dashboard";
import { expect, test } from "@playwright/test";
import { mlResponse, mockMlRequest, switchTheme } from "./support/preload";
import { signIn, defaultEnterpriseUser } from "./support/session";
import { token } from "../support/theme-and-filters";
import { openReportMonth } from "../support/reports";
import { themeServiceFixture, themeUser } from "../support/theme-fixture";

test("keeps the modern Reports workspace dense, rounded, and fully interactive", async ({ page }) => {
  // About sixty steps across both themes, three viewports and the report preview; a busy full
  // suite run can take longer than the default 30 seconds.
  test.setTimeout(60_000);
  await page.setViewportSize({ width: 1440, height: 900 });
  await signIn(page);
  const reportDemo = {
    thisProvMale: "30",
    thisProvFemale: "30",
    otherProvMale: "15",
    otherProvFemale: "15",
    foreignMale: "5",
    foreignFemale: "5",
  };
  await mockMlRequest(page, "*", (request) => {
    const url = new URL(request.url);
    if (url.pathname === "/context/enterprise") {
      return mlResponse({ status: 200, body: JSON.stringify({ enterprise_id: defaultEnterpriseUser.enterpriseId, enterprise_name: defaultEnterpriseUser.enterpriseName }) });
    }
    if (url.pathname === "/metrics/summary") {
      return mlResponse({
        status: 200,
        body: JSON.stringify({
          entries: 120,
          exits: 80,
          peak_occupancy: 40,
          current_occupancy: 40,
          unique_count: 100,
          estimated_unique_count: 100,
          confirmed_unique_count: 100,
          degraded_unique_count: 0,
          pending_unique_entries: 0,
          repeat_entry_count: 20,
          occupancy_correction_delta: 0,
          total_events: 200,
          unsubmitted_events: 200,
          unsynced_events: 0,
          first_event_at: "2026-08-01T00:00:00Z",
          last_event_at: "2026-08-10T12:00:00Z",
          period: "2026-08",
        }),
      });
    }
    if (url.pathname === "/reports/local") {
      return mlResponse({
        status: 200,
        body: JSON.stringify([
          {
            report_id: "REP-202607",
            period: "July 2026",
            submitted_at: "2026-08-01T01:00:00Z",
            entries: 140,
            exits: 90,
            peak_occupancy: 50,
            unique_count: 100,
            notes: "Monthly operational summary",
            payload: { status: "Consolidated", demo: reportDemo, metrics: { entries: 140, exits: 90, peak: 50, unique: 100 } },
            sync_status: "synced",
            synced_at: "2026-08-01T01:01:00Z",
            camera_breakdown: [],
          },
        ]),
      });
    }
    if (url.pathname.startsWith("/reports/drafts/")) return mlResponse({ status: 200, body: "null" });
    return mlResponse({ status: 503, body: JSON.stringify({ detail: "Not required by Reports presentation coverage" }) });
  });
  await page.route("**/operational/reports/intake", (route) => route.fulfill({ status: 200, contentType: "application/json", body: "[]" }));

  await page.goto("/#/enterprise/reports");
  const workspace = page.locator("[data-reports-surface='var1-workspace']");
  await expect(workspace).toBeVisible();
  await expect(page.getByRole("heading", { name: "Monthly DOT Visitor Report" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Report Workspace" })).toHaveCount(0);
  await expect.poll(() => page.getByText("REP-202607", { exact: true }).count()).toBeGreaterThan(0);
  await expect(page.locator(".report-create-card")).toHaveCSS("border-radius", "16px");
  // The date picker lists the reporting month; dark surfaces stay distinct from the card.
  await page.locator(".report-day-picker > button").click();
  const calendar = page.getByRole("group", { name: /^Days of / });
  await expect(calendar).toBeVisible();
  const raised = await token(page, "--theme-raised");
  await expect(page.locator(".report-day-popover")).toHaveCSS("background-color", raised);
  expect(await page.locator(".report-create-card").evaluate((card) => getComputedStyle(card).backgroundColor)).not.toBe(raised);
  await page.keyboard.press("Escape");
  await expect(calendar).toBeHidden();
  const notes = page.getByPlaceholder("Add notes regarding events, closures, or demographic estimates...");
  await notes.fill("Updated report workspace notes");
  await expect(notes).toHaveValue("Updated report workspace notes");

  const search = page.getByPlaceholder("Search reports");
  await page.getByRole("tab", { name: "Reports History", exact: true }).click();
  await page.locator(".report-history-search > button").click();
  await search.fill("REP-202607");
  await expect(page.getByText("REP-202607", { exact: true }).first()).toBeVisible();
  await page.getByRole("combobox", { name: "Filter reports by status" }).click();
  await page.getByRole("option", { name: "Consolidated" }).click();
  // The whole row opens the report; Reports History has no separate View or Download controls.
  await page.locator("tbody tr").filter({ hasText: "REP-202607" }).click();
  const preview = page.getByRole("dialog", { name: "Review Report Form", exact: true });
  await expect(preview).toBeVisible();
  await expect(preview).toHaveCSS("border-radius", "16px");
  const reportPaper = preview.locator(".var1-document");
  await expect(reportPaper).toHaveCSS("background-color", "rgb(255, 255, 255)");
  await expect(reportPaper).toHaveCSS("color", "rgb(0, 0, 0)");
  await expect(reportPaper.getByRole("heading", { name: "TOURISM ATTRACTION VISITOR RECORD" })).toBeVisible();
  await expect(preview.getByRole("button", { name: "Download PDF" })).toBeEnabled();
  await expect(preview.getByRole("button", { name: "Close preview", exact: true })).toBeVisible();
  await page.setViewportSize({ width: 900, height: 700 });
  await expect(preview).toBeVisible();
  await expect(preview.getByRole("button", { name: "Download PDF" })).toBeVisible();
  await preview.getByRole("button", { name: "Close preview", exact: true }).click();

  await switchTheme(page, "light");
  await expect(page.locator("html")).not.toHaveClass(/dark/);
  // Viewing a report in Reports History leaves Create Reports on the draft being edited.
  await page.getByRole("tab", { name: "Create Reports", exact: true }).click();
  await expect(notes).toHaveValue("Updated report workspace notes");
  await expect(page.getByRole("button", { name: /^Selected day: / })).toBeVisible();
  await openReportMonth(page, "July 2026");
  // A report submitted before daily entry shows its monthly origins; its picker switches months only.
  await expect(page.getByRole("table", { name: "Monthly visitor origins" })).toBeVisible();
  await expect(page.getByRole("button", { name: /Selected month: July 2026/ })).toBeVisible();
  await page.locator(".report-day-picker > button").click();
  await expect(page.getByRole("group", { name: /^Days of / })).toHaveCount(0);
  // Back on the live month, the notes typed on its draft are still there.
  await page.getByRole("button", { name: /^Next month, / }).click();
  await expect(page.getByRole("group", { name: /^Days of / })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(notes).toHaveValue("Updated report workspace notes");
  await page.getByRole("tab", { name: "Reports History", exact: true }).click();
  await page.setViewportSize({ width: 1100, height: 760 });
  await expect(workspace).toBeVisible();
  await expect(page.getByRole("button", { name: "Search reports", exact: true })).toBeVisible();
  await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth + 1)).toBe(true);
});

test("sorts Reports History from its column titles and shows five reports a page", async ({ page }, testInfo) => {
  test.setTimeout(60_000);
  // Six months of 2026: November (open), October (sent), September (not sent), August
  // (consolidated), July (sent) and June (a draft, not sent).
  await page.clock.install({ time: new Date("2026-11-15T02:00:00Z") });
  await page.addInitScript(() => localStorage.setItem("tanaw-enterprise-theme", "light"));
  await page.route("**/auth/**", (route) => {
    const endpoint = new URL(route.request().url()).pathname;
    return route.fulfill({ json: endpoint.endsWith("/me") ? themeUser : endpoint.endsWith("system-settings") ? { values: {} } : { token: "theme-session", user: themeUser } });
  });
  // TANAW's copy of August's report names the LGU account that consolidated it, and when.
  const consolidatedAugust = {
    id: "cloud-august",
    enterpriseId: themeUser.enterpriseId,
    enterprise: themeUser.enterpriseName,
    category: "Parks",
    attraction: { code: "411", typeCode: "4", type: "Sports and Recreational Facilities", category: "Parks", portfolioCategory: "Leisure and Entertainment Tourism", ntdpCode: "TD409" },
    barangay: "Poblacion",
    month: "August",
    period: "August 2026",
    submitted: "2026-11-02T02:00:00Z",
    submittedAt: "2026-11-02T02:00:00Z",
    status: "Consolidated",
    code: "THEME-REPORT-1",
    metrics: { entry: null, exit: null, unique: 0, peak: null },
    remarks: null,
    hasSignature: true,
    reviewedBy: { name: "Jose Rizal", role: "LGU Staff", at: "2026-11-05T01:30:00Z" },
    consolidatedBy: { name: "Maria Santos", role: "LGU Staff", at: "2026-11-10T07:40:00Z" },
  };
  await page.route("**/operational/**", (route) => {
    const path = new URL(route.request().url()).pathname;
    return route.fulfill({ json: path.endsWith("/desktop/report-submissions") && route.request().method() === "GET" ? [consolidatedAugust] : [] });
  });
  await page.routeWebSocket("**/realtime/ws", (socket) =>
    socket.onMessage((message) => {
      if (typeof message === "string" && JSON.parse(message).type === "auth") socket.send(JSON.stringify({ type: "realtime.ready", heartbeat_seconds: 120 }));
    }),
  );
  const respond = themeServiceFixture();
  await mockMlRequest(page, "*", (request) => {
    const response = respond(request);
    return mlResponse({ status: response.status, body: JSON.stringify(response.body) });
  });
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/#/login");
  await page.getByPlaceholder("Enter username or registered email").fill(themeUser.email);
  await page.getByPlaceholder("Enter your password").fill("Theme test password");
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await page.getByRole("button", { name: "Reports", exact: true }).click();
  await page.getByRole("tab", { name: "Reports History", exact: true }).click();

  const table = page.getByRole("region", { name: "Report history table", exact: true });
  const rows = page.locator(".report-history-results tr[role='button']");
  const pages = page.getByRole("navigation", { name: "Report history pages", exact: true });
  const summary = pages.getByRole("status");
  const header = (name: string) => table.getByRole("columnheader", { name, exact: true });
  const sortBy = (name: string) => table.getByRole("button", { name, exact: true }).click();
  const periods = () => rows.evaluateAll((nodes) => nodes.map((row) => row.children[1].textContent!.trim()));
  const statuses = () => rows.locator(".report-status").allTextContents();

  // Newest month first, five to a page, and the Reporting Period title shows it.
  await expect(rows).toHaveCount(5);
  // Every column, Submitted by included, fits at 1440 and 1920 wide; narrower, Time folds under the date.
  const scroll = page.locator(".report-history-table-scroll");
  for (const width of [1920, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    await page.screenshot({ path: testInfo.outputPath(`reports-history-${width}.png`) });
    await expect.poll(() => scroll.evaluate((element) => element.scrollWidth - element.clientWidth), { message: `${width} wide scrolls sideways` }).toBeLessThanOrEqual(1);
    await expect(header("Submitted by")).toBeVisible();
    await expect(header("Time")).toBeVisible();
    await expect(header("Consolidated by")).toBeVisible();
  }
  // Consolidated by names the LGU account from TANAW's record, after Time and before the chevron.
  const consolidators = () => rows.evaluateAll((nodes) => nodes.map((row) => row.children[7].textContent!.trim()));
  expect(await table.locator("thead th").evaluateAll((cells) => cells.map((cell) => cell.textContent!.trim()))).toEqual([
    "Report ID",
    "Reporting Period",
    "Visitor Counted",
    "Status",
    "Submitted by",
    "Date Submitted",
    "Time",
    "Consolidated by",
    "Open",
  ]);
  await expect.poll(consolidators).toEqual(["—", "—", "—", "Maria SantosLGU Staff", "—"]);
  await expect(rows.filter({ hasText: "August 2026" }).locator("[data-consolidator]")).toHaveAttribute("title", "Maria Santos, LGU Staff, consolidated Nov 10, 2026, 3:40 PM");
  await switchTheme(page, "dark");
  await page.waitForTimeout(600);
  await page.screenshot({ path: testInfo.outputPath("reports-history-1440-dark.png"), animations: "disabled" });
  await switchTheme(page, "light");
  await page.setViewportSize({ width: 900, height: 900 });
  await expect(header("Time")).toBeHidden();
  await expect(header("Submitted by")).toBeVisible();
  await expect(rows.filter({ hasText: "October 2026" }).locator(".report-history-submitter")).toHaveText("Ana ReyesFront desk officer");
  await expect(rows.filter({ hasText: "July 2026" }).locator(".report-history-submitter")).toHaveText("Not recorded");
  await page.screenshot({ path: testInfo.outputPath("reports-history-900.png") });
  await page.setViewportSize({ width: 1440, height: 900 });
  expect(await periods()).toEqual(["November 2026", "October 2026", "September 2026", "August 2026", "July 2026"]);
  await expect(header("Reporting Period")).toHaveAttribute("aria-sort", "descending");
  await expect(summary).toHaveText("Showing 1–5 of 6 reports");
  await expect(pages).toContainText("Page 1 of 2");
  await expect(pages.getByRole("button", { name: "Previous", exact: true })).toBeDisabled();
  await expect(pages.getByRole("button", { name: "Page 1", exact: true })).toHaveAttribute("aria-current", "page");
  // The pages sit under the table, outside it.
  await expect(table.getByRole("navigation")).toHaveCount(0);

  // Page 2 holds the sixth month.
  await pages.getByRole("button", { name: "Next", exact: true }).click();
  await expect(rows).toHaveCount(1);
  expect(await periods()).toEqual(["June 2026"]);
  await expect(summary).toHaveText("Showing 6–6 of 6 reports");
  await expect(pages).toContainText("Page 2 of 2");
  await expect(pages.getByRole("button", { name: "Page 2", exact: true })).toHaveAttribute("aria-current", "page");
  await expect(pages.getByRole("button", { name: "Next", exact: true })).toBeDisabled();

  // A title sorts every report, not only the page in view, and starts again at page one.
  await sortBy("Reporting Period");
  await expect(header("Reporting Period")).toHaveAttribute("aria-sort", "ascending");
  await expect(pages.getByRole("button", { name: "Page 1", exact: true })).toHaveAttribute("aria-current", "page");
  expect(await periods()).toEqual(["June 2026", "July 2026", "August 2026", "September 2026", "October 2026"]);

  // Statuses sort in the filter's order (Pending, Submitted, Missing, Consolidated); one column at a time is marked.
  await sortBy("Status");
  await expect(header("Status")).toHaveAttribute("aria-sort", "ascending");
  await expect(header("Reporting Period")).not.toHaveAttribute("aria-sort");
  await expect.poll(statuses).toEqual(["Pending", "Submitted", "Submitted", "Missing", "Missing"]);
  await sortBy("Status");
  await expect(header("Status")).toHaveAttribute("aria-sort", "descending");
  await expect.poll(statuses).toEqual(["Consolidated", "Missing", "Missing", "Submitted", "Submitted"]);

  // Date Submitted starts newest first; the months not sent yet stay at the end.
  await sortBy("Date Submitted");
  await expect(header("Date Submitted")).toHaveAttribute("aria-sort", "descending");
  await pages.getByRole("button", { name: "Page 2", exact: true }).click();
  expect(await periods()).toEqual(["September 2026"]);
  // A month not sent yet names nobody and has no date.
  await expect(rows.first().locator("td").nth(4)).toHaveText("—");
  await expect(rows.first().locator("td").nth(5)).toHaveText("—");

  // Submitted by sorts by name, A to Z; reports naming nobody and months not sent stay at the end.
  const submitters = () => rows.evaluateAll((nodes) => nodes.map((row) => row.children[4].textContent!.trim()));
  await sortBy("Submitted by");
  await expect(header("Submitted by")).toHaveAttribute("aria-sort", "ascending");
  // The rows naming nobody keep their usual (newest month first) order among themselves.
  await expect.poll(submitters).toEqual(["Ana ReyesFront desk officer", "Mark Bautista", "—", "—", "Not recorded"]);
  await sortBy("Submitted by");
  await expect(header("Submitted by")).toHaveAttribute("aria-sort", "descending");
  expect((await submitters()).slice(0, 2)).toEqual(["Mark Bautista", "Ana ReyesFront desk officer"]);
  // Consolidated by sorts by name too; reports not consolidated stay at the end.
  await sortBy("Consolidated by");
  await expect(header("Consolidated by")).toHaveAttribute("aria-sort", "ascending");
  expect((await consolidators())[0]).toBe("Maria SantosLGU Staff");
  await sortBy("Date Submitted");

  // A new search starts again at page one, keeping the chosen order.
  await page.locator(".report-history-search > button").click();
  await page.getByRole("searchbox", { name: "Search reports" }).fill("2026");
  await expect(summary).toHaveText("Showing 1–5 of 6 reports");
  await expect(pages.getByRole("button", { name: "Page 1", exact: true })).toHaveAttribute("aria-current", "page");
  await expect(header("Date Submitted")).toHaveAttribute("aria-sort", "descending");
  await page.keyboard.press("Escape");

  // A filter narrows every page's reports; what fits one page still shows its count.
  await page.getByRole("combobox", { name: "Filter reports by status" }).click();
  await page.getByRole("option", { name: "Missing", exact: true }).click();
  await expect(rows).toHaveCount(2);
  await expect(summary).toHaveText("Showing 2 reports");
  await expect(pages).toContainText("Page 1 of 1");

  // Reporting Period starts newest first again, and a row on a later page still opens its report.
  await page.getByRole("combobox", { name: "Filter reports by status" }).click();
  await page.getByRole("option", { name: "All Statuses", exact: true }).click();
  await sortBy("Reporting Period");
  await expect(header("Reporting Period")).toHaveAttribute("aria-sort", "descending");
  await pages.getByRole("button", { name: "Page 2", exact: true }).click();
  await expect(rows).toHaveCount(1);
  await rows.filter({ hasText: "June 2026" }).click();
  await expect(page.getByRole("dialog", { name: "Review Report Form", exact: true })).toBeVisible();
});

test("presents unified daily history and distinguishes observed zero from missing data", async ({ page }) => {
  test.setTimeout(60_000);
  await page.setViewportSize({ width: 1100, height: 760 });
  await signIn(page);
  await mockMlRequest(page, "/metrics/establishment/live", () =>
    mlResponse({
      status: 200,
      body: JSON.stringify({
        enterprise_id: defaultEnterpriseUser.enterpriseId,
        occupancy: 15,
        partial_occupancy: 15,
        state: "estimated",
        contributions: [],
        excluded_camera_ids: [],
        missing_camera_ids: [],
      }),
    }),
  );
  await mockMlRequest(page, "/metrics/establishment/summary", (request) => {
    const query = new URL(request.url).searchParams;
    const start = query.get("start")!;
    const end = query.get("end")!;
    const length = Math.round((Date.parse(end) - Date.parse(start)) / 86400000);
    const zero = length === 30;
    const days = Array.from({ length }, (_, index) => ({
      business_date: new Date(Date.parse(start) + index * 86400000 + 8 * 3600000).toISOString().slice(0, 10),
      covered_ms: 86400000,
      qualified_observations: zero ? 0 : 2,
      identification_state: "available",
      unique_count: zero ? 0 : 2,
      peak_occupancy: zero ? 0 : 3,
    }));
    return mlResponse({
      status: 200,
      body: JSON.stringify({
        enterprise_id: defaultEnterpriseUser.enterpriseId,
        from_at: start,
        to_at: end,
        days,
        days_available: length,
        days_requested: length,
        unique_count: zero ? 0 : length * 2,
        entries: zero ? 0 : length * 3,
        exits: zero ? 0 : length,
        peak_occupancy: zero ? 0 : 3,
        reconciliation_state: "estimated",
        identification_state: "available",
        movement_state: "available",
        coverage_ratio: 1,
        unresolved_observations: 0,
        source_breakdown: [],
      }),
    });
  });
  await mockMlRequest(page, "/reports/local", () => mlResponse({ status: 200, body: "[]" }));
  await page.goto("/#/enterprise/dashboard");
  const header = page.locator("[data-unified-metrics-header]");
  await expect(header.getByText("Live Occupancy", { exact: true })).toBeVisible();
  await expect(header.locator('[data-metric-segment="occupancy"]').getByText("15", { exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: /^Dashboard date range/ })).toContainText("Today,");
  await expect(header.locator('[data-metric-segment="entries"]').getByText("3", { exact: true })).toBeVisible();
  await selectDashboardPeriod(page, "Month");
  await expect(header.locator('[data-metric-segment="entries"]').getByText("0", { exact: true })).toBeVisible();
  // An observed zero is a figure, 0; "No visitors recorded yet" is kept for a period with no data.
  await expect(header.locator('[data-metric-segment="peak"]').getByText("0", { exact: true })).toBeVisible();
  await expect(header.locator('[data-metric-segment="peak"]')).not.toContainText("No visitors recorded yet");
  await selectDashboardPeriod(page, "Today");
  await expect(page.getByRole("button", { name: "Back to present" })).toHaveCount(0);
  await switchTheme(page, "light");
  await expect(page.locator("html")).not.toHaveClass(/dark/);
});

test("keeps the camera-service warning and explains unavailable historical data", async ({ page }) => {
  test.setTimeout(60_000);
  await page.setViewportSize({ width: 1100, height: 760 });
  await signIn(page);
  let requests = 0;
  await mockMlRequest(page, "/metrics/establishment/summary", () => {
    requests += 1;
    return mlResponse({ status: 503, body: JSON.stringify({ detail: "Establishment history intentionally unavailable" }) });
  });
  await page.goto("/#/enterprise/dashboard");
  await expect(page.getByRole("heading", { name: "Dashboard", exact: true })).toBeVisible();
  await expect.poll(() => requests).toBeGreaterThan(0);
  await expect(page.getByText("History unavailable. Check the local camera service.", { exact: true }).first()).toBeVisible();
  await expect(page.getByRole("group", { name: /Visitor traffic chart/ })).toHaveCount(0);
});
