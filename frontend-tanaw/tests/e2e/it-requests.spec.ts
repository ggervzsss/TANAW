// IT Requests: the table with its filters in the address, Start on it from a row, sorting by a
// column and paging five at a time, the request beside a narrower table (and closing it), a linked
// request on a later page, the page fitting the window with only the rows and the request
// scrolling, IT's actions (start, resolve, approve or decline a change, reopen, move), replies and
// the phone layout.
import { expect, test, type Page, type Route } from "@playwright/test";
import { json, mockPortalSession, portalUser } from "./support/session";

// 4:00 PM on Nov 23, 2026 in Manila.
const NOW = new Date("2026-11-23T08:00:00Z");
const ME = { accountId: "it-e2e", name: "IT Personnel" };
const CARLO = { accountId: "it-carlo", name: "Carlo Mendoza" };

type RequestRecord = Record<string, unknown> & { id: string; code: string; status: string; group: string; handledBy: { accountId: string; name: string } | null };
type Message = { id: string; requestId: string; authorId: string; authorName: string; authorRole: string; kind: string; message: string; createdAt: string };

const base = {
  enterpriseId: "ENT-1",
  enterpriseName: "Balon ni Lolo Uweng",
  requesterName: "Jose Ramos",
  requesterEmail: null,
  affectedArea: null,
  camera: null,
  attachments: [],
  accountChange: null,
  handledBy: null,
  handledAt: null,
  closedAt: null,
  unread: false,
  updated: false,
};

function requestsFixture(): RequestRecord[] {
  return [
    {
      ...base,
      id: "req-gate",
      code: "REQ-000149",
      group: "Desktop app or camera problem",
      title: "Gate A camera keeps losing its picture",
      description: "The Gate A camera picture freezes every few minutes.",
      status: "In Progress",
      enterpriseName: "San Antonio Lakeside Park",
      enterpriseId: "ENT-2",
      requesterName: "Nora Dizon",
      affectedArea: "Gate A",
      camera: "Main entrance",
      handledBy: CARLO,
      handledAt: "2026-11-23T07:40:00Z",
      createdAt: "2026-11-23T07:30:00Z",
      updatedAt: "2026-11-23T07:45:00Z",
    },
    {
      ...base,
      id: "req-entrance",
      code: "REQ-000148",
      group: "Desktop app or camera problem",
      title: "Entrance camera keeps disconnecting",
      description: "The Entrance camera drops off every few minutes.",
      status: "In Progress",
      camera: "Entrance",
      createdAt: "2026-11-23T05:40:00Z",
      updatedAt: "2026-11-23T05:40:00Z",
    },
    {
      ...base,
      id: "req-name",
      code: "REQ-000147",
      group: "Account change",
      title: "Change of enterprise name",
      description: "Balon ni Lolo Uweng asked to change its enterprise name.",
      status: "In Progress",
      accountChange: {
        field: "enterpriseName",
        label: "Enterprise name",
        currentValue: "Balon ni Lolo Uweng",
        requestedValue: "Balon ni Lolo Uweng Heritage Site",
        verification: null,
        canApprove: true,
      },
      createdAt: "2026-11-23T03:20:00Z",
      updatedAt: "2026-11-23T03:20:00Z",
    },
    {
      ...base,
      id: "req-email",
      code: "REQ-000146",
      group: "Account change",
      title: "Change of business email",
      description: "Balon ni Lolo Uweng asked to change its business email.",
      status: "In Progress",
      accountChange: {
        field: "businessEmail",
        label: "Business email",
        currentValue: "info@balon.example",
        requestedValue: "office@balon.example",
        verification: "pending_verification",
        canApprove: false,
      },
      createdAt: "2026-11-22T06:00:00Z",
      updatedAt: "2026-11-22T06:00:00Z",
    },
    {
      ...base,
      id: "req-report",
      code: "REQ-000144",
      group: "Report problem",
      title: "Correct the September visitor total",
      description: "A school tour was counted twice.",
      status: "Resolved",
      handledBy: ME,
      handledAt: "2026-11-21T09:02:00Z",
      closedAt: "2026-11-21T09:30:00Z",
      createdAt: "2026-11-21T08:50:00Z",
      updatedAt: "2026-11-21T09:30:00Z",
    },
  ];
}

