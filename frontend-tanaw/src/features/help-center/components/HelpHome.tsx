import { Search, X } from "lucide-react";
import { useId, useMemo, useRef, type ChangeEvent } from "react";
import { useSearchParams } from "react-router-dom";
import type { UserRole } from "@/shared/types/role.types";
import { PortalPageHeader } from "@/shared/ui-kit";
import type { HelpPortalGuide, HelpSupport } from "../data/support";
import { HELP_QUESTIONS_ANCHOR, HELP_QUESTIONS_TOPIC, helpCategories, searchHelpArticles, searchHelpFaqs, sectionAnchor, type HelpArticle, type HelpFaq } from "../model/helpArticles";
import { ArticleRows } from "./ArticleRows";
import { CategoryRail } from "./CategoryRail";
import { FaqList } from "./FaqList";
import { PortalGuide } from "./PortalGuide";
import { SupportBlock } from "./SupportBlock";
import { QuestionsView, TopicView } from "./TopicView";

type HelpHomeProps = {
  role: UserRole;
  portalName: string;
  articles: HelpArticle[];
  faqs: HelpFaq[];
  support?: HelpSupport;
  guide?: HelpPortalGuide;
  articlePath: (articleId: string) => string;
};

const plural = (count: number, word: string) => `${count} ${word}${count === 1 ? "" : "s"}`;

/**
 * The Help Center home, laid out like documentation: a short header with the search beside the
 * title on wide screens, then two columns: the topics (with the reader's own portal pages under
 * them) and the chosen topic. Where to get more help closes the page. The search and the topic
 * are kept in the address (?q= and ?topic=), so coming back from an article returns to the same
 * place.
 */
export function HelpHome({ role, portalName, articles, faqs, support, guide, articlePath }: HelpHomeProps) {
  const [params, setParams] = useSearchParams();
  const layoutRef = useRef<HTMLDivElement>(null);
  const searchId = useId();
  const query = params.get("q") ?? "";
  const categories = useMemo(() => helpCategories(articles, faqs), [articles, faqs]);
  const topicParam = params.get("topic");
  const category = topicParam === HELP_QUESTIONS_ANCHOR ? HELP_QUESTIONS_TOPIC : (categories.find((candidate) => sectionAnchor(candidate.name) === topicParam)?.name ?? null);
  const trimmed = query.trim();

  const update = (patch: { q?: string | null; topic?: string | null }) => {
    const next = new URLSearchParams(params);
    for (const [key, value] of Object.entries(patch)) {
      if (value) next.set(key, value);
      else next.delete(key);
    }
    setParams(next, { replace: true, preventScrollReset: true });
  };

  const selectCategory = (name: string | null) => {
    update({ q: null, topic: name === HELP_QUESTIONS_TOPIC ? HELP_QUESTIONS_ANCHOR : name ? sectionAnchor(name) : null });
    // Bring the start of the topic into view when the list was used far down a long page.
    const layout = layoutRef.current;
    if (layout && layout.getBoundingClientRect().top < 0) layout.scrollIntoView({ block: "start" });
  };

  return (
    <div className="help-page help-page--home">
      <div className="help-masthead">
        <PortalPageHeader title="Help Center" description={`Guides and answers for the ${portalName}, written for your role.`} className="help-header" />

        <div role="search" className="help-search">
          <label htmlFor={searchId} className="sr-only">
            Search help articles
          </label>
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
              aria-describedby={`${searchId}-hint`}
              placeholder={`Search ${plural(articles.length, "guide")} and ${plural(faqs.length, "question")}`}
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
          {guide && guide.searches.length > 0 && (
            <div className="help-suggest" role="group" aria-label="Try a search">
              <span className="help-suggest-label">Popular:</span>
              <ul role="list">
                {guide.searches.map((suggestion) => (
                  <li key={suggestion}>
                    <button type="button" className="help-suggest-link" aria-pressed={trimmed.toLocaleLowerCase() === suggestion.toLocaleLowerCase()} onClick={() => update({ q: suggestion, topic: null })}>
                      {suggestion}
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      </div>

      <div ref={layoutRef} className="help-layout">
        <aside className="help-sidebar" aria-label="Help topics and your portal">
          <CategoryRail categories={categories} totalArticles={articles.length} totalFaqs={faqs.length} current={trimmed ? null : category} onSelect={selectCategory} />
          {guide && <PortalGuide portalName={portalName} guide={guide} />}
        </aside>
        <div className="help-main">
          {trimmed ? (
            <SearchResults query={trimmed} articles={articles} faqs={faqs} articlePath={articlePath} onClear={() => update({ q: null })} />
          ) : category === HELP_QUESTIONS_TOPIC ? (
            <QuestionsView key="questions" faqs={faqs} articles={articles} articlePath={articlePath} />
          ) : (
            <TopicView key={category ?? "all"} role={role} category={category} categories={categories} articles={articles} faqs={faqs} articlePath={articlePath} onSelectCategory={selectCategory} />
          )}
          {support && <SupportBlock support={support} />}
        </div>
      </div>
    </div>
  );
}

function SearchResults({ query, articles, faqs, articlePath, onClear }: { query: string; articles: HelpArticle[]; faqs: HelpFaq[]; articlePath: (id: string) => string; onClear: () => void }) {
  const titleId = useId();
  const articleResults = useMemo(() => searchHelpArticles(articles, query), [articles, query]);
  const faqResults = useMemo(() => searchHelpFaqs(faqs, query).map((result) => result.faq), [faqs, query]);
  const snippets = Object.fromEntries(articleResults.map((result) => [result.article.id, result.snippet]));
  const total = articleResults.length + faqResults.length;

  return (
    <div className="help-view">
      <div className="help-view-header">
        <h2 id={titleId} className="help-view-title">
          Results for “{query}”
        </h2>
        {/* With no results the empty state below says so; the line stays for screen readers. */}
        <p className={total === 0 ? "sr-only" : "help-view-description"} role="status">
          {total === 0 ? "No guides or questions match." : `${plural(articleResults.length, "guide")} and ${plural(faqResults.length, "question")} match.`}
        </p>
      </div>
      {total === 0 ? (
        <div className="help-empty">
          <span className="help-empty-icon" aria-hidden="true">
            <Search size={22} />
          </span>
          <h3 className="help-empty-title">No help articles found</h3>
          <p className="help-empty-text">Try a shorter search, or a word you see on the screen, such as offline, report or password. You can also browse the topics.</p>
          <button type="button" className="help-quiet-button help-empty-action" onClick={onClear}>
            Clear search
          </button>
        </div>
      ) : (
        <>
          {articleResults.length > 0 && (
            <section className="help-section" aria-label="Matching guides">
              <div className="help-section-header">
                <div className="help-section-heading">
                  <h3 className="help-section-title">Guides</h3>
                  <span className="help-section-count">{plural(articleResults.length, "guide")}</span>
                </div>
              </div>
              <ArticleRows articles={articleResults.map((result) => result.article)} articlePath={articlePath} snippets={snippets} query={query} showCategory columns />
            </section>
          )}
          <FaqList
            key={query}
            title="Questions"
            faqs={faqResults}
            articles={articles}
            articlePath={articlePath}
            query={query}
            headingLevel={3}
            initiallyOpen={faqResults.length <= 3 ? faqResults.map((faq) => faq.id) : []}
          />
        </>
      )}
    </div>
  );
}
