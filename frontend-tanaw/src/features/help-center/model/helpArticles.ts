import type { UserRole } from "@/shared/types/role.types";

/*
 * The Help Center content model. Articles and FAQs are written per role: each names the roles that
 * may read it, and each role sees only its own. Sections hold the article body in reading order:
 * paragraphs, then numbered steps (each with what you see after it), then bullets, then terms,
 * then quiet callouts.
 */

/** A Tip helps, a Note explains, a Warning protects from a mistake that is hard to undo. */
export type HelpCalloutTone = "tip" | "note" | "warning";
export type HelpCallout = { tone: HelpCalloutTone; text: string };

/** One step of a procedure, and what the reader sees once it is done. */
export type HelpStep = string | { text: string; result?: string };

/** A word as the screens use it, and what it means. */
export type HelpTerm = { term: string; definition: string };

export type HelpArticleSection = {
  heading: string;
  paragraphs?: string[];
  steps?: HelpStep[];
  bullets?: string[];
  terms?: HelpTerm[];
  callouts?: HelpCallout[];
};

/** A guide walks through a task, troubleshooting fixes a problem, an explainer says what something means. */
export type HelpArticleKind = "guide" | "troubleshooting" | "explainer";

export type HelpArticle = {
  id: string;
  title: string;
  summary: string;
  roles: UserRole[];
  category: string;
  keywords: string[];
  sections: HelpArticleSection[];
  relatedArticleIds: string[];
  kind?: HelpArticleKind;
  /** Shown under "Start here" on the Help Center home, most useful first. */
  recommended?: boolean;
  /** Offered when a search finds nothing, as the problems people look up most. */
  commonIssue?: boolean;
  /** The portal page the article is about, linked beside its title. */
  page?: { label: string; path: string };
};

export type HelpFaq = {
  id: string;
  question: string;
  answer: string[];
  roles: UserRole[];
  category: string;
  keywords?: string[];
  /** The article that covers the answer in full. */
  articleId?: string;
  /** Asked most often: shown first on the Help Center home. */
  featured?: boolean;
};

export type HelpSearchResult = { article: HelpArticle; score: number; snippet: string };
export type HelpFaqSearchResult = { faq: HelpFaq; score: number };

/**
 * The order topics appear in, whichever role is reading. Unknown ones follow, A to Z. Each role sees
 * only the topics its own articles and questions fall in.
 */
export const HELP_CATEGORY_ORDER = [
  "Getting started",
  "Account management",
  "Dashboard and analytics",
  "Enterprises",
  "Camera monitoring",
  "Report management",
  "Requests and IT support",
  "LGU personnel",
  "System",
  "Notifications",
  "Troubleshooting",
] as const;

/** The rail's last topic: every question, grouped by topic. Kept in the address as ?topic=questions. */
export const HELP_QUESTIONS_TOPIC = "Frequently asked questions";
export const HELP_QUESTIONS_ANCHOR = "questions";

/** A topic's address on the Help Center home, such as ?topic=troubleshooting or ?topic=questions. */
export function helpTopicSearch(category: string) {
  return `?topic=${category === HELP_QUESTIONS_TOPIC ? HELP_QUESTIONS_ANCHOR : sectionAnchor(category)}`;
}

/** The topic a ?topic= value names among the reader's own, or null for the home. */
export function topicFromParam(param: string | null, categories: readonly { name: string }[]) {
  if (!param) return null;
  if (param === HELP_QUESTIONS_ANCHOR) return HELP_QUESTIONS_TOPIC;
  return categories.find((candidate) => sectionAnchor(candidate.name) === param)?.name ?? null;
}

export const helpKindLabel: Record<HelpArticleKind, string> = {
  guide: "Guide",
  troubleshooting: "Troubleshooting",
  explainer: "Explained",
};

/** How a topic's articles are grouped, in this order, and the heading each group takes. */
export const HELP_KIND_ORDER: readonly HelpArticleKind[] = ["guide", "explainer", "troubleshooting"];
export const helpKindGroupTitle: Record<HelpArticleKind, string> = {
  guide: "Step-by-step guides",
  explainer: "How it works",
  troubleshooting: "Fix a problem",
};

/** A topic's articles in groups by kind (guides, explainers, fixes), each in its written order. */
export function articlesByKind(articles: HelpArticle[]) {
  return HELP_KIND_ORDER.map((kind) => ({ kind, articles: articles.filter((article) => (article.kind ?? "guide") === kind) })).filter((group) => group.articles.length > 0);
}

