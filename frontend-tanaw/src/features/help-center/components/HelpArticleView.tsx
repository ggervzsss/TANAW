import { ArrowLeft, ArrowRight, BookOpen, ChevronRight, Printer } from "lucide-react";
import { useEffect, useId, type MouseEvent } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { Button } from "@/shared/ui-kit";
import type { HelpSupport } from "../data/support";
import { helpKindLabel, helpTopicSearch, readingTimeLabel, sectionAnchor, topicNeighbours, type HelpArticle, type HelpFaq } from "../model/helpArticles";
import { ArticleBody } from "./ArticleBody";
import { ArticleRows } from "./ArticleRows";
import { Breadcrumb } from "./Breadcrumb";
import { FaqList } from "./FaqList";
import { SupportBlock } from "./SupportBlock";
import { useSectionInView } from "./useSectionInView";

type HelpArticleViewProps = {
  article?: HelpArticle;
  roleArticles: HelpArticle[];
  faqs: HelpFaq[];
  support?: HelpSupport;
  basePath: string;
  portalRoot: string;
  articlePath: (articleId: string) => string;
};

/**
 * One article: the trail back, the title and a short lead, the steps, then what comes next (its
 * questions, related guides, the guides before and after it in its topic, and where to get more
 * help). A long article lists its sections under the title, or beside the text on wide screens,
 * where the section being read is marked as you scroll.
 */
export function HelpArticleView({ article, roleArticles, faqs, support, basePath, portalRoot, articlePath }: HelpArticleViewProps) {
  const navigate = useNavigate();
  const { pathname } = useLocation();

  if (!article) {
    return (
      <div className="help-page help-page--article">
        <Breadcrumb basePath={basePath} />
        <div className="help-empty help-empty--page">
          <span className="help-empty-icon" aria-hidden="true">
            <BookOpen size={22} />
          </span>
          <h1 className="help-empty-title help-empty-title--page">Article not available</h1>
          <p className="help-empty-text">This article is not available for your account. Return to the Help Center to browse guidance for your role.</p>
          <Button className="help-empty-action" onClick={() => navigate(basePath)}>
            Back to Help Center
          </Button>
        </div>
      </div>
    );
  }

  const related = article.relatedArticleIds.map((id) => roleArticles.find((candidate) => candidate.id === id)).filter((candidate): candidate is HelpArticle => Boolean(candidate));
  const articleFaqs = faqs.filter((faq) => faq.articleId === article.id);
  const { previous, next } = topicNeighbours(roleArticles, article);
  const showSections = article.sections.length > 1;
  const topicPath = `${basePath}${helpTopicSearch(article.category)}`;

  return (
    <div className="help-page help-page--article">
      <Breadcrumb basePath={basePath} category={article.category} title={article.title} />
      <div className="help-article-layout" data-sections={showSections || undefined}>
        <article className="help-article" aria-labelledby="help-article-title">
          <header className="help-article-header">
            <h1 id="help-article-title" className="tanaw-page-title help-article-title">
              {article.title}
            </h1>
            <span className="tanaw-civic-line mt-3" aria-hidden="true" />
            <p className="help-article-lede">{article.summary}</p>
            <div className="help-article-meta">
              <span>
                {article.kind && `${helpKindLabel[article.kind]} · `}
                {readingTimeLabel(article)}
              </span>
              {article.page && (
                // Settings pages come back here with their Back button.
                <Link to={`${portalRoot}/${article.page.path}`} state={{ returnTo: pathname }} className="help-inline-link">
                  {article.page.label}
                  <ChevronRight size={16} aria-hidden="true" />
                </Link>
              )}
              <button type="button" className="help-quiet-button help-print" onClick={() => window.print()}>
                <Printer size={16} aria-hidden="true" />
                Print
              </button>
            </div>
          </header>
          {showSections && <SectionLinks article={article} />}
          <ArticleBody sections={article.sections} />
          <FaqList title="Questions about this" faqs={articleFaqs} articles={roleArticles} articlePath={articlePath} currentArticleId={article.id} />
          {related.length > 0 && (
            <section className="help-section help-related" aria-labelledby="help-related-title">
              <div className="help-section-header">
                <h2 id="help-related-title" className="help-section-title">
                  Related guides
                </h2>
              </div>
              <ArticleRows articles={related} articlePath={articlePath} columns compact />
            </section>
          )}
          <Pager category={article.category} topicPath={topicPath} previous={previous} next={next} articlePath={articlePath} />
          {support && <SupportBlock support={support} />}
        </article>
        {showSections && <OnThisPage article={article} />}
      </div>
    </div>
  );
}

