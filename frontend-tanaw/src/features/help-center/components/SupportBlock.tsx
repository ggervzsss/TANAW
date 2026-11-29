import { ChevronRight, LifeBuoy } from "lucide-react";
import { useId } from "react";
import { Link, useLocation } from "react-router-dom";
import type { HelpSupport } from "../data/support";

/** "Still stuck?": where this role takes a problem the Help Center cannot settle. */
export function SupportBlock({ support }: { support: HelpSupport }) {
  const titleId = useId();
  const { pathname, search, hash } = useLocation();
  const [primary, ...others] = support.links;
  return (
    <section className="help-support" aria-labelledby={titleId}>
      <span className="help-support-icon" aria-hidden="true">
        <LifeBuoy size={22} />
      </span>
      <div className="help-support-text">
        <h2 id={titleId} className="help-support-title">
          {support.title}
        </h2>
        {support.paragraphs.map((paragraph) => (
          <p key={paragraph}>{paragraph}</p>
        ))}
      </div>
      {primary && (
        <div className="help-support-actions">
          <Link to={primary.to} state={{ returnTo: pathname + search + hash }} className="help-action">
            {primary.label}
          </Link>
          {others.map((link) => (
            <Link key={link.to} to={link.to} className="help-inline-link">
              {link.label}
              <ChevronRight size={16} aria-hidden="true" />
            </Link>
          ))}
        </div>
      )}
    </section>
  );
}
