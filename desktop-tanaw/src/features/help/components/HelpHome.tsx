import { ChevronRight, Search, X } from "lucide-react";
import { useId, useMemo, useRef, type ChangeEvent } from "react";
import { useSearchParams } from "react-router-dom";
import { helpArticles } from "../data/articles";
import { helpCategoryDescriptions, helpQuickSearches } from "../data/categories";
import { helpFaqs } from "../data/faqs";
import { helpCategories, searchHelpArticles, searchHelpFaqs, sectionAnchor, startHereArticles, type HelpArticle, type HelpCategory } from "../model/help-articles";
import { HELP_PARAMS } from "../model/help-navigation";
import { ArticleRows, StartHere } from "./ArticleRows";
import { CategoryRail } from "./CategoryRail";
import { FaqList } from "./FaqList";
import { SupportBlock } from "./SupportBlock";

type HelpHomeProps = {
  onOpenArticle: (articleId: string) => void;
  onOpenRequests: () => void;
};

const plural = (count: number, word: string) => `${count} ${word}${count === 1 ? "" : "s"}`;

/** How many guides a topic shows under Browse by topic before "See all". */
const GROUP_PREVIEW = 4;

/**
 * The Help Center home, laid out like documentation: a short header with the search beside the
 * title on wide pages, then two columns: the topics, and the chosen topic or the search results.
 * Where to get more help closes the page. The search and the topic live in the address (?q= and
 * ?topic=), so coming back from an article returns to the same results.
 */
export function HelpHome({ onOpenArticle, onOpenRequests }: HelpHomeProps) {
  const [params, setParams] = useSearchParams();
  const layoutRef = useRef<HTMLDivElement>(null);
  const searchId = useId();
  const query = params.get(HELP_PARAMS.query) ?? "";
  const categories = useMemo(() => helpCategories(helpArticles, helpFaqs), []);
  const category = categories.find((candidate) => sectionAnchor(candidate.name) === params.get(HELP_PARAMS.topic))?.name ?? null;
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

  const selectCategory = (name: string | null) => {
    update({ q: null, topic: name ? sectionAnchor(name) : null });
    // Bring the start of the topic into view when the topics were used far down the page.
    const layout = layoutRef.current;
    if (layout && layout.getBoundingClientRect().top < 0) layout.scrollIntoView({ block: "start" });
  };

  return (
    <div className="help-page help-page--home tanaw-enter">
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

      <div ref={layoutRef} className="help-layout">
        <CategoryRail categories={categories} totalArticles={helpArticles.length} current={trimmed ? null : category} onSelect={selectCategory} />
        <div className="help-main">
          {trimmed ? (
            <SearchResults key="search" query={trimmed} onOpenArticle={onOpenArticle} onClear={() => update({ q: null })} />
          ) : (
            <TopicView key={category ?? "all"} category={category} categories={categories} onOpenArticle={onOpenArticle} onSelectCategory={selectCategory} />
          )}
          <SupportBlock variant="home" onOpenRequests={onOpenRequests} />
        </div>
      </div>
    </div>
  );
}