/** The guides before and after this one in its topic, and the way back to the whole topic. */
function Pager({ category, topicPath, previous, next, articlePath }: { category: string; topicPath: string; previous?: HelpArticle; next?: HelpArticle; articlePath: (id: string) => string }) {
  return (
    <nav className="help-pager" aria-label={`More in ${category}`}>
      {(previous || next) && (
        <div className="help-pager-links">
          {previous ? (
            <Link to={articlePath(previous.id)} className="help-pager-link" rel="prev">
              <span className="help-pager-label">
                <ArrowLeft size={16} aria-hidden="true" />
                Previous
              </span>
              <span className="help-pager-title">{previous.title}</span>
            </Link>
          ) : (
            <span />
          )}
          {next && (
            <Link to={articlePath(next.id)} className="help-pager-link help-pager-link--next" rel="next">
              <span className="help-pager-label">
                Next
                <ArrowRight size={16} aria-hidden="true" />
              </span>
              <span className="help-pager-title">{next.title}</span>
            </Link>
          )}
        </div>
      )}
      <Link to={topicPath} className="help-inline-link help-pager-topic">
        All guides in {category}
        <ChevronRight size={16} aria-hidden="true" />
      </Link>
    </nav>
  );
}

/** Scrolls to a section, moves focus to its heading and keeps the address in step. */
function jumpTo(event: MouseEvent<HTMLAnchorElement>, anchor: string) {
  const section = document.getElementById(anchor);
  if (!section) return false;
  event.preventDefault();
  const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  section.scrollIntoView({ behavior: reduce ? "auto" : "smooth", block: "start" });
  section.querySelector<HTMLElement>(".help-article-heading")?.focus({ preventScroll: true });
  window.history.replaceState(window.history.state, "", `#${anchor}`);
  return true;
}

/** The sections, listed under the title where there is no room for them beside the article. */
function SectionLinks({ article }: { article: HelpArticle }) {
  const titleId = useId();
  return (
    <nav className="help-sections-inline" aria-labelledby={titleId}>
      <h2 id={titleId} className="help-toc-title">
        On this page
      </h2>
      <ol>
        {article.sections.map((section) => {
          const anchor = sectionAnchor(section.heading);
          return (
            <li key={anchor}>
              <a href={`#${anchor}`} onClick={(event) => jumpTo(event, anchor)}>
                {section.heading}
              </a>
            </li>
          );
        })}
      </ol>
    </nav>
  );
}

/**
 * "On this page": the article's sections, sticky beside the text on wide screens. The section
 * being read is marked as you scroll (useSectionInView); selecting one scrolls to it and moves
 * focus to its heading.
 */
function OnThisPage({ article }: { article: HelpArticle }) {
  const titleId = useId();
  const { hash } = useLocation();
  const anchors = article.sections.map((section) => sectionAnchor(section.heading));
  const [current, choose] = useSectionInView(
    anchors.map((anchor) => `${anchor}-title`),
    article.id,
  );

  // Open at the section named in the address, such as a link to #recovery-codes.
  useEffect(() => {
    const target = hash ? document.getElementById(decodeURIComponent(hash.slice(1))) : null;
    if (target) target.scrollIntoView({ block: "start" });
  }, [hash]);

  return (
    <nav className="help-toc" aria-labelledby={titleId}>
      <h2 id={titleId} className="help-toc-title">
        On this page
      </h2>
      <ol>
        {article.sections.map((section, index) => (
          <li key={anchors[index]}>
            <a
              href={`#${anchors[index]}`}
              onClick={(event) => {
                if (jumpTo(event, anchors[index])) choose(index);
              }}
              aria-current={current === index ? "location" : undefined}
            >
              {section.heading}
            </a>
          </li>
        ))}
      </ol>
    </nav>
  );
}
