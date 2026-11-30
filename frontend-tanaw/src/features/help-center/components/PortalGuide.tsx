import { useId } from "react";
import { Link, useLocation } from "react-router-dom";
import type { HelpPortalGuide } from "../data/support";

/** "Your … portal" under the topics: a short list of the reader's own pages, each a plain link. */
export function PortalGuide({ portalName, guide }: { portalName: string; guide: HelpPortalGuide }) {
  const titleId = useId();
  const { pathname, search } = useLocation();
  return (
    <nav className="help-portal" aria-labelledby={titleId}>
      <h2 id={titleId} className="help-sidebar-title">
        Your {portalName}
      </h2>
      <ul className="help-portal-pages" role="list">
        {guide.pages.map((page) => (
          <li key={page.to}>
            {/* General Settings comes back here with its Back button. */}
            <Link to={page.to} title={page.description} state={page.settings ? { returnTo: pathname + search } : undefined} className="help-portal-link">
              {page.label}
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}
