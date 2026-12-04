// IT System: the Activity tab with technical detail, the Email log with Try again, both sorted by their column headers and
// paged five at a time, and the Settings form.
import { expect, test, type Page } from "@playwright/test";
import type { components } from "../../src/contracts/generated/api";
import { json, mockPortalSession, portalUser, type PortalTheme } from "./support/session";

type Schemas = components["schemas"];
type Log = Schemas["ActivityLogSummary"];
type Email = Schemas["EmailDeliverySummary"];
type SettingValues = Record<string, string | number | boolean>;

// 2:30 PM on Thu Nov 26, 2026 in Manila.
const NOW = new Date("2026-11-26T06:30:00Z");
const itUser = portalUser("it", { id: "it-ana", displayName: "Ana Reyes", firstName: "Ana", lastName: "Reyes" });
const CHROME = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";

const log = (entry: Partial<Log> & Pick<Log, "id" | "timestamp" | "action" | "summary">): Log => ({
  group: "Login & Security",
  severity: "Info",
  actor: "Ana Reyes",
  actorRole: "IT Personnel",
  target: "ana@example.test",
  itDetail: null,
  sourceId: null,
  metadata: null,
  technical: null,
  ...entry,
});

const logs: Log[] = [
  log({
    id: "reply",
    timestamp: "2026-11-26T06:10:00Z",
    group: "Requests",
    action: "Reply to Request",
    target: "REQ-000149",
    summary: "Ana Reyes replied to REQ-000149.",
    sourceId: "request-149",
    metadata: { requestCode: "REQ-000149" },
    technical: { ipAddress: "10.12.4.21", userAgent: CHROME, sessionId: "ses_8f2c41ad" },
  }),
  log({
    id: "camera",
    timestamp: "2026-11-26T05:24:00Z",
    group: "Monitoring",
    severity: "Warning",
    actor: "TANAW",
    actorRole: "System",
    action: "Camera Stopped Counting",
    target: "San Antonio Lakeside Park",
    summary: "The Gate A camera at San Antonio Lakeside Park stopped counting.",
    itDetail: "Camera: Gate A · Error: STREAM_TIMEOUT after 3 retries",
  }),
  log({
    id: "invite",
    timestamp: "2026-11-25T08:05:00Z",
    group: "Enterprises",
    action: "Resend Account Activation",
    target: "San Pedro Heritage Museum",
    summary: "Ana Reyes resent the activation email to San Pedro Heritage Museum.",
    metadata: { enterpriseId: "ENT-12" },
    technical: { ipAddress: "10.12.4.18", userAgent: null, sessionId: null },
  }),
  log({ id: "staff", timestamp: "2026-11-22T01:14:00Z", group: "Accounts", action: "Create LGU Account", target: "Grace Bautista", summary: "Ana Reyes invited Grace Bautista as Staff." }),
  // Older sign-ins, enough for seven pages.
  ...Array.from({ length: 30 }, (_, index) =>
    log({ id: `sign-in-${index}`, timestamp: new Date(Date.UTC(2026, 10, 20, 12) - index * 3_600_000).toISOString(), action: "Login", summary: `Sign-in number ${index}.` }),
  ),
];

const email = (entry: Partial<Email> & Pick<Email, "id" | "recipient" | "purpose" | "status" | "createdAt">): Email => ({
  provider: "brevo",
  attemptCount: 1,
  maxAttempts: 5,
  manualRetryCount: 0,
  nextAttemptAt: null,
  providerMessageId: null,
  errorCode: null,
  failureReason: null,
  outcomeUncertain: false,
  canRetry: false,
  acceptedAt: null,
  accountId: null,
  recipientName: null,
  recipientRole: null,
  ...entry,
});

