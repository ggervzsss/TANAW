import { LayoutGroup, motion, useReducedMotion } from "motion/react";
import { useId } from "react";
import { HELP_QUESTIONS_TOPIC, type HelpCategory } from "../model/help-articles";

type CategoryRailProps = {
  categories: HelpCategory[];
  totalFaqs: number;
  /** The topic being read: a category's name, or the questions topic. */
  current: string;
  onSelect: (category: string) => void;
};

type RailItem = { name: string; count: number; unit: [string, string] };

const GLIDE = { type: "tween", duration: 0.24, ease: [0.2, 0.8, 0.2, 1] } as const;

/**
 * The topics beside a topic's guides: a slim list on wide pages, a row of chips that scrolls
 * sideways on narrow ones. Each is its name and, quietly, how many guides it holds; the one being
 * read takes a soft green tint that glides from the last. Every question has its own entry at the
 * foot. The home lists the same topics with their descriptions, so the rail appears only once a
 * topic is open.
 */
export function CategoryRail({ categories, totalFaqs, current, onSelect }: CategoryRailProps) {
  const titleId = useId();
  const reduceMotion = useReducedMotion();
  const items: RailItem[] = categories.filter((category) => category.articleCount > 0).map((category) => ({ name: category.name, count: category.articleCount, unit: ["guide", "guides"] }));
  const questions: RailItem | null = totalFaqs > 0 ? { name: HELP_QUESTIONS_TOPIC, count: totalFaqs, unit: ["question", "questions"] } : null;

  const renderItem = ({ name, count, unit }: RailItem) => {
    const selected = name === current;
    return (
      <li key={name}>
        <button type="button" onClick={() => onSelect(name)} aria-current={selected ? "page" : undefined} className="help-topic">
          {selected && <motion.span layoutId="help-topic-highlight" className="help-topic-highlight" transition={reduceMotion ? { duration: 0 } : GLIDE} aria-hidden="true" />}
          <span className="help-topic-label">{name}</span>
          <span className="help-topic-count">
            {count}
            <span className="sr-only"> {count === 1 ? unit[0] : unit[1]}</span>
          </span>
        </button>
      </li>
    );
  };

  return (
    <nav className="help-rail help-sidebar" aria-labelledby={titleId}>
      <h2 id={titleId} className="help-sidebar-title">
        Topics
      </h2>
      <LayoutGroup id="help-topics">
        <ul className="help-topics" role="list">
          {items.map(renderItem)}
          {questions && (
            <>
              <li className="help-topics-divider" aria-hidden="true" />
              {renderItem(questions)}
            </>
          )}
        </ul>
      </LayoutGroup>
    </nav>
  );
}
