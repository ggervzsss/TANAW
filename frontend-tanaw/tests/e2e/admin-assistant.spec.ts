// TANAW Insights (Admin): the topbar launcher, the docked panel, answers with tables and links,
// page context, language, retry after a failure, and the panel in dark mode and on a phone.
import { expect, test, type Page } from "@playwright/test";
import type { ApiAssistantQuestion, ApiAssistantReply } from "../../src/contracts/api";
import { configureAdminMapSession } from "./support/adminMap";
import { json } from "./support/session";

const suggestions = {
  en: ["How many people are inside right now?", "Who has not submitted last month's report?"],
  tl: ["Ilan ang tao sa loob ngayon?", "Sino ang hindi pa nagpasa ng ulat noong nakaraang buwan?"],
};

const reportsReply: ApiAssistantReply = {
  intent: "reports",
  language: "en",
  text: "1 of 3 establishments sent their November 2026 report.",
  details: ["Pending Review: 1.", "No VAR2M has been generated for November 2026 yet."],
  table: { columns: ["Not sent yet", "Barangay"], rows: [["Sampaguita Gardens", "Sampaguita"], ["Laram Heritage House", "Laram"]] },
  notes: [],
  basis: "November 2026",
  actions: [{ label: "Open Enterprise Reports", target: "reports", month: "2026-11" }],
  suggestions: [],
};

const rankingReply: ApiAssistantReply = {
  intent: "ranking",
  language: "tl",
  text: "Ang Pilgrim Church ang may pinakamaraming bisita sa Nobyembre 2026, mga 900 bisita.",
  table: { columns: ["#", "Establisimyento", "Barangay", "Bisita"], rows: [["1", "Pilgrim Church", "Poblacion", "900"], ["2", "Sampaguita Gardens", "Sampaguita", "1,400"]] },
  notes: ["Ang Nobyembre 2026 ay mula sa buwanang ulat na ipinasa ng mga establisimyento."],
  basis: "Nobyembre 2026",
  actions: [{ label: "Buksan ang Dashboard", target: "dashboard" }],
};

function isoDay(date: Date) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}

/** Serves the assistant's endpoints and records each question it is asked. */
async function mockAssistant(page: Page, answer: (question: ApiAssistantQuestion) => { status: number; body: unknown }) {
  const asked: ApiAssistantQuestion[] = [];
  await page.route("**/operational/assistant/suggestions", (route) => route.fulfill(json(suggestions)));
  await page.route("**/operational/assistant/questions", (route) => {
    const question = route.request().postDataJSON() as ApiAssistantQuestion;
    asked.push(question);
    const { status, body } = answer(question);
    return route.fulfill(json(body, status));
  });
  return asked;
}

async function openPanel(page: Page) {
  const launcher = page.getByRole("button", { name: "Open TANAW Insights" });
  await launcher.click();
  const panel = page.getByRole("complementary", { name: "TANAW Insights" });
  await expect(panel).toBeVisible();
  await expect(page.getByRole("button", { name: "Close TANAW Insights" }).first()).toHaveAttribute("aria-expanded", "true");
  return panel;
}