const emails: Email[] = [
  email({
    id: "reply-mail",
    recipient: "frontdesk@lakeside.example",
    purpose: "request_reply",
    status: "accepted",
    createdAt: "2026-11-26T05:41:00Z",
    recipientName: "Laguna Lakeside Resort",
    recipientRole: "Enterprise Account",
  }),
  email({
    id: "bounced",
    recipient: "museum@sanpedro.example",
    purpose: "account_activation",
    status: "terminal_failed",
    failureReason: "The mailbox is full",
    canRetry: true,
    createdAt: "2026-11-25T08:05:00Z",
    recipientName: "San Pedro Heritage Museum",
    recipientRole: "Enterprise Account",
  }),
  email({
    id: "staff-invite",
    recipient: "grace@sanpedro.example",
    purpose: "account_activation",
    status: "queued",
    createdAt: "2026-11-22T01:14:00Z",
    recipientName: "Grace Bautista",
    recipientRole: "LGU Staff",
  }),
  // Older password reset codes, delivered, enough for a second page; A to Z they come before everyone else.
  ...["abel", "bea", "cora", "dan"].map((name, index) =>
    email({
      id: `reset-${name}`,
      recipient: `${name}@sanpedro.example`,
      purpose: "password_reset",
      status: "accepted",
      createdAt: new Date(Date.UTC(2026, 10, 21, 9) - index * 3_600_000).toISOString(),
    }),
  ),
];

type Mocks = { patches: SettingValues[]; calls: string[]; values: SettingValues };

async function openSystem(page: Page, path = "/it/system", options: { theme?: PortalTheme; viewport?: { width: number; height: number } } = {}): Promise<Mocks> {
  await page.clock.setFixedTime(NOW);
  await page.setViewportSize(options.viewport ?? { width: 1440, height: 1000 });
  await mockPortalSession(page, itUser, { theme: options.theme });
  const mocks: Mocks = {
    patches: [],
    calls: [],
    values: {
      "security.loginAttemptLimit": 5,
      "security.loginLockMinutes": 15,
      "monitoring.cameraWaitMinutes": 15,
      "logs.retentionDays": 180,
      "display.dateFormat": "MMM d, yyyy",
      "display.timeFormat": "12-hour",
    },
  };
  let deliveries = [...emails];
  let cleanup: Schemas["ActivityLogCleanupStatus"] = { lastRunAt: "2026-11-25T18:00:00Z", deletedCount: 312, retentionDays: 180 };

  for (const endpoint of ["**/operational/notifications", "**/operational/alerts", "**/operational/requests", "**/operational/enterprise-health", "**/accounts/enterprises", "**/accounts/lgu"]) {
    await page.route(endpoint, (route) => route.fulfill(json([])));
  }
  await page.route(/\/activity-logs(\?.*)?$/, (route) => route.fulfill(json(logs)));
  await page.route(/\/activity-logs\/cleanup$/, (route) => route.fulfill(json(cleanup)));
  await page.route(/\/activity-logs\/purge-expired$/, (route) => {
    mocks.calls.push("purge");
    cleanup = { lastRunAt: NOW.toISOString(), deletedCount: 4, retentionDays: 180 };
    return route.fulfill(json({ deletedCount: 4, retentionDays: 180 }));
  });
  await page.route(/\/mail\/deliveries(\?.*)?$/, (route) => {
    mocks.calls.push(`emails ${new URL(route.request().url()).searchParams.get("sinceDays")}`);
    return route.fulfill(json(deliveries));
  });
  await page.route(/\/mail\/deliveries\/[^/]+\/retry$/, (route) => {
    const id = new URL(route.request().url()).pathname.split("/").at(-2) ?? "";
    mocks.calls.push(`retry ${id}`);
    deliveries = deliveries.map((item) => (item.id === id ? { ...item, status: "queued", canRetry: false, manualRetryCount: 1, failureReason: null } : item));
    return route.fulfill(json(deliveries.find((item) => item.id === id)));
  });
  await page.route("**/auth/system-settings", async (route) => {
    if (route.request().method() === "PATCH") {
      const patch = (await route.request().postDataJSON()).values as SettingValues;
      mocks.patches.push(patch);
      mocks.values = { ...mocks.values, ...patch };
      return route.fulfill(json({ values: mocks.values, updatedBy: itUser.displayName, updatedAt: NOW.toISOString() }));
    }
    return route.fulfill(json({ values: mocks.values, updatedBy: "Carlo Mendoza", updatedAt: "2026-11-12T02:00:00Z" }));
  });
  await page.goto(path);
  await expect(page.getByRole("heading", { level: 1, name: "System" })).toBeVisible();
  return mocks;
}