/** Seven more open requests, older than the others, so the open list runs to three pages of five. */
function olderRequests(): RequestRecord[] {
  const older = (day: number, id: string, code: string, title: string, overrides: Record<string, unknown> = {}): RequestRecord => ({
    ...base,
    id,
    code,
    group: "Desktop app or camera problem",
    title,
    description: `${title}.`,
    status: "In Progress",
    createdAt: `2026-11-${day}T02:00:00Z`,
    updatedAt: `2026-11-${day}T02:00:00Z`,
    ...overrides,
  });
  return [
    older(20, "req-exit", "REQ-000136", "Exit camera counts people twice"),
    older(19, "req-booth", "REQ-000135", "Ticket booth camera is blurry"),
    older(18, "req-code", "REQ-000134", "Sign-in code never arrives", { group: "Sign-in help", enterpriseId: null, enterpriseName: null, requesterName: "Marites Santos" }),
    older(17, "req-parking", "REQ-000133", "Parking camera points at the sky"),
    older(16, "req-upload", "REQ-000132", "Monthly report will not upload", { group: "Report problem" }),
    older(15, "req-wifi", "REQ-000131", "Wi-Fi drops at the ticket booth", { group: "Other" }),
    older(14, "req-add", "REQ-000130", "Add a second entrance camera"),
  ];
}

const health = {
  accountId: "acc-1",
  enterpriseId: "ENT-1",
  name: "Balon ni Lolo Uweng",
  barangay: null,
  category: "Heritage",
  accountState: "active",
  openNow: true,
  closedReason: null,
  cameras: { total: 4, counting: 3, list: [] },
  app: { status: "delayed", lastDataAt: "2026-11-23T07:46:00Z", version: "0.1.3", latestVersion: "0.1.3", computerName: null },
};

async function openRequests(page: Page, path = "/it/requests", more: RequestRecord[] = []) {
  await page.clock.setFixedTime(NOW);
  await mockPortalSession(page, portalUser("it"));
  const requests = [...requestsFixture(), ...more];
  const messages: Record<string, Message[]> = {
    "req-gate": [
      {
        id: "g1",
        requestId: "req-gate",
        authorId: "it-carlo",
        authorName: "Carlo Mendoza",
        authorRole: "it",
        kind: "status",
        message: "Carlo Mendoza started on it.",
        createdAt: "2026-11-23T07:40:00Z",
      },
      {
        id: "g2",
        requestId: "req-gate",
        authorId: "admin-1",
        authorName: "LGU Admin",
        authorRole: "admin",
        kind: "note",
        message: "Please check Gate A before Saturday.",
        createdAt: "2026-11-23T07:45:00Z",
      },
    ],
  };
  const api = { calls: [] as Array<{ method: string; path: string; body: unknown }> };
  let counter = 0;
  const now = () => new Date(NOW.getTime() + ++counter * 1000).toISOString();
  const addStatus = (request: RequestRecord, message: string) =>
    (messages[request.id] ??= []).push({ id: `s${counter}`, requestId: request.id, authorId: ME.accountId, authorName: ME.name, authorRole: "it", kind: "status", message, createdAt: now() });
  const take = (request: RequestRecord) => {
    if (!request.handledBy) Object.assign(request, { handledBy: ME, handledAt: now() });
  };
  const detail = (route: Route, request: RequestRecord) => route.fulfill(json({ ...request, messages: messages[request.id] ?? [] }));

  for (const endpoint of ["**/operational/notifications", "**/operational/alerts", "**/activity-logs", "**/accounts/enterprises", "**/accounts/email-deliveries"]) {
    await page.route(endpoint, (route) => route.fulfill(json([])));
  }
  await page.route(/\/operational\/enterprise-health\/[^/]+$/, (route) => {
    const id = decodeURIComponent(new URL(route.request().url()).pathname.split("/").pop() ?? "");
    return id === "ENT-1" ? route.fulfill(json(health)) : route.fulfill(json({ detail: "Not found" }, 404));
  });
  await page.route(/\/operational\/requests(\/.*)?$/, async (route) => {
    const method = route.request().method();
    const path = new URL(route.request().url()).pathname;
    const parts = path.split("/").filter(Boolean).slice(2);
    if (parts.length === 0) return route.fulfill(json(requests));
    if (parts[0] === "read") return route.fulfill(json({ readCount: 1 }));
    const request = requests.find((item) => item.id === parts[0]);
    if (!request) return route.fulfill(json({ detail: "Request not found." }, 404));
    const action = parts[1];
    const body = method === "GET" ? null : (route.request().postDataJSON() as Record<string, string> | null);
    if (action) api.calls.push({ method, path: `${parts[0]}/${action}`, body });
    if (!action) return detail(route, request);
    if (action === "start") {
      if (request.handledBy) return route.fulfill(json({ detail: "Carlo Mendoza is already handling this request." }, 409));
      take(request);
      addStatus(request, `${ME.name} started on it.`);
    } else if (action === "messages") {
      take(request);
      (messages[request.id] ??= []).push({
        id: `m${counter}`,
        requestId: request.id,
        authorId: ME.accountId,
        authorName: ME.name,
        authorRole: "it",
        kind: "message",
        message: body?.message ?? "",
        createdAt: now(),
      });
    } else if (action === "status") {
      take(request);
      Object.assign(request, { status: body?.status, closedAt: body?.status === "In Progress" ? null : now() });
      addStatus(request, body?.status ?? "");
    } else if (action === "reopen") {
      Object.assign(request, { status: "In Progress", closedAt: null, handledBy: ME });
      addStatus(request, "Reopened");
    } else if (action === "group") {
      take(request);
      request.group = body?.group ?? request.group;
    }
    return detail(route, request);
  });

  await page.goto(path);
  await expect(page.getByRole("heading", { level: 1, name: "Requests" })).toBeVisible();
  return api;
}

