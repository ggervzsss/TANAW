import { describe, expect, it } from "vitest";
import { helpArticles } from "../../../../../src/features/help-center/data/articles";
import { helpFaqs } from "../../../../../src/features/help-center/data/faqs";
import { helpCategoryDescriptions, helpSupport } from "../../../../../src/features/help-center/data/support";
import {
  HELP_CATEGORY_ORDER,
  articlesForRole,
  faqsForRole,
  helpCategories,
  highlightParts,
  readingMinutes,
  searchHelpArticles,
  searchHelpFaqs,
  sectionAnchor,
  startHereArticles,
  stepText,
} from "../../../../../src/features/help-center/model/helpArticles";

const roles = ["admin", "staff", "it"] as const;

describe("Help Center knowledge base", () => {
  it("filters articles by authenticated role", () => {
    expect(articlesForRole(helpArticles, "staff").every((article) => article.roles.includes("staff"))).toBe(true);
    expect(articlesForRole(helpArticles, "staff").some((article) => article.id === "admin-map-navigation")).toBe(false);
    expect(faqsForRole(helpFaqs, "staff").every((faq) => faq.roles.includes("staff"))).toBe(true);
  });

  it("provides recommended and common guidance for every web role", () => {
    for (const role of roles) {
      const articles = articlesForRole(helpArticles, role);
      expect(articles.some((article) => article.recommended)).toBe(true);
      expect(articles.some((article) => article.commonIssue)).toBe(true);
    }
  });

  it("ranks title matches above keyword and body-only matches", () => {
    const results = searchHelpArticles(helpArticles, "system settings");
    expect(results[0]?.article.id).toBe("it-system-settings");
    expect(searchHelpArticles(helpArticles, "Start on it")[0]?.article.id).toBe("it-requests");
  });

  it("searches keywords and article content", () => {
    expect(searchHelpArticles(helpArticles, "barangay").map((result) => result.article.id)).toContain("admin-map-navigation");
    expect(searchHelpArticles(helpArticles, "Remove older activity now").map((result) => result.article.id)).toContain("it-system-settings");
    expect(searchHelpArticles(helpArticles, "date format").map((result) => result.article.id)).toContain("it-system-settings");
  });

  it("describes the redesigned IT screens and not the retired ones", () => {
    const it = articlesForRole(helpArticles, "it");
    const ids = it.map((article) => article.id);
    expect(ids).not.toContain("it-overview");
    expect(ids).toEqual(expect.arrayContaining(["it-requests", "it-enterprises", "it-personnel", "it-system-settings", "it-system-activity"]));
    const text = JSON.stringify([it, faqsForRole(helpFaqs, "it")]);
    for (const retired of ["Work Center", "System Settings", "Technical Issue Notifications", "System Activity", "Overview", "Handled by"]) expect(text).not.toContain(retired);
    for (const screen of ["Requests opens when you sign in", "Start on it", "Manage", "LGU Personnel", "Activity", "Email log", "Settings"]) expect(text).toContain(screen);
  });

  it("only links related articles that the same role can open", () => {
    for (const role of roles) {
      const ids = new Set(articlesForRole(helpArticles, role).map((article) => article.id));
      for (const article of articlesForRole(helpArticles, role)) {
        for (const related of article.relatedArticleIds) expect(ids.has(related), `${article.id} links ${related}`).toBe(true);
      }
    }
  });

  it("returns an empty list when nothing matches", () => {
    expect(searchHelpArticles(helpArticles, "quantum pineapple")).toEqual([]);
    expect(searchHelpFaqs(helpFaqs, "quantum pineapple")).toEqual([]);
  });
});

describe("Help Center content integrity", () => {
  it("gives every article and FAQ a unique id", () => {
    const ids = [...helpArticles.map((article) => article.id), ...helpFaqs.map((faq) => faq.id)];
    expect(new Set(ids).size).toBe(ids.length);
  });

  it("puts every article and FAQ in a known category with a description", () => {
    for (const item of [...helpArticles, ...helpFaqs]) {
      expect(HELP_CATEGORY_ORDER as readonly string[], `${item.id} is in ${item.category}`).toContain(item.category);
      expect(helpCategoryDescriptions[item.category], item.category).toBeTruthy();
    }
  });

  it("gives every article a role, a summary, sections with content and unique headings", () => {
    for (const article of helpArticles) {
      expect(article.roles.length, article.id).toBeGreaterThan(0);
      expect(article.summary.length, article.id).toBeGreaterThan(20);
      expect(article.sections.length, article.id).toBeGreaterThan(0);
      const anchors = article.sections.map((section) => sectionAnchor(section.heading));
      expect(new Set(anchors).size, `${article.id} has repeated section headings`).toBe(anchors.length);
      for (const section of article.sections) {
        const content = [section.paragraphs, section.steps, section.bullets, section.terms, section.callouts].some((part) => part && part.length > 0);
        expect(content, `${article.id} › ${section.heading} is empty`).toBe(true);
        const steps = (section.steps ?? []).map(stepText);
        expect(new Set(steps).size, `${article.id} › ${section.heading} repeats a step`).toBe(steps.length);
      }
    }
  });

  it("links each FAQ to an article every one of its roles can open", () => {
    for (const faq of helpFaqs) {
      expect(faq.roles.length, faq.id).toBeGreaterThan(0);
      expect(faq.answer.length, faq.id).toBeGreaterThan(0);
      expect(faq.question.endsWith("?"), faq.id).toBe(true);
      if (!faq.articleId) continue;
      for (const role of faq.roles) {
        const ids = articlesForRole(helpArticles, role).map((article) => article.id);
        expect(ids, `${faq.id} links ${faq.articleId} for ${role}`).toContain(faq.articleId);
      }
    }
  });

  it("answers at least 12 Admin questions and covers every Admin guide type", () => {
    expect(faqsForRole(helpFaqs, "admin").length).toBeGreaterThanOrEqual(12);
    const admin = articlesForRole(helpArticles, "admin");
    for (const kind of ["guide", "troubleshooting", "explainer"] as const)
      expect(
        admin.some((article) => article.kind === kind),
        kind,
      ).toBe(true);
    for (const category of ["Getting Started", "Dashboard & Map", "Enterprises", "Reports", "Alerts & Requests", "Account & Settings", "Troubleshooting", "Features Explained"]) {
      expect(
        admin.some((article) => article.category === category),
        category,
      ).toBe(true);
    }
  });

  it("names the Admin screens as they are labelled, not retired or invented ones", () => {
    const text = JSON.stringify([articlesForRole(helpArticles, "admin"), faqsForRole(helpFaqs, "admin"), helpSupport.admin]);
    for (const label of [
      "Add a note for IT",
      "Add note",
      "View all requests",
      "View all activity",
      "Enterprise Reports",
      "Registered Enterprises",
      "Use a recovery code instead",
      "Sign out other devices",
      "Forgot password?",
    ]) {
      expect(text).toContain(label);
    }
    for (const stale of ["Send to IT", "Message IT,", "notification bell", "Forgot Password on"]) expect(text).not.toContain(stale);
  });

  it("only sends a role to support pages in its own portal", () => {
    for (const role of roles) {
      for (const link of helpSupport[role].links) expect(link.to.startsWith(`/${role}/`), `${role} → ${link.to}`).toBe(true);
    }
  });
});