/** The article before and after this one in its topic, for the links at the foot of an article. */
export function topicNeighbours(articles: HelpArticle[], article: HelpArticle) {
  const topic = articles.filter((candidate) => candidate.category === article.category);
  const index = topic.findIndex((candidate) => candidate.id === article.id);
  return { previous: index > 0 ? topic[index - 1] : undefined, next: index >= 0 ? topic[index + 1] : undefined };
}

/** The questions to show first: those marked featured, then the rest in topic order. */
export function featuredFaqs(faqs: HelpFaq[], limit: number) {
  const ordered = sortByCategory(faqs);
  return [...ordered.filter((faq) => faq.featured), ...ordered.filter((faq) => !faq.featured)].slice(0, limit);
}

/** Questions grouped under their topics, in the Help Center order. */
export function faqsByCategory(faqs: HelpFaq[]) {
  const names = [...new Set(sortByCategory(faqs).map((faq) => faq.category))];
  return names.map((category) => ({ category, faqs: faqs.filter((faq) => faq.category === category) }));
}

function categoryRank(name: string) {
  const index = (HELP_CATEGORY_ORDER as readonly string[]).indexOf(name);
  return index === -1 ? HELP_CATEGORY_ORDER.length : index;
}

function sortByCategory<T extends { category: string }>(items: T[]) {
  return [...items].sort((left, right) => categoryRank(left.category) - categoryRank(right.category) || left.category.localeCompare(right.category));
}

export function articlesForRole(articles: HelpArticle[], role: UserRole) {
  return articles.filter((article) => article.roles.includes(role));
}

export function faqsForRole(faqs: HelpFaq[], role: UserRole) {
  return faqs.filter((faq) => faq.roles.includes(role));
}

export type HelpCategory = { name: string; articleCount: number; faqCount: number };

/** The categories a reader's articles and FAQs fall in, in the Help Center order. */
export function helpCategories(articles: HelpArticle[], faqs: HelpFaq[] = []): HelpCategory[] {
  const names = new Set([...articles.map((article) => article.category), ...faqs.map((faq) => faq.category)]);
  return [...names]
    .sort((left, right) => categoryRank(left) - categoryRank(right) || left.localeCompare(right))
    .map((name) => ({
      name,
      articleCount: articles.filter((article) => article.category === name).length,
      faqCount: faqs.filter((faq) => faq.category === name).length,
    }));
}

/** The guides to read first: those marked recommended, then the rest, in their written order. */
export function startHereArticles(articles: HelpArticle[], limit: number) {
  return [...articles.filter((article) => article.recommended), ...articles.filter((article) => !article.recommended)].slice(0, limit);
}

export function stepText(step: HelpStep) {
  return typeof step === "string" ? step : step.text;
}

export function stepResult(step: HelpStep) {
  return typeof step === "string" ? undefined : step.result;
}

/** Every sentence a section holds, in reading order. */
export function sectionText(section: HelpArticleSection) {
  return [
    ...(section.paragraphs ?? []),
    ...(section.steps ?? []).flatMap((step) => [stepText(step), stepResult(step) ?? ""]),
    ...(section.bullets ?? []),
    ...(section.terms ?? []).flatMap((term) => [term.term, term.definition]),
    ...(section.callouts ?? []).map((callout) => callout.text),
  ].filter(Boolean);
}

