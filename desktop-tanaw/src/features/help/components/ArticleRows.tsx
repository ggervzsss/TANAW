import { ChevronRight } from "lucide-react";
import type { CSSProperties } from "react";
import type { HelpArticle } from "../model/help-articles";
import { Highlight } from "./Highlight";

type RowsProps = {
  articles: HelpArticle[];
  onOpen: (articleId: string) => void;
  /** Search results show the matching sentence instead of the summary. */
  snippets?: Record<string, string>;
  query?: string;
  /** Names each guide's topic under it, where guides from several topics share a list. */
  showCategory?: boolean;
  /** The article being read, marked and not offered again. */
  currentId?: string;
  label?: string;
  /** Two columns of rows where the column is wide enough. */
  columns?: boolean;
  /** A title and one line of summary, for the lists that index a topic. */
  brief?: boolean;
  /** A title alone, for the topic's guides beside an article. */
  compact?: boolean;
};

/** Articles as open rows split by hairlines: the title, a line or two of summary, and its topic when lists mix topics. */
export function ArticleRows({ articles, onOpen, snippets, query = "", showCategory = false, currentId, label, columns = false, brief = false, compact = false }: RowsProps) {
  return (
    <ul className="help-list" role="list" aria-label={label} data-columns={columns || undefined} data-brief={brief || undefined} data-compact={compact || undefined}>
      {articles.map((article, index) => {
        const current = article.id === currentId;
        return (
          <li key={article.id} style={{ "--help-row": index } as CSSProperties}>
            <button type="button" className="help-row" onClick={() => onOpen(article.id)} aria-current={current ? "page" : undefined} disabled={current}>
              <span className="help-row-text">
                <span className="help-row-title">
                  <Highlight text={article.title} query={query} />
                </span>
                {!compact && (
                  <span className="help-row-snippet">
                    <Highlight text={snippets?.[article.id] ?? article.summary} query={query} />
                  </span>
                )}
                {showCategory && !compact && (
                  <span className="help-row-meta">
                    <span>{article.category}</span>
                  </span>
                )}
              </span>
              {!current && <ChevronRight size={16} aria-hidden="true" className="help-row-arrow" />}
            </button>
          </li>
        );
      })}
    </ul>
  );
}
