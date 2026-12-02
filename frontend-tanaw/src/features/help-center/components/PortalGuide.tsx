import { ChevronRight } from "lucide-react";
import { useId, type CSSProperties } from "react";
import { Link, useLocation } from "react-router-dom";
import type { HelpPortalGuide } from "../data/support";

/**
 * "Pages in your … portal", under Getting started: what this role does, then each of its pages as
 * a row with what it holds. Settings comes back here with its Back button.
 */
export function PortalGuide({ portalName, guide }: { portalName: string; guide: HelpPortalGuide }) {
  const titleId = useId();
  const { pathname, search } = useLocation();
  return (
    <section className="help-section help-portal" aria-labelledby={titleId}>
      <div className="help-section-header">
        <div className="help-section-heading help-section-heading--stack">
          <h3 id={titleId} className="help-section-title">
            Pages in your {portalName}
          </h3>
          <p className="help-section-lede">{guide.summary}</p>
        </div>
      </div>
      <ul className="help-list" role="list" data-columns data-compact>
        {guide.pages.map((page, index) => (
          <li key={page.to} style={{ "--help-row": index } as CSSProperties}>
            <Link to={page.to} state={page.settings ? { returnTo: pathname + search } : undefined} className="help-row">
              <span className="help-row-text">
                <span className="help-row-title">{page.label}</span>
                <span className="help-row-snippet">{page.description}</span>
              </span>
              <ChevronRight size={16} aria-hidden="true" className="help-row-arrow" />
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
