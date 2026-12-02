import { LayoutGroup, motion, useReducedMotion } from "motion/react";
import { useId } from "react";
import { Link } from "react-router-dom";
import { HELP_QUESTIONS_TOPIC, type HelpCategory } from "../model/helpArticles";

const GLIDE = { type: "tween", duration: 0.24, ease: [0.2, 0.8, 0.2, 1] } as const;

type CategoryRailProps = {
  categories: HelpCategory[];
  totalFaqs: number;
  /** The topic being read: a category's name, or the questions topic. */
  current: string;
  /** The address of a topic, such as ?topic=troubleshooting. */
  topicSearch: (category: string) => string;
};

type RailItem = { name: string; count: number; unit: [string, string] };

/**
 * The topics beside a topic's guides: a slim list on the left on wide screens, a row of chips that
 * scrolls sideways on narrow ones. Each is its name and, quietly, how many guides it holds; the one
 * being read takes a soft green tint that glides from the last. Every question has its own entry
 * at the foot. The Help Center home lists the same topics with their descriptions, so this rail
 * only appears once a topic is open.
 */
export function CategoryRail({ categories, totalFaqs, current, topicSearch }: CategoryRailProps) {
  const reduceMotion = useReducedMotion();
  const groupId = useId();
  const titleId = useId();
  const items: RailItem[] = categories.filter((category) => category.articleCount > 0).map((category) => ({ name: category.name, count: category.articleCount, unit: ["guide", "guides"] }));
  const questions: RailItem | null = totalFaqs > 0 ? { name: HELP_QUESTIONS_TOPIC, count: totalFaqs, unit: ["question", "questions"] } : null;

  const renderItem = ({ name, count, unit }: RailItem) => {
    const selected = name === current;
    return (
      <li key={name}>
        <Link to={{ search: topicSearch(name) }} aria-current={selected ? "page" : undefined} className="help-topic">
          {selected && <motion.span layoutId={`${groupId}-topic`} aria-hidden="true" className="help-topic-glide" transition={reduceMotion ? { duration: 0 } : GLIDE} />}
          <span className="help-topic-label">{name}</span>
          <span className="help-topic-count">
            {count}
            <span className="sr-only"> {count === 1 ? unit[0] : unit[1]}</span>
          </span>
        </Link>
      </li>
    );
  };

  return (
    <nav className="help-rail" aria-labelledby={titleId}>
      <h2 id={titleId} className="help-sidebar-title">
        Topics
      </h2>
      <LayoutGroup id={groupId}>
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