/** The heading's anchor on the article page, such as "turn-on-two-step-verification". */
export function sectionAnchor(heading: string) {
  return normalize(heading)
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

const WORDS_PER_MINUTE = 200;

/** Minutes to read an article at an easy pace, at least one. */
export function readingMinutes(article: HelpArticle) {
  const text = [article.summary, ...article.sections.flatMap((section) => [section.heading, ...sectionText(section)])].join(" ");
  const words = text.split(/\s+/).filter(Boolean).length;
  return Math.max(1, Math.round(words / WORDS_PER_MINUTE));
}

export function readingTimeLabel(article: HelpArticle) {
  return `${readingMinutes(article)} min read`;
}

function searchTerms(query: string) {
  return normalize(query).split(/\s+/).filter(Boolean);
}

export function searchHelpArticles(articles: HelpArticle[], query: string): HelpSearchResult[] {
  const terms = searchTerms(query);
  if (terms.length === 0) return articles.map((article) => ({ article, score: 0, snippet: article.summary }));

  return articles
    .map((article) => {
      const fields = {
        title: normalize(article.title),
        keywords: normalize(article.keywords.join(" ")),
        summary: normalize(article.summary),
        category: normalize(article.category),
        body: normalize(article.sections.flatMap((section) => [section.heading, ...sectionText(section)]).join(" ")),
      };
      const score = terms.reduce((total, term) => {
        if (fields.title === term) return total + 140;
        if (fields.title.includes(term)) return total + 100;
        if (fields.keywords.includes(term)) return total + 65;
        if (fields.summary.includes(term)) return total + 35;
        if (fields.category.includes(term)) return total + 20;
        if (fields.body.includes(term)) return total + 10;
        return total;
      }, 0);
      const matchesAllTerms = terms.every((term) => Object.values(fields).some((field) => field.includes(term)));
      return { article, score: matchesAllTerms ? score : 0, snippet: findSnippet(article, terms) };
    })
    .filter((result) => result.score > 0)
    .sort((left, right) => right.score - left.score || left.article.title.localeCompare(right.article.title));
}

/** FAQs whose question, answer or keywords hold every search word; question matches first. */
export function searchHelpFaqs(faqs: HelpFaq[], query: string): HelpFaqSearchResult[] {
  const terms = searchTerms(query);
  if (terms.length === 0) return faqs.map((faq) => ({ faq, score: 0 }));

  return faqs
    .map((faq) => {
      const fields = {
        question: normalize(faq.question),
        keywords: normalize((faq.keywords ?? []).join(" ")),
        answer: normalize(faq.answer.join(" ")),
        category: normalize(faq.category),
      };
      const score = terms.reduce((total, term) => {
        if (fields.question.includes(term)) return total + 100;
        if (fields.keywords.includes(term)) return total + 60;
        if (fields.answer.includes(term)) return total + 20;
        if (fields.category.includes(term)) return total + 10;
        return total;
      }, 0);
      const matchesAllTerms = terms.every((term) => Object.values(fields).some((field) => field.includes(term)));
      return { faq, score: matchesAllTerms ? score : 0 };
    })
    .filter((result) => result.score > 0)
    .sort((left, right) => right.score - left.score || left.faq.question.localeCompare(right.faq.question));
}

export type HelpResultGroup = { category: string; results: HelpSearchResult[] };

/**
 * Search results gathered under their topics. The topic holding the best match comes first, the
 * rest follow in order of their own best match, and each keeps its results in rank order.
 */
export function groupResultsByCategory(results: HelpSearchResult[]): HelpResultGroup[] {
  const groups = new Map<string, HelpSearchResult[]>();
  for (const result of results) {
    const group = groups.get(result.article.category);
    if (group) group.push(result);
    else groups.set(result.article.category, [result]);
  }
  return [...groups].map(([category, grouped]) => ({ category, results: grouped }));
}

const SNIPPET_LENGTH = 170;

/** The first sentence that holds a search word, cut down around the word when it is long. */
function findSnippet(article: HelpArticle, terms: string[]) {
  const candidates = [article.summary, ...article.sections.flatMap((section) => sectionText(section))];
  for (const candidate of candidates) {
    const text = normalize(candidate);
    const index = terms.map((term) => text.indexOf(term)).find((position) => position >= 0);
    if (index === undefined) continue;
    if (candidate.length <= SNIPPET_LENGTH) return candidate;
    const start = Math.max(0, Math.min(index - 50, candidate.length - SNIPPET_LENGTH));
    const head = start > 0 ? candidate.indexOf(" ", start) + 1 || start : 0;
    const end = Math.min(candidate.length, head + SNIPPET_LENGTH);
    const tail = end < candidate.length ? candidate.lastIndexOf(" ", end) : end;
    return `${head > 0 ? "…" : ""}${candidate.slice(head, tail > head ? tail : end).trim()}${end < candidate.length ? "…" : ""}`;
  }
  return article.summary;
}

export type HighlightPart = { text: string; match: boolean };

/** Splits text into the parts that match a search word and the parts between, for highlighting. */
export function highlightParts(text: string, query: string): HighlightPart[] {
  // Plain lower case keeps every character in place (unlike NFKD, which turns "…" into "..."), so
  // the marks line up with the text shown.
  const terms = [...new Set(query.toLocaleLowerCase().split(/\s+/).filter(Boolean))].sort((left, right) => right.length - left.length);
  if (terms.length === 0 || !text) return [{ text, match: false }];
  const lower = text.toLocaleLowerCase();
  if (lower.length !== text.length) return [{ text, match: false }];
  const marks = new Array<boolean>(text.length).fill(false);
  for (const term of terms) {
    let from = lower.indexOf(term);
    while (from !== -1) {
      marks.fill(true, from, from + term.length);
      from = lower.indexOf(term, from + term.length);
    }
  }
  const parts: HighlightPart[] = [];
  for (let index = 0; index < text.length; index += 1) {
    const last = parts[parts.length - 1];
    if (last && last.match === marks[index]) last.text += text[index];
    else parts.push({ text: text[index], match: marks[index] });
  }
  return parts;
}

function normalize(value: string) {
  return value.toLocaleLowerCase().normalize("NFKD");
}
