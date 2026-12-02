import { renderToStaticMarkup } from "react-dom/server";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it } from "vitest";
import { HelpCenterSkeleton } from "../../../../../../src/features/help/components/HelpCenterSkeleton";
import { HelpCenterView } from "../../../../../../src/features/help/components/HelpCenterView";
import { helpArticles } from "../../../../../../src/features/help/data/articles";
import { helpCategoryDescriptions } from "../../../../../../src/features/help/data/categories";
import { helpFaqs } from "../../../../../../src/features/help/data/faqs";

const render = (path: string) =>
  renderToStaticMarkup(
    <MemoryRouter initialEntries={[path]}>
      <HelpCenterView />
    </MemoryRouter>,
  );

const count = (markup: string, text: string) => markup.split(text).length - 1;

describe("HelpCenterView", () => {
  it("opens on the search, Start here, every topic once and the questions asked most", () => {
    const markup = render("/enterprise/help");
    expect(markup).toContain('aria-label="Search help articles"');
    expect(markup).toContain(">Help Center</h1>");
    expect(markup).toContain(">Start here</h2>");
    expect(markup).toContain(">Browse by topic</h2>");
    expect(markup).toContain(">Frequently asked questions</h2>");
    expect(markup).toContain(`All ${helpFaqs.length} questions`);
    expect(markup).toContain("Still stuck?");
    expect(markup).toContain(`${helpArticles.length} guides`);
    // Each topic is one entry with its line; no rail, and no article lists repeated per topic.
    expect(count(markup, 'class="help-index-item"')).toBe(Object.keys(helpCategoryDescriptions).length);
    expect(markup).toContain(helpCategoryDescriptions["Camera Setup"]);
    expect(markup).not.toContain(">Topics</h2>");
    expect(markup).not.toContain("help-start");
    expect(markup).not.toContain("min read");
  });

  it("keeps the search in the address and shows matching guides by topic, and questions", () => {
    const markup = render("/enterprise/help?q=due%20date");
    expect(markup).toContain("Results for “due date”");
    expect(markup).toContain('aria-label="Matching guides"');
    expect(markup).toContain('<h3 class="help-section-title">Reports</h3>');
    expect(markup).toContain('<mark class="help-mark">due</mark>');
    expect(markup).toContain('When is the monthly report <mark class="help-mark">due</mark>?');
    expect(markup).toContain('aria-expanded="true"');
  });

  it("offers the common problems when a search finds nothing", () => {
    const markup = render("/enterprise/help?q=quantum%20pineapple");
    expect(markup).toContain("No help articles found");
    expect(markup).toContain('aria-label="Common problems"');
  });

  it("shows one topic with its trail, description, guides by kind and the other topics", () => {
    const markup = render("/enterprise/help?topic=camera-setup");
    expect(markup).toContain('aria-label="Breadcrumb"');
    expect(markup).toContain('aria-current="page" class="help-topic"');
    expect(markup).toContain(">Camera Setup</h2>");
    expect(markup).toContain(helpCategoryDescriptions["Camera Setup"]);
    expect(markup).toContain(">Step-by-step guides</h3>");
    expect(markup).toContain("Questions about Camera Setup");
  });

  it("lists every question by topic", () => {
    const markup = render("/enterprise/help?topic=questions");
    expect(markup).toContain(">Frequently asked questions</h2>");
    expect(count(markup, "data-faq-question")).toBe(helpFaqs.length);
  });

  it("reads an article with its steps, results, callouts, sections, what comes next and the way to IT", () => {
    const markup = render("/enterprise/help?article=camera-not-connecting");
    expect(markup).toContain('id="help-article-title"');
    expect(markup).toContain("A camera will not connect");
    expect(markup).toContain('class="help-steps"');
    expect(markup).toContain("You&#x27;ll see: ");
    expect(markup).toContain('role="note"');
    expect(markup).toContain(">On this page</h2>");
    expect(markup).toContain("Open Camera Setup");
    expect(markup).toContain("Still need help?");
    expect(markup).toContain("Open Requests");
    expect(markup).toContain("Related articles");
    expect(markup).toContain('aria-label="More in Troubleshooting"');
    expect(markup).toContain("All guides in Troubleshooting");
    expect(markup).toContain('aria-label="Back to Help Center"');
  });

  it("opens an old article link at the guide that replaced it, and says when one is gone", () => {
    expect(render("/enterprise/help?article=camera-troubleshooting")).toContain("A camera will not connect");
    const missing = render("/enterprise/help?article=gone");
    expect(missing).toContain("Article not available");
    expect(missing).toContain("Back to Help Center");
  });

  it("outlines the home while its code loads", () => {
    const markup = renderToStaticMarkup(<HelpCenterSkeleton />);
    expect(markup).toContain('aria-label="Loading Help Center"');
    expect(markup).toContain('aria-busy="true"');
    expect(markup).toContain("help-index");
  });
});
