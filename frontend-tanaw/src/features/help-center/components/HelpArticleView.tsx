import { ArrowLeft, ArrowRight, BookOpen, ChevronRight, Printer } from "lucide-react";
import { useEffect, useId, useState, type MouseEvent } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { Button } from "@/shared/ui-kit";
import type { HelpSupport } from "../data/support";
import { helpKindLabel, readingTimeLabel, sectionAnchor, topicNeighbours, type HelpArticle, type HelpFaq } from "../model/helpArticles";
import { ArticleBody } from "./ArticleBody";
import { ArticleRows } from "./ArticleRows";
import { FaqList } from "./FaqList";
import { SupportBlock } from "./SupportBlock";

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
 * One article. On wide screens it sits between the other guides in its topic (left) and the
 * sections of this one (right); narrower, the topic list steps away and the sections are listed
 * under the title. The previous and next guides in the topic close the article.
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
  const topicArticles = roleArticles.filter((candidate) => candidate.category === article.category);
  const { previous, next } = topicNeighbours(roleArticles, article);
  const showSections = article.sections.length > 1;

  return (
    <div className="help-page help-page--article">
      <Breadcrumb basePath={basePath} category={article.category} title={article.title} />
      <div className="help-article-layout" data-sections={showSections || undefined}>
        <TopicNav basePath={basePath} category={article.category} articles={topicArticles} currentId={article.id} articlePath={articlePath} />
        <article className="help-article" aria-labelledby="help-article-title">
          <header className="help-article-header">
            <p className="help-article-eyebrow">
              <span>{article.category}</span>
            </p>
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
              <ArticleRows articles={related} articlePath={articlePath} columns />
            </section>
          )}
          {(previous || next) && <Pager category={article.category} previous={previous} next={next} articlePath={articlePath} />}
          {support && <SupportBlock support={support} />}
        </article>
        {showSections && <OnThisPage article={article} />}
      </div>
    </div>
  );
}

function Breadcrumb({ basePath, category, title }: { basePath: string; category?: string; title?: string }) {
  return (
    <nav aria-label="Breadcrumb" className="help-crumbs">
      <ol>
        <li>
          <Link to={basePath}>Help Center</Link>
        </li>
        {category && (
          <li>
            <ChevronRight size={14} aria-hidden="true" />
            <Link to={`${basePath}?topic=${sectionAnchor(category)}`}>{category}</Link>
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

/** The other guides in this article's topic, beside it on the widest screens. */
function TopicNav({ basePath, category, articles, currentId, articlePath }: { basePath: string; category: string; articles: HelpArticle[]; currentId: string; articlePath: (id: string) => string }) {
  const titleId = useId();
  if (articles.length < 2) return <div className="help-topic-nav" aria-hidden="true" />;
  return (
    <nav className="help-topic-nav" aria-labelledby={titleId}>
      <h2 id={titleId} className="help-toc-title">
        <Link to={`${basePath}?topic=${sectionAnchor(category)}`} className="help-topic-nav-home">
          {category}
        </Link>
      </h2>
      <ol>
        {articles.map((candidate) => (
          <li key={candidate.id}>
            <Link to={articlePath(candidate.id)} aria-current={candidate.id === currentId ? "page" : undefined}>
              {candidate.title}
            </Link>
          </li>
        ))}
      </ol>
    </nav>
  );
}

/** The previous and next guides in the topic, so a reader can go through a topic in order. */
function Pager({ category, previous, next, articlePath }: { category: string; previous?: HelpArticle; next?: HelpArticle; articlePath: (id: string) => string }) {
  return (
    <nav className="help-pager" aria-label={`More in ${category}`}>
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
 * being read is marked as you scroll; selecting one scrolls to it and moves focus to its heading.
 */
function OnThisPage({ article }: { article: HelpArticle }) {
  const titleId = useId();
  const { hash } = useLocation();
  const anchors = article.sections.map((section) => sectionAnchor(section.heading));
  const [current, setCurrent] = useState(anchors[0]);

  // Open at the section named in the address, such as a link to #recovery-codes.
  useEffect(() => {
    const target = hash ? document.getElementById(decodeURIComponent(hash.slice(1))) : null;
    if (target) target.scrollIntoView({ block: "start" });
  }, [hash]);

  useEffect(() => {
    const sections = anchors.map((anchor) => document.getElementById(anchor)).filter((element): element is HTMLElement => Boolean(element));
    if (sections.length === 0 || typeof IntersectionObserver === "undefined") return undefined;
    const visible = new Map<string, boolean>();
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) visible.set(entry.target.id, entry.isIntersecting);
        const first = anchors.find((anchor) => visible.get(anchor));
        if (first) setCurrent(first);
      },
      { rootMargin: "-15% 0px -55% 0px" },
    );
    for (const section of sections) observer.observe(section);
    return () => observer.disconnect();
    // The anchors only change with the article, which remounts this view.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [article.id]);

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
                if (jumpTo(event, anchors[index])) setCurrent(anchors[index]);
              }}
              aria-current={current === anchors[index] ? "location" : undefined}
            >
              {section.heading}
            </a>
          </li>
        ))}
      </ol>
    </nav>
  );
}
