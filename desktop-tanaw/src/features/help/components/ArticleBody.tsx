import { CircleAlert, CornerDownRight, Info, Lightbulb, type LucideIcon } from "lucide-react";
import { sectionAnchor, stepResult, stepText, type HelpArticleSection, type HelpCalloutTone } from "../model/help-articles";

const calloutIcon: Record<HelpCalloutTone, LucideIcon> = { tip: Lightbulb, note: Info, warning: CircleAlert };
const calloutLabel: Record<HelpCalloutTone, string> = { tip: "Tip", note: "Note", warning: "Warning" };

/** The article's sections in reading order: paragraphs, steps, bullets, terms, then callouts. */
export function ArticleBody({ sections }: { sections: HelpArticleSection[] }) {
  return (
    <div className="help-article-body">
      {sections.map((section) => {
        const anchor = sectionAnchor(section.heading);
        return (
          <section key={section.heading} id={`help-${anchor}`} aria-labelledby={`help-${anchor}-title`} className="help-article-section" data-help-section={anchor}>
            <h2 id={`help-${anchor}-title`} className="help-article-heading" tabIndex={-1}>
              {section.heading}
            </h2>
            {section.paragraphs?.map((paragraph) => (
              <p key={paragraph} className="help-article-paragraph">
                {paragraph}
              </p>
            ))}
            {section.steps && (
              <ol className="help-steps">
                {section.steps.map((step) => {
                  const result = stepResult(step);
                  return (
                    <li key={stepText(step)}>
                      <p className="help-step-text">{stepText(step)}</p>
                      {result && (
                        <p className="help-step-result">
                          <CornerDownRight size={16} aria-hidden="true" className="help-step-result-icon" />
                          <span>
                            <span className="sr-only">You'll see: </span>
                            {result}
                          </span>
                        </p>
                      )}
                    </li>
                  );
                })}
              </ol>
            )}
            {section.bullets && (
              <ul className="help-bullets">
                {section.bullets.map((bullet) => (
                  <li key={bullet}>{bullet}</li>
                ))}
              </ul>
            )}
            {section.terms && (
              <dl className="help-terms">
                {section.terms.map((term) => (
                  <div key={term.term} className="help-term">
                    <dt>{term.term}</dt>
                    <dd>{term.definition}</dd>
                  </div>
                ))}
              </dl>
            )}
            {section.callouts?.map((callout) => {
              const Icon = calloutIcon[callout.tone];
              return (
                <div key={callout.text} role="note" className="help-callout" data-tone={callout.tone}>
                  <Icon size={18} aria-hidden="true" className="help-callout-icon" />
                  <p>
                    <strong className="help-callout-label">{calloutLabel[callout.tone]}</strong> {callout.text}
                  </p>
                </div>
              );
            })}
          </section>
        );
      })}
    </div>
  );
}