// By its label rather than its role: on phones the table's rows stack as records.
const table = (page: Page) => page.locator("table[aria-label='Requests']");
const rows = (page: Page) => table(page).locator("tbody tr");
const row = (page: Page, title: string | RegExp) => rows(page).filter({ hasText: title });
const panel = (page: Page) => page.getByRole("complementary", { name: "Request details" });
const detail = (page: Page) => page.getByRole("article");
const header = (page: Page, name: string) => table(page).getByRole("columnheader", { name, exact: true });
const pager = (page: Page) => page.getByRole("navigation", { name: "Request pages" });
const rowButton = (page: Page, title: string) => row(page, title).getByRole("button", { name: title });

async function choose(page: Page, filter: string, option: string) {
  await page.getByRole("combobox", { name: filter }).click();
  await page.getByRole("option", { name: option, exact: true }).click();
}

test("lists open requests in a table at full width, and starts on one from its row", async ({ page }, testInfo) => {
  await page.setViewportSize({ width: 1440, height: 1000 });
  const api = await openRequests(page);

  // The header has no status line or count, and the filters are a long Search, then Type and Status
  // at the right end of the same row.
  await expect(page.getByRole("status").filter({ hasText: /picked up/ })).toHaveCount(0);
  await expect(page.getByText(/requests, newest first\./)).toHaveCount(0);
  await expect(page.getByRole("combobox", { name: "Handled by" })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Clear filters" })).toHaveCount(0);

  await expect(table(page).getByRole("columnheader")).toHaveText(["Request", "Place", "Received", "Status", "Reference", "Action"]);
  // Open is the default status, so the resolved request is not listed; nothing is open yet.
  await expect(rows(page)).toHaveCount(4);
  // Newest first, and the Received column says so; Action does not sort.
  await expect(header(page, "Received")).toHaveAttribute("aria-sort", "descending");
  await expect(header(page, "Request")).not.toHaveAttribute("aria-sort");
  await expect(header(page, "Action").getByRole("button")).toHaveCount(0);
  await expect(page.getByRole("combobox", { name: "Sort by" })).toBeHidden();
  // The four fit on one page; the page controls under the table still count them.
  await expect(pager(page).getByRole("status")).toHaveText("Showing 4 requests");
  await expect(pager(page)).toContainText("Page 1 of 1");
  await expect(pager(page).getByRole("button", { name: "Next" })).toBeDisabled();
  await expect(panel(page)).toBeHidden();
  await expect(detail(page)).toHaveCount(0);
  const tableBox = await table(page).boundingBox();
  const searchBox = await page.getByRole("searchbox", { name: "Search" }).boundingBox();
  const statusBox = await page.getByRole("combobox", { name: "Status" }).boundingBox();
  expect(tableBox && tableBox.width > 1100).toBeTruthy();
  expect(searchBox && searchBox.width > 600).toBeTruthy();
  expect(searchBox && statusBox && Math.abs(searchBox.y + searchBox.height - (statusBox.y + statusBox.height)) < 2).toBeTruthy();
  expect(tableBox && statusBox && Math.abs(tableBox.x + tableBox.width - (statusBox.x + statusBox.width)) < 24).toBeTruthy();

  await expect(row(page, "Gate A camera")).toContainText("In progress");
  // The status shows alone; who has the request is in its details.
  await expect(row(page, "Gate A camera")).not.toContainText("Carlo Mendoza");
  const entrance = row(page, "Entrance camera keeps disconnecting");
  await expect(entrance).toContainText("Desktop app or camera problem");
  await expect(entrance).toContainText("Balon ni Lolo Uweng");
  await expect(entrance).toContainText("1:40 PM");
  await expect(entrance).toContainText("Not picked up yet");
  await expect(entrance).toContainText("REQ-000148");
  await expect(row(page, "Change of business email")).toContainText("Yesterday, 2:00 PM");
  await expect(row(page, "Gate A camera").getByRole("button", { name: /^Start on it/ })).toHaveCount(0);

  await entrance.getByRole("button", { name: "Start on it (REQ-000148)" }).click();
  await expect.poll(() => api.calls.map((call) => call.path)).toContain("req-entrance/start");
  await expect(page.getByText("You are on REQ-000148")).toBeVisible();
  await expect(entrance).toContainText("In progress");
  await expect(entrance).not.toContainText("· You");
  await expect(entrance.getByRole("button", { name: /^Start on it/ })).toHaveCount(0);
  await page.screenshot({ path: testInfo.outputPath("it-requests-table-light.png") });
  await page.evaluate(() => document.documentElement.classList.add("dark"));
  await page.screenshot({ path: testInfo.outputPath("it-requests-table-dark.png") });
  await page.evaluate(() => document.documentElement.classList.remove("dark"));
  // Starting from the row does not open the request.
  await expect(page).not.toHaveURL(/request=/);
});

test("opens a request beside a narrower table and closes it again", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 1000 });
  const api = await openRequests(page);
  const fullWidth = (await table(page).boundingBox())?.width ?? 0;

  await row(page, "Entrance camera keeps disconnecting").getByRole("button", { name: "Entrance camera keeps disconnecting" }).click();
  await expect(page).toHaveURL(/request=req-entrance/);
  await expect(row(page, "Entrance camera keeps disconnecting").getByRole("button", { name: "Entrance camera keeps disconnecting" })).toHaveAttribute("aria-current", "true");
  await expect(panel(page)).toBeVisible();
  await expect.poll(async () => (await table(page).boundingBox())?.width ?? 0).toBeLessThan(fullWidth * 0.6);
  // The narrow table keeps the request and Start on it; Place, Received, Status and Reference step
  // out, and the status reads under the request's title instead.
  await expect(table(page).getByRole("columnheader", { name: "Place" })).toBeHidden();
  await expect(table(page).getByRole("columnheader", { name: "Reference" })).toBeHidden();
  await expect(table(page).getByRole("columnheader", { name: "Status" })).toBeHidden();
  await expect(row(page, "Gate A camera").getByRole("rowheader").getByText("In progress", { exact: true })).toBeVisible();

  const pane = detail(page);
  await expect(pane.getByRole("heading", { level: 2, name: "Entrance camera keeps disconnecting" })).toBeVisible();
  await expect(pane.getByText("Nobody in IT has picked this up yet. The sender is waiting.")).toBeVisible();
  await expect(pane.getByRole("link", { name: "Balon ni Lolo Uweng" })).toHaveAttribute("href", "/it/enterprises/ENT-1");
  await expect(pane.getByText("Not picked up yet", { exact: true })).toBeVisible();
  await expect(pane.getByText("Delayed, last data 14 min ago")).toBeVisible();
  await expect(pane.getByText("Sent from the desktop app.")).toBeVisible();

  await pane.getByRole("button", { name: "Start on it" }).click();
  await expect.poll(() => api.calls.map((call) => call.path)).toContain("req-entrance/start");
  await expect(page.getByText("You are on REQ-000148")).toBeVisible();
  await expect(pane.getByText("You (IT Personnel)", { exact: true })).toBeVisible();
  await expect(pane.getByText(/^You started on this/)).toBeVisible();
  await expect(pane.getByRole("button", { name: "Start on it" })).toHaveCount(0);

  // The close button gives the table its full width back and returns focus to the row.
  await pane.getByRole("button", { name: "Close request details" }).click();
  await expect(page).not.toHaveURL(/request=/);
  await expect(panel(page)).toBeHidden();
  await expect.poll(async () => (await table(page).boundingBox())?.width ?? 0).toBeGreaterThan(fullWidth - 2);
  await expect(row(page, "Entrance camera keeps disconnecting").getByRole("button", { name: "Entrance camera keeps disconnecting" })).toBeFocused();

  // Escape and the browser's Back close it too.
  await row(page, "Change of enterprise name").getByRole("button", { name: "Change of enterprise name" }).click();
  await expect(detail(page).getByRole("heading", { level: 2, name: "Change of enterprise name" })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page).not.toHaveURL(/request=/);
  await row(page, "Change of enterprise name").getByRole("button", { name: "Change of enterprise name" }).click();
  await expect(page).toHaveURL(/request=req-name/);
  await page.goBack();
  await expect(page).not.toHaveURL(/request=/);
  await expect(panel(page)).toBeHidden();
});

