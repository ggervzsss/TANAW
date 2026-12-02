import { ArrowLeft, ArrowRight, ArrowUpRight, BookOpen, ChevronRight } from "lucide-react";
import { useId, type RefObject } from "react";
import { Button } from "../../../ui-kit";
import { helpArticles } from "../data/articles";
import { helpFaqs } from "../data/faqs";
import { helpKindLabel, readingTimeLabel, sectionAnchor, topicNeighbours, type HelpArticle, type HelpDestination } from "../model/help-articles";
import { ArticleBody } from "./ArticleBody";
import { ArticleRows } from "./ArticleRows";
import { Breadcrumb } from "./Breadcrumb";
import { FaqList } from "./FaqList";
import { SupportBlock } from "./SupportBlock";
import { useSectionInView } from "./useSectionInView";

type HelpArticleViewProps = {
  article?: HelpArticle;
  /** The scroll container the article reads in, to follow the section being read. */
  scrollerRef: RefObject<HTMLElement | null>;
  onBack: () => void;
  onOpenTopic: (category: string) => void;
  onOpenArticle: (articleId: string) => void;
  onOpenPage: (destination: HelpDestination) => void;
  onOpenRequests: () => void;
};

/**
 * One article: the trail back, the title with its civic line and a short lead, the steps, then
 * what comes next (its questions, related guides, the guides before and after it in its topic).
 * A long article lists its sections under the title, or beside the text on wide pages, where the
 * section being read is marked as you scroll.
 */
export function HelpArticleView({ article, scrollerRef, onBack, onOpenTopic, onOpenArticle, onOpenPage, onOpenRequests }: HelpArticleViewProps) {
  if (!article) {
    return (
      <div className="help-page help-page--article tanaw-enter">
        <Breadcrumb onHome={onBack} homeLabel="Back to Help Center" />
        <div className="help-empty help-empty--page">
          <span className="help-empty-icon" aria-hidden="true">
            <BookOpen size={22} />
          </span>
          <h1 className="help-empty-title help-empty-title--page">Article not available</h1>
          <p className="help-empty-text">It may have moved. Search the Help Center for the topic instead.</p>
          <Button className="help-empty-action" onClick={onBack}>
            Back to Help Center
          </Button>
        </div>
      </div>
    );
  }

  const related = article.relatedArticleIds.map((id) => helpArticles.find((candidate) => candidate.id === id)).filter((candidate): candidate is HelpArticle => Boolean(candidate));
  const articleFaqs = helpFaqs.filter((faq) => faq.articleId === article.id);
  const { previous, next } = topicNeighbours(helpArticles, article);
  const page = article.page;
  const showSections = article.sections.length > 1;

  return (
    <div className="help-page help-page--article tanaw-enter" key={article.id}>
      <Breadcrumb onHome={onBack} homeLabel="Back to Help Center" category={article.category} title={article.title} onOpenTopic={onOpenTopic} />
      <div className="help-article-layout" data-toc={showSections || undefined}>
        <article className="help-article" aria-labelledby="help-article-title">
          <header className="help-article-header">
            <h1 id="help-article-title" className="help-title help-article-title">
              {article.title}
            </h1>
            <p className="help-lede help-article-lede">{article.summary}</p>
            <div className="help-article-meta">
              <span>
                {helpKindLabel[article.kind]} · {readingTimeLabel(article)}
              </span>
              {page && (
                <button type="button" className="help-page-link" onClick={() => onOpenPage(page.destination)}>
                  {page.label}
                  <ArrowUpRight size={16} aria-hidden="true" />
                </button>
              )}
            </div>
          </header>
          {showSections && <SectionLinks article={article} />}
          <ArticleBody sections={article.sections} />
          <FaqList title="Questions about this" faqs={articleFaqs} articles={helpArticles} onOpenArticle={onOpenArticle} currentArticleId={article.id} />
          {article.supportView && <SupportBlock variant="article" onOpenRequests={onOpenRequests} />}
          {related.length > 0 && (
            <section className="help-section help-related" aria-labelledby="help-related-title">
              <div className="help-section-header">
                <h2 id="help-related-title" className="help-section-title">
                  Related articles
                </h2>
              </div>
              <ArticleRows articles={related} onOpen={onOpenArticle} brief />
            </section>
          )}
          <Pager category={article.category} previous={previous} next={next} onOpenArticle={onOpenArticle} onOpenTopic={onOpenTopic} />
        </article>

        {showSections && <OnThisPage article={article} scrollerRef={scrollerRef} />}
      </div>
    </div>
  );
}

