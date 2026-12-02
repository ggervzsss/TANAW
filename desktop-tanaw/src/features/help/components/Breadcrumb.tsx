import { ChevronRight } from "lucide-react";

type BreadcrumbProps = {
  /** Back to the Help Center home, or to the search and topic an article was opened from. */
  onHome: () => void;
  homeLabel?: string;
  category?: string;
  title?: string;
  onOpenTopic?: (category: string) => void;
};

/**
 * Where the reader is: Help Center › topic › article. Every step but the last can be chosen; on a
 * narrow page the last step is left out, since the title sits right under it.
 */
export function Breadcrumb({ onHome, homeLabel, category, title, onOpenTopic }: BreadcrumbProps) {
  return (
    <nav aria-label="Breadcrumb" className="help-crumbs">
      <ol>
        <li>
          <button type="button" onClick={onHome} aria-label={homeLabel}>
            Help Center
          </button>
        </li>
        {category && (
          <li className={title ? undefined : "help-crumbs-current"}>
            <ChevronRight size={14} aria-hidden="true" />
            {title && onOpenTopic ? (
              <button type="button" onClick={() => onOpenTopic(category)}>
                {category}
              </button>
            ) : (
              <span aria-current="page">{category}</span>
            )}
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