test("sorts every request by a column and pages through them five at a time", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 1000 });
  await openRequests(page, "/it/requests", olderRequests());

  // Eleven open requests, newest first: the first five, then the page controls right under the last row.
  await expect(rows(page)).toHaveCount(5);
  await expect(rows(page).first()).toContainText("Gate A camera keeps losing its picture");
  await expect(rows(page).last()).toContainText("Exit camera counts people twice");
  await expect(header(page, "Received")).toHaveAttribute("aria-sort", "descending");
  await expect(pager(page).getByRole("status")).toHaveText("Showing 1–5 of 11 requests");
  await expect(pager(page)).toContainText("Page 1 of 3");
  await expect(pager(page).getByRole("button", { name: "Page 1", exact: true })).toHaveAttribute("aria-current", "page");
  await expect(pager(page).getByRole("button", { name: "Previous" })).toBeDisabled();
  const lastRow = await rows(page).last().boundingBox();
  const controls = await pager(page).boundingBox();
  const gap = lastRow && controls ? controls.y - (lastRow.y + lastRow.height) : -1;
  expect(gap).toBeGreaterThanOrEqual(0);
  expect(gap).toBeLessThan(32);

  // Next shows the next five, and the address keeps the page.
  await pager(page).getByRole("button", { name: "Next" }).click();
  await expect(page).toHaveURL(/page=2/);
  await expect(rows(page)).toHaveCount(5);
  await expect(rows(page).first()).toContainText("Ticket booth camera is blurry");
  await expect(rows(page).last()).toContainText("Wi-Fi drops at the ticket booth");
  await expect(pager(page).getByRole("status")).toHaveText("Showing 6–10 of 11 requests");
  await expect(pager(page)).toContainText("Page 2 of 3");
  await expect(pager(page).getByRole("button", { name: "Page 2", exact: true })).toHaveAttribute("aria-current", "page");
  await pager(page).getByRole("button", { name: "Page 3", exact: true }).click();
  await expect(rows(page)).toHaveCount(1);
  await expect(rows(page).first()).toContainText("Add a second entrance camera");
  await expect(pager(page).getByRole("status")).toHaveText("Showing 11–11 of 11 requests");
  await expect(pager(page).getByRole("button", { name: "Next" })).toBeDisabled();

  // A column name sorts every request, not just the five on show, and starts again at the first page.
  await header(page, "Request").getByRole("button", { name: "Request" }).click();
  await expect(page).toHaveURL(/sort=title&dir=asc/);
  await expect(page).not.toHaveURL(/page=/);
  await expect(header(page, "Request")).toHaveAttribute("aria-sort", "ascending");
  await expect(header(page, "Received")).not.toHaveAttribute("aria-sort");
  await expect(rows(page).first()).toContainText("Add a second entrance camera");
  await expect(pager(page).getByRole("status")).toHaveText("Showing 1–5 of 11 requests");
  // A second click turns the order round.
  await header(page, "Request").getByRole("button", { name: "Request" }).click();
  await expect(page).toHaveURL(/sort=title&dir=desc/);
  await expect(header(page, "Request")).toHaveAttribute("aria-sort", "descending");
  await expect(rows(page).first()).toContainText("Wi-Fi drops at the ticket booth");

  // Received starts newest first, so from there a click shows the oldest first.
  await header(page, "Received").getByRole("button", { name: "Received" }).click();
  await expect(header(page, "Received")).toHaveAttribute("aria-sort", "descending");
  await expect(rows(page).first()).toContainText("Gate A camera keeps losing its picture");
  await header(page, "Received").getByRole("button", { name: "Received" }).click();
  await expect(header(page, "Received")).toHaveAttribute("aria-sort", "ascending");
  await expect(rows(page).first()).toContainText("Add a second entrance camera");
  // Status lists the requests nobody has picked up first; the one in progress moves to the last page.
  await header(page, "Status").getByRole("button", { name: "Status" }).click();
  await expect(header(page, "Status")).toHaveAttribute("aria-sort", "ascending");
  await expect(rows(page).first()).toContainText("Not picked up yet");
  await expect(rows(page).filter({ hasText: "Gate A camera keeps losing its picture" })).toHaveCount(0);
  await pager(page).getByRole("button", { name: "Page 3", exact: true }).click();
  await expect(rows(page).first()).toContainText("Gate A camera keeps losing its picture");

  // A search starts again at the first page and keeps the order.
  await header(page, "Request").getByRole("button", { name: "Request" }).click();
  await expect(header(page, "Request")).toHaveAttribute("aria-sort", "ascending");
  await header(page, "Request").getByRole("button", { name: "Request" }).click();
  await expect(page).toHaveURL(/sort=title&dir=desc/);
  await pager(page).getByRole("button", { name: "Next" }).click();
  await expect(page).toHaveURL(/page=2/);
  await page.getByRole("searchbox", { name: "Search" }).fill("ticket");
  await expect(page).toHaveURL(/q=ticket/);
  await expect(page).not.toHaveURL(/page=/);
  await expect(rows(page)).toHaveCount(2);
  await expect(rows(page).first()).toContainText("Wi-Fi drops at the ticket booth");
  await expect(rows(page).last()).toContainText("Ticket booth camera is blurry");
  await expect(pager(page).getByRole("status")).toHaveText("Showing 2 requests");
  await expect(pager(page)).toContainText("Page 1 of 1");

  // So does a filter, and the order and page come back with the address.
  await page.getByRole("searchbox", { name: "Search" }).fill("");
  await expect(page).not.toHaveURL(/q=/);
  await expect(pager(page).getByRole("status")).toHaveText("Showing 1–5 of 11 requests");
  await pager(page).getByRole("button", { name: "Page 2", exact: true }).click();
  await expect(page).toHaveURL(/page=2/);
  await choose(page, "Type", "Desktop app or camera problem");
  await expect(page).toHaveURL(/type=device/);
  await expect(page).not.toHaveURL(/page=/);
  await expect(pager(page)).toContainText("Page 1 of 2");
  await page.goto("/it/requests?sort=received&dir=asc&page=2");
  await expect(header(page, "Received")).toHaveAttribute("aria-sort", "ascending");
  await expect(pager(page)).toContainText("Page 2 of 3");
  await expect(rows(page).first()).toContainText("Ticket booth camera is blurry");
});

