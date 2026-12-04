// Admin Enterprise Reports: the monthly report list, its filters, and the per-enterprise report details.
import { expect, test, type Page } from "@playwright/test";
import { json, mockPortalSession, portalUser, waitForStillPage, type PortalTheme } from "./support/session";

// Due dates are local calendar days in San Pedro, Laguna.
test.use({ timezoneId: "Asia/Manila" });

const admin = portalUser("admin", { id: "admin-enterprise-reports", email: "admin.reports@example.test" });
const attraction = { code: "411", typeCode: "4", type: "Sports and Recreational Facilities", category: "Parks", portfolioCategory: "Leisure and Entertainment Tourism", ntdpCode: "TD409" };
const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

const enterprises = [
  { id: "market", name: "San Pedro Public Market", category: "Public Market", barangay: "Poblacion", complianceOwner: "Edwin Ramos" },
  { id: "resort", name: "Laguna Lakeside Resort", category: "Resort", barangay: "Landayan", complianceOwner: "Rosa Lim" },
  { id: "museum", name: "Cuyab Heritage Museum", category: "Museum", barangay: "Cuyab", complianceOwner: "Ben Tan" },
  { id: "newcomer", name: "Bagong Park", category: "Park", barangay: "Narra", complianceOwner: "Ana Cruz" },
];

function account(enterpriseId: string, createdAt: string, managerName: string, phone: string) {
  return {
    id: `account-${enterpriseId}`,
    email: `${enterpriseId}@example.test`,
    phone,
    firstName: null,
    lastName: null,
    enterpriseName: enterpriseId,
    category: null,
    managerName,
    barangay: null,
    address: null,
    latitude: null,
    longitude: null,
    locationUpdatedAt: null,
    enterpriseId,
    gatewayStatus: null,
    buildingCapacity: 100,
    displayName: enterpriseId,
    role: "enterprise",
    title: "Enterprise",
    status: "active",
    isActivated: true,
    isProtectedDefault: false,
    profileChangeRequests: [],
    createdAt,
    lastLoginAt: null,
  };
}

const accounts = [
  account("market", "2026-01-05T09:00:00+08:00", "Edwin Ramos", "0917 555 0101"),
  account("resort", "2025-03-10T09:00:00+08:00", "Rosa Lim", "0917 555 0102"),
  account("museum", "2026-02-01T09:00:00+08:00", "Ben Tan", "0917 555 0103"),
  account("newcomer", "2026-11-15T09:00:00+08:00", "Ana Cruz", "0917 555 0104"),
];

function intake(enterpriseId: string, monthIndex: number, status: string, submittedAt: string, code: string, from: readonly (typeof enterprises)[number][] = enterprises) {
  const enterprise = from.find((item) => item.id === enterpriseId)!;
  return {
    id: `${enterpriseId}-2026-${monthIndex + 1}`,
    enterpriseId,
    enterprise: enterprise.name,
    category: enterprise.category,
    attraction,
    barangay: enterprise.barangay,
    month: MONTHS[monthIndex],
    period: `${MONTHS[monthIndex]} 2026`,
    submitted: submittedAt,
    submittedAt,
    status,
    code,
    metrics: { entry: null, exit: null, unique: 40, peak: "12" },
  };
}

// The market sent every 2026 report except July; October is consolidated.
const marketReports = [0, 1, 2, 3, 4, 5, 7, 8].map((index) => intake("market", index, "Consolidated", `2026-${String(index + 2).padStart(2, "0")}-03T09:00:00+08:00`, `RPT-2026-${String(index + 1).padStart(2, "0")}-001`));
// The market's October report names who submitted it; the museum's was sent before TANAW recorded that.
const reports = [
  ...marketReports,
  {
    ...intake("market", 9, "Consolidated", "2026-11-01T08:30:00+08:00", "RPT-2026-10-001"),
    submittedBy: { name: "Lorna Dizon", position: "Market administrator" },
    submittedByAccount: { accountId: "account-market", email: "market@example.test" },
  },
  { ...intake("museum", 9, "Pending Review", "2026-11-12T10:00:00+08:00", "RPT-2026-10-002"), submittedBy: null, submittedByAccount: null },
];