const rows = (page: Page) => page.locator("[data-activity-row]");
const row = (page: Page, id: string) => page.locator(`[data-activity-row="${id}"]`);
const activityPages = (page: Page) => page.getByRole("navigation", { name: "Activity pages" });
const activityHeaders = (page: Page) => page.getByRole("group", { name: "Sort the entries by" });
/** A header's name while the entries are sorted by it, such as "When, sorted descending". */
const sorted = (label: string, direction: "ascending" | "descending") => new RegExp(`^${label}\\s*, sorted ${direction}$`);

test("lists activity newest first by type, five to a page, and opens a row's technical detail", async ({ page }) => {
  await openSystem(page);

  await expect(page.getByRole("tab", { name: "Activity" })).toHaveAttribute("aria-selected", "true");
  await expect(page.getByText("Entries never change. Select one to see the technical detail.")).toBeVisible();
  await expect(activityHeaders(page).getByRole("button", { name: sorted("When", "descending") })).toBeVisible();
  await expect(rows(page)).toHaveCount(5);
  await expect(rows(page).first()).toContainText("Today");
  await expect(rows(page).first()).toContainText("2:10 PM");
  await expect(rows(page).first()).toContainText("Reply Sent");
  await expect(rows(page).first()).toContainText("Ana Reyes");
  await expect(rows(page).first()).toContainText("IT");
  await expect(rows(page).first()).toContainText("Requests");
  await expect(row(page, "camera")).toContainText("System");
  await expect(row(page, "invite")).toContainText("Yesterday");
  await expect(row(page, "invite")).toContainText("Enterprises");

  // 34 entries: seven pages, the last with four.
  await expect(activityPages(page)).toContainText("Showing 1–5 of 34 entries");
  await expect(activityPages(page)).toContainText("Page 1 of 7");
  await activityPages(page).getByRole("button", { name: "Page 2" }).click();
  await expect(rows(page)).toHaveCount(5);
  await expect(row(page, "sign-in-1")).toBeVisible();
  await expect(row(page, "reply")).toHaveCount(0);
  await expect(activityPages(page)).toContainText("Showing 6–10 of 34 entries");
  await activityPages(page).getByRole("button", { name: "Page 7" }).click();
  await expect(rows(page)).toHaveCount(4);
  await expect(activityPages(page)).toContainText("Showing 31–34 of 34 entries");
  await expect(activityPages(page).getByRole("button", { name: "Next" })).toBeDisabled();

  // Choosing a type starts again at page 1.
  const types = page.getByRole("radiogroup", { name: "Activity type" });
  await types.getByRole("radio", { name: "Enterprises" }).click();
  await expect(rows(page)).toHaveCount(1);
  await expect(activityPages(page)).toContainText("Showing 1 entry");
  await types.getByRole("radio", { name: "System" }).click();
  await expect(rows(page)).toHaveCount(1);
  await expect(rows(page).first()).toContainText("Camera Stopped Counting");
  await types.getByRole("radio", { name: "Sign-in and security" }).click();
  await expect(rows(page)).toHaveCount(5);
  await expect(activityPages(page)).toContainText("Showing 1–5 of 30 entries");
  await activityPages(page).getByRole("button", { name: "Page 3" }).click();
  await types.getByRole("radio", { name: "All" }).click();
  await expect(activityPages(page).getByRole("button", { name: "Page 1" })).toHaveAttribute("aria-current", "page");

  await row(page, "reply").click();
  await expect(row(page, "reply")).toHaveAttribute("aria-expanded", "true");
  await expect(page).toHaveURL(/activity=reply/);
  const detail = page.getByRole("region", { name: "Technical detail: Reply to Request" });
  await expect(detail).toContainText("10.12.4.21");
  await expect(detail).toContainText("Chrome 131 on Windows");
  await expect(detail).toContainText("ses_8f2c41ad");
  await expect(detail).toContainText("REQ-000149");
  await expect(detail.getByRole("link", { name: "Open the request" })).toHaveAttribute("href", "/it/requests?request=request-149");

  await row(page, "reply").click();
  await expect(row(page, "reply")).toHaveAttribute("aria-expanded", "false");
  await expect(page).not.toHaveURL(/activity=/);
});