test("answers from the topbar panel, follows the page on screen and opens the pages it links", async ({ page }, testInfo) => {
  let asked: ApiAssistantQuestion[] = [];
  await configureAdminMapSession(page, {
    viewport: { width: 1440, height: 900 },
    extraRoutes: async (target) => {
      asked = await mockAssistant(target, (question) => ({ status: 200, body: { ...reportsReply, text: question.question.startsWith("Who has sent") ? "Every establishment has sent its November 2026 report." : reportsReply.text } }));
    },
  });

  const panel = await openPanel(page);
  await expect(panel.getByRole("textbox", { name: "Ask TANAW Insights" })).toBeFocused();
  await expect(panel.getByText("Try asking")).toBeVisible();

  await panel.getByRole("button", { name: "Who has not submitted last month's report?" }).click();
  const log = panel.getByRole("log");
  await expect(log).toContainText("1 of 3 establishments sent their November 2026 report.");
  await expect(log).toHaveAttribute("aria-busy", "false");
  // Questions from the Dashboard carry its date range, today by default.
  const today = isoDay(new Date());
  expect(asked[0]).toMatchObject({ question: "Who has not submitted last month's report?", language: "auto", context: { page: "dashboard", start: today, end: today } });
  const table = panel.getByRole("table");
  await expect(table.getByRole("columnheader")).toHaveText(["Not sent yet", "Barangay"]);
  await expect(table.getByRole("row")).toHaveCount(3);
  const link = panel.getByRole("link", { name: "Open Enterprise Reports" });
  await expect(link).toHaveAttribute("href", "/admin/reports?month=November&year=2026");
  await page.screenshot({ path: testInfo.outputPath("assistant-light.png") });

  // The panel stays open on the next page, and questions now follow its reporting month.
  await link.click();
  await expect(page).toHaveURL(/\/admin\/reports\?month=November&year=2026$/);
  // The URL changes before the lazily loaded page mounts and names itself to the assistant; wait for the page.
  await expect(page.getByRole("heading", { level: 1, name: "Enterprise Reports" })).toBeVisible();
  await expect(panel).toBeVisible();
  await panel.getByRole("textbox", { name: "Ask TANAW Insights" }).fill("Who has sent their report?");
  await panel.getByRole("button", { name: "Send question" }).click();
  await expect(log).toContainText("Every establishment has sent its November 2026 report.");
  expect(asked[1].context).toMatchObject({ page: "reports", month: "2026-11" });

  // Escape closes it and returns focus to the launcher; the conversation is still there when it reopens.
  await panel.getByRole("textbox", { name: "Ask TANAW Insights" }).press("Escape");
  await expect(panel).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Open TANAW Insights" })).toBeFocused();
  await openPanel(page);
  await expect(page.getByRole("log")).toContainText("Every establishment has sent its November 2026 report.");
});

test("retries after a failure, replies in Tagalog and reads well in dark mode and on a phone", async ({ page }, testInfo) => {
  let failNext = true;
  let asked: ApiAssistantQuestion[] = [];
  await configureAdminMapSession(page, {
    theme: "dark",
    viewport: { width: 1440, height: 900 },
    extraRoutes: async (target) => {
      asked = await mockAssistant(target, () => {
        if (failNext) {
          failNext = false;
          return { status: 500, body: { detail: "Internal Server Error" } };
        }
        return { status: 200, body: rankingReply };
      });
    },
  });

  const panel = await openPanel(page);
  await panel.getByRole("radio", { name: "Tagalog" }).click();
  await expect(panel.getByRole("button", { name: "Ilan ang tao sa loob ngayon?" })).toBeVisible();
  await panel.getByRole("textbox", { name: "Ask TANAW Insights" }).fill("Aling lugar ang may pinakamaraming bisita noong Nobyembre?");
  await panel.getByRole("textbox", { name: "Ask TANAW Insights" }).press("Enter");
  const log = panel.getByRole("log");
  await expect(log).toContainText("TANAW Insights could not answer just now.");
  await panel.getByRole("button", { name: "Ask again" }).click();
  await expect(log).toContainText("Ang Pilgrim Church ang may pinakamaraming bisita");
  expect(asked.map((question) => question.language)).toEqual(["tl", "tl"]);
  // Counts are right-aligned; names are not.
  await expect(panel.getByRole("cell", { name: "1,400" })).toHaveCSS("text-align", "right");
  await expect(panel.getByRole("cell", { name: "Pilgrim Church" })).not.toHaveCSS("text-align", "right");
  await expect(panel.locator(".tanaw-insights__answer").last()).toHaveAttribute("lang", "fil");
  await page.screenshot({ path: testInfo.outputPath("assistant-dark.png") });

  // On a phone the panel takes the whole width under the topbar.
  await page.setViewportSize({ width: 390, height: 844 });
  await expect.poll(async () => (await panel.boundingBox())?.width).toBe(390);
  await page.screenshot({ path: testInfo.outputPath("assistant-dark-phone.png") });
});