test("turns to the page that holds a linked request, and returns focus to its row on close", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 1000 });
  await openRequests(page, "/it/requests?request=req-wifi", olderRequests());

  await expect(detail(page).getByRole("heading", { level: 2, name: "Wi-Fi drops at the ticket booth" })).toBeVisible();
  await expect(page).toHaveURL(/page=2/);
  await expect(pager(page)).toContainText("Page 2 of 3");
  await expect(rowButton(page, "Wi-Fi drops at the ticket booth")).toHaveAttribute("aria-current", "true");

  await detail(page).getByRole("button", { name: "Close request details" }).click();
  await expect(page).not.toHaveURL(/request=/);
  await expect(page).toHaveURL(/page=2/);
  await expect(rowButton(page, "Wi-Fi drops at the ticket booth")).toBeFocused();

  // Opening a row on the page on show keeps that page.
  await rowButton(page, "Parking camera points at the sky").click();
  await expect(page).toHaveURL(/request=req-parking/);
  await expect(pager(page)).toContainText("Page 2 of 3");
  await page.keyboard.press("Escape");
  await expect(rowButton(page, "Parking camera points at the sky")).toBeFocused();
});

test("fits the page to the window: five rows and the page controls, with only the rows and the request scrolling when it is short", async ({ page }) => {
  // A standard desktop: the title, the filters, a page of five rows and the page controls all fit, and nothing scrolls.
  await page.setViewportSize({ width: 1920, height: 1080 });
  await openRequests(page, "/it/requests", olderRequests());
  const scroller = page.locator("[data-page-scroller]");
  const tableScroll = page.locator(".it-requests__table-scroll");
  const pageOverflow = () => scroller.evaluate((element) => element.scrollHeight - element.clientHeight);
  const tableOverflow = () => tableScroll.evaluate((element) => element.scrollHeight - element.clientHeight);

  await expect(rows(page)).toHaveCount(5);
  await expect.poll(pageOverflow).toBeLessThanOrEqual(1);
  await expect.poll(tableOverflow).toBeLessThanOrEqual(1);
  await expect(tableScroll).not.toHaveAttribute("data-more-below", "");
  await expect(pager(page)).toBeInViewport({ ratio: 1 });
  // The page controls follow the last row rather than sitting at the window's foot.
  const lastRow = await rows(page).last().boundingBox();
  const controls = await pager(page).boundingBox();
  const gap = lastRow && controls ? controls.y - (lastRow.y + lastRow.height) : -1;
  expect(gap).toBeGreaterThanOrEqual(0);
  expect(gap).toBeLessThan(32);

  // A shorter window keeps the page still: the rows scroll inside the table, their foot fading
  // while rows wait below, and the page controls stay in view under them.
  await page.setViewportSize({ width: 1280, height: 640 });
  await expect.poll(pageOverflow).toBeLessThanOrEqual(1);
  await expect.poll(tableOverflow).toBeGreaterThan(0);
  await expect(tableScroll).toHaveAttribute("data-more-below", "");
  await expect(tableScroll).not.toHaveAttribute("data-more-above", "");
  await expect(pager(page)).toBeInViewport({ ratio: 1 });

  // At the end of the rows the foot is sharp again, the top fades, and the column names, the
  // filters and the page controls stay put.
  await tableScroll.evaluate((element) => element.scrollTo({ top: element.scrollHeight }));
  await expect(tableScroll).not.toHaveAttribute("data-more-below", "");
  await expect(tableScroll).toHaveAttribute("data-more-above", "");
  await expect(header(page, "Request")).toBeInViewport();
  await expect(page.getByRole("searchbox", { name: "Search" })).toBeInViewport();
  await expect(pager(page)).toBeInViewport({ ratio: 1 });

  // The next page starts at its first row.
  await pager(page).getByRole("button", { name: "Next" }).click();
  await expect(rows(page).first()).toContainText("Ticket booth camera is blurry");
  await expect.poll(() => tableScroll.evaluate((element) => element.scrollTop)).toBe(0);
  await expect(tableScroll).not.toHaveAttribute("data-more-above", "");

  // The open request fits beside the table and scrolls on its own.
  await rowButton(page, "Ticket booth camera is blurry").click();
  await expect(detail(page).getByRole("heading", { level: 2, name: "Ticket booth camera is blurry" })).toBeInViewport();
  await expect.poll(pageOverflow).toBeLessThanOrEqual(1);
  await expect(panel(page)).toHaveAttribute("data-more-below", "");
  await expect(pager(page)).toBeInViewport({ ratio: 1 });

  // A short window scrolls the page as a whole instead.
  await page.setViewportSize({ width: 1280, height: 560 });
  await expect.poll(pageOverflow).toBeGreaterThan(0);
  await expect(tableScroll).not.toHaveAttribute("data-more-below", "");
});

