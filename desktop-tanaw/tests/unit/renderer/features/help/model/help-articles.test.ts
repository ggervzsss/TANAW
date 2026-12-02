import { describe, expect, it } from "vitest";
import { findHelpArticle, helpArticleAliases, helpArticles } from "../../../../../../src/features/help/data/articles";
import { helpCategoryDescriptions, helpQuickSearches } from "../../../../../../src/features/help/data/categories";
import { helpFaqs } from "../../../../../../src/features/help/data/faqs";
import {
  HELP_CATEGORY_ORDER,
  articlesByKind,
  faqsByCategory,
  featuredFaqs,
  groupResultsByCategory,
  helpCategories,
  highlightParts,
  readingMinutes,
  searchHelpArticles,
  searchHelpFaqs,
  sectionAnchor,
  sectionText,
  startHereArticles,
  topicNeighbours,
} from "../../../../../../src/features/help/model/help-articles";

const articleText = (id: string) => {
  const article = findHelpArticle(id);
  return article ? [article.title, article.summary, ...article.sections.flatMap((section) => [section.heading, ...sectionText(section)])].join(" ") : "";
};

describe("Enterprise Help Center search", () => {
  it("ranks title matches and searches keywords, steps, terms and callouts", () => {
    expect(searchHelpArticles(helpArticles, "add camera")[0]?.article.id).toBe("add-camera");
    expect(searchHelpArticles(helpArticles, "secure credential store").map((result) => result.article.id)).toContain("add-camera");
    expect(searchHelpArticles(helpArticles, "Fix and send again").map((result) => result.article.id)).toContain("report-not-accepted");
    expect(searchHelpArticles(helpArticles, "camera not counting")[0]?.article.id).toBe("camera-not-counting");
  });

  it("shows the sentence that matched as the snippet", () => {
    const result = searchHelpArticles(helpArticles, "plain box").find((item) => item.article.id === "developer-settings");
    expect(result?.snippet).toContain("plain box");
  });

  it("returns no results for unrelated text", () => {
    expect(searchHelpArticles(helpArticles, "quantum pineapple")).toEqual([]);
    expect(searchHelpFaqs(helpFaqs, "quantum pineapple")).toEqual([]);
  });

  it("finds questions by their words, question matches first", () => {
    expect(searchHelpFaqs(helpFaqs, "due")[0]?.faq.id).toBe("faq-due-date");
    expect(searchHelpFaqs(helpFaqs, "two-step").map((result) => result.faq.id)).toContain("faq-two-step");
  });

  it("answers every popular search", () => {
    for (const term of helpQuickSearches) {
      expect(searchHelpArticles(helpArticles, term).length + searchHelpFaqs(helpFaqs, term).length, term).toBeGreaterThan(0);
    }
  });

  it("groups results by topic, the topic with the best match first, each in rank order", () => {
    const results = searchHelpArticles(helpArticles, "camera");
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

  it("marks the matching letters for highlighting", () => {
    expect(highlightParts("Add a camera", "CAM")).toEqual([
      { text: "Add a ", match: false },
      { text: "cam", match: true },
      { text: "era", match: false },
    ]);
    expect(highlightParts("Add a camera", " ")).toEqual([{ text: "Add a camera", match: false }]);
  });
});

describe("Enterprise Help Center content", () => {
  it("covers the Enterprise Portal in depth", () => {
    expect(helpArticles.length).toBeGreaterThanOrEqual(30);
    expect(helpFaqs.length).toBeGreaterThanOrEqual(20);
  });

  it("gives every article and question its own id, and every link a real target", () => {
    const ids = helpArticles.map((article) => article.id);
    expect(new Set(ids).size).toBe(ids.length);
    expect(new Set(helpFaqs.map((faq) => faq.id)).size).toBe(helpFaqs.length);
    for (const article of helpArticles) {
      for (const related of article.relatedArticleIds) expect(ids, `${article.id} → ${related}`).toContain(related);
      expect(article.relatedArticleIds, article.id).not.toContain(article.id);
    }
    for (const faq of helpFaqs) if (faq.articleId) expect(ids, faq.id).toContain(faq.articleId);
  });

  it("files everything under a known topic, each with a description", () => {
    for (const item of [...helpArticles, ...helpFaqs]) expect(HELP_CATEGORY_ORDER as readonly string[]).toContain(item.category);
    for (const name of HELP_CATEGORY_ORDER) expect(helpCategoryDescriptions[name], name).toBeTruthy();
    expect(helpCategories(helpArticles, helpFaqs).map((category) => category.name)).toEqual([...HELP_CATEGORY_ORDER]);
  });

  it("gives each section of an article its own heading, so its anchor is unique", () => {
    for (const article of helpArticles) {
      const anchors = article.sections.map((section) => sectionAnchor(section.heading));
      expect(new Set(anchors).size, article.id).toBe(anchors.length);
      expect(anchors.every(Boolean), article.id).toBe(true);
    }
  });

  it("leads with the recommended guides and lists the common issues", () => {
    expect(startHereArticles(helpArticles, 4).every((article) => article.recommended)).toBe(true);
    expect(helpArticles.filter((article) => article.commonIssue).length).toBeGreaterThanOrEqual(6);
    expect(readingMinutes(helpArticles[0])).toBeGreaterThanOrEqual(1);
  });

  it("shows the featured questions first and groups every question by topic", () => {
    const home = featuredFaqs(helpFaqs, 6);
    expect(home).toHaveLength(6);
    expect(home.every((faq) => faq.featured)).toBe(true);
    const groups = faqsByCategory(helpFaqs);
    expect(groups.reduce((total, group) => total + group.faqs.length, 0)).toBe(helpFaqs.length);
    expect(groups.map((group) => group.category)).toEqual(HELP_CATEGORY_ORDER.filter((name) => helpFaqs.some((faq) => faq.category === name)));
  });

  it("groups a topic's articles by kind, guides first, and finds the guides either side of one", () => {
    const cameras = helpArticles.filter((article) => article.category === "Camera Setup");
    const groups = articlesByKind(cameras);
    expect(groups[0]?.kind).toBe("guide");
    expect(groups.flatMap((group) => group.articles)).toHaveLength(cameras.length);
    const { previous, next } = topicNeighbours(helpArticles, cameras[1]!);
    expect(previous?.id).toBe(cameras[0]?.id);
    expect(next?.id).toBe(cameras[2]?.id);
    expect(topicNeighbours(helpArticles, cameras[0]!).previous).toBeUndefined();
    expect(topicNeighbours(helpArticles, cameras.at(-1)!).next).toBeUndefined();
  });

  it("opens renamed articles at the guide that replaced them", () => {
    for (const [legacy, current] of Object.entries(helpArticleAliases)) expect(findHelpArticle(legacy)?.id, legacy).toBe(current);
    expect(findHelpArticle("camera-troubleshooting")?.supportView).toBe("tickets");
    expect(findHelpArticle("no-such-article")).toBeUndefined();
    expect(findHelpArticle(null)).toBeUndefined();
  });

  it("states the report rules as the app applies them", () => {
    const reports = ["monthly-report-overview", "report-statuses", "first-day-checklist"].map(articleText).join(" ");
    expect(reports).toContain("10th");
    expect(reports).toContain("unless the City has set a different due day");
    expect(articleText("monthly-report-overview")).toContain("Each month takes one report");
    const everything = [...helpArticles.map((article) => articleText(article.id)), ...helpFaqs.flatMap((faq) => [faq.question, ...faq.answer])].join(" ").toLowerCase();
    expect(everything).not.toContain("return for correction");
    expect(everything).not.toContain("returned for correction");
  });

  it("never offers enterprises two-step verification", () => {
    expect(articleText("sign-in")).toContain("There is no two-step verification code to enter.");
  });
});
