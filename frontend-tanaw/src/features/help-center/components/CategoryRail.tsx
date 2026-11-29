import { LayoutGroup, motion, useReducedMotion } from "motion/react";
import { useId } from "react";
import { HELP_QUESTIONS_TOPIC, type HelpCategory } from "../model/helpArticles";

const GLIDE = { type: "tween", duration: 0.24, ease: [0.2, 0.8, 0.2, 1] } as const;

type CategoryRailProps = {
  categories: HelpCategory[];
  totalArticles: number;
  totalFaqs: number;
  /** The chosen topic: a category's name, the questions topic, or null for All topics. */
  current: string | null;
  onSelect: (category: string | null) => void;
};

type RailItem = { name: string | null; label: string; count: number; unit: [string, string] };

/**
 * The topics: a compact list on the left on wide screens, a row that scrolls sideways on narrow
 * ones. Each is its name and, quietly, how many guides it holds; the chosen one takes a soft green
 * tint that glides from the last choice. Every question has its own entry at the foot.
 */
export function CategoryRail({ categories, totalArticles, totalFaqs, current, onSelect }: CategoryRailProps) {
  const reduceMotion = useReducedMotion();
  const groupId = useId();
  const items: RailItem[] = [
    { name: null, label: "All topics", count: totalArticles, unit: ["guide", "guides"] },
    ...categories.filter((category) => category.articleCount > 0).map((category) => ({ name: category.name, label: category.name, count: category.articleCount, unit: ["guide", "guides"] as [string, string] })),
  ];
  const questions: RailItem | null = totalFaqs > 0 ? { name: HELP_QUESTIONS_TOPIC, label: HELP_QUESTIONS_TOPIC, count: totalFaqs, unit: ["question", "questions"] } : null;

  const renderItem = ({ name, label, count, unit }: RailItem) => {
    const selected = name === current;
    return (
      <li key={label}>
        <button type="button" onClick={() => onSelect(name)} aria-current={selected ? "true" : undefined} className="help-topic">
          {selected && <motion.span layoutId={`${groupId}-topic`} aria-hidden="true" className="help-topic-glide" transition={reduceMotion ? { duration: 0 } : GLIDE} />}
          <span className="help-topic-label">{label}</span>
          <span className="help-topic-count">
            {count}
            <span className="sr-only"> {count === 1 ? unit[0] : unit[1]}</span>
          </span>
        </button>
      </li>
    );
  };

  return (
    <nav className="help-rail" aria-labelledby="help-rail-title">
      <h2 id="help-rail-title" className="help-sidebar-title">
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