test("keeps the filters in the address and clears them", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 1000 });
  // An old address with the retired Handled by filter still loads, and the filter is ignored.
  await openRequests(page, "/it/requests?owner=me");
  await expect(rows(page)).toHaveCount(4);

  await choose(page, "Status", "All statuses");
  await expect(page).toHaveURL(/status=all/);
  await expect(page).not.toHaveURL(/owner=/);
  await expect(rows(page)).toHaveCount(5);
  // Open requests come before closed ones.
  await expect(rows(page).last()).toContainText("Correct the September visitor total");
  await expect(row(page, "Correct the September visitor total")).toContainText("Resolved");
  await expect(row(page, "Correct the September visitor total")).not.toContainText("· You");

  await page.getByRole("searchbox", { name: "Search" }).fill("nothing like this");
  await expect(page).toHaveURL(/q=nothing/);
  await expect(page.getByText("No requests match these filters.")).toBeVisible();
  await page.getByRole("button", { name: "Clear filters" }).first().click();
  await expect(page).not.toHaveURL(/q=|status=/);
  await expect(rows(page)).toHaveCount(4);
  await expect(page.getByRole("button", { name: "Clear filters" })).toHaveCount(0);

  // The retired Not picked up status choice falls back to Open; the rows still say Not picked up yet.
  await page.goto("/it/requests?type=account-change&status=not-picked-up");
  await expect(rows(page)).toHaveCount(2);
  await expect(page.getByRole("combobox", { name: "Type" })).toContainText("Account change");
  await expect(page.getByRole("combobox", { name: "Status" })).toContainText("Open");
  await expect(rows(page).first()).toContainText("Not picked up yet");
  await page.getByRole("combobox", { name: "Status" }).click();
  await expect(page.getByRole("option", { name: "In progress" })).toBeVisible();
  await expect(page.getByRole("option", { name: /^Not picked up/ })).toHaveCount(0);
  await page.keyboard.press("Escape");
  await expect(page.getByRole("button", { name: "Clear filters" })).toBeVisible();
});