const logs = [
  {
    id: "log-review",
    timestamp: "2026-11-12T14:20:00+08:00",
    category: "Staff Operation",
    severity: "Success",
    actor: "Maria Santos",
    actorRole: "LGU Staff",
    action: "Report Ready to Consolidate",
    target: "San Pedro Public Market",
    summary: "Maria Santos marked RPT-2026-10-001 from San Pedro Public Market as Ready to Consolidate.",
    sourceId: "market-2026-10",
    metadata: { enterpriseId: "market", period: "October 2026", remarks: null },
  },
];

const finalReports = [
  {
    id: "CON-OCT-2026-0001",
    title: "Citywide Tourism Aggregation",
    period: "October 2026",
    generatedOn: "2026-11-21",
    preparedBy: "Jose Cruz",
    preparedRole: "Staff Processing Division",
    status: "Finalized",
    enterpriseCount: 1,
    enterpriseTotal: 1,
    generatedAt: "2026-10-09T08:00:00+08:00",
    updatedAt: "2026-10-09T08:00:00+08:00",
    totalEntry: null,
    totalExit: null,
    totalUnique: 40,
    sources: [{ id: "market-2026-10", enterpriseProfileId: "market-profile", enterprise: "San Pedro Public Market", attractionCode: "411", code: "RPT-2026-10-001", unique: 40, entry: null, exit: null }],
  },
];

const mapEnterprises = [
  {
    id: "market",
    name: "San Pedro Public Market",
    barangay: "Poblacion",
    category: "Public Market",
    fullAddress: "Poblacion, San Pedro, Laguna",
    lat: 14.36,
    lng: 121.06,
    totalLiveOccupancy: 10,
    estimatedUniqueCount: 40,
    monitoringStatus: "Fully Monitoring",
    occupancyStatus: "Normal",
    cameraMonitoring: { status: "running", configuredCameraCount: 6, activeCameraCount: 6, healthyCameraCount: 6, startingCameraCount: 0, stoppedCameraCount: 0, errorCameraCount: 0 },
  },
];

// Twelve enterprises for paging: five missed the October report, seven sent it on different days in November.
const pagedSent: readonly (readonly [id: string, name: string, novemberDay: number | null])[] = [
  ["aplaya", "Aplaya Boardwalk", 5],
  ["bayanan", "Bayanan Park", null],
  ["calendola", "Calendola Plaza", 2],
  ["cuyab", "Cuyab Museum", 9],
  ["estrella", "Estrella Gardens", null],
  ["fatima", "Fatima Grounds", 1],
  ["gsis", "GSIS Market", 7],
  ["landayan", "Landayan Shrine", null],
  ["laram", "Laram Sports Center", 3],
  ["magsaysay", "Magsaysay Hall", null],
  ["narra", "Narra Lakeside", 8],
  ["pacita", "Pacita Mall", null],
];
const pagedEnterprises = pagedSent.map(([id, name]) => ({ id, name, category: "Park", barangay: "Poblacion", complianceOwner: "Edwin Ramos" }));

type ReportFixture = { enterprises: typeof enterprises; accounts: typeof accounts; reports: typeof reports };

const pagedFixture: ReportFixture = {
  enterprises: pagedEnterprises,
  accounts: pagedEnterprises.map((enterprise, index) => account(enterprise.id, "2025-06-02T09:00:00+08:00", "Edwin Ramos", `0917 555 02${String(index).padStart(2, "0")}`)),
  reports: pagedSent.flatMap(([id, , day], index) =>
    day === null ? [] : [intake(id, 9, "Pending Review", `2026-11-${String(day).padStart(2, "0")}T09:00:00+08:00`, `RPT-2026-10-${String(index + 101)}`, pagedEnterprises)],
  ),
};

