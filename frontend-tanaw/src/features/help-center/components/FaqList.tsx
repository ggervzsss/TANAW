import { ChevronDown, ChevronRight } from "lucide-react";
import { useId, useState, type KeyboardEvent, type ReactNode } from "react";
import { Link } from "react-router-dom";
import type { HelpArticle, HelpFaq } from "../model/helpArticles";
import { Highlight } from "./Highlight";

type FaqListProps = {
  title: string;
  faqs: HelpFaq[];
  /** The reader's articles, to link an answer to its full article. */
  articles: HelpArticle[];
  articlePath: (articleId: string) => string;
  query?: string;
  /** Questions open at first, such as every result of a short search. */
  initiallyOpen?: string[];
  headingLevel?: 2 | 3;
  /** The article being read, so its own questions do not link back to it. */
  currentArticleId?: string;
  /** Shown under the questions, such as a link to every question. */
  footer?: ReactNode;
  /** Off for a short preview of a longer list, where the count would mislead. */
  showCount?: boolean;
};

/**
 * Frequently asked questions as an accordion: each question is a button that shows or hides its
 * answer, and any number can be open at once. Up and Down move between questions, Home and End
 * jump to the first and last. Wide screens split the questions into two independent stacks, so
 * opening one never moves the other column.
 */
export function FaqList({ title, faqs, articles, articlePath, query = "", initiallyOpen = [], headingLevel = 2, currentArticleId, footer, showCount = true }: FaqListProps) {
  const titleId = useId();
  const baseId = useId();
  const [open, setOpen] = useState<Set<string>>(() => new Set(initiallyOpen));
  if (faqs.length === 0) return null;

  const allOpen = faqs.every((faq) => open.has(faq.id));
  const toggle = (id: string) =>
    setOpen((current) => {
      const next = new Set(current);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  const Heading = headingLevel === 2 ? "h2" : "h3";
  const QuestionHeading = headingLevel === 2 ? "h3" : "h4";
  const half = Math.ceil(faqs.length / 2);
  const stacks = faqs.length > 3 ? [faqs.slice(0, half), faqs.slice(half)] : [faqs];

  const moveFocus = (event: KeyboardEvent<HTMLDivElement>) => {
    const keys = ["ArrowDown", "ArrowUp", "Home", "End"];
    if (!keys.includes(event.key)) return;
    const buttons = [...event.currentTarget.querySelectorAll<HTMLButtonElement>("[data-faq-question]")];
    const index = buttons.indexOf(document.activeElement as HTMLButtonElement);
    if (index === -1) return;
    event.preventDefault();
    const target = event.key === "Home" ? 0 : event.key === "End" ? buttons.length - 1 : (index + (event.key === "ArrowDown" ? 1 : -1) + buttons.length) % buttons.length;
    buttons[target]?.focus();
  };

  return (
    <section className="help-section help-faq" aria-labelledby={titleId} data-help-faq>
      <div className="help-section-header">
        <div className="help-section-heading">
          <Heading id={titleId} className="help-section-title">
            {title}
          </Heading>
          {showCount && (
            <span className="help-section-count">
              {faqs.length} {faqs.length === 1 ? "question" : "questions"}
            </span>
          )}
        </div>
        {faqs.length > 1 && (
          <button type="button" className="help-quiet-button" onClick={() => setOpen(allOpen ? new Set() : new Set(faqs.map((faq) => faq.id)))}>
            {allOpen ? "Collapse all" : "Expand all"}
          </button>
        )}
      </div>
      <div className="help-faq-stacks" data-stacks={stacks.length} onKeyDown={moveFocus}>
        {stacks.map((stack, stackIndex) => (
          <ul key={stackIndex} className="help-faq-list" role="list">
            {stack.map((faq) => {
              const isOpen = open.has(faq.id);
              const buttonId = `${baseId}-${faq.id}-q`;
              const panelId = `${baseId}-${faq.id}-a`;
              const article = faq.articleId && faq.articleId !== currentArticleId ? articles.find((candidate) => candidate.id === faq.articleId) : undefined;
              return (
                <li key={faq.id} className="help-faq-item" data-open={isOpen || undefined}>
                  <QuestionHeading className="help-faq-heading">
                    <button type="button" id={buttonId} className="help-faq-question" aria-expanded={isOpen} aria-controls={panelId} onClick={() => toggle(faq.id)} data-faq-question>
                      <span className="help-faq-question-text">
                        <Highlight text={faq.question} query={query} />
                      </span>
                      <ChevronDown size={20} aria-hidden="true" className="help-faq-chevron" />
                    </button>
                  </QuestionHeading>
                  <div id={panelId} role="region" aria-labelledby={buttonId} className="help-faq-answer" hidden={!isOpen}>
                    {faq.answer.map((paragraph) => (
                      <p key={paragraph}>
                        <Highlight text={paragraph} query={query} />
                      </p>
                    ))}
                    {article && (
                      <Link to={articlePath(article.id)} className="help-inline-link">
                        Read the guide: {article.title}
                        <ChevronRight size={16} aria-hidden="true" />
                      </Link>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
        ))}
      </div>
      {footer}
    </section>
  );
}