test("opens a linked activity with its IT detail", async ({ page }) => {
  await openSystem(page, "/it/system?tab=activity&activity=camera", { theme: "dark" });

  await expect(row(page, "camera")).toHaveAttribute("aria-expanded", "true");
  const detail = page.getByRole("region", { name: "Technical detail: Camera Stopped Counting" });
  await expect(detail).toContainText("STREAM_TIMEOUT after 3 retries");
  await expect(detail).toContainText("TANAW itself, not a browser");
  await expect(detail.getByRole("link", { name: "Open Enterprises" })).toHaveAttribute("href", "/it/enterprises");
});

test("opens a linked activity on the page that holds it", async ({ page }) => {
  // The 25th entry, newest first: the last on page 5.
  await openSystem(page, "/it/system?tab=activity&activity=sign-in-20");

  await expect(row(page, "sign-in-20")).toHaveAttribute("aria-expanded", "true");
  await expect(page.getByRole("region", { name: "Technical detail: Login" })).toContainText("sign-in-20");
  await expect(activityPages(page).getByRole("button", { name: "Page 5" })).toHaveAttribute("aria-current", "page");
  await expect(activityPages(page)).toContainText("Showing 21–25 of 34 entries");

  // The reader can still page away from it.
  await activityPages(page).getByRole("button", { name: "Page 1" }).click();
  await expect(row(page, "reply")).toBeVisible();
  await expect(row(page, "sign-in-20")).toHaveCount(0);
});

test("sorts the whole activity list by a column header, back to page 1", async ({ page }) => {
  await openSystem(page);
  await activityPages(page).getByRole("button", { name: "Page 3" }).click();

  // Activity, A to Z: Camera Stopped Counting, Invitation Resent, LGU Account Created, Reply Sent, then the sign-ins.
  await activityHeaders(page).getByRole("button", { name: "Activity", exact: true }).click();
  await expect(activityHeaders(page).getByRole("button", { name: sorted("Activity", "ascending") })).toBeVisible();
  await expect(activityHeaders(page).getByRole("button", { name: "When", exact: true })).toBeVisible();
  await expect(activityPages(page).getByRole("button", { name: "Page 1" })).toHaveAttribute("aria-current", "page");
  await expect(rows(page).nth(0)).toContainText("Camera Stopped Counting");
  await expect(rows(page).nth(1)).toContainText("Invitation Resent");
  await expect(rows(page).nth(2)).toContainText("LGU Account Created");
  await expect(rows(page).nth(3)).toContainText("Reply Sent");

  await activityHeaders(page)
    .getByRole("button", { name: sorted("Activity", "ascending") })
    .click();
  await expect(activityHeaders(page).getByRole("button", { name: sorted("Activity", "descending") })).toBeVisible();
  await expect(rows(page).first()).toContainText("Signed In");

  // Type sorts in the filter's order: Sign-in and security first, System last; reversed, System comes first.
  await activityHeaders(page).getByRole("button", { name: "Type", exact: true }).click();
  await expect(rows(page).first()).toContainText("Sign-in and security");
  await activityHeaders(page)
    .getByRole("button", { name: sorted("Type", "ascending") })
    .click();
  await expect(row(page, "camera")).toBeVisible();
  await expect(rows(page).first()).toContainText("Camera Stopped Counting");
  await expect(rows(page).nth(1)).toContainText("Invitation Resent");

  // When starts newest first; a second click shows the oldest first.
  await activityHeaders(page).getByRole("button", { name: "When", exact: true }).click();
  await expect(rows(page).first()).toContainText("Reply Sent");
  await activityHeaders(page)
    .getByRole("button", { name: sorted("When", "descending") })
    .click();
  await expect(rows(page).first()).toContainText("Sign-in number 29.");
  await expect(activityPages(page)).toContainText("Showing 1–5 of 34 entries");
});