test("approves an account change, and explains when a change can't be approved", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 1000 });
  const api = await openRequests(page, "/it/requests?request=req-email");

  const pane = detail(page);
  await expect(panel(page)).toBeVisible();
  await expect(pane.getByText("Now", { exact: true })).toBeVisible();
  await expect(pane.getByText("info@balon.example")).toBeVisible();
  await expect(pane.getByText("office@balon.example")).toBeVisible();
  await expect(pane.getByRole("button", { name: "Approve change" })).toBeDisabled();
  await expect(pane.getByText("The new email address is not verified yet, so the change can't be approved.")).toBeVisible();
  await expect(pane.getByRole("button", { name: "Move to another type" })).toHaveCount(0);
  await expect(pane.getByRole("button", { name: "Mark resolved" })).toHaveCount(0);
  await expect(pane.getByRole("group", { name: "Quick replies" }).getByRole("button")).toHaveText(["Ask for proof", "Verify the email"]);

  await row(page, "Change of enterprise name").getByRole("button", { name: "Change of enterprise name" }).click();
  await expect(page).toHaveURL(/request=req-name/);
  await pane.getByRole("button", { name: "Approve change" }).click();
  await expect.poll(() => api.calls).toContainEqual({ method: "PATCH", path: "req-name/status", body: { status: "Approved" } });
  await expect(page.getByText("Change approved")).toBeVisible();
  await expect(page.getByText("Enterprise name is now “Balon ni Lolo Uweng Heritage Site”.")).toBeVisible();
  await expect(pane.getByText(/^Approved by you/)).toBeVisible();
  await expect(pane.getByRole("button", { name: "Reopen" })).toHaveCount(0);
  await expect(pane.getByText("This change is decided, so the conversation is closed.")).toBeVisible();
});