async function openEnterpriseReports(page: Page, path = "/admin/reports", theme: PortalTheme = "light", heading = "Enterprise Reports", fixture: ReportFixture = { enterprises, accounts, reports }) {
  const { enterprises, accounts, reports } = fixture;
  // After the October due date (Nov 10), before the November one (Dec 10).
  await page.clock.setFixedTime(new Date("2026-11-24T10:00:00+08:00"));
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.route("**/operational/**", (route) => {
    const url = new URL(route.request().url());
    const pathname = url.pathname;
    if (pathname.endsWith("/reports/enterprises")) return route.fulfill(json(enterprises));
    // The month's table reads `?period=October 2026`; other months come from the list of all reports.
    if (pathname.endsWith("/reports/intake/months")) {
      const months = [...new Set(reports.map((report) => report.period))].map((period) => {
        const monthIndex = MONTHS.indexOf(period.split(" ")[0]);
        return { period, month: `2026-${String(monthIndex + 1).padStart(2, "0")}`, reportCount: reports.filter((report) => report.period === period).length };
      });
      return route.fulfill(json(months.sort((left, right) => right.month.localeCompare(left.month))));
    }
    if (pathname.endsWith("/reports/intake")) {
      const period = url.searchParams.get("period");
      return route.fulfill(json(period ? reports.filter((report) => report.period === period) : reports));
    }
    if (pathname.endsWith("/reports/final")) return route.fulfill(json(finalReports));
    if (pathname.endsWith("/map-enterprises")) return route.fulfill(json(mapEnterprises));
    return route.fulfill(json([]));
  });
  await page.route("**/activity-logs**", (route) => route.fulfill(json(logs)));
  await page.route("**/accounts/enterprises", (route) => route.fulfill(json(accounts)));
  await mockPortalSession(page, admin, { theme });
  await page.goto(path);
  await expect(page.getByRole("heading", { level: 1, name: heading })).toBeVisible();
}

const reportRows = (page: Page) => page.getByRole("list", { name: "Enterprise reports" }).getByRole("button");
const listHeadings = (page: Page) => page.getByRole("group", { name: "Sort enterprise reports" });
const listPages = (page: Page) => page.getByRole("navigation", { name: "Enterprise report pages" });
/** The report page's "Submitted by" item: the term and what it says. */
const submitterItem = (page: Page) => page.getByRole("main").locator("dl > div", { has: page.locator("dt", { hasText: /^Submitted by$/ }) });
/** Rows or months whose text starts with each name, in this order. */
const startingWith = (names: readonly string[]) => names.map((name) => new RegExp(`^${name}`));