test("shows the last 7 days of email and tries a failed one again", async ({ page }) => {
  const mocks = await openSystem(page, "/it/system?tab=email");

  const emailTab = page.getByRole("tab", { name: /^Email log/ });
  await expect(emailTab).toHaveAttribute("aria-selected", "true");
  await expect(emailTab).toContainText("1");
  expect(mocks.calls).toContain("emails 7");
  await expect(page.getByText("Every email TANAW sent in the last 7 days.")).toBeVisible();

  // Seven emails, newest first, five to a page; the page controls sit outside the table.
  const table = page.getByRole("table");
  const emailPages = page.getByRole("navigation", { name: "Email pages" });
  await expect(table.getByRole("row")).toHaveCount(6);
  await expect(table.getByRole("columnheader", { name: "Sent" })).toHaveAttribute("aria-sort", "descending");
  await expect(emailPages).toContainText("Showing 1–5 of 7 emails");
  await expect(emailPages).toContainText("Page 1 of 2");
  const bounced = table.getByRole("row", { name: /museum@sanpedro.example/ });
  await expect(bounced).toContainText("San Pedro Heritage Museum, Enterprise");
  await expect(bounced).toContainText("Sign-in invitation");
  await expect(bounced).toContainText("Not delivered");
  await expect(bounced).toContainText("The mailbox is full");
  await expect(table.getByRole("row", { name: /frontdesk@lakeside.example/ })).toContainText("Delivered");
  await expect(table.getByRole("row", { name: /grace@sanpedro.example/ })).toContainText("Sending");

  await emailPages.getByRole("button", { name: "Page 2" }).click();
  await expect(table.getByRole("row")).toHaveCount(3);
  await expect(table.getByRole("row", { name: /cora@sanpedro.example/ })).toContainText("Password reset code");
  await expect(emailPages).toContainText("Showing 6–7 of 7 emails");

  // Problems only starts again at page 1, and the failure count on the tab still covers every email.
  await page
    .getByRole("radiogroup", { name: "Email result" })
    .getByRole("radio", { name: /Problems only/ })
    .click();
  await expect(table.getByRole("row")).toHaveCount(2);
  await expect(emailPages).toContainText("Showing 1 email");
  await expect(emailTab).toContainText("1");

  await bounced.getByRole("button", { name: /Try again/ }).click();
  await expect.poll(() => mocks.calls).toContain("retry bounced");
  await expect(page.getByText("No email problems")).toBeVisible();
  await expect(emailTab).not.toContainText("1");
});

test("sorts every email by a column header, across pages", async ({ page }) => {
  await openSystem(page, "/it/system?tab=email", { theme: "dark" });
  const table = page.getByRole("table");
  const header = (name: string) => table.getByRole("columnheader", { name, exact: true });
  const firstEmail = () => table.getByRole("row").nth(1);
  const emailPages = page.getByRole("navigation", { name: "Email pages" });
  await emailPages.getByRole("button", { name: "Page 2" }).click();

  // To, A to Z, over all seven emails: cora's was on page 2, and the list goes back to page 1.
  await table.getByRole("button", { name: "To", exact: true }).click();
  await expect(header("To")).toHaveAttribute("aria-sort", "ascending");
  await expect(header("Sent")).not.toHaveAttribute("aria-sort");
  await expect(emailPages.getByRole("button", { name: "Page 1" })).toHaveAttribute("aria-current", "page");
  await expect(firstEmail()).toContainText("abel@sanpedro.example");
  await expect(table.getByRole("row").nth(3)).toContainText("cora@sanpedro.example");
  await table.getByRole("button", { name: "To", exact: true }).click();
  await expect(header("To")).toHaveAttribute("aria-sort", "descending");
  await expect(firstEmail()).toContainText("museum@sanpedro.example");

  // Result: Delivered, Sending, then Not delivered; turned round, the email that failed comes first.
  await table.getByRole("button", { name: "Result", exact: true }).click();
  await expect(header("Result")).toHaveAttribute("aria-sort", "ascending");
  await expect(firstEmail()).toContainText("frontdesk@lakeside.example");
  await table.getByRole("button", { name: "Result", exact: true }).click();
  await expect(header("Result")).toHaveAttribute("aria-sort", "descending");
  await expect(firstEmail()).toContainText("Not delivered");
  await expect(firstEmail()).toContainText("museum@sanpedro.example");

  // Sent starts newest first again.
  await table.getByRole("button", { name: "Sent", exact: true }).click();
  await expect(header("Sent")).toHaveAttribute("aria-sort", "descending");
  await expect(firstEmail()).toContainText("frontdesk@lakeside.example");
  await expect(emailPages).toContainText("Showing 1–5 of 7 emails");
});

const sections = (page: Page) => page.getByRole("navigation", { name: "Settings sections" });

