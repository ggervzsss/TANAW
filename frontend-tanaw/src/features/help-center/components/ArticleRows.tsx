import { ChevronRight } from "lucide-react";
import type { CSSProperties } from "react";
import { Link } from "react-router-dom";
import type { HelpArticle } from "../model/helpArticles";
import { Highlight } from "./Highlight";

type RowsProps = {
  articles: HelpArticle[];
  articlePath: (articleId: string) => string;
  /** Search results show the matching sentence instead of the summary. */
  snippets?: Record<string, string>;
  query?: string;
  /** Names each guide's topic under it, where guides from several topics share a list. */
  showCategory?: boolean;
  label?: string;
  /** Two columns of rows where the column is wide enough. */
  columns?: boolean;
  /** A title and one line of summary, for short lists. */
  compact?: boolean;
};

/** Articles as open rows split by hairlines: the title, a line of summary, and its topic when lists mix topics. */
export function ArticleRows({ articles, articlePath, snippets, query = "", showCategory = false, label, columns = false, compact = false }: RowsProps) {
  return (
    <ul className="help-list" role="list" aria-label={label} data-columns={columns || undefined} data-compact={compact || undefined}>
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
              {showCategory && (
                <span className="help-row-meta">
                  <span>{article.category}</span>
                </span>
              )}
            </span>
            <ChevronRight size={16} aria-hidden="true" className="help-row-arrow" />
          </Link>
        </li>
      ))}
    </ul>
  );
}
