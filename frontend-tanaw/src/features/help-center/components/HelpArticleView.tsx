import { BookOpen, ChevronRight, Printer } from "lucide-react";
import { useEffect, useId, useState, type MouseEvent } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { Button } from "@/shared/ui-kit";
import type { HelpSupport } from "../data/support";
import { helpKindLabel, readingTimeLabel, sectionAnchor, type HelpArticle, type HelpFaq } from "../model/helpArticles";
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

  return (
    <div className="help-page help-page--article">
      <Breadcrumb basePath={basePath} category={article.category} title={article.title} />
      <div className="help-article-layout">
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
          <ArticleBody sections={article.sections} />
          <FaqList title="Questions about this" faqs={articleFaqs} articles={roleArticles} articlePath={articlePath} currentArticleId={article.id} />
          {related.length > 0 && (
            <section className="help-section help-related" aria-labelledby="help-related-title">
              <div className="help-section-header">
                <h2 id="help-related-title" className="help-section-title">
                  Related guides
                </h2>
              </div>
              <ArticleRows articles={related} articlePath={articlePath} />
            </section>
          )}
          {support && <SupportBlock support={support} />}
        </article>
        {article.sections.length > 1 && <OnThisPage article={article} />}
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

  const jump = (event: MouseEvent<HTMLAnchorElement>, anchor: string) => {
    const section = document.getElementById(anchor);
    if (!section) return;
    event.preventDefault();
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    section.scrollIntoView({ behavior: reduce ? "auto" : "smooth", block: "start" });
    section.querySelector<HTMLElement>(".help-article-heading")?.focus({ preventScroll: true });
    window.history.replaceState(window.history.state, "", `#${anchor}`);
    setCurrent(anchor);
  };

  return (
    <nav className="help-toc" aria-labelledby={titleId}>
      <h2 id={titleId} className="help-toc-title">
        On this page
      </h2>
      <ol>
        {article.sections.map((section, index) => (
          <li key={anchors[index]}>
            <a href={`#${anchors[index]}`} onClick={(event) => jump(event, anchors[index])} aria-current={current === anchors[index] ? "location" : undefined}>
              {section.heading}
            </a>
          </li>
        ))}
      </ol>
    </nav>
  );
}
