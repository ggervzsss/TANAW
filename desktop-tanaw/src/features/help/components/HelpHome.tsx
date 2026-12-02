import { Search, X } from "lucide-react";
import { useId, useLayoutEffect, useMemo, useRef, type ChangeEvent } from "react";
import { useSearchParams } from "react-router-dom";
import { helpArticles } from "../data/articles";
import { helpQuickSearches } from "../data/categories";
import { helpFaqs } from "../data/faqs";
import { HELP_QUESTIONS_TOPIC, groupResultsByCategory, helpCategories, searchHelpArticles, searchHelpFaqs } from "../model/help-articles";
import { HELP_PARAMS, topicFromParam } from "../model/help-navigation";
import { ArticleRows } from "./ArticleRows";
import { CategoryRail } from "./CategoryRail";
import { FaqList } from "./FaqList";
import { SupportBlock } from "./SupportBlock";
import { HelpLanding, QuestionsView, TopicView } from "./TopicView";

type HelpHomeProps = {
  onOpenArticle: (articleId: string) => void;
  onOpenTopic: (category: string) => void;
  onOpenHome: () => void;
  onOpenRequests: () => void;
};

const plural = (count: number, word: string) => `${count} ${word}${count === 1 ? "" : "s"}`;
/** How many common problems a search that finds nothing offers instead. */
const COMMON_PROBLEMS = 5;

/**
 * The Help Center, search first. The title and the search stay at the top of every view, so typing
 * never loses its place; under them is the home (Start here, the topics, the questions asked most),
 * a topic with the other topics beside it, or the search results grouped by topic. Where to get
 * more help closes each view. The search and the topic live in the address (?q= and ?topic=), so
 * coming back from an article returns to the same place.
 */
export function HelpHome({ onOpenArticle, onOpenTopic, onOpenHome, onOpenRequests }: HelpHomeProps) {
  const [params, setParams] = useSearchParams();
  const pageRef = useRef<HTMLDivElement>(null);
  const layoutRef = useRef<HTMLDivElement>(null);
  const firstTopic = useRef(true);
  const searchId = useId();
  const query = params.get(HELP_PARAMS.query) ?? "";
  const categories = useMemo(() => helpCategories(helpArticles, helpFaqs), []);
  const category = topicFromParam(params.get(HELP_PARAMS.topic), categories);
  const trimmed = query.trim();

  const update = (patch: Partial<Record<"q" | "topic", string | null>>) => {
    const next = new URLSearchParams(params);
    next.delete(HELP_PARAMS.article);
    for (const [key, value] of Object.entries(patch)) {
      if (value) next.set(key, value);
      else next.delete(key);
    }
    setParams(next, { replace: true, preventScrollReset: true });
  };

  // A topic opened far down the page starts at its top; the home starts at the search.
  useLayoutEffect(() => {
    if (firstTopic.current) {
      firstTopic.current = false;
      return;
    }
    const target = category ? layoutRef.current : pageRef.current;
    if (target && target.getBoundingClientRect().top < 0) target.scrollIntoView({ block: "start" });
  }, [category]);

  const showRail = !trimmed && category !== null;

  return (
    <div ref={pageRef} className="help-page help-page--home tanaw-enter">
      <header className="help-masthead">
        <div className="help-header">
          <h1 className="help-title">Help Center</h1>
          <p className="help-lede">Guides and answers for running TANAW at your establishment.</p>
        </div>

        <div role="search" className="help-search">
          <div className="help-search-field">
            <Search className="help-search-icon" size={20} aria-hidden="true" />
            <input
              id={searchId}
              value={query}
              onChange={(event: ChangeEvent<HTMLInputElement>) => update({ q: event.target.value, topic: null })}
              onKeyDown={(event) => {
                if (event.key === "Escape" && query) {
                  event.preventDefault();
                  update({ q: null });
                }
              }}
              type="search"
              aria-label="Search help articles"
              aria-describedby={`${searchId}-hint`}
              placeholder={`Search ${plural(helpArticles.length, "guide")} and ${plural(helpFaqs.length, "question")}`}
              autoComplete="off"
              enterKeyHint="search"
              className="help-search-input"
            />
            {query && (
              <button type="button" aria-label="Clear help search" onClick={() => update({ q: null })} className="help-search-clear">
                <X size={18} aria-hidden="true" />
              </button>
            )}
          </div>
          <p id={`${searchId}-hint`} className="sr-only">
            Searches every guide, step and answer. Use the words you see on the screen.
          </p>
          <div className="help-suggest">
            <span className="help-suggest-label" aria-hidden="true">
              Popular:
            </span>
            <ul role="list" aria-label="Popular searches">
              {helpQuickSearches.map((term) => (
                <li key={term}>
                  <button type="button" className="help-suggest-link" aria-pressed={trimmed.toLocaleLowerCase() === term} onClick={() => update({ q: term, topic: null })}>
                    {term}
                  </button>
                </li>
              ))}
            </ul>
          </div>
        </div>
      </header>

      <div ref={layoutRef} className="help-layout" data-rail={showRail || undefined}>
        {showRail && <CategoryRail categories={categories} totalFaqs={helpFaqs.length} current={category} onSelect={onOpenTopic} />}
        <div className="help-main">
          {trimmed ? (
            <SearchResults key="search" query={trimmed} onOpenArticle={onOpenArticle} onClear={() => update({ q: null })} />
          ) : category === HELP_QUESTIONS_TOPIC ? (
            <QuestionsView key="questions" onHome={onOpenHome} onOpenArticle={onOpenArticle} />
          ) : category ? (
            <TopicView key={category} category={category} onHome={onOpenHome} onOpenArticle={onOpenArticle} />
          ) : (
            <HelpLanding key="home" categories={categories} onOpenArticle={onOpenArticle} onOpenTopic={onOpenTopic} />
          )}
          <SupportBlock variant="home" onOpenRequests={onOpenRequests} />
        </div>
      </div>
    </div>
  );
}

