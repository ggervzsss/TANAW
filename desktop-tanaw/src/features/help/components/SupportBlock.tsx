import { useId } from "react";
import { Button } from "../../../ui-kit";
import { helpSupport, type HelpSupportVariant } from "../data/support";

/**
 * Where a problem the Help Center cannot settle goes: a request to IT, in Requests. It closes the
 * home and the articles that need it: a hairline, a short title and text, and the one action
 * beside them.
 */
export function SupportBlock({ variant, onOpenRequests }: { variant: HelpSupportVariant; onOpenRequests: () => void }) {
  const titleId = useId();
  const support = helpSupport[variant];
  return (
    <section className="help-support" aria-labelledby={titleId} data-variant={variant}>
      <div className="help-support-text">
        <h2 id={titleId} className="help-support-title">
          {support.title}
        </h2>
        {support.paragraphs.map((paragraph) => (
          <p key={paragraph}>{paragraph}</p>
        ))}
      </div>
      <Button className="help-support-action" onClick={onOpenRequests}>
        Open Requests
      </Button>
    </section>
  );
}
