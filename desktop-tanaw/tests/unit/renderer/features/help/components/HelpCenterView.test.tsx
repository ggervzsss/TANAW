import { renderToStaticMarkup } from "react-dom/server";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it } from "vitest";
import { HelpCenterSkeleton } from "../../../../../../src/features/help/components/HelpCenterSkeleton";
import { HelpCenterView } from "../../../../../../src/features/help/components/HelpCenterView";
import { helpArticles } from "../../../../../../src/features/help/data/articles";

const render = (path: string) =>
  renderToStaticMarkup(
    <MemoryRouter initialEntries={[path]}>
      <HelpCenterView />
    </MemoryRouter>,
  );

describe("HelpCenterView", () => {
  it("opens on the search, the topics, Start here, common issues and the questions", () => {
    const markup = render("/enterprise/help");
    expect(markup).toContain('aria-label="Search help articles"');
    expect(markup).toContain(">Help Center</h1>");
    expect(markup).toContain("All topics");
    expect(markup).toContain(">Start here</h2>");
    expect(markup).toContain(">Common issues</h2>");
    expect(markup).toContain(">Browse by topic</h2>");
    expect(markup).toContain(">Frequently asked questions</h2>");
    expect(markup).toContain("Still stuck?");
    expect(markup).toContain(`${helpArticles.length} guides`);
  });

  it("keeps the search in the address and shows matching guides and questions", () => {
    const markup = render("/enterprise/help?q=due%20date");
    expect(markup).toContain("Results for “due date”");
    expect(markup).toContain('<mark class="help-mark">due</mark>');
    expect(markup).toContain('When is the monthly report <mark class="help-mark">due</mark>?');
    expect(markup).toContain('aria-expanded="true"');
  });

  it("shows one topic with its description when chosen", () => {
    const markup = render("/enterprise/help?topic=camera-setup");
    expect(markup).toContain('aria-current="true"');
    expect(markup).toContain(">Camera Setup</h2>");
    expect(markup).toContain("More in Camera Setup");
    expect(markup).toContain("Questions about Camera Setup");
  });

  it("reads an article with its steps, results, callouts, sections and the way to IT", () => {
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
    expect(markup).toContain("help-start");
  });
});