/** Sets a date-and-time field through the TANAW calendar and time wheels, then applies it. */
async function pickDateTime(page: Page, field: string, dialog: string, choice: { day: RegExp; hour: string; minute: string; half: "AM" | "PM" }) {
  await page.getByLabel(field).click();
  const picker = page.getByRole("dialog", { name: dialog });
  await picker.getByRole("button", { name: choice.day }).click();
  await picker.getByRole("button", { name: `Hour ${choice.hour}`, exact: true }).click();
  await picker.getByRole("button", { name: `Minute ${choice.minute}`, exact: true }).click();
  await picker.getByRole("button", { name: `AM or PM ${choice.half}`, exact: true }).click();
  await picker.getByRole("button", { name: "Apply" }).click();
  await expect(picker).toBeHidden();
}

test("saves the settings in one form, asks before a lockout change, and removes older activity", async ({ page }) => {
  const mocks = await openSystem(page);
  await page.getByRole("tab", { name: "Settings" }).click();
  await expect(page).toHaveURL(/tab=settings/);

  // Every section is on one page; the list on the left marks the one in view, and Save settings
  // only shows in the tabs row once something changes.
  await expect(sections(page).getByRole("link", { name: "Security" })).toHaveAttribute("aria-current", "location");
  await expect(page.getByRole("heading", { level: 2, name: "Maintenance" })).toBeAttached();
  await expect(page.getByText("Last changed Nov 12, 2026 by Carlo Mendoza. Every change is recorded in Activity.")).toBeVisible();
  await expect(page.getByText("Last cleanup Nov 26, 2026 at 2:00 AM removed 312 entries.")).toBeVisible();
  await expect(page.getByRole("button", { name: "Save settings" })).toHaveCount(0);

  // Retention and date format change together, and only they are sent.
  await page.getByRole("radiogroup", { name: "Keep activity for" }).getByRole("radio", { name: "1 year" }).click();
  await page.getByRole("combobox", { name: "Date" }).click();
  await page.getByRole("option", { name: "2026-11-26" }).click();
  await expect(page.getByText("Unsaved changes in Activity and data and Date and time")).toBeVisible();
  await page.getByRole("button", { name: "Save settings" }).click();
  await expect.poll(() => mocks.patches).toEqual([{ "logs.retentionDays": 365, "display.dateFormat": "yyyy-MM-dd" }]);
  await expect(page.getByRole("button", { name: "Save settings" })).toHaveCount(0);
  await expect(page.getByText("Last changed 2026-11-26 by Ana Reyes.")).toBeVisible();

  // A lockout change asks first.
  await page.getByRole("combobox", { name: "Wrong passwords before an account locks" }).click();
  await page.getByRole("option", { name: "10" }).click();
  await page.getByRole("button", { name: "Save settings" }).click();
  const confirm = page.getByRole("dialog", { name: "Change the sign-in lockout?" });
  await expect(confirm).toContainText("lock after 10 wrong passwords, for 15 minutes");
  await confirm.getByRole("button", { name: "Save settings" }).click();
  await expect.poll(() => mocks.patches.at(-1)).toEqual({ "security.loginAttemptLimit": 10 });

  // Remove older activity now, with a confirmation.
  await page.getByRole("button", { name: "Remove older activity now" }).click();
  const remove = page.getByRole("dialog", { name: "Remove older activity now?" });
  await expect(remove).toContainText("older than 1 year");
  await remove.getByRole("button", { name: "Remove older activity" }).click();
  await expect.poll(() => mocks.calls).toContain("purge");
  await expect(page.getByText("Last cleanup 2026-11-26 at 2:30 PM removed 4 entries.")).toBeVisible();
});

