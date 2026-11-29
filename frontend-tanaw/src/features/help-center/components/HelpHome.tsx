import { Search, X } from "lucide-react";
import { useId, useMemo, useRef, type ChangeEvent } from "react";
import { useSearchParams } from "react-router-dom";
import { PortalPageHeader } from "@/shared/ui-kit";
import { helpCategoryDescriptions, type HelpSupport } from "../data/support";
import { helpCategories, searchHelpArticles, searchHelpFaqs, sectionAnchor, startHereArticles, type HelpArticle, type HelpCategory, type HelpFaq } from "../model/helpArticles";
import { ArticleRows, StartHere } from "./ArticleRows";
import { CategoryRail } from "./CategoryRail";
import { FaqList } from "./FaqList";
import { CategoryIcon } from "./helpIcons";
import { SupportBlock } from "./SupportBlock";

type HelpHomeProps = {
  portalName: string;
  articles: HelpArticle[];
  faqs: HelpFaq[];
  support?: HelpSupport;
  articlePath: (articleId: string) => string;
};

const plural = (count: number, word: string) => `${count} ${word}${count === 1 ? "" : "s"}`;

/** How many guides a topic shows in All topics before "See all". */
const GROUP_PREVIEW = 4;

/**
 * The Help Center home. The search and the topic are kept in the address (?q= and ?topic=), so
 * coming back from an article returns to the same results.
 */
export function HelpHome({ portalName, articles, faqs, support, articlePath }: HelpHomeProps) {
  const [params, setParams] = useSearchParams();
  const layoutRef = useRef<HTMLDivElement>(null);
  const searchId = useId();
  const query = params.get("q") ?? "";
  const categories = useMemo(() => helpCategories(articles, faqs), [articles, faqs]);
  const category = categories.find((candidate) => sectionAnchor(candidate.name) === params.get("topic"))?.name ?? null;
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
    update({ q: null, topic: name ? sectionAnchor(name) : null });
    // Bring the start of the topic into view when the rail was used far down a long list.
    const layout = layoutRef.current;
    if (layout && layout.getBoundingClientRect().top < 0) layout.scrollIntoView({ block: "start" });
  };

  return (
    <div className="help-page">
      <PortalPageHeader
        title="Help Center"
        description={`Guides, answers and fixes for the ${portalName}: ${plural(articles.length, "guide")} and ${plural(faqs.length, "question")} answered.`}
        className="help-header"
      />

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
            placeholder="Search guides and questions, such as camera offline"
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
        <p id={`${searchId}-hint`} className="help-search-hint">
          Searches every guide, step and answer. Use the words you see on the screen.
        </p>
      </div>

      <div ref={layoutRef} className="help-layout">
        <CategoryRail categories={categories} totalArticles={articles.length} current={trimmed ? null : category} onSelect={selectCategory} />
        <div className="help-main">
          {trimmed ? (
            <SearchResults query={trimmed} articles={articles} faqs={faqs} articlePath={articlePath} onClear={() => update({ q: null })} />
          ) : (
            <TopicView key={category ?? "all"} category={category} categories={categories} articles={articles} faqs={faqs} articlePath={articlePath} onSelectCategory={selectCategory} />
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
              <ArticleRows articles={articleResults.map((result) => result.article)} articlePath={articlePath} snippets={snippets} query={query} showCategory />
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

type TopicViewProps = {
  category: string | null;
  categories: HelpCategory[];
  articles: HelpArticle[];
  faqs: HelpFaq[];
  articlePath: (id: string) => string;
  onSelectCategory: (category: string) => void;
};

function TopicView({ category, categories, articles, faqs, articlePath, onSelectCategory }: TopicViewProps) {
  const startTitleId = useId();
  const listTitleId = useId();
  const topicArticles = category ? articles.filter((article) => article.category === category) : articles;
  const topicFaqs = category ? faqs.filter((faq) => faq.category === category) : faqs;
  // A short topic is its own list; a long one, and All topics, lead with the guides to read first.
  const startCount = category ? (topicArticles.length > 4 ? 3 : 0) : 4;
  const start = startHereArticles(topicArticles, startCount);
  const rest = category ? topicArticles.filter((article) => !start.includes(article)) : topicArticles;

  return (
    <div className="help-view">
      {category && (
        <div className="help-view-header help-view-header--topic">
          <span className="help-view-icon" aria-hidden="true">
            <CategoryIcon category={category} size={24} />
          </span>
          <div>
            <h2 className="help-view-title">{category}</h2>
            {helpCategoryDescriptions[category] && <p className="help-view-description">{helpCategoryDescriptions[category]}</p>}
            <p className="help-view-count">
              {plural(topicArticles.length, "guide")}
              {topicFaqs.length > 0 && ` · ${plural(topicFaqs.length, "question")}`}
            </p>
          </div>
        </div>
      )}

      {start.length > 0 && (
        <section className="help-section" aria-labelledby={startTitleId}>
          <div className="help-section-header">
            <h2 id={startTitleId} className="help-section-title">
              Start here
            </h2>
          </div>
          <StartHere articles={start} articlePath={articlePath} titleId={startTitleId} />
        </section>
      )}

      {category ? (
        rest.length > 0 && (
          <section className="help-section" aria-labelledby={listTitleId}>
            <div className="help-section-header">
              <div className="help-section-heading">
                <h2 id={listTitleId} className="help-section-title">
                  {start.length > 0 ? `More in ${category}` : "Guides"}
                </h2>
                <span className="help-section-count">{plural(rest.length, "guide")}</span>
              </div>
            </div>
            <ArticleRows articles={rest} articlePath={articlePath} />
          </section>
        )
      ) : (
        <section className="help-section" aria-labelledby={listTitleId}>
          <div className="help-section-header">
            <div className="help-section-heading">
              <h2 id={listTitleId} className="help-section-title">
                Browse by topic
              </h2>
              <span className="help-section-count">{plural(articles.length, "guide")}</span>
            </div>
          </div>
          <div className="help-groups">
            {categories
              .filter((item) => item.articleCount > 0)
              .map((item) => (
                <TopicGroup
                  key={item.name}
                  category={item.name}
                  articles={articles.filter((article) => article.category === item.name)}
                  articlePath={articlePath}
                  onSeeAll={() => onSelectCategory(item.name)}
                />
              ))}
          </div>
        </section>
      )}

      <FaqList key={category ?? "all"} title={category ? `Questions about ${category}` : "Frequently asked questions"} faqs={topicFaqs} articles={articles} articlePath={articlePath} />
    </div>
  );
}

function TopicGroup({ category, articles, articlePath, onSeeAll }: { category: string; articles: HelpArticle[]; articlePath: (id: string) => string; onSeeAll: () => void }) {
  const titleId = useId();
  const shown = articles.slice(0, GROUP_PREVIEW);
  return (
    <section className="help-group" aria-labelledby={titleId}>
      <h3 id={titleId} className="help-group-title">
        <span className="help-group-icon" aria-hidden="true">
          <CategoryIcon category={category} size={16} />
        </span>
        {category}
      </h3>
      <ArticleRows articles={shown} articlePath={articlePath} />
      {articles.length > shown.length && (
        <button type="button" className="help-quiet-button help-group-more" onClick={onSeeAll}>
          See all {articles.length} in {category}
        </button>
      )}
    </section>
  );
}
