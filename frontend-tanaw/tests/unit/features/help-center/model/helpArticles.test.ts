import { describe, expect, it } from "vitest";
import { helpArticles } from "../../../../../src/features/help-center/data/articles";
import { helpFaqs } from "../../../../../src/features/help-center/data/faqs";
import { categoryDescription, helpCategoryDescriptions, helpPortalGuide, helpSupport } from "../../../../../src/features/help-center/data/support";
import {
  HELP_CATEGORY_ORDER,
  articlesByKind,
  articlesForRole,
  faqsByCategory,
  faqsForRole,
  featuredFaqs,
  groupResultsByCategory,
  helpCategories,
  helpTopicSearch,
  highlightParts,
  readingMinutes,
  searchHelpArticles,
  searchHelpFaqs,
  sectionAnchor,
  startHereArticles,
  stepText,
  topicFromParam,
  topicNeighbours,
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
    expect(ids).toEqual(expect.arrayContaining(["it-requests", "it-enterprises", "it-personnel", "it-system-settings", "it-system-activity", "it-email-log", "it-account-change"]));
    const text = JSON.stringify([it, faqsForRole(helpFaqs, "it")]);
    // "Handled by" is a label on today's request details, so it is no longer on this list.
    for (const retired of ["Work Center", "System Settings", "Technical Issue Notifications", "System Activity", "Overview", "Select Manage", "Sending data chip"]) expect(text).not.toContain(retired);
    for (const screen of ["Requests opens when you sign in", "Start on it", "Register enterprise", "Account Status", "LGU Personnel", "Activity", "Email log", "Settings", "Details and account"])
      expect(text).toContain(screen);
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
      for (const role of item.roles) expect(categoryDescription(item.category, role), `${item.category} for ${role}`).toBeTruthy();
    }
  });

  it("writes topics in sentence case and never mentions retired report returns", () => {
    for (const category of HELP_CATEGORY_ORDER) {
      const words = category.split(" ").slice(1);
      for (const word of words) expect(word === word.toLowerCase() || ["IT", "LGU"].includes(word), category).toBe(true);
    }
    const text = JSON.stringify([helpArticles, helpFaqs]);
    for (const retired of ["Return for correction", "return for correction", "Returned", "Move back to review", "Send to IT"]) expect(text, retired).not.toContain(retired);
  });

  it("gives every role a full guide: enough articles, questions, and each kind of article", () => {
    const minimums = { admin: { articles: 30, faqs: 15 }, it: { articles: 30, faqs: 15 }, staff: { articles: 25, faqs: 15 } } as const;
    for (const role of roles) {
      const articles = articlesForRole(helpArticles, role);
      expect(articles.length, role).toBeGreaterThanOrEqual(minimums[role].articles);
      expect(faqsForRole(helpFaqs, role).length, role).toBeGreaterThanOrEqual(minimums[role].faqs);
      for (const kind of ["guide", "troubleshooting", "explainer"] as const) expect(articles.some((article) => article.kind === kind), `${role} ${kind}`).toBe(true);
      for (const category of ["Getting started", "Account management", "Notifications", "Troubleshooting", "Requests and IT support"]) {
        expect(articles.some((article) => article.category === category), `${role} ${category}`).toBe(true);
      }
    }
    for (const category of ["Dashboard and analytics", "Enterprises", "Camera monitoring", "Report management"])
      expect(articlesForRole(helpArticles, "admin").some((article) => article.category === category), `admin ${category}`).toBe(true);
    for (const category of ["Enterprises", "Camera monitoring", "LGU personnel", "System"])
      expect(articlesForRole(helpArticles, "it").some((article) => article.category === category), `it ${category}`).toBe(true);
    expect(articlesForRole(helpArticles, "staff").some((article) => article.category === "Report management")).toBe(true);
  });

  it("only offers portal pages and searches that belong to the role", () => {
    for (const role of roles) {
      const guide = helpPortalGuide[role];
      expect(guide.pages.length, role).toBeGreaterThan(2);
      for (const page of guide.pages) expect(page.to.startsWith(`/${role}/`), `${role} → ${page.to}`).toBe(true);
      for (const search of guide.searches) expect(searchHelpArticles(articlesForRole(helpArticles, role), search).length, `${role} search ${search}`).toBeGreaterThan(0);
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

  it("links each page an article names to a path inside its role's portal", () => {
    for (const article of helpArticles) {
      if (!article.page) continue;
      expect(article.page.path.startsWith("/"), article.id).toBe(false);
      expect(article.page.label.length, article.id).toBeGreaterThan(3);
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
    for (const stale of ["Send to IT", "Message IT,", "Forgot Password on"]) expect(text).not.toContain(stale);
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

  it("groups results by topic, the topic with the best match first, each in rank order", () => {
    const results = searchHelpArticles(articlesForRole(helpArticles, "admin"), "camera");
    const groups = groupResultsByCategory(results);
    expect(groups[0]?.category).toBe(results[0]?.article.category);
    expect(groups.flatMap((group) => group.results)).toHaveLength(results.length);
    expect(new Set(groups.map((group) => group.category)).size).toBe(groups.length);
    for (const group of groups) {
      expect(group.results.every((result) => result.article.category === group.category)).toBe(true);
      const ranks = group.results.map((result) => results.indexOf(result));
      expect(ranks).toEqual([...ranks].sort((left, right) => left - right));
    }
    const firstRanks = groups.map((group) => results.indexOf(group.results[0]!));
    expect(firstRanks).toEqual([...firstRanks].sort((left, right) => left - right));
    expect(groupResultsByCategory([])).toEqual([]);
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
    expect(categories[0]?.name).toBe("Getting started");
    expect(categories.at(-1)?.name).toBe("Troubleshooting");
    expect(categories.map((category) => category.name)).not.toContain("LGU personnel");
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

  it("groups a topic's articles by kind, guides first", () => {
    const groups = articlesByKind(articlesForRole(helpArticles, "admin").filter((article) => article.category === "Camera monitoring"));
    expect(groups.map((group) => group.kind)).toEqual(["guide", "explainer"]);
    expect(groups.flatMap((group) => group.articles).every((article) => article.category === "Camera monitoring")).toBe(true);
  });

  it("finds the guides before and after an article in its topic", () => {
    const staff = articlesForRole(helpArticles, "staff");
    const topic = staff.filter((article) => article.category === "Report management");
    const { previous, next } = topicNeighbours(staff, topic[1]!);
    expect(previous?.id).toBe(topic[0]?.id);
    expect(next?.id).toBe(topic[2]?.id);
    expect(topicNeighbours(staff, topic[0]!).previous).toBeUndefined();
  });

  it("shows featured questions first and groups every question by topic", () => {
    const admin = faqsForRole(helpFaqs, "admin");
    const featured = featuredFaqs(admin, 8);
    expect(featured).toHaveLength(8);
    expect(featured[0]?.featured).toBe(true);
    const groups = faqsByCategory(admin);
    expect(groups.reduce((total, group) => total + group.faqs.length, 0)).toBe(admin.length);
    expect(groups[0]?.category).toBe("Getting started");
  });

  it("addresses each topic in the address, and reads the address back", () => {
    const categories = helpCategories(articlesForRole(helpArticles, "it"), faqsForRole(helpFaqs, "it"));
    expect(helpTopicSearch("Requests and IT support")).toBe("?topic=requests-and-it-support");
    expect(helpTopicSearch("Frequently asked questions")).toBe("?topic=questions");
    for (const category of categories) expect(topicFromParam(helpTopicSearch(category.name).slice("?topic=".length), categories)).toBe(category.name);
    expect(topicFromParam("questions", categories)).toBe("Frequently asked questions");
    expect(topicFromParam(null, categories)).toBeNull();
    // A topic this role does not have opens the home.
    expect(topicFromParam("dashboard-and-analytics", categories)).toBeNull();
  });

  it("makes stable anchors and reading times", () => {
    expect(sectionAnchor("Turn it off, or get new recovery codes")).toBe("turn-it-off-or-get-new-recovery-codes");
    expect(sectionAnchor("Busiest Enterprises rows")).toBe("busiest-enterprises-rows");
    for (const article of helpArticles) expect(readingMinutes(article), article.id).toBeGreaterThanOrEqual(1);
  });
});
