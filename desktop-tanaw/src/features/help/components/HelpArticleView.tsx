import { ArrowUpRight, BookOpen, ChevronRight } from "lucide-react";
import { useEffect, useId, useState, type RefObject } from "react";
import { Button } from "../../../ui-kit";
import { helpArticles } from "../data/articles";
import { helpFaqs } from "../data/faqs";
import { helpKindLabel, readingTimeLabel, sectionAnchor, type HelpArticle, type HelpDestination } from "../model/help-articles";
import { ArticleBody } from "./ArticleBody";
import { ArticleRows } from "./ArticleRows";
import { FaqList } from "./FaqList";
import { SupportBlock } from "./SupportBlock";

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
 * One article: the path back, the title with its civic line and the page it is about, then the
 * body at a comfortable measure. Wide pages list the topic's other guides on the left and the
 * article's sections on the right.
 */
export function HelpArticleView({ article, scrollerRef, onBack, onOpenTopic, onOpenArticle, onOpenPage, onOpenRequests }: HelpArticleViewProps) {
  if (!article) {
    return (
      <div className="help-page help-page--article tanaw-enter">
        <Breadcrumb onBack={onBack} />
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
  const topicArticles = helpArticles.filter((candidate) => candidate.category === article.category);
  const page = article.page;

  return (
    <div className="help-page help-page--article tanaw-enter" key={article.id}>
      <Breadcrumb onBack={onBack} category={article.category} title={article.title} onOpenTopic={onOpenTopic} />
      <div className="help-article-layout" data-toc={article.sections.length > 1 || undefined}>
        <nav className="help-article-topic" aria-label={`More in ${article.category}`}>
          <h2 className="help-sidebar-title">More in {article.category}</h2>
          <ArticleRows articles={topicArticles} onOpen={onOpenArticle} currentId={article.id} compact />
        </nav>

        <article className="help-article" aria-labelledby="help-article-title">
          <header className="help-article-header">
            <p className="help-kicker">{helpKindLabel[article.kind]}</p>
            <h1 id="help-article-title" className="help-title help-article-title">
              {article.title}
            </h1>
            <p className="help-lede help-article-lede">{article.summary}</p>
            <div className="help-article-meta">
              <span>
                {article.category} · {readingTimeLabel(article)}
              </span>
              {page && (
                <button type="button" className="help-page-link" onClick={() => onOpenPage(page.destination)}>
                  {page.label}
                  <ArrowUpRight size={16} aria-hidden="true" />
                </button>
              )}
            </div>
          </header>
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
              <ArticleRows articles={related} onOpen={onOpenArticle} />
            </section>
          )}
        </article>

        {article.sections.length > 1 && <OnThisPage article={article} scrollerRef={scrollerRef} />}
      </div>
    </div>
  );
}

function Breadcrumb({ onBack, category, title, onOpenTopic }: { onBack: () => void; category?: string; title?: string; onOpenTopic?: (category: string) => void }) {
  return (
    <nav aria-label="Breadcrumb" className="help-crumbs">
      <ol>
        <li>
          <button type="button" onClick={onBack} aria-label="Back to Help Center">
            Help Center
          </button>
        </li>
        {category && onOpenTopic && (
          <li>
            <ChevronRight size={14} aria-hidden="true" />
            <button type="button" onClick={() => onOpenTopic(category)}>
              {category}
            </button>
          </li>
        )}
        {title && (
          <li className="help-crumbs-current">
            <ChevronRight size={14} aria-hidden="true" />
            <span aria-current="page">{title}</span>
          </li>
        )}
      </ol>
    </nav>
  );
}

/**
 * "On this page": the article's sections, sticky beside the text on wide pages. The section being
 * read is marked as you scroll; choosing one scrolls to it and moves focus to its heading.
 */
function OnThisPage({ article, scrollerRef }: { article: HelpArticle; scrollerRef: RefObject<HTMLElement | null> }) {
  const titleId = useId();
  const anchors = article.sections.map((section) => sectionAnchor(section.heading));
  const [current, setCurrent] = useState(anchors[0]);

  useEffect(() => {
    const sections = anchors.map((anchor) => document.getElementById(`help-${anchor}`)).filter((element): element is HTMLElement => Boolean(element));
    if (sections.length === 0 || typeof IntersectionObserver === "undefined") return undefined;
    const visible = new Map<string, boolean>();
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) visible.set((entry.target as HTMLElement).dataset.helpSection ?? "", entry.isIntersecting);
        const first = anchors.find((anchor) => visible.get(anchor));
        if (first) setCurrent(first);
      },
      { root: scrollerRef.current, rootMargin: "-10% 0px -60% 0px" },
    );
    for (const section of sections) observer.observe(section);
    return () => observer.disconnect();
    // The anchors only change with the article, which remounts this view.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [article.id]);

  const jump = (anchor: string) => {
    const section = document.getElementById(`help-${anchor}`);
    if (!section) return;
    const reduce = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false;
    section.scrollIntoView({ behavior: reduce ? "auto" : "smooth", block: "start" });
    section.querySelector<HTMLElement>(".help-article-heading")?.focus({ preventScroll: true });
    setCurrent(anchor);
  };

  return (
    <nav className="help-toc" aria-labelledby={titleId}>
      <h2 id={titleId} className="help-sidebar-title">
        On this page
      </h2>
      <ol>
        {article.sections.map((section, index) => (
          <li key={anchors[index]}>
            <button type="button" onClick={() => jump(anchors[index])} aria-current={current === anchors[index] ? "location" : undefined}>
              {section.heading}
            </button>
          </li>
        ))}
      </ol>
    </nav>
  );
}