function SearchResults({ query, onOpenArticle, onClear }: { query: string; onOpenArticle: (id: string) => void; onClear: () => void }) {
  const articleResults = useMemo(() => searchHelpArticles(helpArticles, query), [query]);
  const groups = useMemo(() => groupResultsByCategory(articleResults), [articleResults]);
  const faqResults = useMemo(() => searchHelpFaqs(helpFaqs, query).map((result) => result.faq), [query]);
  const snippets = Object.fromEntries(articleResults.map((result) => [result.article.id, result.snippet]));
  const total = articleResults.length + faqResults.length;
  const common = total === 0 ? helpArticles.filter((article) => article.commonIssue).slice(0, COMMON_PROBLEMS) : [];

  return (
    <div className="help-view">
      <div className="help-view-header">
        <h2 className="help-view-title">Results for “{query}”</h2>
        {/* With no results the empty state below says so; the line stays for screen readers. */}
        <p className={total === 0 ? "sr-only" : "help-view-description"} role="status">
          {total === 0 ? "No guides or questions match." : `${plural(articleResults.length, "guide")} and ${plural(faqResults.length, "question")} match.`}
        </p>
      </div>
      {total === 0 ? (
        <>
          <div className="help-empty">
            <span className="help-empty-icon" aria-hidden="true">
              <Search size={22} />
            </span>
            <h3 className="help-empty-title">No help articles found</h3>
            <p className="help-empty-text">Try a shorter search, or a word you see on the screen, such as camera, report or password. You can also browse the topics.</p>
            <button type="button" className="help-quiet-button help-empty-action" onClick={onClear}>
              Clear search
            </button>
          </div>
          {common.length > 0 && (
            <section className="help-section" aria-label="Common problems">
              <div className="help-section-header">
                <h3 className="help-section-title">Common problems</h3>
              </div>
              <ArticleRows articles={common} onOpen={onOpenArticle} brief />
            </section>
          )}
        </>
      ) : (
        <>
          {groups.length > 0 && (
            <section className="help-section help-results" aria-label="Matching guides">
              {groups.map((group) => (
                <div key={group.category} className="help-results-group">
                  <div className="help-section-header">
                    <div className="help-section-heading">
                      <h3 className="help-section-title">{group.category}</h3>
                      <span className="help-section-count">{plural(group.results.length, "guide")}</span>
                    </div>
                  </div>
                  <ArticleRows articles={group.results.map((result) => result.article)} onOpen={onOpenArticle} snippets={snippets} query={query} />
                </div>
              ))}
            </section>
          )}
          <FaqList
            key={query}
            title="Questions"
            faqs={faqResults}
            articles={helpArticles}
            onOpenArticle={onOpenArticle}
            query={query}
            headingLevel={3}
            initiallyOpen={faqResults.length <= 3 ? faqResults.map((faq) => faq.id) : []}
          />
        </>
      )}
    </div>
  );
}