test("lists each enterprise's report for the reporting month, missing first, with working filters", async ({ page }) => {
  await openEnterpriseReports(page);

  await expect(page.getByText("Who sent their October 2026 report, when it arrived, and where it is in review.", { exact: false })).toBeVisible();
  await expect(page.getByRole("button", { name: "Reporting month October 2026" })).toBeVisible();
  // Bagong Park registered in November, so it has no October report to send.
  await expect(page.getByText("3 of 3 enterprises", { exact: true })).toBeVisible();
  await expect(reportRows(page)).toHaveCount(3);
  await expect(reportRows(page).nth(0)).toContainText("Laguna Lakeside Resort");
  await expect(reportRows(page).nth(0)).toContainText("Landayan · No report yet");
  await expect(reportRows(page).nth(0)).toContainText("Not sent");
  await expect(reportRows(page).nth(0)).toContainText("14 days overdue");
  await expect(reportRows(page).nth(1)).toContainText("Cuyab Heritage Museum");
  // A late report shows only the day it was sent, without an "after due" note.
  await expect(reportRows(page).nth(1)).toContainText("Nov 12");
  await expect(reportRows(page).nth(1)).not.toContainText("after due");
  await expect(reportRows(page).nth(1)).toContainText("Not reviewed");
  await expect(reportRows(page).nth(2)).toContainText("San Pedro Public Market");
  await expect(reportRows(page).nth(2)).toContainText("Poblacion · RPT-2026-10-001");
  await expect(reportRows(page).nth(2)).toContainText("Consolidated");
  await expect(reportRows(page).nth(2)).toContainText("Maria Santos");
  // One page of five holds all three; the Submission heading says the list is in its order.
  await expect(page.getByText("Showing 3 enterprises", { exact: true })).toBeVisible();
  await expect(listPages(page)).toContainText("Page 1 of 1");
  await expect(listHeadings(page).getByRole("button", { name: /^Submission/ })).toHaveAccessibleName(/^Submission ?, sorted ascending$/);
  await expect(listHeadings(page).getByRole("button", { name: /^Enterprise/ })).toHaveAccessibleName("Enterprise");
  // Wide screens sort from the headings, so the "Sort by" menu for stacked rows is not shown.
  await expect(page.getByRole("combobox", { name: "Sort by" })).toBeHidden();

  await page.getByRole("combobox", { name: "Submission status" }).click();
  await page.getByRole("option", { name: "Missing" }).click();
  await expect(page.getByText("1 of 3 enterprises", { exact: true })).toBeVisible();
  await expect(reportRows(page)).toHaveCount(1);
  await page.getByRole("combobox", { name: "Submission status" }).click();
  await page.getByRole("option", { name: "All statuses" }).click();

  await page.getByRole("searchbox", { name: "Search reports" }).fill("maria");
  await expect(reportRows(page)).toHaveCount(1);
  await expect(reportRows(page).first()).toContainText("San Pedro Public Market");
  await page.getByRole("searchbox", { name: "Search reports" }).fill("nothing like this");
  await expect(page.getByText("No reports match")).toBeVisible();
  await page.getByRole("button", { name: "Clear filters" }).click();
  await expect(reportRows(page)).toHaveCount(3);

  // The reporting month is chosen from a year of months, up to this month; there are no step arrows.
  await expect(page.getByRole("button", { name: "Next month" })).toHaveCount(0);
  await page.getByRole("button", { name: "Reporting month October 2026" }).click();
  await page.getByRole("dialog", { name: "Choose the reporting month" }).getByRole("button", { name: "November 2026" }).click();
  await expect(page).toHaveURL(/month=November&year=2026/);
  await expect(page.getByText("4 of 4 enterprises", { exact: true })).toBeVisible();
  await expect(page.getByText("Due Dec 10")).toHaveCount(4);

  // Or jumps to any month since the first enterprise registered (Laguna Lakeside Resort, March 2025).
  await page.getByRole("button", { name: "Reporting month November 2026" }).click();
  const months = page.getByRole("dialog", { name: "Choose the reporting month" });
  await expect(months.getByRole("button", { name: /^October 2026/ })).toHaveAccessibleName("October 2026, Latest month due");
  await expect(months.getByRole("button", { name: "December 2026" })).toBeDisabled();
  await months.getByRole("button", { name: "Previous year" }).click();
  await expect(months.getByRole("button", { name: "Previous year" })).toBeDisabled();
  await expect(months.getByRole("button", { name: "February 2025" })).toBeDisabled();
  await months.getByRole("button", { name: "June 2025" }).click();
  await expect(months).toHaveCount(0);
  await expect(page).toHaveURL(/month=June&year=2025/);
  await expect(page.getByRole("button", { name: "Reporting month June 2025" })).toBeFocused();
  await expect(page.getByText("1 of 1 enterprise", { exact: true })).toBeVisible();
});

