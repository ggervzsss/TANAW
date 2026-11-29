import { ChevronRight } from "lucide-react";
import type { CSSProperties } from "react";
import { Link } from "react-router-dom";
import { helpKindLabel, readingTimeLabel, type HelpArticle } from "../model/helpArticles";
import { Highlight } from "./Highlight";
import { CategoryIcon } from "./helpIcons";

type RowsProps = {
  articles: HelpArticle[];
  articlePath: (articleId: string) => string;
  /** Search results show the matching sentence instead of the summary. */
  snippets?: Record<string, string>;
  query?: string;
  showCategory?: boolean;
  label?: string;
};

/** Articles as open rows split by hairlines: title, one line of summary, and kind and reading time. */
export function ArticleRows({ articles, articlePath, snippets, query = "", showCategory = false, label }: RowsProps) {
  return (
    <ul className="help-list" role="list" aria-label={label}>
      {articles.map((article, index) => (
        <li key={article.id} style={{ "--help-row": index } as CSSProperties}>
          <Link to={articlePath(article.id)} className="help-row">
            <span className="help-row-text">
              <span className="help-row-title">
                <Highlight text={article.title} query={query} />
              </span>
              <span className="help-row-snippet">
                <Highlight text={snippets?.[article.id] ?? article.summary} query={query} />
              </span>
              <span className="help-row-meta">
                {showCategory && <span>{article.category}</span>}
                {article.kind && !(showCategory && helpKindLabel[article.kind] === article.category) && <span>{helpKindLabel[article.kind]}</span>}
                <span>{readingTimeLabel(article)}</span>
              </span>
            </span>
            <ChevronRight size={18} aria-hidden="true" className="help-row-arrow" />
          </Link>
        </li>
      ))}
    </ul>
  );
}

/** The few guides to read first, side by side on wide screens: an icon, a title and a summary. */
export function StartHere({ articles, articlePath, titleId }: { articles: HelpArticle[]; articlePath: (articleId: string) => string; titleId: string }) {
  return (
    <ol className="help-start" aria-labelledby={titleId}>
      {articles.map((article, index) => {
        return (
          <li key={article.id} style={{ "--help-row": index } as CSSProperties}>
            <Link to={articlePath(article.id)} className="help-start-item">
              <span className="help-start-icon" aria-hidden="true">
                <CategoryIcon category={article.category} size={20} />
              </span>
              <span className="help-start-text">
                <span className="help-start-title">{article.title}</span>
                <span className="help-start-summary">{article.summary}</span>
                <span className="help-row-meta">
                  {article.kind && <span>{helpKindLabel[article.kind]}</span>}
                  <span>{readingTimeLabel(article)}</span>
                </span>
              </span>
            </Link>
          </li>
        );
      })}
    </ol>
  );
}