test("declines an account change with the reason written in the reply", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 1000 });
  const api = await openRequests(page, "/it/requests?request=req-email");

  const pane = detail(page);
  await pane.getByRole("button", { name: "Ask for proof" }).click();
  await expect(pane.getByRole("textbox", { name: "Your reply" })).toHaveValue("Please send a photo of the document that shows the new business email.");
  await pane.getByRole("button", { name: "Decline" }).click();
  await expect.poll(() => api.calls.map((call) => call.path)).toEqual(["req-email/messages", "req-email/status"]);
  expect(api.calls[1].body).toEqual({ status: "Resolved" });
  await expect(page.getByText("Change declined")).toBeVisible();
  await expect(pane.getByText(/^Declined by you/)).toBeVisible();
  await expect(pane.getByText("IT Personnel declined the change. The old value stays.")).toBeVisible();
  await expect(pane.getByText(/IT Personnel: Please send a photo/)).toBeVisible();
});

test("replies, resolves, reopens and moves a request", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 1000 });
  const api = await openRequests(page, "/it/requests?request=req-gate");

  const pane = detail(page);
  await expect(pane.getByText("Carlo Mendoza started on this at 3:40 PM. You can still reply or help.")).toBeVisible();
  await expect(pane.getByText("Note from LGU Admin, Admin")).toBeVisible();
  await expect(pane.getByText("Gate A, Main entrance")).toBeVisible();
  // ENT-2 has no health record, so the app status can't be checked.
  await expect(pane.getByText("Could not be checked")).toBeVisible();

  await pane.getByRole("button", { name: "Move to another type" }).click();
  const menu = page.getByRole("menu", { name: "Move to another type" });
  await expect(menu.getByRole("menuitemradio")).toHaveText(["Sign-in help", "Desktop app or camera problem", "Report problem", "Other"]);
  await menu.getByRole("menuitemradio", { name: "Report problem" }).click();
  await expect.poll(() => api.calls).toContainEqual({ method: "PATCH", path: "req-gate/group", body: { group: "Report problem" } });
  await expect(page.getByText("Moved to Report problem")).toBeVisible();

  const reply = pane.getByRole("textbox", { name: "Your reply" });
  await expect(pane.getByRole("button", { name: "Send reply" })).toHaveAttribute("aria-disabled", "true");
  await pane.getByRole("button", { name: "Check the cable" }).click();
  await expect(reply).toHaveValue("Please check that the camera power and network cables are pushed in all the way.");
  await pane.getByRole("button", { name: "Send and mark resolved" }).click();
  await expect.poll(() => api.calls.map((call) => call.path)).toEqual(["req-gate/group", "req-gate/messages", "req-gate/status"]);
  await expect(page.getByText("Reply sent and resolved")).toBeVisible();
  await expect(pane.getByText("Reply from IT").first()).toBeVisible();
  await expect(pane.getByText("This request is resolved. Reopen it to reply.")).toBeVisible();

  await pane.getByRole("button", { name: "Reopen" }).click();
  await expect.poll(() => api.calls.map((call) => call.path)).toContain("req-gate/reopen");
  await expect(page.getByText("REQ-000149 is back in progress, with you.")).toBeVisible();
  await expect(pane.getByRole("textbox", { name: "Your reply" })).toBeVisible();
});

test("shows the table first on a phone, then the request as its own screen", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await openRequests(page);

  await expect(rows(page)).toHaveCount(4);
  await expect(detail(page)).toHaveCount(0);
  await row(page, "Change of enterprise name").getByRole("button", { name: "Change of enterprise name" }).click();
  await expect(detail(page).getByRole("heading", { level: 2, name: "Change of enterprise name" })).toBeInViewport();
  await expect(detail(page).getByRole("button", { name: "Close request details" })).toHaveCount(0);
  const width = await page.evaluate(() => document.documentElement.scrollWidth);
  expect(width).toBeLessThanOrEqual(390);
  await page.getByRole("button", { name: "Requests", exact: true }).click();
  await expect(page).not.toHaveURL(/request=/);
  await expect(rows(page)).toHaveCount(4);

  // The records hide the column names, so Sort by orders them instead, newest first to begin with.
  const sortBy = page.getByRole("combobox", { name: "Sort by" });
  await expect(sortBy).toContainText("Received");
  await sortBy.click();
  await page.getByRole("option", { name: "Request", exact: true }).click();
  await expect(page).toHaveURL(/sort=title&dir=asc/);
  await expect(rows(page).first()).toContainText("Change of business email");
  await page.getByRole("button", { name: "Request, ascending. Reverse the order" }).click();
  await expect(page).toHaveURL(/sort=title&dir=desc/);
  await expect(rows(page).first()).toContainText("Gate A camera keeps losing its picture");
  await expect(pager(page).getByRole("status")).toHaveText("Showing 4 requests");
  await expect(pager(page)).toContainText("Page 1 of 1");
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
});
