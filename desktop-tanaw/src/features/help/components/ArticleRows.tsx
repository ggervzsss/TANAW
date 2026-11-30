import { ChevronRight } from "lucide-react";
import type { CSSProperties } from "react";
import { readingTimeLabel, type HelpArticle } from "../model/help-articles";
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
  /** A title and one line of summary, for short lists. */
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

/** The few guides to read first, two to a row when there is room: a title, its summary and how long it takes. */
export function StartHere({ articles, onOpen, titleId }: { articles: HelpArticle[]; onOpen: (articleId: string) => void; titleId: string }) {
  return (
    <ol className="help-start" aria-labelledby={titleId}>
      {articles.map((article, index) => (
        <li key={article.id} style={{ "--help-row": index } as CSSProperties}>
          <button type="button" className="help-start-item" onClick={() => onOpen(article.id)}>
            <span className="help-start-number" aria-hidden="true">
              {index + 1}
            </span>
            <span className="help-start-text">
              <span className="help-start-title">{article.title}</span>
              <span className="help-start-summary">{article.summary}</span>
              <span className="help-start-meta">{readingTimeLabel(article)}</span>
            </span>
          </button>
        </li>
      ))}
    </ol>
  );
}