function SearchResults({ query, onOpenArticle, onClear }: { query: string; onOpenArticle: (id: string) => void; onClear: () => void }) {
  const articleResults = useMemo(() => searchHelpArticles(helpArticles, query), [query]);
  const faqResults = useMemo(() => searchHelpFaqs(helpFaqs, query).map((result) => result.faq), [query]);
  const snippets = Object.fromEntries(articleResults.map((result) => [result.article.id, result.snippet]));
  const total = articleResults.length + faqResults.length;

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
              <ArticleRows articles={articleResults.map((result) => result.article)} onOpen={onOpenArticle} snippets={snippets} query={query} showCategory columns />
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

type TopicViewProps = {
  category: string | null;
  categories: HelpCategory[];
  onOpenArticle: (id: string) => void;
  onSelectCategory: (category: string) => void;
};

function TopicView({ category, categories, onOpenArticle, onSelectCategory }: TopicViewProps) {
  const startTitleId = useId();
  const issuesTitleId = useId();
  const listTitleId = useId();
  const topicArticles = category ? helpArticles.filter((article) => article.category === category) : helpArticles;
  const topicFaqs = category ? helpFaqs.filter((faq) => faq.category === category) : helpFaqs;
  // A short topic is its own list; a long one, and All topics, lead with the guides to read first,
  // in an even number so they fill the two columns they sit in.
  const startCount = !category ? 4 : topicArticles.length >= 7 ? 4 : topicArticles.length > 4 ? 2 : 0;
  const start = startHereArticles(topicArticles, startCount);
  const rest = category ? topicArticles.filter((article) => !start.includes(article)) : topicArticles;
  const commonIssues = category ? [] : helpArticles.filter((article) => article.commonIssue);

  return (
    <div className="help-view">
      {category && (
        <div className="help-view-header">
          <h2 className="help-view-title">{category}</h2>
          {helpCategoryDescriptions[category] && <p className="help-view-description">{helpCategoryDescriptions[category]}</p>}
          <p className="help-view-count">
            {plural(topicArticles.length, "guide")}
            {topicFaqs.length > 0 && ` · ${plural(topicFaqs.length, "question")}`}
          </p>
        </div>
      )}

      {start.length > 0 && (
        <section className="help-section" aria-labelledby={startTitleId}>
          <div className="help-section-header">
            <h2 id={startTitleId} className="help-section-title">
              Start here
            </h2>
          </div>
          <StartHere articles={start} onOpen={onOpenArticle} titleId={startTitleId} />
        </section>
      )}

      {commonIssues.length > 0 && (
        <section className="help-section" aria-labelledby={issuesTitleId}>
          <div className="help-section-header">
            <h2 id={issuesTitleId} className="help-section-title">
              Common issues
            </h2>
          </div>
          <ArticleRows articles={commonIssues} onOpen={onOpenArticle} columns brief />
        </section>
      )}

      {category ? (
        rest.length > 0 && (
          <section className="help-section" aria-labelledby={listTitleId}>
            <div className="help-section-header">
              <h2 id={listTitleId} className="help-section-title">
                {start.length > 0 ? `More in ${category}` : "Guides"}
              </h2>
            </div>
            <ArticleRows articles={rest} onOpen={onOpenArticle} columns />
          </section>
        )
      ) : (
        <section className="help-section" aria-labelledby={listTitleId}>
          <div className="help-section-header">
            <h2 id={listTitleId} className="help-section-title">
              Browse by topic
            </h2>
          </div>
          <div className="help-groups">
            {categories
              .filter((item) => item.articleCount > 0)
              .map((item) => (
                <TopicGroup
                  key={item.name}
                  category={item.name}
                  articles={helpArticles.filter((article) => article.category === item.name)}
                  onOpenArticle={onOpenArticle}
                  onSeeAll={() => onSelectCategory(item.name)}
                />
              ))}
          </div>
        </section>
      )}

      <FaqList key={category ?? "all"} title={category ? `Questions about ${category}` : "Frequently asked questions"} faqs={topicFaqs} articles={helpArticles} onOpenArticle={onOpenArticle} />
    </div>
  );
}

/** One topic under Browse by topic: its name, its first guides as plain links, and See all. */
function TopicGroup({ category, articles, onOpenArticle, onSeeAll }: { category: string; articles: HelpArticle[]; onOpenArticle: (id: string) => void; onSeeAll: () => void }) {
  const titleId = useId();
  const shown = articles.slice(0, GROUP_PREVIEW);
  return (
    <section className="help-group" aria-labelledby={titleId}>
      <h3 id={titleId} className="help-group-title">
        {category}
      </h3>
      <ul className="help-group-list" role="list">
        {shown.map((article) => (
          <li key={article.id}>
            <button type="button" className="help-group-item" onClick={() => onOpenArticle(article.id)}>
              {article.title}
            </button>
          </li>
        ))}
      </ul>
      {articles.length > shown.length && (
        <button type="button" className="help-quiet-button help-more" onClick={onSeeAll}>
          See all {articles.length}
          <span className="sr-only"> in {category}</span>
          <ChevronRight size={16} aria-hidden="true" />
        </button>
      )}
    </section>
  );
}