describe("Help Center search", () => {
  it("finds articles by words in a step's result, a term and a callout", () => {
    expect(searchHelpArticles(helpArticles, "tanaw-recovery-codes.txt").map((result) => result.article.id)).toContain("account-two-step");
    expect(searchHelpArticles(helpArticles, "Desktop app offline").map((result) => result.article.id)).toContain("admin-place-offline");
    expect(searchHelpArticles(helpArticles, "Never send your password").map((result) => result.article.id)).toContain("account-session-help");
  });

  it("requires every search word and ranks title matches first", () => {
    const results = searchHelpArticles(articlesForRole(helpArticles, "admin"), "camera not counting");
    expect(results[0]?.article.id).toBe("admin-camera-not-counting");
    expect(results.every((result) => result.score > 0)).toBe(true);
  });

  it("returns a snippet that holds the search word, shortened around it", () => {
    const [result] = searchHelpArticles(helpArticles, "tanaw-recovery-codes.txt");
    expect(result?.snippet.toLowerCase()).toContain("tanaw-recovery-codes.txt");
    expect(result?.snippet.length).toBeLessThanOrEqual(175);
  });

  it("searches FAQ questions, answers and keywords, questions first", () => {
    const admin = faqsForRole(helpFaqs, "admin");
    expect(searchHelpFaqs(admin, "notifications")[0]?.faq.id).toBe("faq-admin-notifications");
    expect(searchHelpFaqs(admin, "recovery code").map((result) => result.faq.id)).toContain("faq-lost-phone");
    expect(searchHelpFaqs(admin, "bell").map((result) => result.faq.id)).toContain("faq-admin-notifications");
  });

  it("returns every article and FAQ for an empty search", () => {
    expect(searchHelpArticles(helpArticles, "  ")).toHaveLength(helpArticles.length);
    expect(searchHelpFaqs(helpFaqs, "")).toHaveLength(helpFaqs.length);
  });

  it("marks every match of every search word, ignoring case", () => {
    expect(highlightParts("Camera not counting: the camera stopped", "CAMERA stop")).toEqual([
      { text: "Camera", match: true },
      { text: " not counting: the ", match: false },
      { text: "camera", match: true },
      { text: " ", match: false },
      { text: "stop", match: true },
      { text: "ped", match: false },
    ]);
    expect(highlightParts("Reports", "")).toEqual([{ text: "Reports", match: false }]);
    // A shortened snippet starts with "…"; the marks still line up after it.
    expect(highlightParts("…Updates delayed or Offline)", "offline")).toEqual([
      { text: "…Updates delayed or ", match: false },
      { text: "Offline", match: true },
      { text: ")", match: false },
    ]);
  });
});

describe("Help Center topics", () => {
  it("orders categories as the Help Center does and counts their guides and questions", () => {
    const categories = helpCategories(articlesForRole(helpArticles, "admin"), faqsForRole(helpFaqs, "admin"));
    expect(categories[0]?.name).toBe("Getting Started");
    expect(categories.at(-1)?.name).toBe("Features Explained");
    const troubleshooting = categories.find((category) => category.name === "Troubleshooting");
    expect(troubleshooting?.articleCount).toBe(articlesForRole(helpArticles, "admin").filter((article) => article.category === "Troubleshooting").length);
    expect(troubleshooting?.faqCount).toBeGreaterThan(0);
  });

  it("starts with the recommended guides, then fills up with the rest", () => {
    const admin = articlesForRole(helpArticles, "admin");
    const start = startHereArticles(admin, 4);
    expect(start).toHaveLength(4);
    expect(start.every((article) => article.recommended)).toBe(true);
    expect(startHereArticles(admin.filter((article) => !article.recommended).slice(0, 2), 4)).toHaveLength(2);
  });

  it("makes stable anchors and reading times", () => {
    expect(sectionAnchor("Turn it off, or get new recovery codes")).toBe("turn-it-off-or-get-new-recovery-codes");
    expect(sectionAnchor("Busiest Enterprises rows")).toBe("busiest-enterprises-rows");
    for (const article of helpArticles) expect(readingMinutes(article), article.id).toBeGreaterThanOrEqual(1);
  });
});
