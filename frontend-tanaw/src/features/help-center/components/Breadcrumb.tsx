import { ChevronRight } from "lucide-react";
import { Link } from "react-router-dom";
import { helpTopicSearch } from "../model/helpArticles";

/**
 * Where the reader is: Help Center › topic › article. Every step but the last is a link; on a
 * phone the last step is left out, since the title sits right under it.
 */
export function Breadcrumb({ basePath, category, title }: { basePath: string; category?: string; title?: string }) {
  return (
    <nav aria-label="Breadcrumb" className="help-crumbs">
      <ol>
        <li>
          <Link to={basePath}>Help Center</Link>
        </li>
        {category && (
          <li className={title ? undefined : "help-crumbs-current"}>
            <ChevronRight size={14} aria-hidden="true" />
            {title ? <Link to={`${basePath}${helpTopicSearch(category)}`}>{category}</Link> : <span aria-current="page">{category}</span>}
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