/** The guides before and after this one in its topic, and the way to the whole topic. */
function Pager({ category, previous, next, onOpenArticle, onOpenTopic }: { category: string; previous?: HelpArticle; next?: HelpArticle; onOpenArticle: (id: string) => void; onOpenTopic: (category: string) => void }) {
  return (
    <nav className="help-pager" aria-label={`More in ${category}`}>
      {(previous || next) && (
        <div className="help-pager-links">
          {previous ? (
            <button type="button" className="help-pager-link" onClick={() => onOpenArticle(previous.id)}>
              <span className="help-pager-label">
                <ArrowLeft size={16} aria-hidden="true" />
                Previous
              </span>
              <span className="help-pager-title">{previous.title}</span>
            </button>
          ) : (
            <span />
          )}
          {next && (
            <button type="button" className="help-pager-link help-pager-link--next" onClick={() => onOpenArticle(next.id)}>
              <span className="help-pager-label">
                Next
                <ArrowRight size={16} aria-hidden="true" />
              </span>
              <span className="help-pager-title">{next.title}</span>
            </button>
          )}
        </div>
      )}
      <button type="button" className="help-inline-link help-pager-topic" onClick={() => onOpenTopic(category)}>
        <span>All guides in {category}</span>
        <ChevronRight size={16} aria-hidden="true" />
      </button>
    </nav>
  );
}

/** Scrolls to a section and moves focus to its heading. */
function jumpTo(anchor: string) {
  const section = document.getElementById(`help-${anchor}`);
  if (!section) return false;
  const reduce = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false;
  section.scrollIntoView({ behavior: reduce ? "auto" : "smooth", block: "start" });
  section.querySelector<HTMLElement>(".help-article-heading")?.focus({ preventScroll: true });
  return true;
}

/** The sections, listed under the title where there is no room for them beside the article. */
function SectionLinks({ article }: { article: HelpArticle }) {
  const titleId = useId();
  return (
    <nav className="help-sections-inline" aria-labelledby={titleId}>
      <h2 id={titleId} className="help-sidebar-title">
        On this page
      </h2>
      <ol>
        {article.sections.map((section) => {
          const anchor = sectionAnchor(section.heading);
          return (
            <li key={anchor}>
              <button type="button" onClick={() => jumpTo(anchor)}>
                {section.heading}
              </button>
            </li>
          );
        })}
      </ol>
    </nav>
  );
}

/**
 * "On this page": the article's sections, sticky beside the text on wide pages. The section being
 * read is marked as you scroll (useSectionInView); choosing one scrolls to it and moves focus to
 * its heading.
 */
function OnThisPage({ article, scrollerRef }: { article: HelpArticle; scrollerRef: RefObject<HTMLElement | null> }) {
  const titleId = useId();
  const anchors = article.sections.map((section) => sectionAnchor(section.heading));
  const [current, choose] = useSectionInView(
    anchors.map((anchor) => `help-${anchor}-title`),
    article.id,
    scrollerRef,
  );

  return (
    <nav className="help-toc" aria-labelledby={titleId}>
      <h2 id={titleId} className="help-sidebar-title">
        On this page
      </h2>
      <ol>
        {article.sections.map((section, index) => (
          <li key={anchors[index]}>
            <button
              type="button"
              onClick={() => {
                if (jumpTo(anchors[index])) choose(index);
              }}
              aria-current={current === index ? "location" : undefined}
            >
              {section.heading}
            </button>
          </li>
        ))}
      </ol>
    </nav>
  );
}