test("opens an enterprise's report page with its history and report log, and goes back to the list", async ({ page }, testInfo) => {
  await openEnterpriseReports(page);

  const marketRow = reportRows(page).filter({ hasText: "San Pedro Public Market" });
  await marketRow.click();
  await expect(page).toHaveURL(/enterprise=market&month=October&year=2026/);
  // The report details take the whole page, not a dialog over the list.
  await expect(page.getByRole("heading", { level: 1, name: "San Pedro Public Market" })).toBeVisible();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(page.getByRole("list", { name: "Enterprise reports" })).toHaveCount(0);
  const detail = page.getByRole("main");
  await expect(detail.getByText("Brgy. Poblacion, San Pedro, Laguna")).toBeVisible();
  await expect(detail.getByText("Edwin Ramos")).toBeVisible();
  await expect(detail.getByText("Cameras monitoring")).toBeVisible();
  await expect(detail.getByText("6/6", { exact: true })).toBeVisible();
  await expect(detail.getByText("Jan 2026")).toBeVisible();
  await expect(detail.getByText("October 2026 report")).toBeVisible();
  // The person the market named for the report, their position, and the account it was sent from.
  const submitter = submitterItem(page);
  await expect(submitter).toBeVisible();
  await expect(submitter.getByText("Lorna Dizon", { exact: true })).toBeVisible();
  await expect(submitter.getByText("Market administrator", { exact: true })).toBeVisible();
  await expect(submitter.getByText("Sent from the market@example.test account", { exact: true })).toBeVisible();
  // The opened month's report log names them too.
  await expect(detail.getByText("Submitted by Lorna Dizon, Market administrator · Sent from the market@example.test account")).toBeVisible();
  // The history shows the month it was opened on: no year buttons and no month dropdown.
  await expect(detail.getByRole("radiogroup", { name: "Year" })).toHaveCount(0);
  await expect(detail.getByRole("button", { name: /^Reporting month/ })).toHaveCount(0);
  await expect(detail.getByText("Reports submitted")).toBeVisible();
  await expect(detail.getByText("9 of 10", { exact: true })).toBeVisible();
  await expect(detail.getByText("November, due Dec 10")).toBeVisible();
  await expect(detail.getByText("July", { exact: true })).toBeVisible();

  const october = detail.getByRole("button", { name: /^October 2026/ });
  await expect(october).toHaveAttribute("aria-expanded", "true");
  const log = detail.getByRole("list", { name: "October 2026 report log" });
  await expect(log.getByRole("listitem")).toHaveCount(3);
  await expect(log.getByRole("listitem").nth(0)).toContainText("Added to city summary");
  await expect(log.getByRole("listitem").nth(0)).toContainText("Included in CON-OCT-2026-0001, prepared by Jose Cruz.");
  await expect(log.getByRole("listitem").nth(1)).toContainText("Review completed");
  await expect(log.getByRole("listitem").nth(2)).toContainText("Report submitted");
  await expect(log.getByRole("listitem").nth(2)).toContainText("Nov 1, 8:30 AM");

  // Five months show a page, newest first, with October open on the first page; the rest of the year is a page away.
  const months = detail.getByRole("list", { name: "Report months of 2026" }).getByRole("button");
  const monthHeadings = detail.getByRole("group", { name: "Sort report months" });
  const historyPages = detail.getByRole("navigation", { name: "Report history pages" });
  await expect(months).toHaveText(startingWith(["November 2026", "October 2026", "September 2026", "August 2026", "July 2026"]));
  await expect(monthHeadings.getByRole("button", { name: /^Period/ })).toHaveAccessibleName(/^Period ?, sorted descending$/);
  await expect(historyPages.getByRole("status")).toHaveText("Showing 1–5 of 11 months");
  await expect(historyPages).toContainText("Page 1 of 3");
  await historyPages.getByRole("button", { name: "Page 3", exact: true }).click();
  await expect(months).toHaveText(startingWith(["January 2026"]));
  await expect(historyPages.getByRole("status")).toHaveText("Showing 11–11 of 11 months");

  // A heading sorts the whole year, not only the page shown, and starts again on the first page.
  await monthHeadings.getByRole("button", { name: /^Period/ }).click();
  await expect(monthHeadings.getByRole("button", { name: /^Period/ })).toHaveAccessibleName(/^Period ?, sorted ascending$/);
  await expect(historyPages).toContainText("Page 1 of 3");
  await expect(months).toHaveText(startingWith(["January 2026", "February 2026", "March 2026", "April 2026", "May 2026"]));
  // Missing first, then Pending, then the months sent, newest first.
  await monthHeadings.getByRole("button", { name: /^Submission/ }).click();
  await expect(monthHeadings.getByRole("button", { name: /^Submission/ })).toHaveAccessibleName(/^Submission ?, sorted ascending$/);
  await expect(monthHeadings.getByRole("button", { name: /^Period/ })).toHaveAccessibleName("Period");
  await expect(months).toHaveText(startingWith(["July 2026", "November 2026", "October 2026", "September 2026", "August 2026"]));
  // Back to newest first: a month heading starts there.
  await monthHeadings.getByRole("button", { name: /^Period/ }).click();
  await expect(monthHeadings.getByRole("button", { name: /^Period/ })).toHaveAccessibleName(/^Period ?, sorted descending$/);
  await expect(months).toHaveText(startingWith(["November 2026", "October 2026", "September 2026", "August 2026", "July 2026"]));
  await expect(october).toHaveAttribute("aria-expanded", "true");

  // Opening November closes October and shows its whole log. The status line and contact details stay
  // on the viewed month (October), and the page has no second scroll box for the months.
  await detail.getByRole("button", { name: /^November 2026/ }).click();
  await expect(october).toHaveAttribute("aria-expanded", "false");
  const novemberLog = detail.getByRole("list", { name: "November 2026 report log" });
  await expect(novemberLog).toContainText("Not sent yet");
  await expect(novemberLog).toBeInViewport();
  await expect(detail.getByText("Edwin Ramos")).toBeVisible();
  await expect(detail.getByText("October 2026 report")).toBeVisible();
  await expect(detail.getByRole("region", { name: /scrollable/ })).toHaveCount(0);
  await page.screenshot({ path: testInfo.outputPath("enterprise-report-details-light.png"), fullPage: true });

  // Back to the list, on the same month, with focus on the row the page was opened from.
  await page.getByRole("link", { name: "Back to Enterprise Reports" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Enterprise Reports" })).toBeVisible();
  await expect(page).not.toHaveURL(/enterprise=/);
  await expect(page).toHaveURL(/month=October&year=2026/);
  await expect(marketRow).toBeFocused();
});

test("a link opens one enterprise's report page on the linked month, in dark mode too", async ({ page }, testInfo) => {
  await openEnterpriseReports(page, "/admin/reports?enterprise=resort&month=October&year=2026", "dark", "Laguna Lakeside Resort");

  const detail = page.getByRole("main");
  await expect(detail.getByRole("list", { name: "October 2026 report log" })).toContainText("No report was received by Nov 10, 2026.");
  await expect(detail.getByText("Rosa Lim")).toHaveCount(0);
  await expect(detail.getByText("Shown once the October 2026 report is sent.")).toBeVisible();
  // The page has no month dropdown: its month is the one it was opened on.
  await expect(detail.getByRole("button", { name: /^Reporting month/ })).toHaveCount(0);

  // A link to December 2025 shows that month on the whole page: its status, its year's figures and its log.
  await page.goto("/admin/reports?enterprise=resort&month=December&year=2025");
  await expect(detail.getByText("December 2025 report", { exact: true })).toBeVisible();
  await expect(detail.getByText("0 of 10", { exact: true })).toBeVisible();
  await expect(detail.getByText("None in 2025")).toBeVisible();
  await expect(detail.getByRole("button", { name: /^December 2025/ })).toHaveAttribute("aria-expanded", "true");

  await waitForStillPage(page);
  await page.screenshot({ path: testInfo.outputPath("enterprise-report-details-dark.png"), fullPage: true });

  // A report sent before TANAW recorded its submitter says so, and borrows no other name.
  await page.goto("/admin/reports?enterprise=museum&month=October&year=2026");
  await expect(detail.getByText("Ben Tan")).toBeVisible();
  await expect(submitterItem(page).getByText("Not recorded", { exact: true })).toBeVisible();
  await expect(submitterItem(page)).not.toContainText("Ben Tan");
  await expect(submitterItem(page)).not.toContainText("Sent from");
  await expect(detail.getByText("Submitted by Not recorded", { exact: true })).toBeVisible();
  // One that records it names the person, in dark mode too.
  await page.goto("/admin/reports?enterprise=market&month=October&year=2026");
  await expect(submitterItem(page)).toContainText("Lorna Dizon");
  await waitForStillPage(page);
  await page.screenshot({ path: testInfo.outputPath("enterprise-report-submitter-dark.png"), fullPage: true });
  await page.goto("/admin/reports?enterprise=resort&month=December&year=2025");
  await page.getByRole("link", { name: "Back to Enterprise Reports" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Enterprise Reports" })).toBeVisible();
  await expect(page).toHaveURL(/month=December&year=2025/);

  // A link to a month further back opens the history on the page that holds it (March to December 2025
  // is ten months, newest first, so April is on page 2), with that month open.
  await page.goto("/admin/reports?enterprise=resort&month=April&year=2025");
  await expect(detail.getByText("April 2025 report", { exact: true })).toBeVisible();
  const historyPages = detail.getByRole("navigation", { name: "Report history pages" });
  await expect(historyPages).toContainText("Page 2 of 2");
  await expect(historyPages.getByRole("status")).toHaveText("Showing 6–10 of 10 months");
  await expect(detail.getByRole("list", { name: "Report months of 2025" }).getByRole("button")).toHaveText(startingWith(["July 2025", "June 2025", "May 2025", "April 2025", "March 2025"]));
  await expect(detail.getByRole("button", { name: /^April 2025/ })).toHaveAttribute("aria-expanded", "true");
  await expect(detail.getByRole("list", { name: "April 2025 report log" })).toBeVisible();
});

test("pages the list five enterprises at a time and sorts all of them by any column", async ({ page }) => {
  await openEnterpriseReports(page, "/admin/reports", "light", "Enterprise Reports", pagedFixture);
  const pager = listPages(page);
  const headings = listHeadings(page);

  // Missing reports first, then by name: the five that missed October fill the first page.
  await expect(page.getByText("12 of 12 enterprises", { exact: true })).toBeVisible();
  await expect(reportRows(page)).toHaveText(startingWith(["Bayanan Park", "Estrella Gardens", "Landayan Shrine", "Magsaysay Hall", "Pacita Mall"]));
  await expect(pager.getByRole("status")).toHaveText("Showing 1–5 of 12 enterprises");
  await expect(pager).toContainText("Page 1 of 3");
  await expect(pager.getByRole("button", { name: "Page 1", exact: true })).toHaveAttribute("aria-current", "page");
  await expect(pager.getByRole("button", { name: "Previous" })).toBeDisabled();
  await expect(headings.getByRole("button", { name: /^Submission/ })).toHaveAccessibleName(/^Submission ?, sorted ascending$/);

  await pager.getByRole("button", { name: "Page 2", exact: true }).click();
  await expect(reportRows(page)).toHaveText(startingWith(["Aplaya Boardwalk", "Calendola Plaza", "Cuyab Museum", "Fatima Grounds", "GSIS Market"]));
  await expect(pager.getByRole("status")).toHaveText("Showing 6–10 of 12 enterprises");
  await expect(pager).toContainText("Page 2 of 3");
  await pager.getByRole("button", { name: "Next" }).click();
  await expect(reportRows(page)).toHaveText(startingWith(["Laram Sports Center", "Narra Lakeside"]));
  await expect(pager.getByRole("status")).toHaveText("Showing 11–12 of 12 enterprises");
  await expect(pager.getByRole("button", { name: "Next" })).toBeDisabled();

  // A heading sorts all twelve, not only the page shown, and starts again on the first page. Sent on
  // starts newest first; reports not sent stay last both ways.
  await headings.getByRole("button", { name: /^Sent on/ }).click();
  await expect(headings.getByRole("button", { name: /^Sent on/ })).toHaveAccessibleName(/^Sent on ?, sorted descending$/);
  await expect(headings.getByRole("button", { name: /^Submission/ })).toHaveAccessibleName("Submission");
  await expect(pager).toContainText("Page 1 of 3");
  await expect(reportRows(page)).toHaveText(startingWith(["Cuyab Museum", "Narra Lakeside", "GSIS Market", "Aplaya Boardwalk", "Laram Sports Center"]));
  await headings.getByRole("button", { name: /^Sent on/ }).click();
  await expect(headings.getByRole("button", { name: /^Sent on/ })).toHaveAccessibleName(/^Sent on ?, sorted ascending$/);
  await expect(reportRows(page)).toHaveText(startingWith(["Fatima Grounds", "Calendola Plaza", "Laram Sports Center", "Aplaya Boardwalk", "GSIS Market"]));
  await pager.getByRole("button", { name: "Page 3", exact: true }).click();
  await expect(reportRows(page)).toHaveText(startingWith(["Magsaysay Hall", "Pacita Mall"]));

  await headings.getByRole("button", { name: /^Enterprise/ }).click();
  await expect(headings.getByRole("button", { name: /^Enterprise/ })).toHaveAccessibleName(/^Enterprise ?, sorted ascending$/);
  await expect(pager).toContainText("Page 1 of 3");
  await expect(reportRows(page)).toHaveText(startingWith(["Aplaya Boardwalk", "Bayanan Park", "Calendola Plaza", "Cuyab Museum", "Estrella Gardens"]));
  await headings.getByRole("button", { name: /^Enterprise/ }).click();
  await expect(headings.getByRole("button", { name: /^Enterprise/ })).toHaveAccessibleName(/^Enterprise ?, sorted descending$/);
  await expect(reportRows(page)).toHaveText(startingWith(["Pacita Mall", "Narra Lakeside", "Magsaysay Hall", "Laram Sports Center", "Landayan Shrine"]));

  // A filter or a search starts again on the first page and keeps the order.
  await pager.getByRole("button", { name: "Page 2", exact: true }).click();
  await page.getByRole("combobox", { name: "Submission status" }).click();
  await page.getByRole("option", { name: "Submitted" }).click();
  await expect(page.getByText("7 of 12 enterprises", { exact: true })).toBeVisible();
  await expect(pager.getByRole("status")).toHaveText("Showing 1–5 of 7 enterprises");
  await expect(pager).toContainText("Page 1 of 2");
  await expect(reportRows(page)).toHaveText(startingWith(["Narra Lakeside", "Laram Sports Center", "GSIS Market", "Fatima Grounds", "Cuyab Museum"]));
  await pager.getByRole("button", { name: "Page 2", exact: true }).click();
  await expect(reportRows(page)).toHaveText(startingWith(["Calendola Plaza", "Aplaya Boardwalk"]));
  await page.getByRole("searchbox", { name: "Search reports" }).fill("Plaza");
  await expect(pager.getByRole("status")).toHaveText("Showing 1 enterprise");
  await expect(pager).toContainText("Page 1 of 1");
  await page.getByRole("searchbox", { name: "Search reports" }).fill("");
  await page.getByRole("combobox", { name: "Submission status" }).click();
  await page.getByRole("option", { name: "All statuses" }).click();
  await expect(pager.getByRole("status")).toHaveText("Showing 1–5 of 12 enterprises");

  // Back from an enterprise's page, the list keeps its order and page, with focus on the row it was opened from.
  await pager.getByRole("button", { name: "Page 2", exact: true }).click();
  const fatima = reportRows(page).filter({ hasText: "Fatima Grounds" });
  await fatima.click();
  await expect(page.getByRole("heading", { level: 1, name: "Fatima Grounds" })).toBeVisible();
  await page.getByRole("link", { name: "Back to Enterprise Reports" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Enterprise Reports" })).toBeVisible();
  await expect(pager).toContainText("Page 2 of 3");
  await expect(fatima).toBeFocused();
  await expect(headings.getByRole("button", { name: /^Enterprise/ })).toHaveAccessibleName(/^Enterprise ?, sorted descending$/);
});

test("back from an enterprise opened by a link, the list shows the page that holds its row", async ({ page }) => {
  await openEnterpriseReports(page, "/admin/reports?enterprise=narra&month=October&year=2026", "light", "Narra Lakeside", pagedFixture);

  await page.getByRole("link", { name: "Back to Enterprise Reports" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Enterprise Reports" })).toBeVisible();
  await expect(listPages(page)).toContainText("Page 3 of 3");
  await expect(reportRows(page)).toHaveText(startingWith(["Laram Sports Center", "Narra Lakeside"]));
  await expect(reportRows(page).filter({ hasText: "Narra Lakeside" })).toBeFocused();
});

test("on tablets the stacked list sorts from Sort by in place of the headings", async ({ page }) => {
  await openEnterpriseReports(page, "/admin/reports", "light", "Enterprise Reports", pagedFixture);
  // Below 60rem each row stacks and the column headings hide.
  await page.setViewportSize({ width: 820, height: 1000 });
  await expect(listHeadings(page)).toBeHidden();
  const sortBy = page.getByRole("combobox", { name: "Sort by" });
  await expect(sortBy).toContainText("Submission");

  await listPages(page).getByRole("button", { name: "Page 2", exact: true }).click();
  await sortBy.click();
  await page.getByRole("option", { name: "Sent on" }).click();
  await expect(sortBy).toContainText("Sent on");
  await expect(listPages(page)).toContainText("Page 1 of 3");
  await expect(reportRows(page)).toHaveText(startingWith(["Cuyab Museum", "Narra Lakeside", "GSIS Market", "Aplaya Boardwalk", "Laram Sports Center"]));

  await page.getByRole("button", { name: "Sent on, descending. Reverse the order" }).click();
  await expect(page.getByRole("button", { name: "Sent on, ascending. Reverse the order" })).toBeVisible();
  await expect(reportRows(page)).toHaveText(startingWith(["Fatima Grounds", "Calendola Plaza", "Laram Sports Center", "Aplaya Boardwalk", "GSIS Market"]));
});