test("saves the newer system-wide settings and checks the maintenance notice before saving", async ({ page }) => {
  const mocks = await openSystem(page);
  await page.getByRole("tab", { name: "Settings" }).click();

  // Automatic sign-out, busier than usual, camera pop-ups and the report due day go in one save.
  await page.getByRole("radiogroup", { name: "Sign out after this long without activity" }).getByRole("radio", { name: "30 minutes" }).click();
  await expect(page.getByText("People are signed out after 30 minutes without activity.")).toBeVisible();
  await page.getByRole("radiogroup", { name: "Mark a place busier than usual at" }).getByRole("radio", { name: "25% above usual" }).click();
  await page.getByRole("radiogroup", { name: "Who gets camera alert pop-ups" }).getByRole("radio", { name: "Admin and IT" }).click();
  await page.getByRole("combobox", { name: "Day of the following month reports are due" }).click();
  await page.getByRole("option", { name: "15th" }).click();
  await expect(page.getByText(/October 2026 reports are due Nov 15, 2026\./)).toBeVisible();
  await page.getByRole("button", { name: "Save settings" }).click();
  await expect
    .poll(() => mocks.patches.at(-1))
    .toEqual({ "security.idleSignOutMinutes": 30, "monitoring.busyAlertPercent": 25, "notifications.cameraAlertRecipients": "admin-it", "reports.dueDay": 15 });

  // The list jumps to a section and keeps it in the address.
  await sections(page).getByRole("link", { name: "Maintenance" }).click();
  await expect(page).toHaveURL(/section=maintenance/);

  // The notice needs a message before it can be on: saving marks Maintenance and shows why.
  await page.getByRole("switch", { name: "Show the maintenance notice" }).click();
  await page.getByRole("button", { name: "Save settings" }).click();
  await expect(page.getByText("Write the message people will see.")).toBeVisible();
  await expect(sections(page).getByRole("link", { name: /Maintenance/ })).toContainText("needs a fix");
  await page.getByLabel("Message").fill("TANAW is updated tonight.");
  await pickDateTime(page, "Starts (optional)", "Choose when the maintenance notice starts", { day: /November 30, 2026/, hour: "10", minute: "00", half: "PM" });
  await expect(page.getByLabel("Starts (optional)")).toContainText("Nov 30, 2026, 10:00 PM");
  await pickDateTime(page, "Ends (optional)", "Choose when the maintenance notice ends", { day: /November 30, 2026/, hour: "11", minute: "30", half: "PM" });
  await expect(page.getByLabel("Ends (optional)")).toContainText("Nov 30, 2026, 11:30 PM");
  await expect(page.locator("[data-maintenance-notice]")).toContainText("TANAW is updated tonight.");
  await page.getByRole("button", { name: "Save settings" }).click();
  await expect
    .poll(() => mocks.patches.at(-1))
    .toEqual({
      "maintenance.noticeEnabled": true,
      "maintenance.noticeMessage": "TANAW is updated tonight.",
      "maintenance.startsAt": "2026-11-30T22:00:00+08:00",
      "maintenance.endsAt": "2026-11-30T23:30:00+08:00",
    });
});

test("discards settings edits and fits a phone in dark mode", async ({ page }) => {
  await openSystem(page, "/it/system?tab=settings&section=monitoring", { theme: "dark", viewport: { width: 375, height: 812 } });

  await page.getByRole("combobox", { name: "Minutes without data before a camera is flagged" }).click();
  await page.getByRole("option", { name: "30" }).click();
  await expect(page.getByRole("button", { name: "Save settings" })).toBeEnabled();
  await page.getByRole("button", { name: "Discard" }).click();
  await expect(page.getByRole("button", { name: "Save settings" })).toHaveCount(0);
  await expect(page.getByRole("combobox", { name: "Minutes without data before a camera is flagged" })).toContainText("15");

  await page.getByRole("tab", { name: "Activity", exact: true }).click();
  await expect(rows(page).first()).toBeVisible();
  // The column headers hide on a phone: Sort by orders the entries instead, and the page controls fit.
  await expect(activityHeaders(page)).toBeHidden();
  const sortBy = page.getByRole("combobox", { name: "Sort by" });
  await expect(sortBy).toContainText("When");
  await sortBy.click();
  await page.getByRole("option", { name: "Type" }).click();
  await expect(rows(page).first()).toContainText("Sign-in and security");
  await page.getByRole("button", { name: "Type, ascending. Reverse the order" }).click();
  await expect(rows(page).first()).toContainText("Camera Stopped Counting");
  await expect(activityPages(page)).toContainText("Page 1 of 7");
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(overflow).toBeLessThanOrEqual(0);

  await page.getByRole("tab", { name: /^Email log/ }).click();
  await expect(page.getByRole("combobox", { name: "Sort by" })).toContainText("Sent");
  await expect(page.getByRole("navigation", { name: "Email pages" })).toContainText("Page 1 of 2");
  const emailOverflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(emailOverflow).toBeLessThanOrEqual(0);
});
